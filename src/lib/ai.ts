import { useSyncExternalStore } from 'react';
import type { MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import {
  costUsd,
  isAiModel,
  LABEL_SCHEMA,
  LABEL_SYSTEM,
  limitReached,
  MEAL_SCHEMA,
  MEAL_SYSTEM,
  mealRequest,
  monthOf,
  nextMonthStart,
  proposalFrom,
  proposalTotals,
  readLabelAnswer,
  readMealAnswer,
  type AiItem,
  type AiKind,
  type AiModel,
  type AiUsageRow,
  type Candidate,
  type CompareRow,
  type LabelAnswer,
} from '../engine/ai';
import type { AiFailure, Entry, Proposal, SavedMeal } from '../engine/food';
import { search, type Index } from '../engine/search';
import { AI_DEFAULT_MODEL, AI_EFFORT, AI_MODELS, AI_MATCH_TRIES, AI_MAX_TOKENS, AI_MONTH_LIMIT_USD, AI_SERVER_FALLBACK, AI_TIMEOUT_S } from '../engine/tuning';
import { searchIndex, type Pick as Findable } from './catalog';
import { dayKey } from './day';
import { db, getMeta, newId, setMeta } from './db';
import { demo } from './demo';
import { laptop } from './mode';
import { useLiveQuery } from './live';
import { isNative, Rack } from './native';

/**
 * §6.6 the AI helper, with the network: the key, the settings, what this month cost, and the
 * requests themselves.
 *
 * The key: typed in on the phone, kept encrypted by Android (AiKey.kt). It comes into the app only
 * for the moment of a request, is never stored here, never written to a log (Capacitor's call
 * logging is off, see capacitor.config.ts) and never part of a backup. Requests go straight from
 * the phone to Anthropic with Anthropic's own library; nothing else in between.
 */

// ---- Settings ----

export async function aiModel(): Promise<AiModel> {
  const m = await getMeta<unknown>('aiModel', AI_DEFAULT_MODEL);
  return isAiModel(m) ? m : AI_DEFAULT_MODEL;
}
export const setAiModel = (m: AiModel) => setMeta('aiModel', m);
/** §6.6 my monthly limit in US dollars (default $2). */
export const aiLimit = () => getMeta<number>('aiLimit', AI_MONTH_LIMIT_USD);
export const setAiLimit = (usd: number) => setMeta('aiLimit', Math.max(0, Math.round(usd * 100) / 100));

// ---- The key ----

export interface KeyState {
  saved: boolean;
  /** The last four characters, "…a1B2", so I can tell which key it is. */
  hint?: string;
}

let keyState: KeyState | undefined;
let keyLoading: Promise<void> | undefined;
const keyListeners = new Set<() => void>();
const setKey = (s: KeyState) => {
  keyState = s;
  keyListeners.forEach((l) => l());
};

/** Asks Android whether a key is saved. In the browser there's nowhere safe to keep one. */
function loadKey(): Promise<void> {
  keyLoading ??= (async () => {
    if (demo) return setKey({ saved: !laptop && localStorage.getItem('rack.demoKey') !== '0', hint: '…dEm0' });
    if (!isNative) return setKey({ saved: false });
    try {
      setKey(await Rack.aiKeyStatus());
    } catch {
      setKey({ saved: false });
    }
  })();
  return keyLoading;
}

/** Whether a key is saved; undefined while that's being checked (a few milliseconds at start). */
export function useAiKey(): KeyState | undefined {
  return useSyncExternalStore(
    (l) => {
      keyListeners.add(l);
      void loadKey();
      return () => keyListeners.delete(l);
    },
    () => keyState,
  );
}

/** What was pasted, without spaces and line breaks. Anthropic's keys start with "sk-ant-". */
export function cleanKey(typed: string): { key?: string; problem?: string } {
  const key = typed.replace(/\s+/g, '');
  if (!key) return { problem: 'Paste the key first.' };
  if (!key.startsWith('sk-ant-')) return { problem: 'This isn’t an Anthropic API key. Those start with “sk-ant-”.' };
  if (!/^[A-Za-z0-9_-]{30,}$/.test(key)) return { problem: 'The key looks cut off or has odd characters in it. Copy it again from the Anthropic console.' };
  return { key };
}

export type KeyCheck = 'works' | 'rejected' | 'unchecked';

/**
 * Saves the key in Android's keystore, then checks it with Anthropic (listing a model costs
 * nothing). A key that Anthropic rejects is not kept.
 */
export async function saveKey(typed: string): Promise<{ problem?: string; check?: KeyCheck }> {
  const { key, problem } = cleanKey(typed);
  if (!key) return { problem };
  const model = await aiModel();
  const check = demo ? 'works' : await checkKey(key, model);
  if (check === 'rejected') return { problem: 'Anthropic didn’t accept this key. Check that you copied all of it, and that the key is still active in the console.' };
  if (demo) {
    localStorage.setItem('rack.demoKey', '1');
    setKey({ saved: true, hint: `…${key.slice(-4)}` });
    return { check };
  }
  const r = await Rack.aiKeySave({ key });
  setKey(r);
  return r.saved ? { check } : { problem: 'The phone couldn’t store the key. Try again.' };
}

export async function removeKey(): Promise<void> {
  if (demo) {
    localStorage.setItem('rack.demoKey', '0');
    return setKey({ saved: false });
  }
  await Rack.aiKeyDelete();
  setKey({ saved: false });
}

/** "works", "rejected" (Anthropic said no), or "unchecked" (offline or Anthropic busy). */
export async function checkKey(key: string, model: AiModel, fetchFn?: typeof fetch): Promise<KeyCheck> {
  const sdk = await import('@anthropic-ai/sdk');
  const client = new sdk.default({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 0, timeout: AI_TIMEOUT_S * 1000, logLevel: 'off', ...(fetchFn ? { fetch: fetchFn } : {}) });
  try {
    await client.models.retrieve(model);
    return 'works';
  } catch (e) {
    return e instanceof sdk.AuthenticationError || e instanceof sdk.PermissionDeniedError ? 'rejected' : 'unchecked';
  }
}

// ---- This month (§6.6 "this month's requests and estimated cost") ----

export async function monthUsage(day = dayKey()): Promise<{ requests: number; usd: number }> {
  const rows = (await db.aiUsage.where('month').equals(monthOf(day)).toArray()) as unknown as AiUsageRow[];
  return { requests: rows.length, usd: rows.reduce((s, r) => s + r.usd, 0) };
}

export interface AiState {
  /** A key is saved. Without one, the AI buttons ask in the Claude app (Part B). */
  key: boolean;
  hint?: string;
  model: AiModel;
  limit: number;
  month: { requests: number; usd: number };
  /** My monthly limit is reached: requests with the key pause (the Claude app still works). */
  paused: boolean;
  /** "2027-01-01": when they're back. */
  backOn: string;
  /** Key saved and not paused. */
  ready: boolean;
}

/** Everything a screen needs to decide whether to show the AI buttons. Undefined while loading. */
export function useAi(): AiState | undefined {
  const k = useAiKey();
  const rest = useLiveQuery(async () => {
    const day = dayKey();
    const [model, limit, month] = await Promise.all([aiModel(), aiLimit(), monthUsage(day)]);
    return { model, limit, month, backOn: nextMonthStart(day) };
  });
  if (!k || !rest) return undefined;
  const paused = limitReached(rest.month.usd, rest.limit);
  return { key: k.saved, hint: k.hint, ...rest, paused, ready: k.saved && !paused };
}

// ---- The request ----

export interface AiCall {
  key: string;
  model: AiModel;
  system: string;
  schema: Record<string, unknown>;
  text: string;
  /** A shrunk photo, base64 JPEG. */
  photo?: string;
  /** Default AI_TIMEOUT_S. For tests. */
  timeoutMs?: number;
  /** For tests. */
  fetch?: typeof fetch;
}

export interface AiReply {
  /** The structured answer, parsed. Missing when there's no usable answer. */
  json?: unknown;
  why?: AiFailure;
  /** Anthropic answered (and billed), even if the answer wasn't usable. */
  answered: boolean;
  usd: number;
  ms: number;
}

/**
 * One request to Anthropic, one answer (§6.6: no chat history, capped length, fixed structure).
 * Never throws: every problem comes back as a reason, and the app offers the rough guess.
 */
export async function callClaude(c: AiCall): Promise<AiReply> {
  const t0 = Date.now();
  const sdk = await import('@anthropic-ai/sdk');
  const limitMs = c.timeoutMs ?? AI_TIMEOUT_S * 1000;
  const client = new sdk.default({ apiKey: c.key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: limitMs, logLevel: 'off', ...(c.fetch ? { fetch: c.fetch } : {}) });
  // One deadline for the whole thing, a retry included: after it, the rough guess.
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), limitMs);
  const base: MessageCreateParamsNonStreaming = {
    model: c.model,
    max_tokens: AI_MAX_TOKENS,
    system: c.system,
    messages: [
      {
        role: 'user',
        content: [...(c.photo ? [{ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: c.photo } }] : []), { type: 'text' as const, text: c.text }],
      },
    ],
    output_config: { effort: AI_EFFORT, format: { type: 'json_schema', schema: c.schema } },
  };
  const fallback = AI_SERVER_FALLBACK && c.model === 'claude-sonnet-5-5';
  const done = (o: Omit<AiReply, 'ms'>): AiReply => ({ ...o, ms: Date.now() - t0 });
  try {
    let msg;
    try {
      msg = await client.beta.messages.create(fallback ? { ...base, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : base, { signal: deadline.signal });
    } catch (e) {
      // If the fallback (a beta) is ever turned down, ask once more without it.
      if (!(fallback && e instanceof sdk.BadRequestError && !creditProblem(e))) throw e;
      msg = await client.beta.messages.create(base, { signal: deadline.signal });
    }
    const usd = costUsd(c.model, msg.usage);
    if (msg.stop_reason === 'refusal') return done({ why: 'refused', answered: true, usd });
    if (msg.stop_reason === 'max_tokens') return done({ why: 'cut-off', answered: true, usd });
    const text = msg.content.find((b) => b.type === 'text');
    if (msg.stop_reason !== 'end_turn' || !text || text.type !== 'text') return done({ why: 'invalid', answered: true, usd });
    try {
      return done({ json: JSON.parse(text.text), answered: true, usd });
    } catch {
      return done({ why: 'invalid', answered: true, usd });
    }
  } catch (e) {
    return done({ why: deadline.signal.aborted ? 'timeout' : failureOf(e, sdk), answered: false, usd: 0 });
  } finally {
    clearTimeout(timer);
  }
}

