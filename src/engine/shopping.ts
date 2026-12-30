import { usualFor, type Entry, type MealItem, type SavedMeal, type UsualMeal } from './food';
import { germanOf, type Food } from './foods';
import type { CookedPot } from './pots';
import { SHOPPING } from './tuning';

/**
 * §6.3 the shopping list: what my usual meals, the dishes I want to cook and the meals I planned
 * need, added up per food, and my own lines. Rack doesn't know what's in the cupboard: a tick means
 * "I have it".
 */

export interface ShoppingPlan {
  /** The first day it's for. */
  from: string;
  days: number;
  /** Usual meals left out, by id. */
  off: string[];
  /** Saved meals to cook, and how often. */
  cook: Record<string, number>;
  /** Ticked: the amount I had when I ticked it, so more needed later shows up again. */
  got: Record<string, Amount>;
  /** My own lines ("Coffee"), in the order I wrote them. */
  own?: OwnLine[];
}

export interface OwnLine {
  id: string;
  name: string;
  got: boolean;
}

/** What the list is worked out from. */
export interface ShoppingData {
  usuals: UsualMeal[];
  saved: SavedMeal[];
  /** The diary from today on: eaten, skipped and planned. */
  entries: Entry[];
  pots: CookedPot[];
  /** Pack sizes and units. */
  foods: Map<string, Pick<Food, 'packG' | 'unit'>>;
}

export interface Amount {
  /** Grams or ml. */
  g: number;
  /** Items without a weight, by count. */
  n: number;
}

