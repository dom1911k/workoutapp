import { inOrder, isSnack, mealNumbers, withMeal, withTimes, type Anchor, type Entry, type Macros, type MealItem, type SavedMeal, type UsualMeal } from '../engine/food';
import { firstShare, forAmount, inWords, namesOf, scaleItems, shareWords, titleOf, type Food } from '../engine/foods';
import { listName } from '../engine/ai';
import type { Prep } from '../engine/search';
import type { CookedPot, Keep } from '../engine/pots';
import { DEFAULT_ANCHORS, SNACK_SHARE } from '../engine/tuning';
import type { WeighIn } from '../engine/weight';
import { dayKey } from './day';
import { db, getMeta, newId, setMeta } from './db';
import { copyLinks, dropPotStartedBy, movePots, putPots, setStartedBy, startPot } from './pots';
import { ensureDayTargets } from './targets';

/**
 * What the Eat screen, Today and the weigh-in read and write. Each entry keeps a copy of its
 * numbers, so changing a saved meal later never changes what was logged.
 */

/** My meals in my order (§6.1), also from an old backup or an older Rack, whose list may be mixed up. */
export const anchors = async () => inOrder(await getMeta<Anchor[]>('anchors', DEFAULT_ANCHORS.map((a) => ({ ...a }))));
export const saveAnchors = (a: Anchor[]) => setMeta('anchors', withTimes(a));
/** Switches the snack on. Between the meals before the last main one, for the lists. */
export async function addSnack() {
  const a = await anchors();
  if (a.some(isSnack)) return;
  const last = a.map((x) => x.main).lastIndexOf(true);
  await saveAnchors(withMeal(a, { id: 'snack', name: 'Snack', share: SNACK_SHARE, main: false }, last < 0 ? a.length : last));
}

export async function entriesOn(day: string): Promise<Entry[]> {
  return ((await db.foodLog.where('day').equals(day).toArray()) as unknown as Entry[]).sort((a, b) => a.at - b.at);
}

/** Foods logged with one tap land in the same millisecond: each comes just after the one before, so a meal keeps its order. */
let last = 0;
const rightNow = () => {
  const now = Date.now();
  return (last = last >= now && last - now < 1000 ? last + 1 : now);
};
export async function addEntry(e: Omit<Entry, 'id' | 'at'> & { at?: number }): Promise<Entry> {
  // A meal logged or marked replaces an earlier "skipped" or "don't know" for it.
  const marks = ((await db.foodLog.where('day').equals(e.day).toArray()) as unknown as Entry[]).filter((x) => x.meal === e.meal && x.kind !== 'food');
  if (marks.length) await db.foodLog.bulkDelete(marks.map((m) => m.id));
  const row: Entry = { ...e, id: newId(), at: e.at ?? rightNow() };
  await db.foodLog.put(row as never);
  // The day keeps a copy of its targets from its first entry on (§11).
  await ensureDayTargets(e.day).catch(() => undefined);
  return row;
}

export const saveEntry = async (e: Entry) => void (await db.foodLog.put(e as never));
export const deleteEntry = (id: string) => db.foodLog.delete(id);

/** An entry changed by hand, perhaps moved to another day (§6.2). */
export async function saveEdited(e: Entry) {
  await saveEntry(e);
  await movePots(e);
}

/** Takes an entry out; the answer puts it back. A dish that was only planned takes its pot with it. */
export async function removeEntry(e: Entry): Promise<() => Promise<void>> {
  const pots = e.planned ? await dropPotStartedBy(e) : [];
  await deleteEntry(e.id);
  return async () => {
    await saveEntry(e);
    await putPots(pots);
  };
}

/** Skipped or "don't know" for a meal: real information, never shown as eaten. */
export async function mark(day: string, meal: string, kind: 'skipped' | 'unknown'): Promise<Entry> {
  return addEntry({ day, meal, kind });
}

/** "Skip" on a meal: a plan for it goes too. The answer puts everything back. */
export async function skipMeal(day: string, meal: string): Promise<() => Promise<void>> {
  const back: (() => Promise<void>)[] = [];
  for (const e of (await entriesOn(day)).filter((x) => x.meal === meal && x.planned)) back.push(await removeEntry(e));
  const e = await mark(day, meal, 'skipped');
  return async () => {
    await deleteEntry(e.id);
    for (const f of back) await f();
  };
}

export const usualMeals = async () => (await db.usualMeals.toArray()) as unknown as UsualMeal[];
export const saveUsual = (u: UsualMeal) => db.usualMeals.put(u as never);

export const savedMeals = async () => (await db.meals.toArray()) as unknown as SavedMeal[];
export const saveMeal = (m: SavedMeal) => db.meals.put(m as never);

