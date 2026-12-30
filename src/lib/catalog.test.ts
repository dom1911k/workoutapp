import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { search } from '../engine/search';
import { blsByCode, blsFoods, clearOldImport, englishNames, searchIndex } from './catalog';
import { itemFor } from '../engine/foods';
import { db } from './db';
import { entriesOn, logFood, savedMeals, saveFood, saveMeal, saveUsual, usualMeals } from './food';

it('§6.4 the built-in food database: complete, every food once, no impossible values', async () => {
  const foods = await blsFoods();
  expect(foods).toHaveLength(7140);
  expect(new Set(foods.map((f) => f[0])).size).toBe(7140);
  const odd = foods.filter(([code, de, en, kcal, protein, carbs, fat, ...more]) => {
    const macros = [protein, carbs, fat].map((v) => v ?? 0);
    return !/^[A-Z][0-9A-Z]{6}$/.test(code) || !de || !en || more.length !== 4 || kcal === null || kcal < 0 || kcal > 900 || macros.some((v) => v < 0) || macros.reduce((s, v) => s + v, 0) > 101.5;
  });
  expect(odd).toEqual([]);
  // Copied by hand from the official file.
  expect((await blsByCode('C352000'))?.per100).toEqual({ kcal: 351, protein: 7.93, carbs: 77.1, fat: 0.62, fibre: 2.5, sugar: 0.28, satFat: 0.13, salt: 0.04 });
});

it('search finds it without any import, next to my own foods', async () => {
  await saveFood({ id: 'mine:reis', source: 'mine', name: 'Reis von Oma', per100: { kcal: 120 } });
  const names = search(await searchIndex(), 'Reis').map((h) => h.item.names[0]);
  expect(names[0]).toBe('Reis von Oma');
  expect(names).toContain('Reis poliert, roh');
});

it('a food logged from the database gets today’s official values, not those of an old import', async () => {
  await db.catalog.put({ id: 'bls', foods: [['C352000', 'Reis poliert, roh', 'White rice raw', 1]] } as never);
  await saveFood({ id: 'bls:C352000', source: 'bls', code: 'C352000', name: 'Reis poliert, roh', per100: { kcal: 1 }, uses: 4 });
  const rice = (await searchIndex()).byCode.get('C352000')?.item;
  expect(rice?.food).toMatchObject({ uses: 4, per100: { kcal: 351 } });
  await clearOldImport();
  expect(await db.catalog.count()).toBe(0);
});

it('§6.4 a food from the database goes by its English name, with the German one kept; packs and my own foods keep theirs', async () => {
  const rice = (await blsByCode('C352000'))!;
  expect(await logFood(rice, 80, { day: '2026-12-30', meal: 'lunch' })).toMatchObject({ name: 'White rice raw', de: 'Reis poliert, roh', grams: 80 });
  expect(itemFor(rice, 80)).toMatchObject({ name: 'White rice raw', de: 'Reis poliert, roh' });
  const skyr = await logFood({ id: 'off:1', source: 'off', name: 'Skyr Natur', per100: { kcal: 62 } }, 200, { day: '2026-12-30', meal: 'lunch' });
  expect(skyr.name).toBe('Skyr Natur');
  expect(skyr.de).toBeUndefined();
});

it('my meals from before get the English names too, once; what I named myself and the diary stay', async () => {
  const old = { name: 'Reis poliert, roh', foodId: 'bls:C352000', grams: 80, kcal: 281 };
  await saveMeal({ id: 'm', name: 'Reis mit Lachs', items: [old, { ...old, name: 'Rice' }, { name: 'Cooked rice', foodId: 'bls:C352000', from: 'White rice raw', grams: 100 }, { name: 'Kimchi', kcal: 20 }], uses: {} });
  await saveUsual({ id: 'u', anchor: 'breakfast', weekend: false, name: 'Mine', items: [old] });
  await db.foodLog.put({ id: 'e', day: '2026-12-01', meal: 'lunch', at: 1, kind: 'food', name: 'Reis poliert, roh', foodId: 'bls:C352000', items: [old] } as never);
  await englishNames();
  const [m] = await savedMeals();
  expect(m.name).toBe('Reis mit Lachs');
  expect(m.items.map((i) => [i.name, i.de])).toEqual([['White rice raw', 'Reis poliert, roh'], ['Rice', 'Reis poliert, roh'], ['Cooked rice', undefined], ['Kimchi', undefined]]);
  expect(m.items[0]).toMatchObject({ grams: 80, kcal: 281, foodId: 'bls:C352000' });
  expect((await usualMeals())[0].items[0].name).toBe('White rice raw');
  expect((await entriesOn('2026-12-01'))[0]).toMatchObject({ name: 'Reis poliert, roh', items: [old] });
  // The second time there's nothing left to do: no row is written again.
  const before = await db.meals.toArray();
  await englishNames();
  expect(await db.meals.toArray()).toEqual(before);
});
