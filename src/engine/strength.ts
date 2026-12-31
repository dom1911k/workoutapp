import { CALIBRATION_REPS, CALIBRATION_STOP_RESERVE, E1RM_DIVISOR, E1RM_MAX_REPS_PLUS_RESERVE, EASY_RESERVE, FIRST_GUESS_SHARE, LEVEL_SESSIONS, SECOND_HEAVY } from './tuning';
import { addDays } from '../lib/day';
import type { ExerciseHistory, LoggedSet, PastRecord } from './types';

/**
 * §5.3 estimated max: weight × (1 + (reps + reserve) / 30), only when reps + reserve ≤ 12.
 * A reserve of 5 means "5+". Without a reserve (an old record from memory) it counts as 0.
 */
export function estimatedMax(weight: number | undefined, reps: number, reserve = 0): number | undefined {
  if (weight === undefined || weight <= 0 || reps <= 0) return undefined;
  if (reps + reserve > E1RM_MAX_REPS_PLUS_RESERVE) return undefined;
  return weight * (1 + (reps + reserve) / E1RM_DIVISOR);
}

/** The weight that should give `reps` with `reserve` left, from an estimated max. */
export const weightFor = (max: number, reps: number, reserve: number) => max / (1 + (reps + reserve) / E1RM_DIVISOR);

/**
 * The best estimated max among one exercise's sets from one session, in the order done (warm-ups
 * don't count). Only some sets get the question, so:
 * - A set without an answer had at least as many left as a later answered set with the same or
 *   more weight and as many reps or more: tiredness only adds up. Without any such answer it
 *   counts as 0 left, the careful side. (Counting every unasked set as 0 left made the estimate
 *   drop whenever the rep range went down, though nothing got weaker.)
 * - When "5+" or that rule would pass the formula's limit of 12, it counts as exactly 12: still
 *   on the careful side, and the set isn't lost.
 */
export function bestOf(sets: LoggedSet[]): number | undefined {
  let best: number | undefined;
  for (const m of setMaxes(sets)) if (m !== undefined && (best === undefined || m > best)) best = m;
  return best;
}

/** Each set's estimated max by the rules above (undefined for warm-ups and sets the formula can't use). Records use it too, so a best never disagrees with the trend. */
export function setMaxes(sets: LoggedSet[]): (number | undefined)[] {
  return sets.map((s, i) => {
    if (s.kind === 'warmup' || s.reps > E1RM_MAX_REPS_PLUS_RESERVE) return undefined;
    return estimatedMax(s.weight, s.reps, Math.min(leftAfter(sets, i) ?? 0, E1RM_MAX_REPS_PLUS_RESERVE - s.reps));
  });
}
/** How many more after this set: my answer, or what a later one says about it. "10+" in a test set counts like "5+" (§5.3). */
function leftAfter(sets: LoggedSet[], i: number): number | undefined {
  const s = sets[i];
  let left = s.reserve;
  if (left === undefined)
    for (const l of sets.slice(i + 1))
      if (l.kind !== 'warmup' && l.reserve !== undefined && (l.weight ?? 0) >= (s.weight ?? 0) && l.reps >= s.reps) left = Math.min(left ?? Infinity, l.reserve);
  return left === undefined ? undefined : Math.min(left, EASY_RESERVE);
}
/**
 * §8 a lift's best estimated max over a week's sessions. `open`: it's only "at least this much",
 * because 5 or more were still left (30 December 2026). `heaviest`: the most on the bar that week.
 */
export function weekBest(sessions: LoggedSet[][]): { best?: number; open: boolean; heaviest?: number } {
  let best: number | undefined;
  let open = false;
  for (const sets of sessions)
    setMaxes(sets).forEach((m, i) => {
      if (m === undefined || m < (best ?? 0)) return;
      best = m;
      open = (leftAfter(sets, i) ?? 0) >= EASY_RESERVE;
    });
  const heaviest = Math.max(...sessions.flat().filter((s) => s.kind !== 'warmup' && s.reps > 0).map((s) => s.weight ?? 0));
  return { best, open, ...(heaviest > 0 && { heaviest }) };
}

/**
 * §5.3 a session that only looked for the weight and didn't find it: every test set was easy, "5 or
 * more left" (30 December 2026). Its estimate is a floor, not a level.
 */
export function notFound(h: ExerciseHistory): boolean {
  const sets = h.sets.filter((s) => s.kind !== 'warmup');
  const tests = sets.filter((s) => s.kind === 'calibration');
  return tests.length > 0 && tests.every((s) => s.reps >= CALIBRATION_REPS) && !sets.some((s) => s.reserve !== undefined && s.reserve <= CALIBRATION_STOP_RESERVE);
}
/**
 * A session that only says "at least this much": it didn't find the weight, or it was easy on
 * purpose (an easy week, a lighter week, a lighter day) and nothing in it came near the limit.
 * Easy sessions are a floor, not my level (31 December 2026).
 */
export function floorOnly(h: ExerciseHistory): boolean {
  if (notFound(h)) return true;
  if (!h.easy && !h.lighterWeek) return false;
  return !h.sets.some((s) => s.kind !== 'warmup' && ((s.reserve !== undefined && s.reserve < EASY_RESERVE) || s.reps < h.reps[0]));
}
/** Without those, as soon as there's another one. */
export const known = (history: ExerciseHistory[]) => (history.some((h) => !h.light && !floorOnly(h)) ? history.filter((h) => !floorOnly(h)) : history);

/**
 * §5.3 current level: the average of the best set from the last 3 times I did the lift, any
 * role, only with real weights. Undefined when no session has a usable set.
 */
export function currentLevel(history: ExerciseHistory[]): number | undefined {
  const bests = [...known(history)]
    .filter((h) => !h.light)
    .sort((a, b) => (a.day < b.day ? 1 : -1))
    .map((h) => bestOf(h.sets))
    .filter((m): m is number => m !== undefined)
    .slice(0, LEVEL_SESSIONS);
  return bests.length ? bests.reduce((a, b) => a + b, 0) / bests.length : undefined;
}

/** The best estimated max among old records for a lift. */
export function bestRecord(records: PastRecord[]): number | undefined {
  let best: number | undefined;
  for (const r of records) {
    const m = estimatedMax(r.weight, r.reps);
    if (m !== undefined && (best === undefined || m > best)) best = m;
  }
  return best;
}

/**
 * §5.3 first guess for a set of 8: a share of the old best estimated max, by how long ago I
 * last trained. Never today's weight by itself: calibration starts below it.
 */
export const firstGuess = (oldBest: number): number => oldBest * FIRST_GUESS_SHARE;

/**
 * §5.4 has this main lift stood still for 6 weeks? The best estimated max of its heavy sessions in
 * that time is no better than the one before. Only what came after the last easy week counts, so
 * the way back after a break is never "standing still".
 */
export function standsStill(history: ExerciseHistory[], today: string): boolean {
  const all = history.filter((h) => !h.light).sort((a, b) => (a.day < b.day ? -1 : 1));
  const after = all.slice(all.map((h) => !!h.easy || !!h.back).lastIndexOf(true) + 1);
  const heavy = known(after.filter((h) => h.role === 'heavy' && !h.lighterWeek));
  const from = addDays(today, -7 * SECOND_HEAVY.weeks);
  const best = (hs: ExerciseHistory[]) => Math.max(...hs.map((h) => bestOf(h.sets) ?? 0));
  const [old, late] = [heavy.filter((h) => h.day <= from), heavy.filter((h) => h.day > from)];
  return old.length > 0 && late.length >= SECOND_HEAVY.sessions && best(late) <= best(old) + 0.01;
}
