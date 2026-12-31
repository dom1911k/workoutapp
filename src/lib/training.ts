import { easySteps, layoffDays, type EasyStep, type Layoff } from '../engine/easy';
import { presetGym } from '../engine/gym';
import { LIBRARY } from '../engine/library';
import { AREA_JOINTS, type Area } from '../engine/pain';
import { changedDefaults, programme, spreadChanges, type ChangedDefault, type FillContext } from '../engine/programme';
import type { DoneSession } from '../engine/queue';
import { BIG_JUMP_PAIN_DAYS, OLD_PRESET_MAX_KG } from '../engine/tuning';
import type { Exercise, ExerciseHistory, Gym, Joint, LoggedSet, PastRecord, Pref, Role, Size } from '../engine/types';
import { addDays, dayKey } from './day';
import { db, getMeta, newId, setMeta } from './db';
import type { SessionRow, SetRow } from './session';

/**
 * What the training screens read and write. The rules themselves live in src/engine; this file
 * only turns stored rows into the shapes the rules take.
 */

// ---- Me (§4 step 1) ----

export interface Profile {
  id: 'me';
  height?: number;
  birthYear?: number;
  sex?: 'male' | 'female';
  /** kg at the quick start. Later weigh-ins live in weighIns. */
  weight?: number;
  activity?: 'low' | 'some' | 'active' | 'very';
}

export const getProfile = async (): Promise<Profile> => ((await db.profile.get('me')) as unknown as Profile | undefined) ?? { id: 'me' };
export const saveProfile = (p: Profile) => db.profile.put(p as never);

// ---- Training settings (§4 step 3) ----

export interface TrainingSettings {
  programmeId: string;
  layoff: Layoff;
  /** Preferred weekdays and time, up to 0.10. Not used any more, kept for older versions of Rack. */
  days: number[];
  time?: string;
  /** Usual session length. */
  size: Size;
  /** Stage 1–2 kept the Re-entry here; since Stage 3 it lives in the phases (lib/phases.ts moves it once). */
  reentryStart: string;
  reentryWeeks: number;
  /** A lighter week runs from this Monday for 7 days. */
  lighterWeekFrom?: string;
  /** Lighter weeks are counted since this day. */
  lighterWeekCountFrom?: string;
  /** The day Rack was first used: "since my return" starts here. */
  returnDay: string;
}

export function defaultSettings(today = dayKey()): TrainingSettings {
  return { programmeId: 'upper-lower', layoff: 'over8w', days: [0, 1, 3, 4], time: '18:30', size: 'full', reentryStart: today, reentryWeeks: 3, returnDay: today };
}

export const getSettings = () => getMeta<TrainingSettings | null>('training', null);
export const saveSettings = (s: TrainingSettings) => setMeta('training', s);

/** §5.4 the easy weeks my answer to "When did you last train regularly?" calls for. */
export const stepsFor = (layoff: Layoff): EasyStep[] => easySteps(layoffDays(layoff));

export const inLighterWeek = (s: TrainingSettings, today = dayKey()) =>
  !!s.lighterWeekFrom && today >= s.lighterWeekFrom && today < addDays(s.lighterWeekFrom, 7);

// ---- Gyms (§4 step 2) ----

export async function gyms(): Promise<Gym[]> {
  return (await db.equipmentProfiles.toArray()) as unknown as Gym[];
}

export async function activeGym(): Promise<Gym> {
  const id = await getMeta<string | null>('gymId', null);
  const g = id ? ((await db.equipmentProfiles.get(id)) as unknown as Gym | undefined) : undefined;
  return g ?? ((await db.equipmentProfiles.toCollection().first()) as unknown as Gym | undefined) ?? presetGym();
}

export async function saveGym(g: Gym, makeActive = false) {
  await db.equipmentProfiles.put(g as never);
  if (makeActive) await setMeta('gymId', g.id);
}

// ---- Exercises ----

export async function allExercises(): Promise<Exercise[]> {
  const mine = (await db.exercises.toArray()) as unknown as Exercise[];
  return [...LIBRARY, ...mine];
}

export async function exerciseById(id: string): Promise<Exercise | undefined> {
  return LIBRARY.find((e) => e.id === id) ?? ((await db.exercises.get(id)) as unknown as Exercise | undefined);
}

export async function prefs(): Promise<Record<string, Pref>> {
  const rows = await db.exercisePrefs.toArray();
  return Object.fromEntries(rows.map((r) => [r.exerciseId, r.pref as Pref]));
}

export const setPref = (exerciseId: string, pref: Pref) => db.exercisePrefs.put({ exerciseId, pref });

export async function setupNote(exerciseId: string): Promise<string> {
  return ((await db.exerciseNotes.get(exerciseId))?.text as string | undefined) ?? '';
}
export const saveSetupNote = (exerciseId: string, text: string) =>
  text.trim() ? db.exerciseNotes.put({ exerciseId, text: text.trim() }) : db.exerciseNotes.delete(exerciseId);

