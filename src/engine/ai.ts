import type { Entry, Macros, MealItem, Proposal, SavedMeal } from './food';
import { forAmount, titleOf, type Food, type Per100 } from './foods';
import { checkLabel } from './label';
import { fold, type Prep } from './search';
import { AI_COMPARE, AI_GRAM_STEPS, AI_LIMITS, AI_MATCH_FIT, AI_MAX_ITEMS, AI_PRICE_PER_M, AI_RANGE_PCT, AI_SAVED_MEALS_SENT } from './tuning';

/**
 * §6.6 the AI helper for food, without the network: what we ask for, how the answer is checked,
 * how each food is matched to my own foods or the database, what it cost, and the comparison test.
 *
 * The rule that shapes all of it: the AI only says *what* is there and *how many grams*.
 * Calories and protein come from my foods or the database; the AI's own number is used only if
 * nothing fits, and then the item is marked.
 */

export type AiModel = keyof typeof AI_PRICE_PER_M;
export const AI_MODEL_NAMES: Record<AiModel, string> = { 'claude-sonnet-5-5': 'Sonnet', 'claude-haiku-5-5': 'Haiku' };
export const isAiModel = (m: unknown): m is AiModel => typeof m === 'string' && m in AI_PRICE_PER_M;

// ---- What we ask for ----

const num = { type: 'number' } as const;
const str = { type: 'string' } as const;

/** The fixed answer for a described or photographed meal (§6.6 "a fixed, structured answer"). */
export const MEAL_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        properties: {
          name: str,
          name_de: str,
          prep: { type: 'string', enum: ['raw', 'cooked', 'none'] },
          grams: num,
          amount_given: { type: 'boolean' },
          kcal_100g: num,
          protein_100g: num,
          carbs_100g: num,
          fat_100g: num,
        },
        required: ['name', 'name_de', 'prep', 'grams', 'amount_given', 'kcal_100g', 'protein_100g', 'carbs_100g', 'fat_100g'],
        additionalProperties: false,
      },
    },
    saved_meal: str,
  },
  required: ['items', 'saved_meal'],
  additionalProperties: false,
} as const;

/** The fixed answer for a nutrition label the phone couldn't read (§6.6 foreign labels). */
export const LABEL_SCHEMA = {
  type: 'object',
  properties: {
    readable: { type: 'boolean' },
    name: str,
    unit: { type: 'string', enum: ['g', 'ml'] },
    kcal: num,
    protein: num,
    carbs: num,
    fat: num,
    pack_g: num,
    basis: str,
    note: str,
  },
  required: ['readable', 'name', 'unit', 'kcal', 'protein', 'carbs', 'fat', 'pack_g', 'basis', 'note'],
  additionalProperties: false,
} as const;

/** The instructions for a meal. Kept the same for every request. */
export const MEAL_SYSTEM = `You help log food in a food diary. From a description or a photo of a meal, list each food and how many grams of it there are. The app looks up calories and protein itself in a German food database and in the user's own foods, so the names matter most.

For each food:
- name: a short English name to show the user, like "cooked rice" or "salmon fillet".
- name_de: the plain everyday German word for the food as a food database would list it, singular, no brand: "Reis", "Lachs", "Hähnchenbrust", "Gurke", "Butter", "Vollmilch", "Kimchi".
- prep: "cooked" if the weight is of the cooked food, "raw" if it is of the raw or dry food (fresh fruit and vegetables too), "none" if neither applies (bread, cheese, drinks, sauces). Rice, pasta, grains, pulses, meat, fish and potatoes are always "raw" or "cooked"; on a plate they are cooked unless the user says otherwise.
- grams: the weight as eaten. Millilitres of a drink count as grams.
- amount_given: true only if the user stated this weight or volume, false if you estimated it.
- kcal_100g, protein_100g, carbs_100g, fat_100g: your own best values per 100 g of the food as eaten. They are only used if the database has nothing that fits.

Split a dish into its main parts when you can see or read them (rice, meat, sauce, vegetables). Oil, butter or sauce that is clearly there but hard to see is its own item.
saved_meal: if the meal is clearly one of the user's saved meals listed in the message, its exact name; otherwise "".

Photos: judge portions from the plate, cutlery and packaging. Big portions are usually underestimated, so don't round down. If the user gives the total weight on the plate, make the items add up to it.
Use grams only, never cups or ounces.`;

