import type { Entry, SavedMeal, UsualMeal } from '../engine/food';
import type { Food } from '../engine/foods';
import { planToday, shoppingList, usualTimes, type ShoppingPlan } from '../engine/shopping';
import { dayKey } from './day';
import { db, getMeta, setMeta } from './db';

/** §6.3 the shopping list: the choices are one small record, the list itself is worked out each time. */
export const saveShopping = (p: ShoppingPlan) => setMeta('shopping', p);

export async function shopping(today = dayKey()) {
  const [saved, usuals, meals, planned] = await Promise.all([
    getMeta<ShoppingPlan | undefined>('shopping', undefined),
    db.usualMeals.toArray() as unknown as Promise<UsualMeal[]>,
    db.meals.toArray() as unknown as Promise<SavedMeal[]>,
    db.foodLog.where('day').aboveOrEqual(today).toArray() as unknown as Promise<Entry[]>,
  ]);
  const plan = planToday(saved, today);
  const ids = [...new Set([...usuals, ...meals, ...planned].flatMap((m) => [...(m.items ?? []).map((i) => i.foodId), (m as Entry).foodId]).filter((x): x is string => !!x))];
  const foods = new Map(((await db.foods.bulkGet(ids)) as unknown as (Food | undefined)[]).filter((f): f is Food => !!f).map((f) => [f.id, f]));
  const meantToEat = planned.filter((e) => e.planned && !e.pots?.length);
  return { plan, list: shoppingList(plan, { usuals, saved: meals, planned, foods }), usuals: usuals.sort((a, b) => Number(a.weekend) - Number(b.weekend) || a.name.localeCompare(b.name)), times: usualTimes(usuals, plan), meals: meals.sort((a, b) => (b.lastUsed ?? 0) - (a.lastUsed ?? 0) || a.name.localeCompare(b.name)), planned: meantToEat };
}
