import { addDays, daysBetween } from '../lib/day';
import { PHASE_NAMES, type Pause, type Phase } from './phases';
import type { ReviewWeek } from './review';
import { bestOf, bestRecord, currentLevel, known } from './strength';
import { activityLine, type Activity } from './activities';
import { MEASURE, NOTE_MOMENT, SUMMARY } from './tuning';
import type { ExerciseHistory, PastRecord } from './types';
import type { TrendPoint } from './weight';

/**
 * §9 looking back: the way back for each main lift, when to show one of my notes from when it
 * went well, when a measurement is due, the phase timeline, and the summary for Claude.
 */

// ---- The way back ----

export interface WayBack {
  /** My old best, estimated max (from earlier records). */
  then?: number;
  /** The first session back. */
  atReturn?: { day: string; max: number };
  /** Now: the level from the last sessions. */
  now?: number;
  /** Estimated max of each session, oldest first, for the chart. */
  points: { day: string; max: number }[];
}

export function wayBack(history: ExerciseHistory[], old: PastRecord[]): WayBack {
  const h = known(history).filter((x) => !x.light).sort((a, b) => (a.day < b.day ? -1 : 1));
  const points = h.map((x) => ({ day: x.day, max: bestOf(x.sets) })).filter((p): p is { day: string; max: number } => p.max !== undefined);
  return { then: bestRecord(old), atReturn: points[0], now: currentLevel(h), points };
}

const pctOf = (x: number | undefined, of: number | undefined) => (x !== undefined && of ? Math.round((x / of) * 100) : undefined);

const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long' });

/** "Bench press: 82% of your best, from 71% in January." Undefined without an old best. */
export function wayBackLine(name: string, w: WayBack, today: string): string | undefined {
  const now = pctOf(w.now, w.then);
  if (now === undefined) return undefined;
  const start = w.atReturn ? pctOf(w.atReturn.max, w.then) : undefined;
  if (start === undefined || start === now) return `${name}: ${now}% of your best.`;
  const when = daysBetween(w.atReturn!.day, today) < 28 ? `on ${shortDay(w.atReturn!.day)}` : `in ${MONTH.format(new Date(`${w.atReturn!.day}T12:00`))}`;
  return `${name}: ${now}% of your best, from ${start}% ${when}.`;
}

const HOW_FAR: [number, string][] = [
  [0.25, 'about a quarter of the way back'],
  [0.33, 'about a third of the way back'],
  [0.5, 'about halfway back'],
  [0.67, 'about two thirds of the way back'],
  [0.75, 'about three quarters of the way back'],
  [0.9, 'nearly all the way back'],
  [1, 'back at your best'],
  [1.05, 'past your old best'],
];

/** §10.2 all main lifts in a few words, from now against the old best of each. Undefined without old records. */
export function howFarBack(all: WayBack[]): string | undefined {
  const parts = all.filter((w) => w.then && w.now !== undefined).map((w) => w.now! / w.then!);
  if (!parts.length) return undefined;
  const avg = parts.reduce((a, b) => a + b, 0) / parts.length;
  return HOW_FAR.reduce((a, b) => (Math.abs(b[0] - avg) < Math.abs(a[0] - avg) ? b : a))[1];
}

const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const shortDay = (d: string) => SHORT.format(new Date(`${d}T12:00`));

// ---- One of my notes, at the right moment ----

export interface NoteSeen {
  id: string;
  /** The day it was last shown. */
  shownOn?: string;
}

/**
 * §9: after a week (Monday to Sunday) with fewer than 2 sessions, or when I open the app after a
 * longer gap, one note from when it went well: the one not shown for longest. At most once a week,
 * and not for weeks before my return or that were paused.
 */
export function noteToShow(o: {
  notes: NoteSeen[];
  today: string;
  /** Sessions in last week (Monday to Sunday before this one). */
  lastWeekSessions: number;
  /** Last week counts: after my return, and not mostly on a pause. */
  lastWeekCounts: boolean;
  /** The day the app was last opened before today. */
  lastOpen?: string;
}): string | undefined {
  if (!o.notes.length) return undefined;
  const lastShown = o.notes.map((n) => n.shownOn).filter((d): d is string => !!d).sort().at(-1);
  if (lastShown && daysBetween(lastShown, o.today) < NOTE_MOMENT.everyDays) return undefined;
  const quietWeek = o.lastWeekCounts && o.lastWeekSessions < NOTE_MOMENT.underSessions;
  const gap = !!o.lastOpen && daysBetween(o.lastOpen, o.today) >= NOTE_MOMENT.gapDays;
  if (!quietWeek && !gap) return undefined;
  return [...o.notes].sort((a, b) => (a.shownOn ?? '') < (b.shownOn ?? '') ? -1 : (a.shownOn ?? '') > (b.shownOn ?? '') ? 1 : 0)[0].id;
}

