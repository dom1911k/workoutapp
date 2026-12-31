import { CLEAN_START, goalAgain, isOld, settingsAgain, tablesThatGo, type CleanStart } from '../engine/cleanStart';
import type { Goal } from '../engine/goals';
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

type Restamp = (table: string, list: [key: string, stamp: Stamp][]) => Promise<void>;
const NEVER: Stamp = { at: 0, dev: '' };

/** Takes over what's newer in another device's file, all or nothing. */
export async function mergeFile(d: RackDB, file: SyncFile): Promise<Merged> {
  const names = BACKUP_TABLES.filter((t) => file.tables[t]?.length);
  const clock = clockOf(d);
  let changed = 0;
  let dropped = 0;
  if (!names.length) return { changed, dropped };
  await d.transaction('rw', [...BACKUP_TABLES, 'stamps'].map((t) => d.table(t)), async () => {
    const have = new Map((await d.stamps.toArray()).map((s) => [s.id, s as Stamp]));
    // Every write below is stamped as changed here and now. This puts back when and where it was.
    const restamp: Restamp = async (t, list) => {
      await d.stamps.bulkPut(list.map(([k, s]): StampRow => ({ id: stampId(t, k), at: s.at, dev: s.dev, ...(s.gone ? { gone: true as const } : {}) })));
      for (const [k, s] of list) have.set(stampId(t, k), s);
    };
    // §11.2 a clean start: which one counts after this merge, and which of the two devices knew of it.
    const mine = (await d.meta.get(CLEAN_START))?.value as CleanStart | undefined;
    const theirs = file.tables.meta?.find(([k]) => k === CLEAN_START);
    const arrives = !!theirs && news([theirs], () => have.get(stampId('meta', CLEAN_START))).length > 0;
    const clean = arrives ? (theirs[3] as { value: CleanStart } | null)?.value : mine;
    const knew = !!clean && (theirs?.[3] as { value: CleanStart } | null | undefined)?.value.at === clean.at;
    if (clean && arrives) dropped += await dropOld(d, clean, file, have, restamp);

    for (const t of names) {
      let rows = news(file.tables[t].filter(([k]) => synced(t, k)), (k) => have.get(stampId(t, k)));
      if (clean) {
        const old = await oldIn(d, clean, t, rows, (k) => have.get(stampId(t, k)), knew);
        if (old.length) {
          dropped += await refuse(d, t, old, restamp);
          rows = rows.filter((r) => !old.includes(r));
        }
      }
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
      const row = (key: string, r: unknown): Stamped => ({ key, row: r as Record<string, unknown>, stamp: have.get(stampId(t, key)) ?? NEVER });
      const mine = (await d.table(t).toArray()).map((r) => row(keyOf(d, t, r), r)).filter((r) => !theyKnow.has(r.key));
      const drop = doubles(t, mine, put.map((r) => row(r[0], r[3])));
      if (!drop.length) continue;
      await d.table(t).bulkDelete(drop.map((r) => r.key));
      await restamp(t, drop.map((r) => [r.key, { ...r.stamp, gone: true }]));
      dropped += drop.length;
    }
    // One of the two didn't know: its settings and goals may still count from the old day.
    if (clean && (arrives || !knew)) dropped += await carryOn(d, clean);
  });
  return { changed, dropped };
}

// ---- §11.2 The clean start reaches the other device, even one that was offline ----

/** The rows that are from before it. What belongs to a workout goes or stays with that workout. */
async function oldIn(d: RackDB, c: CleanStart, t: string, rows: SyncRow[], gone: (key: string) => Stamp | undefined, knew: boolean): Promise<SyncRow[]> {
  const live = rows.filter((r) => r[3] !== null && r[3] !== undefined);
  const flags = await Promise.all(
    live.map(async ([k, at, dev, row]) => {
      const session = t !== 'sessions' ? (row as { sessionId?: string }).sessionId : undefined;
      return session ? !(await d.sessions.get(session)) : isOld(c, t, row as Record<string, unknown>, { at, dev }, gone(k), knew);
    }),
  );
  return live.filter((_, i) => flags[i]);
}

/** Old rows from the other device don't come in, and it hears that they're gone. Where the new life has a row of its own under that key, that one stands. */
async function refuse(d: RackDB, t: string, old: SyncRow[], restamp: Restamp): Promise<number> {
  const clock = clockOf(d);
  for (const [, at] of old) clock.last = Math.max(clock.last, at);
  const own = await d.table(t).bulkGet(old.map((r) => r[0]));
  const kept = old.filter((_, i) => own[i] !== undefined);
  if (kept.length) {
    const at = tick(clock);
    await d.table(t).bulkPut(own.filter((r) => r !== undefined));
    await restamp(t, kept.map(([k]) => [k, { at, dev: clock.dev }]));
  }
  await restamp(t, old.filter((r) => !kept.includes(r)).map(([k, at, dev]) => [k, { at, dev, gone: true }]));
  return old.length;
}

/** The clean start arrives here: what's from before it goes, also what the phone never heard of. */
async function dropOld(d: RackDB, c: CleanStart, file: SyncFile, have: Map<string, Stamp>, restamp: Restamp): Promise<number> {
  let n = 0;
  for (const t of [...BACKUP_TABLES].filter((t) => t === 'meta' || tablesThatGo(c).includes(t))) {
    const theirs = new Map((file.tables[t] ?? []).map((r) => [r[0], r]));
    const mine = ((await d.table(t).toArray()) as Record<string, unknown>[])
      .map((r): SyncRow => [keyOf(d, t, r), (have.get(stampId(t, keyOf(d, t, r))) ?? NEVER).at, (have.get(stampId(t, keyOf(d, t, r))) ?? NEVER).dev, r])
      .filter(([k]) => synced(t, k));
    const gone = (k: string) => {
      const r = theirs.get(k);
      return r && stampOf(r[1], r[2], r[3]);
    };
    const old = await oldIn(d, c, t, mine, gone, false);
    if (!old.length) continue;
    await d.table(t).bulkDelete(old.map((r) => r[0]));
    await restamp(t, old.map(([k, at, dev]) => [k, { at, dev, gone: true }]));
    // The phone has a new one under the same key, e.g. today's targets: it comes in, whatever its time.
    for (const [k] of old) if (theirs.get(k)?.[3]) have.delete(stampId(t, k));
    n += old.length;
  }
  // What I tapped on Today before it, on this device.
  await d.meta.delete('taps');
  return n;
}

async function carryOn(d: RackDB, c: CleanStart): Promise<number> {
  let n = 0;
  const s = (await d.meta.get('training'))?.value as { returnDay: string; reentryStart: string; reentryWeeks: number } | undefined;
  const phase = ((await d.phases.toArray()) as unknown as { id: string; type: string; weeks: number; start?: string }[]).filter((p) => p.start && p.start >= c.day).sort((a, b) => (a.start! < b.start! ? -1 : 1))[0];
  if (s && s.returnDay < c.day) {
    await d.meta.put({ key: 'training', value: settingsAgain(s, c.day, phase?.type === 'reentry' ? phase.weeks : 0) });
    n++;
  }
  for (const g of (await d.goals.toArray()) as unknown as Goal[])
    if (g.since < c.day && g.role !== 'parked' && !g.reached) {
      await d.goals.put(goalAgain(g, c.day, phase?.id) as never);
      n++;
    }
  return n;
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
