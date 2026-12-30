import { describe, expect, it } from 'vitest';
import type { Entry } from './food';
import { dayOrder, decide, mealLine, mealsOver, moveDown, noTaps, pullUp, putAway, tapsOn, TRAIN, WEIGH, YESTERDAY, type Doing, type Taps } from './now';
import { DEFAULT_ANCHORS } from './tuning';

// §10.1: Today goes by what I've done, my order and my taps, not by the clock.
const DAY = '2026-12-17';
const anchors = DEFAULT_ANCHORS.map((a) => ({ ...a }));
/** A moment on the app's day, as minutes: '09:30', or '25:10' for 01:10 the next morning. */
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const ms = (t: string) => new Date(`${DAY}T00:00`).getTime() + min(t) * 60_000;
let n = 0;
const ate = (meal: string, t: string, o: Partial<Entry> = {}): Entry => ({ id: `e${n++}`, day: DAY, meal, at: ms(t), kind: 'food', kcal: 600, ...o });
const skipped = (meal: string): Entry => ({ id: `s${n++}`, day: DAY, meal, at: 0, kind: 'skipped' });
const at = (t: string, o: Partial<Doing> = {}): Doing => ({ now: ms(t), minute: min(t), anchors, weighAfter: 0, entries: [], weighed: false, workout: 'open', tracking: 'full', review: false, room: false, extras: [], gapH: 4, taps: noTaps(DAY), ...o });
const said = (d: Doing) => {
  const x = decide(d);
  return `${x.one ?? '-'} (${x.why}): ${x.rows.join(' ')}${x.snack ? ` [room: ${x.snack}]` : ''}${x.small.length ? ` [later: ${x.small.join(' ')}]` : ''}`;
};

describe('what comes first on Today (§10.1)', () => {
  it('my order: weigh-in, breakfast, lunch, workout, dinner', () => {
    expect(said(at('08:00'))).toBe('weigh (order): breakfast lunch train dinner');
    expect(said(at('08:00', { weighed: true }))).toBe('breakfast (order): lunch train dinner');
  });
  it('the workout sits before the last main meal, whatever the order', () => {
    const [b, l, s, d] = anchors;
    expect(dayOrder([l, b, s, d], 0)).toEqual([WEIGH, 'lunch', 'breakfast', TRAIN, 'dinner']);
    expect(dayOrder([b, d], 1)).toEqual(['breakfast', WEIGH, TRAIN, 'dinner']);
    expect(dayOrder([b], 0)).toEqual([WEIGH, TRAIN, 'breakfast']);
  });
  it('the time of day changes nothing: a lunch logged at 16:30, breakfast still open at 20:00', () => {
    expect(said(at('16:31', { weighed: true, entries: [ate('breakfast', '15:00'), ate('lunch', '16:30')] }))).toBe('train (order): dinner');
    expect(said(at('20:00', { weighed: true }))).toBe('breakfast (order): lunch train dinner');
  });
  it('after midnight it’s still the same day, and nothing has gone away', () => {
    expect(said(at('25:10', { weighed: true, entries: [ate('breakfast', '12:00'), ate('lunch', '22:30')] }))).toBe('train (order): dinner');
  });
  it('1: what I tapped leads until it’s done or I move it, also over the review and a long gap', () => {
    const taps = pullUp(noTaps(DAY), 'dinner', ms('10:00'));
    const o = { weighed: true, review: true, entries: [ate('breakfast', '09:00')], taps };
    expect(said(at('15:00', o))).toBe('dinner (tapped): review lunch train');
    expect(said(at('15:00', { ...o, entries: [...o.entries, ate('dinner', '14:59')] }))).toBe('review (review): lunch train');
    expect(said(at('15:00', { ...o, taps: moveDown(taps, 'dinner', ms('14:59'), true) }))).toBe('review (review): lunch train dinner');
  });
  it('2: the review leads on its day once a meal is logged, not before', () => {
    expect(said(at('08:00', { review: true }))).toBe('weigh (order): breakfast lunch train dinner');
    expect(said(at('15:00', { review: true, entries: [ate('breakfast', '09:00')] }))).toBe('review (review): lunch train dinner');
    expect(said(at('15:00', { review: true, entries: [skipped('breakfast')], weighed: true }))).toBe('review (review): lunch train dinner');
    // With tracking Off there are no meals to wait for.
    expect(said(at('09:00', { review: true, tracking: 'off', weighed: true }))).toBe('review (review): train');
    // Moved down: the last thing of the day.
    const taps = moveDown(noTaps(DAY), 'review', ms('09:01'), false);
    expect(said(at('09:05', { review: true, entries: [ate('breakfast', '09:00')], taps }))).toBe('lunch (order): train dinner review');
  });
  it('3: 4 hours without food: the next open meal leads, before the workout', () => {
    const entries = [ate('breakfast', '09:00'), ate('lunch', '12:00')];
    expect(said(at('15:59', { entries }))).toBe('train (order): dinner');
    expect(said(at('16:00', { entries }))).toBe('dinner (gap): train');
    // A snack counts as food, and my own number of hours is used.
    expect(said(at('16:00', { entries: [...entries, ate('between', '14:00')] }))).toBe('train (order): dinner');
    expect(said(at('15:00', { entries, gapH: 3 }))).toBe('dinner (gap): train');
  });
  it('the night before is no gap, and without a meal left there’s none either', () => {
    expect(said(at('11:00'))).toBe('weigh (order): breakfast lunch train dinner');
    expect(said(at('23:00', { entries: [ate('breakfast', '09:00'), skipped('lunch'), ate('dinner', '18:00')] }))).toBe('- (done): train');
  });
  it('4 → 5: nothing open: that’s it for today', () => {
    expect(said(at('19:00', { weighed: true, workout: 'none', entries: [ate('breakfast', '09:00'), ate('lunch', '13:00'), ate('dinner', '18:30')] }))).toBe('- (done): ');
    expect(said(at('19:00', { weighed: true, workout: 'none', entries: [skipped('breakfast'), skipped('lunch'), skipped('dinner')] }))).toBe('- (done): ');
  });
});

