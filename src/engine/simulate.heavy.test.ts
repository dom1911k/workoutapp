import { describe, expect, it } from 'vitest';
import { presetGym } from './gym';
import { libraryExercise } from './library';
import { prescribe } from './prescribe';
import { heavyStats, simulate, USERS } from './simulate';
import type { ExerciseHistory, LoggedSet } from './types';

/**
 * §5.4 rule 4 (30 December 2026) with enough runs to tell chance from the rule. Until then the limit
 * was 10 % for everyone, but they started from a weight that was too light. From the weight they
 * really find, 10 % is the limit for the average and 15 % for anyone.
 */
describe('how heavy the main lifts get, 60 runs each', () => {
  const empty = { bench: [] as number[], squat: [] as number[] };
  it.each(USERS.map((u, k) => [u.name, k] as const))('%s: bench and squat end with 0 left in at most 15 % of workouts, below the range in at most 2 %', (_name, k) => {
    const runs = Array.from({ length: 60 }, (_, n) => simulate(USERS[k], 1000 * (k + 1) + n));
    for (const lift of ['bench', 'squat'] as const) {
      const h = heavyStats(runs, lift);
      empty[lift].push(h.empty);
      expect(h.empty).toBeLessThanOrEqual(0.15);
      expect(h.below).toBeLessThanOrEqual(0.02);
    }
  }, 60_000);
  it.each(['bench', 'squat'] as const)('averaged over everyone, the %s ends with 0 left in at most 10 %', (lift) => {
    expect(empty[lift]).toHaveLength(USERS.length);
    expect(empty[lift].reduce((a, b) => a + b) / USERS.length).toBeLessThanOrEqual(0.1);
  });
});

describe('the lighter bench on Upper B, 16 weeks, once a week, 100 runs (§5.4 rule 4 and 10)', () => {
  /** The same made-up lifter as in the simulation: max 70 kg, a little stronger every day, some days better than others. */
  const run = (seed: number) => {
    let a = seed;
    const next = () => {
      a = (a * 48271) % 2147483647;
      return a / 2147483647;
    };
    let max = 70;
    const history: ExerciseHistory[] = [];
    for (let w = 0; w < 16; w++) {
      const today = new Date(Date.UTC(2027, 0, 25 + w * 7)).toISOString().slice(0, 10);
      if (!w) history.push({ day: '2027-01-22', exerciseId: 'bench', role: 'light', reps: [6, 10], base: [6, 10], sets: [0, 1, 2].map((k) => ({ kind: 'work' as const, weight: 35, reps: 6, reserve: k === 2 ? 4 : undefined })) });
      const p = prescribe({ gym: presetGym(), exercise: libraryExercise('bench')!, role: 'light', phase: { type: 'cut' }, today, history, records: [], layoff: 'longer', breakDays: 3 });
      const form = 1 + Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next()) * 0.03;
      const sets = p.sets.filter((s) => s.kind !== 'warmup').map((s, k): LoggedSet => {
        const can = 30 * ((max * form) / s.weight! - 1) - k * 0.7;
        const reps = Math.max(1, Math.min(s.reps, Math.floor(can)));
        return { kind: s.kind, weight: s.weight, reps, reserve: s.ask ? Math.max(0, Math.min(5, Math.floor(can - reps))) : undefined };
      });
      history.push({ day: today, exerciseId: 'bench', role: 'light', reps: p.reps, base: p.base, sets });
      max *= 1.0012 ** 7;
    }
    return history.slice(1);
  };
  const runs = Array.from({ length: 100 }, (_, k) => run(k * 7919 + 1));
  const kg = (h: ExerciseHistory) => h.sets[0].weight!;
  it('climbs from a start that’s far too light, never by more than 10 % (or one step)', () => {
    // Before, it went from 35 to 37.5 kg in 16 weeks, with "5 or more left" every single time.
    expect(runs.reduce((s, h) => s + kg(h.at(-1)!), 0) / runs.length).toBeGreaterThanOrEqual(50);
    for (const h of runs) for (let k = 1; k < h.length; k++) expect(kg(h[k])).toBeLessThanOrEqual(Math.max(kg(h[k - 1]) * 1.1, kg(h[k - 1]) + 2.5));
  });
  it('a jump is rarely too much: nothing left after at most 10 % of them, below the range after at most 3 %', () => {
    const jumps = runs.flatMap((h) => h.filter((x, k) => k > 0 && kg(x) > kg(h[k - 1])));
    expect(jumps.length).toBeGreaterThan(500);
    expect(jumps.filter((h) => h.sets.at(-1)!.reserve === 0).length / jumps.length).toBeLessThanOrEqual(0.1);
    expect(jumps.filter((h) => h.sets.some((s) => s.reps < h.reps[0])).length / jumps.length).toBeLessThanOrEqual(0.03);
  });
});
