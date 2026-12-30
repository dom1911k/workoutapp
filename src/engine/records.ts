import { estimatedMax, setMaxes } from './strength';
import { E1RM_MAX_REPS_PLUS_RESERVE } from './tuning';
import type { ExerciseHistory, LoggedSet, PastRecord } from './types';

/**
 * §5.5, §9: any set can be a record, and the app notices by itself. Two kinds: all-time (old
 * records included) and since my return (only what's logged in Rack). Compared by estimated max,
 * so 50 × 8 can beat 55 × 3. Each set is estimated the way the trend does it (setMaxes): an easy
 * "5+" set counts at the formula's limit instead of being dropped, so "best since your return"
 * and the way-back chart always agree.
 */

export interface Best {
  max: number;
  weight: number;
  reps: number;
  day?: string;
  /** From an earlier record I added. */
  old?: PastRecord;
}

// On a tie the set with more reps actually done wins: less of it is estimated. The same set then
// shows everywhere, whatever order the history comes in.
const better = (a: Best | undefined, b: Best) => !a || b.max > a.max + 0.01 || (b.max > a.max - 0.01 && b.reps > a.reps);

function bestIn(history: ExerciseHistory[]): Best | undefined {
  let best: Best | undefined;
  for (const h of history) {
    if (h.light) continue;
    const maxes = setMaxes(h.sets);
    h.sets.forEach((s, i) => {
      const max = maxes[i];
      if (max !== undefined && s.weight !== undefined && better(best, { max, weight: s.weight, reps: s.reps })) best = { max, weight: s.weight, reps: s.reps, day: h.day };
    });
  }
  return best;
}

export function bests(history: ExerciseHistory[], old: PastRecord[]): { allTime?: Best; sinceReturn?: Best } {
  const sinceReturn = bestIn(history);
  let allTime = sinceReturn;
  for (const r of old) {
    const max = estimatedMax(r.weight, r.reps);
    if (max !== undefined && better(allTime, { max, weight: r.weight, reps: r.reps })) allTime = { max, weight: r.weight, reps: r.reps, old: r };
  }
  return { allTime, sinceReturn };
}

export interface NewRecord {
  set: LoggedSet;
  kind: 'all-time' | 'since-return';
  /** Its estimated max. `atLeast`: the set was so easy that the real one is higher (30 December 2026). */
  max: number;
  atLeast: boolean;
  /** The best it beat, if there was one. */
  previous?: Best;
}

/** Records set in today's sets, compared with everything before today. One per exercise, the best set. */
export function recordsIn(today: LoggedSet[], before: ExerciseHistory[], old: PastRecord[]): NewRecord | undefined {
  const { allTime, sinceReturn } = bests(before, old);
  let top: { set: LoggedSet; max: number } | undefined;
  const maxes = setMaxes(today);
  today.forEach((s, i) => {
    const max = maxes[i];
    if (max !== undefined && s.weight !== undefined && (!top || max > top.max)) top = { set: s, max };
  });
  if (!top) return undefined;
  const it = { set: top.set, max: top.max, atLeast: top.set.reps + (top.set.reserve ?? 0) > E1RM_MAX_REPS_PLUS_RESERVE };
  // The very first time a lift is done there's nothing to beat: that's not a record yet.
  if (!sinceReturn && !allTime) return undefined;
  // "All-time" only once old records are in: without them the app can't know about the stronger years.
  if (old.length && allTime && top.max > allTime.max + 0.01) return { ...it, kind: 'all-time', previous: allTime };
  if (sinceReturn && top.max > sinceReturn.max + 0.01) return { ...it, kind: 'since-return', previous: sinceReturn };
  return undefined;
}

/** "82 % of your best" (§9), when there is an old best to compare with. */
export function shareOfBest(current: number | undefined, best: Best | undefined): number | undefined {
  if (current === undefined || !best) return undefined;
  return Math.round((current / best.max) * 100);
}
