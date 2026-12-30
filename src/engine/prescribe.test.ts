import { describe, expect, it } from 'vitest';
import { presetGym } from './gym';
import { libraryExercise } from './library';
import { changeTo, type Sleeve } from './plates';
import { adjustAfterSet, afterCalibration, barIsLight, calibrationNext, oneSetFewer, prescribe, warmups, type PrescribeInput } from './prescribe';
import { currentLevel } from './strength';
import type { ExerciseHistory, LoggedSet, Role, TrainingPhase } from './types';

const gym = presetGym();
const ex = (id: string) => libraryExercise(id)!;
const MAINTAIN: TrainingPhase = { type: 'maintain' };
const RE = (week: number): TrainingPhase => ({ type: 'reentry', week, weeks: 3 });

const input = (o: Partial<PrescribeInput> & { exercise: PrescribeInput['exercise'] }): PrescribeInput => ({
  gym,
  role: 'heavy',
  phase: MAINTAIN,
  today: '2027-01-20',
  history: [],
  records: [],
  layoff: 'longer',
  ...o,
});

/** A past session: heavy set then lighter sets (Maintain), or straight work sets. */
const session = (
  day: string,
  o: { role?: Role; reps: [number, number]; base?: [number, number]; sets: [number | string, number, number?][]; kind?: 'heavy' | 'work'; lighterOff?: number; exerciseId?: string },
): ExerciseHistory => ({
  day,
  exerciseId: o.exerciseId ?? 'bench',
  role: o.role ?? 'heavy',
  reps: o.reps,
  base: o.base,
  lighterOff: o.lighterOff,
  sets: o.sets.map(([w, reps, reserve], i): LoggedSet => ({
    kind: o.kind === 'heavy' ? (i === 0 ? 'heavy' : 'lighter') : 'work',
    weight: typeof w === 'number' ? w : undefined,
    band: typeof w === 'string' ? w : undefined,
    reps,
    reserve,
  })),
});
const work = (p: ReturnType<typeof prescribe>) => p.sets.filter((s) => s.kind !== 'warmup');

