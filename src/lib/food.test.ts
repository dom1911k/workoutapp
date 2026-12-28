import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Anchor } from '../engine/food';
import { reorder } from '../engine/food';
import { WEIGH } from '../engine/now';
import { exportAll, importAll, type Backup } from './backup';
import { db, getMeta, openDb, setMeta } from './db';
import { addEntry, addSnack, anchors, entriesOn, mark, saveAnchors, skipMeal } from './food';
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
