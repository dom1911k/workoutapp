import { describe, expect, it } from 'vitest';
import { doubles, fileName, isSyncFile, newer, news, nextAt, parseSync, rhythm, type Stamped } from './sync';

const row = (key: string, r: Record<string, unknown>, at: number, dev: string): Stamped => ({ key, row: r, stamp: { at, dev } });

describe('§11.1 which change wins', () => {
  it('the later one; at the same millisecond both devices pick the same one', () => {
    expect(newer({ at: 5, dev: 'a' }, undefined)).toBe(true);
    expect(newer({ at: 6, dev: 'a' }, { at: 5, dev: 'b' })).toBe(true);
    expect(newer({ at: 5, dev: 'a' }, { at: 5, dev: 'b' })).toBe(false);
    expect(newer({ at: 5, dev: 'b' }, { at: 5, dev: 'a' })).toBe(true);
    expect(newer({ at: 5, dev: 'a' }, { at: 5, dev: 'a' })).toBe(false);
  });

  it('a double taken out only loses that version: a later edit of it survives', () => {
    const out = { at: 5, dev: 'a', gone: true as const };
    expect(newer(out, { at: 5, dev: 'a' })).toBe(true);
    expect(newer({ at: 5, dev: 'a' }, out)).toBe(false);
    expect(newer({ at: 7, dev: 'b' }, out)).toBe(true);
  });

  it('a clock that runs behind still beats what it has already seen', () => {
    expect(nextAt(1000, 400)).toBe(1001);
    expect(nextAt(1000, 2000)).toBe(2000);
  });

  it('only what is newer than here is news', () => {
    const have = new Map([['x', { at: 5, dev: 'a' }], ['y', { at: 9, dev: 'a' }]]);
    expect(news([['x', 6, 'b', {}], ['y', 6, 'b', {}], ['z', 1, 'b', null]], (k) => have.get(k)).map((r) => r[0])).toEqual(['x', 'z']);
  });
});

describe('§11.1 the same thing added on both devices', () => {
  it('one weigh-in a day, the later one', () => {
    const drop = doubles('weighIns', [row('p', { day: '2027-01-20', kg: 82.4 }, 10, 'a')], [row('l', { day: '2027-01-20', kg: 82.1 }, 20, 'b'), row('m', { day: '2027-01-19', kg: 82 }, 5, 'b')]);
    expect(drop.map((d) => d.key)).toEqual(['p']);
  });
  it('the usual breakfast ticked on both counts once; two different foods both stay', () => {
    const usual = { day: 'd', meal: 'breakfast', kind: 'food', source: 'usual', mealId: 'u1' };
    expect(doubles('foodLog', [row('p', usual, 10, 'a')], [row('l', usual, 20, 'b')]).map((d) => d.key)).toEqual(['p']);
    const food = { day: 'd', meal: 'breakfast', kind: 'food', source: 'food', foodId: 'x' };
    expect(doubles('foodLog', [row('p', food, 10, 'a')], [row('l', food, 20, 'b')])).toEqual([]);
  });
  it('skipped on one and eaten on the other was eaten, whichever came later; a plan isn’t eaten', () => {
    const skip = { day: 'd', meal: 'lunch', kind: 'skipped' };
    const ate = { day: 'd', meal: 'lunch', kind: 'food', source: 'rough' };
    expect(doubles('foodLog', [row('p', skip, 30, 'a')], [row('l', ate, 20, 'b')]).map((d) => d.key)).toEqual(['p']);
    expect(doubles('foodLog', [row('p', ate, 10, 'a')], [row('l', skip, 20, 'b')]).map((d) => d.key)).toEqual(['l']);
    expect(doubles('foodLog', [row('p', { ...ate, planned: true }, 10, 'a')], [row('l', skip, 20, 'b')])).toEqual([]);
  });
  it('the same set of the same workout counts once', () => {
    const set = { sessionId: 's', itemKey: 'k', idx: 0 };
    expect(doubles('sets', [row('p', set, 10, 'a')], [row('l', set, 20, 'b'), row('m', { ...set, idx: 1 }, 21, 'b')]).map((d) => d.key)).toEqual(['p']);
  });
});

describe('§11.1 reading a file from Drive', () => {
  const ok = { app: 'rack-sync', schema: 4, device: 'a', at: 1, tables: { foodLog: [['x', 1, 'a', { id: 'x' }]] } };
  it('takes a good one, refuses damaged ones and ones from a newer Rack', () => {
    expect(parseSync(JSON.stringify(ok), 4)).toHaveProperty('file');
    expect(parseSync(JSON.stringify({ ...ok, schema: 5 }), 4)).toEqual({ problem: 'newer' });
    for (const bad of ['', '{', 'null', '[]', '{"app":"rack"}', JSON.stringify({ ...ok, tables: { foodLog: [['x', 'soon', 'a', {}]] } }), JSON.stringify({ ...ok, tables: { foodLog: {} } })]) expect(parseSync(bad, 4)).toEqual({ problem: 'damaged' });
  });
  it('knows its own files by name', () => {
    expect(isSyncFile(fileName('phone', 'ab12cd34'))).toBe(true);
    expect(isSyncFile('phone-holiday.jpg')).toBe(false);
  });
});

describe('§11.1 the phone’s battery', () => {
  const now = Date.parse('2027-01-20T18:00:00Z');
  const min = 60_000;
  /** How often the phone looks in an hour of Rack open and nothing new. */
  const hour = (lastOther: number) => {
    let n = 1;
    for (let t = 0; t < 60 * min; n++) t += rhythm('phone', lastOther, n, now + t).lookMs;
    return n;
  };
  it('while the laptop is in use, the phone looks every 20 seconds and sends after 3', () => {
    expect(rhythm('phone', now - 4 * min, 40, now)).toEqual({ lookMs: 20_000, sendMs: 3000 });
  });
  it('with the laptop quiet, it waits twice as long each time, up to 5 minutes', () => {
    expect([1, 2, 3, 4, 5, 50].map((n) => rhythm('phone', now - 6 * min, n, now).lookMs / 1000)).toEqual([20, 40, 80, 160, 300, 300]);
    expect(rhythm('phone', 0, 0, now).sendMs).toBe(15_000);
    expect(hour(0)).toBeLessThanOrEqual(16); // it was 180
  });
  it('the laptop always looks every 20 seconds', () => {
    expect(rhythm('laptop', 0, 99, now)).toEqual({ lookMs: 20_000, sendMs: 3000 });
  });
});
