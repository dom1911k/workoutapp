import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '../engine/food';
import { CLAUDE_APP_WAIT_MIN } from '../engine/tuning';
import { forgetAsk, mealMessage, rememberAsk, waitingAsk } from './claudeApp';
import { db } from './db';
import { askFillInClaude, pasteFill, photoFirst } from './photos';

/** Part B "Ask in the Claude app": the request, the waiting, and the answer pasted back. */

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

const DAY = '2026-12-21';
const ANSWER =
  'Here’s my estimate:\n```json\n{"items": [{"name": "beef bulgogi", "name_de": "Rindfleisch", "prep": "cooked", "grams": 160, "amount_given": false, "kcal_100g": 215, "protein_100g": 24, "carbs_100g": 6, "fat_100g": 10}], "saved_meal": "Korean beef and rice"}\n```';

beforeEach(async () => {
  store.clear();
  await Promise.all(db.tables.map((t) => t.clear()));
});

const entry = async (id: string) => (await db.foodLog.get(id)) as unknown as Entry;

describe('Ask in the Claude app', () => {
  it('the request has the hints and my saved meals, like the API one', async () => {
    await db.meals.put({ id: 'm1', name: 'Korean beef and rice', items: [] } as never);
    const text = await mealMessage({ photo: true, plateG: 540, note: 'fried' });
    expect(text).toContain('Photo of my meal.');
    expect(text).toContain('Total weight on the plate: 540 g.');
    expect(text).toContain('Note: fried');
    expect(text).toContain('My saved meals: Korean beef and rice.');
  });

  it('a photo entry waits for the answer, which becomes the same list to check, all estimates', async () => {
    const e = await photoFirst(DAY, 'dinner', 'Dinner', { data: 'AAAA' });
    await askFillInClaude(e.id, 'Dinner', { plateG: 540 });
    const waiting = await entry(e.id);
    expect(waiting.fill).toMatchObject({ state: 'waiting', plateG: 540 });
    expect(waiting.fill?.asked).toBeGreaterThan(0);
    expect(waitingAsk()).toMatchObject({ kind: 'fill', id: e.id });

    // Something else pasted: nothing changes, and it keeps waiting.
    expect(await pasteFill(e.id, 'Sorry, I can’t tell what this is.')).toBe(false);
    expect((await entry(e.id)).fill?.state).toBe('waiting');

    expect(await pasteFill(e.id, ANSWER)).toBe(true);
    const ready = (await entry(e.id)).fill!;
    expect(ready.state).toBe('ready');
    expect(ready.asked).toBeUndefined();
    expect(ready.proposal).toMatchObject({ estimate: true, model: 'Claude app' });
    expect(ready.proposal?.items[0]).toMatchObject({ grams: 160 });
    expect(waitingAsk()).toBeUndefined();
    // Nothing is counted: no cost, nothing against the monthly limit.
    expect(await db.aiUsage.count()).toBe(0);
  });

  it('a waiting request opens again after a restart only while it is recent', () => {
    const at = Date.parse('2026-12-21T19:00:00');
    rememberAsk({ kind: 'describe', at, day: DAY, meal: 'dinner' });
    expect(waitingAsk(at + 5 * 60_000)).toMatchObject({ kind: 'describe', meal: 'dinner' });
    expect(waitingAsk(at + CLAUDE_APP_WAIT_MIN * 60_000 + 1)).toBeUndefined();
    // Once too old it's forgotten for good.
    expect(waitingAsk(at)).toBeUndefined();
    rememberAsk({ kind: 'describe', at, day: DAY, meal: 'dinner' });
    forgetAsk();
    expect(waitingAsk(at)).toBeUndefined();
  });
});
