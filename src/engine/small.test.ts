import { describe, expect, it } from 'vitest';
import { presetGym } from './gym';
import { libraryExercise } from './library';
import { adjustAfterSet, prescribe, type PrescribeInput } from './prescribe';
import { gettingLight } from './small';
import type { ExerciseHistory, LoggedSet, Role, TrainingPhase } from './types';

/** §5.3, §5.4 light weights, many reps (30 December 2026). The dumbbells go up to 12 kg. */

const gym = presetGym();
const ex = (id: string) => libraryExercise(id)!;
const MAINTAIN: TrainingPhase = { type: 'maintain' };
const RE = (week: number): TrainingPhase => ({ type: 'reentry', week, weeks: 3 });
type S = [number | string | undefined, number, number?];
const past = (id: string, day: string, sets: S[], o: Partial<ExerciseHistory> & { role?: Role } = {}): ExerciseHistory => ({
  day,
  exerciseId: id,
  role: 'accessory',
  reps: [10, 20],
  sets: sets.map(([w, reps, reserve]): LoggedSet => ({ kind: 'work', weight: typeof w === 'number' ? w : undefined, band: typeof w === 'string' ? w : undefined, reps, reserve })),
  ...o,
});
const next = (id: string, history: ExerciseHistory[], o: Partial<PrescribeInput> = {}) =>
  prescribe({ gym, exercise: ex(id), role: 'accessory', phase: MAINTAIN, today: '2027-02-20', history, records: [], layoff: 'longer', breakDays: 4, ...o });
const sets = (p: ReturnType<typeof next>) => p.sets.map((s) => [s.weight ?? s.band, s.reps]);
/** A finding that's over, so the last answer decides. */
const found = (id: string, w: number) => past(id, '2027-02-06', [[w, 10], [w, 10], [w, 10, 2]]);
const three = (id: string, w: number | string, reps: number, left?: number, o: Partial<ExerciseHistory> = {}) => past(id, '2027-02-13', [[w, reps], [w, reps], [w, reps, left]], o);

describe('the last answer decides (§5.4)', () => {
  const after = (left: number, w = 8) => sets(next('db-curl', [found('db-curl', w), three('db-curl', w, 13, left)]));
  it('5 or more left: 3 more reps in every set', () => expect(after(5)).toEqual([[8, 16], [8, 16], [8, 16]]));
  it('5 or more left with the heaviest dumbbell: 5 more', () => expect(after(5, 12)).toEqual([[12, 18], [12, 18], [12, 18]]));
  it('3–4 left: 1 more rep in every set', () => {
    expect(after(4)).toEqual([[8, 14], [8, 14], [8, 14]]);
    expect(after(3)).toEqual([[8, 14], [8, 14], [8, 14]]);
  });
  it('2 left: 1 more rep in one set', () => expect(after(2)).toEqual([[8, 14], [8, 13], [8, 13]]));
  it('1 left: the same', () => expect(after(1)).toEqual([[8, 13], [8, 13], [8, 13]]));
  it('0 left: 1 rep fewer in every set', () => expect(after(0)).toEqual([[8, 12], [8, 12], [8, 12]]));
  it('no answer: the same', () => expect(sets(next('db-curl', [found('db-curl', 8), three('db-curl', 8, 13)]))).toEqual([[8, 13], [8, 13], [8, 13]]));
  it('the light seated press on Upper A follows it too, with 10–15 in a Re-entry', () => {
    const role = { role: 'light' as const };
    const h = [found('seated-db-press', 8), three('seated-db-press', 8, 11, 4)].map((x) => ({ ...x, ...role }));
    expect(next('seated-db-press', h, role).base).toEqual([10, 20]);
    expect(sets(next('seated-db-press', h, role))).toEqual([[8, 12], [8, 12], [8, 12]]);
    expect(next('seated-db-press', h, { ...role, phase: RE(1) }).base).toEqual([10, 15]);
  });
  it('dumbbells and bands aim for 1–2 left; a heavy dumbbell lift keeps the range of the main lift', () => {
    expect(next('db-curl', []).reserve).toEqual([1, 2]);
    expect(next('db-bench', [], { role: 'heavy' }).base).toEqual([4, 6]);
  });
});

