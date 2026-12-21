import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { dayStatus, totals, type Entry } from '../engine/food';
import { DEFAULT_ANCHORS } from '../engine/tuning';
import { db } from './db';
import { entriesOn } from './food';
import { finishFill, getPhoto, photoFirst, removePhoto, roughFill, tidyPhotos } from './photos';

/** §6.6 photo first, details later: what is stored, what counts, and when the photo goes. */

const DAY = '2026-12-21';
const PHOTO = { data: 'AAAA', width: 1120, height: 840 };

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('photo first', () => {
  it('is in the diary straight away as "Dinner, to fill in", and counts for nothing yet', async () => {
    const e = await photoFirst(DAY, 'dinner', 'Dinner', PHOTO);
    expect(e.name).toBe('Dinner, to fill in');
    expect(e.fill).toMatchObject({ state: 'waiting' });
    expect((await getPhoto(e.fill!.photoId))?.data).toBe('AAAA');
    const all = await entriesOn(DAY);
    expect(totals(all).kcal).toBe(0);
    // The day isn't "not tracked": a meal is there, only not filled in.
    const s = dayStatus([...DEFAULT_ANCHORS], all);
    expect(s.status).toBe('open');
    expect(s.missing.map((m) => m.id)).toContain('dinner');
  });

  it('once checked, the photo is deleted unless kept', async () => {
    const a = await photoFirst(DAY, 'dinner', 'Dinner', PHOTO);
    const items = [{ name: 'Reis', grams: 200, kcal: 262, protein: 5.4 }];
    const done = await finishFill(a, { items, keepPhoto: false });
    expect(done).toMatchObject({ name: 'Reis', kcal: 262, estimate: true, source: 'ai' });
    expect(done.fill).toBeUndefined();
    expect(done.photoId).toBeUndefined();
    expect(await getPhoto(a.fill!.photoId)).toBeUndefined();
    expect(totals(await entriesOn(DAY)).kcal).toBe(262);

    const b = await photoFirst(DAY, 'lunch', 'Lunch', PHOTO);
    const kept = await finishFill(b, { items, name: 'Bibimbap', keepPhoto: true });
    expect(kept.name).toBe('Bibimbap');
    expect(kept.photoId).toBe(b.fill!.photoId);
    expect(await getPhoto(kept.photoId)).toBeTruthy();
    await removePhoto(kept);
    expect(await getPhoto(kept.photoId)).toBeUndefined();
    expect((await entriesOn(DAY)).find((e) => e.id === kept.id)?.photoId).toBeUndefined();
  });

  it('the rough guess fills it in too, as an estimate', async () => {
    const e = await photoFirst(DAY, 'dinner', 'Dinner', PHOTO);
    const done = await roughFill(e, 'big', 'high');
    expect(done).toMatchObject({ estimate: true, source: 'rough' });
    expect(done.kcal).toBeGreaterThan(0);
    expect(done.fill).toBeUndefined();
    expect(await getPhoto(e.fill!.photoId)).toBeUndefined();
  });
});

describe('tidying up at start', () => {
  it('a request cut off by closing the app can be sent again', async () => {
    const e = await photoFirst(DAY, 'dinner', 'Dinner', PHOTO);
    const now = Date.parse(`${DAY}T20:00:00`);
    await db.foodLog.put({ ...e, fill: { ...e.fill!, state: 'sending', sentAt: now - 10 * 60_000 } } as never);
    await tidyPhotos(now, DAY);
    expect(((await db.foodLog.get(e.id)) as unknown as Entry).fill?.state).toBe('waiting');
  });

  it('a request still running is left alone', async () => {
    const e = await photoFirst(DAY, 'dinner', 'Dinner', PHOTO);
    const now = Date.parse(`${DAY}T20:00:00`);
    await db.foodLog.put({ ...e, fill: { ...e.fill!, state: 'sending', sentAt: now - 5_000 } } as never);
    await tidyPhotos(now, DAY);
    expect(((await db.foodLog.get(e.id)) as unknown as Entry).fill?.state).toBe('sending');
  });

  it('photos of deleted entries are removed', async () => {
    const e = await photoFirst(DAY, 'dinner', 'Dinner', PHOTO);
    await db.foodLog.delete(e.id);
    await tidyPhotos(Date.now() + 120_000);
    expect(await db.photos.count()).toBe(0);
  });
});