/** The Monday of the week a day is in (weeks start on Monday). */
export function mondayOf(day: string): string {
  const wd = (new Date(`${day}T12:00`).getDay() + 6) % 7;
  return addDays(day, -wd);
}

// ---- Measurements ----

/** Waist every 2 weeks, photos once a month (§7). Days until the next one; 0 or less is due. */
export function nextIn(kind: 'waist' | 'photos', last: string | undefined, today: string): number {
  if (!last) return 0;
  return (kind === 'waist' ? MEASURE.waistEveryDays : MEASURE.photosEveryDays) - daysBetween(last, today);
}

// ---- The phase timeline ----

export interface TimelineRow {
  phase: Phase;
  start: string;
  /** The last day (yesterday for the running one). */
  last: string;
  running: boolean;
  weeks: number;
  /** The trend on the first and last day with a weigh-in nearby. */
  kg?: [number, number];
  pauses: Pause[];
}

/** The trend on a day: the last point on or before it (within 10 days). */
function trendOn(pts: TrendPoint[], day: string): number | undefined {
  const p = [...pts].reverse().find((x) => x.day <= day);
  return p && daysBetween(p.day, day) <= 10 ? p.trend : undefined;
}
function trendFrom(pts: TrendPoint[], day: string): number | undefined {
  const p = pts.find((x) => x.day >= day);
  return p && daysBetween(day, p.day) <= 10 ? p.trend : undefined;
}

/** Every phase that has started, oldest first, with how long it ran and what the trend did. */
export function timelineRows(phases: Phase[], pauses: Pause[], pts: TrendPoint[], today: string): TimelineRow[] {
  return phases
    .filter((p) => p.start && p.start <= today)
    .sort((a, b) => (a.start! < b.start! ? -1 : a.start! > b.start! ? 1 : a.createdAt - b.createdAt))
    .map((p) => {
      const running = !p.end || p.end > today;
      const last = running ? today : addDays(p.end!, -1);
      const a = trendFrom(pts, p.start!);
      const b = trendOn(pts, last);
      return {
        phase: p,
        start: p.start!,
        last,
        running,
        weeks: Math.max(1, Math.round((daysBetween(p.start!, last) + 1) / 7)),
        kg: a !== undefined && b !== undefined && last > p.start! ? [a, b] : undefined,
        pauses: pauses.filter((x) => x.start >= p.start! && x.start <= last),
      };
    });
}

// ---- The summary for Claude ----

export interface SummaryInput {
  today: string;
  /** Monday of the first of the 4 weeks. */
  from: string;
  /** The last day the weeks cover: Sunday, or today when this week so far is in. */
  to: string;
  phase?: { label: string; expected?: string; why?: string; next?: string };
  goals: { name: string; progress: string; main?: boolean; role?: string }[];
  /** Oldest first. The current week has `soFar`: the days up to today. */
  weeks: (ReviewWeek & { soFar?: number })[];
  target?: { kcal: number; protein: number };
  burn?: { formula?: number; learned?: number };
  /** Main lifts and anything else done heavy: best estimated max per week, oldest first. */
  lifts: { name: string; weeks: (number | undefined)[]; heaviest?: string; oldBest?: number }[];
  weight?: { from?: number; to?: number; weighIns: number; lastKg?: number };
  waist?: { from?: [string, number]; to?: [string, number] };
  pain: { name: string; days: number }[];
  reviews: { day: string; text: string; why?: string; answer?: string }[];
  pauses: string[];
  /** §5.8 other activities, oldest first. */
  activities?: Pick<Activity, 'day' | 'name' | 'mins' | 'felt'>[];
  programme?: string;
  sessionsPerWeek?: number;
}