/** The instructions for a label. */
export const LABEL_SYSTEM = `Read the nutrition table on this photo of a food package. The label can be in any language, often Japanese.
Give the values per 100 g (per 100 ml for drinks: unit "ml"). If the label gives them per serving or per pack, convert to per 100 g with the serving or pack weight printed on the label. Energy in kcal; if only kJ is given, divide by 4.184.
name: the product's name in English, short. pack_g: the net weight of the whole pack if printed, else 0. basis: what the label's column was, like "per 100 g" or "per serving of 45 g, converted". note: one short English sentence about anything uncertain, or "".
If there is no nutrition table, or no weight to convert with, set readable to false and the numbers to 0.`;

/** The user's part of a meal request: the description or "a photo", the hints, my saved meals. */
export function mealRequest(o: { text?: string; photo?: boolean; plateG?: number; note?: string; savedMeals: string[] }): string {
  const lines: string[] = [];
  if (o.photo) lines.push('Photo of my meal.');
  if (o.text?.trim()) lines.push(`What I ate: ${o.text.trim()}`);
  if (o.plateG) lines.push(`Total weight on the plate: ${Math.round(o.plateG)} g.`);
  if (o.note?.trim()) lines.push(`Note: ${o.note.trim()}`);
  const names = [...new Set(o.savedMeals.map((n) => n.trim()).filter(Boolean))].slice(0, AI_SAVED_MEALS_SENT);
  lines.push(names.length ? `My saved meals: ${names.join('; ')}.` : 'I have no saved meals.');
  return lines.join('\n');
}

// ---- Checking the answer ----

export interface AiItem {
  name: string;
  de: string;
  prep?: Prep;
  grams: number;
  given: boolean;
  /** The AI's own values per 100 g. */
  per100: Required<Macros>;
}

export interface MealAnswer {
  items: AiItem[];
  savedMeal: string;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown, max = 60) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/**
 * The answer, checked. A food with impossible numbers is dropped; an answer with nothing usable
 * left is invalid (undefined), and the app falls back to the rough guess.
 */
export function readMealAnswer(json: unknown): MealAnswer | undefined {
  const j = json as { items?: unknown; saved_meal?: unknown } | null;
  if (!j || typeof j !== 'object' || !Array.isArray(j.items)) return undefined;
  const items: AiItem[] = [];
  for (const raw of j.items.slice(0, AI_MAX_ITEMS)) {
    const r = raw as Record<string, unknown>;
    if (!r || typeof r !== 'object') continue;
    const name = text(r.name);
    const de = text(r.name_de) || name;
    const g = r.grams;
    const values = [r.kcal_100g, r.protein_100g, r.carbs_100g, r.fat_100g];
    if (!name || !finite(g) || g <= 0 || g > AI_LIMITS.gramsMax) continue;
    if (!values.every((v) => finite(v) && v >= 0)) continue;
    const [kcal, protein, carbs, fat] = values as number[];
    if (kcal > AI_LIMITS.kcalPer100Max || protein > AI_LIMITS.macroPer100Max || carbs > AI_LIMITS.macroPer100Max || fat > AI_LIMITS.macroPer100Max) continue;
    // Enum values can come back in another case ("Cooked").
    const p = String(r.prep ?? '').toLowerCase();
    items.push({ name, de, prep: p === 'raw' || p === 'cooked' ? p : undefined, grams: Math.round(g), given: r.amount_given === true, per100: { kcal: Math.round(kcal), protein: r1(protein), carbs: r1(carbs), fat: r1(fat) } });
  }
  if (!items.length) return undefined;
  return { items, savedMeal: text(j.saved_meal, 80) };
}

export interface LabelAnswer {
  name: string;
  unit: 'g' | 'ml';
  per100: Per100;
  packG?: number;
  /** What the label's column was, and anything uncertain: shown above the numbers to check. */
  notes: string[];
  doubts: string[];
}

