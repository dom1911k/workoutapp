import { describe, expect, it } from 'vitest';
import { askAboutYesterday, BETWEEN, dayStatus, gapShare, inOrder, mealAt, mealNow, mealNumbers, nextMeal, noLongGap, openMeals, openSnack, roughGuess, sortSaved, totals, usualFor, withMeal, withTimes, type Anchor, type Entry, reorder } from './food';
import { DEFAULT_ANCHORS } from './tuning';

const anchors: Anchor[] = DEFAULT_ANCHORS.map((a) => ({ ...a }));
const e = (meal: string, kind: Entry['kind'] = 'food', kcal?: number, protein?: number, estimate?: boolean): Entry => ({ id: meal + kind, day: '2026-12-16', meal, at: 0, kind, kcal, protein, estimate });

describe('the next meal in my order (§6.1, §10.1)', () => {
  const next = (...logged: string[]) => nextMeal(anchors, new Set(logged))?.id;
  it('the first one that’s open, however late it is; the snack isn’t in the order', () => {
    expect(next()).toBe('breakfast');
    expect(next('breakfast')).toBe('lunch');
    expect(next('breakfast', 'lunch')).toBe('dinner');
    expect(next('lunch')).toBe('breakfast');
  });
  it('+ and scanning pick it too, and "Between meals" after the last one', () => {
    expect(mealAt(anchors, new Set(['breakfast']))).toBe('lunch');
    expect(mealAt(anchors, new Set(['breakfast', 'lunch', 'dinner']))).toBe(BETWEEN);
  });
  it('for 45 minutes after the last food they still belong to that meal (30 December 2026)', () => {
    const min = 60_000;
    const oats = { ...e('breakfast'), at: 1000 * min };
    const now = (m: number, ...more: Entry[]) => mealNow(anchors, [oats, ...more], (1000 + m) * min);
    expect(now(0)).toBe('breakfast');
    expect(now(45)).toBe('breakfast');
    expect(now(46)).toBe('lunch');
    // The last food counts: also a snack between meals, but no plan and nothing I skipped.
    expect(now(30, { ...e(BETWEEN), at: 1020 * min })).toBe(BETWEEN);
    expect(now(30, { ...e('dinner'), at: 1020 * min, planned: true }, { ...e('lunch', 'skipped'), at: 1025 * min })).toBe('breakfast');
    // A meal I’ve taken out of my day since.
    expect(mealNow(anchors.slice(1), [oats], 1001 * min)).toBe('lunch');
  });
  it('a meal that doesn’t count for a full day steps aside once the next one is logged', () => {
    const late = { id: 'late', name: 'Supper', time: '22:00', share: 0.1, main: false };
    const mine = [{ ...anchors[0], main: false }, ...anchors.slice(1), late];
    expect(openMeals(mine, new Set()).map((a) => a.id)).toEqual(['breakfast', 'lunch', 'dinner']);
    expect(openMeals(mine, new Set(['lunch'])).map((a) => a.id)).toEqual(['dinner']);
    // After the last main meal there's no "next one": it's offered like a snack.
    expect(openSnack(mine, new Set(['snack']))?.id).toBe('late');
  });
});

describe('my order and the times it’s saved with', () => {
  const ids = (a: Anchor[]) => a.map((x) => x.id).join(' ');
  /** How every Rack up to 0.10 reads the list. */
  const older = (a: Anchor[]) => [...a].sort((x, y) => (x.time < y.time ? -1 : 1));
  it('an old list in any order comes out by its times', () => {
    const old = [anchors[3], anchors[0], { ...anchors[2] }, anchors[1]];
    expect(ids(inOrder(old))).toBe('breakfast lunch snack dinner');
  });
  it('a new order survives saving, an older Rack and an old backup', () => {
    const [b, l, s, d] = anchors;
    const mine = withTimes([l, b, d, s]);
    expect(ids(inOrder(mine))).toBe('lunch breakfast dinner snack');
    expect(ids(older(mine))).toBe('lunch breakfast dinner snack');
    expect(mine.map((a) => a.time)).toEqual(['09:00', '13:00', '16:30', '19:30']);
    // Nothing else about a meal changes.
    expect(mine[0]).toEqual({ ...l, time: '09:00' });
    // Saved again, sorted again: the same.
    expect(withTimes(inOrder(mine))).toEqual(mine);
  });
  it('two meals at the same time get an order too', () => {
    const same = withTimes([{ ...anchors[1], time: '23:59' }, { ...anchors[0], time: '23:59' }]);
    expect(same.map((a) => a.time)).toEqual(['23:58', '23:59']);
    expect(ids(older(same))).toBe('lunch breakfast');
  });
  it('a new meal gets a time between its neighbours', () => {
    const three = anchors.filter((a) => a.id !== 'snack');
    const four = withMeal(three, { id: 'snack', name: 'Snack', share: 0.1, main: false }, 2);
    expect(four.map((a) => [a.id, a.time])).toEqual([['breakfast', '09:00'], ['lunch', '13:00'], ['snack', '16:15'], ['dinner', '19:30']]);
    expect(withMeal(three, { id: 'x', name: 'Early', share: 0.1, main: true }, 0)[0].time).toBe('07:00');
  });
});

