import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import type { SyncFile } from '../engine/sync';
import { exportAll, importAll } from './backup';
import { BACKUP_TABLES, openDb, SCHEMAS, type RackDB } from './db';
import { clockOf } from './stamps';
import { buildFile, forgetAll, mergeFile, stampOld, SYNC_ON, unsent } from './syncDb';

let n = 0;
const device = (name: string) => openDb(`sync-${++n}`, name);
/** Through JSON, as in Drive. */
const fileOf = async (d: RackDB) => JSON.parse(JSON.stringify((await buildFile(d)).file)) as SyncFile;
const give = async (from: RackDB, to: RackDB) => mergeFile(to, await fileOf(from));
const content = async (d: RackDB) => {
  const out: Record<string, unknown[]> = {};
  for (const t of BACKUP_TABLES) out[t] = JSON.parse(JSON.stringify(await d.table(t).toArray()));
  return out;
};
const stamps = async (d: RackDB) => (await d.stamps.toArray()).sort((a, b) => (a.id < b.id ? -1 : 1));

describe('§11.1 every write leaves a stamp', () => {
  it('put, add, change, delete, delete many and clear', async () => {
    const d = device('a');
    await d.table('foodLog').bulkAdd([{ id: 'x', day: 'd1' }, { id: 'y', day: 'd1' }, { id: 'z', day: 'd2' }]);
    expect((await stamps(d)).map((s) => s.id)).toEqual(['foodLog/x', 'foodLog/y', 'foodLog/z']);
    const first = (await d.stamps.get('foodLog/x'))!.at;
    await d.table('foodLog').update('x', { kcal: 5 });
    expect((await d.stamps.get('foodLog/x'))!.at).toBeGreaterThan(first);
    await d.table('foodLog').where('day').equals('d2').delete();
    expect(await d.stamps.get('foodLog/z')).toMatchObject({ dev: 'a', gone: true });
    await d.table('foodLog').clear();
    expect((await stamps(d)).every((s) => s.gone)).toBe(true);
    await d.table('foodLog').put({ id: 'x', day: 'd3' });
    expect((await d.stamps.get('foodLog/x'))!.gone).toBeUndefined();
  });

  it('a write that fails leaves none, also inside a transaction that names only its own tables', async () => {
    const d = device('a');
    await expect(
      d.transaction('rw', d.table('weighIns'), async () => {
        await d.table('weighIns').put({ id: 'w', day: 'd', kg: 80 });
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(await d.stamps.count()).toBe(0);
    await d.transaction('rw', d.table('weighIns'), () => d.table('weighIns').put({ id: 'w', day: 'd', kg: 80 }));
    expect(await d.stamps.count()).toBe(1);
  });

  it('settings of this device, photos and the food database are never sent', async () => {
    const d = device('a');
    await d.meta.bulkPut([{ key: 'backupPhotos', value: true }, { key: 'anchors', value: [] }]);
    await d.table('photos').put({ id: 'p', day: 'd', data: 'secret' });
    await d.table('catalog').put({ id: 'bls', foods: [1] } as never);
    const { file } = await buildFile(d);
    expect(Object.keys(file.tables)).toEqual(['meta']);
    expect(file.tables.meta.map((r) => r[0])).toEqual(['anchors']);
    expect(JSON.stringify(file)).not.toContain('secret');
  });

  it('a phone on version 3 keeps everything; its old rows get a stamp when sync is switched on', async () => {
    const name = `v3to4-${++n}`;
    const old = new Dexie(name);
    for (const v of [1, 2, 3]) old.version(v).stores(SCHEMAS[v]);
    await old.table('foodLog').add({ id: 'f1', day: '2026-12-20', kcal: 640 });
    old.close();
    const d = openDb(name, 'a');
    expect(await d.table('foodLog').get('f1')).toMatchObject({ kcal: 640 });
    expect((await fileOf(d)).tables).toEqual({});
    expect(await stampOld(d)).toBe(1);
    expect(await stampOld(d)).toBe(0);
    const b = device('b');
    await give(d, b);
    expect(await b.table('foodLog').get('f1')).toMatchObject({ kcal: 640 });
  });
});

describe('§11.1 two devices', () => {
  it('takes over what is new, once, and sends only its own changes', async () => {
    const [p, l] = [device('phone'), device('laptop')];
    await p.table('foodLog').put({ id: 'x', day: 'd', kcal: 500 });
    expect((await give(p, l)).changed).toBe(1);
    expect((await give(p, l)).changed).toBe(0);
    expect(await unsent(l, 0)).toBe(0);
    await l.table('foodLog').put({ id: 'x', day: 'd', kcal: 450 });
    expect(await unsent(l, 0)).toBe(1);
    await give(l, p);
    expect(await p.table('foodLog').get('x')).toMatchObject({ kcal: 450 });
  });

  it('a deleted row stays deleted, also when an old file still has it', async () => {
    const [p, l] = [device('phone'), device('laptop')];
    await p.table('foodLog').put({ id: 'x', day: 'd' });
    const old = await fileOf(p);
    await give(p, l);
    await l.table('foodLog').delete('x');
    await give(l, p);
    expect(await p.table('foodLog').count()).toBe(0);
    await mergeFile(p, old);
    await mergeFile(l, old);
    expect((await p.table('foodLog').count()) + (await l.table('foodLog').count())).toBe(0);
  });

  it('the usual breakfast ticked on both before syncing: once. A second helping on purpose: both stay', async () => {
    const [p, l] = [device('phone'), device('laptop')];
    const usual = { day: 'd', meal: 'breakfast', kind: 'food', source: 'usual', mealId: 'u' };
    await p.table('foodLog').put({ id: 'p1', ...usual });
    await l.table('foodLog').put({ id: 'l1', ...usual });
    const [fp, fl] = [await fileOf(p), await fileOf(l)];
    await mergeFile(p, fl);
    await mergeFile(l, fp);
    expect((await p.table('foodLog').toArray()).map((r) => r.id)).toEqual((await l.table('foodLog').toArray()).map((r) => r.id));
    expect(await p.table('foodLog').count()).toBe(1);
    await give(p, l);
    await l.table('foodLog').put({ id: 'l2', ...usual });
    await give(l, p);
    await give(p, l);
    expect([await p.table('foodLog').count(), await l.table('foodLog').count()]).toEqual([2, 2]);
  });

  it('a double that was edited meanwhile: one of the two is always left', async () => {
    const [p, l] = [device('phone'), device('laptop')];
    await l.table('weighIns').put({ id: 'l', day: 'd', kg: 82 });
    await new Promise((r) => setTimeout(r, 3));
    await p.table('weighIns').put({ id: 'p', day: 'd', kg: 83 });
    const [fromPhone, fromLaptop] = [await fileOf(p), await fileOf(l)];
    await new Promise((r) => setTimeout(r, 3));
    await l.table('weighIns').put({ id: 'l', day: 'd', kg: 82.2 });
    await new Promise((r) => setTimeout(r, 3));
    await mergeFile(p, fromLaptop); // the phone takes the laptop's out, not knowing it was edited
    await mergeFile(l, fromPhone); // the laptop takes the phone's out, which is older than the edit
    for (let i = 0; i < 2; i++) (await give(p, l), await give(l, p));
    expect(await p.table('weighIns').toArray()).toEqual([{ id: 'l', day: 'd', kg: 82.2 }]);
    expect(await content(p)).toEqual(await content(l));
  });

  it('restoring a backup on a phone that syncs reaches the laptop too', async () => {
    const [p, l] = [device('phone'), device('laptop')];
    await p.syncState.put({ key: SYNC_ON, value: true });
    await p.table('foodLog').put({ id: 'x', day: 'd' });
    const backup = await exportAll(p);
    await p.table('foodLog').put({ id: 'y', day: 'd' });
    await give(p, l);
    await importAll(p, backup);
    await give(p, l);
    expect((await l.table('foodLog').toArray()).map((r) => r.id)).toEqual(['x']);
  });

  it('a device that takes over what is in Drive deletes nothing elsewhere', async () => {
    const [p, l] = [device('phone'), device('new')];
    await p.table('foodLog').put({ id: 'x', day: 'd' });
    await l.table('foodLog').put({ id: 'mine', day: 'd' });
    await l.meta.put({ key: 'notifAsked', value: true });
    await forgetAll(l);
    expect(await l.stamps.count()).toBe(0);
    expect(await l.meta.get('notifAsked')).toBeTruthy();
    await give(p, l);
    await give(l, p);
    expect((await p.table('foodLog').toArray()).map((r) => r.id)).toEqual(['x']);
    expect((await l.table('foodLog').toArray()).map((r) => r.id)).toEqual(['x']);
  });

  it('after a restart the clock goes on from the newest change', async () => {
    const name = `restart-${++n}`;
    const before = openDb(name, 'a');
    await before.stamps.put({ id: 'foodLog/x', at: 9e15, dev: 'b' });
    before.close();
    const d = openDb(name, 'a');
    await d.table('foodLog').put({ id: 'x', day: 'd' });
    expect((await d.stamps.get('foodLog/x'))!.at).toBeGreaterThan(9e15);
    expect(clockOf(d).last).toBeGreaterThan(9e15);
  });
});

describe('§11.1 whatever happens, all devices end up the same', () => {
  const random = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let seed = 1; seed <= 25; seed++)
    it(`random edits and late syncs, run ${seed}`, async () => {
      const r = random(seed * 7919);
      const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
      const devices = [device('phone'), device('laptop'), device('older')];
      const drive = new Map<RackDB, SyncFile[]>();
      let id = 0;
      for (let step = 0; step < 60; step++) {
        const d = pick(devices);
        const what = r();
        if (what < 0.3) await d.table('foodLog').put({ id: `f${++id}`, day: pick(['d1', 'd2']), meal: pick(['breakfast', 'lunch']), ...pick([{ kind: 'skipped' }, { kind: 'food', source: 'usual', mealId: 'u' }, { kind: 'food', source: 'food', kcal: Math.floor(r() * 900) }]) });
        else if (what < 0.4) await d.table('weighIns').put({ id: `w${++id}`, day: pick(['d1', 'd2']), kg: 80 + r() });
        else if (what < 0.5) await d.meta.put({ key: pick(['anchors', 'shopping']), value: r() });
        else if (what < 0.62) {
          const row = pick(await d.table('foodLog').toArray());
          if (row) await d.table('foodLog').put({ ...row, kcal: Math.floor(r() * 900) });
        } else if (what < 0.72) {
          const row = pick(await d.table('foodLog').toArray());
          if (row) await d.table('foodLog').delete(row.id);
        } else if (what < 0.86) drive.set(d, [...(drive.get(d) ?? []), await fileOf(d)]);
        else {
          // Any file any device ever uploaded, also an old one.
          const from = pick(devices.filter((x) => x !== d));
          const f = pick(drive.get(from) ?? []);
          if (f) await mergeFile(d, f);
        }
        if (r() < 0.1) clockOf(d).last += Math.floor(r() * 5000); // a clock that's wrong
      }
      for (let i = 0; i < 3; i++) for (const a of devices) for (const b of devices) if (a !== b) await give(a, b);
      const [a, b, c] = await Promise.all(devices.map(content));
      expect(b).toEqual(a);
      expect(c).toEqual(a);
      const [sa, sb, sc] = await Promise.all(devices.map(stamps));
      expect(sb).toEqual(sa);
      expect(sc).toEqual(sa);
    });
});