describe('the weigh-in', () => {
  it('leaves as soon as I eat, weighed or not', () => {
    expect(said(at('09:00', { entries: [ate('breakfast', '08:59')] }))).toBe('lunch (order): train dinner');
    // A photo I haven't filled in was eaten. A skipped or planned meal wasn't.
    expect(said(at('09:00', { entries: [ate('breakfast', '08:59', { fill: { state: 'waiting' } })] }))).toBe('lunch (order): train dinner');
    expect(said(at('09:00', { entries: [skipped('breakfast')] }))).toBe('weigh (order): lunch train dinner');
    expect(said(at('09:00', { entries: [ate('dinner', '08:59', { planned: true })] }))).toBe('weigh (order): breakfast lunch train dinner');
  });
  it('isn’t offered after 14:00, unless I had pulled it up', () => {
    expect(decide(at('13:59')).one).toBe(WEIGH);
    expect(said(at('14:00'))).toBe('breakfast (order): lunch train dinner');
    expect(decide(at('14:30', { taps: pullUp(noTaps(DAY), WEIGH, ms('13:50')) })).one).toBe(WEIGH);
  });
  it('“Not today” puts it away until tomorrow, and undo brings it back', () => {
    const before = noTaps(DAY);
    const taps = putAway(before, WEIGH);
    expect(said(at('08:00', { taps }))).toBe('breakfast (order): lunch train dinner');
    expect(decide(at('08:00', { taps: before })).one).toBe(WEIGH);
    expect(tapsOn('2026-12-18', taps)).toEqual(noTaps('2026-12-18'));
  });
});

