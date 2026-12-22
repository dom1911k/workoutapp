import { doubles, hasDoubles, news, stampOf, type Stamp, type Stamped, type SyncFile, type SyncRow } from '../engine/sync';
import { BACKUP_TABLES, SCHEMA_VERSION, type RackDB } from './db';
import { clockOf, stampId, synced, tick, type StampRow } from './stamps';

/** §11.1 a device's file out of the database, and another device's file into it. */

/** In `syncState`: sync is switched on, on this device. */
export const SYNC_ON = 'on';
/** In localStorage: the last sync that worked. */
export const LAST_SYNC = 'rack.lastSync';
/** §11 what's in Drive is a copy outside this phone too, without photos. 0 while sync is off. */
export const lastSyncAt = async (d: RackDB): Promise<number> => ((await d.syncState.get(SYNC_ON))?.value ? Number(localStorage.getItem(LAST_SYNC)) || 0 : 0);

const keyOf = (d: RackDB, table: string, row: unknown) => (row as Record<string, string>)[d.table(table).schema.primKey.keyPath as string];

/** When sync is switched on: rows from before stamps existed get one. */
export async function stampOld(d: RackDB): Promise<number> {
  const at = tick(clockOf(d));
  let n = 0;
  await d.transaction('rw', [...BACKUP_TABLES, 'stamps'].map((t) => d.table(t)), async () => {
    const have = new Set(await d.stamps.toCollection().primaryKeys());
    for (const t of BACKUP_TABLES) {
      const fresh = ((await d.table(t).toCollection().primaryKeys()) as string[]).filter((k) => synced(t, k) && !have.has(stampId(t, k)));
      if (fresh.length) await d.stamps.bulkPut(fresh.map((k) => ({ id: stampId(t, k), at, dev: clockOf(d).dev })));
      n += fresh.length;
    }
  });
  return n;
}

/** Everything this device knows, and the time of the newest change in it. */
export async function buildFile(d: RackDB): Promise<{ file: SyncFile; upTo: number }> {
  const tables: Record<string, SyncRow[]> = {};
  let upTo = 0;
  await d.transaction('r', [...BACKUP_TABLES, 'stamps'].map((t) => d.table(t)), async () => {
    const stamps = await d.stamps.toArray();
    const rows = new Map<string, unknown>();
    for (const t of BACKUP_TABLES) for (const r of await d.table(t).toArray()) rows.set(stampId(t, keyOf(d, t, r)), r);
    for (const s of stamps) {
      const cut = s.id.indexOf('/');
      const table = s.id.slice(0, cut);
      (tables[table] ??= []).push([s.id.slice(cut + 1), s.at, s.dev, s.gone ? null : (rows.get(s.id) ?? null)]);
      upTo = Math.max(upTo, s.at);
    }
  });
  return { file: { app: 'rack-sync', schema: SCHEMA_VERSION, device: clockOf(d).dev, at: Date.now(), tables }, upTo };
}

/** Changes made here since the last upload. */
export const unsent = async (d: RackDB, sentUpTo: number) => {
  const dev = clockOf(d).dev;
  return d.stamps.where('at').above(sentUpTo).filter((s) => s.dev === dev).count();
};

export interface Merged {
  /** Rows taken over. */
  changed: number;
  /** Doubles taken out: the other device needs to hear about that. */
  dropped: number;
}

/** Takes over what's newer in another device's file, all or nothing. */
export async function mergeFile(d: RackDB, file: SyncFile): Promise<Merged> {
  const names = BACKUP_TABLES.filter((t) => file.tables[t]?.length);
  const clock = clockOf(d);
  let changed = 0;
  let dropped = 0;
  if (!names.length) return { changed, dropped };
  await d.transaction('rw', [...names, 'stamps'].map((t) => d.table(t)), async () => {
    const have = new Map((await d.stamps.toArray()).map((s) => [s.id, s as Stamp]));
    // Every write below is stamped as changed here and now. This puts back when and where it was.
    const restamp = async (t: string, list: [key: string, stamp: Stamp][]) => {
      await d.stamps.bulkPut(list.map(([k, s]): StampRow => ({ id: stampId(t, k), at: s.at, dev: s.dev, ...(s.gone ? { gone: true as const } : {}) })));
      for (const [k, s] of list) have.set(stampId(t, k), s);
    };
    for (const t of names) {
      const rows = news(file.tables[t].filter(([k]) => synced(t, k)), (k) => have.get(stampId(t, k)));
      if (!rows.length) continue;
      const stamped = rows.map(([k, at, dev, row]): [string, Stamp] => [k, stampOf(at, dev, row)]);
      const put = rows.filter((r) => r[3] !== null && r[3] !== undefined);
      const gone = stamped.filter(([, s]) => s.gone).map(([k]) => k);
      if (put.length) await d.table(t).bulkPut(put.map((r) => r[3]));
      if (gone.length) await d.table(t).bulkDelete(gone);
      await restamp(t, stamped);
      for (const [, s] of stamped) clock.last = Math.max(clock.last, s.at);
      changed += rows.length;

      if (!put.length || !hasDoubles(t)) continue;
      const theyKnow = new Set(file.tables[t].map((r) => r[0]));
      const row = (key: string, r: unknown): Stamped => ({ key, row: r as Record<string, unknown>, stamp: have.get(stampId(t, key)) ?? { at: 0, dev: '' } });
      const mine = (await d.table(t).toArray()).map((r) => row(keyOf(d, t, r), r)).filter((r) => !theyKnow.has(r.key));
      const drop = doubles(t, mine, put.map((r) => row(r[0], r[3])));
      if (!drop.length) continue;
      await d.table(t).bulkDelete(drop.map((r) => r.key));
      await restamp(t, drop.map((r) => [r.key, { ...r.stamp, gone: true }]));
      dropped += drop.length;
    }
  });
  return { changed, dropped };
}

/**
 * After restoring a backup (inside its transaction). On a device that syncs, going back is a change
 * like any other and the other device follows. On one that doesn't, the rows are as old as the
 * backup.
 */
export async function stampRestored(d: RackDB, exportedAt: number) {
  if ((await d.syncState.get(SYNC_ON))?.value) return;
  await d.stamps.toCollection().modify((s: StampRow) => {
    s.at = exportedAt;
  });
}

/**
 * Empties this device before it takes over what's in Drive: the rows go without a trace, as if
 * they had never been here, so nothing of it is deleted elsewhere.
 */
export async function forgetAll(d: RackDB) {
  await d.transaction('rw', [...BACKUP_TABLES, 'stamps'].map((t) => d.table(t)), async () => {
    const keep = (await d.meta.toArray()).filter((m) => !synced('meta', m.key));
    for (const t of BACKUP_TABLES) await d.table(t).clear();
    await d.meta.bulkPut(keep);
    await d.stamps.clear();
  });
}
