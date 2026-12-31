import { addDays, daysBetween, weekStart } from '../lib/day';
import { DEFAULT_SET_PACE_S, LIGHTER_WEEK_AFTER_WEEKS, READINESS_LOW_COUNT, SESSIONS_PER_WEEK } from './tuning';
import type { Programme, SessionTemplate } from './types';

/**
 * §5.1: a queue, not a calendar. The next session is always the next one in line, on whatever day
 * I like; nothing is ever missed or overdue.
 */

export interface DoneSession {
  day: string;
  /** The template it came from; free sessions have none and don't move the queue. */
  templateId?: string;
  /** Muscles worked, for "same muscles as yesterday". */
  muscles?: string[];
}

/** The next session in the queue: the one after the last template done, or the first. */
export function nextInQueue(p: Programme, done: DoneSession[]): SessionTemplate {
  const last = [...done].filter((d) => d.templateId && p.sessions.some((s) => s.id === d.templateId)).sort((a, b) => (a.day < b.day ? -1 : 1)).pop();
  if (!last) return p.sessions[0];
  const i = p.sessions.findIndex((s) => s.id === last.templateId);
  return p.sessions[(i + 1) % p.sessions.length];
}

/** The queue from the next one on, e.g. Lower A, Upper B, Lower B, Upper A. */
export function queueFrom(p: Programme, next: SessionTemplate): SessionTemplate[] {
  const i = p.sessions.findIndex((s) => s.id === next.id);
  return p.sessions.map((_, k) => p.sessions[(i + k) % p.sessions.length]);
}

/**
 * §5.1: the week's dots: 4 that fill up (3 with three workouts a week), more if I do more. Monday
 * to Sunday, so they start empty every Monday without comment.
 */
export function weekDots(done: DoneSession[], today: string, perWeek: number = SESSIONS_PER_WEEK): { filled: number; total: number } {
  const monday = weekStart(today);
  const filled = done.filter((d) => d.day >= monday && d.day <= today).length;
  return { filled, total: Math.max(perWeek, filled) };
}

/** 0 = Monday … 6 = Sunday. */
export const weekday = (day: string) => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const WEEKDAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** §5.1 what's next, without a day: "Lower B is up next, on whatever day you like." */
export const upNext = (next: string) => `${next} is up next, on whatever day you like.`;

/** §5.1: trained the same muscles yesterday → suggest a rest day or a Short session. */
export function sameMusclesAsYesterday(done: DoneSession[], today: string, next: string[]): string[] {
  const y = addDays(today, -1);
  const yesterday = new Set(done.filter((d) => d.day === y).flatMap((d) => d.muscles ?? []));
  return [...new Set(next.filter((m) => yesterday.has(m)))];
}

// ---- Readiness (§5.6) ----

export type Level = 'low' | 'ok' | 'good';
/** "Sore? No, A bit, Very." It counts on its own (31 December 2026). */
export type Sore = 'no' | 'bit' | 'very';
export interface Readiness {
  sleep: Level;
  energy: Level;
  /** Sore in what this workout uses. Workouts from before 0.21 don't have it. */
  sore?: Sore;
}
export const READY: Readiness = { sleep: 'ok', energy: 'ok', sore: 'no' };
/** Sleep and energy both low → offer the Short version or one set fewer. */
export const lowDay = (r: Readiness) => [r.sleep, r.energy].filter((x) => x === 'low').length >= READINESS_LOW_COUNT;

/** Which half of the body a workout trains; none for a full-body one. */
export type Half = 'upper' | 'lower';
export const halfOf = (templateId?: string): Half | undefined => (templateId?.startsWith('upper') ? 'upper' : templateId?.startsWith('lower') ? 'lower' : undefined);
/** §5.6 "Not today": the next workout in the queue for the other half of the body, if there is one. */
export function otherHalf(p: Programme, t: SessionTemplate): SessionTemplate | undefined {
  const half = halfOf(t.id);
  return half && queueFrom(p, t).find((x) => halfOf(x.id) && halfOf(x.id) !== half);
}

// ---- Lighter week (§5.4) ----

/**
 * Offered after 6 weeks of steady training (3 or more sessions in each), or earlier if two main
 * lifts dropped twice and I've been feeling run down. Counted since the last lighter week or
 * the start of training.
 */
export function lighterWeekDue(o: {
  today: string;
  sessions: DoneSession[];
  since: string;
  mainLiftsDroppingTwice: number;
  runDownSessions: number;
}): boolean {
  if (o.mainLiftsDroppingTwice >= 2 && o.runDownSessions >= 2) return true;
  let monday = weekStart(o.today);
  let steady = 0;
  for (let w = 0; w < 52; w++) {
    monday = addDays(monday, -7);
    if (monday < weekStart(o.since)) break;
    const n = o.sessions.filter((s) => s.day >= monday && s.day < addDays(monday, 7)).length;
    if (n >= 3) steady++;
    else break;
  }
  return steady >= LIGHTER_WEEK_AFTER_WEEKS;
}

// ---- Time left (§5.7) ----

/**
 * Seconds per set, learned from my real pace: the median gap between logged sets in recent
 * sessions, by main lifts, their test sets, and accessories. Before there's enough, the defaults.
 */
export type Pace = Record<'main' | 'accessory' | 'test', number>;
export function learnedPace(gaps: Record<keyof Pace, number[]>): Pace {
  const median = (xs: number[], fallback: number) => {
    const ok = xs.filter((x) => x > 20 && x < 900).sort((a, b) => a - b);
    return ok.length >= 6 ? ok[Math.floor(ok.length / 2)] : fallback;
  };
  return { main: median(gaps.main, DEFAULT_SET_PACE_S.main), accessory: median(gaps.accessory, DEFAULT_SET_PACE_S.accessory), test: median(gaps.test, DEFAULT_SET_PACE_S.test) };
}

/** Roughly how many minutes are left: remaining sets × pace, warm-ups at half. */
export function minutesLeft(remaining: Record<keyof Pace | 'warmups', number>, pace: Pace): number {
  const s = remaining.main * pace.main + remaining.test * pace.test + remaining.warmups * pace.main * 0.4 + remaining.accessory * pace.accessory;
  return Math.max(0, Math.round(s / 60));
}

/** Days since the last session of any kind; undefined if there was none. */
export const daysSinceLast = (done: DoneSession[], today: string) => {
  const last = [...done].map((d) => d.day).sort().pop();
  return last ? daysBetween(last, today) : undefined;
};
