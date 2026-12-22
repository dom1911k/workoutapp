import type { RackDB } from './db';
import { BACKUP_TABLES, SCHEMA_VERSION } from './db';
import { stampRestored } from './syncDb';

/**
 * A backup is every table, as JSON, in one file. The same format is used for the automatic
 * daily backups, "Send backup" and the full export. The AI key is never in it (it lives in
 * the phone's keystore, not in the database). The imported food database isn't in it either
 * (see LOCAL_ONLY in db.ts), and photos are in it only when I switch that on (§11).
 */
export interface Backup {
  app: 'rack';
  /** The file format. Only changes if the outer shape changes. */
  format: 1;
  /** The database version the rows come from. Older ones are upgraded on import. */
  schema: number;
  exportedAt: number;
  appVersion?: string;
  /** Photos are only included when that's switched on (Data → "Photos in backups"). */
  photos: boolean;
  tables: Record<string, unknown[]>;
}

/** §11 "Photos are only included if I switch that on". Off by default. */
export const BACKUP_PHOTOS = 'backupPhotos';
/** When a backup was last restored: tidyPhotos leaves loose photos alone for a while after it. */
export const RESTORED_AT = 'restoredAt';

export async function exportAll(d: RackDB, appVersion?: string, now = Date.now()): Promise<Backup> {
  const tables: Record<string, unknown[]> = {};
  const photos = (await d.meta.get(BACKUP_PHOTOS))?.value === true;
  const names = photos ? [...BACKUP_TABLES, 'photos'] : BACKUP_TABLES;
  await d.transaction('r', names.map((t) => d.table(t)), async () => {
    for (const t of names) tables[t] = await d.table(t).toArray();
  });
  return { app: 'rack', format: 1, schema: SCHEMA_VERSION, exportedAt: now, appVersion, photos, tables };
}

/** Parses and checks a backup file. Throws an error that says what to do next. */
export function parseBackup(text: string): Backup {
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    throw new Error('This file can’t be read as a backup. Pick a file named rack-….json.');
  }
  const b = o as Partial<Backup>;
  if (!b || typeof b !== 'object' || b.app !== 'rack' || !b.tables || typeof b.tables !== 'object') {
    throw new Error('This isn’t a Rack backup. Pick a file named rack-….json.');
  }
  if (b.format !== 1 || typeof b.schema !== 'number' || b.schema > SCHEMA_VERSION) {
    throw new Error('This backup comes from a newer version of Rack. Update the app first (Settings → App updates), then try again.');
  }
  for (const [name, rows] of Object.entries(b.tables)) {
    if (!Array.isArray(rows)) throw new Error(`The backup is damaged (the ${name} part isn’t a list). Try an older backup.`);
  }
  return b as Backup;
}

/** How many rows a backup holds, for "This backup has 412 entries from 16 Dec". */
export const rowCount = (b: Backup) => Object.values(b.tables).reduce((n, rows) => n + rows.length, 0);

/**
 * Replaces everything with the backup's contents, in one go: if anything fails, nothing
 * changes. Tables the backup doesn't know (it's older) are emptied; tables this version
 * doesn't know (never happens with a parsed backup) are ignored.
 *
 * Photos are the exception: the backup's are added and the phone's stay. The copy made just before
 * a restore has no photos unless they're switched on, so deleting them here would lose them for
 * good. tidyPhotos clears the ones nothing points to, RESTORE_KEEPS_PHOTOS_DAYS later.
 */
export async function importAll(d: RackDB, b: Backup, now = Date.now()): Promise<void> {
  const photos = b.photos && Array.isArray(b.tables.photos) ? b.tables.photos : [];
  await d.transaction('rw', [...BACKUP_TABLES, 'photos', 'stamps', 'syncState'].map((t) => d.table(t)), async () => {
    for (const t of BACKUP_TABLES) {
      await d.table(t).clear();
      const rows = b.tables[t];
      if (rows?.length) await d.table(t).bulkAdd(rows);
    }
    if (photos.length) await d.table('photos').bulkPut(photos);
    await d.meta.put({ key: RESTORED_AT, value: now });
    await stampRestored(d, b.exportedAt);
  });
}

/** "rack-2026-12-16.json" */
export function backupFileName(day: string): string {
  return `rack-${day}.json`;
}
