import {
  backHomeDue,
  defaultTracking,
  defaultWeeks,
  endQuestion,
  gapQuestion,
  PHASE_NAMES,
  phaseNow,
  phaseText,
  planned,
  startDay,
  trainingPhaseOf,
  type EndQuestion,
  type Pause,
  type Phase,
  type PhaseNow,
  type Tracking,
} from '../engine/phases';
import { BREAK_WEEKS, EXTEND_WEEKS, FIRST_PLAN, GAP } from '../engine/tuning';
import type { PhaseType, TrainingPhase } from '../engine/types';
import { addDays, dayKey, daysBetween } from './day';
import { db, getMeta, newId, setMeta } from './db';
import { getSettings, inLighterWeek, reentryWeeksForGap } from './training';

/**
 * §2 phases and §6.7 pauses on the phone. The rules live in engine/phases.ts; this file reads
 * and writes the rows, and does each change in one place so every screen behaves the same.
 */

/** All phases. A return's Re-entry (not one put in between, which has a fixed end) knows its first workout. */
export async function allPhases(): Promise<Phase[]> {
  const rows = (await db.phases.toArray()) as unknown as Phase[];
  return Promise.all(rows.map(async (p) => (p.type === 'reentry' && p.start && !p.resumes ? { ...p, firstWorkout: await firstWorkout(p.start) } : p)));
}
/** The first real workout from this day on. Band sessions on vacation don't count (§5.4). */
async function firstWorkout(from: string): Promise<string | null> {
  const real = (s: unknown) => !(s as { lightOnly?: boolean }).lightOnly && (s as { status: string }).status !== 'discarded';
  return ((await db.sessions.where('day').aboveOrEqual(from).filter(real).first()) as { day: string } | undefined)?.day ?? null;
}
export const allPauses = async () => (await db.pauses.toArray()) as unknown as Pause[];
export const putPhase = ({ firstWorkout: _, ...p }: Phase) => db.phases.put(p as never);
const putPause = (p: Pause) => db.pauses.put(p as never);

export interface Steer {
  today: string;
  phases: Phase[];
  pauses: Pause[];
  now?: PhaseNow;
  /** "Cut · week 3 of 8", "Paused · away until 10 Jan". */
  label: string;
  training: TrainingPhase;
  lighterWeek: boolean;
}

const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const dayName = (d: string) => DAY.format(new Date(`${d}T12:00`)).replace(',', '');
const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

export function pauseText(p: Pause): string {
  if (p.kind === 'ill') return 'Paused · ill';
  // Short enough for the phase line next to the week's squares.
  return p.until ? `Paused · away until ${SHORT.format(new Date(`${p.until}T12:00`))}` : 'Paused · away';
}

/** Where I am today, in one read. */
export async function steer(today = dayKey()): Promise<Steer> {
  const [phases, pauses, settings] = await Promise.all([allPhases(), allPauses(), getSettings()]);
  const now = phaseNow(phases, pauses, today);
  const lighterWeek = !!settings && inLighterWeek(settings, today);
  const label = !now ? 'Maintain' : now.paused ? pauseText(now.paused) : phaseText(now) + (lighterWeek ? ' · lighter week' : '');
  return { today, phases, pauses, now, label, training: trainingPhaseOf(now), lighterWeek };
}

/** A meal that's only planned (§6.2) isn't something I logged. */
const notPlanned = (e: unknown) => !(e as { planned?: boolean }).planned;

/** Did anything of today already depend on the old phase (food logged, a workout)? */
export async function usedToday(today = dayKey()) {
  const food = await db.foodLog.where('day').equals(today).filter(notPlanned).count();
  const sessions = await db.sessions.where('day').equals(today).count();
  return food + sessions > 0;
}

const make = (type: PhaseType, o: Partial<Phase> = {}): Phase => ({
  id: newId(),
  type,
  weeks: defaultWeeks(type),
  tracking: defaultTracking(type),
  createdAt: Date.now(),
  ...o,
});

/** The suggested first plan after Re-entry (§2), as a proposal I can edit. */
export const firstPlan = (): Phase[] => FIRST_PLAN.map((x, k) => make(x.type, { weeks: x.weeks, order: k + 1, proposal: true }));

/**
 * Phases from the quick start: Re-entry for the weeks the layoff calls for, then the suggested
 * plan as a proposal.
 */
