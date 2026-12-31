import { describe, expect, it } from 'vitest';
import { easySteps, onceMore, startOver, stepsForWeeks, stepsOf, type EasyStep } from './easy';
import { presetGym } from './gym';
import { libraryExercise } from './library';
import { easyLine, easyNow, type Phase } from './phases';
import { calibrationNext, prescribe, type PrescribeInput } from './prescribe';
import { backStats, EASY_PEOPLE, setsIn, simulateEasy, type EasyRun, type EasySet } from './simulateEasy';
import type { ExerciseHistory, LoggedSet, TrainingPhase } from './types';

/** §5.4 easy weeks after a break (31 December 2026), with the user's own list of checks. */

describe('which easy weeks', () => {
  it('by the days since the last workout', () => {
    const table: Record<number, EasyStep[]> = { 0: [], 9: [], 10: [2], 12: [2], 16: [2], 20: [2], 21: [1, 2], 24: [1, 2], 27: [1, 2], 28: [1, 2, 3], 35: [1, 2, 3], 56: [1, 2, 3], 57: [1, 2, 3, 4], 200: [1, 2, 3, 4] };
    for (const [days, steps] of Object.entries(table)) expect(easySteps(+days), `${days} days`).toEqual(steps);
  });
  it('one more is this week once more, and stopping in the middle starts the table over', () => {
    expect(onceMore([1, 2, 3], 1)).toEqual([1, 1, 2, 3]);
    expect(onceMore([1, 2, 3], 3)).toEqual([1, 2, 3, 3]);
    // Two weeks off after step 1: step 2, and step 3 still comes.
    expect(startOver(14, [2, 3])).toEqual([2, 3]);
    expect(startOver(30, [2, 3])).toEqual([1, 2, 3]);
    expect(startOver(24, [3])).toEqual([1, 2, 3]);
  });
  it('a Re-entry that only knows its length still has steps', () => {
    expect([1, 2, 3, 4, 5].map(stepsForWeeks)).toEqual([[2], [1, 2], [1, 2, 3], [1, 2, 3, 4], [1, 2, 3, 4, 4]]);
    expect(stepsOf({ steps: [1, 2, 3], weeks: 4 })).toEqual([1, 2, 3, 3]);
  });
  it('they wait for the next workout, and the words say what’s different', () => {
    const cut: Phase = { id: 'cut', type: 'cut', weeks: 8, start: '2027-01-04', tracking: 'full', createdAt: 1 };
    expect(easyNow([cut], [], '2027-02-01', '2027-01-23')).toBeUndefined();
    const e = easyNow([cut], [], '2027-02-27', '2027-01-23')!;
    expect(e).toMatchObject({ week: 1, weeks: 3, step: 1, pending: true, days: 35 });
    expect(easyLine(e)).toBe('Easy week 1 of 3. Half the sets, on purpose.');
  });
});

const NORMAL = 60;
const share = (r: EasyRun, week: number) => setsIn(r.after[week - 1]) / NORMAL;
const all = (r: EasyRun) => r.after.flatMap((w) => w.workouts.flat().map((s) => ({ ...s, step: w.step })));

