import { toast } from '../components/Toast';
import { BETWEEN, loggedMeals, openSnack, type Anchor, type Entry } from '../engine/food';
import type { Food } from '../engine/foods';
import { topUpFood, topUps, type TopUp } from '../engine/topUp';
import { TOP_UP } from '../engine/tuning';
import { blsByCode } from './catalog';
import { addDays, dayKey } from './day';
import { db } from './db';
import { getFood, logFood, undoLog } from './food';
import { lightTap } from './haptics';

/** §6.5 the foods that could be named when protein is short. Which one, if any: `topUpNow`. */
export async function couldTopUp(today = dayKey()): Promise<TopUp[]> {
  const log = (await db.foodLog.where('day').between(addDays(today, -TOP_UP.days), today, false, true).toArray()) as unknown as Entry[];
  // One I only have in meals isn't among my foods: its numbers are in the meal.
  const foods = new Map<string, Food>();
  for (const x of log.flatMap((e) => e.items ?? []))
    if (x.foodId && x.per100?.kcal !== undefined && x.per100.protein !== undefined)
      foods.set(x.foodId, { id: x.foodId, source: x.foodId.startsWith('bls:') ? 'bls' : 'mine', name: x.de ?? x.name, ...(x.de ? { en: x.name } : {}), per100: x.per100 as Food['per100'] });
  const ids = [...new Set([...log.flatMap((e) => e.foodId ?? []), ...foods.keys()])];
  for (const f of (await db.foods.bulkGet(ids)) as unknown as (Food | undefined)[]) if (f) foods.set(f.id, f);
  return topUps([...foods.values()], log, today);
}

/** One tap logs it, as my snack if that's still open. */
export async function logTopUp(x: TopUp, anchors: Anchor[], entries: Entry[]): Promise<void> {
  lightTap();
  const food = (await getFood(x.food.id)) ?? (await blsByCode(x.food.id.replace('bls:', ''))) ?? x.food;
  const e = await logFood(food, x.g, { day: dayKey(), meal: openSnack(anchors, loggedMeals(entries))?.id ?? BETWEEN });
  toast(`${topUpFood(x)} logged.`, { undo: () => undoLog(e) });
}