describe('the workout', () => {
  it('training before eating anything', () => {
    const taps = pullUp(noTaps(DAY), TRAIN, ms('07:00'));
    expect(said(at('07:01', { taps }))).toBe('train (tapped): weigh breakfast lunch dinner');
    expect(said(at('08:30', { taps, workout: 'none' }))).toBe('weigh (order): breakfast lunch dinner');
  });
  it('the week’s 4 are done: last in the list, and it never leads by itself', () => {
    const done = { weighed: true, workout: 'rest' as const };
    expect(said(at('12:00', { ...done, extras: ['low'], entries: [ate('breakfast', '09:00')] }))).toBe('lunch (order): dinner low train');
    const all = [ate('breakfast', '09:00'), ate('lunch', '13:00'), ate('dinner', '18:30')];
    expect(said(at('19:00', { ...done, entries: all }))).toBe('- (done):  [later: train]');
    expect(said(at('19:00', { ...done, entries: all, taps: pullUp(noTaps(DAY), TRAIN, ms('19:00')) }))).toBe('train (tapped): ');
  });
});

describe('“Later”, “Skip” and undo', () => {
  it('Later: to the end, the next one comes up; the first moved comes back first', () => {
    let taps: Taps = moveDown(noTaps(DAY), WEIGH, ms('08:00'), false);
    expect(said(at('08:01', { taps }))).toBe('breakfast (order): lunch train dinner weigh');
    taps = moveDown(taps, 'breakfast', ms('08:02'), true);
    expect(said(at('08:03', { taps }))).toBe('lunch (order): train dinner weigh breakfast');
    // Undo is the taps from before.
    expect(said(at('08:03', { taps: moveDown(noTaps(DAY), WEIGH, ms('08:00'), false) }))).toBe('breakfast (order): lunch train dinner weigh');
  });
  it('Later during a long gap: the rule rests for an hour, then food leads again', () => {
    const entries = [ate('breakfast', '09:00')];
    expect(said(at('13:30', { entries }))).toBe('lunch (gap): train dinner');
    const taps = moveDown(noTaps(DAY), 'lunch', ms('13:30'), true);
    expect(said(at('13:31', { entries, taps }))).toBe('train (order): dinner lunch');
    expect(said(at('14:29', { entries, taps }))).toBe('train (order): dinner lunch');
    expect(said(at('14:30', { entries, taps }))).toBe('dinner (gap): train lunch');
  });
  it('pulling something else up rests it too', () => {
    const entries = [ate('breakfast', '09:00'), ate('lunch', '11:00')];
    const taps = pullUp(noTaps(DAY), TRAIN, ms('15:10'));
    expect(said(at('15:11', { entries, taps }))).toBe('train (tapped): dinner');
    // Trained by 16:05: dinner is next in my order anyway.
    expect(said(at('16:05', { entries, taps, workout: 'none' }))).toBe('dinner (order): ');
    expect(said(at('16:10', { entries, taps, workout: 'none' }))).toBe('dinner (gap): ');
  });
  it('Later during a long gap with only one meal open: it stays, without the reason, and there’s no Later', () => {
    const o = { workout: 'none' as const, entries: [ate('breakfast', '09:00'), ate('lunch', '12:00')] };
    const before = decide(at('16:30', o));
    expect([before.one, before.why, before.later]).toEqual(['dinner', 'gap', true]);
    const after = decide(at('16:31', { ...o, taps: moveDown(noTaps(DAY), 'dinner', ms('16:30'), true) }));
    expect([after.one, after.why, after.later]).toEqual(['dinner', 'order', false]);
  });
  it('a skipped meal is filed, and the next one comes', () => {
    expect(said(at('12:00', { weighed: true, entries: [skipped('breakfast')] }))).toBe('lunch (order): train dinner');
  });
});

