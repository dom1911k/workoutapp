import type { Dexie, DBCore, DBCoreMutateRequest, DBCoreTable } from 'dexie';
import { nextAt } from '../engine/sync';

/**
 * §11.1 writes down when each row was last changed, and on which device, in the same transaction as
 * the change itself: both are saved or neither is. It sits underneath every write in the app, so no
 * screen has to think of it. Always on, also without sync, so the times are right when it's
 * switched on later.
 */

export interface StampRow {
  /** "table/key" */
  id: string;
  at: number;
  dev: string;
  gone?: true;
}

/** Settings that belong to one device: they're not sent. (blsInfo: from the food import up to 0.9.1. taps: what I tapped on Today.) */
export const LOCAL_META = new Set(['blsInfo', 'backupPhotos', 'restoredAt', 'notifAsked', 'taps', 'openedAt', 'noteAsked']);

export const stampId = (table: string, key: string) => `${table}/${key}`;
export const synced = (table: string, key: string) => !(table === 'meta' && LOCAL_META.has(key));

const makeDevice = () => crypto.randomUUID().replace(/-/g, '').slice(0, 8);
let memory: string | undefined;
/** This device's name in the files: random, made once. */
export function deviceId(): string {
  if (memory) return memory;
  try {
    memory = localStorage.getItem('rack.device') ?? undefined;
    if (!memory) localStorage.setItem('rack.device', (memory = makeDevice()));
  } catch {
    memory ??= makeDevice();
  }
  return memory;
}

export interface Clock {
  dev: string;
  /** The newest change seen so far, from any device. */
  last: number;
}

const clocks = new WeakMap<Dexie, Clock>();
export const clockOf = (d: Dexie): Clock => clocks.get(d)!;
export const tick = (c: Clock, now = Date.now()) => (c.last = nextAt(c.last, now));

export function recordChanges(d: Dexie, tables: string[], dev: string) {
  const watched = new Set(tables);
  const clock: Clock = { dev, last: 0 };
  clocks.set(d, clock);
  // Before anything else reads or writes: the clock goes on from the newest change on this device.
  d.on('ready', async (opened) => {
    const s = (await (opened as Dexie).table('stamps').orderBy('at').last()) as StampRow | undefined;
    if (s) clock.last = Math.max(clock.last, s.at);
  });
  d.use({
    stack: 'dbcore',
    name: 'stamps',
    create: (core: DBCore): DBCore => ({
      ...core,
      transaction: (stores, mode, options) => core.transaction(mode === 'readwrite' && stores.some((s) => watched.has(s)) && !stores.includes('stamps') ? [...stores, 'stamps'] : stores, mode, options),
      table: (name) => {
        const t = core.table(name);
        return watched.has(name) ? { ...t, mutate: (req) => stamped(core, t, req, clock) } : t;
      },
    }),
  });
}

function stamped(core: DBCore, t: DBCoreTable, req: DBCoreMutateRequest, clock: Clock) {
  // An upgrade from a version before stamps existed.
  if (!(req.trans as IDBTransaction).objectStoreNames.contains('stamps')) return t.mutate(req);
  const pk = t.schema.primaryKey;
  const note = (keys: unknown[], gone: boolean) => {
    const at = tick(clock);
    const values = (keys as string[]).filter((k) => synced(t.name, k)).map((k): StampRow => ({ id: stampId(t.name, k), at, dev: clock.dev, ...(gone ? { gone: true as const } : {}) }));
    return values.length ? core.table('stamps').mutate({ type: 'put', trans: req.trans, values }) : Promise.resolve();
  };
  if (req.type === 'deleteRange')
    // Emptying a table (restoring a backup): which rows were there?
    return t
      .query({ trans: req.trans, values: false, limit: Infinity, query: { index: pk, range: req.range } })
      .then(({ result }) => t.mutate(req).then((res) => note(result, true).then(() => res)));
  const keys = req.type === 'delete' ? req.keys : req.values.map((v) => pk.extractKey!(v));
  return t.mutate(req).then((res) => note(keys, req.type === 'delete').then(() => res));
}
