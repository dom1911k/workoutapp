import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLEAN_START, type CleanStart } from '../engine/cleanStart';
import { presetGym } from '../engine/gym';
import type { SyncFile } from '../engine/sync';
import { exportAll, importAll, parseBackup, RESTORED_AT } from './backup';
import { cleanPreview, startClean, wipe } from './cleanStart';
import { addDays, dayKey } from './day';
import { BACKUP_TABLES, db, getMeta, openDb, type RackDB } from './db';
import { trainOverview } from './overview';
import { allPhases, todaySteer } from './phases';
import { buildFile, mergeFile, SYNC_ON } from './syncDb';
import { defaultSettings, getSettings, type TrainingSettings } from './training';
import { targetsFor } from './targets';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
const TODAY = dayKey();
const BEFORE = addDays(TODAY, -20);

/** Three weeks of trying Rack out, on any database. */
async function testing(d: RackDB) {
  const put = (t: string, ...rows: object[]) => d.table(t).bulkPut(rows as never[]);
  await put('profile', { id: 'me', height: 183, birthYear: 1991, sex: 'male', weight: 86, activity: 'some' });
  await put('equipmentProfiles', presetGym());
  await put('exercisePrefs', { exerciseId: 'dips', pref: 'like' });
  await put('exerciseNotes', { exerciseId: 'bench', text: 'pins at 5' });
  await put('sessions', { id: 's1', day: addDays(TODAY, -9), startedAt: 1, touchedAt: 1, status: 'done', templateId: 'upper-a', items: [], phase: 'Re-entry' });
  await put('sets', { id: 'x1', sessionId: 's1', exerciseId: 'bench', day: addDays(TODAY, -9), itemKey: 'a', idx: 0, kind: 'work', weight: 40, reps: 8, at: 1 });
  await put('readiness', { id: 'r1', day: BEFORE, sessionId: 's1' });
  await put('painLogs', { id: 'p1', day: BEFORE, area: 'shoulder', level: 4 });
  await put('activities', { id: 'a1', day: BEFORE, name: 'Hike' });
  await put('foodLog', { id: 'f1', day: BEFORE, meal: 'lunch', at: 1, kind: 'food', kcal: 640 }, { id: 'f2', day: TODAY, meal: 'lunch', at: 2, kind: 'food', kcal: 100 }, { id: 'f3', day: TODAY, meal: 'dinner', at: 3, kind: 'skipped' });
  await put('days', { day: TODAY, targets: { kcal: 2000 } });
  await put('pots', { id: 'pot', cooked: BEFORE });
  await put('weighIns', { id: 'w1', day: BEFORE, at: 1, kg: 99 });
  await put('reviews', { id: 'rev', week: BEFORE, day: BEFORE });
  await put('changes', { id: 'c1', at: 1, kind: 'kcal' });
  await put('pauses', { id: 'pau', start: BEFORE, end: addDays(BEFORE, 3), kind: 'ill' });
  await put('foods', { id: 'mine:1', source: 'mine', name: 'Oma’s bread' });
  await put('meals', { id: 'm1', name: 'Salmon rice', items: [], uses: {} });
  await put('usualMeals', { id: 'u1', anchor: 'breakfast', weekend: false, name: 'Oats', items: [] });
  await put('pastRecords', { id: 'pr', exerciseId: 'bench', weight: 100, reps: 5, when: 'summer 2019' });
  await put('injuries', { id: 'i1', area: 'knee', now: false, trigger: '', since: BEFORE });
  await put('notesThatWorked', { id: 'n1', day: BEFORE, at: 1, week: 'four evenings' }, { id: 'n2', day: BEFORE, at: 2, text: 'sleep', from: 'review' });
  await put('measurements', { id: 'me1', day: BEFORE, at: 1, kind: 'waist', cm: 90 });
  await put('aiUsage', { id: 'ai', month: TODAY.slice(0, 7), cost: 0.12 });
  await put('phases', { id: 'ph1', type: 'reentry', start: BEFORE, weeks: 3, tracking: 'full', kcalAdjust: 100, createdAt: 1 }, { id: 'ph2', type: 'cut', weeks: 8, order: 1, tracking: 'full', createdAt: 1 });
  // From before 0.13.0: no mark that the phase brought them.
  const at = 1_760_000_000_000;
  await put(
    'goals',
    { id: 'g1', kind: 'sessions', role: 'push', main: true, target: 4, phaseId: 'ph1', since: BEFORE, createdAt: at },
    { id: 'g2', kind: 'regular', role: 'push', target: 0.8, phaseId: 'ph1', since: BEFORE, createdAt: at + 1 },
    { id: 'g3', kind: 'protein', role: 'hold', target: 150, phaseId: 'ph1', since: BEFORE, createdAt: at + 2, preset: true },
    { id: 'mine', kind: 'custom', name: 'Pull-ups', role: 'push', target: 8, values: [], start: 2, phaseId: 'ph1', since: BEFORE, createdAt: at + 86_400_000 },
  );
  const metas: Record<string, unknown> = {
    training: { ...defaultSettings(BEFORE), size: 'short', layoff: 'm2to6', lighterWeekFrom: BEFORE } satisfies TrainingSettings,
    setupDone: true,
    gymId: 'home',
    anchors: [{ id: 'breakfast', name: 'Breakfast', main: true }],
    slotChoices: { 'upper-a.1': 'dips' },
    aiModel: 'x',
    aiLimit: 5,
    burnAdjust: 150,
    learned: { value: 2900 },
    proposalSeen: true,
    recordsCardDone: true,
    usualAsked: true,
    prefsCardDone: true,
    shopping: { from: TODAY, days: 7, off: [], cook: {}, got: {}, own: [] },
    taps: { day: TODAY, later: ['train'], away: [] },
  };
  await d.meta.bulkPut(Object.entries(metas).map(([key, value]) => ({ key, value })));
}
const ids = async (d: RackDB, t: string) => ((await d.table(t).toArray()) as { id: string }[]).map((r) => r.id).sort();
const content = async (d: RackDB) => {
  const out: Record<string, unknown[]> = {};
  for (const t of BACKUP_TABLES) out[t] = JSON.parse(JSON.stringify(await d.table(t).toArray())).filter((r: { key?: string }) => r.key !== RESTORED_AT);
  return out;
};
const EMPTY = ['sessions', 'sets', 'readiness', 'painLogs', 'activities', 'foodLog', 'days', 'pots', 'weighIns', 'reviews', 'changes', 'pauses'];
const STAYS = ['profile', 'equipmentProfiles', 'exercisePrefs', 'exerciseNotes', 'foods', 'meals', 'usualMeals', 'pastRecords', 'injuries', 'aiUsage'];

