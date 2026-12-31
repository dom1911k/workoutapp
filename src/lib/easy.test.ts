import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { presetGym } from '../engine/gym';
import { template } from '../engine/programme';
import { addDays } from './day';
import { db, setMeta } from './db';
import { trainOverview } from './overview';
import { allPhases, changePhase, logVerySore, oneMoreEasyWeek, sameWeekAsked, skipEasyWeeks, startPhases, steer } from './phases';
import { answerReserve, current, discardSession, finishSession, logSet, planSession, setsOf, startSession, type SessionRow } from './session';
import { defaultSettings, saveGym, saveSettings } from './training';

/** §5.4 and §5.6: the easy weeks and the soreness question, as the phone stores them (31 December 2026). */
const START = '2027-01-12';
const at = (day: string, t = '18:00') => void vi.setSystemTime(new Date(`${day}T${t}:00`));
const kinds = async () => (await allPhases()).filter((p) => p.start).sort((a, b) => a.start!.localeCompare(b.start!)).map((p) => p.type);

/** A whole workout as planned, with this many left whenever it asks. */
async function train(day: string, id: string, left = 3, sore?: 'bit' | 'very'): Promise<SessionRow> {
  at(day);
  let s = await planSession(template(id)!, 'full', undefined, false, sore);
  await startSession(s);
  for (let n = 0; n < 80; n++) {
    const x = current(s, await setsOf(s.id));
    if (!x) break;
    const r = await logSet(s, x, { weight: x.set.weight, band: x.set.band, reps: x.set.reps });
    s = r.session;
    if (x.set.ask) s = (await answerReserve(s, r.row, x.set.kind === 'calibration' ? ((x.set.weight ?? 0) >= 40 ? 4 : 10) : left)).session;
  }
  return finishSession(s);
}
const heavy = (s: SessionRow) => s.items[0].sets.filter((x) => x.kind !== 'warmup').at(0)!.weight!;

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await saveGym(presetGym(), true);
  await saveSettings({ ...defaultSettings(START), layoff: 'under10d' });
  await startPhases([], START);
  at(START);
});
afterEach(() => void vi.useRealTimers());

describe('the easy weeks begin by themselves with the first workout', () => {
  const back = addDays(START, 40);
  beforeEach(async () => {
    await train(START, 'upper-a');
    await train(addDays(START, 5), 'lower-a');
  });

  it('until then the Cut goes on and Get ready says what comes; then the Cut waits for 3 weeks', async () => {
    at(back, '08:00');
    expect((await steer(back)).label).toBe('Cut, week 6 of 8');
    expect((await steer(back)).easy).toMatchObject({ pending: true, week: 1, weeks: 3, step: 1 });
    expect((await trainOverview())!.phase).toBe('Re-entry, week 1 of 3');
    await train(back, 'upper-b');
    const st = await steer(back);
    expect(st.label).toBe('Re-entry, week 1 of 3');
    expect(st.easy).toMatchObject({ pending: false, step: 1 });
    await train(addDays(back, 7), 'lower-b');
    expect((await steer(addDays(back, 7))).training).toEqual({ type: 'reentry', step: 2 });
    await train(addDays(back, 14), 'upper-a');
    expect((await steer(addDays(back, 14))).training).toEqual({ type: 'reentry', step: 3 });
    await train(addDays(back, 20), 'lower-a');
    // The Cut goes on where it was, without a question.
    expect((await steer(addDays(back, 21))).label).toBe('Cut, week 6 of 8');
  });

  it('thrown away again: they haven’t begun', async () => {
    at(back);
    const s = await planSession(template('upper-b')!, 'full');
    await startSession(s);
    expect((await steer(back)).label).toBe('Re-entry, week 1 of 3');
    await discardSession(s);
    expect((await steer(back)).label).toBe('Cut, week 6 of 8');
    expect(await kinds()).toEqual(['cut']);
  });

  it('one more, before they begin and while they run, and Undo', async () => {
    at(back);
    const r = (await oneMoreEasyWeek(back))!;
    expect(r.text).toBe('One more easy week, so 4 in total.');
    expect((await steer(back)).easy).toMatchObject({ weeks: 4, steps: [1, 1, 2, 3] });
    await r.undo();
    expect((await steer(back)).easy).toMatchObject({ weeks: 3 });
    await train(back, 'upper-b');
    await train(addDays(back, 7), 'lower-b');
    const again = (await oneMoreEasyWeek(addDays(back, 8)))!;
    expect((await steer(addDays(back, 8))).easy).toMatchObject({ week: 2, weeks: 4, steps: [1, 2, 2, 3] });
    await train(addDays(back, 14), 'upper-a');
    expect((await steer(addDays(back, 14))).training).toEqual({ type: 'reentry', step: 2 });
    await again.undo();
    expect((await steer(addDays(back, 14))).training).toEqual({ type: 'reentry', step: 3 });
  });

  it('skipped, before they begin and while they run', async () => {
    at(back);
    expect((await skipEasyWeeks(back))!.text).toBe('No easy weeks this time.');
    expect((await steer(back)).easy).toBeUndefined();
    await train(back, 'upper-b');
    expect((await steer(back)).label).toBe('Cut, week 6 of 8');
    expect(await kinds()).toEqual(['cut']);
    // Another break: asked anew.
    expect((await steer(addDays(back, 30))).easy).toMatchObject({ pending: true, weeks: 3 });
    await train(addDays(back, 30), 'lower-b');
    const next = addDays(back, 32);
    at(next);
    const r = (await skipEasyWeeks(next))!;
    expect(r.text).toBe('Cut from today, without easy weeks.');
    expect((await steer(next)).label).toMatch(/^Cut, week/);
    await r.undo();
    expect((await steer(next)).label).toBe('Re-entry, week 1 of 3');
  });

  it('stopped again in the middle: the table starts over by the days since the last workout', async () => {
    await train(back, 'upper-b');
    await train(addDays(back, 7), 'lower-b');
    // Two weeks of vacation with a band workout: that still counts as a break for the barbell.
    await db.sessions.put({ id: 'band', day: addDays(back, 14), status: 'done', lightOnly: true, items: [], startedAt: 0, touchedAt: 0 } as never);
    const again = addDays(back, 21);
    expect((await steer(again)).easy).toMatchObject({ pending: true, week: 1, steps: [2, 3] });
    await train(again, 'upper-a');
    expect((await steer(again)).training).toEqual({ type: 'reentry', step: 2 });
    expect((await steer(again)).label).toBe('Re-entry, week 1 of 2');
  });

  it('a Cut chosen while they run waits for tomorrow, as always', async () => {
    await train(back, 'upper-b');
    await changePhase({ type: 'maintain', weeks: 2 }, back);
    expect((await steer(back)).label).toBe('Re-entry, week 1 of 3');
    expect((await steer(addDays(back, 1))).label).toBe('Maintain, week 1 of 2');
  });
});

