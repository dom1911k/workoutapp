import { fileName, FOODS_FILE, isSyncFile, parseSync, type Kind } from '../engine/sync';
import { SCHEMA_VERSION, type RackDB } from './db';
import type { Remote, RemoteFile } from './drive';
import { clockOf } from './stamps';
import { buildFile, mergeFile, unsent } from './syncDb';

/**
 * §11.1 one sync: look what's in Drive, take over what the other devices changed, send what I
 * changed. Each device writes only its own file, so nothing can be overwritten by the other one,
 * and a sync cut off half-way is simply done again.
 */

export interface Other {
  kind: Kind;
  device: string;
  /** When it last sent something. */
  at: number;
}
export interface Round {
  changed: number;
  sent: boolean;
  others: Other[];
  /** A file from a newer Rack (this one needs the update first), or one that can't be read. */
  problem?: 'newer' | 'damaged';
}
/** The food database, for a laptop that doesn't have it. */
export interface Foods {
  text(): Promise<string | undefined>;
  take(text: string): Promise<boolean>;
}

const get = async <T>(d: RackDB, key: string, or: T) => ((await d.syncState.get(key))?.value as T | undefined) ?? or;
const set = (d: RackDB, key: string, value: unknown) => d.syncState.put({ key, value });

export const otherOf = (f: RemoteFile): Other => ({ kind: f.name.startsWith('phone') ? 'phone' : 'laptop', device: f.name.split(/[-.]/)[1], at: f.at });
/** The other devices' files. */
export const othersIn = (files: RemoteFile[], me: string) => files.filter((f) => isSyncFile(f.name)).filter((f) => otherOf(f).device !== me);

export const sentUpTo = async (d: RackDB) => (await get<{ upTo: number } | null>(d, 'mine', null))?.upTo ?? 0;

export async function syncRound(d: RackDB, drive: Remote, kind: Kind, foods: Foods): Promise<Round> {
  const me = clockOf(d).dev;
  const files = await drive.list();
  const out: Round = { changed: 0, sent: false, others: othersIn(files, me).map(otherOf) };

  // What's new from the others. A file that hasn't changed since last time isn't even loaded.
  const seen = await get<Record<string, string>>(d, 'seen', {});
  let dropped = 0;
  for (const f of othersIn(files, me)) {
    if (seen[f.id] === f.md5) continue;
    const r = parseSync(await drive.read(f.id), SCHEMA_VERSION);
    if ('problem' in r) {
      out.problem = r.problem;
      continue;
    }
    const m = await mergeFile(d, r.file);
    out.changed += m.changed;
    dropped += m.dropped;
    seen[f.id] = f.md5;
    await set(d, 'seen', seen);
  }

  // What's new here. My file is written again if it's missing (deleted in Drive).
  const own = files.find((f) => f.name === fileName(kind, me));
  if (!own || dropped || (await unsent(d, await sentUpTo(d)))) {
    const { file, upTo } = await buildFile(d);
    await drive.write(fileName(kind, me), JSON.stringify(file), own?.id);
    await set(d, 'mine', { upTo });
    out.sent = true;
  }

  const catalog = files.find((f) => f.name === FOODS_FILE);
  // Only by its key: the food database is big, and this is asked at every sync.
  const here = !!(await d.table('catalog').where(':id').equals('bls').count());
  if (catalog && !here && seen[catalog.id] !== catalog.md5) {
    await foods.take(await drive.read(catalog.id));
    // One that can't be used isn't loaded again and again.
    seen[catalog.id] = catalog.md5;
    await set(d, 'seen', seen);
  }
  if (!catalog && here) {
    const text = await foods.text();
    if (text) await drive.write(FOODS_FILE, text);
  }
  return out;
}
