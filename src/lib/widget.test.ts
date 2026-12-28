import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { presetGym } from '../engine/gym';
import { pick } from '../engine/widget';
import { db, setMeta } from './db';
import { addEntry, entriesOn, logSaved, logUsual, saveMeal, saveUsual, saveWeighIn } from './food';
import { ensurePhases, startPause } from './phases';
import { openLink } from './shortcuts';
import { defaultSettings, saveGym, saveSettings } from './training';
import { widgetNow } from './widget';

// Tuesday 22 December 2026, 12:00 UTC.
const DAY = '2026-12-22';
const NOON = Date.parse(`${DAY}T12:00:00Z`);
// On the clock where I am: the weigh-in is only offered until 14:00, and noon UTC is evening in Tokyo.
const MORNING = new Date(2026, 11, 22, 8).getTime();
const usual = { id: 'u1', anchor: 'lunch', weekend: false, name: 'Wrap', items: [{ name: 'Wrap', kcal: 600, protein: 35 }] };

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await saveGym(presetGym(), true);
  await saveSettings({ ...defaultSettings('2026-12-08') });
  await setMeta('setupDone', true);
});

const now = async (minute: number, day = 0, at = NOON) => pick((await widgetNow(at))?.[day], minute);

describe('the widget’s plan from what’s stored (§10.7)', () => {
  it('nothing before the quick start is done', async () => {
    await setMeta('setupDone', false);
    expect(await widgetNow(NOON)).toBeUndefined();
  });
  it('follows weigh-in, meals and planned meals', async () => {
    expect((await now(8 * 60, 0, MORNING))?.title).toBe('Weigh-in');
    await saveWeighIn(DAY, 85);
    expect((await now(8 * 60))?.title).toBe('Breakfast');
    await addEntry({ day: DAY, meal: 'breakfast', kind: 'skipped' });
    expect(await now(8 * 60)).toMatchObject({ title: 'Lunch', button: 'Add' });
    await addEntry({ day: DAY, meal: 'lunch', kind: 'food', name: 'Salmon rice', planned: true });
    expect(await now(8 * 60)).toMatchObject({ detail: 'Planned: Salmon rice', link: 'rack://planned/lunch' });
    // Planned for Thursday: on that day, not before, also when Rack isn't opened until then.
    await addEntry({ day: '2026-12-24', meal: 'lunch', kind: 'food', name: 'Tofu', planned: true });
    const lunch = async (day: number) => (await widgetNow(NOON))![day].items.find((i) => i.id === 'lunch');
    expect((await lunch(1))?.detail).toBe('');
    expect(await lunch(2)).toMatchObject({ detail: 'Planned: Tofu', button: 'Ate it' });
  });
  it('names a pot with something left, on the days it’s offered', async () => {
    await saveMeal({ id: 'm1', name: 'Chili', items: [{ name: 'Beef', kcal: 2000 }], uses: {}, pot: { servings: 3 } });
    await logSaved({ id: 'm1', name: 'Chili', items: [{ name: 'Beef', kcal: 2000 }], uses: {}, pot: { servings: 3 } }, 'dinner', '2026-12-21', { share: 0.4, keep: 'rest' });
    const lunch = async (day: number) => (await widgetNow(NOON))![day].items.find((i) => i.id === 'lunch')?.detail;
    expect(await lunch(0)).toBe('Left over: Chili');
    expect(await lunch(2)).toBe('Left over: Chili');
    expect(await lunch(3)).toBe('');
  });
  it('holds no weight and no calories', async () => {
    await saveWeighIn('2026-12-21', 85.4);
    await saveUsual(usual);
    const words = (await widgetNow(NOON))!.flatMap((d) => d.items.map((i) => `${i.label} ${i.title} ${i.detail} ${i.button}`)).join('\n');
    expect(words).toContain('Wrap');
    expect(words).not.toMatch(/85|600|kcal|kg/);
  });
  it('writes nothing itself: it’s worked out after every write, so that would never end', async () => {
    let writes = 0;
    const count = () => void writes++;
    Dexie.on('storagemutated', count);
    await widgetNow(NOON);
    Dexie.on('storagemutated').unsubscribe(count);
    expect(writes).toBe(0);
  });
  it('on a pause: nothing is expected', async () => {
    await ensurePhases(DAY);
    await startPause('vacation', { until: '2027-01-12', level: 'meals' }, DAY);
    expect(await now(8 * 60)).toMatchObject({ title: 'Vacation', button: '' });
  });
});

describe('the widget’s buttons', () => {
  const today = async () => (await db.foodLog.toArray()) as unknown as { meal: string; name?: string; planned?: boolean; day: string }[];
  it('“Ate it” logs the usual meal once, however often it’s tapped', async () => {
    await saveUsual(usual);
    await openLink('rack://usual/lunch');
    await openLink('rack://usual/lunch');
    expect(await today()).toHaveLength(1);
    expect((await today())[0]).toMatchObject({ meal: 'lunch', name: 'Wrap' });
  });
  it('“Ate it” confirms a planned meal, and does nothing when it’s gone', async () => {
    await openLink('rack://planned/lunch');
    expect(await today()).toHaveLength(0);
    const { dayKey } = await import('./day');
    await logUsual(usual, dayKey(), usual.items, true);
    await openLink('rack://planned/lunch');
    expect((await entriesOn(dayKey()))[0].planned).toBeUndefined();
  });
  it('a meal that no longer exists logs nothing', async () => {
    await openLink('rack://usual/gone');
    expect(await today()).toHaveLength(0);
  });
});