describe('calibration (§5.3)', () => {
  it('no history and no record: sets of 8 from the empty bar', () => {
    const p = prescribe(input({ exercise: ex('bench'), phase: RE(1) }));
    expect(p.mode).toBe('calibrate');
    expect(p.sets).toEqual([{ kind: 'calibration', weight: 12.5, reps: 8, ask: true, rest: 60 }]);
  });

  it('with an old record: starts well below the first guess, after the empty bar', () => {
    // Old best 80 × 5 → estimated max 93.3; 50 % after a long break = 46.7; 75 % of that = 35 → 35.
    const p = prescribe(input({ exercise: ex('bench'), phase: RE(1), records: [{ exerciseId: 'bench', weight: 80, reps: 5, when: '2023', exact: true }] }));
    expect(p.sets[0]).toMatchObject({ kind: 'warmup', weight: 12.5 });
    expect(p.sets[1]).toMatchObject({ kind: 'calibration', weight: 35 });
  });

  it('5+ left: about 30 % heavier, at least one step; 4 or fewer: found', () => {
    const e = ex('bench');
    expect(calibrationNext(gym, e, [{ kind: 'calibration', weight: 12.5, reps: 8, reserve: 5 }])).toEqual({ next: 17.5 });
    const n = calibrationNext(gym, e, [{ kind: 'calibration', weight: 30, reps: 8, reserve: 5 }]);
    expect('next' in n && n.next).toBeGreaterThanOrEqual(37.5);
    expect('next' in n && n.next).toBeLessThanOrEqual(42.5);
    const done = calibrationNext(gym, e, [{ kind: 'calibration', weight: 40, reps: 8, reserve: 4 }]);
    expect(done).toMatchObject({ done: true, top: 40 });
    expect('done' in done && done.level).toBeCloseTo(40 * (1 + 12 / 30));
  });

  it('waits for the answer before choosing the next weight', () => {
    expect(calibrationNext(gym, ex('bench'), [{ kind: 'calibration', weight: 20, reps: 8 }])).toEqual({ needAnswer: true });
  });

  it('fewer than 8 reps: found, at that weight', () => {
    expect(calibrationNext(gym, ex('bench'), [{ kind: 'calibration', weight: 45, reps: 6, reserve: 1 }])).toMatchObject({ done: true, top: 45 });
  });

  it('stops after 7 sets at the latest', () => {
    const sets: LoggedSet[] = Array.from({ length: 7 }, (_, i) => ({ kind: 'calibration', weight: 12.5 + i * 2.5, reps: 8, reserve: 5 }));
    expect(calibrationNext(gym, ex('bench'), sets)).toMatchObject({ done: true, open: true, top: 27.5 });
  });

  it('“5 or more left” counts as 12 in the estimate, never as nothing (30 December 2026)', () => {
    const step = calibrationNext(gym, ex('bench'), Array.from({ length: 7 }, (): LoggedSet => ({ kind: 'calibration', weight: 60, reps: 8, reserve: 5 })));
    expect('done' in step && step.level).toBeCloseTo(60 * (1 + 12 / 30));
  });

  it('still easy after the last test set: not found, the heaviest weight today, and on from there next time', () => {
    const p = prescribe(input({ exercise: ex('bench'), phase: RE(1) }));
    const tests: LoggedSet[] = [12.5, 17.5, 22.5, 30, 40, 52.5, 67.5].map((weight) => ({ kind: 'calibration', weight, reps: 8, reserve: 5 }));
    const a = afterCalibration(gym, ex('bench'), p, tests);
    expect(a.reason).toBe('Not found yet, we go on next time. Today 67.5 kg, the heaviest so far.');
    expect(a.sets.every((s) => s.weight === 67.5)).toBe(true);
    const h: ExerciseHistory = { day: '2027-01-13', exerciseId: 'bench', role: 'heavy', reps: p.reps, base: p.base, sets: [...tests, { kind: 'work', weight: 67.5, reps: 8, reserve: 5 }] };
    const q = prescribe(input({ exercise: ex('bench'), phase: RE(1), history: [h] }));
    expect(q.mode).toBe('calibrate');
    expect(q.sets.at(-1)).toMatchObject({ kind: 'calibration', weight: 80 });
    expect(q.reason).toBe('Not found yet: 67.5 kg was still easy last time. Going on from there with 80 kg.');
  });

  /** Someone with this real max, once with an old record and once without, for 2 or 3 workouts. `of`: how much of the old strength is left. */
  const person = (max: number, record: boolean, sessions = 2, of = 1) => {
    const can = (w: number) => Math.floor(30 * (max / w - 1));
    const does = (s: { kind: LoggedSet['kind']; weight?: number; reps: number; ask: boolean }): LoggedSet => {
      const n = can(s.weight!);
      const reps = Math.max(1, Math.min(s.reps, n));
      return { kind: s.kind, weight: s.weight, reps, reserve: s.ask ? Math.max(0, Math.min(5, n - reps)) : undefined };
    };
    const history: ExerciseHistory[] = [];
    const said: string[] = [];
    for (let k = 0; k < sessions; k++) {
      const p = prescribe(input({ exercise: ex('bench'), phase: RE(1), today: `2027-01-${12 + 4 * k}`, history, records: record ? [{ exerciseId: 'bench', weight: Math.round((max / of) * 0.86), reps: 5, when: '2023', exact: false }] : [] }));
      const done: LoggedSet[] = [];
      let plan = p.sets;
      if (p.mode === 'calibrate') {
        done.push(...plan.slice(0, -1).map(does), does(plan.at(-1)!));
        for (;;) {
          const step = calibrationNext(gym, ex('bench'), done);
          if (!('next' in step)) break;
          done.push(does({ kind: 'calibration', weight: step.next, reps: 8, ask: true }));
        }
        const a = afterCalibration(gym, ex('bench'), p, done);
        said.push(a.reason);
        plan = a.sets;
      }
      done.push(...plan.map(does));
      history.push({ day: `2027-01-${12 + 4 * k}`, exerciseId: 'bench', role: 'heavy', reps: p.reps, base: p.base, sets: done });
    }
    return { level: currentLevel(history)!, history, said, tests: history[0].sets.filter((s) => s.kind === 'calibration').length, top: Math.max(...history.flatMap((h) => h.sets.map((s) => s.weight ?? 0))) };
  };
  for (const max of [60, 85, 110])
    for (const record of [true, false])
      it(`a real max of ${max} kg, ${record ? 'with' : 'without'} an old record: within 10 % after 2 workouts, never 5 % too high`, () => {
        for (const n of [1, 2]) expect(person(max, record, n).level).toBeLessThanOrEqual(max * 1.05);
        expect(person(max, record).level).toBeGreaterThanOrEqual(max * 0.9);
      });
  it('with 60 or 70 % of the old strength left: 2 or 3 test sets, and hardly ever one near the limit', () => {
    for (const of of [0.6, 0.7]) {
      const people = Array.from({ length: 66 }, (_, k) => person(45 + k, true, 1, of));
      const tests = people.map((p) => p.history[0].sets.filter((s) => s.kind === 'calibration'));
      expect(Math.max(...tests.map((t) => t.length))).toBeLessThanOrEqual(3);
      expect(tests.filter((t) => t.some((s) => s.reps < 5)).length / people.length).toBeLessThan(0.05);
    }
  });
  it('a real max of 140 kg: gets to 80 kg, says that’s all, and claims no max', () => {
    for (const record of [true, false]) {
      const x = person(140, record);
      expect(x.top).toBe(80);
      expect(x.said.at(-1)).toBe('80 kg is everything you can load, and it was still easy. That’s no estimated max; from here the reps go up.');
      expect(x.said.join(' ')).not.toMatch(/estimated max about/);
    }
  });

  it('Re-entry week 1: a last calibration set of 8 with 4 left counts as the first work set', () => {
    const p = prescribe(input({ exercise: ex('bench'), phase: RE(1) }));
    const done: LoggedSet[] = [
      { kind: 'calibration', weight: 12.5, reps: 8, reserve: 5 },
      { kind: 'calibration', weight: 17.5, reps: 8, reserve: 5 },
      { kind: 'calibration', weight: 25, reps: 8, reserve: 4 },
    ];
    const a = afterCalibration(gym, ex('bench'), p, done);
    expect(a.sets).toHaveLength(1); // 2 sets in week 1, one already done
    expect(a.sets[0]).toMatchObject({ kind: 'work', weight: 25, reps: 8 });
    expect(a.reason).toMatch(/first work set/);
  });

  it('a calibration that went too far: the work sets come from the level, never above it', () => {
    const p = prescribe(input({ exercise: ex('bench'), phase: RE(1) }));
    const a = afterCalibration(gym, ex('bench'), p, [
      { kind: 'calibration', weight: 30, reps: 8, reserve: 5 },
      { kind: 'calibration', weight: 40, reps: 8, reserve: 1 },
    ]);
    // Level 40 × (1 + 9/30) = 52; for 9 reps with 4 left: 52 / (1 + 13/30) = 36.3.
    expect(a.sets).toHaveLength(2);
    expect(a.sets[0].weight).toBeLessThanOrEqual(40);
    expect(Math.abs(a.sets[0].weight! - 36.3)).toBeLessThanOrEqual(2.5);
  });
});

