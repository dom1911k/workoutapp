import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { presetGym } from '../engine/gym';
import { template } from '../engine/programme';
import { DEFAULT_SET_PACE_S, SIZE_MINUTES } from '../engine/tuning';
import { db } from './db';
import { addSet, answerReserve, current, finishSession, logSet, minutesOf, newJustDone, nextPrescription, order, outgrown, paceNow, planSession, restAfter, setsOf, startSession, startTestAt, undoLast, type SessionRow } from './session';
import { ensurePhases, startPhases } from './phases';
import { answerOutgrown, changedNow, chooseForGood, defaultSettings, defaultsSeen, gymIsRight, gymToCheck, historyFor, saveGym, saveOldRecord, saveSettings, setNoRecord, setSlow } from './training';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await saveGym(presetGym(), true);
  await saveSettings({ ...defaultSettings('2027-01-04'), reentryStart: '2027-01-04', returnDay: '2027-01-04' });
  // Stage 3: the Re-entry lives in the phases, made from the settings the way the app does it.
  await ensurePhases('2027-01-04');
});

/** Without easy weeks: the Cut starts right away. */
const noEasyWeeks = async () => {
  await db.phases.clear();
  await startPhases([], '2027-01-04');
};

async function doAll(s: SessionRow, answer: (kind: string, w?: number) => number | undefined) {
  for (let guard = 0; guard < 80; guard++) {
    const sets = await setsOf(s.id);
    const x = current(s, sets);
    if (!x) return s;
    const r = await logSet(s, x, { weight: x.set.weight, band: x.set.band, reps: x.set.reps, reserve: x.set.ask ? undefined : undefined });
    s = r.session;
    if (x.set.ask) s = (await answerReserve(s, r.row, answer(x.set.kind, x.set.weight) ?? 3)).session;
  }
  throw new Error('never finished');
}