/** A label reading, checked like any other (§6.4 plausibility). Undefined if it couldn't be read. */
export function readLabelAnswer(json: unknown): LabelAnswer | undefined {
  const j = json as Record<string, unknown> | null;
  if (!j || typeof j !== 'object' || j.readable !== true) return undefined;
  const vals = [j.kcal, j.protein, j.carbs, j.fat];
  if (!vals.every((v) => finite(v) && v >= 0)) return undefined;
  const [kcal, protein, carbs, fat] = vals as number[];
  if (kcal <= 0 && protein <= 0) return undefined;
  const per100: Per100 = { kcal: Math.round(kcal), protein: r1(protein), carbs: r1(carbs), fat: r1(fat) };
  const pack = finite(j.pack_g) && j.pack_g > 0 && j.pack_g < 20_000 ? Math.round(j.pack_g) : undefined;
  const notes = [text(j.basis, 80), text(j.note, 160)].filter(Boolean).map((n) => (/[.!?]$/.test(n) ? n : `${n}.`));
  return { name: text(j.name), unit: String(j.unit).toLowerCase() === 'ml' ? 'ml' : 'g', per100, packG: pack, notes, doubts: checkLabel(per100) };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

// ---- Matching to my foods and the database ----

/** A search result to try: a food, and whether it's the raw or cooked one of a pair. */
export interface Candidate {
  food: Pick<Food, 'id' | 'name' | 'en' | 'per100' | 'unit'>;
  prep?: Prep;
}

/** §6.6 a found food fits when its calories and its protein are close to what the AI expects (see AI_MATCH_FIT). */
export function fits(found: Macros, ai: Macros): boolean {
  if (found.kcal === undefined || ai.kcal === undefined) return false;
  const a = Math.max(found.kcal, 1);
  const b = Math.max(ai.kcal, 1);
  return (Math.abs(found.kcal - ai.kcal) <= AI_MATCH_FIT.kcal || Math.max(a / b, b / a) <= AI_MATCH_FIT.ratio) && proteinFits(found, ai);
}

/** Unknown protein counts as none: a food of mine without it must not turn 40 g into nothing. */
export function proteinFits(found: Macros, ai: Macros): boolean {
  const want = ai.protein ?? 0;
  return Math.abs((found.protein ?? 0) - want) <= Math.max(AI_MATCH_FIT.protein, want * AI_MATCH_FIT.proteinShare);
}

const COOKED_WORDS = /(gekocht|gebraten|gegart|gedünstet|gedampft|gedämpft|pochiert|gebacken|gegrillt|geschmort|frittiert|blanchiert)/i;

/** Raw or cooked from a database name, also for foods without a pair: "Lachs roh", "Lachs pochiert". */
export function prepOfName(name: string): Prep | undefined {
  if (/(^|[ ,])roh([ ,]|$)/i.test(name)) return 'raw';
  if (COOKED_WORDS.test(name)) return 'cooked';
  return undefined;
}

/**
 * The first candidate that is raw or cooked the way the AI said and fits; none if nothing does.
 * 150 g of cooked salmon must not get the numbers of raw salmon (§6.3 "the same goes for the AI").
 */
export function pickFood(item: AiItem, candidates: Candidate[]): Candidate | undefined {
  return candidates.find((c) => {
    const prep = c.prep ?? prepOfName(c.food.name);
    return (!item.prep || !prep || prep === item.prep) && fits(c.food.per100, item.per100);
  });
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * One food from the answer as a meal item: called what I ate, with the found food's numbers (and
 * which food that is), or the AI's own, marked.
 */
export function itemFrom(item: AiItem, found?: Candidate): MealItem {
  if (found) {
    const per100: Macros = { kcal: found.food.per100.kcal, protein: found.food.per100.protein, carbs: found.food.per100.carbs, fat: found.food.per100.fat };
    return { name: cap(item.name), ...(item.de ? { de: cap(item.de) } : {}), grams: item.grams, foodId: found.food.id, per100, ...forAmount(per100, item.grams), ...(found.prep ? { prep: found.prep } : {}), from: titleOf(found.food) };
  }
  return { name: cap(item.name), ...(item.de ? { de: cap(item.de) } : {}), grams: item.grams, per100: item.per100, ...forAmount(item.per100, item.grams), ...(item.prep ? { prep: item.prep } : {}), guess: true };
}

/** My saved meal with the name the AI gave, if there is one ("This looks like your Korean beef"). */
export function savedMealNamed(name: string, meals: Pick<SavedMeal, 'id' | 'name'>[]): string | undefined {
  const n = fold(name.trim());
  if (!n) return undefined;
  return meals.find((m) => fold(m.name.trim()) === n)?.id;
}

/**
 * The checked answer as a list to check and change (§6.6). `find` gives the search results to
 * try for a food, best first. Everything from a photo is an estimate; so is a described meal with
 * an amount or a number the AI had to guess.
 */
export function proposalFrom(answer: MealAnswer, find: (item: AiItem) => Candidate[], o: { photo: boolean; model: string; meals: Pick<SavedMeal, 'id' | 'name'>[] }): Proposal {
  const items = answer.items.map((it) => itemFrom(it, pickFood(it, find(it))));
  const estimate = o.photo || answer.items.some((it) => !it.given) || items.some((i) => i.guess);
  const savedMealId = savedMealNamed(answer.savedMeal, o.meals);
  return { items, estimate, model: o.model, name: listName(answer.items), ...(savedMealId ? { savedMealId } : {}) };
}

/** §6.6 the − and + next to the grams step by 5, 10 or 25 g, depending on the amount. */
export function gramStep(g: number, dir: 1 | -1): number {
  const at = dir > 0 ? g : g - 1;
  const step = AI_GRAM_STEPS.find((s) => at < s.below)?.step ?? 25;
  if (dir > 0) return Math.floor(g / step) * step + step;
  const v = Math.ceil(g / step) * step - step;
  // Never below one step (a food is taken out with its own button), never up when going down.
  return v >= step ? v : Math.min(g, step);
}

// ---- What it costs (§6.6 "this month's requests and estimated cost") ----

export interface Usage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  /** With Anthropic's fallback, one entry per attempt. */
  iterations?: { type: string; input_tokens?: number | null; output_tokens?: number | null }[] | null;
}