export async function startPhases(reentryWeeks: number, today = dayKey()) {
  if ((await db.phases.count()) > 0) return;
  await db.phases.bulkPut([make('reentry', { start: today, weeks: reentryWeeks }), ...firstPlan()] as never[]);
}

/**
 * Stage 2 kept the Re-entry in the training settings and Maintain or Cut in the eating settings.
 * The first time Stage 3 opens, that becomes phases: the Re-entry as it was, then Maintain or Cut
 * from the day it ended. Runs once; does nothing when there are phases already.
 */
export async function ensurePhases(today = dayKey()) {
  if ((await db.phases.count()) > 0) return;
  const s = await getSettings();
  if (!s) return;
  const eating = await getMeta<{ mode?: string; proteinPerKg?: number } | null>('eating', null);
  const end = addDays(s.reentryStart, s.reentryWeeks * 7);
  const rows: Phase[] = [];
  if (s.reentryWeeks > 0) rows.push(make('reentry', { start: s.reentryStart, weeks: s.reentryWeeks, end: end <= today ? end : undefined }));
  const protein = eating?.proteinPerKg !== undefined ? { proteinPerKg: eating.proteinPerKg } : {};
  if (end <= today || s.reentryWeeks === 0) {
    const from = s.reentryWeeks === 0 ? s.reentryStart : end;
    rows.push(eating?.mode === 'cut' ? make('cut', { start: from, ...protein }) : make('maintain', { start: from, ...protein }));
  } else rows.push(...firstPlan().map((p) => (p.type === 'cut' ? { ...p, ...protein } : p)));
  await db.phases.bulkPut(rows as never[]);
}

/** The plan: phases not started yet, in order. */
export const planOf = (phases: Phase[]) => planned(phases);

export async function savePlan(plan: Phase[]) {
  const old = planned(await allPhases());
  await db.transaction('rw', db.phases, async () => {
    for (const p of old) if (!plan.some((x) => x.id === p.id)) await db.phases.delete(p.id);
    for (const [k, p] of plan.entries()) await putPhase({ ...p, start: undefined, order: k + 1, proposal: false });
  });
}

export async function confirmPlan() {
  for (const p of planned(await allPhases())) if (p.proposal) await putPhase({ ...p, proposal: false });
}

export interface PhaseChoice {
  type: PhaseType;
  weeks?: number;
  why?: string;
  tracking?: Tracking;
  /** Start this planned phase instead of a new one. */
  plannedId?: string;
}

/**
 * Change phase (§2). Starts today if nothing of today depends on the old one yet, otherwise
 * tomorrow morning. The old phase ends; an inserted phase it was holding for ends with it.
 * Returns the first day.
 */
export async function changePhase(c: PhaseChoice, today = dayKey()): Promise<string> {
  const from = startDay(today, await usedToday(today));
  const phases = await allPhases();
  const base = c.plannedId ? phases.find((p) => p.id === c.plannedId) : undefined;
  const next: Phase = base
    ? { ...base, start: from, order: undefined, proposal: false, weeks: c.weeks ?? base.weeks, why: c.why ?? base.why, tracking: c.tracking ?? base.tracking }
    : make(c.type, { start: from, weeks: c.weeks ?? defaultWeeks(c.type), why: c.why, tracking: c.tracking ?? defaultTracking(c.type) });
  await db.transaction('rw', db.phases, async () => {
    // Everything that covers the new start ends there: the current phase and what it was holding.
    // One that would be left with no days at all (it started that same day) goes.
    for (const p of phases) {
      if (p.id === next.id || !p.start || p.start > from || (p.end !== undefined && p.end <= from)) continue;
      if (p.start === from) await db.phases.delete(p.id);
      else await putPhase({ ...p, end: from });
    }
    await putPhase(next);
  });
  if (from === today) await retargetToday();
  const { logChange } = await import('./targets');
  await logChange('phase', undefined, PHASE_NAMES[next.type], c.why ?? 'phase changed');
  await (await import('./goals')).goalsForPhase(next, today);
  return from;
}

/**
 * Insert a phase that holds the current one: an easier Re-entry after a gap (§5.4) or 2 weeks at
 * maintenance in a long Cut (§2). It ends by itself after its weeks; the held phase carries on.
 */
