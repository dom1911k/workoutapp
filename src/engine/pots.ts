import { LEFTOVER } from './tuning';
import type { Entry, MealItem } from './food';

/**
 * §6.3 what's left of a pot. I cook for two or three, so "one minus my share" would be wrong as
 * soon as somebody else eats: when I log my first portion I say whether anything is kept, and from
 * then on every portion I log from that pot is taken off. Nothing is counted down on its own:
 * what's left is worked out from the diary each time, so deleting, moving or undoing a portion
 * puts it back.
 */

/** The part of a pot that a diary entry is. */
export interface PotShare {
  id: string;
  /** 0–1 of the whole pot. */
  share: number;
}

export interface CookedPot {
  id: string;
  /** The saved meal it was cooked from, for my usual portion. */
  mealId?: string;
  name: string;
  /** The day of the first portion. */
  cooked: string;
  at: number;
  /** The whole pot as it was cooked: changing the saved meal later doesn't change what's left. */
  items: MealItem[];
  potG?: number;
  /** How many servings it was cooked for. */
  servings?: number;
  /** The share others ate, or that went in the bin. */
  gone: number;
  /** The entry that started it: undoing that one undoes the pot. */
  startedBy?: string;
  /** Finished for good: eaten up, or "It's gone". */
  done?: boolean;
}

/** What I keep after the first portion: nothing, all the rest, or this share of the whole pot. */
export type Keep = 'none' | 'rest' | number;

const clean = (n: number) => (n < LEFTOVER.emptyBelow ? 0 : Math.min(1, n));

/** The share that isn't mine and isn't kept: what the others ate. */
export function goneAfter(share: number, keep: Keep): number {
  if (keep === 'rest') return 0;
  if (keep === 'none') return Math.max(0, 1 - share);
  return Math.max(0, 1 - share - Math.min(keep, 1 - share));
}

const takenFrom = (id: string, entries: Pick<Entry, 'pots'>[]) => entries.reduce((s, e) => s + (e.pots ?? []).filter((p) => p.id === id).reduce((a, p) => a + p.share, 0), 0);

/** What's left of a pot, 0–1. Planned portions are taken off too, so nothing is promised twice. */
export const leftOf = (pot: CookedPot, entries: Pick<Entry, 'pots'>[]): number => (pot.done ? 0 : clean(1 - pot.gone - takenFrom(pot.id, entries)));

/** "Left now: 25 %", when it's not what Rack thinks: the difference went to somebody else. */
export const goneForLeft = (pot: CookedPot, entries: Pick<Entry, 'pots'>[], left: number): number => Math.max(-takenFrom(pot.id, entries), 1 - takenFrom(pot.id, entries) - left);

/** One tap: the rest of the pot, or my usual portion when there's clearly more than one left. */
export function firstOffer(left: number, usual?: number): { share: number; rest: boolean } {
  if (!usual || left <= usual * LEFTOVER.restUpTo + 1e-9) return { share: left, rest: true };
  return { share: usual, rest: false };
}

const days = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00Z`) - Date.parse(`${a}T12:00Z`)) / 86_400_000);
const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' });

/** Fresh enough to be offered at the next meal. One that's only planned: on the days after it's cooked. */
export const offered = (pot: CookedPot, day: string, toCook = false) => {
  const d = days(pot.cooked, day);
  return d >= (toCook ? 1 : 0) && d <= LEFTOVER.offerDays;
};

/** "cooked today", "cooked on Sunday", "cooked 9 days ago"; only planned: "to cook on Friday". */
export function cookedWhen(cooked: string, day: string, toCook = false): string {
  const d = days(cooked, day);
  if (toCook) return d === 0 ? 'to cook today' : `to cook on ${WEEKDAY.format(new Date(`${cooked}T12:00Z`))}`;
  if (d <= 0) return 'cooked today';
  if (d === 1) return 'cooked yesterday';
  return d < 7 ? `cooked on ${WEEKDAY.format(new Date(`${cooked}T12:00Z`))}` : `cooked ${d} days ago`;
}

/**
 * "Same as yesterday" for a portion of a pot: the copy comes out of the same pot if there's enough
 * left, otherwise it's a copy of the numbers only.
 */
export function linksForCopy(pots: PotShare[] | undefined, left: Record<string, number>): PotShare[] | undefined {
  const keep = (pots ?? []).filter((p) => (left[p.id] ?? 0) >= p.share - LEFTOVER.emptyBelow);
  return keep.length ? keep : undefined;
}
