import type { Keep, PotShare } from './pots';
import { MEAL_PICK_WINDOW_MIN, ROUGH_KCAL, ROUGH_PROTEIN_G } from './tuning';

/**
 * §6.1, §6.2 Stage 1b: meals at regular times, what's logged, and whether a day is complete.
 * No calorie targets yet: those come in Stage 2.
 */

export interface Anchor {
  id: string;
  name: string;
  /** "09:00" */
  time: string;
  /** Share of the day's food, for the targets in Stage 2. */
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
  /** Weighed items: the grams (or ml), the food they came from, and its numbers per 100 g. */
  grams?: number;
  foodId?: string;
  per100?: Macros;
  /** "raw/dry" or "cooked" (§6.3). */
  prep?: 'raw' | 'cooked';
  /** §6.6 nothing in my foods or the database fitted, so these are the AI helper's own numbers. */
  guess?: boolean;
  /** §6.6 what the AI helper called it, when the food it was matched to has another name. */
  said?: string;
}

export type EntryKind = 'food' | 'skipped' | 'unknown';

export interface Entry {
  id: string;
  day: string;
  /** An anchor id, or "between". */
  meal: string;
  at: number;
  kind: EntryKind;
  name?: string;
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

/** §6.2: the + button picks the meal from the time of day and never asks first. */
export function mealAt(anchors: Anchor[], hhmm: string): string {
  const t = minutes(hhmm);
  let best: { id: string; d: number } | undefined;
  for (const a of anchors) {
    const d = Math.abs(minutes(a.time) - t);
    if (!best || d < best.d) best = { id: a.id, d };
  }
  return best && best.d <= MEAL_PICK_WINDOW_MIN ? best.id : BETWEEN;
}

/** The next meal from now: the first anchor whose time hasn't passed by more than the window. */
export function nextMeal(anchors: Anchor[], hhmm: string, logged: Set<string>): Anchor | undefined {
  const t = minutes(hhmm);
  return [...anchors].sort((a, b) => minutes(a.time) - minutes(b.time)).find((a) => !logged.has(a.id) && minutes(a.time) + MEAL_PICK_WINDOW_MIN >= t);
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