describe('§11.2 the clean start on this phone', () => {
  beforeEach(async () => {
    for (const t of BACKUP_TABLES) await db.table(t).clear();
    await db.syncState.clear();
    await testing(db);
  });

  it('says what goes, in numbers', async () => {
    expect(await cleanPreview()).toEqual({ goes: ['2 food entries', '1 workout', '1 weigh-in', '1 hike or other activity', '1 weekly review', '1 note from a review', '1 cooked pot', '1 pause'], measures: 1, photosSaved: false, open: false });
  });

  it('what I entered goes, what I set up stays, and it starts again today', async () => {
    const was = await content(db);
    expect(await startClean(async () => 'before-clean-start.json', { layoff: 'w4to8' })).toBe('before-clean-start.json');
    for (const t of EMPTY) expect([t, await db.table(t).count()]).toEqual([t, 0]);
    const now = await content(db);
    for (const t of STAYS) expect([t, now[t]]).toEqual([t, was[t]]);
    expect(await ids(db, 'notesThatWorked')).toEqual(['n1']);
    expect(await ids(db, 'measurements')).toEqual(['me1']);
    // Phases: Re-entry from today, then the suggested plan.
    const phases = await allPhases();
    expect(phases.find((p) => p.start)).toMatchObject({ type: 'reentry', start: TODAY, weeks: 3, steps: [1, 2, 3] });
    expect(phases.filter((p) => !p.start).sort((a, b) => a.order! - b.order!).map((p) => [p.type, p.proposal])).toEqual([['cut', true], ['maintain', true]]);
    expect(phases.some((p) => p.kcalAdjust)).toBe(false);
    expect((await todaySteer()).proposal).toBe(true);
    // My goal carries on from today; the Re-entry's own fill up to three.
    const goals = (await db.goals.toArray()) as unknown as { id: string; kind: string; since: string; start?: number; main?: boolean }[];
    expect(goals.find((g) => g.id === 'mine')).toMatchObject({ since: TODAY });
    expect(goals.find((g) => g.id === 'mine')?.start).toBeUndefined();
    expect(goals.map((g) => g.kind).sort()).toEqual(['custom', 'regular', 'sessions']);
    // Settings, the queue, and what's asked again.
    expect(await getSettings()).toMatchObject({ size: 'short', layoff: 'w4to8', returnDay: TODAY, reentryStart: TODAY, reentryWeeks: 3 });
    expect((await getSettings())!.lighterWeekFrom).toBeUndefined();
    const o = (await trainOverview())!;
    expect(o.next.id).toBe(o.programme.sessions[0].id);
    expect(o.done).toEqual([]);
    for (const [key, value] of [['burnAdjust', undefined], ['learned', undefined], ['taps', undefined], ['proposalSeen', undefined], ['recordsCardDone', undefined], ['usualAsked', true], ['aiLimit', 5], ['prefsCardDone', true]] as const) expect([key, await getMeta(key, undefined)]).toEqual([key, value]);
    expect(await getMeta('slotChoices', {})).toEqual({ 'upper-a.1': 'dips' });
    // Targets come from me and the phase, not from a test weigh-in of 99 kg.
    expect((await targetsFor(TODAY))!.kcal).toBeLessThan(3200);
  });

  it.each([['under10d', undefined], ['d10to20', [2]], ['w3to4', [1, 2]], ['w4to8', [1, 2, 3]], ['over8w', [1, 2, 3, 4]]] as const)('asks when I last trained: %s → easy weeks %j, then the Cut', async (layoff, steps) => {
    await startClean(async () => 'x', { layoff });
    expect((await getSettings())!.layoff).toBe(layoff);
    const phases = await allPhases();
    const now = phases.find((p) => p.start)!;
    if (steps) expect(now).toMatchObject({ type: 'reentry', steps, weeks: steps.length });
    else expect(now).toMatchObject({ type: 'cut', weeks: 8 });
    expect(phases.filter((p) => !p.start).sort((a, b) => a.order! - b.order!).map((p) => p.type)).toEqual(steps ? ['cut', 'maintain'] : ['maintain']);
    // The first phase's goals are there next to mine.
    const goals = (await db.goals.toArray()) as unknown as { phaseId?: string; role: string }[];
    expect(goals.filter((g) => g.phaseId === now.id).length).toBeGreaterThanOrEqual(2);
  });

  it('measurements go only if I say so', async () => {
    await startClean(async () => 'x', { layoff: 'w4to8', measures: true });
    expect(await db.measurements.count()).toBe(0);
  });

  it('without a backup nothing is deleted, nor with a workout still open', async () => {
    const was = await content(db);
    await expect(startClean(async () => Promise.reject(new Error('The disk is full')), { layoff: 'w4to8' })).rejects.toThrow('The disk is full');
    expect(await content(db)).toEqual(was);
    await db.sessions.put({ id: 'open', day: TODAY, status: 'active' } as never);
    await expect(startClean(async () => 'x', { layoff: 'w4to8' })).rejects.toThrow('still open');
    expect(await db.foodLog.count()).toBe(3);
  });

  it('restoring the backup from just before it brings everything back exactly', async () => {
    const was = await content(db);
    let text = '';
    await startClean(async () => ((text = JSON.stringify(await exportAll(db))), 'x'), { layoff: 'w4to8' });
    expect(await content(db)).not.toEqual(was);
    await importAll(db, parseBackup(text));
    expect(await content(db)).toEqual(was);
  });
});