describe('the next dumbbell (§5.4)', () => {
  const up = (w: number, reps: number, left: number) => next('db-curl', [found('db-curl', w), three('db-curl', w, reps, left)]).sets[0];
  it('10 → 12 kg after about 20 reps', () => {
    expect(up(10, 18, 2).weight).toBe(10);
    expect(up(10, 20, 2)).toMatchObject({ weight: 12, reps: 10 });
  });
  it('8 → 10 kg after about 22', () => {
    expect(up(8, 20, 2).weight).toBe(8);
    expect(up(8, 22, 2)).toMatchObject({ weight: 10, reps: 10 });
  });
  it('below that at 25: 6 → 8 kg with 2 left, 4 → 6 kg (+50 %) only with 5 or more', () => {
    expect(up(6, 24, 2).weight).toBe(6);
    expect(up(6, 25, 2)).toMatchObject({ weight: 8, reps: 10 });
    expect(up(4, 25, 2)).toMatchObject({ weight: 4, reps: 25 });
    expect(up(4, 25, 5)).toMatchObject({ weight: 6, reps: 10 });
  });
  it('too heavy: straight to the lighter one, for the reps that take the same effort', () => {
    const p = next('db-curl', [found('db-curl', 10), three('db-curl', 12, 8, 0)]);
    expect(sets(p)).toEqual([[10, 15], [10, 15], [10, 15]]);
    expect(p.reason).toBe('12 kg was a bit too much, so 10 kg for 15 reps.');
  });
  it('a next one that was far too much waits a few sessions before its next try', () => {
    const miss = past('reverse-fly', '2027-01-20', [[4, 10], [4, 6], [4, 5, 0]]);
    const at25 = (n: number) => past('reverse-fly', `2027-02-${10 + n}`, [[2, 25], [2, 25], [2, 25, 5]]);
    expect(next('reverse-fly', [miss, at25(0)]).sets[0]).toMatchObject({ weight: 2, reps: 25 });
    expect(next('reverse-fly', [miss, at25(0), at25(1), at25(2), at25(3)]).sets[0]).toMatchObject({ weight: 4, reps: 10 });
  });
  it('a new rep range never changes the dumbbell, and not the reps either', () => {
    const h = [past('db-curl', '2027-02-06', [[8, 14], [8, 14, 2]], { reps: [10, 15] }), past('db-curl', '2027-02-13', [[8, 14], [8, 14, 2]], { reps: [10, 15] })];
    expect(sets(next('db-curl', h))).toEqual([[8, 15], [8, 14], [8, 14]]);
    const peak = next('db-curl', [found('db-curl', 8), three('db-curl', 8, 18, 1)], { phase: { type: 'peak' } });
    expect(sets(peak)).toEqual([[8, 18], [8, 18]]);
  });
});

describe('finding a dumbbell (§5.3)', () => {
  it('asks after every set and goes up one dumbbell at a time', () => {
    const p = next('db-row', []);
    expect(p.mode).toBe('find');
    expect(p.sets.every((s) => s.ask)).toBe(true);
    expect(adjustAfterSet(gym, ex('db-curl'), p, MAINTAIN, { kind: 'work', weight: 6, reps: 10, reserve: 5 })).toMatchObject({ weight: 8, reps: 10, reason: '5 or more left: next set with 8 kg.' });
  });
  it('after the last set it says what happens next time, and changes nothing today', () => {
    const p = next('db-row', []);
    const a = adjustAfterSet(gym, ex('db-row'), p, MAINTAIN, { kind: 'work', weight: 10, reps: 10, reserve: 5 }, false);
    expect(a).toEqual({ reason: '5 or more left: next time 12 kg.' });
  });
  it('goes on in the next session, one dumbbell higher, until one ends with fewer than 5 left', () => {
    const one = past('db-curl', '2027-02-06', [[4, 10, 5], [6, 10, 5], [8, 10, 5]]);
    const p = next('db-curl', [one]);
    expect(p.mode).toBe('find');
    expect(sets(p)).toEqual([[10, 10], [10, 10], [10, 10]]);
    const two = past('db-curl', '2027-02-13', [[10, 10, 5], [12, 10, 4], [12, 10, 3]]);
    const q = next('db-curl', [one, two]);
    expect(q.mode).toBe('normal');
    expect(sets(q)).toEqual([[12, 11], [12, 11], [12, 11]]);
  });
  it('with 12 kg in hand: 5 more reps, in the session and in the next one', () => {
    const p = next('db-row', []);
    expect(adjustAfterSet(gym, ex('db-row'), p, MAINTAIN, { kind: 'work', weight: 12, reps: 10, reserve: 5 })).toMatchObject({ weight: 12, reps: 15 });
    expect(sets(next('db-row', [past('db-row', '2027-02-13', [[12, 10, 5], [12, 15, 5]])]))).toEqual([[12, 20], [12, 20], [12, 20]]);
  });
  it('too much on the way: one dumbbell down for the same effort, and it’s found', () => {
    const p = next('db-curl', []);
    expect(adjustAfterSet(gym, ex('db-curl'), p, MAINTAIN, { kind: 'work', weight: 10, reps: 7, reserve: 0 })).toMatchObject({ weight: 8, reps: 15 });
    expect(next('db-curl', [past('db-curl', '2027-02-13', [[8, 10, 5], [10, 7, 0], [8, 15, 5]])]).mode).toBe('normal');
  });
  it('a dumbbell done in another role is known already', () => {
    const p = next('db-bench', [{ ...three('db-bench', 10, 12, 2), role: 'light' }]);
    expect(p.mode).toBe('normal');
    expect(p.sets[0].weight).toBe(10);
  });
});