describe('what isn’t part of the order', () => {
  it('a snack is a row when there’s room, and never leads by itself', () => {
    expect(said(at('12:00', { weighed: true, room: true, entries: [ate('breakfast', '09:00')] }))).toBe('lunch (order): train dinner snack');
    const all = [ate('breakfast', '09:00'), ate('lunch', '13:00'), ate('dinner', '18:30')];
    expect(said(at('19:00', { weighed: true, room: true, workout: 'none', entries: all }))).toBe('- (done):  [room: snack]');
    expect(said(at('19:00', { weighed: true, room: true, workout: 'none', entries: [...all, ate('snack', '16:00')] }))).toBe('- (done): ');
    // Planned: it's there, room or not.
    expect(said(at('12:00', { weighed: true, entries: [ate('breakfast', '09:00'), ate('snack', '09:00', { planned: true })] }))).toBe('lunch (order): train dinner snack');
  });
  it('photos to fill in and the like come after the day’s own things, and lead only when tapped', () => {
    const o = { weighed: true, workout: 'none' as const, extras: ['fill-1', 'low'], entries: [ate('breakfast', '09:00'), ate('lunch', '13:00'), ate('dinner', '18:30')] };
    expect(said(at('19:00', o))).toBe('- (done): fill-1 [later: low]');
    const taps = pullUp(noTaps(DAY), 'low', ms('19:00'));
    expect(said(at('19:01', { ...o, taps }))).toBe('low (tapped): fill-1');
    expect(decide(at('19:01', { ...o, taps })).later).toBe(true);
    expect(said(at('19:02', { ...o, taps: moveDown(taps, 'low', ms('19:02'), false) }))).toBe('- (done): fill-1 [later: low]');
  });
  it('a meal that doesn’t count for a full day is offered in my order, until the next one is logged', () => {
    const mine = anchors.map((a) => (a.id === 'breakfast' ? { ...a, main: false } : a));
    expect(said(at('08:00', { anchors: mine, weighed: true }))).toBe('breakfast (order): lunch train dinner');
    expect(said(at('13:00', { anchors: mine, entries: [ate('lunch', '12:59')] }))).toBe('train (order): dinner');
  });
  it('tracking Off: no meals', () => expect(said(at('08:00', { tracking: 'off', room: true }))).toBe('weigh (order): train'));
});

describe('the end of the day (30 December 2026)', () => {
  const all = [ate('breakfast', '09:00'), ate('lunch', '13:00'), ate('dinner', '18:30')];
  it('after my last meal an open workout doesn’t lead any more, stays in the list, and comes up when tapped', () => {
    expect(said(at('16:30', { weighed: true, entries: all.slice(0, 2) }))).toBe('train (order): dinner');
    expect(said(at('22:15', { weighed: true, entries: all }))).toBe('- (done): train');
    // A photo of dinner is dinner. A plan isn't.
    expect(said(at('22:15', { weighed: true, entries: [...all.slice(0, 2), ate('dinner', '18:30', { fill: { state: 'waiting' } })] }))).toBe('- (done): train');
    expect(said(at('16:30', { weighed: true, entries: [...all.slice(0, 2), ate('dinner', '18:30', { planned: true })] }))).toBe('train (order): dinner');
    const taps = pullUp(noTaps(DAY), TRAIN, ms('22:15'));
    expect(said(at('22:16', { weighed: true, entries: all, taps }))).toBe('train (tapped): ');
    expect(decide(at('22:16', { weighed: true, entries: all, taps })).later).toBe(true);
    expect(said(at('22:17', { weighed: true, entries: all, taps: moveDown(taps, TRAIN, ms('22:17'), false) }))).toBe('- (done): train');
  });
  it('it goes by what I logged, not by the clock: an early dinner counts, skipping dinner in the morning doesn’t', () => {
    expect(said(at('14:00', { weighed: true, entries: [ate('dinner', '13:59')] }))).toBe('breakfast (order): lunch train');
    expect(said(at('10:00', { weighed: true, entries: [ate('breakfast', '09:00'), skipped('dinner')] }))).toBe('lunch (order): train');
    expect(said(at('13:30', { weighed: true, entries: [ate('breakfast', '09:00'), skipped('dinner'), ate('lunch', '13:00')] }))).toBe('- (done): train');
    expect(mealsOver(anchors, [skipped('breakfast'), skipped('lunch'), skipped('dinner')])).toBe(true);
  });
  it('with tracking Off nothing changes', () => {
    expect(said(at('22:15', { weighed: true, tracking: 'off', entries: all }))).toBe('train (order): ');
  });
  it('the small things fold up, an open workout, a photo and a planned snack stay', () => {
    const o = { weighed: true, room: true, extras: ['fill-1', 'low', 'plan'], entries: all };
    expect(said(at('22:15', o))).toBe('- (done): train fill-1 [room: snack] [later: low plan]');
    expect(said(at('22:15', { ...o, entries: [...all, ate('snack', '09:00', { planned: true })] }))).toBe('- (done): train snack fill-1 [later: low plan]');
    // One tapped: it leads, and the others are ordinary rows meanwhile.
    expect(said(at('22:15', { ...o, taps: pullUp(noTaps(DAY), 'plan', ms('22:15')) }))).toBe('plan (tapped): train snack fill-1 low');
  });
  it('during the day nothing folds', () => {
    expect(said(at('12:00', { weighed: true, extras: ['fill-1', 'low', 'plan'], entries: [all[0]] }))).toBe('lunch (order): train dinner fill-1 low plan');
  });
});

