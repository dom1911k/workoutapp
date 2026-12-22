import { usualFor, type Entry, type MealItem, type SavedMeal, type UsualMeal } from './food';
import type { Food } from './foods';
import { SHOPPING } from './tuning';

/**
 * §6.3 the shopping list: what my usual meals, the dishes I want to cook and today's planned meals
 * need, added up per food. Rack doesn't know what's in the cupboard: a tick means "I have it".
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
  unit: 'g' | 'ml';
  /** Weighed cooked: the shop sells it raw, so this isn't the weight to buy. */
  cooked?: boolean;
  packG?: number;
  packs?: number;
  got: boolean;
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** A list for the days from tomorrow. The days and the meals left out stay as they were. */
export const freshPlan = (today: string, before?: ShoppingPlan): ShoppingPlan => ({ from: addDays(today, 1), days: before?.days ?? SHOPPING.usual, off: before?.off ?? [], cook: {}, got: {} });

/** The list to show today: the saved one until its days are over or as long as nothing was done with it. */
export function planToday(saved: ShoppingPlan | undefined, today: string): ShoppingPlan {
  if (!saved || today >= addDays(saved.from, saved.days)) return freshPlan(today, saved);
  const used = Object.keys(saved.got).length || Object.values(saved.cook).some((n) => n > 0);
  return used ? saved : { ...freshPlan(today, saved), cook: {} };
}

export const lastDay = (p: ShoppingPlan) => addDays(p.from, p.days - 1);

/** How often each usual meal comes up in these days: "Mon to Fri" and weekend ones counted apart. */
export function usualTimes(usuals: UsualMeal[], p: Pick<ShoppingPlan, 'from' | 'days'>): Map<string, number> {
  const out = new Map<string, number>();
  const anchors = [...new Set(usuals.map((u) => u.anchor))];
  for (let i = 0; i < p.days; i++) {
    const day = addDays(p.from, i);
    for (const a of anchors) {
      const u = usualFor(usuals, a, day);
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

/** Everything needed, added up per food, in alphabetical order. `foods` gives pack sizes and units. */
export function shoppingList(p: ShoppingPlan, d: { usuals: UsualMeal[]; saved: SavedMeal[]; planned: Entry[]; foods: Map<string, Pick<Food, 'packG' | 'unit'>> }): Need[] {
  const all = new Map<string, Need>();
  const add = (items: MealItem[], times: number) => {
    for (const raw of items) {
      const i = amountInName(raw);
      if (!i.name.trim()) continue;
      const key = keyOf(i);
      const food = i.foodId ? d.foods.get(i.foodId) : undefined;
      const x = all.get(key) ?? { key, name: i.name.trim(), g: 0, n: 0, unit: food?.unit ?? i.unit ?? 'g', ...(i.prep === 'cooked' ? { cooked: true } : {}), ...(food?.packG ? { packG: food.packG } : {}), got: false };
      if (i.grams) x.g += i.grams * times;
      else x.n += times;
      all.set(key, x);
    }
  };
  const times = usualTimes(d.usuals, p);
  for (const u of d.usuals) if (!p.off.includes(u.id)) add(u.items, times.get(u.id) ?? 0);
  for (const m of d.saved) add(m.items, p.cook[m.id] ?? 0);
  // Planned and not eaten yet. A portion of a pot that's already cooked needs nothing.
  for (const e of d.planned) if (e.planned && !e.pots?.length) add(e.items?.length ? e.items : [{ name: e.name ?? '', grams: e.grams, foodId: e.foodId }], 1);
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