describe('progression rules (§5.4)', () => {
  const M: [number, number] = [4, 6];

  it('rule 1: top of the range with the target reserve → the smallest step', () => {
    const p = prescribe(input({ exercise: ex('bench'), history: [session('2027-01-17', { reps: M, kind: 'heavy', lighterOff: 0.1, sets: [[52.5, 6, 2], [47.5, 8, 3], [47.5, 8, 2]] })] }));
    expect(work(p)[0]).toMatchObject({ kind: 'heavy', weight: 55, reps: 4 });
    expect(p.reason).toBe('All sets hit 6 reps with 2 left, so +2.5 kg.');
  });

  it('a session stopped after the warm-up sets counts as if it never was', () => {
    const real = session('2027-01-15', { reps: M, kind: 'heavy', lighterOff: 0.1, sets: [[52.5, 5, 2]] });
    const stopped = { ...session('2027-01-17', { reps: M, kind: 'heavy', sets: [] }), sets: [{ kind: 'warmup' as const, weight: 12.5, reps: 10 }] };
    for (const [id, history] of [['bench', [real]], ['bench', []], ['pull-up', []], ['push-up', []]] as const) {
      if (!libraryExercise(id)) continue;
      const p = prescribe(input({ exercise: ex(id), history: [...history, { ...stopped, exerciseId: id }] }));
      expect(p).toEqual(prescribe(input({ exercise: ex(id), history: [...history] })));
      expect(p.reason).not.toMatch(/Infinity|NaN/);
    }
    expect(work(prescribe(input({ exercise: ex('bench'), history: [real, stopped] })))[0].weight).toBe(52.5);
  });

  it('rule 1: a lower-body barbell lift may take two steps', () => {
    const p = prescribe(input({ exercise: ex('squat'), history: [session('2027-01-17', { exerciseId: 'squat', reps: M, kind: 'heavy', lighterOff: 0.1, sets: [[60, 6, 3]] })] }));
    expect(work(p)[0].weight).toBe(65);
  });

  it('rule 2: inside the range → same weight, one more rep somewhere', () => {
    const p = prescribe(input({ exercise: ex('bench'), history: [session('2027-01-17', { reps: M, kind: 'heavy', lighterOff: 0.1, sets: [[52.5, 5, 2], [47.5, 7], [47.5, 6, 2]] })] }));
    expect(work(p)[0]).toMatchObject({ weight: 52.5, reps: 6 });
    expect(p.reason).toBe('Same weight as last time. Aim for one more rep.');
  });

  it('rule 3: below the range once → repeat; twice → about 10 % off', () => {
    const once = prescribe(input({ exercise: ex('bench'), history: [session('2027-01-17', { reps: M, kind: 'heavy', lighterOff: 0.1, sets: [[55, 3, 0]] })] }));
    expect(work(once)[0].weight).toBe(55);
    const twice = prescribe(
      input({
        exercise: ex('bench'),
        history: [session('2027-01-13', { reps: M, kind: 'heavy', lighterOff: 0.1, sets: [[55, 3, 0]] }), session('2027-01-17', { reps: M, kind: 'heavy', lighterOff: 0.1, sets: [[55, 3, 0]] })],
      }),
    );
    expect(work(twice)[0].weight).toBeGreaterThanOrEqual(47.5);
    expect(work(twice)[0].weight).toBeLessThanOrEqual(52.5);
    expect(twice.reason).toMatch(/twice in a row/);
  });

  it('no weight goes up after a failed session', () => {
    const p = prescribe(input({ exercise: ex('bench'), history: [session('2027-01-17', { reps: M, kind: 'heavy', lighterOff: 0.1, sets: [[55, 3, 5]] })] }));
    expect(work(p)[0].weight).toBeLessThanOrEqual(55);
  });

  it('rule 4: 5+ left → a bigger jump, up to 10 %', () => {
    const p = prescribe(input({ exercise: ex('bench'), history: [session('2027-01-17', { reps: M, kind: 'heavy', lighterOff: 0.1, sets: [[50, 6, 5]] })] }));
    expect(work(p)[0].weight).toBe(55);
  });

  describe('rule 4 inside the range (30 December 2026)', () => {
    const inside = (kg: number, reps: number, reserve: number, o: Partial<ExerciseHistory> = {}) => ({ ...session('2027-01-17', { reps: M, kind: 'heavy', lighterOff: 0.1, sets: [[kg, reps, reserve]] }), ...o });
    const next = (h: ExerciseHistory, o: Partial<PrescribeInput> = {}) => prescribe(input({ exercise: ex('bench'), history: [h], ...o }));

    it('5 or more left → up right away, reps from the bottom, and the reason says so', () => {
      const p = next(inside(45, 4, 5));
      expect(work(p)[0]).toMatchObject({ weight: 47.5, reps: 4 });
      expect(p.reason).toBe('5 or more left at 45 kg, so 47.5 kg today.');
    });
    it('up to 10 %, at least one step', () => {
      expect(work(next(inside(55, 5, 5)))[0].weight).toBe(60);
      expect(work(next(inside(15, 5, 5)))[0].weight).toBe(17.5);
    });
    it('4 left is still “one more rep”', () => {
      const p = next(inside(45, 4, 4));
      expect(work(p)[0]).toMatchObject({ weight: 45, reps: 5 });
    });
    it('the squat follows the same rule', () => {
      const p = prescribe(input({ exercise: ex('squat'), history: [{ ...inside(60, 5, 5), exerciseId: 'squat' }] }));
      expect(work(p)[0]).toMatchObject({ weight: 65, reps: 4 });
    });
    it('the lighter bench on Upper B has its own weight and follows it too, after its last set', () => {
      const light = (reserve: number) => session('2027-01-17', { role: 'light', reps: [8, 12], sets: [[35, 9], [35, 9], [35, 8, reserve]] });
      const heavy = inside(50, 5, 2);
      const up = prescribe(input({ exercise: ex('bench'), role: 'light', history: [light(5), heavy] }));
      expect(up.base).toEqual([8, 12]);
      expect(work(up).map((s) => [s.weight, s.reps])).toEqual([[37.5, 8], [37.5, 8], [37.5, 8]]);
      expect(up.reason).toBe('5 or more left at 35 kg, so 37.5 kg today.');
      const same = prescribe(input({ exercise: ex('bench'), role: 'light', history: [light(3), heavy] }));
      expect(work(same)[0].weight).toBe(35);
      // The heavy bench doesn't move because the lighter one was easy.
      expect(work(prescribe(input({ exercise: ex('bench'), history: [light(5), heavy] })))[0].weight).toBe(50);
    });
    it('not in a Re-entry', () => {
      const h = session('2027-01-17', { reps: [8, 10], sets: [[30, 8, 5], [30, 8, 5]] });
      expect(work(prescribe(input({ exercise: ex('bench'), phase: RE(2), history: [h] })))[0].weight).toBe(30);
    });
    it('not on the way back after a break: there the two-step rule decides', () => {
      const back = { kg: 60, base: M, kind: 'reentry' as const, first: false };
      const p = next(inside(45, 4, 5, { back }));
      expect(work(p)[0].weight).toBe(50);
      expect(p.reason).toMatch(/closer to your weight from before the break/);
      // Once the old weight is reached, the normal rules are back.
      expect(next(inside(60, 4, 5, { back })).reason).toMatch(/^5 or more left at 60 kg/);
    });
    it('not after pain in the last 2 weeks: one step from the top of the range, nothing extra', () => {
      expect(work(next(inside(45, 4, 5), { painLately: true }))[0]).toMatchObject({ weight: 45, reps: 5 });
      expect(work(next(inside(55, 6, 5), { painLately: true }))[0].weight).toBe(57.5);
      expect(work(next(inside(45, 4, 5), { painSinceLast: true, painLately: true }))[0].weight).toBe(45);
    });
    it('not after a session below the range, and a week off keeps the weight', () => {
      expect(work(next(inside(45, 3, 5)))[0].weight).toBe(45);
      expect(work(next(inside(45, 4, 5), { today: '2027-01-26', breakDays: 9 }))[0].weight).toBe(45);
      expect(work(next(inside(45, 4, 5), { today: '2027-02-04', breakDays: 18 }))[0].weight).toBeLessThan(45);
    });
  });

  it('a dumbbell exercise in a heavy slot (a swap because of pain) follows the rules for dumbbells, not 4–6 reps', () => {
    const first = prescribe(input({ exercise: ex('db-bench'), history: [] }));
    expect(first).toMatchObject({ mode: 'find', base: [10, 20], workSets: 3 });
    // "5 or more left" adds reps in every set; before, it was one rep in one set.
    const h = session('2027-01-17', { exerciseId: 'db-bench', reps: [10, 20], base: [10, 20], sets: [[12, 15, 3], [12, 15, 3], [12, 15, 3]] });
    const p = prescribe(input({ exercise: ex('db-bench'), history: [h] }));
    expect(work(p).map((s) => [s.weight, s.reps])).toEqual([[12, 16], [12, 16], [12, 16]]);
    // And back on the barbell it's the heavy set again.
    expect(prescribe(input({ exercise: ex('bench'), history: [session('2027-01-17', { reps: M, kind: 'heavy', lighterOff: 0.1, sets: [[60, 5, 2], [55, 8, 2]] })] })).base).toEqual(M);
  });

  it('rule 6: during Re-entry, less than 2 left holds the weight, and the next set goes lighter', () => {
    const h = session('2027-01-17', { reps: [8, 10], sets: [[40, 10, 1], [40, 10, 1]] });
    const p = prescribe(input({ exercise: ex('bench'), phase: RE(2), history: [{ ...h, base: [8, 10] }] }));
    expect(work(p)[0].weight).toBe(40);
    const adj = adjustAfterSet(gym, ex('bench'), p, RE(2), { kind: 'work', weight: 40, reps: 10, reserve: 1 });
    expect(adj?.weight).toBe(37.5);
  });

  it('rule 6: Re-entry still lets 5+ jump (the first guess may be too low)', () => {
    const p = prescribe(input({ exercise: ex('bench'), phase: RE(2), history: [session('2027-01-17', { reps: [8, 10], sets: [[30, 10, 5], [30, 10, 5]] })] }));
    expect(work(p)[0].weight).toBe(32.5);
  });

  it('rule 8: bands go by reps, then the next band', () => {
    const e = ex('band-row');
    const top = prescribe(input({ exercise: e, role: 'accessory', history: [session('2027-01-17', { exerciseId: 'band-row', role: 'accessory', reps: [10, 20], sets: [['green', 20, 3], ['green', 20, 3], ['green', 20, 3]] })] }));
    expect(work(top)[0]).toMatchObject({ band: 'red', reps: 10 });
    const mid = prescribe(input({ exercise: e, role: 'accessory', history: [session('2027-01-17', { exerciseId: 'band-row', role: 'accessory', reps: [10, 20], sets: [['red', 12, 2], ['red', 11, 2], ['red', 10, 2]] })] }));
    expect(work(mid).map((s) => s.reps)).toEqual([12, 11, 11]);
    expect(work(mid)[0].band).toBe('red');
  });

  it('rule 8: assisted pull-ups progress to a lighter band', () => {
    const e = ex('assisted-pull-up');
    const first = prescribe(input({ exercise: e, role: 'accessory' }));
    expect(work(first)[0].band).toBe('black');
    const p = prescribe(input({ exercise: e, role: 'accessory', history: [session('2027-01-17', { exerciseId: 'assisted-pull-up', role: 'accessory', reps: [5, 10], sets: [['black', 10, 2], ['black', 10, 2], ['black', 10, 2]] })] }));
    expect(work(p)[0].band).toBe('red');
  });

  it('rule 9: only the heavy set decides; lighter sets follow at about −10 %, with fewer plate changes', () => {
    const p = prescribe(input({ exercise: ex('bench'), history: [session('2027-01-17', { reps: M, kind: 'heavy', lighterOff: 0.1, sets: [[52.5, 6, 1], [47.5, 4, 0], [47.5, 3, 0]] })] }));
    const w = work(p);
    expect(w[0]).toMatchObject({ kind: 'heavy', weight: 55 });
    expect(w[1].kind).toBe('lighter');
    // The heavy set's plates are chosen with the lighter sets in mind: 55 goes on as
    // 15 + 1.25 + 5 a side, so the lighter sets (about 49.5) are 50: off 5, on 2.5.
    expect(w[0].sleeve).toEqual([15, 1.25, 5]);
    expect(w[1].weight).toBe(50);
    expect(w[1].sleeve).toEqual([15, 1.25, 2.5]);
    expect(w[2].weight).toBe(50);
  });

  it('rule 9: lighter sets below their range twice → 5 % lighter', () => {
    const lighterFail = (day: string, off: number) => session(day, { reps: M, kind: 'heavy', lighterOff: off, sets: [[52.5, 5, 2], [47.5, 4, 0], [47.5, 4, 0]] });
    const p = prescribe(input({ exercise: ex('bench'), history: [lighterFail('2027-01-13', 0.1), lighterFail('2027-01-17', 0.1)] }));
    expect(p.lighterOff).toBeCloseTo(0.15);
  });

  it('rule 10: the same exercise in two roles is tracked separately', () => {
    const heavy = session('2027-01-17', { reps: M, kind: 'heavy', lighterOff: 0.1, sets: [[52.5, 5, 2]] });
    const light = session('2027-01-19', { role: 'light', reps: [6, 10], sets: [[40, 10, 3], [40, 10, 3], [40, 10, 3]] });
    const p = prescribe(input({ exercise: ex('bench'), history: [heavy, light] }));
    expect(work(p)[0].weight).toBe(52.5); // the light sets hitting the top don't move the heavy set
    const l = prescribe(input({ exercise: ex('bench'), role: 'light', history: [heavy, light] }));
    expect(work(l)[0].weight).toBe(42.5);
  });

  it('rule 11: a new rep range starts from the level, at most 5 % above the last 2 weeks', () => {
    const h = session('2027-01-15', { reps: [8, 10], base: [8, 10], sets: [[40, 10, 3], [40, 10, 3], [40, 10, 3]] });
    const p = prescribe(input({ exercise: ex('bench'), phase: RE(3), history: [h] }));
    // Level 40 × (1 + 13/30) = 57.3; for 7 reps at 2.5 left: 57.3 / (1 + 9.5/30) = 43.5 → cap 42 (5 % over 40) → ≤ 42.
    expect(work(p)[0].weight).toBeLessThanOrEqual(42);
    expect(work(p)[0].weight).toBeGreaterThanOrEqual(39.5);
    expect(p.reason).toMatch(/New rep range/);
  });

  it('rule 12: warm-ups move as few plates as possible', () => {
    const w = warmups(gym, ex('bench'), 'heavy', 52.5);
    expect(w[0]).toMatchObject({ weight: 12.5, reps: 10 });
    expect(w.map((s) => s.weight)).toHaveLength(4);
    let sleeve: Sleeve = [];
    let moves = 0;
    for (const x of [...w.map((s) => s.weight!), 52.5]) {
      const c = changeTo(gym, sleeve, x)!;
      moves += c.moves;
      sleeve = c.sleeve;
    }
    // The mock-up's run (12.5, 20, 32.5, 42.5, 52.5) moves 8 plates; this must not be worse.
    expect(moves).toBeLessThanOrEqual(8);
    for (let i = 1; i < w.length; i++) expect(w[i].weight!).toBeGreaterThan(w[i - 1].weight!);
  });

  it('warm-ups: none when the work weight is the empty bar; light lifts get two', () => {
    expect(warmups(gym, ex('bench'), 'heavy', 12.5)).toEqual([]);
    expect(warmups(gym, ex('rdl'), 'light', 40)).toHaveLength(2);
    expect(warmups(gym, ex('db-row'), 'accessory', 20)).toEqual([]);
  });
});

