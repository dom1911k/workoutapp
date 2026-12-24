import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import type { Goal } from '../engine/goals';
import { db } from './db';
import { goalViews, saveGoal } from './goals';

// Rack set up on Mon 21 December, away until Mon 18 January, then 4 workouts a week.
const goal: Goal = { id: 'g', kind: 'sessions', role: 'push', target: 4, main: true, since: '2026-12-21', createdAt: 0 } as Goal;
const workout = (day: string) => db.sessions.put({ id: day, day, status: 'done', startedAt: Date.parse(day), items: [] } as never);
const now = async (today: string) => (await goalViews(today))[0].progress.now;

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await saveGoal(goal);
});

it('§6.7 weeks on vacation don’t count in “4 sessions a week”', async () => {
  await workout('2026-12-21');
  await db.pauses.put({ id: 'p', kind: 'vacation', start: '2026-12-22', end: '2027-01-18', level: 'off', filed: true } as never);
  expect(await now('2027-01-18')).toBeUndefined();
  for (const d of ['18', '19', '21', '22']) await workout(`2027-01-${d}`);
  expect(await now('2027-01-25')).toBe(4);
});

it('weeks before the first workout don’t count either, a week without training after it does', async () => {
  for (const d of ['18', '19', '21', '22']) await workout(`2027-01-${d}`);
  expect(await now('2027-01-24')).toBeUndefined();
  expect(await now('2027-01-25')).toBe(4);
  expect(await now('2027-02-01')).toBe(2);
});
