import { dayKey } from '../lib/day';
import type { Keep, PotShare } from './pots';
import { EAT_GAP, ROUGH_KCAL, ROUGH_PROTEIN_G, SAME_MEAL_MIN } from './tuning';

/** §6.1, §6.2 my meals and their order, what's logged, and whether a day is complete. */

export interface Anchor {
  id: string;
  name: string;
  /** "09:00". Only for old backups and older versions: see `inOrder`. */
  time: string;
  /** Share of the day's food (§6.5). */
  share: number;
  /** Breakfast, lunch and dinner by default: a day is complete when these are logged or skipped. */
  main: boolean;
}

/** The slot for snacks, drinks and alcohol (§6.1). */
export const BETWEEN = 'between';

/** Carbs and fat travel along, one tap away (§6.5); only calories and protein are shown up front. */
export interface Macros {
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export interface MealItem extends Macros {
  name: string;
  /** §6.4 its German name: the small line below, and what it says on the shelf. */
  de?: string;
  /** Weighed items: the grams (or ml), the food they came from, and its numbers per 100 g. */
  grams?: number;
  foodId?: string;
  per100?: Macros;
  /** "raw/dry" or "cooked" (§6.3). */
  prep?: 'raw' | 'cooked';
  /** §6.6 nothing in my foods or the database fitted, so these are the AI helper's own numbers. */
  guess?: boolean;
  /** I gave it another name, which counts everywhere. */
  named?: boolean;
  /** §6.6 the AI helper's food keeps its own name; this is the food its numbers come from. */
  from?: string;
}

export type EntryKind = 'food' | 'skipped' | 'unknown';

export interface Entry {
  id: string;
  day: string;
  /** An anchor id, or "between". */
  meal: string;
  /** When it was eaten: the moment I logged it, unless I changed "Eaten at". */
  at: number;
  kind: EntryKind;
  name?: string;
  /** §6.4 one food from the database: its German name, as small print. */
  de?: string;
  /** I gave it another name, which counts everywhere. */
  named?: boolean;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  /** A rough guess, shown with a small "~" (§6.2). */
  estimate?: boolean;
  items?: MealItem[];
  /** Where it came from: usual meal, saved meal, rough guess, plain numbers, a food, a copy. */
  source?: 'usual' | 'saved' | 'rough' | 'numbers' | 'copy' | 'food' | 'ai';
  mealId?: string;
  /** One food by weight: how much, and which food. */
  grams?: number;
  foodId?: string;
  /** Filled in ahead (§6.2 planning): counts as missing until confirmed with one tap. */
  planned?: boolean;
  /** §6.6 photo first, details later: "Dinner, to fill in" until estimated. Counts as missing till then. */
  fill?: Fill;
  /** A photo I kept in my diary (§6.6), in the photos table. */
  photoId?: string;
  /** §6.3 the part of a cooked pot this is, so what's left of it can be worked out. */
  pots?: PotShare[];
}

/**
 * §6.6 a meal photographed and not estimated yet. The answer waits here, so I can put the phone
 * away; nothing counts until I've checked the list.
 */
export interface Fill {
  /** The photo, in the photos table, until the entry is filled in. */
  photoId?: string;
  state: 'waiting' | 'sending' | 'ready' | 'failed';
  /** When the request started (for one cut off by closing the app). */
  sentAt?: number;
  /** §6.6 optional hints sent along: total weight on the plate, a short note. */
  plateG?: number;
  note?: string;
  /** The AI helper's list, ready to check. */
  proposal?: Proposal;
  /** Why there's no list: shown in plain words, with the rough guess right below. */
  failed?: AiFailure;
  /** Part B: when it was sent to the Claude app; the paste button waits for the answer. */
  asked?: number;
}

/** Why the AI helper gave no list (§6.6: fall back to the rough guess without drama). */
export type AiFailure = 'timeout' | 'offline' | 'invalid' | 'refused' | 'key' | 'credit' | 'limit' | 'busy' | 'cut-off' | 'error';

/** §6.6 the AI helper's answer, matched to my foods and the database, ready to check and change. */
export interface Proposal {
  items: MealItem[];
  /** "This looks like your Korean beef": the saved meal's id. */
  savedMealId?: string;
  /** From a photo, or with amounts or numbers the AI guessed: shown with "~". */
  estimate: boolean;
  model: string;
  /** A name for the diary from the AI's own plain names: "cooked rice, salmon fillet, butter +1". */
  name?: string;
}

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
};
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * §6.1 my order. Each meal still carries a time, though no rule looks at it any more: old backups
 * and an older Rack on the laptop sort by it. So the times always rise in my order, and sorting by
 * them gives my order back, wherever the meals come from.
 */
