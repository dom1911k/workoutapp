import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { search } from '../engine/search';
import { blsByCode, blsFoods, clearOldImport, searchIndex } from './catalog';
import { db } from './db';
import { saveFood } from './food';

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
