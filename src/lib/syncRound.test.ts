import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { FOODS_FILE, type Kind } from '../engine/sync';
import { openDb, SCHEMA_VERSION, type RackDB } from './db';
import { DriveError, driveProblem, driveRemote, unzip, zip, type Remote, type RemoteFile } from './drive';
import { SYNC_ON } from './syncDb';
import { syncRound, type Foods } from './syncRound';

/** A pretend Drive: a list of files, counting what's loaded and written. */
function pretendDrive() {
  const files = new Map<string, RemoteFile & { text: string }>();
  const count = { read: 0, write: 0 };
  let n = 0;
  const drive: Remote = {
    list: async () => [...files.values()].map(({ text: _t, ...f }) => f),
    read: async (id) => (count.read++, files.get(id)!.text),
    write: async (name, text, id = `file${++n}`) => {
      count.write++;
      files.set(id, { id, name, text, md5: `${++n}`, at: n });
      return files.get(id)!;
    },
  };
  return { drive, files, count };
}
let n = 0;
const device = async (name: string) => {
  const d = openDb(`round-${++n}`, name);
  await d.syncState.put({ key: SYNC_ON, value: true });
  return d;
};
const noFoods: Foods = { text: async () => undefined, take: async () => false };
const run = (d: RackDB, drive: Remote, kind: Kind = 'phone', foods = noFoods) => syncRound(d, drive, kind, foods);

describe('§11.1 one sync', () => {
  it('phone to laptop and back; when nothing changed, nothing is loaded or written', async () => {
    const { drive, files, count } = pretendDrive();
    const [p, l] = [await device('aaa'), await device('bbb')];
    await p.table('foodLog').put({ id: 'x', day: 'd', kcal: 500 });
    expect(await run(p, drive)).toMatchObject({ sent: true, changed: 0, others: [] });
    expect(await run(l, drive, 'laptop')).toMatchObject({ changed: 1, others: [{ kind: 'phone', device: 'aaa' }] });
    expect(await l.table('foodLog').get('x')).toMatchObject({ kcal: 500 });
    await l.table('sets').put({ id: 's', sessionId: 'w', itemKey: 'k', idx: 0, reps: 8 });
    await run(l, drive, 'laptop');
    expect(await run(p, drive)).toMatchObject({ changed: 1, sent: false });
    expect(await p.table('sets').get('s')).toMatchObject({ reps: 8 });
    expect([...files.values()].map((f) => f.name).sort()).toEqual(['laptop-bbb.json.gz', 'phone-aaa.json.gz']);
    const before = { ...count };
    for (let i = 0; i < 3; i++) (await run(p, drive), await run(l, drive, 'laptop'));
    expect(count).toEqual(before);
  });

  it('a file from a newer Rack is left alone and said so; my own changes still go out', async () => {
    const { drive } = pretendDrive();
    const p = await device('aaa');
    await drive.write('laptop-bbb.json.gz', JSON.stringify({ app: 'rack-sync', schema: SCHEMA_VERSION + 1, device: 'bbb', at: 1, tables: { foodLog: [['x', 1, 'bbb', { id: 'x' }]] } }));
    await p.table('foodLog').put({ id: 'mine', day: 'd' });
    expect(await run(p, drive)).toMatchObject({ problem: 'newer', sent: true });
    expect(await p.table('foodLog').count()).toBe(1);
  });

  it('a damaged file changes nothing and is read again when it was sent again', async () => {
    const { drive, files } = pretendDrive();
    const [p, l] = [await device('aaa'), await device('bbb')];
    await p.table('foodLog').put({ id: 'x', day: 'd' });
    await run(p, drive);
    const f = [...files.values()][0];
    const good = f.text;
    files.set(f.id, { ...f, text: good.slice(0, 40), md5: 'half' });
    expect((await run(l, drive, 'laptop')).problem).toBe('damaged');
    files.set(f.id, { ...f, text: good, md5: 'whole' });
    const again = await run(l, drive, 'laptop');
    expect([again.changed, again.problem]).toEqual([1, undefined]);
  });

  it('no internet half-way: nothing is lost, the next sync sends it', async () => {
    const { drive, files } = pretendDrive();
    const p = await device('aaa');
    await p.table('foodLog').put({ id: 'x', day: 'd' });
    const broken: Remote = { ...drive, write: async () => Promise.reject(new DriveError('offline', 'No internet')) };
    await expect(run(p, broken)).rejects.toThrow('No internet');
    expect(await run(p, drive)).toMatchObject({ sent: true });
    expect([...files.values()][0].text).toContain('"x"');
  });

  it('my file deleted in Drive is written again', async () => {
    const { drive, files } = pretendDrive();
    const p = await device('aaa');
    await p.table('foodLog').put({ id: 'x', day: 'd' });
    await run(p, drive);
    files.clear();
    expect(await run(p, drive)).toMatchObject({ sent: true });
    expect(files.size).toBe(1);
  });

  it('the same weigh-in on both: both devices end up with one, and it stays quiet afterwards', async () => {
    const { drive, count } = pretendDrive();
    const [p, l] = [await device('aaa'), await device('bbb')];
    await p.table('weighIns').put({ id: 'p', day: 'd', kg: 82 });
    await l.table('weighIns').put({ id: 'l', day: 'd', kg: 81.8 });
    for (let i = 0; i < 3; i++) (await run(p, drive), await run(l, drive, 'laptop'));
    expect(await p.table('weighIns').toArray()).toEqual(await l.table('weighIns').toArray());
    expect(await p.table('weighIns').count()).toBe(1);
    const before = { ...count };
    await run(p, drive);
    await run(l, drive, 'laptop');
    expect(count).toEqual(before);
  });

  it('the food database goes to Drive once, and to a laptop without it', async () => {
    const { drive, files } = pretendDrive();
    const [p, l] = [await device('aaa'), await device('bbb')];
    await p.table('catalog').put({ id: 'bls', foods: [1] } as never);
    await run(p, drive, 'phone', { ...noFoods, text: async () => 'foods' });
    await run(p, drive, 'phone', { ...noFoods, text: async () => Promise.reject(new Error('sent twice')) });
    expect([...files.values()].filter((f) => f.name === FOODS_FILE)).toHaveLength(1);
    const got: string[] = [];
    await run(l, drive, 'laptop', { ...noFoods, take: async (t) => (got.push(t), true) });
    expect(got).toEqual(['foods']);
    // Not usable (nothing was kept): it isn't loaded again every time.
    await run(l, drive, 'laptop', { ...noFoods, take: async (t) => (got.push(t), false) });
    expect(got).toHaveLength(1);
  });
});