/**
 * The estimated cost of one answer in US dollars. Counts every attempt (a declined one too) at
 * the requested model's price, which is never below what was actually billed for our two models.
 */
export function costUsd(model: AiModel, u: Usage): number {
  const p = AI_PRICE_PER_M[model];
  const tries = u.iterations?.filter((i) => i.type === 'message' || i.type === 'fallback_message') ?? [];
  const input = tries.length ? tries.reduce((s, i) => s + (i.input_tokens ?? 0), 0) : (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
  const output = tries.length ? tries.reduce((s, i) => s + (i.output_tokens ?? 0), 0) : (u.output_tokens ?? 0);
  return (input * p.input + output * p.output) / 1_000_000;
}

export type AiKind = 'describe' | 'photo' | 'label' | 'compare';

/** One request, as kept in the aiUsage table (no text, no photo, no key: only counts). */
export interface AiUsageRow {
  id: string;
  /** "2026-12" */
  month: string;
  day: string;
  at: number;
  kind: AiKind;
  model: AiModel;
  usd: number;
  ok: boolean;
  ms?: number;
}

export const monthOf = (day: string) => day.slice(0, 7);

export function monthUse(rows: Pick<AiUsageRow, 'month' | 'usd'>[], month: string): { requests: number; usd: number } {
  const mine = rows.filter((r) => r.month === month);
  return { requests: mine.length, usd: mine.reduce((s, r) => s + r.usd, 0) };
}

/** §6.6 when my monthly limit is reached, the AI buttons pause until next month. */
export const limitReached = (usd: number, limit: number) => usd >= limit;

/** "$0.42", "$0.004", "less than $0.01" is too fussy: two decimals, three below a cent. */
export const fmtUsd = (usd: number) => (usd > 0 && usd < 0.01 ? `$${usd.toFixed(3)}` : `$${usd.toFixed(2)}`);

/** The first day of next month, for "the AI buttons are back on 1 January". */
export function nextMonthStart(day: string): string {
  const [y, m] = day.split('-').map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}

// ---- Photos ----

/** §6.6 the size a photo is shrunk to: the long side at most `long` pixels, never made bigger. */
export function fitLongSide(w: number, h: number, long: number): { w: number; h: number } {
  const k = Math.min(1, long / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

// ---- Vacation with camera (§6.7): a day as a range ----

export interface DayRange {
  kcal: [number, number];
  protein: [number, number];
  /** Meals logged without numbers ("Ate"). */
  without: number;
  /** Meals with numbers. */
  with: number;
}

const down10 = (n: number) => Math.floor(n / 10) * 10;
const up10 = (n: number) => Math.ceil(n / 10) * 10;

/**
 * §6.7 "rough calories and protein, shown as a range per day. No target and no judgement."
 * Estimates count ± AI_RANGE_PCT, exact entries as they are. Photos not filled in don't count.
 */
export function dayRange(entries: Entry[]): DayRange | undefined {
  const food = entries.filter((e) => e.kind === 'food' && !e.planned && !e.fill);
  const counted = food.filter((e) => e.kcal !== undefined);
  if (!counted.length) return undefined;
  let k0 = 0;
  let k1 = 0;
  let p0 = 0;
  let p1 = 0;
  for (const e of counted) {
    const f = e.estimate ? AI_RANGE_PCT : 0;
    k0 += (e.kcal ?? 0) * (1 - f);
    k1 += (e.kcal ?? 0) * (1 + f);
    p0 += (e.protein ?? 0) * (1 - f);
    p1 += (e.protein ?? 0) * (1 + f);
  }
  return { kcal: [down10(k0), up10(k1)], protein: [Math.floor(p0), Math.ceil(p1)], without: food.length - counted.length, with: counted.length };
}

// ---- The comparison test (§6.6) ----

/** One weighed meal, estimated by both models from the same photo. */
export interface CompareRow {
  id: string;
  at: number;
  /** The weighed meal: its name and calories, from my diary. */
  name: string;
  kcal: number;
  grams?: number;
  /** Each model's calories for the photo; missing if it gave no answer. */
  est: Partial<Record<AiModel, { kcal: number; grams: number }>>;
}

/** How far off an estimate was, as a share of the weighed calories (0.12 = 12 %). */
export const miss = (est: number, truth: number) => Math.abs(est - truth) / Math.max(truth, 1);

export interface CompareSummary {
  /** Meals both models answered. */
  done: number;
  /** Average miss per model, in percent. */
  avg: Partial<Record<AiModel, number>>;
  /** How often each was closer. Ties count for neither. */
  closer: Partial<Record<AiModel, number>>;
  /** After 10 meals: is Haiku as good (and 20 times cheaper)? */
  verdict?: 'haiku-as-good' | 'sonnet-better';
}

export function compareSummary(rows: CompareRow[]): CompareSummary {
  const both = rows.filter((r) => r.est['claude-sonnet-5-5'] && r.est['claude-haiku-5-5']);
  const out: CompareSummary = { done: both.length, avg: {}, closer: { 'claude-sonnet-5-5': 0, 'claude-haiku-5-5': 0 } };
  if (!both.length) return out;
  for (const m of ['claude-sonnet-5-5', 'claude-haiku-5-5'] as const) out.avg[m] = Math.round((both.reduce((s, r) => s + miss(r.est[m]!.kcal, r.kcal), 0) / both.length) * 1000) / 10;
  for (const r of both) {
    const s = miss(r.est['claude-sonnet-5-5']!.kcal, r.kcal);
    const h = miss(r.est['claude-haiku-5-5']!.kcal, r.kcal);
    if (s < h) out.closer['claude-sonnet-5-5']! += 1;
    else if (h < s) out.closer['claude-haiku-5-5']! += 1;
  }
  if (both.length >= AI_COMPARE.meals) out.verdict = out.avg['claude-haiku-5-5']! <= out.avg['claude-sonnet-5-5']! + AI_COMPARE.sameWithinPct ? 'haiku-as-good' : 'sonnet-better';
  return out;
}

/** Calories and grams of an estimate, for the comparison. */
export function proposalTotals(p: Pick<Proposal, 'items'>): { kcal: number; grams: number } {
  return { kcal: Math.round(p.items.reduce((s, i) => s + (i.kcal ?? 0), 0)), grams: Math.round(p.items.reduce((s, i) => s + (i.grams ?? 0), 0)) };
}

/** A name for a list from the AI helper, for the diary: "Reis, Lachs, Butter +1". */
export function listName(items: Pick<MealItem, 'name'>[], max = 3): string {
  const words = [...new Set(items.map((i) => i.name.split(/[,(]/)[0].trim()).filter(Boolean))];
  if (!words.length) return 'Meal';
  return words.length > max ? `${words.slice(0, max).join(', ')} +${words.length - max}` : words.join(', ');
}

// ---- Ask in the Claude app (no key: the request goes by hand through my Claude subscription) ----

const MEAL_EXAMPLE = {
  items: [
    { name: 'cooked rice', name_de: 'Reis', prep: 'cooked', grams: 200, amount_given: false, kcal_100g: 130, protein_100g: 2.7, carbs_100g: 28, fat_100g: 0.3 },
    { name: 'salmon fillet', name_de: 'Lachs', prep: 'cooked', grams: 150, amount_given: true, kcal_100g: 206, protein_100g: 22, carbs_100g: 0, fat_100g: 13 },
  ],
  saved_meal: '',
};

const LABEL_EXAMPLE = { readable: true, name: 'Rice crackers', unit: 'g', kcal: 382, protein: 6.8, carbs: 84.1, fat: 1.9, pack_g: 120, basis: 'per pack of 120 g, converted', note: '' };

/** The fixed answer written out as an example, one food per line, so it's readable in the chat. */
export function answerExample(kind: 'meal' | 'label'): string {
  if (kind === 'label') return JSON.stringify(LABEL_EXAMPLE);
  return `{"items": [\n${MEAL_EXAMPLE.items.map((i) => `  ${JSON.stringify(i)}`).join(',\n')}\n], "saved_meal": ""}`;
}

const REQUEST_MARK = 'Reply with one JSON block only, no other text, in exactly this format (the values are only an example):';

/**
 * The request itself, pasted back by mistake (the answer wasn't copied in Claude). Its example
 * would otherwise pass as an answer.
 */
export const isRequestText = (pasted: string) => pasted.includes(REQUEST_MARK.slice(0, 40));

/**
 * The same request the API gets, as one message to paste into Claude: the instructions, my part
 * (description or "photo", hints, saved meals), and last, one JSON block in the fixed format.
 */
export function chatRequest(kind: 'meal' | 'label', request: string): string {
  return [
    kind === 'meal' ? MEAL_SYSTEM : LABEL_SYSTEM,
    '',
    request,
    '',
    REQUEST_MARK,
    '```json',
    answerExample(kind),
    '```',
  ].join('\n');
}

const QUOTES: [RegExp, string][] = [
  [/[\u201C\u201D\u201E\u201F\u2033\u00AB\u00BB]/g, '"'],
  [/[\u2018\u2019\u201A\u201B\u2032]/g, "'"],
];

/** Every {…} at the top level of a text, in order: braces inside strings don't count. */
function objectsIn(t: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = depth > 0;
    else if (c === '{') {
      if (depth++ === 0) start = i;
    } else if (c === '}' && depth > 0 && --depth === 0) out.push(t.slice(start, i + 1));
  }
  return out;
}

function parse(s: string): unknown {
  for (const v of [s, s.replace(/,\s*([}\]])/g, '$1')]) {
    try {
      return JSON.parse(v.trim());
    } catch {
      // next
    }
  }
  return undefined;
}

/**
 * The JSON objects in what was pasted, most likely first: a ```json block, then any {…} in the
 * text, then the whole text. Copying from a chat adds things: text around it, curly quotes,
 * invisible spaces, a comma before a closing bracket. Each is tried as written, then with
 * straight quotes.
 */
export function jsonIn(pasted: string): object[] {
  const t = pasted.replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').replace(/[\u00A0\u202F]/g, ' ');
  const straight = QUOTES.reduce((s, [re, to]) => s.replace(re, to), t);
  const tries: string[] = [];
  for (const text of [t, straight]) {
    for (const m of text.matchAll(/```[a-zA-Z]*\s*([\s\S]*?)```/g)) tries.push(m[1]);
    tries.push(...objectsIn(text), text);
  }
  const out: object[] = [];
  const seen = new Set<string>();
  for (const s of tries) {
    const key = s.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const v = parse(key);
    if (v && typeof v === 'object' && !Array.isArray(v)) out.push(v);
  }
  return out;
}

/** Claude's pasted meal answer, through the same checks as one from the API. */
export const readPastedMeal = (pasted: string): MealAnswer | undefined => firstOf(jsonIn(pasted), readMealAnswer);
/** Claude's pasted label answer, through the same checks as one from the API. */
export const readPastedLabel = (pasted: string): LabelAnswer | undefined => firstOf(jsonIn(pasted), readLabelAnswer);

function firstOf<T>(xs: object[], read: (x: unknown) => T | undefined): T | undefined {
  for (const x of xs) {
    const r = read(x);
    if (r) return r;
  }
  return undefined;
}
