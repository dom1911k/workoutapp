import { addDays, daysBetween } from '../lib/day';
import { pauseOn, PHASE_NAMES, type Pause } from './phases';
import { setMaxes } from './strength';
import { PHASE_STORY } from './tuning';
import type { ExerciseHistory, PhaseType } from './types';

/**
 * §2, §9 "How it went": the facts of one phase, from what was logged. No rating, no comparison. A
 * number that would rest on too little is left out, and the page says "not enough logged".
 */

export interface LiftSet {
  weight: number;
  reps: number;
  max: number;
}
export interface StoryLift {
  name: string;
  /** The best heavy set of the first and the last session. Left out with fewer than 2 sessions. */
  from?: LiftSet;
  to?: LiftSet;
}

/** The numbers, as they're copied into My best times. */
export interface PhaseStory {
  type: PhaseType;
  start: string;
  last: string;
  weeks: number;
  /** Why I started it. */
  why?: string;
  kg?: [number, number];
  /** Undefined: under a week without a pause. */
  perWeek?: number;
  kcal?: number;
  protein?: number;
  /** Complete days behind the averages. */
  days: number;
  lifts: StoryLift[];
}

export interface StoryInput {
  type: PhaseType;
  start: string;
  last: string;
  weeks: number;
  why?: string;
  /** The weight trend at both ends, with the days of the first and last weigh-in in the phase. */
  kg?: [number, number];
  weighDays: string[];
  /** Days with a workout. */
  sessions: string[];
  /** Every day of the phase with food. `complete`: every main meal, with numbers. */
  food: { day: string; complete: boolean; kcal: number; protein: number }[];
  /** The main lifts, in the order they're shown. */
  lifts: { name: string; history: ExerciseHistory[] }[];
  pauses: Pause[];
}

function heavySet(h: ExerciseHistory): LiftSet | undefined {
  const maxes = setMaxes(h.sets);
  let best: LiftSet | undefined;
  h.sets.forEach((s, i) => {
    const max = maxes[i];
    if (max !== undefined && s.weight !== undefined && (!best || max > best.max)) best = { weight: s.weight, reps: s.reps, max: Math.round(max * 10) / 10 };
  });
  return best;
}

/** The first and the last heavy session of a lift. Lighter weeks and band sessions don't show what I could lift. */
function liftStory(name: string, history: ExerciseHistory[]): StoryLift {
  const real = history.filter((h) => !h.light && !h.lighterWeek).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  const heavy = real.filter((h) => h.role === 'heavy');
  const sets = (heavy.length >= PHASE_STORY.liftSessions ? heavy : real).map(heavySet).filter((s): s is LiftSet => !!s);
  return sets.length >= PHASE_STORY.liftSessions ? { name, from: sets[0], to: sets[sets.length - 1] } : { name };
}

export function phaseStory(i: StoryInput): PhaseStory {
  let active = 0;
  for (let d = i.start; d <= i.last; d = addDays(d, 1)) if (!pauseOn(i.pauses, d)) active++;
  const counts = (d: string) => d >= i.start && d <= i.last && !pauseOn(i.pauses, d);
  const full = i.food.filter((f) => f.complete && counts(f.day));
  const mean = (k: 'kcal' | 'protein') => (full.length >= PHASE_STORY.completeDays ? Math.round(full.reduce((s, f) => s + f[k], 0) / full.length) : undefined);
  const weigh = i.weighDays.filter((d) => d >= i.start && d <= i.last).sort();
  return {
    type: i.type,
    start: i.start,
    last: i.last,
    weeks: i.weeks,
    why: i.why?.trim() || undefined,
    kg: i.kg && weigh.length > 1 && daysBetween(weigh[0], weigh[weigh.length - 1]) >= PHASE_STORY.weighSpanDays ? i.kg : undefined,
    perWeek: active >= 7 ? Math.round((i.sessions.filter(counts).length / active) * 70) / 10 : undefined,
    kcal: mean('kcal'),
    protein: mean('protein'),
    days: full.length,
    lifts: i.lifts.map((l) => liftStory(l.name, l.history.filter((h) => h.day >= i.start && h.day <= i.last))),
  };
}

/** The review sentences that belong to a phase: the middle of the week they look back on lies in it. */
export const sentencesOf = <R extends { week: string; helped?: string }>(reviews: R[], start: string, last: string): R[] =>
  reviews.filter((r) => r.helped?.trim() && addDays(r.week, 3) >= start && addDays(r.week, 3) <= last).sort((a, b) => (a.week < b.week ? -1 : 1));

const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const LONG = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const at = (d: string) => new Date(`${d}T12:00`);
/** "2 Feb to 29 Mar 2027". */
export const spanWords = (a: string, b: string) => (a.slice(0, 4) === b.slice(0, 4) ? `${SHORT.format(at(a))} to ${LONG.format(at(b))}` : `${LONG.format(at(a))} to ${LONG.format(at(b))}`);
export const weeksWords = (n: number) => `${n} ${n === 1 ? 'week' : 'weeks'}`;
export const storyTitle = (s: Pick<PhaseStory, 'type' | 'weeks'>) => `${PHASE_NAMES[s.type]}, ${weeksWords(s.weeks)}`;

export const kgWords = (s: PhaseStory) => s.kg && `${s.kg[0].toFixed(1)} to ${s.kg[1].toFixed(1)} kg`;
export const workoutWords = (s: PhaseStory) => (s.perWeek === undefined ? undefined : s.perWeek === 0 ? 'no workouts' : `${s.perWeek} ${s.perWeek === 1 ? 'workout' : 'workouts'} a week`);

/** Under my sentence on Today: one line of numbers, only what's there. */
export function storyLine(s: PhaseStory): string {
  return [storyTitle(s), kgWords(s), workoutWords(s), s.protein !== undefined && `${s.protein} g protein a day`].filter(Boolean).join(', ');
}
