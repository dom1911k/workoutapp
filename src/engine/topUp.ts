import { addDays } from '../lib/day';
import type { Anchor, Entry } from './food';
import { forAmount, titleOf, type Food } from './foods';
import { prepOf } from './search';
import type { DayPicture } from './targets';
import { TOP_UP } from './tuning';

/**
 * §6.5 protein top-up from foods I really eat: one food I log anyway, in my usual amount, when the
 * day is nearly over and protein is short.
 */
export interface TopUp {
  food: Food;
  g: number;
  kcal: number;
  protein: number;
}

interface Logged {
  id: string;
  g: number;
  at: number;
}

/** Cooked for a meal: nothing to add in the evening. */
const COOKED = /(gekocht|gebraten|gegart|gedünstet|gegrillt|geschmort|pochiert)/i;
const FROZEN = /tiefgefroren/i;

/**
 * Every time I had a food by weight, on its own or as part of a meal (the skyr in my usual
 * breakfast). What was cooked for a meal, or is raw, is left out.
 */
function logged(entries: Entry[], foods: Map<string, Food>): Logged[] {
  const raw = (id: string) => foods.get(id)?.source === 'bls' && (prepOf(foods.get(id)!.name) === 'raw' || FROZEN.test(foods.get(id)!.name));
  const cooked = (id: string) => foods.get(id)?.source === 'bls' && COOKED.test(foods.get(id)!.name);
  return entries.flatMap((e): Logged[] => {
    if (e.foodId) return e.grams && !raw(e.foodId) ? [{ id: e.foodId, g: e.grams, at: e.at }] : [];
    return (e.items ?? []).flatMap((x) => (x.foodId && x.grams && !x.prep && !raw(x.foodId) && !cooked(x.foodId) ? [{ id: x.foodId, g: Math.round(x.grams), at: e.at }] : []));
  });
}

/** The amount I log most often; with a tie, the one logged last. */
function usualAmount(times: Logged[]): number {
  const count = new Map<number, number>();
  for (const x of times) count.set(x.g, (count.get(x.g) ?? 0) + 1);
  const most = Math.max(...count.values());
  return [...times].sort((a, b) => b.at - a.at).find((x) => count.get(x.g) === most)!.g;
}

/** What could be named at all, the most protein per calorie first. `entries`: the last 30 days. */
export function topUps(foods: Food[], entries: Entry[], today: string): TopUp[] {
  const from = addDays(today, -TOP_UP.days);
  const mine = logged(entries.filter((e) => e.kind === 'food' && !e.planned && e.day > from && e.day <= today), new Map(foods.map((f) => [f.id, f])));
  return foods
    .map((food): TopUp | undefined => {
      const times = mine.filter((x) => x.id === food.id);
      if (times.length < TOP_UP.times) return undefined;
      const g = usualAmount(times);
      const n = forAmount(food.per100, g);
      return n.kcal && n.protein !== undefined && n.protein >= TOP_UP.minG ? { food, g, kcal: n.kcal, protein: n.protein } : undefined;
    })
    .filter((x): x is TopUp => !!x)
    .sort((a, b) => b.protein / b.kcal - a.protein / a.kcal);
}

/**
 * The one to name now, if any. While the last main meal is open, a normal one of those is counted
 * in: before every dinner some protein is missing, and that alone isn't being short. A day with
 * something unknown in it says nothing, and once I've had one of these on the side, that's it.
 */
export function topUpNow(p: DayPicture, anchors: Anchor[], entries: Entry[], could: TopUp[]): TopUp | undefined {
  if (entries.some((e) => e.kind === 'unknown' || (e.kind === 'food' && (e.kcal === undefined || e.protein === undefined)))) return undefined;
  const side = new Set(entries.filter((e) => !anchors.some((a) => a.main && a.id === e.meal)).map((e) => e.foodId));
  if (could.some((x) => side.has(x.food.id))) return undefined;
  const open = p.ahead.filter((x) => x.anchor.main);
  if (open.length > 1 || (open[0] && open[0].anchor.id !== anchors.filter((a) => a.main).at(-1)?.id)) return undefined;
  const short = p.left.protein - (open[0]?.normal.protein ?? 0);
  return short >= TOP_UP.shortG ? could.find((x) => x.kcal <= p.left.kcal) : undefined;
}

/**
 * A food in a sentence. The food database's long names lose what follows ("Quark < 10 % fat in dry
 * matter" is quark, "Skyr Icelandic style …" with the German "Skyr, Frischkäse …" is skyr).
 */
function shortName(f: Food): string {
  if (f.source !== 'bls') return titleOf(f);
  const cut = (s: string) => s.split(/,|\(|<| min\.| max\.| \d+ ?%/)[0].trim();
  const [en, de] = [cut(titleOf(f)), cut(f.name)];
  const name = en.toLowerCase().startsWith(`${de.toLowerCase()} `) ? de : en;
  return name.charAt(0).toLowerCase() + name.slice(1);
}

/** "200 g skyr": a name from the food database starts small, a brand stays as it's written. */
export const topUpFood = (x: TopUp) => `${x.g} ${x.food.unit ?? 'g'} ${shortName(x.food)}`;
export const topUpSentence = (x: TopUp) => `${topUpFood(x)}, your usual amount, would add ${Math.round(x.protein)} g protein.`;
