import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SavedMeal } from '../engine/food';
import { db } from './db';
import { combineEntries, confirmPlanned, copyEntries, deleteEntry, entriesOn, logFromPot, logSaved, removeEntry, saveEdited, saveEntry, savedMeals, saveMeal, undoLog } from './food';
import { finishPot, openPots, potsFor, reopenPot, setLeft, tidyPots } from './pots';

const SUN = '2026-12-20';
const MON = '2026-12-21';
const TUE = '2026-12-22';
const chili: SavedMeal = { id: 'm1', name: 'Chili', items: [{ name: 'Beef', grams: 800, kcal: 1600, protein: 160 }, { name: 'Beans', grams: 500, kcal: 500, protein: 35 }], uses: {}, pot: { servings: 4, usualShare: 0.4 } };
const meal = async () => (await savedMeals()).find((m) => m.id === 'm1')!;

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await saveMeal(chili);
});

describe('leftovers in the diary (§6.3)', () => {
  it('cooked Sunday, eaten over three days: the last portion is one tap and empties the pot', async () => {
    await logSaved(await meal(), 'dinner', SUN, { share: 0.4, keep: 'rest' });
    let [o] = await openPots();
    expect(o.left).toBeCloseTo(0.6);
    expect(o.offer).toEqual({ share: o.left, rest: true });
    await logFromPot(o.pot, 0.3, 'lunch', MON);
    [o] = await openPots();
    expect(o.left).toBeCloseTo(0.3);
    const last = await logFromPot(o.pot, o.offer.share, 'dinner', TUE);
    expect(last).toMatchObject({ name: 'Chili, 30 %', kcal: 630, day: TUE });
    expect(await openPots()).toEqual([]);
  });

  it('nothing kept: no pot, exactly as before', async () => {
    const e = await logSaved(await meal(), 'dinner', SUN, { share: 0.4 });
    expect(e.pots).toBeUndefined();
    await logSaved(await meal(), 'dinner', SUN, { share: 0.4, keep: 'none' });
    expect(await db.pots.count()).toBe(0);
  });

  it('what I usually keep is remembered; a leftover portion doesn’t change my usual share', async () => {
    await logSaved(await meal(), 'dinner', SUN, { share: 0.4, keep: 0.2 });
    expect((await meal()).pot).toMatchObject({ usualShare: 0.4, keep: 0.2 });
    const [o] = await openPots();
    expect(o.left).toBeCloseTo(0.2);
    await logFromPot(o.pot, 0.2, 'lunch', MON);
    expect((await meal()).pot).toMatchObject({ usualShare: 0.4, keep: 0.2 });
    expect((await meal()).uses).toEqual({ dinner: 1, lunch: 1 });
  });

  it('Undo of the first portion takes the pot with it; Undo of a later one puts it back', async () => {
    const first = await logSaved(await meal(), 'dinner', SUN, { share: 0.4, keep: 'rest' });
    const [o] = await openPots();
    const second = await logFromPot(o.pot, 0.6, 'lunch', MON);
    expect(await openPots()).toHaveLength(0);
    await undoLog(second);
    expect((await openPots())[0].left).toBeCloseTo(0.6);
    await undoLog(first);
    expect(await db.pots.count()).toBe(0);
    expect(await db.foodLog.count()).toBe(0);
  });

  it('deleted in the diary and restored: what’s left follows', async () => {
    await logSaved(await meal(), 'dinner', SUN, { share: 0.4, keep: 'rest' });
    const [o] = await openPots();
    const e = await logFromPot(o.pot, 0.3, 'lunch', MON);
    await deleteEntry(e.id);
    expect((await openPots())[0].left).toBeCloseTo(0.6);
    await saveEntry(e);
    expect((await openPots())[0].left).toBeCloseTo(0.3);
  });

  it('a planned portion is taken off already, and stays off once eaten', async () => {
    await logSaved(await meal(), 'dinner', SUN, { share: 0.4, keep: 'rest' });
    const [o] = await openPots();
    const e = await logFromPot(o.pot, 0.4, 'dinner', MON, true);
    expect((await openPots())[0].left).toBeCloseTo(0.2);
    await confirmPlanned(e);
    expect((await openPots())[0].left).toBeCloseTo(0.2);
  });

  it('planned for Monday: not left over until it’s cooked, but its rest can be planned for Tuesday', async () => {
    const e = await logSaved(await meal(), 'dinner', MON, { share: 0.4, keep: 'rest', planned: true });
    const open = await openPots(SUN);
    expect(open[0].toCook).toBe(true);
    expect(potsFor(open, MON)).toHaveLength(0);
    expect(potsFor(open, TUE)[0].left).toBeCloseTo(0.6);
    // Monday went by without "Ate it": it was never cooked, as far as Rack knows.
    expect(await openPots(TUE)).toEqual([]);
    await confirmPlanned(e);
    expect((await openPots(TUE))[0]).toMatchObject({ pot: { cooked: MON } });
    expect((await openPots(TUE))[0].toCook).toBeUndefined();
  });

  it('a planned dish takes its pot along to another day, and out of the plan; Undo brings both back', async () => {
    const e = await logSaved(await meal(), 'dinner', MON, { share: 0.4, keep: 'rest', planned: true });
    await saveEdited({ ...e, day: TUE });
    expect((await openPots(SUN))[0].pot.cooked).toBe(TUE);
    const back = await removeEntry((await entriesOn(TUE))[0]);
    expect([await db.pots.count(), await db.foodLog.count()]).toEqual([0, 0]);
    await back();
    expect((await openPots(SUN))[0].left).toBeCloseTo(0.6);
  });

  it('a portion that was eaten and is deleted by hand leaves the pot, as before', async () => {
    const e = await logSaved(await meal(), 'dinner', SUN, { share: 0.4, keep: 'rest' });
    await removeEntry(e);
    expect((await openPots(SUN))[0].left).toBeCloseTo(1);
  });

  it('“Same as yesterday” comes out of the pot while there’s enough, then only copies the numbers', async () => {
    await logSaved(await meal(), 'dinner', SUN, { share: 0.4, keep: 'rest' });
    const [c1] = await copyEntries(await entriesOn(SUN), MON);
    expect((await openPots())[0].left).toBeCloseTo(0.2);
    const [c2] = await copyEntries([c1], TUE);
    expect(c2.pots).toBeUndefined();
    expect((await openPots())[0].left).toBeCloseTo(0.2);
  });

  it('combined into one entry, a portion still counts', async () => {
    await logSaved(await meal(), 'dinner', SUN, { share: 0.4, keep: 'rest' });
    await logSaved({ ...chili, id: 'm2', name: 'Salad', pot: undefined }, 'dinner', SUN);
    await combineEntries(await entriesOn(SUN), 'Dinner, 2 items');
    expect((await openPots())[0].left).toBeCloseTo(0.6);
  });

  it('changing or deleting the saved meal doesn’t change the pot', async () => {
    await logSaved(await meal(), 'dinner', SUN, { share: 0.4, keep: 'rest' });
    await saveMeal({ ...(await meal()), items: [{ name: 'Tofu', kcal: 100 }] });
    await db.meals.delete('m1');
    const [o] = await openPots();
    expect(o.usual).toBeUndefined();
    expect(await logFromPot(o.pot, 0.6, 'lunch', MON)).toMatchObject({ kcal: 1260 });
  });

  it('“It’s gone” and correcting what’s left', async () => {
    await logSaved(await meal(), 'dinner', SUN, { share: 0.4, keep: 'rest' });
    let [o] = await openPots();
    await setLeft(o.pot, 0.25);
    [o] = await openPots();
    expect(o.left).toBeCloseTo(0.25);
    await finishPot(o.pot.id);
    expect(await openPots()).toEqual([]);
    await reopenPot(o.pot);
    expect((await openPots())[0].left).toBeCloseTo(0.25);
  });

  it('offered up to Wednesday, listed after that; empty pots are closed later', async () => {
    await logSaved(await meal(), 'dinner', SUN, { share: 0.4, keep: 'rest' });
    const open = await openPots();
    expect(potsFor(open, '2026-12-23')).toHaveLength(1);
    expect(potsFor(open, '2026-12-24')).toHaveLength(0);
    await tidyPots('2027-01-10');
    expect(await openPots()).toHaveLength(1);
    await logFromPot(open[0].pot, 0.6, 'dinner', '2027-01-09');
    await tidyPots('2027-01-10');
    expect((await db.pots.toArray())[0].done).toBe(true);
  });
});