describe('yesterday’s missing meal (§6.2)', () => {
  it('the first row, until two main meals of today are logged or skipped', () => {
    const o = { yesterday: true, weighed: true, extras: ['low'] };
    expect(said(at('08:00', o))).toBe('breakfast (order): missing lunch train dinner low');
    expect(said(at('09:00', { ...o, entries: [ate('breakfast', '08:59')] }))).toBe('lunch (order): missing train dinner low');
    expect(said(at('12:30', { ...o, entries: [ate('breakfast', '08:59'), skipped('lunch')] }))).toBe('train (order): dinner low');
    // A snack isn't a main meal, a plan isn't logged.
    expect(decide(at('11:00', { ...o, entries: [ate('breakfast', '08:59'), ate('snack', '10:00'), ate('lunch', '08:59', { planned: true })] })).rows[0]).toBe(YESTERDAY);
  });
  it('tapped it leads, and is gone for good after the second meal', () => {
    const taps = pullUp(noTaps(DAY), YESTERDAY, ms('08:00'));
    expect(said(at('08:01', { yesterday: true, weighed: true, taps }))).toBe('missing (tapped): breakfast lunch train dinner');
    expect(decide(at('13:01', { yesterday: true, weighed: true, taps, entries: [ate('breakfast', '09:00'), ate('lunch', '13:00')] })).one).toBe(TRAIN);
  });
  it('with a single main meal in my day, after that one', () => {
    const one = anchors.map((a) => ({ ...a, main: a.id === 'dinner' }));
    expect(decide(at('12:00', { yesterday: true, anchors: one, weighed: true })).rows[0]).toBe(YESTERDAY);
    expect(said(at('19:00', { yesterday: true, anchors: one, workout: 'none', entries: [ate('dinner', '18:30')] }))).toBe('- (done): ');
  });
});

describe('what takes over the whole of Today', () => {
  it('a pause, an open workout, and the question after days without an entry', () => {
    for (const takeover of ['pause', 'workout', 'gap'] as const) expect(said(at('12:00', { takeover, review: true, extras: ['low'] }))).toBe(`${takeover} (takeover): `);
  });
  it('the day the question was answered: one thing, no list', () => {
    expect(said(at('12:00', { afterGap: true, extras: ['missing'] }))).toBe('train (order): ');
    expect(said(at('12:00', { afterGap: true, taps: moveDown(noTaps(DAY), TRAIN, ms('12:00'), false) }))).toBe('breakfast (order): ');
    expect(said(at('12:00', { afterGap: true, workout: 'none' }))).toBe('breakfast (order): ');
  });
});

describe('the open meals on Eat, in the same order as on Today', () => {
  const ids = (entries: Entry[], taps: Taps) => mealLine(anchors, entries, taps).map((a) => a.id).join(' ');
  it('my order, then my taps', () => {
    const t = noTaps(DAY);
    expect(ids([ate('breakfast', '09:00')], t)).toBe('lunch dinner');
    expect(ids([], moveDown(moveDown(t, 'breakfast', 0, true), 'lunch', 0, true))).toBe('dinner breakfast lunch');
    expect(ids([], pullUp(t, 'dinner', 0))).toBe('dinner breakfast lunch');
    // The snack only when I tapped it.
    expect(ids([], pullUp(t, 'snack', 0))).toBe('snack breakfast lunch dinner');
  });
});
