import { listName } from '../engine/ai';
import { mealNumbers, roughGuess, type Entry, type Fill, type MealItem, type PlateSize, type ProteinLevel } from '../engine/food';
import { AI_PHOTO_LONG_SIDE, AI_PHOTO_QUALITY, AI_STALE_SENDING_MIN, RESTORE_KEEPS_PHOTOS_DAYS } from '../engine/tuning';
import { estimateMeal } from './ai';
import { RESTORED_AT } from './backup';
import { claudeCleanup, forgetAsk, mealMessage, pastedMeal, rememberAsk, sendToClaude, type Sent } from './claudeApp';
import { addDays, dayKey } from './day';
import { db, getMeta, newId } from './db';
import { demo } from './demo';
import { addEntry, deleteEntry, saveEntry } from './food';
import { isNative, Rack } from './native';

/**
 * §6.6 meal photos: photo first, details later. The photo is shrunk on the phone before it's
 * stored (1120 px on the long side, no location or other metadata), sent once to estimate the
 * meal, and deleted afterwards unless I keep it in my diary. The same table holds progress photos
 * (§7) and photos on my notes (§9). Photos are in backups only when that's switched on.
 */

export interface PhotoRow {
  id: string;
  day: string;
  at: number;
  /** Base64 JPEG. */
  data: string;
  width?: number;
  height?: number;
}

export const getPhoto = async (id?: string) => (id ? ((await db.photos.get(id)) as unknown as PhotoRow | undefined) : undefined);
export const photoUrl = (p: PhotoRow) => `data:image/jpeg;base64,${p.data}`;

/** The camera app (or the gallery), then the photo shrunk and upright. Undefined if cancelled. */
export async function takePhoto(from: 'camera' | 'gallery' = 'camera'): Promise<{ data: string; width?: number; height?: number } | undefined> {
  if (isNative) {
    const o = { longSide: AI_PHOTO_LONG_SIDE, quality: AI_PHOTO_QUALITY };
    const r = from === 'gallery' ? await Rack.pickPhoto(o) : await Rack.takePhoto(o);
    return r.cancelled || !r.data ? undefined : { data: r.data, width: r.width, height: r.height };
  }
  if (demo) return demoPhoto();
  return undefined;
}

/**
 * §6.6 "Photo first, details later": the meal is in the diary as "Dinner, to fill in" straight
 * away. Works offline and without a key; nothing counts until it's filled in.
 */
export async function photoFirst(day: string, meal: string, mealName: string, photo: { data: string; width?: number; height?: number }): Promise<Entry> {
  const p: PhotoRow = { id: newId(), day, at: Date.now(), ...photo };
  await db.photos.put(p as never);
  return addEntry({ day, meal, kind: 'food', name: `${mealName}, to fill in`, fill: { photoId: p.id, state: 'waiting' } });
}

const entry = async (id: string) => (await db.foodLog.get(id)) as unknown as Entry | undefined;

/**
 * Sends the photo with the two optional hints. Runs on its own, not tied to a screen: the
 * answer lands on the entry, so I can put the phone away and check the list later.
 */
export async function sendFill(id: string, hints: { plateG?: number; note?: string }): Promise<void> {
  const e = await entry(id);
  if (!e?.fill) return;
  const photo = await getPhoto(e.fill.photoId);
  if (!photo) return saveEntry({ ...e, fill: { ...e.fill, state: 'failed', failed: 'error' } });
  const sentAt = Date.now();
  const fill: Fill = { photoId: e.fill.photoId, state: 'sending', sentAt, ...(hints.plateG ? { plateG: hints.plateG } : {}), ...(hints.note?.trim() ? { note: hints.note.trim() } : {}) };
  await saveEntry({ ...e, fill });
  const r = await estimateMeal({ photo: photo.data, plateG: fill.plateG, note: fill.note });
  // Filled in some other way meanwhile, or deleted: the answer isn't needed any more.
  const now = await entry(id);
  if (!now?.fill || now.fill.state !== 'sending' || now.fill.sentAt !== sentAt) return;
  await saveEntry({ ...now, fill: r.ok ? { ...fill, state: 'ready', proposal: r.proposal } : { ...fill, state: 'failed', failed: r.why } });
}

/**
 * Part B: the photo and the request to the Claude app. The entry remembers it was sent, so the
 * paste button is there when I come back, even if Android closed Rack in between.
 */
export async function askFillInClaude(id: string, mealName: string, hints: { plateG?: number; note?: string }): Promise<Sent | undefined> {
  const e = await entry(id);
  if (!e?.fill) return undefined;
  const photo = await getPhoto(e.fill.photoId);
  if (!photo) return undefined;
  const plateG = hints.plateG || undefined;
  const note = hints.note?.trim() || undefined;
  const text = await mealMessage({ photo: true, plateG, note });
  const sent = await sendToClaude(text, photo.data);
  const { failed: _failed, ...fill } = e.fill;
  await saveEntry({ ...e, fill: { ...fill, state: 'waiting', asked: Date.now(), ...(plateG ? { plateG } : {}), ...(note ? { note } : {}) } });
  rememberAsk({ kind: 'fill', at: Date.now(), id, mealName });
  return sent;
}