export async function insertPhase(type: PhaseType, weeks: number, today = dayKey()): Promise<string> {
  const from = startDay(today, await usedToday(today));
  const phases = await allPhases();
  const pauses = await allPauses();
  const n = phaseNow(phases, pauses, from);
  // Hold the phase underneath, never another inserted one.
  const held = n?.then ?? n?.phase;
  if (n?.phase.resumes) await putPhase({ ...n.phase, end: from });
  await putPhase(make(type, { start: from, weeks, end: addDays(from, weeks * 7), resumes: held?.id, tracking: held?.tracking ?? defaultTracking(type) }));
  if (from === today) await retargetToday();
  return from;
}

/** §2 the end question: extend, move on, or 2 weeks at maintenance first; or not now. */
export async function endQuestionNow(today = dayKey()): Promise<EndQuestion | undefined> {
  const phases = await allPhases();
  const pauses = await allPauses();
  // An inserted phase ends by itself and hands back; nothing to ask.
  if (phaseNow(phases, pauses, today)?.phase.resumes) return undefined;
  return endQuestion(phases, pauses, today);
}

export type EndAnswer = 'extend' | 'next' | 'break' | 'later' | 'keep-cutting';

export async function answerEnd(a: EndAnswer, q: EndQuestion, today = dayKey()) {
  const s = await steer(today);
  const cur = s.now?.phase;
  if (!cur) return;
  if (a === 'extend') return putPhase({ ...cur, weeks: (s.now!.weeks ?? 0) + EXTEND_WEEKS, askAfter: undefined, end: cur.end && addDays(cur.end, EXTEND_WEEKS * 7) });
  if (a === 'later') return putPhase({ ...cur, askAfter: addDays(today, 3) });
  if (a === 'keep-cutting') return putPhase({ ...cur, askAfter: addDays(today, 14) });
  if (a === 'break') {
    // In a long Cut: the Cut waits. At its planned end: Maintain for 2 weeks, then I choose again.
    if (q.reason === 'long-cut') return insertPhase('maintain', BREAK_WEEKS, today);
    return changePhase({ type: 'maintain', weeks: BREAK_WEEKS }, today);
  }
  // Move on: an inserted phase hands back to the one it held; otherwise the plan's next.
  const next = q.next;
  if (next && typeof next !== 'string' && next.start) {
    await putPhase({ ...cur, end: startDay(today, await usedToday(today)) });
    return retargetToday();
  }
  if (next && typeof next !== 'string') return changePhase({ type: next.type, plannedId: next.id }, today);
  return changePhase({ type: (next as PhaseType | undefined) ?? 'maintain' }, today);
}

export async function updatePhase(id: string, patch: Partial<Phase>) {
  const p = (await db.phases.get(id)) as unknown as Phase | undefined;
  if (p) await putPhase({ ...p, ...patch });
}

// ---- Pauses (§6.7) ----

export async function startPause(kind: Pause['kind'], o: { until?: string; level?: Pause['level'] } = {}, today = dayKey()) {
  const p: Pause = { id: newId(), kind, start: today, until: kind === 'vacation' ? o.until : undefined, level: o.level ?? 'meals' };
  await putPause(p);
  await syncReminders();
  return p;
}

export async function updatePause(id: string, patch: Partial<Pause>) {
  const p = (await db.pauses.get(id)) as unknown as Pause | undefined;
  if (p) await putPause({ ...p, ...patch });
}

export interface BackHome {
  /** "Week 4 of your Cut continues." */
  text: string;
  /** Easier weeks first, if the gap rules call for it (§5.4). */
  reentryWeeks: number;
}

/**
 * Back home, or better (§6.7). The phase carries on with the same weeks left. An inserted phase
 * that ran into the pause moves its end by the paused days. After 28+ days without real weights,
 * one or two easier weeks first. After being ill, the first session back is a Short one.
 */
