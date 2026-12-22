import type { Entry, MealItem, SavedMeal } from '../engine/food';
import { firstOffer, goneAfter, goneForLeft, leftOf, linksForCopy, offered, type CookedPot, type Keep, type PotShare } from '../engine/pots';
import { LEFTOVER } from '../engine/tuning';
import { addDays, dayKey } from './day';
import { db, newId } from './db';

/** §6.3 cooked pots with something left in them. The rules are in engine/pots.ts. */

export interface OpenPot {
  pot: CookedPot;
  /** 0–1 of the whole pot. */
  left: number;
  /** My usual portion of this dish, if I have one. */
  usual?: number;
  /** The one tap: the rest, or my usual portion. */
  offer: { share: number; rest: boolean };
}

const entriesSince = async (day: string) => (await db.foodLog.where('day').aboveOrEqual(day).toArray()) as unknown as Entry[];

/** Every pot with something left, the oldest first: that one should be eaten first. */
export async function openPots(): Promise<OpenPot[]> {
  const pots = ((await db.pots.orderBy('cooked').toArray()) as unknown as CookedPot[]).filter((p) => !p.done);
  if (!pots.length) return [];
  const entries = await entriesSince(pots[0].cooked);
  const out: OpenPot[] = [];
  for (const pot of pots) {
    const left = leftOf(pot, entries);
    if (!left) continue;
    const meal = pot.mealId ? ((await db.meals.get(pot.mealId)) as unknown as SavedMeal | undefined) : undefined;
    const usual = meal?.pot?.usualShare;
    out.push({ pot, left, usual, offer: firstOffer(left, usual) });
  }
  return out;
}

/** The ones to offer at a meal on this day. */
export const potsFor = (open: OpenPot[], day: string) => open.filter((o) => offered(o.pot, day));

/** The first portion of a freshly cooked pot was logged and something is kept. */
export async function startPot(m: { id: string; name: string; items: MealItem[]; pot?: SavedMeal['pot'] }, day: string, share: number, keep: Keep): Promise<CookedPot | undefined> {
  const pot: CookedPot = { id: newId(), mealId: m.id, name: m.name, cooked: day, at: Date.now(), items: m.items, ...(m.pot?.potG ? { potG: m.pot.potG } : {}), gone: goneAfter(share, keep) };
  if (!leftOf(pot, [{ pots: [{ id: pot.id, share }] }])) return undefined;
  await db.pots.put(pot as never);
  return pot;
}

export const setStartedBy = (id: string, entryId: string) => db.pots.update(id, { startedBy: entryId });

/** Undo of a first portion: the pot it started goes with it. */
export async function dropPotStartedBy(e: Entry) {
  for (const p of e.pots ?? []) {
    const pot = (await db.pots.get(p.id)) as unknown as CookedPot | undefined;
    if (pot?.startedBy === e.id) await db.pots.delete(pot.id);
  }
}

/** "It's gone": eaten by somebody else, or in the bin. */
export const finishPot = (id: string) => db.pots.update(id, { done: true });
export const reopenPot = (pot: CookedPot) => db.pots.put(pot as never);

/** What's left, corrected by hand. */
export async function setLeft(pot: CookedPot, left: number) {
  const entries = await entriesSince(pot.cooked);
  await db.pots.update(pot.id, { gone: goneForLeft(pot, entries, left) });
}

/** Which links a copied entry keeps (engine/pots.ts, linksForCopy). */
export async function copyLinks(pots: PotShare[] | undefined): Promise<PotShare[] | undefined> {
  if (!pots?.length) return undefined;
  return linksForCopy(pots, Object.fromEntries((await openPots()).map((o) => [o.pot.id, o.left])));
}

/** At start: pots that have been empty for a while are closed, so they aren't worked out again. */
export async function tidyPots(today = dayKey()) {
  const old = ((await db.pots.where('cooked').below(addDays(today, -2 * LEFTOVER.offerDays)).toArray()) as unknown as CookedPot[]).filter((p) => !p.done);
  if (!old.length) return;
  const entries = await entriesSince(old.map((p) => p.cooked).sort()[0]);
  for (const p of old) if (!leftOf(p, entries)) await finishPot(p.id);
}