/** Claude's pasted answer onto the entry, as the list to check. False if it isn't usable. */
export async function pasteFill(id: string, pasted: string): Promise<boolean> {
  const proposal = await pastedMeal(pasted, true);
  const e = await entry(id);
  if (!proposal || !e?.fill) return false;
  const { asked: _asked, failed: _failed, ...fill } = e.fill;
  await saveEntry({ ...e, fill: { ...fill, state: 'ready', proposal } });
  forgetAsk();
  void claudeCleanup();
  return true;
}

/** The checked list into the diary. The photo is deleted unless I keep it. */
export async function finishFill(e: Entry, o: { items: MealItem[]; name?: string; keepPhoto: boolean }): Promise<Entry> {
  const photoId = e.fill?.photoId;
  const { fill: _fill, ...rest } = e;
  const done: Entry = { ...rest, name: o.name?.trim() || listName(o.items), items: o.items, ...mealNumbers(o.items), estimate: true, source: 'ai', ...(o.keepPhoto && photoId ? { photoId } : {}) };
  await saveEntry(done);
  if (photoId && !o.keepPhoto) await db.photos.delete(photoId);
  return done;
}

/** The rough guess instead (§6.6 "fall back to the rough guess without drama"). */
export async function roughFill(e: Entry, size: PlateSize, protein: ProteinLevel, keepPhoto = false): Promise<Entry> {
  const photoId = e.fill?.photoId;
  const { fill: _fill, items: _items, ...rest } = e;
  const g = roughGuess(size, protein);
  const label = { small: 'Small', normal: 'Normal', big: 'Big' }[size];
  const done: Entry = { ...rest, name: `${label} plate, ${protein} protein`, ...g, estimate: true, source: 'rough', ...(keepPhoto && photoId ? { photoId } : {}) };
  await saveEntry(done);
  if (photoId && !keepPhoto) await db.photos.delete(photoId);
  return done;
}

/** A photo kept in the diary, taken out again. */
export async function removePhoto(e: Entry): Promise<void> {
  const { photoId, ...rest } = e;
  await saveEntry(rest);
  if (photoId) await db.photos.delete(photoId);
}

/**
 * At start: a request still "sending" from before was cut off when the app closed, so it can be
 * sent again. And photos nothing points to any more (their entry was deleted) are removed, except
 * in the weeks after a restore.
 */
export async function tidyPhotos(now = Date.now(), today = dayKey(now)): Promise<void> {
  // The copy shared with the Claude app (Part B) isn't needed after a restart.
  void claudeCleanup();
  const recent = (await db.foodLog.where('day').aboveOrEqual(addDays(today, -7)).toArray()) as unknown as Entry[];
  for (const e of recent) {
    if (e.fill?.state === 'sending' && now - (e.fill.sentAt ?? 0) > AI_STALE_SENDING_MIN * 60_000) await saveEntry({ ...e, fill: { ...e.fill, state: 'waiting' } });
  }
  // A backup was restored lately: going back to the copy from before it needs these photos.
  if (now - (await getMeta<number>(RESTORED_AT, 0)) < RESTORE_KEEPS_PHOTOS_DAYS * 86_400_000) return;
  const used = new Set<string>();
  await db.foodLog.each((r) => {
    const e = r as unknown as Entry;
    if (e.fill?.photoId) used.add(e.fill.photoId);
    if (e.photoId) used.add(e.photoId);
  });
  // §7 progress photos and §9 photos on my notes are kept, of course.
  for (const t of ['measurements', 'notesThatWorked'] as const) await db.table(t).each((r: { photoId?: string }) => void (r.photoId && used.add(r.photoId)));
  const orphans = (await db.photos.toCollection().primaryKeys()).filter((id) => !used.has(id));
  // A photo taken a moment ago may not have its entry yet: leave the last minute alone.
  const old = ((await db.photos.bulkGet(orphans)) as unknown as (PhotoRow | undefined)[]).filter((p) => p && now - p.at > 60_000).map((p) => p!.id);
  if (old.length) await db.photos.bulkDelete(old);
}

/** For the screenshot tool: a plate drawn on a canvas. */
function demoPhoto(): { data: string; width: number; height: number } {
  const c = document.createElement('canvas');
  c.width = 560;
  c.height = 420;
  const g = c.getContext('2d')!;
  g.fillStyle = '#6b5440';
  g.fillRect(0, 0, 560, 420);
  g.fillStyle = '#f2efe8';
  g.beginPath();
  g.ellipse(280, 210, 200, 170, 0, 0, Math.PI * 2);
  g.fill();
  const blob = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, r, r * 0.8, 0.4, 0, Math.PI * 2);
    g.fill();
  };
  blob(220, 190, 80, '#fbfaf5');
  blob(330, 170, 70, '#7a3b1e');
  blob(330, 270, 45, '#c8452c');
  blob(220, 285, 30, '#6f8f3a');
  return { data: c.toDataURL('image/jpeg', 0.8).split(',')[1], width: 560, height: 420 };
}

/** The photo entry taken out, with its photo (a saved meal was logged in its place, or Delete). */
export async function dropFill(e: Entry): Promise<void> {
  await deleteEntry(e.id);
  if (e.fill?.photoId) await db.photos.delete(e.fill.photoId);
}
