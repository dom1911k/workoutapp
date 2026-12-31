import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { presetGym } from '../engine/gym';
import { DEFAULT_ANCHORS } from '../engine/tuning';
import { addDays, daysBetween } from './day';
import { db, getMeta } from './db';
import { answerEnd, endQuestionNow, startPhases, steer, todaySteer } from './phases';
import { buildReview, burnNews, learnedBurn, updateLearned } from './review';
import { burnAdjust, targetsFor } from './targets';
import { defaultSettings, saveGym, saveProfile, saveSettings } from './training';

/**
 * §7 on a real calendar (0.22.1): three easy weeks from Tuesday 12 January, the review on Sundays,
 * the Cut from Tuesday 2 February. The last review before the Cut is one day too early to learn
 * anything, so the correction comes with the question what comes next.
 */
const START = '2027-01-12';
const LAST = '2027-02-01';
const at = (day: string) => vi.setSystemTime(new Date(`${day}T20:00:00`));

/** Days up to `to`: every main meal logged, and the weight going up as if I burned less than I ate. */
async function live(to: string, o: { weigh?: (k: number) => boolean; perWeek?: number; dinner?: (k: number) => boolean } = {}) {
  const mains = DEFAULT_ANCHORS.filter((a) => a.main);
  for (let k = 0; k <= daysBetween(START, to); k++) {
    const day = addDays(START, k);
    if (o.weigh?.(k) ?? true) await db.weighIns.put({ id: day, day, at: Date.parse(`${day}T08:00`), kg: Math.round((85 + ((o.perWeek ?? 0.25) / 7) * k) * 100) / 100 } as never);
    for (const a of mains) if (a.id !== 'dinner' || (o.dinner?.(k) ?? true)) await db.foodLog.put({ id: `${day}-${a.id}`, day, at: Date.parse(`${day}T19:00`), meal: a.id, kind: 'food', name: 'Meal', kcal: Math.round(2600 / mains.length), protein: 40 } as never);
    if ([0, 2, 5].includes(k % 7)) await db.sessions.put({ id: day, day, startedAt: Date.parse(`${day}T18:00`), status: 'done', items: [], easy: true } as never);
  }
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(START);
  await Promise.all(db.tables.map((t) => t.clear()));
  await saveGym(presetGym(), true);
  await saveProfile({ id: 'me', height: 180, birthYear: 1988, sex: 'male', weight: 85, activity: 'some' });
  await saveSettings({ ...defaultSettings(START), reentryStart: START, returnDay: START, reentryWeeks: 3 });
  await startPhases([1, 2, 3], START);
});
afterEach(() => vi.useRealTimers());

describe('what I really burn, before the Cut starts', () => {
  it('the last Sunday is too early; the last easy day has it, and the Cut starts with it', async () => {
    await live(addDays(LAST, -1));
    at(addDays(LAST, -1));
    expect((await updateLearned(addDays(LAST, -1))).value).toBeUndefined();
    expect(await burnNews(addDays(LAST, -1))).toBeUndefined();

    at(LAST);
    await live(LAST);
    const news = (await burnNews(LAST))!;
    // Eating 2,600 and gaining 0.25 kg a week is burning about 2,325; the formula says more. Halfway, at most 150.
    expect(news.learned).toBeLessThan(news.used);
    expect(news.used - news.learned).toBeLessThanOrEqual(150);
    expect((await todaySteer(Date.now())).burn).toEqual(news);

    const plain = (await targetsFor(LAST))!.burn;
    await answerEnd('next', (await endQuestionNow(LAST))!, LAST);
    expect(await burnAdjust()).toBe(news.learned - news.used);
    const cut = addDays(LAST, 1);
    at(cut);
    expect((await steer(cut)).now!.phase.type).toBe('cut');
    expect((await targetsFor(cut))!.burn).toBeCloseTo(plain + news.learned - news.used, -1);
    // Learned stays, also when the phase changes, and it isn’t counted twice.
    await updateLearned(addDays(cut, 8));
    expect((await learnedBurn())!.value).toBe(news.learned);
    const [change] = (await db.changes.toArray()).filter((c) => (c as unknown as { kind: string }).kind === 'burn');
    expect(change).toMatchObject({ to: news.learned - news.used, why: 'learned in the easy weeks' });
  });

  it('undo takes it back with the phase, and it’s offered again', async () => {
    at(LAST);
    await live(LAST);
    const news = (await burnNews(LAST))!;
    const done = (await answerEnd('next', (await endQuestionNow(LAST))!, LAST))!;
    expect(await burnAdjust()).not.toBe(0);
    await done.undo();
    expect(await burnAdjust()).toBe(0);
    expect((await db.changes.toArray()).filter((c) => (c as unknown as { kind: string }).kind === 'burn')).toEqual([]);
    expect(await burnNews(LAST)).toEqual(news);
  });

  it('5 complete days a week are enough, also on the last evening with nothing logged yet', async () => {
    // 12 January is a Tuesday: no dinner logged on Saturdays and Sundays, and not yet on the last day.
    await live(LAST, { dinner: (k) => ![4, 5].includes(k % 7) && k < 20 });
    at(LAST);
    expect((await burnNews(LAST))!.learned).toBeLessThan(2770);
  });

  it('one more easy week changes nothing yet', async () => {
    at(LAST);
    await live(LAST);
    await answerEnd('extend', (await endQuestionNow(LAST))!, LAST);
    expect(await burnAdjust()).toBe(0);
    expect(await burnNews(LAST)).toBeUndefined();
  });

  it('too few weigh-ins: no correction, and the review on the last Sunday says what’s missing', async () => {
    const few = { weigh: (k: number) => k < 7 || k % 4 === 0 };
    const sunday = addDays(LAST, -1);
    await live(sunday, few);
    at(sunday);
    expect((await buildReview(sunday))!.burnNote).toMatch(/^4 weigh-ins short to work out what you really burn, so it stays at about 2,\d{3} kcal for now\.$/);
    await live(LAST, few);
    at(LAST);
    expect(await burnNews(LAST)).toBeUndefined();
    await answerEnd('next', (await endQuestionNow(LAST))!, LAST);
    expect(await burnAdjust()).toBe(0);
    expect(await getMeta('learned', null)).toMatchObject({ result: { updated: false } });
  });

  it('nothing about it before the last easy week, or when nothing is missing', async () => {
    const second = '2027-01-24';
    await live(second, { weigh: (k) => k < 7 });
    at(second);
    expect((await buildReview(second))!.burnNote).toBeUndefined();
    const sunday = addDays(LAST, -1);
    await live(sunday);
    at(sunday);
    expect((await buildReview(sunday))!.burnNote).toBeUndefined();
  });

  it('writes the check only when it says something new', async () => {
    await live('2027-01-20');
    at('2027-01-20');
    await updateLearned('2027-01-20');
    const put = vi.spyOn(db.meta, 'put');
    await updateLearned('2027-01-20');
    expect(put).not.toHaveBeenCalled();
    put.mockRestore();
  });
});
