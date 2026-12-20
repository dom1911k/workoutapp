import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { presetGym } from '../engine/gym';
import type { Suggestion } from '../engine/review';
import { db, getMeta } from './db';
import { changePhase, ensurePhases, steer } from './phases';
import { answerReview, lightenList, reviews, type ReviewNow } from './review';
import { defaultSettings, saveGym, saveSettings } from './training';

const START = '2027-01-04';
const DAY = '2027-02-14';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await saveGym(presetGym(), true);
  await saveSettings({ ...defaultSettings(START), reentryStart: START, returnDay: START, reentryWeeks: 3 });
  await ensurePhases(START);
  await changePhase({ type: 'cut', weeks: 8 }, '2027-01-25');
});

const review = (s: Partial<Suggestion>): ReviewNow =>
  ({
    first: '2027-02-08',
    input: { weeks: [] },
    cards: {},
    suggestion: { rule: 6, kind: 'kcal', text: 'Eat 100 kcal less a day.', reason: 'The trend is flat.', kcal: -100, change: true, ...s },
  }) as unknown as ReviewNow;

describe('§8 answering the weekly review', () => {
  it('accepting a calorie change moves the phase, and logs both', async () => {
    await answerReview(review({}), { kind: 'accept' }, 'Cooking on Sunday', DAY);
    expect((await steer(DAY)).now?.phase.kcalAdjust).toBe(-100);
    const [row] = await reviews();
    expect(row).toMatchObject({ week: '2027-02-08', answer: 'accepted', helped: 'Cooking on Sunday' });
    expect(await db.notesThatWorked.count()).toBe(1);
    const kinds = (await db.changes.toArray()).map((c) => (c as unknown as { kind: string }).kind);
    expect(kinds).toContain('kcal');
  });

  it('a smaller step counts as adjusted; declining changes nothing', async () => {
    await answerReview(review({}), { kind: 'accept', kcal: -50 }, undefined, DAY);
    expect((await steer(DAY)).now?.phase.kcalAdjust).toBe(-50);
    expect((await reviews())[0]).toMatchObject({ answer: 'adjusted', choice: '-50' });
    await answerReview(review({}), { kind: 'decline' }, undefined, DAY);
    expect((await steer(DAY)).now?.phase.kcalAdjust).toBe(-50);
    expect((await reviews()).map((r) => r.answer).sort()).toEqual(['adjusted', 'declined']);
  });

  it('pain: lighter keeps the lift about 10 % under its last weight for 2 weeks', async () => {
    const set = (day: string, weight: number, kind = 'heavy') => ({ id: `${day}-${weight}`, sessionId: day, day, at: 0, itemKey: 'b', exerciseId: 'bench', role: 'heavy', idx: 0, kind, weight, reps: 5, planned: { reps: 5 } });
    await db.sets.bulkPut([set('2027-02-01', 50), set('2027-02-08', 47.5), set('2027-02-08', 20, 'warmup')] as never[]);
    await answerReview(review({ rule: 1, kind: 'pain', exerciseId: 'bench', kcal: undefined }), { kind: 'accept', choice: 'lighter' }, undefined, DAY);
    expect(await lightenList(DAY)).toEqual([{ exerciseId: 'bench', kg: 47.5, until: '2027-02-28' }]);
    expect(await lightenList('2027-02-28')).toEqual([]);
  });

  it('pain: swap stops the exercise for 2 weeks', async () => {
    await answerReview(review({ rule: 1, kind: 'pain', exerciseId: 'bench', kcal: undefined }), { kind: 'accept', choice: 'swap' }, undefined, DAY);
    const stops = await getMeta<{ exerciseId: string; until?: string }[]>('painStops', []);
    expect(stops).toMatchObject([{ exerciseId: 'bench', until: '2027-02-28' }]);
  });
});