describe('easy week 1 (§5.3, §5.4, 31 December 2026)', () => {
  beforeEach(() => void vi.setSystemTime(new Date('2027-01-04T18:00:00')));
  afterEach(() => void vi.useRealTimers());

  it('the sets to find the weight are the workout: 3 for the bench, one of each light exercise', async () => {
    let s = await planSession(template('upper-a')!, 'full');
    expect(s.items[0]).toMatchObject({ exerciseId: 'bench', mode: 'calibrate', finding: { step: 1, most: 3 } });
    await startSession(s);
    s = await doAll(s, (kind) => (kind === 'calibration' ? 10 : 5));
    const sets = await setsOf(s.id);
    expect(sets.filter((x) => x.exerciseId === 'bench').map((x) => [x.kind, x.weight])).toEqual([['calibration', 12.5], ['calibration', 15], ['calibration', 17.5]]);
    expect(sets.filter((x) => x.kind !== 'warmup').length).toBeLessThanOrEqual(10);
    expect(sets.filter((x) => x.exerciseId === 'seated-db-press')).toHaveLength(1);
    const done = await finishSession(s);
    expect(done.easy).toBe(1);
    // The next one stays there: easy is no reason to go up.
    vi.setSystemTime(new Date('2027-01-08T18:00:00'));
    const next = (await planSession(template('upper-a')!, 'full')).items[0];
    expect(next.sets.find((x) => x.kind === 'calibration')!.weight).toBe(17.5);
    expect(next.reason).toBe('Finding the weight: on from 17.5 kg, easy on purpose.');
  });

  it('5–9 left: the same weight again, and with 4 left the rest of the lift is a step lighter', async () => {
    const s = await planSession(template('upper-a')!, 'full');
    await startSession(s);
    const r = await logSet(s, current(s, [])!, { weight: 20, reps: 8 });
    expect((await answerReserve(r.session, r.row, 5)).session.items[0].sets.slice(1).map((x) => x.weight)).toEqual([20]);
    expect((await answerReserve(r.session, r.row, 4)).session.items[0].sets.slice(1).every((x) => x.weight === 17.5)).toBe(true);
  });

  it('about half as long as a normal workout, and that’s what it comes to', async () => {
    let easy = 0;
    for (const id of ['upper-a', 'lower-a', 'upper-b', 'lower-b']) easy += minutesOf(await planSession(template(id)!, 'full'), [], await paceNow());
    await noEasyWeeks();
    let full = 0;
    for (const id of ['upper-a', 'lower-a', 'upper-b', 'lower-b']) full += minutesOf(await planSession(template(id)!, 'full'), [], await paceNow());
    // 64 minutes a week instead of about 180. Here the full week still has the test sets of a first one.
    expect(easy).toBeLessThanOrEqual(75);
    expect(easy).toBeGreaterThanOrEqual(55);
    expect(easy / full).toBeLessThanOrEqual(0.55);
  });

  it('very sore, lighter today: one set of everything, and the next workout doesn’t count it', async () => {
    await noEasyWeeks();
    let s = await planSession(template('upper-a')!, 'full');
    await startSession(s);
    s = await doAll(s, (kind, w) => (kind === 'calibration' ? ((w ?? 0) >= 32.5 ? 4 : 10) : 2));
    await finishSession(s);
    const before = (await setsOf(s.id)).filter((x) => x.exerciseId === 'bench' && x.kind === 'heavy')[0].weight!;
    vi.setSystemTime(new Date('2027-01-08T18:00:00'));
    let sore = await planSession(template('upper-a')!, 'full', undefined, false, 'very');
    for (const i of sore.items) expect(i.sets.filter((x) => x.kind !== 'warmup'), i.name).toHaveLength(1);
    expect(sore.items[0].sets.at(-1)!.weight).toBeLessThanOrEqual(before * 0.85);
    await startSession(sore);
    sore = await doAll(sore, () => 5);
    await finishSession(sore);
    vi.setSystemTime(new Date('2027-01-12T18:00:00'));
    const next = (await planSession(template('upper-a')!, 'full')).items[0].sets.find((x) => x.kind === 'heavy')!;
    expect(next.weight).toBeGreaterThanOrEqual(before);
  });

  it('a bit sore: nothing goes up today', async () => {
    await noEasyWeeks();
    let s = await planSession(template('upper-a')!, 'full');
    await startSession(s);
    s = await doAll(s, (kind, w) => (kind === 'calibration' ? ((w ?? 0) >= 32.5 ? 4 : 10) : 5));
    await finishSession(s);
    vi.setSystemTime(new Date('2027-01-08T18:00:00'));
    const last = (await setsOf(s.id)).filter((x) => x.kind !== 'warmup' && x.kind !== 'calibration');
    const up = await planSession(template('upper-a')!, 'full');
    const same = await planSession(template('upper-a')!, 'full', undefined, false, 'bit');
    const total = (x: SessionRow) => x.items.flatMap((i) => i.sets).filter((p) => p.kind !== 'warmup').reduce((n, p) => n + (p.weight ?? 0) * p.reps, 0);
    expect(total(up)).toBeGreaterThan(total(same));
    for (const i of same.items) {
      const was = Math.max(...last.filter((x) => x.itemKey.includes(i.exerciseId)).map((x) => x.weight ?? 0));
      for (const p of i.sets) if (p.weight !== undefined) expect(p.weight, i.name).toBeLessThanOrEqual(was);
    }
  });
});