describe('sore (§5.6)', () => {
  const back = addDays(START, 40);

  it('“Very” twice in one easy week: the same week once more is offered, once', async () => {
    await train(START, 'upper-a');
    await train(back, 'upper-b');
    const offer = async (day: string) => (at(day), (await trainOverview())!.sameWeek);
    await logVerySore('lower-b', addDays(back, 1));
    // Looking twice on the same day is one time.
    await logVerySore('lower-b', addDays(back, 1));
    expect(await offer(addDays(back, 1))).toBeUndefined();
    await logVerySore('lower-b', addDays(back, 2));
    const key = await offer(addDays(back, 2));
    expect(key).toBeTruthy();
    await oneMoreEasyWeek(addDays(back, 2));
    await sameWeekAsked(key!);
    expect(await offer(addDays(back, 3))).toBeUndefined();
    expect((await steer(addDays(back, 7))).easy).toMatchObject({ week: 2, weeks: 4 });
    expect((await steer(addDays(back, 7))).easy!.step).toBe(1);
  });

  it('outside the easy weeks nothing of that is offered', async () => {
    await train(START, 'upper-a');
    await logVerySore('lower-a', addDays(START, 1));
    await logVerySore('lower-a', addDays(START, 2));
    at(addDays(START, 2));
    expect((await trainOverview())!.sameWeek).toBeUndefined();
  });

  it('“Not today” leaves the workout next in line, tomorrow', async () => {
    await train(START, 'upper-a');
    const day = addDays(START, 1);
    at(day);
    expect((await trainOverview())!.next.id).toBe('lower-a');
    expect((await trainOverview())!.workout).toBe('open');
    await logVerySore('lower-a', day);
    await setMeta('restDay', day);
    expect((await trainOverview())!.workout).not.toBe('open');
    at(addDays(START, 2));
    expect((await trainOverview())!.next.id).toBe('lower-a');
    expect((await trainOverview())!.workout).toBe('open');
  });

  it('a lighter day never lowers the level, and is no failed session', async () => {
    await train(START, 'upper-a', 2);
    const second = await train(addDays(START, 4), 'upper-a', 2);
    const sore = await train(addDays(START, 8), 'upper-a', 0, 'very');
    expect(heavy(sore)).toBeLessThanOrEqual(heavy(second) * 0.85);
    at(addDays(START, 12));
    const next = await planSession(template('upper-a')!, 'full');
    expect(heavy(next)).toBeGreaterThanOrEqual(heavy(second));
    expect(next.items[0].reason).not.toMatch(/fewer|below|lighter/i);
  });
});