describe('5 weeks off, a clean start: a lighter, an average and a stronger person', () => {
  // Their old best: none, or 1.15, 1.4 or 1.8 times what they can do today.
  const cases = EASY_PEOPLE.flatMap((p) => [undefined, 1.15, 1.4, 1.8].map((times) => ({ name: `${p.name}, ${times ? `old bests ${times} ×` : 'without old bests'}`, of: p.of, times })));
  it.each(cases)('$name: 60, 80 and 95 % of the sets at most, and no week has more than the next one', ({ of, times }) => {
    for (let seed = 1; seed <= 8; seed++) {
      const r = simulateEasy({ of, seed, fresh: { times }, form: 0, weeksAfter: 1 });
      expect(r.after.map((w) => w.step)).toEqual([1, 2, 3, 0]);
      const n = r.after.map(setsIn);
      expect(share(r, 1), n.join(' ')).toBeLessThanOrEqual(0.6);
      expect(share(r, 2), n.join(' ')).toBeLessThanOrEqual(0.8);
      expect(share(r, 3), n.join(' ')).toBeLessThanOrEqual(0.95);
      for (let k = 1; k < n.length; k++) expect(n[k], n.join(' ')).toBeGreaterThanOrEqual(n[k - 1]);
      expect(r.after[0].workouts[0].length, 'the very first workout').toBeLessThanOrEqual(10);
    }
  });
  it.each(cases)('$name: with honest answers no set in step 1 ends with fewer than 5 left, none in step 2 with fewer than 3', ({ of, times }) => {
    const hard: string[] = [];
    for (let seed = 1; seed <= 8; seed++)
      for (const s of all(simulateEasy({ of, seed, fresh: { times }, form: 0, weeksAfter: 0 })))
        if (s.left < [0, 5, 3, 0, 0][s.step]) hard.push(`step ${s.step}, ${s.exerciseId} ${s.weight ?? ''} × ${s.reps}: ${s.left} left`);
    expect(hard).toEqual([]);
  });
  it('also when some days are better than others: at most 1 set in 200', () => {
    const sets = EASY_PEOPLE.flatMap((p) => [undefined, 1.15, 1.4, 1.8].flatMap((times) => [1, 2, 3, 4, 5, 6].flatMap((seed) => all(simulateEasy({ of: p.of, seed, fresh: { times }, weeksAfter: 0 })))));
    expect(sets.filter((s) => s.left < [0, 5, 3, 0, 0][s.step]).length / sets.length).toBeLessThanOrEqual(1 / 200);
  });
  it('easy sessions are a floor: the first heavy set after them is never lighter than the last work sets', () => {
    for (const p of EASY_PEOPLE)
      for (const times of [undefined, 1.4])
        for (let seed = 1; seed <= 8; seed++) {
          const r = simulateEasy({ of: p.of, seed, fresh: { times }, form: 0, weeksAfter: 1 });
          for (const id of ['bench', 'squat', 'ohp', 'deadlift']) {
            const top = (k: number) => Math.max(...r.after[k].workouts.flat().filter((s) => s.exerciseId === id && s.role === 'heavy' && s.kind !== 'calibration').map((s) => s.weight!));
            const [last, first] = [top(2), top(3)];
            if (Number.isFinite(last) && Number.isFinite(first)) expect(first, `${p.name} ${id} #${seed}`).toBeGreaterThanOrEqual(last);
          }
        }
  });
});

