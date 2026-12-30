import { describe, expect, it } from 'vitest';
import { addDays } from '../lib/day';
import type { Anchor, Entry } from './food';
import type { Food } from './foods';
import { dayPicture, type Targets } from './targets';
import { topUpFood, topUpNow, topUps, topUpSentence } from './topUp';
import { DEFAULT_ANCHORS } from './tuning';

const TODAY = '2027-01-20';
const ANCHORS: Anchor[] = DEFAULT_ANCHORS.map((a) => ({ ...a }));
const T = { kcal: 2300, low: 2100, high: 2500, protein: 150, tracking: 'full' } as unknown as Targets;
const food = (id: string, name: string, kcal: number, protein: number, o: Partial<Food> = {}): Food => ({ id, source: 'bls', name, per100: { kcal, protein }, ...o });
const SKYR = food('skyr', 'Skyr', 63, 10.6);
const CHEESE = food('cheese', 'Gouda', 350, 25);
const CHICKEN = food('chicken', 'Hähnchenbrust, roh', 105, 23, { en: 'Chicken breast' });
let n = 0;
const ate = (f: Food, g: number, ago: number, o: Partial<Entry> = {}): Entry => ({ id: `e${++n}`, day: addDays(TODAY, -ago), meal: 'snack', at: 1000 - ago, kind: 'food', foodId: f.id, grams: g, ...o });
const day = (meals: Record<string, [number, number] | 'skipped' | 'unknown'>): Entry[] =>
  Object.entries(meals).map(([meal, x]) => (typeof x === 'string' ? { id: meal, day: TODAY, meal, at: 1, kind: x } : { id: meal, day: TODAY, meal, at: 1, kind: 'food', kcal: x[0], protein: x[1] }));
const now = (entries: Entry[], could = topUps([SKYR], [ate(SKYR, 200, 3), ate(SKYR, 200, 8)], TODAY)) => topUpNow(dayPicture(T, ANCHORS, entries), ANCHORS, entries, could);

describe('§6.5 which foods could top up my protein', () => {
  it('logged twice in 30 days, 15 g in my usual amount, the most protein per calorie first', () => {
    const log = [ate(SKYR, 200, 3), ate(SKYR, 250, 5), ate(SKYR, 200, 8), ate(CHEESE, 80, 1), ate(CHEESE, 80, 2)];
    const could = topUps([CHEESE, SKYR], log, TODAY);
    expect(could.map((x) => [x.food.id, x.g])).toEqual([['skyr', 200], ['cheese', 80]]);
    expect(topUpSentence(could[0])).toBe('200 g skyr, your usual amount, would add 21 g protein.');
    // Once only, too long ago, planned, or too little protein in what I usually have.
    expect(topUps([SKYR], [ate(SKYR, 200, 3)], TODAY)).toEqual([]);
    expect(topUps([SKYR], [ate(SKYR, 200, 3), ate(SKYR, 200, 31)], TODAY)).toEqual([]);
    expect(topUps([SKYR], [ate(SKYR, 200, 3), ate(SKYR, 200, 1, { planned: true })], TODAY)).toEqual([]);
    expect(topUps([SKYR], [ate(SKYR, 100, 3), ate(SKYR, 100, 5)], TODAY)).toEqual([]);
  });

  it('also as part of a meal, unless it was cooked for it', () => {
    const FISH = food('fish', 'Lachs, gebraten', 200, 25);
    const meal = (ago: number): Entry => ({ ...ate(SKYR, 200, ago), foodId: undefined, grams: undefined, items: [SKYR, FISH, CHICKEN].map((f) => ({ name: f.name, foodId: f.id, grams: 200 })) });
    expect(topUps([SKYR, FISH, CHICKEN], [meal(1), meal(2)], TODAY).map((x) => x.food.id)).toEqual(['skyr']);
  });

  it('a name from the food database is cut to what I’d say', () => {
    const say = (name: string, en: string) => topUpFood({ food: food('x', name, 60, 10, { en }), g: 200, kcal: 120, protein: 20 });
    expect(say('Skyr, Frischkäse < 10 % Fett i. Tr.', 'Skyr Icelandic style strained yogurt < 10 % fat in dry matter')).toBe('200 g skyr');
    expect(say('Speisequark Magerstufe, Magerquark < 10 % Fett i. Tr.', 'Quark < 10 % fat in dry matter')).toBe('200 g quark');
    expect(say('Körniger Frischkäse mind. 20 % Fett i. Tr.', 'Cottage cheese min. 20 % fat in dry matter')).toBe('200 g cottage cheese');
    expect(say('Speisequark Halbfettstufe, 20 % Fett i. Tr.', 'Quark 20 % fat in dry matter')).toBe('200 g quark');
    expect(topUpFood({ food: { ...SKYR, source: 'off', name: 'High Protein Pudding' }, g: 200, kcal: 1, protein: 1 })).toBe('200 g High Protein Pudding');
  });

  it('nothing I’d have to cook first, and a tie between amounts goes to the last one', () => {
    expect(topUps([CHICKEN], [ate(CHICKEN, 150, 3), ate(CHICKEN, 150, 5)], TODAY)).toEqual([]);
    expect(topUps([SKYR], [ate(SKYR, 200, 5), ate(SKYR, 250, 3)], TODAY)[0].g).toBe(250);
  });
});