const creditProblem = (e: unknown) => e instanceof Error && /credit balance/i.test(e.message);

function failureOf(e: unknown, sdk: typeof import('@anthropic-ai/sdk')): AiFailure {
  if (e instanceof sdk.APIConnectionTimeoutError) return 'timeout';
  if (e instanceof sdk.APIConnectionError) return 'offline';
  if (e instanceof sdk.AuthenticationError || e instanceof sdk.PermissionDeniedError) return 'key';
  if (e instanceof sdk.PaymentRequiredError || creditProblem(e)) return 'credit';
  if (e instanceof sdk.RateLimitError || e instanceof sdk.InternalServerError) return 'busy';
  return 'error';
}

/** What went wrong, in plain words. The rough guess is offered right below it. */
export function failureText(why: AiFailure, backOn?: string): string {
  switch (why) {
    case 'timeout':
      return `No answer within ${AI_TIMEOUT_S} seconds.`;
    case 'offline':
      return 'No internet connection.';
    case 'invalid':
      return 'The answer couldn’t be used.';
    case 'refused':
      return 'The AI declined this one.';
    case 'key':
      return 'Anthropic didn’t accept the key. Check it in Settings → AI helper.';
    case 'credit':
      return 'The Anthropic account is out of credit. Top it up in the Anthropic console.';
    case 'limit':
      return `This month’s limit for your key is reached${backOn ? `. Requests with the key are back on ${fmtDay(backOn)}` : ''}.`;
    case 'busy':
      return 'Anthropic is busy right now. Try again in a minute.';
    case 'cut-off':
      return 'The answer got too long and was cut off.';
    default:
      return 'Something went wrong with the request.';
  }
}

const fmtDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

export type Asked = { ok: true; json: unknown; model: AiModel } | { ok: false; why: AiFailure; model: AiModel };

/**
 * A request with all the checks around it: a key, the monthly limit, a connection. Counts what it
 * cost (only counts, never the text or photo) in the aiUsage table.
 */
export async function ask(kind: AiKind, o: { model?: AiModel; system: string; schema: Record<string, unknown>; text: string; photo?: string }): Promise<Asked> {
  const model = o.model ?? (await aiModel());
  const day = dayKey();
  await loadKey();
  if (!keyState?.saved) return { ok: false, why: 'key', model };
  if (limitReached((await monthUsage(day)).usd, await aiLimit())) return { ok: false, why: 'limit', model };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, why: 'offline', model };
  let reply: AiReply;
  if (demo) reply = await demoReply(kind, model, o.text);
  else {
    let key: string;
    try {
      key = (await Rack.aiKeyRead()).key;
    } catch {
      return { ok: false, why: 'key', model };
    }
    reply = await callClaude({ key, model, system: o.system, schema: o.schema, text: o.text, photo: o.photo });
  }
  if (reply.answered) {
    const row: AiUsageRow = { id: newId(), month: monthOf(day), day, at: Date.now(), kind, model, usd: reply.usd, ok: !reply.why, ms: reply.ms };
    await db.aiUsage.put(row as never);
  }
  return reply.why || reply.json === undefined ? { ok: false, why: reply.why ?? 'invalid', model } : { ok: true, json: reply.json, model };
}

