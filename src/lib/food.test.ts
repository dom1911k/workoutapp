import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Anchor, SavedMeal } from '../engine/food';
import type { Food } from '../engine/foods';
import { reorder } from '../engine/food';
import { WEIGH } from '../engine/now';
import { exportAll, importAll, type Backup } from './backup';
import { db, getMeta, openDb, setMeta } from './db';
import { addEntry, addSnack, anchors, asUsual, combineEntries, entriesOn, logFood, logSaved, logUsual, makeUsual, mark, saveAnchors, savedMeals, saveMeal, skipMeal, usualMeals } from './food';
import { buildFile, mergeFile } from './syncDb';
import { bringUp, later, notToday, saveYourDay, taps, yourDay } from './today';

const DAY = '2026-12-28';
/** As an older Rack saved them: with times I typed, and not in their order. */
const OLD: Anchor[] = [
  { id: 'dinner', name: 'Dinner', time: '19:30', share: 0.3, main: true },
  { id: 'breakfast', name: 'Breakfast', time: '09:00', share: 0.25, main: true },
  { id: 'snack', name: 'Snack', time: '16:30', share: 0.15, main: false },
  { id: 'lunch', name: 'Lunch', time: '13:00', share: 0.3, main: true },
];
const ids = (a: Anchor[]) => a.map((x) => x.id).join(' ');
/** What an older version does with the list: it sorts by the time. */
const olderRack = (a: Anchor[]) => ids([...a].sort((x, y) => (x.time < y.time ? -1 : 1)));
const lunchLast = async () => saveAnchors(reorder(await anchors(), [WEIGH, 'breakfast', 'dinner', 'lunch'], WEIGH).anchors);

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('§6.1 the meals I already have keep working without their times', () => {
  it('a list from an older Rack comes in the order of its times, and reading it changes nothing', async () => {
    await setMeta('anchors', OLD);
    expect(ids(await anchors())).toBe('breakfast lunch snack dinner');
    expect(await getMeta('anchors', null)).toEqual(OLD);
  });

  it('a new order is kept, and an older Rack that sorts by time shows the same one', async () => {
    await setMeta('anchors', OLD);
    await lunchLast();
    expect(ids(await anchors())).toBe('breakfast dinner snack lunch');
    expect(olderRack((await getMeta<Anchor[]>('anchors', []))!)).toBe('breakfast dinner snack lunch');
    // Names, shares and "counts for a full day" stay as they were.
    expect((await anchors()).find((a) => a.id === 'dinner')).toMatchObject({ name: 'Dinner', share: 0.3, main: true });
  });

  it('restoring a backup from an older version brings its order back, and a new one can follow', async () => {
    await setMeta('anchors', OLD);
    const old = JSON.parse(JSON.stringify(await exportAll(db, '0.9.2'))) as Backup;
    await lunchLast();
    await importAll(db, old);
    expect(ids(await anchors())).toBe('breakfast lunch snack dinner');
    await lunchLast();
    expect(ids(await anchors())).toBe('breakfast dinner snack lunch');
  });

  it('restoring a backup with a new order keeps that order', async () => {
    await setMeta('anchors', OLD);
    await lunchLast();
    const mine = JSON.parse(JSON.stringify(await exportAll(db, '0.11.0'))) as Backup;
    await setMeta('anchors', OLD);
    await importAll(db, mine);
    expect(ids(await anchors())).toBe('breakfast dinner snack lunch');
  });

  it('the laptop gets the order from the phone and never puts it back by time', async () => {
    await setMeta('anchors', OLD);
    const laptop = openDb('laptop-order', 'b');
    const send = async (from: typeof db, to: typeof db) => mergeFile(to, JSON.parse(JSON.stringify((await buildFile(from)).file)));
    await send(db, laptop);
    await lunchLast();
    await send(db, laptop);
    const there = (await laptop.meta.get('anchors'))!.value as Anchor[];
    expect(olderRack(there)).toBe('breakfast dinner snack lunch');
    // Something else happens on the laptop, and its file comes back.
    await laptop.meta.put({ key: 'yourDay', value: { gapH: 5 } });
    await send(laptop, db);
    expect(ids(await anchors())).toBe('breakfast dinner snack lunch');
    expect((await yourDay()).gapH).toBe(5);
  });

  it('switching the snack off and on again leaves the rest alone', async () => {
    await setMeta('anchors', OLD);
    await saveAnchors((await anchors()).filter((a) => a.id !== 'snack'));
    expect(ids(await anchors())).toBe('breakfast lunch dinner');
    await addSnack();
    await addSnack();
    expect(ids(await anchors())).toBe('breakfast lunch snack dinner');
  });
});

describe('§10.1 "Skip" on a meal', () => {
  it('takes its plan away too, and Undo brings it back', async () => {
    await addEntry({ day: DAY, meal: 'dinner', kind: 'food', name: 'Chili', kcal: 700, planned: true });
    const undo = await skipMeal(DAY, 'dinner');
    expect((await entriesOn(DAY)).map((e) => e.kind)).toEqual(['skipped']);
    await undo();
    expect(await entriesOn(DAY)).toMatchObject([{ kind: 'food', name: 'Chili', planned: true }]);
  });

  it('eating it after all replaces the mark', async () => {
    await mark(DAY, 'lunch', 'skipped');
    await addEntry({ day: DAY, meal: 'lunch', kind: 'food', kcal: 600 });
    expect((await entriesOn(DAY)).map((e) => e.kind)).toEqual(['food']);
  });
});

