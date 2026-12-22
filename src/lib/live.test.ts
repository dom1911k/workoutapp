import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { setMeta } from './db';
import { everyWrite } from './live';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
afterEach(() => vi.restoreAllMocks());

it('a screen that keeps writing is slowed down, and goes on a second later, also with the clock stopped or set back', async () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  let clock = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => (clock -= 60_000));
  let runs = 0;
  const { unsubscribe } = everyWrite(() => ++runs).subscribe(() => undefined);
  for (let i = 0; i < 40; i++) {
    await setMeta('x', i);
    await wait(1);
  }
  await wait(20);
  expect(said).toHaveBeenCalledTimes(1);
  expect(runs).toBeLessThanOrEqual(31);
  const before = runs;
  await wait(1050);
  await setMeta('x', 'later');
  await wait(20);
  expect(runs).toBe(before + 1);
  unsubscribe();
});