const n0 = (x: number) => Math.round(x).toLocaleString('en-GB');
const kg1 = (x: number) => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, '');
const signed = (x: number, f: (x: number) => string) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${f(Math.abs(x))}`;

/** The opening line: it asks the question, so the summary can be pasted as it is. */
export const SUMMARY_ASK = (weeks: number) => `Here are my last ${weeks} weeks of training, food and weight. What stands out, and what would you change?`;

/** The last 4 weeks as compact text, ready to paste into a chat (§11). */
export function summaryText(s: SummaryInput): string {
  const out: string[] = [SUMMARY_ASK(s.weeks.filter((w) => !w.soFar).length || 4), ''];
  out.push(`${shortDay(s.from)} to ${shortDay(s.to)} ${s.to.slice(0, 4)}, from my training and food app. Weeks run Monday to Sunday; calories and protein are averages of days where every main meal was logged.`);
  out.push('');
  if (s.phase) {
    out.push(`Phase: ${s.phase.label}.${s.phase.expected ? ` Expected: ${s.phase.expected}.` : ''}${s.phase.next ? ` Next: ${s.phase.next}.` : ''}`);
    if (s.phase.why) out.push(`Why: ${s.phase.why}`);
  }
  if (s.programme) out.push(`Training: ${s.programme}${s.sessionsPerWeek ? `, ${s.sessionsPerWeek} sessions a week planned` : ''}.`);
  if (s.target) out.push(`Targets now: ${n0(s.target.kcal)} kcal and ${n0(s.target.protein)} g protein a day.`);
  if (s.burn?.learned || s.burn?.formula)
    out.push(`What I burn: ${s.burn.learned ? `${n0(s.burn.learned)} kcal a day, learned from my data` : 'not learned yet'}${s.burn.formula ? ` (formula ${n0(s.burn.formula)})` : ''}.`);
  if (s.goals.length) {
    out.push('', 'Goals:');
    for (const g of s.goals) out.push(`- ${g.name}${g.main ? ' (main)' : g.role === 'hold' ? ' (hold)' : ''}: ${g.progress}`);
  }
  if (s.weeks.length) {
    out.push('', 'Week by week:');
    for (const w of s.weeks) {
      const days = w.soFar ?? 7;
      const sessions = `${w.sessions} ${w.sessions === 1 ? 'session' : 'sessions'}`;
      const weighIns = `${w.weighIns} ${w.weighIns === 1 ? 'weigh-in' : 'weigh-ins'}`;
      // A week paused from start to end has nothing to count: say so instead of a row of zeros.
      const parts =
        w.activeDays === 0
          ? [w.soFar ? 'paused so far' : 'paused all week', ...(w.sessions ? [sessions] : []), ...(w.weighIns ? [weighIns] : [])]
          : [sessions];
      if (w.activeDays > 0) {
        if (w.activeDays < days) parts.push(`${days - w.activeDays} ${days - w.activeDays === 1 ? 'day' : 'days'} paused`);
        parts.push(`${w.completeDays} of ${w.activeDays} days complete`);
        if (w.avgKcal !== undefined) parts.push(`${n0(w.avgKcal)} kcal, ${n0(w.avgProtein ?? 0)} g protein`);
        parts.push(weighIns);
      }
      if (w.trendPct !== undefined) parts.push(`trend ${signed(w.trendPct, (x) => x.toFixed(1))} %`);
      out.push(`- Week of ${shortDay(w.monday)}${w.soFar ? ` (so far, ${w.soFar} ${w.soFar === 1 ? 'day' : 'days'})` : ''}: ${parts.join(', ')}`);
    }
  }
  if (s.weight && s.weight.weighIns) {
    const { from, to } = s.weight;
    out.push(
      '',
      from !== undefined && to !== undefined
        ? `Weight: trend ${kg1(from)} → ${kg1(to)} kg (${signed(to - from, kg1)} kg), ${s.weight.weighIns} weigh-ins.`
        : `Weight: ${s.weight.weighIns} weigh-ins${s.weight.lastKg ? `, last ${kg1(s.weight.lastKg)} kg` : ''}; too few for a trend.`,
    );
  }
  if (s.waist?.to) out.push(`Waist: ${s.waist.from && s.waist.from[0] !== s.waist.to[0] ? `${kg1(s.waist.from[1])} cm on ${shortDay(s.waist.from[0])} → ` : ''}${kg1(s.waist.to[1])} cm on ${shortDay(s.waist.to[0])}.`);
  if (s.lifts.length) {
    out.push('', 'Lifts, best estimated 1-rep max per week in kg (– = not done):');
    for (const l of s.lifts) {
      const xs = l.weeks.map((x) => (x === undefined ? '–' : kg1(x))).join(', ');
      const extra = [l.heaviest ? `best set ${l.heaviest}` : '', l.oldBest ? `old best ~${n0(l.oldBest)}` : ''].filter(Boolean).join('; ');
      out.push(`- ${l.name}: ${xs}${extra ? ` (${extra})` : ''}`);
    }
  }
  if (s.activities?.length) out.push('', `Other activities: ${s.activities.slice(-SUMMARY.activities).map((a) => `${shortDay(a.day)} ${activityLine(a)}`).join('; ')}.`);
  if (s.pain.length) out.push('', `Pain of 3 or more out of 10: ${s.pain.map((p) => `${p.name} on ${p.days} ${p.days === 1 ? 'day' : 'days'}`).join('; ')}.`);
  if (s.pauses.length) out.push('', `Pauses: ${s.pauses.join('; ')}.`);
  if (s.reviews.length) {
    out.push('', 'Weekly reviews (what the app suggested, what I did):');
    for (const r of s.reviews) out.push(`- ${shortDay(r.day)}: ${r.text}${r.answer ? ` (${r.answer})` : ''}${r.why ? ` Why: ${r.why}` : ''}`);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

export const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;

export const phaseName = (p: Phase) => PHASE_NAMES[p.type];