describe('gaps (§5.4)', () => {
  const h = session('2027-01-01', { reps: [4, 6], kind: 'heavy', lighterOff: 0.1, sets: [[60, 6, 2], [55, 8, 3], [55, 8, 2]] });
  it('7–13 days: same weights as last time', () => {
    const p = prescribe(input({ exercise: ex('bench'), history: [h], today: '2027-01-11' }));
    expect(work(p)[0].weight).toBe(60);
    expect(p.reason).toBe('After 10 days off: same weights as last time.');
  });
  it('14–27 days: about −10 %, one set fewer, said neutrally', () => {
    const p = prescribe(input({ exercise: ex('bench'), phase: RE(2), history: [{ ...h, reps: [8, 10], base: [8, 10], sets: [{ kind: 'work', weight: 40, reps: 9, reserve: 3 }] }], today: '2027-01-17' }));
    expect(work(p)).toHaveLength(2);
    expect(work(p)[0].weight).toBeGreaterThanOrEqual(35);
    expect(work(p)[0].weight).toBeLessThanOrEqual(37.5);
    expect(p.reason).toMatch(/^After 16 days off, starting a bit lighter/);
  });
  it('28+ days: about −20 %', () => {
    const p = prescribe(input({ exercise: ex('bench'), history: [h], today: '2027-02-05' }));
    expect(work(p)[0].weight).toBeGreaterThanOrEqual(45.5);
    expect(work(p)[0].weight).toBeLessThanOrEqual(50.5);
  });
  it('an accessory that made room for another one comes back at its old weight', () => {
    const was = (o: Partial<ExerciseHistory> = {}) => ({ ...session('2027-01-01', { role: 'accessory', reps: [8, 15], sets: [[10, 15, 3], [10, 15, 3], [10, 15, 3]] }), ...o });
    const back = (o: object, h = was()) => prescribe(input({ exercise: ex('db-row'), role: 'accessory', history: [h], today: '2027-03-12', ...o }));
    expect(work(back({ breakDays: 4 }))[0].weight).toBe(10);
    expect(back({ breakDays: 4 }).reason).toBe('Back in the programme after 10 weeks: your weight from then, 10 kg.');
    // Not after a real break from training, nor when it hurt last time.
    expect(work(back({ breakDays: 70 }))[0].weight).toBeLessThan(10);
    expect(work(back({ breakDays: 4 }, was({ pain: true })))[0].weight).toBeLessThan(10);
    // A main lift keeps the rule per lift.
    expect(work(prescribe(input({ exercise: ex('bench'), history: [h], today: '2027-03-12', breakDays: 4 })))[0].weight).toBeLessThan(51);
  });
  it('a lift that comes once a week, with other sessions in between, still goes up', () => {
    const p = prescribe(input({ exercise: ex('bench'), history: [h], today: '2027-01-08', breakDays: 2 }));
    expect(work(p)[0].weight).toBeGreaterThan(60);
  });
  it('a real break counts, also for the second lift after it', () => {
    const p = prescribe(input({ exercise: ex('bench'), history: [h], today: '2027-01-22', breakDays: 9 }));
    expect(work(p)[0].weight).toBe(60);
    expect(p.reason).toBe('After 9 days off: same weights as last time.');
    const q = prescribe(input({ exercise: ex('bench'), history: [h], today: '2027-01-22', breakDays: 16 }));
    expect(work(q)[0].weight).toBeLessThan(60);
    expect(work(q)).toHaveLength(2);
  });
  it('same weights after a break keeps a new rep range', () => {
    const p = prescribe(input({ exercise: ex('bench'), phase: { type: 'build' }, history: [h], today: '2027-01-11', breakDays: 10 }));
    expect(p.reps).toEqual([5, 8]);
    expect(work(p)[0].weight).toBeLessThanOrEqual(60);
  });
  it('band sessions on a break do not count as having benched', () => {
    const p = prescribe(input({ exercise: ex('bench'), history: [h, { ...h, day: '2027-01-25', light: true }], today: '2027-02-05' }));
    expect(p.reason).toMatch(/35 days ago/);
  });
});

