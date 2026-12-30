import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { presetGym } from '../engine/gym';
import { fill, programme } from '../engine/programme';
import { addDays } from './day';
import { db, getMeta } from './db';
import { answerFresh, freshNow } from './fresh';
import { changePhase, ensurePhases, startPause } from './phases';
import { chooseForGood, defaultSettings, fillContext, saveGym, saveSettings } from './training';

const START = '2027-01-12';
const CUT = '2027-02-02';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await saveGym(presetGym(), true);
  await saveSettings({ ...defaultSettings(START), reentryStart: START, returnDay: START, reentryWeeks: 3 });
  await ensurePhases(START);
});

async function exerciseIn(slot: string) {
  const c = await fillContext();
  return programme('upper-lower').sessions.flatMap((t) => fill(t, c).flat()).find((f) => f.slot.key === slot)!.exercise.id;
}

describe('§5.2 "Same accessories, or some new ones?"', () => {
  it('nothing in Re-entry, then in the first 2 weeks of the Cut, once', async () => {
    expect(await freshNow(START)).toBeUndefined();
    await changePhase({ type: 'cut' }, CUT);
    expect((await freshNow(CUT))!.options.length).toBeGreaterThanOrEqual(8);
    expect(await freshNow(addDays(CUT, 13))).toBeDefined();
    expect(await freshNow(addDays(CUT, 14))).toBeUndefined();

    const f = (await freshNow(CUT))!;
    const undo = await answerFresh(f.phaseId);
    expect(await freshNow(CUT)).toBeUndefined();
    expect(await getMeta('slotChoices', {})).toEqual({});
    await undo();
    expect(await freshNow(CUT)).toBeDefined();
  });

  it('what I switch is in the next workout, and Undo brings the old ones back', async () => {
    await changePhase({ type: 'cut' }, CUT);
    const f = (await freshNow(CUT))!;
    const [a, b] = f.options;
    const undo = await answerFresh(f.phaseId, { [a.slot]: a.other.id });
    expect(await exerciseIn(a.slot)).toBe(a.other.id);
    expect(await exerciseIn(b.slot)).toBe(b.now.id);
    await undo();
    expect(await exerciseIn(a.slot)).toBe(a.now.id);
    expect(await getMeta('slotChosenOn', {})).toEqual({});
  });

  it('not one I chose in the last 6 weeks, nor one next to recent pain, nor on a pause', async () => {
    await changePhase({ type: 'cut' }, CUT);
    const all = (await freshNow(CUT))!;
    const x = all.options.find((o) => o.slot === 'upper-b/biceps')!;
    await chooseForGood({ [x.slot]: x.other.id }, addDays(CUT, -20));
    expect((await freshNow(CUT))!.options.find((o) => o.slot === x.slot)).toBeUndefined();
    await chooseForGood({ [x.slot]: x.other.id }, addDays(CUT, -43));
    expect((await freshNow(CUT))!.options.find((o) => o.slot === x.slot)).toBeDefined();

    await db.painLogs.put({ id: 'p', day: addDays(CUT, -5), at: 1, area: 'shoulder', level: 2 } as never);
    const f = (await freshNow(CUT))!;
    expect(f.options.length).toBeLessThan(all.options.length);
    expect(f.options.every((o) => !o.other.joints.includes('shoulder'))).toBe(true);
    await db.painLogs.put({ id: 'p', day: addDays(CUT, -15), at: 1, area: 'shoulder', level: 2 } as never);
    expect((await freshNow(CUT))!.options.length).toBe(all.options.length);

    await startPause('vacation', { until: addDays(CUT, 5) }, CUT);
    expect(await freshNow(CUT)).toBeUndefined();
  });
});
