import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { presetGym } from '../engine/gym';
import { db, setMeta } from './db';
import { addEntry, entriesOn, saveUsual } from './food';
import { noteNow, takeOver } from './note';
import { endPause, ensurePhases, startPause } from './phases';
import { saveYourDay } from './today';
import { defaultSettings, saveGym, saveSettings } from './training';

// Tuesday 22 December 2026, on the clock where I am.
const DAY = '2026-12-22';
const at = (h: number, m = 0) => new Date(2026, 11, 22, h, m).getTime();
const usual = { id: 'u1', anchor: 'lunch', weekend: false, name: 'Wrap', items: [{ name: 'Wrap', kcal: 600, protein: 35 }] };
const breakfast = () => addEntry({ day: DAY, meal: 'breakfast', at: at(8), kind: 'food', name: 'Oats', kcal: 500 });

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await saveGym(presetGym(), true);
  await saveSettings({ ...defaultSettings('2026-12-08') });
  await setMeta('setupDone', true);
});

describe('what the phone hears about the note after a long gap (§6.1)', () => {
  it('comes 4 h 45 min after the last meal, and names the next one', async () => {
    await breakfast();
    await saveUsual(usual);
    const n = await noteNow(at(9));
    expect(n).toMatchObject({ day: DAY, logged: ['breakfast'], ate: at(8), note: { at: at(12, 45), meal: 'lunch', title: 'It’s been a while since breakfast.' } });
  });
  it('counts from when I first opened Rack, as long as nothing is logged', async () => {
    expect((await noteNow(at(8, 30))).note?.at).toBe(at(13, 15));
    // Opened again later: still the first time.
    expect((await noteNow(at(11))).note?.at).toBe(at(13, 15));
  });
  it('is silent when switched off and on a pause', async () => {
    await breakfast();
    await saveYourDay({ note: false });
    expect((await noteNow(at(9))).note).toBeUndefined();
    await saveYourDay({ note: true });
    expect((await noteNow(at(9))).note).toBeDefined();
    await ensurePhases(DAY);
    await startPause('ill', {}, DAY);
    expect((await noteNow(at(9))).note).toBeUndefined();
    await endPause(DAY);
  });
});

describe('answers tapped in the note', () => {
  it('my usual goes into the diary with the time I tapped it', async () => {
    await saveUsual(usual);
    await takeOver([{ day: DAY, meal: 'lunch', answer: 'usual', at: at(13, 5) }]);
    expect(await entriesOn(DAY)).toMatchObject([{ meal: 'lunch', kind: 'food', name: 'Wrap', at: at(13, 5) }]);
  });
  it('skipped is written down, and nothing is logged twice', async () => {
    await saveUsual(usual);
    await takeOver([{ day: DAY, meal: 'lunch', answer: 'skipped', at: at(13) }, { day: DAY, meal: 'lunch', answer: 'usual', at: at(13, 1) }]);
    expect((await entriesOn(DAY)).map((e) => e.kind)).toEqual(['skipped']);
  });
});
