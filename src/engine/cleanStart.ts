import type { Stamp } from './sync';

/**
 * §11.2 the clean start: what I entered while testing goes, what I set up stays. This says which is
 * which, for the button on the phone and for a laptop that was offline and hears of it later.
 */

export interface CleanStart {
  /** Everything from the lists below that was last changed up to here is old. */
  at: number;
  /** The app day it was done: "since my return" counts from here. */
  day: string;
  /** Measurements went too. */
  measures?: true;
}
/** In `meta`: the last clean start. A restored backup from before takes it away again. */
export const CLEAN_START = 'cleanStart';

type Row = Record<string, unknown>;
const all = () => true;

/** Which rows of a table go. Tables that aren't here stay as they are. */
const GOES: Record<string, (r: Row) => boolean> = {
  sessions: all,
  sets: all,
  readiness: all,
  painLogs: all,
  activities: all,
  foodLog: all,
  days: all,
  pots: all,
  weighIns: all,
  reviews: all,
  changes: all,
  pauses: all,
  phases: all,
  // My sentences from the weekly review, and saved phases: their numbers come from what goes. My own notes stay.
  notesThatWorked: (r) => r.from === 'review' || r.from === 'phase',
  // The goals a phase brought by itself, unless I changed them.
  goals: (r) => !!r.preset && !r.edited,
};
/** What Rack learned, and answers to questions about what's gone. */
export const META_GOES = [
  'burnAdjust',
  'learned',
  'lighten',
  'painStops',
  'smallerSince',
  'shortNext',
  'restDay',
  'reviewSkipped',
  'reviewBackupShown',
  'tooLittleAnswered',
  'reentryOfferDismissed',
  'easyPlan',
  'sameWeekAsked',
  'lighterWeekDismissed',
  'gapAnswered',
  'gapAnsweredOn',
  'welcomeBack',
  'noteCard',
  // Asked again, because it makes sense again: the suggested plan, my old records after the first
  // workout, and why the weight can jump after a break.
  'proposalSeen',
  'freshAsked',
  'slotChosenOn',
  'recordsCardDone',
  'noRecord',
  'slowOn',
  'outgrownAsked',
  'secondHeavy',
  'platesTold',
  'waterNoteShown',
];

export const tablesThatGo = (c: Pick<CleanStart, 'measures'>) => [...Object.keys(GOES), ...(c.measures ? ['measurements'] : [])];
export function goes(c: Pick<CleanStart, 'measures'>, table: string, row: Row): boolean {
  if (table === 'meta') return META_GOES.includes(row.key as string);
  return table === 'measurements' ? !!c.measures : !!GOES[table]?.(row);
}

/** What I log myself. The other tables that go hold what Rack worked out from it, or decided with me because of it. */
const LOGGED = new Set(['sessions', 'sets', 'readiness', 'painLogs', 'activities', 'foodLog', 'pots', 'weighIns', 'measurements', 'pauses']);
const dayOf = (r: Row) => (r.day ?? r.cooked ?? r.start) as string | undefined;

/**
 * Is a row in another device's file from before the clean start? `gone`: this row was removed here,
 * and when. `knew`: that device knew of the clean start when it wrote the file. If it didn't, only
 * what I logged there since then counts: its targets, phases and reviews still come from the old data.
 */
export function isOld(c: CleanStart, table: string, row: Row, stamp: Stamp, gone: Stamp | undefined, knew: boolean): boolean {
  if (!goes(c, table, row)) return false;
  if (!LOGGED.has(table)) return !knew;
  return stamp.at <= c.at || (!!gone?.gone && gone.at <= c.at) || (!knew && (dayOf(row) ?? c.day) < c.day);
}

/** My settings and my own goals carry on from that day. The same whether they start again on the phone or are changed on a laptop that didn't know. */
export function settingsAgain<S extends { returnDay: string; reentryStart: string; reentryWeeks: number; lighterWeekFrom?: string; lighterWeekCountFrom?: string }>(settings: S, day: string, weeks: number): S {
  const s = { ...settings, returnDay: day, reentryStart: day, reentryWeeks: weeks };
  delete s.lighterWeekFrom;
  delete s.lighterWeekCountFrom;
  return s;
}
export function goalAgain<G extends { since: string; phaseId?: string; start?: number }>(goal: G, day: string, phaseId: string | undefined): G {
  const g = { ...goal, since: day, phaseId };
  delete g.start;
  return g;
}

/**
 * Goals from before 0.13.0 don't say that a phase brought them. Those come several at once, in the
 * same moment, which nobody does by hand.
 */
export function fromPhase<G extends { id: string; phaseId?: string; createdAt: number; preset?: boolean; edited?: boolean }>(goals: G[]): G[] {
  return goals.filter((g) => !g.edited && (g.preset || (!!g.phaseId && goals.some((x) => x.id !== g.id && x.phaseId === g.phaseId && Math.abs(x.createdAt - g.createdAt) < 2000))));
}
