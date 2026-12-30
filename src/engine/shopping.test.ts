import { describe, expect, it } from 'vitest';
import type { Entry, SavedMeal, UsualMeal } from './food';
import type { CookedPot } from './pots';
import { addOwn, dropOwn, freshPlan, lastDay, listText, needText, plannedOn, planToday, shoppingList, tick, tickOwn, usualTimes, type ShoppingPlan } from './shopping';

// Tuesday 22 December 2026: the list runs from Wednesday 23 to Tuesday 29.
const TODAY = '2026-12-22';
const skyr = { name: 'Skyr', foodId: 'off:1', grams: 250 };
const oats = { name: 'Oats', foodId: 'bls:C1', grams: 60 };
const week: UsualMeal = { id: 'u1', anchor: 'breakfast', weekend: false, name: 'Skyr with oats', items: [skyr, oats, { name: 'Banana', kcal: 95 }] };
const sat: UsualMeal = { id: 'u2', anchor: 'breakfast', weekend: true, name: 'Eggs', items: [{ name: 'Eggs', kcal: 230 }] };
const chili: SavedMeal = { id: 'm1', name: 'Chili', items: [{ name: 'Beef', foodId: 'bls:U1', grams: 800 }, { name: 'Rice', foodId: 'bls:C3', grams: 200, prep: 'raw' }], uses: {}, pot: { servings: 4 } };
const bowl: SavedMeal = { id: 'm2', name: 'Bowl', items: [{ name: 'Rice', foodId: 'bls:C3', grams: 150, prep: 'cooked' }, oats], uses: {} };
const foods = new Map([['off:1', { packG: 400 }], ['off:2', { unit: 'ml' as const, packG: 1000 }]]);
const list = (p: ShoppingPlan, o: { usuals?: UsualMeal[]; saved?: SavedMeal[]; entries?: Entry[]; pots?: CookedPot[] } = {}) => shoppingList(p, { usuals: o.usuals ?? [week, sat], saved: o.saved ?? [chili, bowl], entries: o.entries ?? [], pots: o.pots ?? [], foods });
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
    expect(line(list(freshPlan(TODAY), { ...none, entries: [e({ planned: true })] }), 'Milk')).toEqual(['1.3 l, 2 packs of 1000 ml']);
    expect(list(freshPlan(TODAY), { ...none, entries: [e({})] })).toEqual([]);
    expect(list(freshPlan(TODAY), { ...none, pots: [{ id: 'p', name: 'Milk', cooked: '2026-12-21', at: 0, items: [], gone: 0, startedBy: 'other' }], entries: [e({ planned: true, pots: [{ id: 'p', share: 0.4 }] })] })).toEqual([]);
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

