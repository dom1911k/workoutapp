import { addDays, daysBetween } from '../lib/day';
import { round10 } from './targets';
import { KCAL_PER_KG, LEARN } from './tuning';

/**
 * §7 what you really burn, learned from my data, once a week: the average calories on complete
 * days, minus the weight change per day × 7700. The weight change comes from a straight line
 * through the raw weigh-ins, not the smoothed trend (which still carries water shifts for
 * weeks). Then the estimate moves halfway towards it, by at most 150 kcal a week.
 */

export interface LearnDay {
  day: string;
  complete: boolean;
  kcal: number;
  /** On a pause: never counts (§6.7). */
  paused?: boolean;
  /** Not over yet (today): its weigh-in counts, its food neither as complete nor as missing (0.22.1). */
  open?: boolean;
}

export interface LearnInput {
  /** The review day. The window ends the day before. */
  today: string;
  days: LearnDay[];
  weighIns: { day: string; kg: number }[];
  /** The window never reaches back before this (day 8 of the phase or after a pause). */
  earliest?: string;
  /** The estimate in use now. */
  current: number;
  /** Light or Off tracking: no calorie averages, the value stays frozen (§2). */
  frozen?: boolean;
}

export type LearnResult =
  | {
      updated: true;
      /** What the last weeks say on their own. */
      learned: number;
      /** The estimate after this week: halfway, at most 150 kcal. */
      next: number;
      days: number;
      complete: number;
      weighIns: number;
      /** kg per week from the straight line. */
      slope: number;
      avgKcal: number;
      from: string;
      to: string;
    }
  | { updated: false; next: number; reason: string };

/** Slope of the least-squares line through (day number, kg), in kg per day. */
export function slopePerDay(points: { day: string; kg: number }[]): number | undefined {
  if (points.length < 2) return undefined;
  const x0 = points[0].day;
  const xs = points.map((p) => daysBetween(x0, p.day));
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
  const my = points.reduce((s, p) => s + p.kg, 0) / points.length;
  let num = 0;
  let den = 0;
  points.forEach((p, i) => {
    num += (xs[i] - mx) * (p.kg - my);
    den += (xs[i] - mx) ** 2;
  });
  return den ? num / den : undefined;
}

/** The days that count: at most the last 28, never before `earliest`, none on a pause. */
function usable(i: LearnInput): string[] {
  const to = addDays(i.today, -1);
  let from = addDays(to, -(LEARN.windowDays - 1));
  if (i.earliest && i.earliest > from) from = i.earliest;
  const paused = new Set(i.days.filter((d) => d.paused).map((d) => d.day));
  const window: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (!paused.has(d)) window.push(d);
  return window;
}

/** Today, if it's in the window: 1, else 0. */
const openDays = (i: LearnInput, window: string[]) => (i.days.some((d) => d.open && window.includes(d.day)) ? 1 : 0);

export function learnMaintenance(i: LearnInput): LearnResult {
  const keep = (reason: string): LearnResult => ({ updated: false, next: i.current, reason });
  if (i.frozen) return keep('Food tracking isn’t Full in this phase, so it stays where it was.');
  const window = usable(i);
  if (window.length < LEARN.minDays) return keep(`Only ${Math.max(0, window.length)} usable days since the last change; it needs ${LEARN.minDays}.`);
  const inWindow = new Set(window);
  const complete = i.days.filter((d) => inWindow.has(d.day) && d.complete && !d.open);
  const byDay = new Map<string, number>();
  for (const w of [...i.weighIns].sort((a, b) => (a.day < b.day ? -1 : 1))) if (inWindow.has(w.day)) byDay.set(w.day, w.kg);
  const over = window.length - openDays(i, window);
  const needComplete = Math.ceil(over * LEARN.completeShare);
  const needWeigh = Math.ceil(window.length * LEARN.weighInShare);
  if (complete.length < needComplete) return keep(`${complete.length} complete days of ${over}; it needs ${needComplete}.`);
  if (byDay.size < needWeigh) return keep(`${byDay.size} weigh-ins in ${window.length} days; it needs ${needWeigh}.`);
  const slope = slopePerDay([...byDay.entries()].map(([day, kg]) => ({ day, kg })))!;
  const avgKcal = complete.reduce((s, d) => s + d.kcal, 0) / complete.length;
  const learned = avgKcal - slope * KCAL_PER_KG;
  const move = Math.max(-LEARN.maxMove, Math.min(LEARN.maxMove, (learned - i.current) * LEARN.step));
  return {
    updated: true,
    learned: round10(learned),
    next: round10(i.current + move),
    days: window.length,
    complete: complete.length,
    weighIns: byDay.size,
    slope: Math.round(slope * 7 * 100) / 100,
    avgKcal: round10(avgKcal),
    from: window[0],
    to: window[window.length - 1],
  };
}

/**
 * §7 when it can't be learned because weigh-ins or complete days are missing: one line that says how
 * many more (0.22.1). Counted so that it's true once they're there: every day that passes needs its
 * own share too. `left`: days until the phase ends, if that's planned; after it the count starts
 * again. `used`: the number in use. Nothing to say while only days are missing.
 */
export function learnNote(i: LearnInput, o: { used: number; left?: number }): string | undefined {
  if (i.frozen) return undefined;
  const window = usable(i);
  if (window.length < LEARN.sayFrom || learnMaintenance(i).updated) return undefined;
  if (o.left !== undefined && window.length + o.left < LEARN.minDays) return undefined;
  const open = openDays(i, window);
  /** How many of one kind are missing `n` days from now. The last day's food is never finished then. */
  const missing = (x: { has: Set<string>; share: number; open: number }, n: number) => {
    const kept = n < LEARN.windowDays ? window.slice(-(LEARN.windowDays - n)) : [];
    return Math.ceil((Math.min(LEARN.windowDays, kept.length + n) - x.open) * x.share) - kept.filter((d) => x.has.has(d)).length;
  };
  const short = [
    { what: 'weigh-in', open: 0, share: LEARN.weighInShare, has: new Set(i.weighIns.map((w) => w.day)) },
    { what: 'complete day', open, share: LEARN.completeShare, has: new Set(i.days.filter((d) => d.complete && !d.open).map((d) => d.day)) },
  ].filter((x) => missing(x, 0) > 0);
  if (!short.length) return undefined;
  /** "4 weigh-ins and 5 complete days", `n` days from now. */
  const list = (n: number, more = '') => short.map((x) => ({ k: missing(x, n), what: x.what })).map(({ k, what }) => `${k} ${more}${what}${k === 1 ? '' : 's'}`).join(' and ');
  // The first day it can work out, if every day until then has what's missing.
  let days = Math.max(1, LEARN.minDays - window.length);
  while (short.some((x) => missing(x, days) > days)) days++;
  // Not before the phase ends any more: then what's in use stays.
  if (o.left !== undefined && days > o.left) return `${list(o.left)} short to work out what you really burn, so it stays at about ${o.used.toLocaleString('en-GB')} kcal for now.`;
  return `${list(days, 'more ')}, then Rack can work out what you really burn.`;
}

/**
 * §7 at the end of the easy weeks (0.22.1): how much the calories of the next phase move, so that it
 * starts with what I really burn. Undefined: not learned, or too little to matter.
 */
export function endMove(r: LearnResult | undefined, used: number): number | undefined {
  if (!r?.updated || Math.abs(r.next - used) < LEARN.minMove) return undefined;
  return r.next - used;
}
