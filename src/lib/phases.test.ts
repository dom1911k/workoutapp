import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { presetGym } from '../engine/gym';
import { db, setMeta } from './db';
import { allPauses, allPhases, answerEnd, answerGap, cancelBooked, changePhase, endPause, endQuestionNow, ensurePhases, gapNow, insertPhase, planOf, startPause, startPhases, steer, updatePhase, usedToday } from './phases';
import { addEntry } from './food';
import { defaultSettings, saveGym, saveSettings } from './training';
import { endQuestion, type EndQuestion, type Phase } from '../engine/phases';
import { active } from '../engine/goals';
import { allGoals, ensureGoals } from './goals';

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
    expect(st.label).toBe('Re-entry, week 2 of 3');
    expect(st.training).toEqual({ type: 'reentry', step: 2 });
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
    expect(st.label).toBe('Cut, week 4 of 8');
    expect(st.now?.phase.proteinPerKg).toBe(2);
  });

  it('changing phase starts today when nothing depends on the old one, and ends the old one', async () => {
    await ensurePhases(START);
    const from = await changePhase({ type: 'cut', weeks: 6, why: 'summer' }, '2027-01-10');
    expect(from).toBe('2027-01-10');
    const st = await steer('2027-01-10');
    expect(st.label).toBe('Cut, week 1 of 6');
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
    expect((await steer('2027-02-20')).label).toBe('Maintain, week 1 of 2');
    // Back in the Cut afterwards, where it was: week 3.
    expect((await steer('2027-03-01')).label).toBe('Cut, week 3 of 8');
  });

  it('a vacation holds the phase; back home it carries on with the same week', async () => {
    await ensurePhases(START);
    await changePhase({ type: 'cut', weeks: 8 }, '2027-02-01');
    await workout('2027-02-11');
    await startPause('vacation', { until: '2027-02-19', level: 'meals' }, '2027-02-12');
    const away = await steer('2027-02-15');
    expect(away.label).toBe('Paused, away until 19 Feb');
    const back = await endPause('2027-02-20');
    // 11 days in the Cut before, so the 12th day: week 2. The last workout was 9 days ago, so no easy week.
    expect(back?.text).toBe('Week 2 of your Cut continues.');
    expect((await steer('2027-02-20')).label).toBe('Cut, week 2 of 8');
    expect((await allPauses())[0].end).toBe('2027-02-20');
  });

  it('after 28+ days without real weights, back home says the easy weeks come first; they begin with the workout', async () => {
    await ensurePhases(START);
    await changePhase({ type: 'cut', weeks: 8 }, '2027-02-01');
    await workout('2027-02-02');
    await startPause('vacation', { until: '2027-03-10' }, '2027-02-05');
    const back = await endPause('2027-03-12');
    expect(back?.easyWeeks).toBe(3);
    expect(back?.text).toBe('3 easy weeks first, then week 1 of your Cut.');
    expect((await steer('2027-03-12')).now?.phase.type).toBe('cut');
    expect((await steer('2027-03-12')).easy).toMatchObject({ pending: true, steps: [1, 2, 3] });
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
    expect((await steer(day)).label).toBe('Maintain, week 1 of 2');
  });
});