export const inOrder = (anchors: Anchor[]): Anchor[] => [...anchors].sort((a, b) => minutes(a.time) - minutes(b.time));

/** Meals in a new order: they share out the times they have, so the first one has the earliest. */
export function withTimes(anchors: Anchor[]): Anchor[] {
  const times = anchors.map((a) => minutes(a.time)).sort((a, b) => a - b);
  let last = -1;
  return anchors.map((a, i) => {
    // Never two at the same time, and room for the ones that follow before midnight.
    last = Math.min(Math.max(times[i], last + 1), 24 * 60 - (anchors.length - i));
    return { ...a, time: hhmm(last) };
  });
}

/** A meal added at a place in my order, with a time between its neighbours'. */
export function withMeal(anchors: Anchor[], meal: Omit<Anchor, 'time'>, at: number): Anchor[] {
  const [before, after] = [anchors[at - 1], anchors[at]].map((a) => a && minutes(a.time));
  const t = before !== undefined && after !== undefined ? (before + after) / 2 : before !== undefined ? before + 120 : after !== undefined ? after - 120 : 12 * 60;
  return withTimes([...anchors.slice(0, at), { ...meal, time: hhmm(Math.round(Math.min(Math.max(t, 0), 24 * 60 - 1))) }, ...anchors.slice(at)]);
}

/**
 * My order after a move on "Your day": the weigh-in and the meals as they stand there. A snack isn't
 * in that list; it stays right before the last meal that counts for a full day.
 */
export function reorder(anchors: Anchor[], ids: string[], weigh: string): { anchors: Anchor[]; weighAfter: number } {
  const meals = ids.filter((id) => id !== weigh).map((id) => anchors.find((a) => a.id === id)!);
  const last = meals.map((a) => a.main).lastIndexOf(true);
  meals.splice(last < 0 ? meals.length : last, 0, ...anchors.filter(isSnack));
  return { anchors: withTimes(meals), weighAfter: Math.max(0, ids.indexOf(weigh)) };
}

/** A snack has no place in my order: it's offered when there's room for one. */
export const isSnack = (a: Anchor) => !a.main && (a.id === 'snack' || a.name.trim().toLowerCase() === 'snack');

/**
 * §10.1 the meals still open, in my order, however late it is. One that doesn't count for a full
 * day is only offered until the next one is logged, so it never stands in the way.
 */
export function openMeals(anchors: Anchor[], logged: Set<string>): Anchor[] {
  return anchors.filter((a, i) => {
    if (logged.has(a.id) || isSnack(a)) return false;
    const after = anchors.slice(i + 1).filter((x) => !isSnack(x));
    return a.main || (after.some((x) => x.main) && !after.some((x) => logged.has(x.id)));
  });
}

/** The snack that's still open, or a meal after the last main one that doesn't count for a full day. */
export const openSnack = (anchors: Anchor[], logged: Set<string>): Anchor | undefined => {
  const last = anchors.map((a) => a.main).lastIndexOf(true);
  return anchors.find((a, i) => !logged.has(a.id) && (isSnack(a) || (!a.main && i > last)));
};