/** One tap on "Ate it" (§6.2): the usual meal, logged as it is. `at` is when I ate it, if not now. */
export async function logUsual(u: UsualMeal, day = dayKey(), items: MealItem[] = u.items, planned = false, at?: number): Promise<Entry> {
  return addEntry({ day, at, meal: u.anchor, kind: 'food', name: u.name, items, ...mealNumbers(items), source: 'usual', mealId: u.id, ...(planned ? { planned: true } : {}) });
}

const shareName = (name: string, share: number, servings?: number) => (share === 1 ? name : `${name}, ${shareWords(share, servings).replace('\u00a0', ' ')}`);

/**
 * A saved meal into the diary. A pot is logged as my share of it, which is remembered (§6.3).
 * `keep` is what stays for later: that starts a pot with leftovers.
 */
export async function logSaved(m: SavedMeal, meal: string, day = dayKey(), o: { share?: number; planned?: boolean; keep?: Keep } = {}): Promise<Entry> {
  const share = m.pot ? (o.share ?? firstShare(m.pot)) : 1;
  const keep = m.pot ? o.keep : undefined;
  await saveMeal({ ...m, uses: { ...m.uses, [meal]: (m.uses[meal] ?? 0) + 1 }, lastUsed: Date.now(), ...(m.pot ? { pot: { ...m.pot, usualShare: share, ...(keep !== undefined ? { keep } : {}) } } : {}) });
  const items = share === 1 ? m.items : scaleItems(m.items, share);
  const pot = keep !== undefined && keep !== 'none' ? await startPot(m, day, share, keep) : undefined;
  const e = await addEntry({ day, meal, kind: 'food', name: shareName(m.name, share, m.pot?.servings), items, ...mealNumbers(items), source: 'saved', mealId: m.id, ...(o.planned ? { planned: true } : {}), ...(pot ? { pots: [{ id: pot.id, share }] } : {}) });
  if (pot) await setStartedBy(pot.id, e.id);
  return e;
}

/** A portion of a pot that's already open (§6.3 leftovers). My usual portion stays as it was. */
export async function logFromPot(pot: CookedPot, share: number, meal: string, day = dayKey(), planned = false): Promise<Entry> {
  const m = pot.mealId ? ((await db.meals.get(pot.mealId)) as unknown as SavedMeal | undefined) : undefined;
  if (m) await saveMeal({ ...m, uses: { ...m.uses, [meal]: (m.uses[meal] ?? 0) + 1 }, lastUsed: Date.now() });
  const items = share === 1 ? pot.items : scaleItems(pot.items, share);
  return addEntry({ day, meal, kind: 'food', name: shareName(pot.name, share, pot.servings ?? m?.pot?.servings), items, ...mealNumbers(items), source: 'saved', mealId: pot.mealId, ...(planned ? { planned: true } : {}), pots: [{ id: pot.id, share }] });
}

/** Undo right after logging: a pot this portion started goes with it. */
export async function undoLog(e: Entry) {
  await dropPotStartedBy(e);
  await deleteEntry(e.id);
}

// ---- Weigh-ins (§7) ----

export interface WeighInRow extends WeighIn {
  id: string;
  at: number;
}

export async function weighIns(): Promise<WeighInRow[]> {
  return ((await db.weighIns.toArray()) as unknown as WeighInRow[]).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.at - b.at));
}

/** One weigh-in per day: a second one that day replaces the first. */
export async function saveWeighIn(day: string, kg: number) {
  const same = (await db.weighIns.where('day').equals(day).toArray()).map((r) => r.id);
  await db.transaction('rw', db.weighIns, async () => {
    await db.weighIns.bulkDelete(same);
    await db.weighIns.put({ id: newId(), day, at: Date.now(), kg } as never);
  });
}

// ---- Foods (§6.2–6.4) ----

export const getFood = async (id: string) => (await db.foods.get(id)) as unknown as Food | undefined;
export const saveFood = (f: Food) => db.foods.put(f as never);
export const foodByBarcode = async (code: string) => (await db.foods.where('barcode').equals(code).toArray()) as unknown as Food[];

/** Foods I logged, most recent first (§6.2 recents). */
export async function recentFoods(n = 12): Promise<Food[]> {
  return ((await db.foods.orderBy('lastUsed').reverse().limit(n * 2).toArray()) as unknown as Food[]).filter((f) => f.lastUsed).slice(0, n);
}
export const favouriteFoods = async () => ((await db.foods.toArray()) as unknown as Food[]).filter((f) => f.favourite).sort((a, b) => titleOf(a).localeCompare(titleOf(b)));