export interface Need extends Amount {
  key: string;
  name: string;
  /** The German name, for the shop. */
  de?: string;
  unit: 'g' | 'ml';
  /** Weighed cooked: the shop sells it raw, so this isn't the weight to buy. */
  cooked?: boolean;
  packG?: number;
  packs?: number;
  got: boolean;
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** A list for the days from tomorrow. The days, the meals left out and my own open lines stay. */
export function freshPlan(today: string, before?: ShoppingPlan): ShoppingPlan {
  const own = before?.own?.filter((o) => !o.got) ?? [];
  return { from: addDays(today, 1), days: before?.days ?? SHOPPING.usual, off: before?.off ?? [], cook: {}, got: {}, ...(own.length ? { own } : {}) };
}

/** Something was picked or ticked: this list is in use. */
export const touched = (p: ShoppingPlan) => Object.keys(p.got).length > 0 || Object.values(p.cook).some((n) => n > 0) || !!p.own?.some((o) => o.got);

/** The list to show today: the saved one until its days are over or as long as nothing was done with it. */
export function planToday(saved: ShoppingPlan | undefined, today: string): ShoppingPlan {
  if (!saved || today >= addDays(saved.from, saved.days)) return freshPlan(today, saved);
  return touched(saved) ? saved : freshPlan(today, saved);
}

export const lastDay = (p: ShoppingPlan) => addDays(p.from, p.days - 1);

/**
 * How often each usual meal comes up in these days: "Mon to Fri" and weekend ones counted apart.
 * Where something else is planned for that meal, or it's done already, the usual one isn't needed.
 */
export function usualTimes(usuals: UsualMeal[], p: Pick<ShoppingPlan, 'from' | 'days'>, entries: Pick<Entry, 'day' | 'meal'>[] = []): Map<string, number> {
  const filled = new Set(entries.map((e) => `${e.day} ${e.meal}`));
  const out = new Map<string, number>();
  const anchors = [...new Set(usuals.map((u) => u.anchor))];
  for (let i = 0; i < p.days; i++) {
    const day = addDays(p.from, i);
    for (const a of anchors) {
      const u = filled.has(`${day} ${a}`) ? undefined : usualFor(usuals, a, day);
      if (u) out.set(u.id, (out.get(u.id) ?? 0) + 1);
    }
  }
  return out;
}

/** Items I typed carry their amount in the name: "Skyr 150 g", "Rice 90 g dry", "Rice 200 g cooked". */
export function amountInName(i: MealItem): MealItem & { unit?: 'g' | 'ml' } {
  const m = !i.grams && !i.foodId && i.name.trim().match(/^(.*\S)\s+(\d+(?:[.,]\d+)?)\s?(kg|g|ml|l)(?:\s+(dry|raw|roh|trocken|cooked|gekocht))?$/i);
  if (!m) return i;
  const u = m[3].toLowerCase();
  const cooked = /^(cooked|gekocht)$/i.test(m[4] ?? '');
  return { ...i, name: m[1], ...(cooked ? { prep: 'cooked' as const } : {}), grams: Number(m[2].replace(',', '.')) * (u === 'kg' || u === 'l' ? 1000 : 1), unit: u === 'ml' || u === 'l' ? 'ml' : 'g' };
}

const keyOf = (i: MealItem) => `${i.foodId ?? `n:${i.name.trim().toLowerCase()}`}${i.prep === 'cooked' ? ':cooked' : ''}`;

/**
 * What a planned meal needs from the shop. A dish cooked as a pot needs the whole pot, whatever my
 * share is; a portion of a pot that's cooked, or planned for another day, needs nothing more. A
 * rough guess ("big plate") is eating out.
 */
export function toBuyFor(e: Entry, d: Pick<ShoppingData, 'saved' | 'pots'>): MealItem[] {
  if (!e.planned || e.source === 'rough') return [];
  const pots = d.pots.filter((p) => e.pots?.some((x) => x.id === p.id));
  if (pots.length) return pots.filter((p) => p.startedBy === e.id).flatMap((p) => p.items);
  const dish = e.mealId ? d.saved.find((m) => m.id === e.mealId) : undefined;
  if (dish?.pot) return dish.items;
  return e.items?.length ? e.items : [{ name: e.name ?? '', de: e.de, grams: e.grams, foodId: e.foodId }];
}

/** The planned meals this list is for: up to its last day, if they need anything. */
export const plannedOn = (p: ShoppingPlan, d: Pick<ShoppingData, 'entries' | 'saved' | 'pots'>) => d.entries.filter((e) => e.day <= lastDay(p) && toBuyFor(e, d).some((i) => i.name.trim())).sort((a, b) => a.day.localeCompare(b.day));

/** Everything needed, added up per food, in alphabetical order. */
export function shoppingList(p: ShoppingPlan, d: ShoppingData): Need[] {
  const all = new Map<string, Need>();
  const add = (items: MealItem[], times: number) => {
    for (const raw of items) {
      const i = amountInName(raw);
      if (!i.name.trim()) continue;
      const key = keyOf(i);
      const food = i.foodId ? d.foods.get(i.foodId) : undefined;
      const x = all.get(key) ?? { key, name: i.name.trim(), g: 0, n: 0, unit: food?.unit ?? i.unit ?? 'g', ...(i.prep === 'cooked' ? { cooked: true } : {}), ...(food?.packG ? { packG: food.packG } : {}), got: false };
      x.de ??= germanOf({ name: x.name, de: i.de });
      if (i.grams) x.g += i.grams * times;
      else x.n += times;
      all.set(key, x);
    }
  };
  const times = usualTimes(d.usuals, p, d.entries);
  for (const u of d.usuals) if (!p.off.includes(u.id)) add(u.items, times.get(u.id) ?? 0);
  for (const m of d.saved) add(m.items, p.cook[m.id] ?? 0);
  for (const e of plannedOn(p, d)) add(toBuyFor(e, d), 1);
  return [...all.values()]
    .filter((x) => x.g > 0 || x.n > 0)
    .map((x) => {
      const had = p.got[x.key];
      return { ...x, g: Math.round(x.g), ...(x.packG && x.g ? { packs: Math.ceil(x.g / x.packG - 0.02) || 1 } : {}), got: !!had && had.g >= Math.round(x.g) && had.n >= x.n };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** "1.4 kg, 4 packs of 400 g", "750 g cooked", "7 ×". */
export function needText(x: Need): string {
  const big = x.unit === 'ml' ? 'l' : 'kg';
  const weight = x.g >= 1000 ? `${Number((x.g / 1000).toFixed(2))} ${big}` : `${x.g} ${x.unit}`;
  const parts = [x.g ? `${weight}${x.cooked ? ' cooked' : ''}` : '', x.n ? `${x.n} ×` : ''].filter(Boolean).join(' + ');
  return x.packs && x.packG ? `${parts}, ${x.packs} ${x.packs === 1 ? 'pack' : 'packs'} of ${x.packG} ${x.unit}` : parts;
}

/** Tick or untick one line. */
export function tick(p: ShoppingPlan, x: Need): ShoppingPlan {
  const got = { ...p.got };
  if (x.got) delete got[x.key];
  else got[x.key] = { g: x.g, n: x.n };
  return { ...p, got };
}

// ---- My own lines ----

/** A new line at the end; the same name again only opens the one that's there. */
export function addOwn(p: ShoppingPlan, name: string, id: string): ShoppingPlan {
  const n = name.trim();
  if (!n) return p;
  const own = p.own ?? [];
  const same = own.find((o) => o.name.toLowerCase() === n.toLowerCase());
  return { ...p, own: same ? own.map((o) => (o === same ? { ...o, got: false } : o)) : [...own, { id, name: n, got: false }] };
}
export const tickOwn = (p: ShoppingPlan, id: string): ShoppingPlan => ({ ...p, own: p.own?.map((o) => (o.id === id ? { ...o, got: !o.got } : o)) });
export const dropOwn = (p: ShoppingPlan, id: string): ShoppingPlan => ({ ...p, own: p.own?.filter((o) => o.id !== id) });

/** What's still open, as text for somebody else who's shopping. */
export const listText = (list: Need[], own: OwnLine[] = []) => [...list.filter((x) => !x.got).map((x) => `${x.name}${x.de ? ` (${x.de})` : ''}: ${needText(x)}`), ...own.filter((o) => !o.got).map((o) => o.name)].join('\n');