describe('no long gaps between meals (§3)', () => {
  const D = '2026-12-16';
  const at = (meal: string, t: string, o: Partial<Entry> = {}): Entry => ({ id: meal + t, day: D, meal, at: new Date(`${t < '04:00' ? '2026-12-17' : D}T${t}`).getTime(), kind: 'food', kcal: 500, ...o });
  const good = (...es: Entry[]) => noLongGap(anchors, D, es);
  it('breakfast at 10:20, lunch at 14:35, dinner at 20:30 is a normal day', () => expect(good(at('breakfast', '10:20'), at('lunch', '14:35'), at('dinner', '20:30'))).toBe(true));
  it('more than 6 hours between two is a long gap; exactly 6 isn’t', () => {
    expect(good(at('breakfast', '08:00'), at('lunch', '14:00'), at('dinner', '20:00'))).toBe(true);
    expect(good(at('breakfast', '08:00'), at('lunch', '14:01'), at('dinner', '20:00'))).toBe(false);
  });
  it('a snack breaks a gap, also one between meals', () => {
    const day = [at('breakfast', '08:00'), at('lunch', '12:00'), at('dinner', '20:00')];
    expect(good(...day)).toBe(false);
    expect(good(...day, at('snack', '16:00'))).toBe(true);
    expect(good(...day, at('between', '16:00'))).toBe(true);
  });
  it('a skipped meal can leave one', () => expect(good(at('breakfast', '08:00'), at('lunch', '12:00', { kind: 'skipped' }), at('dinner', '18:30'))).toBe(false));
  it('a dinner after midnight belongs to the day', () => expect(good(at('breakfast', '15:00'), at('lunch', '20:00'), at('dinner', '01:00'))).toBe(true));
  it('can’t be judged: not complete, caught up later, one meal only, added the next morning', () => {
    expect(good(at('breakfast', '08:00'), at('lunch', '12:00'))).toBeUndefined();
    expect(good(at('breakfast', '19:50'), at('lunch', '19:51'), at('dinner', '20:10'))).toBeUndefined();
    expect(good(at('breakfast', '08:00', { kind: 'skipped' }), at('lunch', '13:00'), at('dinner', '20:00', { kind: 'skipped' }))).toBeUndefined();
    expect(good(at('breakfast', '08:00'), at('lunch', '12:00'), { ...at('dinner', '08:30'), at: new Date('2026-12-17T08:30').getTime() })).toBeUndefined();
  });
  it('two helpings of one meal aren’t catching up', () => expect(good(at('breakfast', '08:00'), at('lunch', '13:00'), at('lunch', '13:10'), at('dinner', '18:00'))).toBe(true));
  it('the share of days that can be judged; pauses are left out', () => {
    const ok = [at('breakfast', '10:20'), at('lunch', '14:35'), at('dinner', '20:00')];
    const bad = [at('breakfast', '08:00'), at('lunch', '15:00'), at('dinner', '20:00')];
    const day = (entries: Entry[], paused = false) => ({ day: D, entries, paused });
    expect(gapShare(anchors, [day(ok), day(ok), day(ok), day(bad), day([]), day(bad, true)])).toBe(0.75);
    expect(gapShare(anchors, [day([]), day(bad, true)])).toBeUndefined();
  });
});

