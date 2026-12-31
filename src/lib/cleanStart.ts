import { CLEAN_START, fromPhase, goalAgain, goes, META_GOES, settingsAgain, tablesThatGo, type CleanStart } from '../engine/cleanStart';
import { active, presetGoals, type Goal } from '../engine/goals';
import { programme } from '../engine/programme';
import { GOALS_ACTIVE_MAX } from '../engine/tuning';
import type { PhaseType } from '../engine/types';
import { BACKUP_PHOTOS, RESTORED_AT } from './backup';
import { forgetAsk } from './claudeApp';
import { dayKey } from './day';
import { BACKUP_TABLES, db, getMeta, newId, type RackDB } from './db';
import { freshPhases } from './phases';
import { activeSession } from './session';
import { clockOf, tick } from './stamps';
import { targetsFor } from './targets';
import type { Layoff } from '../engine/easy';
import { stepsFor, type TrainingSettings } from './training';

/** §11.2 the clean start on the phone. What goes and what stays is in engine/cleanStart.ts. */

export interface CleanPreview {
  /** What goes, the nonzero ones: "14 food entries", "3 workouts". */
  goes: string[];
  /** Waist measurements and progress photos, which go only if I tick them. */
  measures: number;
  /** Photos are in my backups. */
  photosSaved: boolean;
  /** A workout is open: finish it first. */
  open: boolean;
}

const n = (count: number, one: string, many = `${one}s`) => (count ? [`${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`] : []);

export async function cleanPreview(): Promise<CleanPreview | undefined> {
  const s = await getMeta<TrainingSettings | null>('training', null);
  if (!s) return undefined;
  const [food, workouts, weighIns, activities, reviews, pots, pauses, notes, stories, measures] = await Promise.all([
    db.foodLog.filter((e) => (e as { kind?: string }).kind === 'food').count(),
    db.sessions.where('status').equals('done').count(),
    db.weighIns.count(),
    db.activities.count(),
    db.reviews.count(),
    db.pots.count(),
    db.pauses.count(),
    db.notesThatWorked.filter((r) => r.from === 'review').count(),
    db.notesThatWorked.filter((r) => r.from === 'phase').count(),
    db.measurements.count(),
  ]);
  return {
    goes: [
      ...n(food, 'food entry', 'food entries'),
      ...n(workouts, 'workout'),
      ...n(weighIns, 'weigh-in'),
      ...n(activities, 'hike or other activity', 'hikes and other activities'),
      ...n(reviews, 'weekly review'),
      ...n(notes, 'note from a review', 'notes from reviews'),
      ...n(stories, 'phase you saved', 'phases you saved'),
      ...n(pots, 'cooked pot'),
      ...n(pauses, 'pause'),
    ],
    measures,
    photosSaved: await getMeta(BACKUP_PHOTOS, false),
    open: !!(await activeSession()),
  };
}

/** Removes and starts again, all or nothing. The backup comes before this: see startClean. `layoff`: when I last trained regularly, asked again there. */
export async function wipe(d: RackDB, o: { layoff: Layoff; measures?: boolean; day?: string }): Promise<void> {
  const day = o.day ?? dayKey();
  const c = { ...(o.measures ? { measures: true as const } : {}) };
  await d.transaction('rw', [...BACKUP_TABLES, 'stamps'].map((t) => d.table(t)), async () => {
    const theirs = new Set(fromPhase((await d.goals.toArray()) as unknown as Goal[]).map((g) => g.id));
    for (const t of tablesThatGo(c)) {
      const rows = (await d.table(t).toArray()) as Record<string, unknown>[];
      const key = d.table(t).schema.primKey.keyPath as string;
      const keys = rows.filter((r) => goes(c, t, r) || (t === 'goals' && theirs.has(r.id as string))).map((r) => r[key] as string);
      if (keys.length) await d.table(t).bulkDelete(keys);
    }
    await d.meta.bulkDelete([...META_GOES, 'taps']);
    // Everything up to here is old, also what another device only sends later.
    await d.meta.put({ key: CLEAN_START, value: { at: tick(clockOf(d)), day, ...c } satisfies CleanStart });

    const s = (await d.meta.get('training'))?.value as TrainingSettings;
    const steps = stepsFor(o.layoff);
    await d.meta.put({ key: 'training', value: { ...settingsAgain(s, day, steps.length), layoff: o.layoff } });
    const phases = freshPhases(steps, day);
    await d.phases.bulkPut(phases as never[]);
    // My own goals carry on from today, in the new phase.
    for (const g of active((await d.goals.toArray()) as unknown as Goal[])) await d.goals.put(goalAgain(g, day, phases[0].id) as never);
    // Going back to the backup needs the photos of the meals that went: they stay for a while (lib/photos.ts).
    await d.meta.put({ key: RESTORED_AT, value: Date.now() });
  });
}

/** The first phase's own goals next to mine: at most three together, and mine stays the main one. */
async function firstGoals(today: string) {
  const mine = active((await db.goals.toArray()) as unknown as Goal[]);
  const phase = (await db.phases.toArray()).find((p) => p.start) as { id: string; type: PhaseType } | undefined;
  const s = await getMeta<TrainingSettings | null>('training', null);
  if (!phase || !s) return;
  const preset = presetGoals(phase.type, { phaseId: phase.id, today, proteinTarget: (await targetsFor(today))?.protein, perWeek: programme(s.programmeId).sessions.length }, newId);
  const free = preset.filter((g) => !mine.some((x) => x.kind === g.kind)).slice(0, Math.max(0, GOALS_ACTIVE_MAX - mine.length));
  const main = mine.some((g) => g.main);
  await db.goals.bulkPut(free.map((g) => ({ ...g, main: !main && !!g.main })) as never[]);
}

/**
 * The button. `backup` writes the copy and says its name; if it throws, nothing is deleted.
 * Returns that name.
 */
export async function startClean(backup: () => Promise<string>, o: { layoff: Layoff; measures?: boolean }): Promise<string> {
  if (await activeSession()) throw new Error('A workout is still open. Finish it first.');
  const name = await backup();
  await wipe(db, o);
  await firstGoals(dayKey());
  forgetAsk();
  return name;
}
