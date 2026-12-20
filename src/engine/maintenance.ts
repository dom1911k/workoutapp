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

export function learnMaintenance(i: LearnInput): LearnResult {
  const keep = (reason: string): LearnResult => ({ updated: false, next: i.current, reason });
  if (i.frozen) return keep('Food tracking isn’t Full in this phase, so it stays where it was.');
  const to = addDays(i.today, -1);
  let from = addDays(to, -(LEARN.windowDays - 1));
  if (i.earliest && i.earliest > from) from = i.earliest;
  const paused = new Set(i.days.filter((d) => d.paused).map((d) => d.day));
  const window: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (!paused.has(d)) window.push(d);
  if (window.length < LEARN.minDays) return keep(`Only ${Math.max(0, window.length)} usable days since the last change; it needs ${LEARN.minDays}.`);
  const inWindow = new Set(window);
  const complete = i.days.filter((d) => inWindow.has(d.day) && d.complete);
  const byDay = new Map<string, number>();
  for (const w of [...i.weighIns].sort((a, b) => (a.day < b.day ? -1 : 1))) if (inWindow.has(w.day)) byDay.set(w.day, w.kg);
  const needComplete = Math.ceil(window.length * LEARN.completeShare);
  const needWeigh = Math.ceil(window.length * LEARN.weighInShare);
  if (complete.length < needComplete) return keep(`${complete.length} complete days of ${window.length}; it needs ${needComplete}.`);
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
    to,
  };
}
