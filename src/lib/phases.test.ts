import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { presetGym } from '../engine/gym';
import { db, setMeta } from './db';
import { allPauses, allPhases, answerEnd, answerGap, changePhase, endPause, endQuestionNow, ensurePhases, gapNow, insertPhase, planOf, startPause, startPhases, steer, updatePhase, usedToday } from './phases';
import { addEntry } from './food';
import { defaultSettings, saveGym, saveSettings } from './training';
import { endQuestion } from '../engine/phases';

const START = '2027-01-04';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await saveGym(presetGym(), true);
  await saveSettings({ ...defaultSettings(START), reentryStart: START, returnDay: START, reentryWeeks: 3 });
  await workout(START);
});

const workout = (day: string, more: object = {}) => db.sessions.put({ id: `s-${day}`, day, status: 'done', startedAt: 0, items: [], ...more } as never);

describe('§2 phases in storage', () => {
  it('Stage 2 settings become a Re-entry and the suggested plan, once', async () => {
    await ensurePhases(START);
    await ensurePhases(START);
    const st = await steer('2027-01-12');
    expect(st.label).toBe('Re-entry · week 2 of 3');
    expect(st.training).toEqual({ type: 'reentry', week: 2, weeks: 3 });
    expect(planOf(st.phases).map((p) => [p.type, p.weeks, p.proposal])).toEqual([
      ['cut', 8, true],
      ['maintain', 2, true],
    ]);
  });

  it('a finished Re-entry and a Cut in the old eating settings become a running Cut', async () => {
    await setMeta('eating', { mode: 'cut', proteinPerKg: 2 });
    await ensurePhases('2027-02-15');
    const st = await steer('2027-02-15');
    // Re-entry ended on 25 Jan, so the Cut (8 weeks, the default) is in its 4th week.
    expect(st.label).toBe('Cut · week 4 of 8');
    expect(st.now?.phase.proteinPerKg).toBe(2);
  });

  it('changing phase starts today when nothing depends on the old one, and ends the old one', async () => {
    await ensurePhases(START);
    const from = await changePhase({ type: 'cut', weeks: 6, why: 'summer' }, '2027-01-10');
    expect(from).toBe('2027-01-10');
    const st = await steer('2027-01-10');
    expect(st.label).toBe('Cut · week 1 of 6');
    const re = st.phases.find((p) => p.type === 'reentry')!;
    expect(re.end).toBe('2027-01-10');
    const changes = await db.changes.toArray();
    expect(changes.some((c) => (c as unknown as { kind: string }).kind === 'phase')).toBe(true);
  });

  it('an inserted phase holds the Cut, then hands back with the same week', async () => {
    await ensurePhases(START);
    await changePhase({ type: 'cut', weeks: 8 }, '2027-02-01');
    // Week 3 of the Cut: two weeks at maintenance in between.
    await insertPhase('maintain', 2, '2027-02-15');
    expect((await steer('2027-02-20')).label).toBe('Maintain · week 1 of 2');
    // Back in the Cut afterwards, where it was: week 3.
    expect((await steer('2027-03-01')).label).toBe('Cut · week 3 of 8');
  });

  it('a vacation holds the phase; back home it carries on with the same week', async () => {
    await ensurePhases(START);
    await changePhase({ type: 'cut', weeks: 8 }, '2027-02-01');
    await workout('2027-02-08');
    await startPause('vacation', { until: '2027-02-19', level: 'meals' }, '2027-02-12');
    const away = await steer('2027-02-15');
    expect(away.label).toBe('Paused · away until 19 Feb');
    const back = await endPause('2027-02-20');
    // 11 days in the Cut before, so the 12th day: week 2. No sessions at all, so no Re-entry.
    expect(back?.text).toBe('Week 2 of your Cut continues.');
    expect((await steer('2027-02-20')).label).toBe('Cut · week 2 of 8');
    expect((await allPauses())[0].end).toBe('2027-02-20');
  });

  it('after 28+ days without real weights, back home starts with easier weeks', async () => {
    await ensurePhases(START);
    await changePhase({ type: 'cut', weeks: 8 }, '2027-02-01');
    await db.sessions.put({ id: 's1', day: '2027-02-02', status: 'done', items: [], phase: 'Cut', startedAt: 0, touchedAt: 0 } as never);
    await startPause('vacation', { until: '2027-03-10' }, '2027-02-05');
    const back = await endPause('2027-03-12');
    expect(back?.reentryWeeks).toBeGreaterThan(0);
    expect(back?.text).toMatch(/easier week.* first, then week 1 of your Cut\./);
    expect((await steer('2027-03-12')).now?.phase.type).toBe('reentry');
  });

  it('the end question: moving on starts the planned next phase', async () => {
    await ensurePhases(START);
    const ph = await allPhases();
    const cut = planOf(ph)[0];
    await changePhase({ type: 'cut', plannedId: cut.id }, '2027-01-25');
    const day = '2027-03-21';
    const st = await steer(day);
    const q = endQuestion(st.phases, st.pauses, day)!;
    expect(q.reason).toBe('end');
    await answerEnd('next', q, day);
    expect((await steer(day)).label).toBe('Maintain · week 1 of 2');
  });
});

