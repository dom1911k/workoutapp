import { useSyncExternalStore } from 'react';
import { App as CapApp } from '@capacitor/app';
import Dexie from 'dexie';
import { parseSync, rhythm, type Kind } from '../engine/sync';
import { backupNow } from './autoBackup';
import { blsText, takeBls } from './catalog';
import { RESTORED_AT } from './backup';
import { db, getMeta, SCHEMA_VERSION, setMeta } from './db';
import { DriveError, driveRemote, type Remote, type Why } from './drive';
import { forgetGoogle, googleToken, loadGoogle } from './googleAccess';
import { isNative } from './native';
import { syncReminders } from './reminders';
import { clockOf } from './stamps';
import { forgetAll, LAST_SYNC, stampOld, SYNC_ON, unsent } from './syncDb';
import { otherOf, othersIn, sentUpTo, syncRound, type Other, type Round } from './syncRound';

/**
 * §11.1 when to sync, and what the screens show about it. It runs at the start, a few seconds
 * after a change, when Rack comes back on screen, and now and then while it's open. Everything is
 * saved on this device first, always; Drive only carries it to the other one.
 */

export interface SyncStatus {
  /** Undefined until it's known (a moment at the start). */
  on?: boolean;
  busy: boolean;
  /** The last sync that worked. */
  at?: number;
  /** Changes made here that aren't in Drive yet. */
  unsent: number;
  others: Other[];
  problem?: { why: Why | 'newer' | 'damaged'; text: string };
}

const KIND: Kind = isNative ? 'phone' : 'laptop';
let status: SyncStatus = { busy: false, unsent: 0, others: [] };
const listeners = new Set<() => void>();
const set = (s: Partial<SyncStatus>) => {
  status = { ...status, ...s };
  listeners.forEach((l) => l());
};
export const useSync = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => status,
  );
/** The screenshot tool shows the states with this. */
export const showSync = set;

const drive = driveRemote((refused) => googleToken({ refused }));
const round = (from: Remote = drive) => syncRound(db, from, KIND, { text: blsText, take: takeBls });
const problemOf = (e: unknown): SyncStatus['problem'] => (e instanceof DriveError ? { why: e.why, text: e.message } : { why: 'other', text: `Sync didn’t work (${(e as Error).message}).` });
const problemText = (p: Round['problem']): SyncStatus['problem'] =>
  p === 'newer'
    ? { why: 'newer', text: isNative ? 'The laptop uses a newer Rack. Update the app here (Settings), then they sync again.' : 'The phone uses a newer Rack. Reload this page.' }
    : p === 'damaged'
      ? { why: 'damaged', text: 'The other device’s file in Drive can’t be read. It’s sent again with its next change.' }
      : undefined;

async function finished(r: Round) {
  localStorage.setItem(LAST_SYNC, String(Date.now()));
  set({ at: Date.now(), others: r.others, problem: problemText(r.problem) });
  quietLooks = r.changed ? 0 : quietLooks + 1;
  // Meals logged on the laptop keep the phone's reminders quiet, and new meal times move them.
  if (r.changed) await syncReminders();
}

// ---- The rhythm: often while the other device is in use, rarely otherwise ----

const visible = () => document.visibilityState === 'visible';
let quietLooks = 0;
/** Just connected here: the other device is about to be, too. */
let joined = 0;
let looking: ReturnType<typeof setTimeout> | undefined;
let sending: ReturnType<typeof setTimeout> | undefined;
const pace = () => rhythm(KIND, Math.max(joined, ...status.others.map((o) => o.at)), quietLooks, Date.now());
/** The next sync by itself: soon if something here isn't sent yet, otherwise a look for news. Never in the background. */
function plan() {
  clearTimeout(looking);
  clearTimeout(sending);
  if (!status.on || !started) return;
  if (visible()) looking = setTimeout(() => void syncNow(), pace().lookMs);
  if (status.unsent && !status.problem) sending = setTimeout(() => void syncNow(), pace().sendMs);
}

let started = false;
let running: Promise<void> | undefined;
let again = false;
/** One sync. If one is running, another follows right after it. Never throws: problems are shown. */
export function syncNow(): Promise<void> {
  if (!status.on) return Promise.resolve();
  if (running) return (again = true), running;
  const go = async () => {
    set({ busy: true });
    try {
      // Two tabs with Rack open: one at a time.
      await navigator.locks.request('rack-sync', async () => finished(await round()));
    } catch (e) {
      quietLooks++;
      set({ problem: problemOf(e) });
      // Loaded ahead of the click on "Sign in", so the browser lets Google's window open.
      if (!isNative && status.problem?.why === 'signin') void loadGoogle().catch(() => undefined);
    }
    await count();
    set({ busy: false });
  };
  running = go().finally(() => {
    running = undefined;
    if (again) (again = false), void syncNow();
    else plan();
  });
  return running;
}