// ---- Meals and labels ----

/** The search results to try for one food: by its German name, then its English one. */
export function candidatesFor(index: Index<Findable>) {
  return (it: AiItem): Candidate[] => {
    const seen = new Set<string>();
    const out: Candidate[] = [];
    for (const q of [it.de, it.name]) {
      for (const h of search(index, q, { limit: AI_MATCH_TRIES })) {
        const food = h.item.food;
        if (!food || seen.has(food.id)) continue;
        seen.add(food.id);
        out.push({ food, prep: h.prep });
      }
    }
    return out;
  };
}

export type Estimated = { ok: true; proposal: Proposal } | { ok: false; why: AiFailure };

/** §6.6 "Describe it" and "Photo of a meal": the AI's list, matched to my foods and the database. */
export async function estimateMeal(o: { text?: string; photo?: string; plateG?: number; note?: string; model?: AiModel; kind?: AiKind }): Promise<Estimated> {
  const meals = (await db.meals.toArray()) as unknown as SavedMeal[];
  const text = mealRequest({ text: o.text, photo: !!o.photo, plateG: o.plateG, note: o.note, savedMeals: meals.map((m) => m.name) });
  const r = await ask(o.kind ?? (o.photo ? 'photo' : 'describe'), { model: o.model, system: MEAL_SYSTEM, schema: MEAL_SCHEMA as unknown as Record<string, unknown>, text, photo: o.photo });
  if (!r.ok) return r;
  const answer = readMealAnswer(r.json);
  if (!answer) return { ok: false, why: 'invalid' };
  const index = await searchIndex();
  return { ok: true, proposal: proposalFrom(answer, candidatesFor(index), { photo: !!o.photo, model: r.model, meals }) };
}