describe('§5.4 a return’s easier weeks count from the first workout', () => {
  const later = '2027-02-01';
  beforeEach(() => db.sessions.clear());
  it('set up, then four weeks without training: still week 1, and no question about what comes next', async () => {
    await startPhases(3, START);
    expect((await steer(later)).label).toBe('Re-entry · week 1 of 3');
    expect((await steer(later)).training).toEqual({ type: 'reentry', week: 1, weeks: 3 });
    expect(await endQuestionNow(later)).toBeUndefined();
  });
  it('from the first workout on, three full weeks', async () => {
    await startPhases(3, START);
    await workout('2027-01-20', { lightOnly: true });
    await workout('2027-01-21', { status: 'discarded' });
    await workout(later, { status: 'active' });
    expect((await steer(later)).label).toBe('Re-entry · week 1 of 3');
    expect((await steer('2027-02-08')).label).toBe('Re-entry · week 2 of 3');
    expect(await endQuestionNow('2027-02-20')).toBeUndefined();
    expect((await endQuestionNow('2027-02-21'))?.reason).toBe('end');
  });
  it('“Not logging” doesn’t use them up either', async () => {
    await startPhases(3, START);
    await db.weighIns.put({ id: 'w', day: START, at: 0, kg: 85 } as never);
    await answerGap('not-logging', (await gapNow(later))!, later);
    expect((await steer(later)).label).toBe('Re-entry · week 1 of 3');
  });
  it('never writes the first workout into the phase', async () => {
    await startPhases(3, START);
    await workout(later);
    const p = (await steer(later)).now!.phase;
    expect(p.firstWorkout).toBe(later);
    await updatePhase(p.id, { why: 'back' });
    await changePhase({ type: 'maintain' }, '2027-02-10');
    for (const row of await db.phases.toArray()) expect(row).not.toHaveProperty('firstWorkout');
  });
});

describe('§6.7 if I simply disappear', () => {
  it('asks after 5 days without an entry; Away files it as a pause', async () => {
    await ensurePhases(START);
    await db.weighIns.put({ id: 'w1', day: '2027-01-20', kg: 90, at: 0 } as never);
    expect(await gapNow('2027-01-24')).toBeUndefined();
    const gap = await gapNow('2027-01-27');
    expect(gap?.days).toBe(6);
    await answerGap('away', gap!, '2027-01-27');
    const p = (await allPauses())[0];
    expect(p).toMatchObject({ kind: 'vacation', start: gap!.from, end: '2027-01-27', filed: true });
    expect(await gapNow('2027-01-27')).toBeUndefined();
  });
});

describe('§6.2 a planned meal isn’t a logged one', () => {
  const dinner = { meal: 'dinner', kind: 'food' as const, name: 'Chili', kcal: 700, planned: true };
  it('dinners planned for the week don’t hide that I stopped logging', async () => {
    await ensurePhases(START);
    await db.weighIns.put({ id: 'w', day: '2027-01-20', at: 0, kg: 85 } as never);
    for (const day of ['2027-01-23', '2027-01-25', '2027-01-27']) await addEntry({ day, ...dinner });
    expect((await gapNow('2027-01-27'))?.days).toBe(6);
    await addEntry({ day: '2027-01-26', ...dinner, planned: undefined });
    expect(await gapNow('2027-01-27')).toBeUndefined();
  });
  it('a new phase still starts today when tonight’s dinner is only planned', async () => {
    await ensurePhases(START);
    await addEntry({ day: '2027-01-12', ...dinner });
    expect(await usedToday('2027-01-12')).toBe(false);
    await addEntry({ day: '2027-01-12', ...dinner, planned: undefined });
    expect(await usedToday('2027-01-12')).toBe(true);
  });
});

describe('§6.7 a filed gap holds the phase', () => {
  it('Away: the gap days stop counting for the Cut', async () => {
    await ensurePhases(START);
    await changePhase({ type: 'cut', weeks: 8 }, '2027-02-01');
    await db.weighIns.put({ id: 'w1', day: '2027-02-15', kg: 90, at: 0 } as never);
    // Mon 22 Feb is day 22 of the Cut: week 4. Six empty days (16th to 21st) filed as away.
    expect((await steer('2027-02-22')).label).toBe('Cut · week 4 of 8');
    const gap = (await gapNow('2027-02-22'))!;
    await answerGap('away', gap, '2027-02-22');
    expect((await steer('2027-02-22')).label).toBe('Cut · week 3 of 8');
  });
});