describe('the way back after a break (§5.4, changed 21 December 2026)', () => {
  const before = session('2027-01-01', { reps: [4, 6], base: [4, 6], kind: 'heavy', lighterOff: 0.1, sets: [[60, 6, 2], [55, 8, 3], [55, 8, 2]] });
  /** Today's plan, done as planned (or with fewer reps on the heavy set) and logged. */
  const done = (p: ReturnType<typeof prescribe>, day: string, o: { heavyReps?: number; reserve?: number } = {}): ExerciseHistory => ({
    day,
    exerciseId: 'bench',
    role: 'heavy',
    reps: p.reps,
    base: p.base,
    lighterOff: p.lighterOff,
    back: p.back,
    sets: work(p).map((s, k) => ({ kind: s.kind, weight: s.weight, reps: k === 0 && o.heavyReps !== undefined ? o.heavyReps : s.reps, reserve: s.ask ? (o.reserve ?? 2) : undefined })),
  });

  it('14–27 days: the lighter first session remembers the weight from before', () => {
    const p = prescribe(input({ exercise: ex('bench'), history: [before], today: '2027-01-17', breakDays: 16 }));
    expect(work(p)[0].weight).toBeLessThan(60);
    expect(p.back).toMatchObject({ kg: 60, kind: 'short', first: true });
  });

  it('14–27 days: every planned rep with the target reserve → straight back to the weight from before', () => {
    const light = prescribe(input({ exercise: ex('bench'), history: [before], today: '2027-01-17', breakDays: 16 }));
    const p = prescribe(input({ exercise: ex('bench'), history: [before, done(light, '2027-01-17')], today: '2027-01-21', breakDays: 4 }));
    expect(work(p)[0].weight).toBe(60);
    expect(p.reason).toBe('Back to your weight from before the break: 60 kg.');
    expect(p.back).toBeUndefined();
    // Back to the normal number of sets too.
    expect(work(p)).toHaveLength(3);
  });

  it('14–27 days: a lighter first session that missed reps → the usual rules, still on the way back', () => {
    const light = prescribe(input({ exercise: ex('bench'), history: [before], today: '2027-01-17', breakDays: 16 }));
    const p = prescribe(input({ exercise: ex('bench'), history: [before, done(light, '2027-01-17', { heavyReps: 3 })], today: '2027-01-21', breakDays: 4 }));
    expect(work(p)[0].weight).toBe(work(light)[0].weight);
    expect(p.back).toMatchObject({ kg: 60, first: false });
  });

  it('no step back up while pain is logged', () => {
    const light = prescribe(input({ exercise: ex('bench'), history: [before], today: '2027-01-17', breakDays: 16 }));
    const p = prescribe(input({ exercise: ex('bench'), history: [before, done(light, '2027-01-17')], today: '2027-01-21', breakDays: 4, painSinceLast: true }));
    expect(work(p)[0].weight).toBe(work(light)[0].weight);
  });

  it('28+ days: up to two steps a session with 3 or more left, never above the weight from before', () => {
    const start = prescribe(input({ exercise: ex('bench'), history: [before], today: '2027-02-05' }));
    expect(start.back).toMatchObject({ kg: 60, kind: 'reentry' });
    const w0 = work(start)[0].weight!;
    const h1 = done(start, '2027-02-05', { reserve: 3 });
    const p1 = prescribe(input({ exercise: ex('bench'), history: [before, h1], today: '2027-02-08', breakDays: 3 }));
    expect(work(p1)[0].weight).toBe(Math.min(w0 + 5, 60));
    expect(p1.reason).toMatch(/two steps closer to your weight from before the break \(60 kg\)|Back to your weight from before the break/);
    // Close to it: only up to the weight from before.
    const near = { ...h1, sets: h1.sets.map((s, k) => (k === 0 ? { ...s, weight: 57.5 } : s)) };
    const p2 = prescribe(input({ exercise: ex('bench'), history: [before, near], today: '2027-02-08', breakDays: 3 }));
    expect(work(p2)[0].weight).toBe(60);
    expect(p2.back).toBeUndefined();
  });

  it('28+ days: fewer than 3 left → the usual rules', () => {
    const start = prescribe(input({ exercise: ex('bench'), history: [before], today: '2027-02-05' }));
    const p = prescribe(input({ exercise: ex('bench'), history: [before, done(start, '2027-02-05', { reserve: 2 })], today: '2027-02-08', breakDays: 3 }));
    expect(work(p)[0].weight).toBe(work(start)[0].weight);
    expect(p.back?.kind).toBe('reentry');
  });

  it('Re-entry reps: the goal is the same strength at those reps, never the heavier weight from before', () => {
    const start = prescribe(input({ exercise: ex('bench'), phase: RE(2), history: [before], today: '2027-02-05' }));
    expect(start.reps).toEqual([8, 10]);
    let h = done(start, '2027-02-05', { reserve: 5 });
    let w = work(start)[0].weight!;
    for (const d of ['2027-02-08', '2027-02-11', '2027-02-14', '2027-02-17']) {
      const p = prescribe(input({ exercise: ex('bench'), phase: RE(2), history: [before, h], today: d, breakDays: 3 }));
      w = work(p)[0].weight!;
      h = done(p, d, { reserve: 5 });
    }
    // 60 × 6 with 2 left ≈ 52 kg for 9 reps with 3 left: the climb stops there, below 60.
    expect(w).toBeLessThan(60);
    expect(w).toBeGreaterThanOrEqual(47.5);
  });
});