/** §6.6 foreign labels: when the phone can't read the table (a Japanese pack), the AI reads it. */
export async function readLabelWithAi(photo: string): Promise<{ ok: true; label: LabelAnswer } | { ok: false; why: AiFailure }> {
  const r = await ask('label', { system: LABEL_SYSTEM, schema: LABEL_SCHEMA as unknown as Record<string, unknown>, text: 'The nutrition label.', photo });
  if (!r.ok) return r;
  const label = readLabelAnswer(r.json);
  return label ? { ok: true, label } : { ok: false, why: 'invalid' };
}

// ---- Demo answers, for the screenshot tool only ----

const it = (name: string, name_de: string, prep: string, grams: number, given: boolean, k: number, p: number, c: number, f: number) => ({
  name,
  name_de,
  prep,
  grams,
  amount_given: given,
  kcal_100g: k,
  protein_100g: p,
  carbs_100g: c,
  fat_100g: f,
});

async function demoReply(kind: AiKind, model: AiModel, text: string): Promise<AiReply> {
  await new Promise((r) => setTimeout(r, 400));
  const haiku = model === 'claude-haiku-5-5';
  let json: unknown;
  if (kind === 'label') json = { readable: true, name: 'Rice crackers, soy sauce', unit: 'g', kcal: 382, protein: 6.8, carbs: 84.1, fat: 1.9, pack_g: 120, basis: 'per pack of 120 g, converted', note: '' };
  else if (kind === 'describe' || !/Photo/.test(text))
    json = {
      items: [it('cooked rice', 'Reis', 'cooked', 200, true, 130, 2.7, 28, 0.3), it('salmon fillet', 'Lachs', 'cooked', 150, true, 206, 22, 0, 13), it('butter', 'Butter', 'none', 10, true, 741, 0.7, 0.6, 83), it('cucumber', 'Gurke', 'raw', 80, false, 12, 0.6, 1.8, 0.2)],
      saved_meal: '',
    };
  else
    json = {
      items: [it('beef bulgogi', 'Rindfleisch', 'cooked', haiku ? 140 : 160, false, 215, 24, 6, 10), it('cooked rice', 'Reis', 'cooked', haiku ? 180 : 210, false, 130, 2.7, 28, 0.3), it('kimchi', 'Kimchi', 'none', 60, false, 23, 1.6, 3.2, 0.5), it('sesame oil', 'Sesamöl', 'none', 8, false, 884, 0, 0, 100)],
      saved_meal: 'Korean beef and rice',
    };
  return { json, answered: true, usd: haiku ? 0.0003 : 0.006, ms: 400 };
}

// ---- The comparison test (§6.6) ----

export const compareRows = () => getMeta<CompareRow[]>('aiCompare', []);

/**
 * One weighed meal from the diary against a photo of it: both models estimate the same photo,
 * one after the other. The photo isn't stored; only the calories each model came up with.
 */
export async function runCompare(truth: Pick<Entry, 'id' | 'name' | 'kcal' | 'grams' | 'items'>, photo: string): Promise<{ row: CompareRow; failed: Partial<Record<AiModel, AiFailure>> }> {
  const est: CompareRow['est'] = {};
  const failed: Partial<Record<AiModel, AiFailure>> = {};
  for (const model of AI_MODELS) {
    const r = await estimateMeal({ photo, model, kind: 'compare' });
    if (r.ok) est[model] = proposalTotals(r.proposal);
    else failed[model] = r.why;
  }
  const grams = truth.grams ?? (truth.items?.every((i) => i.grams !== undefined) ? truth.items.reduce((s, i) => s + (i.grams ?? 0), 0) : undefined);
  const row: CompareRow = { id: truth.id, at: Date.now(), name: truth.name ?? 'Meal', kcal: Math.round(truth.kcal ?? 0), ...(grams ? { grams: Math.round(grams) } : {}), est };
  if (Object.keys(est).length) await setMeta('aiCompare', [...(await compareRows()).filter((x) => x.id !== row.id), row]);
  return { row, failed };
}

export const clearCompare = () => setMeta('aiCompare', []);