describe('bands and bodyweight use the same table (§5.4)', () => {
  it('a band: more reps, then the next one at the top with 2 or more left', () => {
    const h = (reps: number, left: number) => [past('band-row', '2027-02-06', [['green', 10, 2]]), three('band-row', 'green', reps, left)];
    expect(sets(next('band-row', h(15, 4)))).toEqual([['green', 16], ['green', 16], ['green', 16]]);
    expect(sets(next('band-row', h(20, 1)))).toEqual([['green', 20], ['green', 20], ['green', 20]]);
    expect(sets(next('band-row', h(20, 2)))).toEqual([['red', 10], ['red', 10], ['red', 10]]);
  });
  it('a band that was too much: back to the reps I did with the one before', () => {
    const p = next('band-row', [three('band-row', 'green', 17, 1, { day: '2027-02-06' }), three('band-row', 'red', 7, 0)]);
    expect(sets(p)).toEqual([['green', 17], ['green', 17], ['green', 17]]);
    expect(p.reason).toBe('The red band was a bit too much, so the green band for 17 reps.');
  });
  it('bodyweight goes by reps, a plank by 5 seconds', () => {
    expect(sets(next('dead-bug', [three('dead-bug', 0, 10, 4, { reps: [6, 12] })].map((h) => ({ ...h, sets: h.sets.map((s) => ({ ...s, weight: undefined })) })))).map((x) => x[1])).toEqual([11, 11, 11]);
    const plank = (left: number) => next('plank', [past('plank', '2027-02-13', [[undefined, 40], [undefined, 40], [undefined, 40, left]], { reps: [20, 60] })]).sets.map((s) => s.reps);
    expect(plank(3)).toEqual([45, 45, 45]);
    expect(plank(2)).toEqual([45, 40, 40]);
  });
});

describe('today’s rules stay after pain, a break and in a lighter week (§5.4)', () => {
  const h = [found('db-curl', 10), three('db-curl', 10, 14, 5)];
  it('pain: the same again', () => expect(sets(next('db-curl', h, { painSinceLast: true }))).toEqual([[10, 14], [10, 14], [10, 14]]));
  it('7–13 days off: the same again', () => expect(sets(next('db-curl', h, { breakDays: 9 }))).toEqual([[10, 14], [10, 14], [10, 14]]));
  it('14–27 days off: lighter, one set fewer', () => expect(sets(next('db-curl', h, { breakDays: 16 }))).toEqual([[8, 10], [8, 10]]));
  it('a lighter week: half the sets, about 10 % less', () => expect(next('db-curl', h, { lighterWeek: true }).sets).toHaveLength(2));
});

describe('when 12 kg isn’t enough (§5.4)', () => {
  const row = (w: number, reps: number, left: number) => three('db-row', w, reps, left);
  it('25 reps in every set with 2 or more left', () => {
    expect(gettingLight(gym, ex('db-row'), row(12, 25, 2))).toBe(true);
    expect(gettingLight(gym, ex('db-row'), row(12, 25, 1))).toBe(false);
    expect(gettingLight(gym, ex('db-row'), row(12, 24, 5))).toBe(false);
    expect(gettingLight(gym, ex('db-row'), row(10, 25, 5))).toBe(false);
  });
  it('the plan stays at 25', () => expect(sets(next('db-row', [found('db-row', 12), row(12, 25, 4)]))).toEqual([[12, 25], [12, 25], [12, 25]]));
  it('slower: the reps start again at 12, with a table of their own', () => {
    const h = [found('db-row', 12), row(12, 25, 4)];
    const p = next('db-row', h, { slow: true });
    expect(sets(p)).toEqual([[12, 12], [12, 12], [12, 12]]);
    expect(p.reason).toBe('Slower now: 3 seconds down, 1 second pause. 12 kg again, from 12 reps.');
    const slow = { ...three('db-row', 12, 12, 3), day: '2027-02-16', slow: true };
    expect(sets(next('db-row', [...h, slow], { slow: true }))).toEqual([[12, 13], [12, 13], [12, 13]]);
    // Back at normal speed: on from the last session at normal speed.
    expect(sets(next('db-row', [...h, slow]))).toEqual([[12, 25], [12, 25], [12, 25]]);
  });
});