/** Raw or cooked, remembered per food (§6.3): "Reis poliert" → cooked. */
export const prepChoices = () => getMeta<Record<string, Prep>>('prepChoice', {});
export async function rememberPrep(stem: string, prep: Prep) {
  const all = await prepChoices();
  if (all[stem] !== prep) await setMeta('prepChoice', { ...all, [stem]: prep });
}

/** After a food was used: remember the amount, count it for "my foods first". */
export async function usedFood(food: Food, g: number) {
  const stored = (await getFood(food.id)) ?? food;
  await saveFood({ ...stored, ...food, lastG: g, uses: (stored.uses ?? 0) + 1, lastUsed: Date.now() });
}

/** One food by weight, as a diary entry with a copy of its numbers. */
export async function logFood(food: Food, g: number, o: { day: string; meal: string; planned?: boolean; prep?: Prep; stem?: string }): Promise<Entry> {
  await usedFood(food, g);
  if (o.prep && o.stem) await rememberPrep(o.stem, o.prep);
  return addEntry({ day: o.day, meal: o.meal, kind: 'food', ...namesOf(food), grams: g, foodId: food.id, ...forAmount(food.per100, g), source: 'food', ...(o.planned ? { planned: true } : {}) });
}

/** "Same as yesterday", "copy this meal / day" (§6.2): copies with their numbers, as new entries. */
export async function copyEntries(list: Entry[], day: string, meal?: string): Promise<Entry[]> {
  const out: Entry[] = [];
  for (const e of list.filter((x) => x.kind === 'food')) {
    const { id: _id, at: _at, planned: _p, pots, ...rest } = e;
    const links = await copyLinks(pots);
    out.push(await addEntry({ ...rest, day, meal: meal ?? e.meal, source: 'copy', ...(links ? { pots: links } : {}) }));
  }
  return out;
}

/** "Ate it" for a meal filled in ahead (§6.2 planning): now it counts. */
export async function confirmPlanned(e: Entry) {
  const { planned: _p, ...rest } = e;
  await saveEdited({ ...rest, at: Date.now() });
}

/** Diary entries as the ingredients of a meal, with their numbers per 100 g so that the grams can change later. */
export async function itemsOf(entries: Entry[]): Promise<MealItem[]> {
  const out: MealItem[] = [];
  for (const e of entries) {
    if (e.items?.length) {
      out.push(...e.items);
      continue;
    }
    const n: Macros = { kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat };
    const food = e.foodId ? await getFood(e.foodId) : undefined;
    const g = e.grams;
    // The food's own numbers, unless I corrected the entry by hand.
    const same = !!g && !!food && forAmount(food.per100, g).kcal === e.kcal && forAmount(food.per100, g).protein === e.protein;
    const per100: Macros | undefined = !g ? undefined : same ? { kcal: food!.per100.kcal, protein: food!.per100.protein, carbs: food!.per100.carbs, fat: food!.per100.fat } : forAmount(n as Food['per100'], 10_000 / g);
    out.push({ name: e.name ?? 'Food', ...(e.de ? { de: e.de } : {}), ...(e.named ? { named: true } : {}), ...n, ...(g ? { grams: g, per100 } : {}), ...(e.foodId ? { foodId: e.foodId } : {}) });
  }
  return out;
}

/** §6.1 what I had for a meal, ready to become my usual one: its foods, without rough guesses. */
export async function asUsual(entries: Entry[]): Promise<{ name: string; items: MealItem[] } | undefined> {
  const items = await itemsOf(entries.filter((e) => e.kind === 'food' && !e.planned && !e.fill && e.source !== 'rough'));
  if (!items.length) return undefined;
  const name = listName(items.map((i) => ({ name: inWords(i) })));
  return { name: name.charAt(0).toUpperCase() + name.slice(1), items };
}

/** "Make this your usual breakfast": one tap, no builder. The answer takes it back. */
export async function makeUsual(meal: string, entries: Entry[]): Promise<() => Promise<void>> {
  const u = await asUsual(entries);
  if (!u) return async () => undefined;
  const id = newId();
  await saveUsual({ id, anchor: meal, weekend: false, ...u });
  return async () => void (await db.usualMeals.delete(id));
}

/** Several diary entries combined into one (§6.3). */
export async function combineEntries(list: Entry[], name: string): Promise<Entry | undefined> {
  const food = list.filter((e) => e.kind === 'food');
  if (food.length < 2) return undefined;
  const items = await itemsOf(food);
  const first = food[0];
  const pots = food.flatMap((e) => e.pots ?? []);
  await db.foodLog.bulkDelete(food.map((e) => e.id));
  return addEntry({ day: first.day, meal: first.meal, kind: 'food', name, items, ...mealNumbers(items), estimate: food.some((e) => e.estimate) || undefined, source: 'copy', at: first.at, ...(pots.length ? { pots } : {}) });
}