/** Meals with an entry. A planned one is still open until I ate it. */
export const loggedMeals = (entries: Entry[]) => new Set(entries.filter((e) => !e.planned).map((e) => e.meal));

export const nextMeal = (anchors: Anchor[], logged: Set<string>): Anchor | undefined => openMeals(anchors, logged)[0];

/** §6.2: the + button and scanning pick the next open meal and never ask first. After the last one: "Between meals". */
export const mealAt = (anchors: Anchor[], logged: Set<string>): string => nextMeal(anchors, logged)?.id ?? BETWEEN;

/**
 * §6.2 a meal is often more than one food: for a while after the last one, + and the scan still
 * belong to that meal. After that it's the next open one.
 */
export function mealNow(anchors: Anchor[], entries: Entry[], now: number): string {
  const last = entries.filter((e) => e.kind === 'food' && !e.planned && e.at <= now).reduce<Entry | undefined>((a, e) => (a && a.at > e.at ? a : e), undefined);
  if (last && now - last.at <= SAME_MEAL_MIN * 60_000 && (last.meal === BETWEEN || anchors.some((a) => a.id === last.meal))) return last.meal;
  return mealAt(anchors, loggedMeals(entries));
}

/** §3 were two meals or snacks in a row this day ever too far apart? Undefined: can't be judged. */
export function noLongGap(anchors: Anchor[], day: string, entries: Entry[]): boolean | undefined {
  if (dayStatus(anchors, entries).status !== 'complete') return undefined;
  const food = entries.filter((e) => e.kind === 'food' && !e.planned && !e.fill).sort((a, b) => a.at - b.at);
  // With one meal there's nothing between meals. Logged on another day: nobody knows when it was eaten.
  if (food.length < 2 || food.some((e) => dayKey(e.at) !== day)) return undefined;
  // Two main meals within minutes of each other: catching up on logging, not eating.
  const mains = food.filter((e) => anchors.some((a) => a.main && a.id === e.meal));
  if (mains.some((a) => mains.some((b) => a.meal !== b.meal && Math.abs(a.at - b.at) <= EAT_GAP.togetherMin * 60_000))) return undefined;
  return food.every((e, i) => i === 0 || e.at - food[i - 1].at <= EAT_GAP.longestH * 3_600_000);
}

/** The share of days without a long gap, of the days that can be judged. A pause can't. */
export function gapShare(anchors: Anchor[], days: { day: string; entries: Entry[]; paused: boolean }[]): number | undefined {
  const known = days.filter((d) => !d.paused).map((d) => noLongGap(anchors, d.day, d.entries)).filter((x) => x !== undefined);
  return known.length ? known.filter(Boolean).length / known.length : undefined;
}

export interface Totals {
  kcal: number;
  protein: number;
  /** Some of it is a rough guess. */
  estimate: boolean;
  /** Entries without a number for this (never counted as 0 behind your back). */
  missingKcal: number;
}

/** What was eaten. Planned meals don't count until they're confirmed. */
export function totals(entries: Entry[]): Totals {
  const food = entries.filter((e) => e.kind === 'food' && !e.planned && !e.fill);
  return {
    kcal: food.reduce((s, e) => s + (e.kcal ?? 0), 0),
    protein: food.reduce((s, e) => s + (e.protein ?? 0), 0),
    estimate: food.some((e) => e.estimate),
    missingKcal: food.filter((e) => e.kcal === undefined).length,
  };
}

export type DayStatus = 'complete' | 'partial' | 'open' | 'not-tracked';

/**
 * §6.2: the app works out whether a day is complete. Complete: every main meal logged or marked
 * as skipped. "Don't know" makes it partial. No entries at all: not tracked. Otherwise still
 * open, with the main meals that are missing. Only complete days count in averages.
 */
