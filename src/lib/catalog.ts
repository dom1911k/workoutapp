import { blsNutrients, type BlsRow } from '../engine/bls';
import type { MealItem, SavedMeal } from '../engine/food';
import { namesOf, type Food } from '../engine/foods';
import { prepare, type Index, type Searchable } from '../engine/search';
import { db } from './db';

/**
 * The food database (§6.4), which is part of the app: src/data/bls-4.0.json, made by
 * scripts/food-data.mjs. Plus the index that search runs on: my foods, my meals, scanned packs
 * and the database together.
 */

let rows: Promise<BlsRow[]> | undefined;
/** All foods of the database, loaded once per app start, when they're first needed. */
export function blsFoods(): Promise<BlsRow[]> {
  rows ??= import('../data/bls-4.0.json?raw').then((m) => JSON.parse(m.default) as BlsRow[]);
  return rows;
}

/** Up to 0.9.1 the database was imported by hand. That copy only takes up space now. */
export async function clearOldImport() {
  if (await db.catalog.count()) await db.catalog.clear();
}

/** A food from the database as a food row. */
export function blsFood(r: BlsRow): Food {
  return { id: `bls:${r[0]}`, source: 'bls', code: r[0], name: r[1], en: r[2] || undefined, per100: blsNutrients(r) };
}

export interface Pick extends Searchable {
  food?: Food;
  meal?: SavedMeal;
}

/** Everything search looks through, prepared. Rebuilt when the sheet opens (about 30 ms). */
export async function searchIndex(): Promise<Index<Pick>> {
  const [bls, foods, meals] = await Promise.all([blsFoods(), db.foods.toArray() as unknown as Promise<Food[]>, db.meals.toArray() as unknown as Promise<SavedMeal[]>]);
  const used = new Map(foods.map((f) => [f.id, f]));
  const items: Pick[] = [];
  const inCatalog = new Set<string>();
  for (const r of bls) {
    const id = `bls:${r[0]}`;
    inCatalog.add(id);
    const mine = used.get(id);
    items.push({ id, kind: 'bls', code: r[0], names: [r[1], r[2]], uses: mine?.uses, food: mine ? { ...blsFood(r), ...mine, per100: blsNutrients(r) } : blsFood(r) });
  }
  for (const f of foods) {
    if (inCatalog.has(f.id)) continue;
    items.push({ id: f.id, kind: f.source === 'bls' ? 'bls' : f.source === 'off' ? 'off' : 'mine', code: f.code, names: [f.brand ? `${f.name} ${f.brand}` : f.name, ...(f.en ? [f.en] : [])], uses: f.uses, food: f });
  }
  for (const m of meals) items.push({ id: `meal:${m.id}`, kind: 'meal', names: [m.name], uses: Object.values(m.uses ?? {}).reduce((s, n) => s + n, 0), meal: m });
  return prepare(items);
}

/**
 * §6.4 the database's foods go by their English names since 30 December 2026. In my usual and saved
 * meals from before they still have the German one: it moves to the small line. Names I typed, packs
 * and the diary stay as they are. Runs at every start, so an old backup gets it too.
 */
export async function englishNames() {
  const old = (i: MealItem) => !i.de && !i.from && !!i.foodId?.startsWith('bls:');
  for (const table of [db.usualMeals, db.meals]) {
    const rows = ((await table.toArray()) as unknown as SavedMeal[]).filter((m) => m.items?.some(old));
    if (!rows.length) continue;
    const foods = new Map((await blsFoods()).map((r) => [`bls:${r[0]}`, blsFood(r)]));
    for (const m of rows) {
      const items = m.items.map((i) => {
        const f = old(i) ? foods.get(i.foodId!) : undefined;
        return f ? { ...i, ...(i.name === f.name ? namesOf(f) : {}), de: f.name } : i;
      });
      await table.put({ ...m, items } as never);
    }
  }
}

/** One food of the database by its code. */
export async function blsByCode(code: string): Promise<Food | undefined> {
  const r = (await blsFoods()).find((x) => x[0] === code);
  return r ? blsFood(r) : undefined;
}
