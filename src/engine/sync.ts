import { SYNC } from './tuning';

/**
 * §11.1 sync between the phone and the laptop through my own Google Drive. The rules, without
 * Drive and without the database.
 *
 * Every row has a stamp: when it was last changed, and on which device. The newest change of a row
 * wins, everywhere, whatever order the devices hear about it. Deleting is a change too, so a
 * deleted row stays deleted. Rows have random ids, so what's added on both devices never collides.
 */

export interface Stamp {
  at: number;
  dev: string;
  /** The row was deleted. */
  gone?: true;
}

/** One row in a device's file: key, stamp, device, and the row itself (null: deleted). */
export type SyncRow = [key: string, at: number, dev: string, row: unknown];

export interface SyncFile {
  app: 'rack-sync';
  /** The database version the rows come from. A device with an older Rack leaves the file alone. */
  schema: number;
  device: string;
  at: number;
  tables: Record<string, SyncRow[]>;
}

/**
 * Is `a` the later change? At the same millisecond the device name decides, the same way on both.
 * The same stamp marked as gone wins over the row itself: that's how a double is taken out (see
 * `doubles`), and only that version of it, so an edit made elsewhere in the meantime survives.
 */
export const newer = (a: Stamp, b: Stamp | undefined): boolean => !b || a.at > b.at || (a.at === b.at && (a.dev > b.dev || (a.dev === b.dev && !!a.gone && !b.gone)));

/**
 * The time for the next change. Never before a change this device has already seen, so a clock that
 * runs behind can't make an edit lose against the older text it replaced.
 */
export const nextAt = (last: number, now: number): number => Math.max(now, last + 1);

export const stampOf = (at: number, dev: string, row: unknown): Stamp => ({ at, dev, ...(row === null || row === undefined ? { gone: true as const } : {}) });

/** Which of a file's rows are news here. */
export function news(rows: SyncRow[], have: (key: string) => Stamp | undefined): SyncRow[] {
  return rows.filter(([key, at, dev, row]) => newer(stampOf(at, dev, row), have(key)));
}

type Row = Record<string, unknown>;
const on = (r: Row, ...keys: string[]) => keys.map((k) => String(r[k] ?? '')).join('|');

/**
 * Things there can only be one of, though each device made its own row: today's weigh-in on both,
 * the usual breakfast ticked on both. The same text means the same thing.
 */
const ONE_OF: Record<string, (r: Row) => string | undefined> = {
  weighIns: (r) => on(r, 'day'),
  reviews: (r) => on(r, 'week'),
  usualMeals: (r) => `${on(r, 'anchor')}|${!!r.weekend}`,
  measurements: (r) => on(r, 'day', 'kind'),
  sets: (r) => on(r, 'sessionId', 'itemKey', 'idx'),
  goals: (r) => (r.kind === 'custom' ? undefined : on(r, 'phaseId', 'kind', 'exerciseId', 'since')),
  // A usual meal ticked on both, or "skipped" on both.
  foodLog: (r) => (r.kind !== 'food' ? on(r, 'day', 'meal', 'kind') : r.source === 'usual' ? on(r, 'day', 'meal', 'mealId') : undefined),
};
export const hasDoubles = (table: string) => table in ONE_OF;

export interface Stamped {
  key: string;
  row: Row;
  stamp: Stamp;
}

/**
 * Rows to take out after a merge. `theirs` are the rows that were news here, `mine` the rows the
 * other device didn't know yet: only then were both added without knowing of each other. A second
 * helping logged on purpose, with the first one in view, stays. The newer row is kept.
 */
export function doubles(table: string, mine: Stamped[], theirs: Stamped[]): Stamped[] {
  const same = ONE_OF[table];
  if (!same) return [];
  const out = new Set<Stamped>();
  const meal = (r: Row) => on(r, 'day', 'meal');
  const eaten = (r: Row) => r.kind === 'food' && !r.planned;
  for (const a of mine)
    for (const b of theirs) {
      const k = same(a.row);
      if (k !== undefined && k === same(b.row)) out.add(newer(a.stamp, b.stamp) ? b : a);
      // A meal skipped on one device and eaten on the other was eaten.
      else if (table === 'foodLog' && meal(a.row) === meal(b.row)) {
        if (eaten(a.row) && b.row.kind !== 'food') out.add(b);
        if (eaten(b.row) && a.row.kind !== 'food') out.add(a);
      }
    }
  return [...out];
}

/** Reads a device's file. `newer`: written by a newer Rack, so this one must be updated first. */
export function parseSync(text: string, schema: number): { file: SyncFile } | { problem: 'damaged' | 'newer' } {
  let f: Partial<SyncFile>;
  try {
    f = JSON.parse(text) as Partial<SyncFile>;
  } catch {
    return { problem: 'damaged' };
  }
  if (f?.app !== 'rack-sync' || typeof f.schema !== 'number' || typeof f.device !== 'string' || !f.tables || typeof f.tables !== 'object') return { problem: 'damaged' };
  if (f.schema > schema) return { problem: 'newer' };
  for (const rows of Object.values(f.tables)) if (!Array.isArray(rows) || rows.some((r) => !Array.isArray(r) || typeof r[0] !== 'string' || !Number.isFinite(r[1]) || typeof r[2] !== 'string')) return { problem: 'damaged' };
  return { file: f as SyncFile };
}

export type Kind = 'phone' | 'laptop';

/** Each device writes only its own file, so two devices can never overwrite each other. */
export const fileName = (kind: Kind, device: string) => `${kind}-${device}.json.gz`;
export const isSyncFile = (name: string) => /^(phone|laptop)-[a-z0-9]+\.json\.gz$/.test(name);
export const FOODS_FILE = 'food-database.json.gz';
export const FOLDER = 'Rack';

/**
 * When the phone looks at Drive next, and how long it gathers its own changes. `lastOther` is when
 * the laptop last sent something, `quietLooks` how many looks in a row brought nothing, the one at opening included. Asking
 * wakes the phone's radio, so it's rare when nobody is at the laptop. The laptop always asks often.
 */
export function rhythm(kind: Kind, lastOther: number, quietLooks: number, now: number): { lookMs: number; sendMs: number } {
  if (kind === 'laptop' || now - lastOther < SYNC.inUseMs) return { lookMs: SYNC.everyMs, sendMs: SYNC.afterChangeMs };
  return { lookMs: Math.min(SYNC.everyMs * 2 ** Math.max(0, quietLooks - 1), SYNC.quietEveryMs), sendMs: SYNC.quietAfterChangeMs };
}