export async function addCustomExercise(e: Omit<Exercise, 'id' | 'swapGroup' | 'custom'>): Promise<Exercise> {
  const x: Exercise = { ...e, id: `my-${newId()}`, swapGroup: e.pattern, custom: true };
  await db.exercises.put(x as never);
  return x;
}

// ---- Injuries and pain (§4 step 4, §5.6) ----

export interface Injury {
  id: string;
  area: Area;
  trigger: string;
  /** Hurts now (avoided) or an old injury (respected). */
  now: boolean;
  since: string;
  /** Cleared: no longer taken into account. */
  cleared?: string;
}

export interface PainStop {
  exerciseId: string;
  area: Area;
  day: string;
  /** A swap from the weekly review (§8 rule 1) ends by itself on this day. */
  until?: string;
}

export async function injuries(): Promise<Injury[]> {
  return ((await db.injuries.toArray()) as unknown as Injury[]).filter((i) => !i.cleared);
}

export const painStops = async (today = dayKey()) => (await getMeta<PainStop[]>('painStops', [])).filter((p) => !p.until || today < p.until);
export async function clearPainStop(exerciseId: string) {
  await setMeta('painStops', (await painStops()).filter((p) => p.exerciseId !== exerciseId));
}

/** Everything slot filling needs to know (§5.2). */
export async function fillContext(gym?: Gym): Promise<FillContext> {
  const [g, exercises, p, inj, stops, chosen] = await Promise.all([gym ?? activeGym(), allExercises(), prefs(), injuries(), painStops(), getMeta<Record<string, string>>('slotChoices', {})]);
  const joints = (areas: Area[]) => [...new Set(areas.flatMap((a) => AREA_JOINTS[a]))] as Joint[];
  return {
    gym: g,
    exercises,
    prefs: p,
    sore: joints([...inj.filter((i) => i.now).map((i) => i.area), ...stops.map((s) => s.area)]),
    careful: joints(inj.filter((i) => !i.now).map((i) => i.area)),
    stopped: stops.map((s) => s.exerciseId),
    chosen,
  };
}

/** For good, until I choose again. The answer is the undo. */
export async function chooseForGood(choice: Record<string, string>, today = dayKey()): Promise<() => Promise<void>> {
  const before = await getMeta<Record<string, string>>('slotChoices', {});
  const days = await getMeta<Record<string, string>>('slotChosenOn', {});
  await setMeta('slotChoices', { ...before, ...choice });
  await setMeta('slotChosenOn', { ...days, ...Object.fromEntries(Object.keys(choice).map((k) => [k, today])) });
  return async () => {
    await setMeta('slotChoices', before);
    await setMeta('slotChosenOn', days);
  };
}

/** §5.4 exercises done with "3 seconds down, 1 second pause". */
export const slowOn = () => getMeta<Record<string, boolean>>('slowOn', {});
export const setSlow = async (exerciseId: string, on: boolean) => setMeta('slowOn', { ...(await slowOn()), [exerciseId]: on });

/** §5.4 "A second heavy set?", asked once per main lift. */
export const secondHeavy = () => getMeta<Record<string, 'yes' | 'no'>>('secondHeavy', {});
export const answerSecondHeavy = async (exerciseId: string, a: 'yes' | 'no') => setMeta('secondHeavy', { ...(await secondHeavy()), [exerciseId]: a });

/** §5.3 lifts I have no old record for: "I don't know" is asked once. */
export const noRecord = () => getMeta<Record<string, boolean>>('noRecord', {});
/** §5.3 "What could you lift before?", answered before the first workout with a lift. */
export const saveOldRecord = (exerciseId: string, weight: number, reps: number) => db.pastRecords.put({ id: newId(), exerciseId, weight, reps, when: 'Before Rack', exact: false } as never);
export const setNoRecord = async (exerciseId: string) => setMeta('noRecord', { ...(await noRecord()), [exerciseId]: true });

/** §5.4 exercises I was asked about because the weight runs out, once each. */
export const outgrownAsked = () => getMeta<Record<string, boolean>>('outgrownAsked', {});
export const answerOutgrown = async (exerciseId: string) => setMeta('outgrownAsked', { ...(await outgrownAsked()), [exerciseId]: true });

/** §5.2 the dumbbells in a gym saved before 0.16 may still be the old preset: asked once, never changed by itself. */
export async function gymToCheck(): Promise<Gym | undefined> {
  if (await getMeta('gymChecked', false)) return undefined;
  const g = await activeGym();
  return (await db.equipmentProfiles.count()) > 0 && g.dumbbells.kind === 'adjustable' && g.dumbbells.max === OLD_PRESET_MAX_KG ? g : undefined;
}
export const gymIsRight = () => setMeta('gymChecked', true);