describe('§6.1 my usual breakfast from what I logged', () => {
  const oats: Food = { id: 'bls:C133000', source: 'bls', name: 'Hafer Flocken', en: 'Oat flakes', per100: { kcal: 348, protein: 13, carbs: 56, fat: 7 } };
  const milk: Food = { id: 'bls:M111200', source: 'bls', name: 'Vollmilch frisch, 3,5 % Fett, pasteurisiert', en: 'Whole milk, fresh, 3.5 % fat, pasteurised', per100: { kcal: 65, protein: 3.4, carbs: 4.8, fat: 3.6 } };
  const log = (f: Food, g: number) => logFood(f, g, { day: DAY, meal: 'breakfast' });

  it('one tap: its foods with their grams, which can be changed later, and Undo takes it back', async () => {
    await log(oats, 60);
    await log(milk, 200);
    await addEntry({ day: DAY, meal: 'breakfast', kind: 'food', name: 'Small plate, low protein', kcal: 400, protein: 15, source: 'rough' });
    await addEntry({ day: DAY, meal: 'lunch', kind: 'food', name: 'Kebab', kcal: 700 });
    const undo = await makeUsual('breakfast', (await entriesOn(DAY)).filter((e) => e.meal === 'breakfast'));
    const [u] = await usualMeals();
    expect(u).toMatchObject({ anchor: 'breakfast', weekend: false, name: 'Oat flakes, whole milk' });
    expect(u.items.map((i) => [i.grams, i.kcal, i.per100?.kcal])).toEqual([[60, 209, 348], [200, 130, 65]]);
    // The next morning it's one tap, with the same numbers.
    expect(await logUsual(u, '2026-12-29')).toMatchObject({ meal: 'breakfast', kcal: 339 });
    await undo();
    expect(await usualMeals()).toEqual([]);
  });

  it('numbers I corrected by hand stay, and so does a meal with its own ingredients', async () => {
    const e = await log(oats, 60);
    const m = { id: 'm1', name: 'Shake', items: [{ name: 'Whey', grams: 30, kcal: 120, protein: 24 }, { name: 'Banana', grams: 100, kcal: 90, protein: 1 }], uses: {} };
    expect((await asUsual([{ ...e, kcal: 240 }]))?.items[0]).toMatchObject({ kcal: 240, grams: 60, per100: { kcal: 400 } });
    await saveMeal(m);
    expect((await asUsual([await logSaved(m, 'breakfast', DAY)]))?.items).toEqual(m.items);
    expect(await asUsual([])).toBeUndefined();
  });

  it('several entries as one keep their numbers', async () => {
    await log(oats, 60);
    await log(milk, 200);
    const one = await combineEntries(await entriesOn(DAY), 'Breakfast, 2 items');
    expect(one).toMatchObject({ kcal: 339, protein: 14.6 });
    expect(one!.items!.map((i) => i.foodId)).toEqual([oats.id, milk.id]);
    expect((await entriesOn(DAY)).length).toBe(1);
  });
});

describe('§6.3 a pot with servings', () => {
  const pot = (servings?: number): SavedMeal => ({ id: 'p1', name: 'Bolognese', items: [{ name: 'All of it', grams: 1500, kcal: 2470, protein: 126 }], uses: {}, pot: servings ? { servings } : {} });
  it('one of two is half of it, and it’s called that; without servings it’s a share, as before', async () => {
    expect(await logSaved(pot(2), 'dinner', DAY, { share: 0.5 })).toMatchObject({ name: 'Bolognese, 1 of 2', kcal: 1235, protein: 63 });
    expect(await logSaved(pot(3), 'dinner', DAY, { share: 0.5 / 3 })).toMatchObject({ name: 'Bolognese, ½ of 3', kcal: 412 });
    expect(await logSaved(pot(), 'dinner', DAY, { share: 0.4 })).toMatchObject({ name: 'Bolognese, 40 %', kcal: 988 });
    // Planned with one tap, without saying how much: one serving, not the pot.
    expect(await logSaved(pot(2), 'dinner', DAY, { planned: true })).toMatchObject({ kcal: 1235 });
  });
  it('a share I saved before stays as it is', async () => {
    const old = { ...pot(2), pot: { servings: 2, usualShare: 1 } };
    expect(await logSaved(old, 'dinner', DAY)).toMatchObject({ name: 'Bolognese', kcal: 2470 });
    expect((await savedMeals())[0].pot).toEqual({ servings: 2, usualShare: 1 });
  });
});

describe('my taps on Today', () => {
  it('each one can be undone, and they stay on this device', async () => {
    const back = await later('breakfast', true);
    expect((await taps()).later).toEqual(['breakfast']);
    await back();
    expect((await taps()).later).toEqual([]);
    await bringUp('dinner');
    await notToday(WEIGH);
    expect(await taps()).toMatchObject({ first: 'dinner', away: [WEIGH] });
    await saveYourDay({ workout: false });
    const sent = JSON.stringify((await buildFile(db)).file.tables.meta ?? []);
    expect(sent).toContain('yourDay');
    expect(sent).not.toContain('taps');
  });

  it('yesterday’s are forgotten', async () => {
    await later('breakfast', true, Date.now());
    expect(await taps('2020-01-01')).toEqual({ day: '2020-01-01', later: [], away: [] });
  });
});
