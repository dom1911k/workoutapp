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
  /** How many servings were in it, if I said so. */
  servings?: number;
  /** The one tap: the rest, or my usual portion. */
  offer: { share: number; rest: boolean };
  /** Planned, not cooked yet (§6.2): only there to plan its leftovers. */
  toCook?: boolean;
}

const entriesSince = async (day: string) => (await db.foodLog.where('day').aboveOrEqual(day).toArray()) as unknown as Entry[];

/**
 * Every pot with something left, the oldest first: that one should be eaten first. A dish that's
 * only planned isn't in the fridge yet, and if its day passed without "Ate it", it never was.
 */
export async function openPots(today = dayKey()): Promise<OpenPot[]> {
  const pots = ((await db.pots.orderBy('cooked').toArray()) as unknown as CookedPot[]).filter((p) => !p.done);
  if (!pots.length) return [];
  const entries = await entriesSince(pots[0].cooked);
  const out: OpenPot[] = [];
  for (const pot of pots) {
    const left = leftOf(pot, entries);
    const toCook = !!entries.find((e) => e.id === pot.startedBy)?.planned;
    if (!left || (toCook && pot.cooked < today)) continue;
    const meal = pot.mealId ? ((await db.meals.get(pot.mealId)) as unknown as SavedMeal | undefined) : undefined;
    const usual = meal?.pot?.usualShare;
    out.push({ pot, left, usual, servings: pot.servings ?? meal?.pot?.servings, offer: firstOffer(left, usual), ...(toCook ? { toCook } : {}) });
  }
  return out;
}

/** The ones to offer at a meal on this day. */
export const potsFor = (open: OpenPot[], day: string) => open.filter((o) => offered(o.pot, day, o.toCook));

/** The first portion of a freshly cooked pot was logged and something is kept. */
export async function startPot(m: { id: string; name: string; items: MealItem[]; pot?: SavedMeal['pot'] }, day: string, share: number, keep: Keep): Promise<CookedPot | undefined> {
  const pot: CookedPot = { id: newId(), mealId: m.id, name: m.name, cooked: day, at: Date.now(), items: m.items, ...(m.pot?.potG ? { potG: m.pot.potG } : {}), ...(m.pot?.servings ? { servings: m.pot.servings } : {}), gone: goneAfter(share, keep) };
  if (!leftOf(pot, [{ pots: [{ id: pot.id, share }] }])) return undefined;
  await db.pots.put(pot as never);
  return pot;
}

export const setStartedBy = (id: string, entryId: string) => db.pots.update(id, { startedBy: entryId });

/** The pots an entry was the first portion of. */
const startedPots = async (e: Entry) => ((await db.pots.bulkGet((e.pots ?? []).map((p) => p.id))) as unknown as (CookedPot | undefined)[]).filter((p): p is CookedPot => p?.startedBy === e.id);

/** Undo of a first portion: the pot it started goes with it. Returns them, to put them back. */
export async function dropPotStartedBy(e: Entry): Promise<CookedPot[]> {
  const pots = await startedPots(e);
  await db.pots.bulkDelete(pots.map((p) => p.id));
  return pots;
}
export const putPots = (pots: CookedPot[]) => db.pots.bulkPut(pots as never[]);

/** A planned dish was moved to another day: it's cooked on that day. */
export async function movePots(e: Entry) {
  for (const p of await startedPots(e)) if (p.cooked !== e.day) await db.pots.update(p.id, { cooked: e.day });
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