describe('training, then a break of 9, 12, 16, 24, 35 or 60 days', () => {
  const key = (s: EasySet) => `${s.exerciseId}/${s.role}`;
  /** The last time each exercise came up before the break: its hardest planned set. */
  const before = (r: EasyRun) => {
    const m = new Map<string, EasySet>();
    for (const s of r.before.at(-1)!.workouts.flat()) {
      const b = m.get(key(s));
      const more = !b ? 1 : (s.weight ?? 0) - (b.weight ?? 0) || Math.max(s.asked, s.reps) - Math.max(b.asked, b.reps);
      if (more > 0) m.set(key(s), s);
    }
    return m;
  };
  it.each([[9, 0], [12, 1], [16, 1], [24, 2], [35, 3], [60, 4]])('%i days: %i easy weeks, and none of them asks for more than the last workout before the break', (daysOff, weeks) => {
    for (const p of EASY_PEOPLE)
      for (let seed = 1; seed <= 4; seed++) {
        const r = simulateEasy({ of: p.of, seed, daysOff, form: 0, weeksAfter: 0 });
        const easy = r.after.filter((w) => w.step);
        expect(easy).toHaveLength(weeks);
        const was = before(r);
        // Without easy weeks it's the first time each exercise comes up again.
        const seen = new Set<string>();
        const first = (x: EasySet[]) => {
          const mine = x.filter((s) => !seen.has(key(s)));
          for (const s of mine) seen.add(key(s));
          return mine;
        };
        for (const w of weeks ? easy : r.after)
          for (const s of weeks ? w.workouts.flat() : w.workouts.flatMap(first)) {
            const b = was.get(key(s))!;
            const what = `${p.name} #${seed}, ${daysOff} days, step ${w.step}: ${key(s)} ${s.weight ?? ''} × ${s.asked}, before ${b.weight ?? ''} × ${b.asked}`;
            if (b.weight !== undefined) expect(s.weight!, what).toBeLessThanOrEqual(b.weight);
            // More reps only with less weight.
            if (s.weight === b.weight) expect(s.asked, what).toBeLessThanOrEqual(Math.max(b.asked, b.reps));
          }
        for (let k = 1; k < easy.length; k++) expect(setsIn(easy[k])).toBeGreaterThanOrEqual(setsIn(easy[k - 1]));
        for (const w of easy) {
          expect(setsIn(w) / NORMAL).toBeLessThanOrEqual({ 1: 0.6, 2: 0.8, 3: 0.95, 4: 1 }[w.step as EasyStep]);
          for (const s of w.workouts.flat()) expect(s.left, `${daysOff} days, step ${w.step}: ${key(s)}`).toBeGreaterThanOrEqual({ 1: 5, 2: 3, 3: 1, 4: 0 }[w.step as EasyStep]);
        }
      }
  });
  it('5 weeks off: about 30, 15–20 and 5–10 % lighter, then about 5 % under the old weight, then the old weight (0.22.1; it was one plate step at a time)', () => {
    for (const p of EASY_PEOPLE)
      for (let seed = 1; seed <= 6; seed++) {
        const r = simulateEasy({ of: p.of, seed, daysOff: 35, form: 0, weeksAfter: 6 });
        for (const id of ['bench', 'squat']) {
          const tops = (ws: EasyRun['after']) => ws.map((w) => Math.max(...w.workouts.flat().filter((s) => s.exerciseId === id && s.role === 'heavy').map((s) => s.weight!)));
          const old = tops(r.before).at(-1)!;
          const now = tops(r.after);
          const off = now.map((w) => 1 - w / old);
          const words = `${p.name} ${id} #${seed}: ${old}, then ${now.join(', ')}`;
          expect(off[0], words).toBeGreaterThanOrEqual(0.29);
          expect(off[1], words).toBeGreaterThanOrEqual(0.14);
          expect(off[2], words).toBeGreaterThanOrEqual(0.04);
          // The first normal week: about 5 % under, at least a plate step more than the last easy one.
          expect(off[3], words).toBeLessThanOrEqual(0.1);
          expect(now[3], words).toBeGreaterThan(now[2]);
          expect(now[4], words).toBeGreaterThanOrEqual(old);
        }
      }
  });
});

// The table from the request, 31 December 2026: it was week 5 to 8, with one plate step a session.
describe('the week in which bench and squat are back at their weights from before the break (§5.4, 0.22.1)', () => {
  it.each([[12, 3], [16, 3], [24, 4], [35, 5]])('%i days off: week %i', (daysOff, week) => {
    const r = backStats(daysOff, 45);
    for (const x of [r.bench, r.squat]) {
      expect(x.week).toBe(week);
      expect(x.latest).toBeLessThanOrEqual(week + 1);
      expect(x.empty / x.workouts).toBeLessThanOrEqual(0.01);
      expect(x.below / x.workouts).toBeLessThanOrEqual(0.01);
    }
  }, 30_000);
  it('over 8 weeks off it stays one plate step a session', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const r = simulateEasy({ of: 1, seed, daysOff: 60, form: 0, weeksAfter: 6 });
      const tops = r.after.map((w) => Math.max(...w.workouts.flat().filter((s) => s.exerciseId === 'bench' && s.role === 'heavy').map((s) => s.weight!)));
      for (let k = 4; k < tops.length; k++) expect(tops[k] - tops[k - 1], tops.join(', ')).toBeLessThanOrEqual(2.5);
    }
  });
});