describe('pain and readiness (§5.6)', () => {
  it('pain since last time: no progress', () => {
    const p = prescribe(input({ exercise: ex('bench'), painSinceLast: true, history: [session('2027-01-17', { reps: [4, 6], kind: 'heavy', lighterOff: 0.1, sets: [[52.5, 6, 3]] })] }));
    expect(work(p)[0].weight).toBe(52.5);
    expect(p.reason).toMatch(/Pain/);
  });
  it('one set fewer when feeling low', () => {
    const p = prescribe(input({ exercise: ex('db-row'), role: 'accessory', history: [session('2027-01-17', { exerciseId: 'db-row', role: 'accessory', reps: [8, 15], sets: [[14, 10, 2], [14, 10, 2], [14, 10, 2]] })] }));
    const f = oneSetFewer(p);
    expect(work(f)).toHaveLength(2);
    expect(work(f)[1].ask).toBe(true);
  });
  it('a lighter week on a main lift: also half the sets (heavy set plus one lighter set)', () => {
    const p = prescribe(input({ exercise: ex('bench'), lighterWeek: true, history: [session('2027-01-17', { reps: [4, 6], kind: 'heavy', lighterOff: 0.1, sets: [[60, 5, 2], [55, 7, 2], [55, 7, 2]] })] }));
    expect(work(p).map((s) => s.kind)).toEqual(['heavy', 'lighter']);
  });
  it('a lighter week: half the sets, about 10 % less', () => {
    const p = prescribe(input({ exercise: ex('db-row'), role: 'accessory', lighterWeek: true, history: [session('2027-01-17', { exerciseId: 'db-row', role: 'accessory', reps: [8, 15], sets: [[12, 10, 2], [12, 10, 2], [12, 10, 2]] })] }));
    expect(work(p)).toHaveLength(2);
    expect(work(p)[0].weight).toBe(10);
  });
});