describe('§11.1 talking to Google Drive', () => {
  it('zips and unzips', async () => {
    const text = JSON.stringify({ a: 'Hähnchen '.repeat(500) });
    const b = await zip(text);
    expect(b.size).toBeLessThan(text.length / 10);
    expect(await unzip(b)).toBe(text);
  });

  it('says what is wrong in plain words', () => {
    const err = (reason: string, message = '') => JSON.stringify({ error: { message, errors: [{ reason }] } });
    expect(driveProblem(401, '').why).toBe('signin');
    expect(driveProblem(403, err('storageQuotaExceeded')).why).toBe('full');
    expect(driveProblem(403, err('accessNotConfigured')).why).toBe('setup');
    expect(driveProblem(403, err('insufficientPermissions')).why).toBe('signin');
    expect(driveProblem(403, err('userRateLimitExceeded')).why).toBe('busy');
    expect(driveProblem(503, '<html>').why).toBe('busy');
    expect(driveProblem(404, err('notFound')).message).toContain('404, notFound');
  });

  it('makes the folder once, writes new contents in place, and gets a new access when one is refused', async () => {
    const asked: string[] = [];
    const store: { id: string; name: string; mimeType: string; md5Checksum?: string }[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
      const auth = (init.headers as Record<string, string>).Authorization;
      asked.push(`${init.method ?? 'GET'} ${new URL(url).pathname}`);
      if (auth === 'Bearer old') return new Response('', { status: 401 });
      if (init.method === 'POST') {
        const f = { id: `id${store.length + 1}`, ...(JSON.parse(init.body as string) as { name: string; mimeType: string }) };
        store.push(f);
        return Response.json(f);
      }
      if (init.method === 'PATCH') {
        const f = store.find((x) => url.includes(x.id))!;
        f.md5Checksum = `m${asked.length}`;
        return Response.json(f);
      }
      return Response.json({ files: store });
    }) as typeof fetch;
    try {
      const refused: (string | undefined)[] = [];
      let token = 'old';
      const drive = driveRemote(async (r) => (refused.push(r), r && (token = 'new'), token));
      const f = await drive.write('phone-aaa.json.gz', '{}');
      expect(refused).toContain('old');
      expect(store.map((x) => x.name)).toEqual(['Rack', 'phone-aaa.json.gz']);
      await drive.write('phone-aaa.json.gz', '{"a":1}', f.id);
      expect(store).toHaveLength(2);
      expect((await drive.list()).map((x) => x.name)).toEqual(['phone-aaa.json.gz']);
    } finally {
      globalThis.fetch = real;
    }
  });
});