describe('meals planned for other days (§6.2)', () => {
  const FRI = '2026-12-25';
  const plate = (p: Partial<Entry> = {}): Entry => ({ id: 'e1', day: FRI, meal: 'dinner', at: 0, kind: 'food', name: 'Chili, 40 %', planned: true, source: 'saved', mealId: 'm1', items: chili.items.map((i) => ({ ...i, grams: i.grams! * 0.4 })), ...p });
  const pot: CookedPot = { id: 'p1', mealId: 'm1', name: 'Chili', cooked: FRI, at: 0, items: chili.items, gone: 0, startedBy: 'e1' };
  const none = { usuals: [] };
  const beef = (o: Parameters<typeof list>[1], p = freshPlan(TODAY)) => line(list(p, { ...none, ...o }), 'Beef');

  it('a dish needs the whole pot, not only my share, with or without leftovers', () => {
    expect(beef({ entries: [plate()] })).toEqual(['800 g']);
    expect(beef({ entries: [plate({ pots: [{ id: 'p1', share: 0.4 }] })], pots: [pot] })).toEqual(['800 g']);
  });
  it('its leftovers on the day after need nothing more', () => {
    const rest = plate({ id: 'e2', day: '2026-12-26', name: 'Chili, 60 %', pots: [{ id: 'p1', share: 0.6 }] });
    expect(beef({ entries: [plate({ pots: [{ id: 'p1', share: 0.4 }] }), rest], pots: [pot] })).toEqual(['800 g']);
  });
  it('leftovers of a pot that was taken out of the plan have to be cooked after all', () => expect(beef({ entries: [plate({ pots: [{ id: 'gone', share: 0.4 }] })] })).toEqual(['800 g']));
  it('eaten: no longer needed', () => expect(beef({ entries: [plate({ planned: undefined })] })).toEqual([]));
  it('only up to the last day of the list', () => {
    const p = { ...freshPlan(TODAY), days: 3 };
    expect(lastDay(p)).toBe(FRI);
    expect(beef({ entries: [plate()] }, p)).toEqual(['800 g']);
    expect(beef({ entries: [plate({ day: '2026-12-26' })] }, p)).toEqual([]);
  });
  it('picked by hand and planned: both count, since they’re two pots', () => expect(beef({ entries: [plate()] }, { ...freshPlan(TODAY), cook: { m1: 1 } })).toEqual(['1.6 kg']));
  it('the usual meal isn’t needed where something else is planned, eaten or skipped', () => {
    const brunch = (o: Partial<Entry>): Entry => ({ id: 'b', day: FRI, meal: 'breakfast', at: 0, kind: 'food', name: 'Toast', ...o });
    for (const o of [{ planned: true }, {}, { kind: 'skipped' as const }]) expect(usualTimes([week, sat], freshPlan(TODAY), [brunch(o)]).get('u1')).toBe(4);
    expect(usualTimes([week, sat], freshPlan(TODAY), [brunch({ meal: 'dinner' })]).get('u1')).toBe(5);
  });
  it('eating it doesn’t bring the usual meal back onto the list', () => {
    const p = { ...freshPlan(TODAY), from: FRI };
    const e = { id: 'b', day: FRI, meal: 'breakfast', at: 0, kind: 'food' as const, name: 'Toast' };
    expect(usualTimes([week], p, [{ ...e, planned: true } as Entry])).toEqual(usualTimes([week], p, [e]));
  });
  it('a rough guess is eating out: nothing to buy', () => expect(list(freshPlan(TODAY), { ...none, entries: [plate({ source: 'rough', mealId: undefined, items: undefined, name: 'Big plate, medium protein' })] })).toEqual([]));
  it('says what it’s for, in the order of the days', () => {
    const d = { saved: [chili], pots: [], entries: [plate(), plate({ id: 'e0', day: '2026-12-23' }), plate({ id: 'e9', day: '2027-01-05' }), plate({ id: 'e8', source: 'rough' })] };
    expect(plannedOn(freshPlan(TODAY), d).map((e) => e.id)).toEqual(['e0', 'e1']);
  });
});

describe('my own lines', () => {
  const p = addOwn(addOwn(freshPlan(TODAY), ' Coffee ', 'a'), 'Kitchen roll', 'b');
  it('are added, ticked and taken out', () => {
    expect(p.own?.map((o) => o.name)).toEqual(['Coffee', 'Kitchen roll']);
    expect(tickOwn(p, 'a').own?.map((o) => o.got)).toEqual([true, false]);
    expect(dropOwn(p, 'a').own?.map((o) => o.name)).toEqual(['Kitchen roll']);
    expect(addOwn(p, '  ', 'c')).toBe(p);
  });
  it('the same one again isn’t a second line; if it was ticked, it’s open again', () => {
    const again = addOwn(tickOwn(p, 'a'), 'coffee', 'c');
    expect(again.own).toEqual(p.own);
  });
  it('open ones move on to the next list, ticked ones don’t', () => {
    expect(planToday(p, '2026-12-24').own).toEqual(p.own);
    const half = tickOwn(p, 'a');
    expect(planToday(half, '2026-12-24')).toEqual(half);
    expect(planToday(half, '2026-12-30').own?.map((o) => o.name)).toEqual(['Kitchen roll']);
  });
  it('§6.4 the German name comes along for the shop, unless it’s the same word', () => {
    const meal: UsualMeal = { ...week, items: [{ name: 'Oat flakes', de: 'Hafer Flocken', foodId: 'bls:C1', grams: 60 }, { name: 'Kimchi', de: 'Kimchi', foodId: 'bls:K', grams: 50 }] };
    const l = list(freshPlan(TODAY), { usuals: [meal] });
    expect(l.map((x) => [x.name, x.de])).toEqual([['Kimchi', undefined], ['Oat flakes', 'Hafer Flocken']]);
    expect(listText(l)).toBe('Kimchi: 350 g\nOat flakes (Hafer Flocken): 420 g');
  });
  it('as text for somebody else: only what’s still open', () => {
    const got = tick(p, list(p, { usuals: [week] }).find((x) => x.name === 'Skyr')!);
    expect(listText(list(got, { usuals: [week] }), tickOwn(got, 'b').own)).toBe('Banana: 7 ×\nOats: 420 g\nCoffee');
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