describe('finding a weight the first time', () => {
  it('dumbbells: the library start, then up when it was easy', () => {
    const p = prescribe(input({ exercise: ex('db-row'), role: 'accessory' }));
    expect(p.mode).toBe('find');
    expect(work(p)[0].weight).toBe(10);
    expect(adjustAfterSet(gym, ex('db-row'), p, MAINTAIN, { kind: 'work', weight: 10, reps: 12, reserve: 5 })?.weight).toBe(12);
    expect(adjustAfterSet(gym, ex('db-row'), p, MAINTAIN, { kind: 'work', weight: 10, reps: 12, reserve: 3 })).toBeUndefined();
  });
  it('bodyweight and timed exercises: reps or seconds in their own range', () => {
    const plank = prescribe(input({ exercise: ex('plank'), role: 'accessory' }));
    expect(work(plank)[0].reps).toBe(20);
    const next = prescribe(input({ exercise: ex('plank'), role: 'accessory', history: [session('2027-01-17', { exerciseId: 'plank', role: 'accessory', reps: [20, 60], sets: [['', 60, 2], ['', 60, 2], ['', 60, 2]] })] }));
    expect(work(next)[0].reps).toBe(65);
  });
});

describe('Stage 3: Build, Peak and the review adjustments (§5.4, §8)', () => {
  const last = session('2027-01-13', { reps: [4, 6], base: [4, 6], kind: 'heavy', lighterOff: 0.1, sets: [[50, 5, 2], [45, 7, 2], [45, 7, 2]] });

  it('Build: one heavy set of 5–8, then 3 lighter sets; a new rep range is worked out from the level', () => {
    const p = prescribe(input({ exercise: ex('bench'), phase: { type: 'build' }, history: [last] }));
    expect(p.base).toEqual([5, 8]);
    expect(p.reserve).toEqual([1, 2]);
    expect(work(p).map((s) => s.kind)).toEqual(['heavy', 'lighter', 'lighter', 'lighter']);
    expect(p.reason).toMatch(/New rep range \(5–8\)/);
    // Rule 11: never more than 5 % above the heaviest set of the last 2 weeks.
    expect(work(p)[0].weight!).toBeLessThanOrEqual(52.5);
  });

  it('Peak: one heavy set of 2–5, then 2 lighter sets; accessories 2 sets, dumbbells 10–15', () => {
    const p = prescribe(input({ exercise: ex('bench'), phase: { type: 'peak' }, history: [last] }));
    expect(p.base).toEqual([2, 5]);
    expect(work(p).map((s) => s.kind)).toEqual(['heavy', 'lighter', 'lighter']);
    const a = prescribe(input({ exercise: ex('db-row'), role: 'accessory', phase: { type: 'peak' } }));
    expect(work(a)).toHaveLength(2);
    expect(a.base).toEqual([10, 15]);
    expect(prescribe(input({ exercise: ex('barbell-row'), role: 'accessory', phase: { type: 'peak' } })).base).toEqual([8, 12]);
  });

  it('Cut trains exactly like Maintain (§5.4 rule 7: no lighter weights because of the Cut)', () => {
    const cut = prescribe(input({ exercise: ex('bench'), phase: { type: 'cut' }, history: [last] }));
    const maint = prescribe(input({ exercise: ex('bench'), phase: MAINTAIN, history: [last] }));
    expect(cut.sets).toEqual(maint.sets);
  });

  it('review rule 7: one accessory set fewer, never below 2', () => {
    const a = prescribe(input({ exercise: ex('db-row'), role: 'accessory', phase: { type: 'cut' }, fewerAccessories: true }));
    expect(work(a)).toHaveLength(2);
    const h = prescribe(input({ exercise: ex('bench'), phase: { type: 'cut' }, history: [last], fewerAccessories: true }));
    expect(work(h)).toHaveLength(3); // main lifts untouched
  });

  it('review rule 1: lighter for two weeks after repeated pain, and never heavier than last time', () => {
    const p = prescribe(input({ exercise: ex('bench'), history: [last], lighten: 50 }));
    expect(work(p)[0].weight!).toBeLessThan(50);
    expect(p.reason).toMatch(/kept hurting/);
    // The next session stays there instead of dropping another 10 %.
    const done = session('2027-01-24', { reps: p.reps, kind: 'heavy', lighterOff: 0.1, sets: [[work(p)[0].weight!, 6, 3]] });
    const q = prescribe(input({ exercise: ex('bench'), history: [last, done], today: '2027-01-27', lighten: 50 }));
    expect(work(q)[0].weight).toBe(work(p)[0].weight);
  });
});