describe('§6.5 when one is named', () => {
  it('after the last main meal, with 20 g or more missing and room for it', () => {
    expect(now(day({ breakfast: [500, 30], lunch: [650, 40], dinner: [800, 55] }))?.food.id).toBe('skyr');
    expect(now(day({ breakfast: [500, 30], lunch: [650, 45], dinner: [800, 56] }))).toBeUndefined(); // 19 g short
    expect(now(day({ breakfast: [500, 30], lunch: [850, 40], dinner: [850, 55] }))).toBeUndefined(); // 100 kcal left
  });

  it('with dinner still open: only what a normal dinner wouldn’t bring', () => {
    expect(now(day({ breakfast: [500, 15], lunch: [650, 20] }))?.g).toBe(200);
    // An ordinary day before dinner: nothing to say.
    expect(now(day({ breakfast: [520, 38], lunch: [700, 48] }))).toBeUndefined();
  });

  it('not with two meals open, with only lunch open, or with something unknown', () => {
    expect(now(day({ breakfast: [500, 5] }))).toBeUndefined();
    expect(now(day({ breakfast: [500, 5], dinner: [500, 20] }))).toBeUndefined();
    expect(now(day({ breakfast: [500, 5], lunch: 'unknown', dinner: [500, 20] }))).toBeUndefined();
    expect(now(day({ breakfast: [500, 5], lunch: 'skipped', dinner: [500, 20] }))).toBeDefined();
  });

  it('only once a day', () => {
    const had = day({ breakfast: [500, 15], lunch: [650, 15], dinner: [600, 40] });
    expect(now(had)).toBeDefined();
    expect(now([...had, ate(SKYR, 200, 0, { kcal: 126, protein: 21.2 })])).toBeUndefined();
    // Skyr for breakfast doesn't count as that.
    expect(now([ate(SKYR, 200, 0, { meal: 'breakfast', kcal: 126, protein: 21.2 }), ...day({ lunch: [650, 15], dinner: [600, 40] })])).toBeDefined();
  });

  it('the best one that fits', () => {
    const lean = food('lean', 'Harzer', 130, 28);
    const could = topUps([SKYR, lean], [ate(SKYR, 200, 3), ate(SKYR, 200, 8), ate(lean, 200, 1), ate(lean, 200, 2)], TODAY);
    expect(could[0].food.id).toBe('lean');
    expect(now(day({ breakfast: [600, 30], lunch: [750, 40], dinner: [790, 50] }), could)?.food.id).toBe('skyr');
  });
});