describe('a whole first session (Upper A)', () => {
  beforeEach(noEasyWeeks);

  it('calibrates the bench, saves every set, and the next time builds on it', async () => {
    vi.setSystemTime(new Date('2027-01-04T18:00:00'));
    let s = await planSession(template('upper-a')!, 'full');
    await startSession(s);
    const bench = s.items[0];
    expect(bench.exerciseId).toBe('bench');
    expect(bench.mode).toBe('calibrate');
    expect(bench.safety).toBe(true);

    // Calibration: easy until 32.5 kg, then 4 left.
    s = await doAll(s, (kind, w) => (kind === 'calibration' ? ((w ?? 0) >= 32.5 ? 4 : 10) : 4));
    const sets = await setsOf(s.id);
    const benchSets = sets.filter((x) => x.exerciseId === 'bench');
    expect(benchSets.filter((x) => x.kind === 'calibration').map((x) => x.weight)).toEqual([12.5, 17.5, 22.5, 27.5, 32.5]);
    expect(benchSets.filter((x) => x.kind === 'heavy' || x.kind === 'lighter')).toHaveLength(3);
    const done = await finishSession(s);
    expect(done.status).toBe('done');

    // Next Upper A, four days later: on from there.
    vi.setSystemTime(new Date('2027-01-08T18:00:00'));
    const h = await historyFor('bench');
    expect(h).toHaveLength(1);
    const next = await planSession(template('upper-a')!, 'full');
    expect(next.items[0].mode).toBe('normal');
    expect(next.items[0].sets.filter((x) => x.kind === 'heavy')[0].weight).toBeGreaterThanOrEqual(32.5);
    vi.useRealTimers();
  });

  it('a superset alternates and rests after the pair', async () => {
    vi.setSystemTime(new Date('2027-01-04T18:00:00'));
    const s = await planSession(template('upper-a')!, 'full');
    const seq = order(s, []);
    const pairBlock = s.items.filter((i) => i.block === 2);
    expect(pairBlock).toHaveLength(2);
    const pairSeq = seq.filter((x) => x.item.block === 2 && x.set.kind !== 'warmup').map((x) => x.item.key);
    expect(pairSeq[0]).toBe(pairBlock[0].key);
    expect(pairSeq[1]).toBe(pairBlock[1].key);
    expect(pairSeq[2]).toBe(pairBlock[0].key);
    const first = seq.find((x) => x.item.key === pairBlock[0].key && x.set.kind !== 'warmup')!;
    expect(restAfter(s, [], first)).toBe(0);
    const second = seq.find((x) => x.item.key === pairBlock[1].key && x.set.kind !== 'warmup')!;
    expect(restAfter(s, [], second)).toBe(90);
    vi.useRealTimers();
  });

  it('Short keeps the main lift and one pair; Minimum the main lift', async () => {
    vi.setSystemTime(new Date('2027-01-04T18:00:00'));
    const s = await planSession(template('upper-a')!, 'short');
    const keys = new Set(order(s, []).map((x) => x.item.exerciseId));
    expect(keys.has('bench')).toBe(true);
    expect(keys.size).toBe(3);
    const m = await planSession(template('upper-a')!, 'minimum');
    expect(new Set(order(m, []).map((x) => x.item.exerciseId))).toEqual(new Set(['bench']));
    vi.useRealTimers();
  });

  it('§5.7 the time promised before the workout is what it comes to, test sets included', async () => {
    const real = (rows: { kind: string; role: string }[]) =>
      rows.reduce((s, x) => s + (x.kind === 'warmup' ? DEFAULT_SET_PACE_S.main * 0.4 : x.kind === 'calibration' ? DEFAULT_SET_PACE_S.test : x.role === 'accessory' ? DEFAULT_SET_PACE_S.accessory : DEFAULT_SET_PACE_S.main), 0) / 60;
    let at = new Date('2027-01-04T18:00:00').getTime();
    for (const [n, id] of ['upper-a', 'lower-a', 'upper-b', 'lower-b', 'upper-a', 'lower-a', 'upper-b', 'lower-b'].entries()) {
      vi.setSystemTime(at);
      let s = await planSession(template(id)!, 'full');
      await startSession(s);
      const promised = minutesOf(s, [], await paceNow());
      expect(promised).toBeGreaterThanOrEqual(SIZE_MINUTES.full[0] - 5);
      // The first time without easy weeks, all the test sets come on top.
      expect(promised).toBeLessThanOrEqual(SIZE_MINUTES.full[1] + (n < 4 ? 20 : 5));
      // After the first set: that one less, not half of it gone.
      const first = await logSet(s, current(s, [])!, { weight: current(s, [])!.set.weight, reps: 8 });
      s = first.session;
      expect(minutesOf(s, await setsOf(s.id), await paceNow())).toBeGreaterThanOrEqual(promised - 6);
      if (current(s, await setsOf(s.id)) === undefined || first.row.kind === 'calibration') s = (await answerReserve(s, first.row, 5)).session;
      s = await doAll(s, (kind, w) => (kind === 'calibration' ? ((w ?? 0) >= 32.5 ? 4 : 5) : 3));
      const rows = await setsOf(s.id);
      expect(minutesOf(s, rows, await paceNow())).toBe(0);
      expect(Math.abs(real(rows) - promised)).toBeLessThanOrEqual(6);
      await finishSession(s);
      at += 2 * 24 * 3600_000;
    }
    vi.useRealTimers();
  });

  it('§4 a new exercise is asked about once, after its last set', async () => {
    vi.setSystemTime(new Date('2027-01-04T18:00:00'));
    let s = await planSession(template('upper-a')!, 'full');
    await startSession(s);
    const asked: string[] = [];
    for (let n = 0; n < 80; n++) {
      const x = current(s, await setsOf(s.id));
      if (!x) break;
      const r = await logSet(s, x, { weight: x.set.weight, band: x.set.band, reps: x.set.reps });
      s = r.session;
      // Between two test sets, before the answer: not yet.
      if (x.set.kind === 'calibration') expect(newJustDone(s, await setsOf(s.id))).toBeUndefined();
      if (x.set.ask) s = (await answerReserve(s, r.row, 4)).session;
      const item = newJustDone(s, await setsOf(s.id));
      if (item) asked.push(item.exerciseId);
    }
    expect(asked.slice().sort()).toEqual(s.items.map((i) => i.exerciseId).sort());
    // One more set of the last one, and it isn't over yet.
    s = await addSet(s, s.items[s.items.length - 1].key);
    expect(newJustDone(s, await setsOf(s.id))).toBeUndefined();
    await finishSession(s);
    // Without an answer it's Fine, and next time it isn't new any more.
    vi.setSystemTime(new Date('2027-01-08T18:00:00'));
    expect((await planSession(template('upper-a')!, 'full')).items.some((i) => i.askPref)).toBe(false);
    vi.useRealTimers();
  });

  it('undo takes the set back, and what it changed in the plan', async () => {
    vi.setSystemTime(new Date('2027-01-04T18:00:00'));
    let s = await planSession(template('upper-a')!, 'full');
    await startSession(s);
    const x = current(s, [])!;
    const r = await logSet(s, x, { weight: 12.5, reps: 8 });
    s = (await answerReserve(r.session, r.row, 5)).session;
    expect(s.items[0].sets.length).toBe(2); // the next calibration set was added
    s = (await undoLast(s))!;
    expect(await setsOf(s.id)).toHaveLength(0);
    expect(s.items[0].sets.length).toBe(1);
    vi.useRealTimers();
  });

  it('a set is saved the moment it is tapped', async () => {
    vi.setSystemTime(new Date('2027-01-04T18:00:00'));
    const s = await planSession(template('upper-a')!, 'full');
    await startSession(s);
    await logSet(s, current(s, [])!, { weight: 12.5, reps: 8 });
    expect(await db.sets.count()).toBe(1);
    vi.useRealTimers();
  });
});