describe('when every plate is on the bar (§5.4, 30 December 2026)', () => {
  const squat = (day: string, reps: number, left: number, base: [number, number] = [4, 6], range: [number, number] = base) =>
    session(day, { exerciseId: 'squat', reps: range, base, kind: 'heavy', lighterOff: 0.1, sets: [[80, reps, left], [72.5, 8, left], [72.5, 8, left]] });
  const plan = (history: ExerciseHistory[], phase: TrainingPhase = MAINTAIN, today = '2027-01-20') => prescribe(input({ exercise: ex('squat'), history, phase, today }));

  it('80 kg is the most, so the reps go on: 7, 8 … up to 12, then the same again', () => {
    expect(work(plan([squat('2027-01-16', 6, 2)]))[0]).toMatchObject({ weight: 80, reps: 7 });
    let range: [number, number] = [4, 12];
    for (const [did, next] of [[7, 8], [9, 10], [11, 12], [12, 12]]) {
      const p = plan([squat('2027-01-16', did, 2, [4, 6], range)]);
      expect(work(p)[0], `${did}`).toMatchObject({ weight: 80, reps: next });
      range = p.reps;
    }
  });
  it('they never drop because the plates ran out, not even in a new phase', () => {
    for (const phase of [{ type: 'build' }, { type: 'peak' }] as TrainingPhase[]) {
      const p = plan([squat('2027-01-16', 9, 2, [4, 6], [4, 12])], phase);
      expect(work(p)[0], phase.type).toMatchObject({ weight: 80 });
      expect(work(p)[0].reps, phase.type).toBeGreaterThanOrEqual(9);
    }
  });
  it('12 reps in the heavy set: time for the harder version', () => {
    expect(barIsLight(gym, ex('squat'), squat('2027-01-16', 12, 1, [4, 6], [4, 12]))).toBe(true);
    expect(barIsLight(gym, ex('squat'), squat('2027-01-16', 11, 3, [4, 6], [4, 12]))).toBe(false);
  });
  it('"3 seconds down" starts again at 6', () => {
    const p = prescribe(input({ exercise: ex('squat'), history: [squat('2027-01-16', 12, 2, [4, 6], [4, 12])], slow: true }));
    expect(work(p)[0]).toMatchObject({ weight: 80, reps: 6 });
  });
});
