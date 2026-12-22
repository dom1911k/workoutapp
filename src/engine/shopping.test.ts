import { describe, expect, it } from 'vitest';
import type { Entry, SavedMeal, UsualMeal } from './food';
import { freshPlan, lastDay, needText, planToday, shoppingList, tick, usualTimes, type ShoppingPlan } from './shopping';

// Tuesday 22 December 2026: the list runs from Wednesday 23 to Tuesday 29.
const TODAY = '2026-12-22';
const skyr = { name: 'Skyr', foodId: 'off:1', grams: 250 };
const oats = { name: 'Oats', foodId: 'bls:C1', grams: 60 };
const week: UsualMeal = { id: 'u1', anchor: 'breakfast', weekend: false, name: 'Skyr with oats', items: [skyr, oats, { name: 'Banana', kcal: 95 }] };
const sat: UsualMeal = { id: 'u2', anchor: 'breakfast', weekend: true, name: 'Eggs', items: [{ name: 'Eggs', kcal: 230 }] };
const chili: SavedMeal = { id: 'm1', name: 'Chili', items: [{ name: 'Beef', foodId: 'bls:U1', grams: 800 }, { name: 'Rice', foodId: 'bls:C3', grams: 200, prep: 'raw' }], uses: {}, pot: { servings: 4 } };
const bowl: SavedMeal = { id: 'm2', name: 'Bowl', items: [{ name: 'Rice', foodId: 'bls:C3', grams: 150, prep: 'cooked' }, oats], uses: {} };
const foods = new Map([['off:1', { packG: 400 }], ['off:2', { unit: 'ml' as const, packG: 1000 }]]);
const list = (p: ShoppingPlan, o: { usuals?: UsualMeal[]; saved?: SavedMeal[]; planned?: Entry[] } = {}) => shoppingList(p, { usuals: o.usuals ?? [week, sat], saved: o.saved ?? [chili, bowl], planned: o.planned ?? [], foods });
const line = (l: ReturnType<typeof list>, name: string) => l.filter((x) => x.name === name).map(needText);

describe('the shopping list (§6.3)', () => {
  it('covers the days from tomorrow', () => {
    const p = freshPlan(TODAY);
    expect([p.from, lastDay(p)]).toEqual(['2026-12-23', '2026-12-29']);
  });
  it('counts the weekday breakfast on 5 days and the weekend one on 2', () => {
    expect(Object.fromEntries(usualTimes([week, sat], freshPlan(TODAY)))).toEqual({ u1: 5, u2: 2 });
    expect(Object.fromEntries(usualTimes([week], freshPlan(TODAY)))).toEqual({ u1: 7 });
  });
  it('adds up the usual meals, with packs, and counts what has no weight', () => {
    const l = list(freshPlan(TODAY));
    expect(line(l, 'Skyr')).toEqual(['1.25 kg, 4 packs of 400 g']);
    expect(line(l, 'Oats')).toEqual(['300 g']);
    expect(line(l, 'Banana')).toEqual(['5 ×']);
    expect(line(l, 'Eggs')).toEqual(['2 ×']);
    expect(l.map((x) => x.name)).toEqual(['Banana', 'Eggs', 'Oats', 'Skyr']);
  });
  it('a dish to cook adds the whole pot, twice if I cook it twice, together with the same food elsewhere', () => {
    const l = list({ ...freshPlan(TODAY), cook: { m1: 2, m2: 1 } });
    expect(line(l, 'Beef')).toEqual(['1.6 kg']);
    expect(line(l, 'Oats')).toEqual(['360 g']);
  });
  it('raw and cooked weights are never added together, and cooked says so', () => {
    expect(line(list({ ...freshPlan(TODAY), cook: { m1: 1, m2: 1 } }), 'Rice').sort()).toEqual(['150 g cooked', '200 g']);
  });
  it('a usual meal can be left out', () => expect(line(list({ ...freshPlan(TODAY), off: ['u1'] }), 'Skyr')).toEqual([]));
  it('planned meals count, but not once eaten and not out of a pot that’s already cooked', () => {
    const e = (p: Partial<Entry>): Entry => ({ id: 'e', day: TODAY, meal: 'dinner', at: 0, kind: 'food', name: 'Milk', foodId: 'off:2', grams: 1300, ...p });
    const none = { usuals: [], saved: [] };
    expect(line(list(freshPlan(TODAY), { ...none, planned: [e({ planned: true })] }), 'Milk')).toEqual(['1.3 l, 2 packs of 1000 ml']);
    expect(list(freshPlan(TODAY), { ...none, planned: [e({})] })).toEqual([]);
    expect(list(freshPlan(TODAY), { ...none, planned: [e({ planned: true, pots: [{ id: 'p', share: 0.4 }] })] })).toEqual([]);
  });
  it('an amount typed into the name is a weight, a count isn’t', () => {
    const u = { ...week, items: [{ name: 'Skyr 150 g' }, { name: 'Milk 0,2 l' }, { name: '3 eggs' }, { name: 'Rice 90 g dry' }, { name: 'Rice 200 g cooked' }] };
    expect(list(freshPlan(TODAY), { usuals: [u] }).map((x) => `${x.name}: ${needText(x)}`)).toEqual(['3 eggs: 7 ×', 'Milk: 1.4 l', 'Rice: 630 g', 'Rice: 1.4 kg cooked', 'Skyr: 1.05 kg']);
  });
  it('exactly one pack is one pack', () => {
    const l = list({ ...freshPlan(TODAY), days: 1 }, { usuals: [{ ...week, items: [{ ...skyr, grams: 400 }] }] });
    expect(line(l, 'Skyr')).toEqual(['400 g, 1 pack of 400 g']);
  });
});

describe('ticking', () => {
  it('ticks and unticks', () => {
    let p = freshPlan(TODAY);
    p = tick(p, list(p)[0]);
    expect(list(p)[0].got).toBe(true);
    p = tick(p, list(p)[0]);
    expect(list(p)[0].got).toBe(false);
  });
  it('needing more than I ticked shows it again; needing less doesn’t', () => {
    let p = freshPlan(TODAY);
    const oatsLine = () => list(p).find((x) => x.name === 'Oats')!;
    p = tick(p, oatsLine());
    p = { ...p, cook: { m2: 1 } };
    expect(oatsLine().got).toBe(false);
    p = { ...p, cook: {}, days: 3 };
    expect(oatsLine().got).toBe(true);
  });
});

describe('how long a list lasts', () => {
  it('stays the same through its days, then a new one starts with the same settings', () => {
    const p: ShoppingPlan = { ...freshPlan(TODAY), days: 5, off: ['u2'], cook: { m1: 1 }, got: {} };
    expect(planToday(p, '2026-12-27')).toEqual(p);
    expect(planToday(p, '2026-12-28')).toEqual({ from: '2026-12-29', days: 5, off: ['u2'], cook: {}, got: {} });
  });
  it('an untouched one moves along with the day', () => expect(planToday(freshPlan(TODAY), '2026-12-24').from).toBe('2026-12-25'));
  it('the first one', () => expect(planToday(undefined, TODAY)).toEqual(freshPlan(TODAY)));
});