/** §5.2 "If a default changes, tell me once": what the light dumbbells changed, until I've seen it. */
export async function changedNow(): Promise<ChangedDefault[]> {
  const settings = await getSettings();
  if (!settings || (await getMeta('defaultsSeen', false))) return [];
  return changedDefaults(programme(settings.programmeId), await fillContext());
}
export const defaultsSeen = () => setMeta('defaultsSeen', true);
/** §5.2 the three slots that ask for something else since 31 December 2026, until I've seen it. */
export async function spreadNow(): Promise<ChangedDefault[]> {
  const settings = await getSettings();
  if (!settings || (await getMeta('spreadSeen', false))) return [];
  return spreadChanges(programme(settings.programmeId), await fillContext());
}
export const spreadSeen = () => setMeta('spreadSeen', true);

// ---- History ----

export async function doneSessions(): Promise<SessionRow[]> {
  return ((await db.sessions.where('status').equals('done').toArray()) as unknown as SessionRow[]).sort((a, b) => a.startedAt - b.startedAt);
}

export async function asDone(sessions?: SessionRow[]): Promise<DoneSession[]> {
  const list = sessions ?? (await doneSessions());
  const ex = new Map((await allExercises()).map((e) => [e.id, e]));
  return list.map((s) => ({
    day: s.day,
    templateId: s.templateId,
    muscles: [...new Set(s.items.filter((i) => !i.skipped).flatMap((i) => ex.get(i.exerciseId)?.muscles ?? []))],
  }));
}

/** Rows → what the rules look at: one entry per exercise and role per finished session. */
export function toHistory(sessions: SessionRow[], sets: SetRow[]): ExerciseHistory[] {
  const bySession = new Map<string, SetRow[]>();
  for (const s of sets) bySession.set(s.sessionId, [...(bySession.get(s.sessionId) ?? []), s]);
  const out: ExerciseHistory[] = [];
  for (const s of sessions) {
    if (s.status !== 'done') continue;
    const rows = (bySession.get(s.id) ?? []).sort((a, b) => a.at - b.at);
    for (const item of s.items) {
      const mine = rows.filter((r) => r.itemKey === item.key);
      if (!mine.length) continue;
      out.push({
        day: s.day,
        sessionId: s.id,
        exerciseId: item.exerciseId,
        role: item.role,
        reps: item.reps,
        base: item.base,
        lighterOff: item.lighterOff,
        back: item.back,
        sets: mine.map((r): LoggedSet => ({ kind: r.kind, weight: r.weight, band: r.band, reps: r.reps, reserve: r.reserve })),
        pain: item.pain,
        slow: item.slow,
        reentry: !!s.easy || s.phase.startsWith('Re-entry'),
        easy: s.easy,
        light: s.lightOnly,
        lighterWeek: s.lighterWeek || s.sore === 'very' || undefined,
      });
    }
  }
  return out;
}

export async function historyFor(exerciseId: string): Promise<ExerciseHistory[]> {
  const sets = (await db.sets.where('exerciseId').equals(exerciseId).toArray()) as unknown as SetRow[];
  const ids = [...new Set(sets.map((s) => s.sessionId))];
  const sessions = ((await db.sessions.bulkGet(ids)) as unknown as (SessionRow | undefined)[]).filter((s): s is SessionRow => !!s);
  return toHistory(sessions, sets).filter((h) => h.exerciseId === exerciseId);
}

/** Pain of 3 or more in this movement since the exercise was last done (§5.6: no progress next time). */
export async function painSinceLast(e: Exercise, history: ExerciseHistory[], role: Role): Promise<boolean> {
  const last = [...history].filter((h) => h.role === role).sort((a, b) => (a.day < b.day ? 1 : -1))[0];
  if (last?.pain) return true;
  const since = last?.day ?? '0000';
  const logs = (await db.painLogs.where('day').aboveOrEqual(since).toArray()) as unknown as { exerciseId?: string; level: number; pattern?: string }[];
  return logs.some((l) => l.level >= 3 && (l.exerciseId === e.id || l.pattern === e.pattern));
}

/** §5.4 rule 4: pain in this movement in the last 2 weeks. */
export async function painLately(e: Exercise, history: ExerciseHistory[], today: string): Promise<boolean> {
  const from = addDays(today, -BIG_JUMP_PAIN_DAYS);
  if (history.some((h) => h.pain && h.day >= from)) return true;
  const logs = (await db.painLogs.where('day').aboveOrEqual(from).toArray()) as unknown as { exerciseId?: string; level: number; pattern?: string }[];
  return logs.some((l) => l.level >= 3 && (l.exerciseId === e.id || l.pattern === e.pattern));
}

export async function pastRecords(exerciseId?: string): Promise<(PastRecord & { id: string })[]> {
  const rows = (exerciseId ? await db.pastRecords.where('exerciseId').equals(exerciseId).toArray() : await db.pastRecords.toArray()) as unknown as (PastRecord & { id: string })[];
  return rows;
}

export const programmeFor = (s: TrainingSettings) => programme(s.programmeId);