const plan = async (t: string) => planSession(template(t)!, 'full');

describe('finding the first weight (§5.3, 30 December 2026)', () => {
  beforeEach(noEasyWeeks);
  beforeEach(() => void vi.setSystemTime(new Date('2027-01-04T18:00:00')));
  afterEach(() => void vi.useRealTimers());

  it('60 seconds after an easy test set, the long rest once the weight is found', async () => {
    let s = await plan('upper-a');
    await startSession(s);
    const x = current(s, [])!;
    const r = await logSet(s, x, { weight: 12.5, reps: 8 });
    // Not answered yet: the lift isn't over, and the rest is the short one.
    expect(current(r.session, [r.row])!.item.exerciseId).toBe('bench');
    expect(restAfter(r.session, [r.row], x)).toBe(60);
    // 5–9 left: one step. 10+ left: two.
    expect((await answerReserve(r.session, r.row, 5)).session.items[0].sets[1].weight).toBe(15);
    const easy = await answerReserve(r.session, r.row, 10);
    expect(easy.session.items[0].sets[1].weight).toBe(17.5);
    expect(easy.session.items[0].sets).toHaveLength(2);
    // The answer changed to 3: found, so the rest before the first real set is the long one.
    s = (await answerReserve(easy.session, { ...r.row, reserve: 10 }, 3)).session;
    const sets = await setsOf(s.id);
    expect(s.items[0].sets.slice(1).map((p) => p.kind)).toEqual(['heavy', 'lighter', 'lighter']);
    expect(restAfter(s, sets, x)).toBe(150);
  });

  it('never answering ends the test sets, and next time starts with the same weight', async () => {
    let s = await planSession(template('upper-a')!, 'full');
    await startSession(s);
    let n = 0;
    for (; n < 60; n++) {
      const x = current(s, await setsOf(s.id));
      if (!x) break;
      s = (await logSet(s, x, { weight: x.set.weight, band: x.set.band, reps: x.set.reps })).session;
    }
    expect(n).toBeLessThan(30);
    const bench = (await setsOf(s.id)).filter((r) => r.exerciseId === 'bench');
    expect(bench.map((r) => r.weight)).toEqual([12.5, 12.5]);
    await finishSession(s);
    const next = (await planSession(template('upper-a')!, 'full')).items[0];
    expect(next.mode).toBe('calibrate');
    expect(next.sets.at(-1)!.weight).toBe(12.5);
    expect(next.reason).toBe('Not found yet. 12.5 kg again, and this time say how many more you had.');
  });

  it('asks once: an old record or "I don’t know" ends the question', async () => {
    expect((await plan('upper-a')).items[0].askFirst).toBe(true);
    await setNoRecord('bench');
    expect((await plan('upper-a')).items[0].askFirst).toBeUndefined();
    await saveOldRecord('squat', 100, 5);
    const squat = (await plan('lower-a')).items[0];
    expect(squat.askFirst).toBeUndefined();
    // Well below the old best, but far from the empty bar.
    expect(squat.sets.find((x) => x.kind === 'calibration')!.weight).toBeGreaterThan(30);
    expect((await db.pastRecords.toArray())[0]).toMatchObject({ when: 'Before Rack', exact: false });
  });

  it('"What would you manage for 8, easily?" starts the test sets there', async () => {
    let s = await plan('upper-a');
    await startSession(s);
    s = await startTestAt(s, s.items[0], 41);
    expect(s.items[0].sets.at(-1)).toMatchObject({ kind: 'calibration', weight: 40, reps: 8 });
    expect(s.items[0].sets.slice(0, -1).every((x) => x.kind === 'warmup' && x.weight! < 40)).toBe(true);
    expect(s.items[0].askFirst).toBeUndefined();
  });
});

