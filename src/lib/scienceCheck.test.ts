import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { presetGym } from '../engine/gym';
import { asksPace } from '../engine/phases';
import { template } from '../engine/programme';
import { addDays } from './day';
import { db, setMeta } from './db';
import { trainOverview } from './overview';
import { changePhase, setPace, startPhases, steer } from './phases';
import { answerOutgrown } from './training';
import { easierKey, easierOne, minutesOf, outgrown, paceNow, planSession, startSession, type PlanItem, type SessionRow } from './session';
import { targetsFor } from './targets';
import { answerSecondHeavy, chooseForGood, defaultSettings, saveGym, saveProfile, saveSettings, spreadNow, spreadSeen } from './training';

const START = '2027-01-04';
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await saveGym(presetGym(), true);
  await saveSettings({ ...defaultSettings(START), returnDay: START });
  await saveProfile({ id: 'me', height: 180, birthYear: 1990, sex: 'male', activity: 'some', weight: 80 } as never);
  await startPhases([], START);
});
const at = (day: string) => new Date(`${day}T18:00:00`).getTime();

describe('the three new exercises (§5.2, 31 December 2026)', () => {
  it('told once; no workout takes longer than with the old ones', async () => {
    expect((await spreadNow()).map((c) => c.now.id)).toEqual(['push-up', 'lateral-raise', 'band-leg-curl']);
    const minutes = async () => Promise.all(['upper-a', 'upper-b', 'lower-b'].map(async (id) => minutesOf(await planSession(template(id)!, 'full'), [], await paceNow())));
    const now = await minutes();
    const undo = await chooseForGood({ 'upper-a/vpush': 'seated-db-press', 'upper-b/rear': 'band-pull-apart', 'lower-b/single': 'bulgarian-split-squat' });
    expect(await spreadNow()).toEqual([]);
    const before = await minutes();
    now.forEach((m, i) => expect(m).toBeLessThanOrEqual(before[i]));
    await undo();
    await spreadSeen();
    expect(await spreadNow()).toEqual([]);
  });

  it('push-ups: not even 10 in one go → hands on the bench; 25 with 2 left → feet up. Both asked once', async () => {
    const s = await planSession(template('upper-a')!, 'full');
    await startSession(s);
    const item = s.items.find((i) => i.exerciseId === 'push-up') as PlanItem;
    const did = async (reps: number, reserve: number) => {
      await db.sets.put({ id: 'x', sessionId: s.id, day: s.day, at: 1, itemKey: item.key, exerciseId: 'push-up', role: item.role, idx: 0, kind: 'work', reps, reserve, planned: { reps } } as never);
      await db.sessions.put({ ...s, status: 'done' } as never);
    };
    await did(7, 1);
    expect((await easierOne(s, item))?.id).toBe('raised-push-up');
    expect(await outgrown(s, item)).toBeUndefined();
    await answerOutgrown(easierKey('push-up'));
    expect(await easierOne(s, item)).toBeUndefined();
    await did(8, 5);
    expect(await easierOne(s, item)).toBeUndefined();
    await did(25, 2);
    expect(await outgrown(s, item)).toMatchObject({ slow: true, options: [{ id: 'feet-up-push-up' }, { id: 'band-push-up' }] });
  });
});

describe('a gentler Cut (§6.5, 31 December 2026)', () => {
  it('starts gentle, asks once how fast, and the calories follow', async () => {
    const today = new Date().toISOString().slice(0, 10);
    await db.phases.clear();
    await startPhases([], today);
    await changePhase({ type: 'maintain' }, today);
    const burn = (await targetsFor(today))!.kcal;
    await changePhase({ type: 'cut' }, today);
    const st = await steer(today);
    expect(asksPace(st.now)).toBe(true);
    expect(burn - (await targetsFor(today))!.kcal).toBe(310);
    await setPace(st.now!.phase.id, 'faster');
    expect(asksPace((await steer(today)).now)).toBe(false);
    expect(burn - (await targetsFor(today))!.kcal).toBe(440);
    expect(asksPace({ ...st.now!, day: 8 })).toBe(false);
  });
});

describe('what Train offers (§5.4, 31 December 2026)', () => {
  /** Upper A once a week with the same bench press; everything else doesn't matter here. */
  async function benchWeeks(n: number, phase = 'Maintain, week 1', kg = (i: number) => 60 + 0 * i) {
    for (let i = 0; i < n; i++) {
      const day = addDays(START, i * 7);
      const s: Partial<SessionRow> = { id: `b${i}`, day, startedAt: at(day), touchedAt: at(day), status: 'done', templateId: 'lower-b', name: 'Lower B', size: 'full', phase, gymId: 'home', items: [{ key: 'k', exerciseId: 'bench', name: 'Bench press', role: 'heavy', reps: [4, 6], base: [4, 6], sets: [] } as unknown as PlanItem] };
      await db.sessions.put(s as never);
      await db.sets.put({ id: `s${i}`, sessionId: s.id, day, at: i, itemKey: 'k', exerciseId: 'bench', role: 'heavy', idx: 0, kind: 'heavy', weight: kg(i), reps: 5, reserve: 2, planned: { reps: 5 } } as never);
    }
    return at(addDays(START, n * 7 - 5));
  }
  const maintain = async () => {
    await db.phases.clear();
    await db.phases.put({ id: 'm', type: 'maintain', start: START, tracking: 'full', createdAt: 0 } as never);
  };

  it('a bench press that stood still for 6 weeks: a second heavy set, once, and not in a Cut', async () => {
    await maintain();
    const now = await benchWeeks(8);
    expect((await trainOverview(now))!.secondHeavy).toEqual({ id: 'bench', name: 'Bench press' });
    await answerSecondHeavy('bench', 'yes');
    expect((await trainOverview(now))!.secondHeavy).toBeUndefined();
    await setMeta('secondHeavy', {});
    await benchWeeks(8, 'Cut, week 3 of 10');
    expect((await trainOverview(now))!.secondHeavy).toBeUndefined();
    await benchWeeks(8, 'Maintain, week 1', (i) => 60 + (i > 6 ? 2.5 : 0));
    expect((await trainOverview(now))!.secondHeavy).toBeUndefined();
  });

  it('a lighter week after "Very" sore before two workouts in a row, and not again after it', async () => {
    await maintain();
    const now = await benchWeeks(2);
    expect((await trainOverview(now))!.lighterWeekOffer).toBeUndefined();
    for (const i of [0, 1]) await db.readiness.put({ id: `very-${i}`, day: addDays(START, i * 7), sore: 'very', half: 'lower' } as never);
    const o = (await trainOverview(now))!;
    expect(o.lighterWeekOffer).toBe('sore');
    await saveSettings({ ...o.settings, lighterWeekFrom: o.today, lighterWeekCountFrom: addDays(o.today, 7) });
    expect((await trainOverview(now))!.lighterWeekOffer).toBeUndefined();
    expect((await trainOverview(now + 8 * 86_400_000))!.lighterWeekOffer).toBeUndefined();
  });
});