describe('§2 what I chose for tomorrow is safe (30 December 2026)', () => {
  /** The last evening of the Re-entry: dinner is logged, so changes start tomorrow. */
  const last = '2027-01-24';
  const next = '2027-01-25';
  /** The card as it was before I answered, still open on another device. */
  let old: EndQuestion;
  const plan = async () => planOf(await allPhases()).map((p) => `${p.type} ${p.weeks}`);
  const label = async (day: string) => (await steer(day)).label;
  /** Without the times of writing, which an undo may change. */
  const rows = async () => ({ phases: await db.phases.toArray(), goals: await db.goals.toArray(), changes: await db.changes.toArray() });
  beforeEach(async () => {
    await ensurePhases(START);
    await ensureGoals(START);
    await workout('2027-01-22');
    await addEntry({ day: last, meal: 'dinner', kind: 'food', name: 'Chili', kcal: 700, protein: 40 });
    old = (await endQuestionNow(last))!;
  });
  const cutTomorrow = async () => answerEnd('next', old, last);

  it('after “On to Cut” the card is gone, and Today and the message say what happens', async () => {
    expect((old.next as Phase).type).toBe('cut');
    expect((await cutTomorrow())!.text).toBe('Cut starts tomorrow.');
    expect(await endQuestionNow(last)).toBeUndefined();
    const st = await steer(last);
    expect(st.line).toBe('Re-entry, last day. Cut from tomorrow.');
    expect(st.label).toBe('Re-entry, week 3 of 3');
    expect((await steer(next)).line).toBe('Cut, week 1 of 8');
  });

  it('“On to Maintain” the same evening: the Cut goes back to the front of the plan', async () => {
    await cutTomorrow();
    const maintain = planOf(await allPhases())[0];
    const r = await answerEnd('next', { reason: 'end', breakFirst: false, next: maintain }, last);
    expect(r!.text).toBe('Maintain starts tomorrow.');
    expect(await label(next)).toBe('Maintain, week 1 of 2');
    expect(await plan()).toEqual(['cut 8']);
  });

  it('“2 weeks maintain” the same evening: the Cut goes back to the front of the plan', async () => {
    await cutTomorrow();
    const r = await answerEnd('break', { reason: 'end', breakFirst: false }, last);
    expect(r!.text).toBe('Maintain starts tomorrow, for 2 weeks.');
    expect(await label(next)).toBe('Maintain, week 1 of 2');
    expect(await plan()).toEqual(['cut 8', 'maintain 2']);
  });

  it('“One more easy week” the same evening: the Cut waits in the plan, the Re-entry really goes on', async () => {
    await cutTomorrow();
    const r = await answerEnd('extend', old, last);
    expect(r!.text).toBe('One more easy week, until Sun 31 Jan.');
    expect(await label(next)).toBe('Re-entry, week 4 of 4');
    await workout('2027-01-29');
    expect(await plan()).toEqual(['cut 8', 'maintain 2']);
    expect((await endQuestionNow('2027-01-30'))).toBeUndefined();
    expect((await endQuestionNow('2027-01-31'))?.reason).toBe('end');
  });

  it('Undo puts everything back, after the first answer and after a second one', async () => {
    const start = await rows();
    const first = (await cutTomorrow())!;
    const chosen = await rows();
    expect(chosen).not.toEqual(start);
    const second = (await answerEnd('break', { reason: 'end', breakFirst: false }, last))!;
    await second.undo();
    expect(await rows()).toEqual(chosen);
    await first.undo();
    expect(await rows()).toEqual(start);
    expect((await endQuestionNow(last))?.reason).toBe('end');
    for (const a of ['extend', 'later'] as const) {
      await (await answerEnd(a, old, last))!.undo();
      expect(await rows()).toEqual(start);
    }
  });

  it('on the Phase page I can stay after all, also after changing my mind twice', async () => {
    const goals = active(await allGoals()).map((g) => g.id);
    expect(goals.length).toBeGreaterThan(0);
    await cutTomorrow();
    await changePhase({ type: 'maintain', weeks: 3 }, last);
    await cancelBooked(last);
    expect(await label(next)).toBe('Re-entry, week 4, planned 3');
    expect((await endQuestionNow(last))?.reason).toBe('end');
    expect(await plan()).toEqual(['cut 8', 'maintain 2']);
    expect(active(await allGoals()).map((g) => g.id)).toEqual(goals);
  });

  it('choosing the same phase again changes its weeks, not the plan', async () => {
    await cutTomorrow();
    await changePhase({ type: 'cut', weeks: 6 }, last);
    expect(await label(next)).toBe('Cut, week 1 of 6');
    expect(await plan()).toEqual(['maintain 2']);
    await cancelBooked(last);
    expect(await plan()).toEqual(['cut 6', 'maintain 2']);
  });

  it('a Cut that went back to the plan still brings its goals when it starts', async () => {
    await cutTomorrow();
    await answerEnd('break', { reason: 'end', breakFirst: false }, last);
    const cut = planOf(await allPhases())[0];
    await changePhase({ type: 'cut', plannedId: cut.id }, '2027-02-08');
    const mine = active(await allGoals());
    expect(mine.map((g) => g.phaseId)).toEqual(mine.map(() => cut.id));
    expect(mine.length).toBeGreaterThan(0);
  });

  it('dinner taken back out: the other phase starts today and nothing takes over tomorrow', async () => {
    await cutTomorrow();
    await db.foodLog.clear();
    await changePhase({ type: 'build' }, last);
    expect(await label(last)).toMatch(/^Build, week 1/);
    expect(await label(next)).toMatch(/^Build, week 1/);
    expect(await plan()).toEqual(['cut 8', 'maintain 2']);
  });

  it('a break in a long Cut: the Cut only waits, and the card is gone too', async () => {
    await changePhase({ type: 'cut', weeks: 12 }, '2027-02-01');
    const day = '2027-04-11';
    await addEntry({ day, meal: 'dinner', kind: 'food', name: 'Chili', kcal: 700, protein: 40 });
    const q = (await endQuestionNow(day))!;
    expect(q.reason).toBe('long-cut');
    expect((await answerEnd('break', q, day))!.text).toBe('2 weeks of Maintain start tomorrow. The Cut waits.');
    expect(await endQuestionNow(day)).toBeUndefined();
    expect((await steer(day)).line).toBe('Cut, week 10 of 12. Maintain from tomorrow.');
    // “Keep cutting” on a card that was still open: the break doesn't start.
    await answerEnd('keep-cutting', q, day);
    expect(await label('2027-04-12')).toBe('Cut, week 11 of 12');
  });
});