const count = async () => set({ unsent: await unsent(db, await sentUpTo(db)) });

/** The button "Sign in": Google's window, then a sync. */
export async function signIn(): Promise<void> {
  try {
    await googleToken({ ask: true });
    await syncNow();
  } catch (e) {
    set({ problem: problemOf(e) });
  }
}

export class NothingInDrive extends Error {}

/**
 * Switches sync on. The first device sends everything it has. A device that joins later takes over
 * what's in Drive: `replace` is asked first if it has data of its own, since that is replaced.
 */
export async function switchOn(replace: (others: Other[]) => Promise<boolean>): Promise<boolean> {
  await googleToken({ ask: true });
  let from = drive;
  if (!(await db.syncState.get('mine'))) {
    const files = othersIn(await drive.list(), clockOf(db).dev);
    if (files.length) {
      const mine = await getMeta('setupDone', false);
      if (mine && !(await replace(files.map(otherOf)))) return false;
      // Everything is loaded and readable before anything here is replaced.
      const texts = new Map<string, string>();
      for (const f of files) texts.set(f.id, await drive.read(f.id));
      const read = [...texts.values()].map((t) => parseSync(t, SCHEMA_VERSION));
      if (!read.some((r) => 'file' in r)) throw new DriveError('other', problemText(read.some((r) => 'problem' in r && r.problem === 'newer') ? 'newer' : 'damaged')!.text);
      from = { ...drive, read: async (id) => texts.get(id) ?? drive.read(id) };
      if (mine && isNative) await backupNow('before-restore');
      await db.syncState.clear();
      await forgetAll(db);
      // Going back to the copy from before needs its photos: they stay for a while (lib/photos.ts).
      if (mine) await setMeta(RESTORED_AT, Date.now());
    } else if (!isNative) throw new NothingInDrive();
  }
  await stampOld(db);
  const r = await navigator.locks.request('rack-sync', () => round(from));
  await db.syncState.put({ key: SYNC_ON, value: true });
  set({ on: true });
  joined = Date.now();
  await finished(r);
  await count();
  plan();
  return true;
}

/** This device keeps its data and stops syncing. What's in Drive stays there. */
export async function switchOff(): Promise<void> {
  await db.syncState.delete(SYNC_ON);
  set({ on: false, problem: undefined });
  plan();
}

/** Everything of Rack off this laptop: the data, the sign-in, the device's name. Drive and the phone keep theirs. */
export async function clearLaptop(): Promise<void> {
  if (isNative) return;
  set({ on: false });
  forgetGoogle();
  await db.delete();
  for (const k of Object.keys(localStorage)) if (k.startsWith('rack.')) localStorage.removeItem(k);
  location.reload();
}

/** Is sync on here? Known before the first screen is shown. */
export async function readSync(): Promise<boolean> {
  const on = !!(await db.syncState.get(SYNC_ON))?.value;
  set({ on, at: Number(localStorage.getItem(LAST_SYNC)) || undefined });
  if (on) await count();
  return on;
}

/** Keeps this device and Drive in step while Rack is open. Returns the cleanup. */
export function startSync(): () => void {
  started = true;
  void readSync().then(syncNow);
  let counting: ReturnType<typeof setTimeout> | undefined;
  const changed = () => {
    if (!status.on || running) return;
    clearTimeout(counting);
    counting = setTimeout(async () => {
      await count();
      clearTimeout(sending);
      if (status.unsent) sending = setTimeout(() => void syncNow(), pace().sendMs);
    }, 200);
  };
  // Back on screen: one look, also when Android reports it twice. Off screen: what isn't sent yet goes now.
  const seen = () => {
    quietLooks = 0;
    if (visible()) return void (running || syncNow());
    clearTimeout(looking);
    if (status.unsent) void syncNow();
  };
  // Closing the laptop's tab with something not sent: the browser asks first.
  const leaving = (e: BeforeUnloadEvent) => {
    if (status.on && status.unsent) e.preventDefault();
  };
  const online = () => void syncNow();
  Dexie.on('storagemutated', changed);
  document.addEventListener('visibilitychange', seen);
  window.addEventListener('online', online);
  if (!isNative) window.addEventListener('beforeunload', leaving);
  const sub = CapApp.addListener('resume', () => visible() && void (running || syncNow()));
  return () => {
    started = false;
    clearTimeout(counting);
    plan();
    Dexie.on('storagemutated').unsubscribe(changed);
    document.removeEventListener('visibilitychange', seen);
    window.removeEventListener('online', online);
    window.removeEventListener('beforeunload', leaving);
    void sub.then((s) => s.remove());
  };
}
