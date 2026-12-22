import { chatRequest, mealRequest, proposalFrom, readPastedLabel, readPastedMeal, type LabelAnswer } from '../engine/ai';
import type { Food } from '../engine/foods';
import type { Proposal, SavedMeal } from '../engine/food';
import { CLAUDE_APP_WAIT_MIN } from '../engine/tuning';
import { candidatesFor } from './ai';
import { searchIndex } from './catalog';
import { db } from './db';
import { demo } from './demo';
import { laptop } from './mode';
import { isNative, Rack } from './native';

/**
 * Part B "Ask in the Claude app": the same request the API would get, sent by hand through the
 * Claude app and my Claude subscription. No key, no cost counted here, nothing against the
 * monthly limit. Rack copies the request, opens Claude with the photo, and reads Claude's answer
 * back from the clipboard; the answer goes through the same checks as one from the API.
 */

export type Sent = { app: 'claude' | 'chooser' | 'copied'; installed?: boolean };

type DemoWindow = { rackDemoSent?: { text: string; photo?: boolean }; rackDemoClip?: string; rackDemoCopied?: string };
const demoWin = () => window as unknown as DemoWindow;

/** The request onto the clipboard and into the Claude app (on the phone), or only the clipboard. */
export async function sendToClaude(text: string, photo?: string): Promise<Sent> {
  if (isNative) return Rack.shareToClaude({ text, ...(photo ? { photo } : {}) });
  // The screenshot tool: as on the phone, with the Claude app installed.
  if (demo && !laptop) return (demoWin().rackDemoSent = { text, photo: !!photo }), { app: 'claude', installed: true };
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // The browser said no: the request is shown on screen to copy by hand.
  }
  return { app: 'copied' };
}

/** §11 text onto the clipboard, to paste into a chat. False if that didn't work. */
export async function copyText(text: string, label = 'Rack'): Promise<boolean> {
  try {
    if (isNative) return (await Rack.copyText({ text, label })).copied;
    if (demo) return (demoWin().rackDemoCopied = text), true;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** What's on the clipboard; undefined if it's empty or Rack isn't allowed to read it. */
export async function readClipboard(): Promise<string | undefined> {
  try {
    if (isNative) return (await Rack.clipboardText()).text || undefined;
    if (demo) return demoWin().rackDemoClip;
    return (await navigator.clipboard.readText()) || undefined;
  } catch {
    return undefined;
  }
}

export async function claudeInstalled(): Promise<boolean | undefined> {
  if (!isNative) return undefined;
  try {
    return (await Rack.claudeInstalled()).installed;
  } catch {
    return undefined;
  }
}

/** The shared photo copy, deleted (after the answer, and at every start). */
export const claudeCleanup = () => (isNative ? Rack.claudeCleanup().catch(() => undefined) : Promise.resolve());

const savedMealList = async () => (await db.meals.toArray()) as unknown as SavedMeal[];

/** The meal request as one message for the chat. */
export async function mealMessage(o: { text?: string; photo?: boolean; plateG?: number; note?: string }): Promise<string> {
  const meals = await savedMealList();
  return chatRequest('meal', mealRequest({ ...o, savedMeals: meals.map((m) => m.name) }));
}

export const labelMessage = () => chatRequest('label', 'The nutrition label is on the photo.');

/** Claude's pasted answer as the same list to check. Everything is an estimate. Undefined if unusable. */
export async function pastedMeal(pasted: string, photo: boolean): Promise<Proposal | undefined> {
  const answer = readPastedMeal(pasted);
  if (!answer) return undefined;
  const [index, meals] = await Promise.all([searchIndex(), savedMealList()]);
  return { ...proposalFrom(answer, candidatesFor(index), { photo, model: 'Claude app', meals }), estimate: true };
}

export const pastedLabel = (pasted: string): LabelAnswer | undefined => readPastedLabel(pasted);

// ---- A request waiting for its answer, kept across Android closing Rack ----

export type ClaudeAsk = { at: number } & (
  | { kind: 'describe'; day: string; meal: string; planned?: boolean }
  | { kind: 'fill'; id: string; mealName: string }
  | { kind: 'label'; day: string; meal: string; planned?: boolean; code?: string; start: Partial<Food> }
);

const KEY = 'rack.claudeAsk';

export function rememberAsk(a: ClaudeAsk): void {
  localStorage.setItem(KEY, JSON.stringify(a));
}

export function forgetAsk(): void {
  localStorage.removeItem(KEY);
}

/** The request still waiting, if it's recent enough to open its screen again. */
export function waitingAsk(now = Date.now()): ClaudeAsk | undefined {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) ?? 'null') as ClaudeAsk | null;
    if (a && now - a.at < CLAUDE_APP_WAIT_MIN * 60_000) return a;
  } catch {
    // unreadable: forget it
  }
  forgetAsk();
  return undefined;
}