export function dayStatus(anchors: Anchor[], all: Entry[]): { status: DayStatus; missing: Anchor[] } {
  // Planned meals I haven't confirmed and photos I haven't estimated count as missing (§6.2).
  const entries = all.filter((e) => !e.planned && !e.fill);
  // A day with only a photo to fill in was tracked: it's open, not "not tracked".
  if (!entries.length && !all.some((e) => e.fill)) return { status: 'not-tracked', missing: anchors.filter((a) => a.main) };
  const missing = anchors.filter((a) => a.main && !entries.some((e) => e.meal === a.id));
  if (entries.some((e) => e.kind === 'unknown')) return { status: 'partial', missing };
  return { status: missing.length ? 'open' : 'complete', missing };
}

/** §6.2: a day yesterday with one or two main meals missing gets one card the next morning. */
export function askAboutYesterday(anchors: Anchor[], entries: Entry[]): Anchor[] {
  const { status, missing } = dayStatus(anchors, entries);
  return status === 'open' && missing.length <= 2 ? missing : [];
}

export type PlateSize = keyof typeof ROUGH_KCAL;
export type ProteinLevel = keyof typeof ROUGH_PROTEIN_G;

/** §6.2 rough guess: small / normal / big plate and protein low / medium / high. */
export function roughGuess(size: PlateSize, protein: ProteinLevel): { kcal: number; protein: number } {
  return { kcal: ROUGH_KCAL[size], protein: ROUGH_PROTEIN_G[protein] };
}

export interface UsualMeal {
  id: string;
  anchor: string;
  /** A different one for Saturday and Sunday. */
  weekend: boolean;
  name: string;
  items: MealItem[];
}

/** Sum of a meal's items. Unknown numbers stay unknown. */
export function mealNumbers(items: MealItem[]): Macros {
  const sum = (k: keyof Macros) => (items.some((i) => i[k] !== undefined) ? Math.round(items.reduce((s, i) => s + (i[k] ?? 0), 0) * 10) / 10 : undefined);
  const out: Macros = { kcal: sum('kcal'), protein: sum('protein') };
  // Carbs and fat only when every item has them, so a sum is never quietly too low.
  if (items.length && items.every((i) => i.carbs !== undefined)) out.carbs = sum('carbs');
  if (items.length && items.every((i) => i.fat !== undefined)) out.fat = sum('fat');
  if (out.kcal !== undefined) out.kcal = Math.round(out.kcal);
  return out;
}

/** Saturday or Sunday (weeks start Monday). */
export const isWeekend = (day: string) => [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());

/** The usual meal for a meal on a day: the weekend one on Saturday and Sunday, if there is one. */
export function usualFor(usuals: UsualMeal[], anchor: string, day: string): UsualMeal | undefined {
  const mine = usuals.filter((u) => u.anchor === anchor);
  return (isWeekend(day) && mine.find((u) => u.weekend)) || mine.find((u) => !u.weekend) || undefined;
}

export interface SavedMeal {
  id: string;
  name: string;
  items: MealItem[];
  /** How often it was logged at each meal, to sort by what I usually eat at this time. */
  uses: Record<string, number>;
  lastUsed?: number;
  /**
   * §6.3 a pot I cook for two or three: the items are the whole pot, and each time I log my
   * portion (servings, plate weight, or a share). `usualShare` is remembered and offered first,
   * and `keep` is what I usually keep for later.
   */
  pot?: { potG?: number; servings?: number; usualShare?: number; keep?: Keep };
  /** Started from one of the empty templates (§6.3), not filled in yet. */
  template?: boolean;
}

/** §6.2 "My meals, sorted by what I usually eat at this time". */
export function sortSaved(meals: SavedMeal[], meal: string): SavedMeal[] {
  return [...meals].sort((a, b) => (b.uses[meal] ?? 0) - (a.uses[meal] ?? 0) || (b.lastUsed ?? 0) - (a.lastUsed ?? 0) || a.name.localeCompare(b.name));
}

/** "Really?" for food (§10.4). */
export const reallyFood = (kcal?: number, protein?: number, limits = { kcal: 3000, protein: 200 }) => (kcal ?? 0) > limits.kcal || (protein ?? 0) > limits.protein;