describe('inside an easy week (§5.4 and §5.6)', () => {
  const gym = presetGym();
  const RE = (step: EasyStep): TrainingPhase => ({ type: 'reentry', step });
  const bench = libraryExercise('bench')!;
  const plan = (o: Partial<PrescribeInput>) => prescribe({ gym, exercise: bench, role: 'heavy', phase: RE(1), today: '2027-01-20', history: [], records: [], ...o });
  const done = (day: string, p: ReturnType<typeof prescribe>, left: number, easy?: EasyStep): ExerciseHistory => ({
    day,
    exerciseId: 'bench',
    role: 'heavy',
    reps: p.reps,
    base: p.base,
    back: p.back,
    ...(easy && { easy, reentry: true }),
    sets: p.sets.filter((s) => s.kind !== 'warmup').map((s): LoggedSet => ({ kind: s.kind, weight: s.weight, reps: s.reps, reserve: s.ask ? left : undefined })),
  });
  const work = (p: ReturnType<typeof prescribe>) => p.sets.filter((s) => s.kind !== 'warmup');
  const old: ExerciseHistory = { day: '2026-12-08', exerciseId: 'bench', role: 'heavy', reps: [4, 6], base: [4, 6], sets: [{ kind: 'heavy', weight: 60, reps: 5, reserve: 2 }, { kind: 'lighter', weight: 52.5, reps: 7, reserve: 2 }] };

  it('steps 1 and 2: easy is no reason to go up', () => {
    for (const step of [1, 2] as const) {
      const first = plan({ phase: RE(step), today: '2027-01-12', history: [old] });
      const again = plan({ phase: RE(step), today: '2027-01-15', history: [old, done('2027-01-12', first, 5, step)], breakDays: 3 });
      expect(work(again).map((s) => [s.weight, s.reps])).toEqual(work(first).map((s) => [s.weight, s.reps]));
      expect(again.reason).toMatch(/^Easy on purpose, so the same again/);
    }
  });
  it('finding the weight: at most 3, 3 and 4 sets, 10 % more only after “10+” in step 1, none closer to the limit than it has to be', () => {
    for (const [step, most] of [[1, 3], [2, 3], [3, 4]] as const) expect(plan({ phase: RE(step) }).finding, `step ${step}`).toMatchObject({ step, most });
    expect(plan({ role: 'light', exercise: libraryExercise('rdl')! }).finding).toMatchObject({ most: 2 });
    const next = (reserve: number, step: EasyStep) => calibrationNext(gym, bench, [{ kind: 'calibration', weight: 40, reps: 8, reserve }], { step, most: 3 });
    expect(next(10, 1)).toEqual({ next: 42.5 });
    expect(next(5, 1)).toEqual({ next: 40 });
    // Up to 12.5 % here: with 20 % a set could end with fewer than 3 left. 42.5 moves fewer plates than 45.
    expect(next(10, 2)).toEqual({ next: 42.5 });
    expect(next(5, 2)).toEqual({ next: 40 });
    expect(next(10, 3)).toEqual({ next: 47.5 });
  });
  it('sore a bit: nothing goes up; very: one set and about 20 % less, and the level stays', () => {
    const row: ExerciseHistory = { ...old, day: '2027-01-17' };
    const normal = plan({ phase: { type: 'cut' }, history: [{ ...row, sets: [{ kind: 'heavy', weight: 60, reps: 6, reserve: 3 }] }], breakDays: 3 });
    const bit = plan({ phase: { type: 'cut' }, history: [{ ...row, sets: [{ kind: 'heavy', weight: 60, reps: 6, reserve: 3 }] }], breakDays: 3, sore: 'bit' });
    expect(work(normal)[0].weight).toBe(62.5);
    expect(work(bit)[0]).toMatchObject({ weight: 60, reps: 6 });
    const very = plan({ phase: { type: 'cut' }, history: [row], breakDays: 3, sore: 'very' });
    expect(work(very)).toHaveLength(1);
    expect(work(very)[0].weight).toBeGreaterThanOrEqual(45);
    expect(work(very)[0].weight).toBeLessThanOrEqual(50);
    // The lighter day itself: not a failed session, and the next workout goes on from the one before it.
    const lighter: ExerciseHistory = { ...done('2027-01-19', very, 5), lighterWeek: true };
    const after = plan({ phase: { type: 'cut' }, today: '2027-01-24', history: [row, lighter], breakDays: 3 });
    expect(work(after)[0].weight).toBe(60);
  });
});
