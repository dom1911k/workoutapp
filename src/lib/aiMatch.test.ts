import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { pickFood, proposalFrom, proteinFits, type AiItem } from '../engine/ai';
import type { Prep } from '../engine/search';
import { candidatesFor } from './ai';
import { searchIndex } from './catalog';

/**
 * §6.6 what the AI helper typically answers for everyday foods: English name, German name, raw or
 * cooked, and its own kcal and protein per 100 g. None may get a food whose protein is off.
 */
const TWENTY: [string, string, Prep | undefined, number, number][] = [
  ['beef bulgogi', 'Bulgogi', 'cooked', 220, 24],
  ['cooked rice', 'Reis', 'cooked', 130, 2.7],
  ['salmon fillet', 'Lachs', 'cooked', 206, 22],
  ['chicken breast', 'Hähnchenbrust', 'cooked', 165, 31],
  ['fried egg', 'Spiegelei', 'cooked', 196, 13.6],
  ['tofu', 'Tofu', undefined, 120, 13],
  ['ramen noodles', 'Ramen-Nudeln', 'cooked', 138, 5],
  ['pork belly', 'Schweinebauch', 'cooked', 390, 20],
  ['miso soup', 'Misosuppe', undefined, 35, 2.5],
  ['potatoes', 'Kartoffeln', 'cooked', 80, 2],
  ['ground beef', 'Rinderhackfleisch', 'cooked', 250, 26],
  ['shrimp', 'Garnelen', 'cooked', 99, 24],
  ['wiener schnitzel', 'Wiener Schnitzel', 'cooked', 240, 18],
  ['doner kebab', 'Döner Kebab', undefined, 215, 13],
  ['pasta with tomato sauce', 'Nudeln mit Tomatensoße', 'cooked', 120, 4],
  ['mixed salad', 'Gemischter Salat', 'raw', 25, 1.3],
  ['skyr', 'Skyr', undefined, 63, 11],
  ['oatmeal', 'Haferbrei', 'cooked', 90, 3.5],
  ['banana', 'Banane', 'raw', 90, 1.1],
  ['bread roll', 'Brötchen', undefined, 275, 9],
];
const item = ([name, de, prep, kcal, protein]: (typeof TWENTY)[number]): AiItem => ({ name, de, prep, grams: 100, given: true, per100: { kcal, protein, carbs: 0, fat: 0 } });

describe('§6.6 the food the numbers come from has to fit the protein too', async () => {
  const find = candidatesFor(await searchIndex());
  it.each(TWENTY)('%s', (...food) => {
    const it = item(food);
    const got = pickFood(it, find(it));
    if (process.env.SHOW) process.stderr.write(`${it.name} ${it.per100.kcal}/${it.per100.protein} → ${got ? `${got.food.name} | ${got.food.en} ${got.food.per100.kcal}/${got.food.per100.protein}` : 'AI numbers'}\n`);
    if (got) expect(proteinFits(got.food.per100, it.per100)).toBe(true);
  });
  it('most of them still find a food', () => {
    expect(TWENTY.map(item).filter((it) => pickFood(it, find(it))).length).toBeGreaterThanOrEqual(17);
  });
  it('a fried egg is a fried egg and minced beef is minced beef', () => {
    const name = (n: string) => pickFood(item(TWENTY.find((x) => x[0] === n)!), find(item(TWENTY.find((x) => x[0] === n)!)))?.food.name;
    expect(name('fried egg')).toMatch(/^Spiegelei gebraten/);
    expect(name('ground beef')).toMatch(/^Rind Hackfleisch, gekocht/);
  });
  it('160 g of bulgogi count about 38 g protein, not 55, and the list says bulgogi', () => {
    const [i] = proposalFrom({ items: [{ ...item(TWENTY[0]), grams: 160 }], savedMeal: '' }, find, { photo: true, model: 'x', meals: [] }).items;
    expect(i.name).toBe('Beef bulgogi');
    expect(i.protein!).toBeGreaterThanOrEqual(160 * 0.24 * 0.75);
    expect(i.protein!).toBeLessThanOrEqual(160 * 0.24 * 1.25);
  });
  it('3 g or a quarter, whichever is more; unknown protein counts as none', () => {
    expect(proteinFits({ protein: 30 }, { protein: 24 })).toBe(true);
    expect(proteinFits({ protein: 34 }, { protein: 24 })).toBe(false);
    expect(proteinFits({ protein: 5 }, { protein: 2.5 })).toBe(true);
    expect(proteinFits({}, { protein: 24 })).toBe(false);
    expect(proteinFits({}, { protein: 2 })).toBe(true);
  });
});