describe('§5.4 a return’s easier weeks count from the first workout', () => {
  const later = '2027-02-01';
  beforeEach(() => db.sessions.clear());
  it('set up, then four weeks without training: still week 1, and no question about what comes next', async () => {
    await startPhases([1, 2, 3], START);
    expect((await steer(later)).label).toBe('Re-entry, week 1 of 3');
    expect((await steer(later)).training).toEqual({ type: 'reentry', step: 1 });
    expect(await endQuestionNow(later)).toBeUndefined();
  });
  it('from the first workout on, three full weeks', async () => {
    await startPhases([1, 2, 3], START);
    await workout('2027-01-20', { lightOnly: true });
    await workout('2027-01-21', { status: 'discarded' });
    await workout(later, { status: 'active' });
    expect((await steer(later)).label).toBe('Re-entry, week 1 of 3');
    await workout('2027-02-08');
    expect((await steer('2027-02-08')).label).toBe('Re-entry, week 2 of 3');
    await workout('2027-02-15');
    expect(await endQuestionNow('2027-02-20')).toBeUndefined();
    expect((await endQuestionNow('2027-02-21'))?.reason).toBe('end');
  });
  it('“Not logging” doesn’t use them up either', async () => {
    await startPhases([1, 2, 3], START);
    await db.weighIns.put({ id: 'w', day: START, at: 0, kg: 85 } as never);
    await answerGap('not-logging', (await gapNow(later))!, later);
    expect((await steer(later)).label).toBe('Re-entry, week 1 of 3');
  });
  it('never writes the first workout into the phase', async () => {
    await startPhases([1, 2, 3], START);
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
    expect((await steer('2027-02-22')).label).toBe('Cut, week 4 of 8');
    const gap = (await gapNow('2027-02-22'))!;
    await answerGap('away', gap, '2027-02-22');
    expect((await steer('2027-02-22')).label).toBe('Cut, week 3 of 8');
  });
});