describe('day status (§6.2)', () => {
  it('no entries: not tracked', () => expect(dayStatus(anchors, []).status).toBe('not-tracked'));
  it('every main meal logged or skipped: complete; the snack is optional', () => {
    expect(dayStatus(anchors, [e('breakfast'), e('lunch', 'skipped'), e('dinner')]).status).toBe('complete');
  });
  it('a main meal missing: still open, and named', () => {
    const d = dayStatus(anchors, [e('breakfast'), e('lunch')]);
    expect(d.status).toBe('open');
    expect(d.missing.map((a) => a.id)).toEqual(['dinner']);
  });
  it('"Don’t know" makes it partial', () => expect(dayStatus(anchors, [e('breakfast'), e('lunch'), e('dinner', 'unknown')]).status).toBe('partial'));
  it('next morning asks about one or two missing meals, not about an untracked day', () => {
    expect(askAboutYesterday(anchors, [e('breakfast')]).map((a) => a.id)).toEqual(['lunch', 'dinner']);
    expect(askAboutYesterday(anchors, [])).toEqual([]);
    expect(askAboutYesterday(anchors, [e('snack')])).toEqual([]);
  });
});

describe('numbers', () => {
  it('rough guess: 400 / 650 / 900 kcal, 15 / 30 / 45 g', () => {
    expect(roughGuess('normal', 'high')).toEqual({ kcal: 650, protein: 45 });
    expect(roughGuess('small', 'low')).toEqual({ kcal: 400, protein: 15 });
  });
  it('totals skip skipped meals and remember estimates', () => {
    const t = totals([e('breakfast', 'food', 520, 32), e('lunch', 'skipped'), e('dinner', 'food', 650, 30, true)]);
    expect(t).toEqual({ kcal: 1170, protein: 62, estimate: true, missingKcal: 0 });
  });
  it('an unknown number stays unknown, never 0', () => {
    expect(mealNumbers([{ name: 'Tea' }])).toEqual({ kcal: undefined, protein: undefined });
    expect(mealNumbers([{ name: 'Oats', kcal: 300, protein: 10 }, { name: 'Tea' }])).toEqual({ kcal: 300, protein: 10 });
  });
});

describe('usual and saved meals', () => {
  const usuals = [
    { id: 'a', anchor: 'breakfast', weekend: false, name: 'Oats', items: [] },
    { id: 'b', anchor: 'breakfast', weekend: true, name: 'Eggs', items: [] },
  ];
  it('weekend variant on Saturday and Sunday', () => {
    expect(usualFor(usuals, 'breakfast', '2026-12-19')?.name).toBe('Eggs'); // Saturday
    expect(usualFor(usuals, 'breakfast', '2026-12-16')?.name).toBe('Oats'); // Wednesday
    expect(usualFor(usuals.slice(0, 1), 'breakfast', '2026-12-20')?.name).toBe('Oats'); // no weekend one
  });
  it('saved meals sorted by what I eat at this meal', () => {
    const m = (name: string, uses: Record<string, number>) => ({ id: name, name, items: [], uses });
    expect(sortSaved([m('Curry', { dinner: 5 }), m('Wrap', { lunch: 3 }), m('Salmon rice', { dinner: 7 })], 'dinner').map((x) => x.name)).toEqual(['Salmon rice', 'Curry', 'Wrap']);
  });
});

describe('§6.1 a new order from "Your day"', () => {
  const a = (id: string, time: string, main = true): Anchor => ({ id, name: id, time, share: 0.25, main });
  const day = [a('breakfast', '09:00'), a('lunch', '13:00'), { ...a('snack', '16:30', false) }, a('dinner', '19:30')];
  it('the times rise in the new order, the snack stays before the last meal, the weigh-in counts in meals', () => {
    const r = reorder(day, ['lunch', 'weigh', 'dinner', 'breakfast'], 'weigh');
    expect(r.anchors.map((x) => `${x.id} ${x.time}`)).toEqual(['lunch 09:00', 'dinner 13:00', 'snack 16:30', 'breakfast 19:30']);
    expect(r.weighAfter).toBe(1);
    expect(inOrder(r.anchors)).toEqual(r.anchors);
  });
  it('putting everything back gives the old list', () => {
    const r = reorder(day, ['dinner', 'breakfast', 'lunch', 'weigh'], 'weigh');
    expect(reorder(r.anchors, ['weigh', 'breakfast', 'lunch', 'dinner'], 'weigh')).toEqual({ anchors: day, weighAfter: 0 });
  });
});
