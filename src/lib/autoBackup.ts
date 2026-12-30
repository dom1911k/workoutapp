import { App as CapApp } from '@capacitor/app';
import { db } from './db';
import { exportAll, parseBackup, rowCount } from './backup';
import { dayKey } from './day';
import { isNative, Rack, type BackupInfo, type BackupKind } from './native';
import { currentVersion } from './update';
import { BACKUPS_KEPT } from '../engine/tuning';

let lastWritten = '';

/**
 * The automatic backup: one file per day in Documents/Rack/Backups, the last 7 kept.
 * Written when the app opens and again whenever it goes to the background (if anything
 * changed), so today's file always holds the day as you left it.
 */
export async function backupNow(kind: BackupKind = 'daily', force = false): Promise<BackupInfo | null> {
  if (!isNative) return null;
  const text = JSON.stringify(await exportAll(db, await currentVersion()));
  if (kind === 'daily' && !force && text === lastWritten) return null;
  const info = await Rack.writeBackup({ text, kind, day: dayKey(), keep: BACKUPS_KEPT });
  if (kind === 'daily') lastWritten = text;
  return info;
}

/** §11.2 the copy before a clean start, read back from the folder to be sure it's there. Returns its name. */
export async function backupBeforeCleanStart(): Promise<string> {
  try {
    const all = rowCount(await exportAll(db));
    const info = await backupNow('before-clean-start');
    const file = info?.files.find((f) => f.name === info.written);
    if (!file) throw new Error('the file isn’t in the folder');
    const saved = parseBackup((await Rack.readFile({ uri: file.uri })).text);
    if (rowCount(saved) < all) throw new Error('something is missing in it');
    return file.name;
  } catch (e) {
    throw new Error(`The backup didn’t work (${(e as Error).message}). Nothing was deleted.`);
  }
}

/** Starts the automatic backup. Returns the cleanup. */
export function startAutoBackup(): () => void {
  if (!isNative) return () => undefined;
  const run = () => void backupNow().catch((e) => console.error('Backup failed', e));
  run();
  const sub = CapApp.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) run();
  });
  return () => void sub.then((s) => s.remove());
}

/** "today, 21:02", "yesterday, 21:02" or "9 Dec, 21:02". */
export function whenText(at: number, now = Date.now()): string {
  const d = new Date(at);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const ymd = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (ymd(d) === ymd(new Date(now))) return `today, ${time}`;
  if (ymd(d) === ymd(y)) return `yesterday, ${time}`;
  return `${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'short' })}, ${time}`;
}

/** "Last copy outside this phone": "never", "today", "1 day ago", "34 days ago". */
export function outsideCopyText(lastSentAt: number, now = Date.now()): string {
  if (!lastSentAt) return 'never';
  const days = Math.floor((now - lastSentAt) / 86_400_000);
  if (days <= 0) return 'today';
  return days === 1 ? '1 day ago' : `${days} days ago`;
}
