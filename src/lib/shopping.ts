import type { Entry, SavedMeal, UsualMeal } from '../engine/food';
import { shortName, type Food } from '../engine/foods';
import type { CookedPot } from '../engine/pots';
import { plannedOn, planToday, shoppingList, usualTimes, type ShoppingPlan } from '../engine/shopping';
import { dayKey } from './day';
import { db, getMeta, setMeta } from './db';

/** §6.3 the shopping list: the choices are one small record, the list itself is worked out each time. */
export const saveShopping = (p: ShoppingPlan) => setMeta('shopping', p);

export async function shopping(today = dayKey()) {
  const [saved, usuals, meals, entries] = await Promise.all([
    getMeta<ShoppingPlan | undefined>('shopping', undefined),
    db.usualMeals.toArray() as unknown as Promise<UsualMeal[]>,
    db.meals.toArray() as unknown as Promise<SavedMeal[]>,
    db.foodLog.where('day').aboveOrEqual(today).toArray() as unknown as Promise<Entry[]>,
  ]);
  const potIds = [...new Set(entries.flatMap((e) => (e.pots ?? []).map((p) => p.id)))];
  const pots = ((await db.pots.bulkGet(potIds)) as unknown as (CookedPot | undefined)[]).filter((p): p is CookedPot => !!p);
  const plan = planToday(saved, today);
  const ids = [...new Set([...usuals, ...meals, ...pots, ...entries].flatMap((m) => [...(m.items ?? []).map((i) => i.foodId), (m as Entry).foodId]).filter((x): x is string => !!x))];
  const foods = new Map(((await db.foods.bulkGet(ids)) as unknown as (Food | undefined)[]).filter((f): f is Food => !!f).map((f) => [f.id, f]));
  const d = { usuals, saved: meals, entries, pots, foods };
  return {
    plan,
    list: shoppingList(plan, d),
    usuals: usuals.sort((a, b) => Number(a.weekend) - Number(b.weekend) || a.name.localeCompare(b.name)),
    times: usualTimes(usuals, plan, entries),
    meals: meals.sort((a, b) => (b.lastUsed ?? 0) - (a.lastUsed ?? 0) || a.name.localeCompare(b.name)),
    // The dish by its own name: the diary's "Chili, 40 %" is only my share.
    planned: plannedOn(plan, d).map((e) => ({ id: e.id, day: e.day, mealId: e.mealId, name: meals.find((m) => m.id === e.mealId)?.name ?? shortName(e, 'a meal') })),
  };
}