describe('§11.2 the laptop follows, even if it was offline', () => {
  let n = 0;
  const device = async (name: string) => {
    const d = openDb(`clean-${++n}`, name);
    await d.syncState.put({ key: SYNC_ON, value: true });
    return d;
  };
  const give = async (from: RackDB, to: RackDB) => mergeFile(to, JSON.parse(JSON.stringify((await buildFile(from)).file)) as SyncFile);
  /** Both the same: after the phone, the laptop, and the phone again. */
  const settle = async (phone: RackDB, lap: RackDB) => {
    await give(phone, lap);
    await give(lap, phone);
    await give(phone, lap);
    const [a, b] = [await content(phone), await content(lap)];
    for (const t of BACKUP_TABLES) {
      const sort = (rows: unknown[]) => rows.filter((r) => (r as { key?: string }).key !== 'taps').map((r) => JSON.stringify(r)).sort();
      expect([t, sort(b[t])]).toEqual([t, sort(a[t])]);
    }
  };
  const pair = async () => {
    const [phone, lap] = [await device('phone'), await device('lap')];
    await testing(phone);
    await give(phone, lap);
    await give(lap, phone);
    return [phone, lap];
  };

  it('a laptop that knew everything', async () => {
    const [phone, lap] = await pair();
    await wipe(phone, { layoff: 'w4to8', day: TODAY });
    await settle(phone, lap);
    for (const t of EMPTY) expect([t, await lap.table(t).count()]).toEqual([t, 0]);
    expect(await ids(lap, 'foods')).toEqual(['mine:1']);
  });

  it.each(['phone', 'laptop'])('what the laptop entered offline before it, or changed offline after it, doesn’t come back (%s hears of it first)', async (first) => {
    const [phone, lap] = await pair();
    // Offline before the clean start, never sent.
    await lap.table('foodLog').put({ id: 'lap1', day: TODAY, meal: 'breakfast', at: 1, kind: 'food', kcal: 500 });
    await lap.table('weighIns').put({ id: 'lap2', day: TODAY, at: 1, kg: 99 });
    await lap.table('notesThatWorked').bulkPut([{ id: 'lap3', day: TODAY, at: 1, text: 'x', from: 'review' }, { id: 'lap4', day: TODAY, at: 1, week: 'my own' }]);
    await lap.meta.put({ key: 'smallerSince', value: BEFORE });
    await lap.table('meals').put({ id: 'lapMeal', name: 'New meal', items: [], uses: {} });
    await new Promise((r) => setTimeout(r, 80));
    await wipe(phone, { layoff: 'w4to8', day: TODAY });
    // Offline after it, without knowing: an old entry corrected, a set in an old workout, the size of my workouts.
    await new Promise((r) => setTimeout(r, 80));
    await lap.table('foodLog').update('f1', { kcal: 700 });
    await lap.table('sets').put({ id: 'late', sessionId: 's1', exerciseId: 'bench', day: TODAY, itemKey: 'a', idx: 1, kind: 'work', weight: 40, reps: 8, at: 2 });
    await lap.table('goals').update('mine', { target: 10 });
    await lap.table('foodLog').put({ id: 'lapYesterday', day: addDays(TODAY, -1), meal: 'dinner', at: 1, kind: 'food', kcal: 500 });
    // What the laptop still worked out from the old data.
    await lap.meta.bulkPut([{ key: 'learned', value: { value: 2950 } }, { key: 'burnAdjust', value: 200 }]);
    await lap.table('days').put({ day: TODAY, targets: { kcal: 2650 } });
    await lap.table('reviews').put({ id: 'lapReview', week: addDays(TODAY, -7), day: TODAY });
    await lap.table('phases').put({ id: 'lapPhase', type: 'cut', start: TODAY, weeks: 8, tracking: 'full', createdAt: 5 });
    // But a snack I really had there counts.
    await lap.table('foodLog').put({ id: 'snack', day: TODAY, meal: 'snack', at: 8, kind: 'food', kcal: 150 });
    await lap.meta.put({ key: 'training', value: { ...((await lap.meta.get('training'))!.value as object), size: 'full' } });
    // And on the phone the new life has begun.
    await phone.table('weighIns').put({ id: 'new', day: TODAY, at: 9, kg: 86.2 });
    await phone.table('foodLog').put({ id: 'newF', day: TODAY, meal: 'breakfast', at: 9, kind: 'skipped' });
    await phone.table('days').put({ day: TODAY, targets: { kcal: 2100 } });
    if (first === 'phone') await give(lap, phone);
    await settle(phone, lap);
    for (const d of [phone, lap]) {
      expect(await ids(d, 'foodLog')).toEqual(['newF', 'snack']);
      expect(await d.table('days').toArray()).toEqual([{ day: TODAY, targets: { kcal: 2100 } }]);
      expect(await ids(d, 'reviews')).toEqual([]);
      expect(((await d.table('phases').toArray()) as { type: string }[]).map((p) => p.type).sort()).toEqual(['cut', 'maintain', 'reentry']);
      expect(await d.meta.bulkGet(['learned', 'burnAdjust'])).toEqual([undefined, undefined]);
      expect(await d.table('goals').get('mine')).toMatchObject({ target: 10, since: TODAY });
      expect(await ids(d, 'weighIns')).toEqual(['new']);
      expect(await ids(d, 'sets')).toEqual([]);
      expect(await ids(d, 'notesThatWorked')).toEqual(['lap4', 'n1']);
      expect(await ids(d, 'meals')).toEqual(['lapMeal', 'm1']);
      expect(await d.meta.get('smallerSince')).toBeUndefined();
      expect((await d.meta.get('training'))!.value).toMatchObject({ size: 'full', returnDay: TODAY, reentryStart: TODAY });
    }
  });

  it('what either device logs afterwards stays, and today’s targets don’t go back and forth', async () => {
    const [phone, lap] = await pair();
    await wipe(phone, { layoff: 'w4to8', day: TODAY });
    await give(phone, lap);
    await lap.table('days').put({ day: TODAY, targets: { kcal: 2700 } });
    await lap.table('foodLog').put({ id: 'dinner', day: TODAY, meal: 'dinner', at: 5, kind: 'food', kcal: 700 });
    await settle(phone, lap);
    expect(await phone.table('days').get(TODAY)).toMatchObject({ targets: { kcal: 2700 } });
    expect(await ids(phone, 'foodLog')).toEqual(['dinner']);
    // Yesterday's dinner added on the laptop on purpose, after it.
    await lap.table('foodLog').put({ id: 'late', day: addDays(TODAY, -1), meal: 'dinner', at: 5, kind: 'food', kcal: 700 });
    await settle(phone, lap);
    expect(await ids(phone, 'foodLog')).toEqual(['dinner', 'late']);
  });

  it('restoring the backup on the phone brings it all back on the laptop too', async () => {
    const [phone, lap] = await pair();
    const was = await content(phone);
    const text = JSON.stringify(await exportAll(phone));
    await wipe(phone, { layoff: 'w4to8', day: TODAY });
    await settle(phone, lap);
    expect((await lap.meta.get(CLEAN_START))!.value as CleanStart).toMatchObject({ day: TODAY });
    await importAll(phone, parseBackup(text));
    await settle(phone, lap);
    const sort = (c: Record<string, unknown[]>) => Object.fromEntries(Object.entries(c).map(([t, rows]) => [t, rows.filter((r) => (r as { key?: string }).key !== 'taps').map((r) => JSON.stringify(r)).sort()]));
    expect(sort(await content(lap))).toEqual(sort(was));
  });
});