describe('light dumbbells (§5.2, §5.4, 30 December 2026)', () => {
  beforeEach(noEasyWeeks);
  beforeEach(() => void vi.setSystemTime(new Date('2027-01-04T18:00:00')));
  afterEach(() => void vi.useRealTimers());

  /** One workout where every curl set is `reps` with 12 kg and this many left. */
  async function curls(reps: number, left: number) {
    let s = await plan('upper-b');
    await startSession(s);
    const notes: string[] = [];
    for (let k = 0; k < 80; k++) {
      const x = current(s, await setsOf(s.id));
      if (!x) break;
      const curl = x.item.exerciseId === 'db-curl';
      const r = await logSet(s, x, { weight: curl ? 12 : x.set.weight, band: x.set.band, reps: curl ? reps : x.set.reps });
      const a = await answerReserve(r.session, r.row, curl ? left : 3);
      s = a.session;
      if (curl && a.note) notes.push(a.note);
    }
    return { s: await finishSession(s), notes };
  }

  it('after the last set there is no next set: it says what happens next time', async () => {
    const { notes } = await curls(12, 5);
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.at(-1)).not.toMatch(/next set/i);
    expect(notes.at(-1)).toMatch(/next time/i);
  });

  it('25 reps with 12 kg and 2 left: asked once, and slower starts again at 12', async () => {
    const { s } = await curls(25, 2);
    const item = s.items.find((i) => i.exerciseId === 'db-curl')!;
    expect(await outgrown(s, item)).toMatchObject({ words: '12 kg', slow: true });
    await answerOutgrown('db-curl');
    expect(await outgrown(s, item)).toBeUndefined();
    await setSlow('db-curl', true);
    vi.setSystemTime(new Date('2027-01-08T18:00:00'));
    const next = (await nextPrescription('db-curl', 'accessory'))!;
    expect(next.sets.map((x) => [x.weight, x.reps])).toEqual([[12, 12], [12, 12], ...(next.sets.length > 2 ? [[12, 12]] : [])]);
    expect((await plan('upper-b')).items.find((i) => i.exerciseId === 'db-curl')!.slow).toBe(true);
  });

  it('a gym saved with the old preset: asked to check it, never changed; then what that changes, once', async () => {
    const old = { ...presetGym(), dumbbells: { kind: 'adjustable' as const, min: 2, max: 24, step: 2 } };
    await saveGym(old, true);
    expect((await gymToCheck())?.dumbbells).toEqual(old.dumbbells);
    expect(await changedNow()).toEqual([]);
    await saveGym(presetGym(), true);
    await gymIsRight();
    expect(await gymToCheck()).toBeUndefined();
    expect((await changedNow()).map((c) => c.session)).toEqual(['Upper A', 'Upper B', 'Lower B']);
    await chooseForGood({ 'upper-a/hpull': 'db-row' });
    expect((await changedNow()).map((c) => c.session)).toEqual(['Upper B', 'Lower B']);
    expect((await plan('upper-a')).items[1].exerciseId).toBe('db-row');
    await defaultsSeen();
    expect(await changedNow()).toEqual([]);
  });
});