export async function endPause(today = dayKey()): Promise<BackHome | undefined> {
  const pauses = await allPauses();
  const p = pauses.find((x) => x.start <= today && x.end === undefined);
  if (!p) return undefined;
  const days = daysBetween(p.start, today);
  await putPause({ ...p, end: today });
  await syncReminders();
  for (const ph of await allPhases()) if (ph.resumes && ph.end && ph.end > p.start) await putPhase({ ...ph, end: addDays(ph.end, days) });
  if (p.kind === 'ill') await setMeta('shortNext', true);
  const sessions = ((await db.sessions.where('status').equals('done').toArray()) as unknown as { day: string; lightOnly?: boolean }[]).filter((s) => !s.lightOnly);
  const lastReal = sessions.map((s) => s.day).sort().pop();
  const gap = lastReal ? daysBetween(lastReal, today) : 0;
  const weeks = gap >= GAP.reentryFrom ? reentryWeeksForGap(gap) : 0;
  const s = await steer(today);
  const n = s.now;
  const name = n ? PHASE_NAMES[n.phase.type] : 'phase';
  const cont = n ? `week ${n.week} of your ${name}` : 'your plan';
  if (weeks > 0 && n?.phase.type !== 'reentry') {
    await insertPhase('reentry', weeks, today);
    return { text: `${weeks === 1 ? 'One easier week' : `${weeks} easier weeks`} first, then ${cont}.`, reentryWeeks: weeks };
  }
  await retargetToday();
  return { text: `${cap(cont)} continues.`, reentryWeeks: 0 };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const backHome = (p: Pause | undefined, today = dayKey()) => backHomeDue(p, today);

// ---- "If I simply disappear" (§6.7) ----

/** The last day with any entry: food, a weigh-in or a workout. */
export async function lastEntryDay(before = dayKey()): Promise<string | undefined> {
  const days = await Promise.all([
    db.foodLog.where('day').below(before).reverse().filter(notPlanned).first(),
    db.weighIns.where('day').below(before).last(),
    db.sessions.where('day').below(before).last(),
  ]);
  return (days as ({ day: string } | undefined)[]).map((d) => d?.day).filter((d): d is string => !!d).sort().pop();
}

export async function gapNow(today = dayKey()) {
  const [last, answered, pauses] = await Promise.all([lastEntryDay(today), getMeta<string | null>('gapAnswered', null), allPauses()]);
  if (await usedToday(today)) return undefined;
  if ((await db.weighIns.where('day').equals(today).count()) > 0) return undefined;
  return gapQuestion(last, today, answered ?? undefined, pauses);
}

export type GapAnswer = 'away' | 'ill' | 'not-logging';

/** One tap files the gap: away and ill become a pause after the fact, so those days don't count. */
export async function answerGap(a: GapAnswer, gap: { from: string }, today = dayKey()) {
  const last = await lastEntryDay(today);
  await setMeta('gapAnswered', last ?? today);
  await setMeta('gapAnsweredOn', today);
  if (a === 'not-logging') return;
  await putPause({ id: newId(), kind: a === 'away' ? 'vacation' : 'ill', start: gap.from, end: today, level: 'off', filed: true });
  if (a === 'ill') await setMeta('shortNext', true);
}

/** §6.7 no reminders on a pause unless I switch one on: Android gets the list again. */
async function syncReminders() {
  await (await import('./reminders')).syncReminders();
}

/** Today's targets follow a phase change made before anything was logged. */
async function retargetToday() {
  const { retarget } = await import('./targets');
  await retarget();
}

// ---- What Today shows about phases, pauses, the review and goals (§10.1) ----

export interface TodaySteer {
  st: Steer;
  gap?: { from: string; to: string; days: number };
  /** The gap was answered today: one action, no backlog (§6.7). */
  afterGap: boolean;
  backHome: boolean;
  end?: EndQuestion;
  review?: { first: string; day: string };
  proposal: boolean;
  /** The first session back after being ill is a Short one. */
  shortNext: boolean;
}

export async function todaySteer(now = Date.now()): Promise<TodaySteer> {
  const today = dayKey(now);
  const st = await steer(today);
  const { reviewDue } = await import('./review');
  const paused = st.now?.paused;
  return {
    st,
    gap: paused ? undefined : await gapNow(today),
    afterGap: (await getMeta<string | null>('gapAnsweredOn', null)) === today,
    backHome: backHomeDue(paused, today),
    end: paused ? undefined : await endQuestionNow(today),
    review: await reviewDue(now),
    proposal: !paused && planned(st.phases).some((p) => p.proposal) && !(await getMeta<boolean>('proposalSeen', false)),
    shortNext: await getMeta<boolean>('shortNext', false),
  };
}
