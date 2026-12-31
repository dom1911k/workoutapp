import { addDays, daysBetween } from '../lib/day';
import { easySteps, startOver, stepsOf, STEP_WORDS, type EasyStep } from './easy';
import { CUT_BREAK_AFTER_WEEKS, CUT_QUESTION_DAYS, CUT_RATES, GAP_QUESTION_DAYS, PHASE_TRACKING, PHASE_WEEKS, WEIGHT_BAND_PCT } from './tuning';
import type { PhaseType, TrainingPhase } from './types';

/**
 * §2 phases: exactly one at a time. It sets the targets, the expected weight trend, how
 * training progresses and how much I have to track. §6.7 a pause puts it on hold: paused days
 * don't count, so it continues later with the same number of weeks left. An inserted phase (an
 * easier Re-entry after a gap, or a maintenance break in a long Cut) holds it the same way.
 */

export type { PhaseType };
export type Tracking = 'full' | 'light' | 'off';

export interface Phase {
  id: string;
  type: PhaseType;
  /** First day. A planned phase has none until it starts. */
  start?: string;
  /** The first day after it, once it ended. */
  end?: string;
  /** Planned length in weeks. None: open (Maintain). */
  weeks?: number;
  /** "Why I'm doing this", one line I write myself. */
  why?: string;
  tracking: Tracking;
  /** Review rule 8: Full tracking until this day, then back to `tracking`. */
  fullUntil?: string;
  /** Protein per kg, if I changed it (1.6–2.2). */
  proteinPerKg?: number;
  /** §6.5 how fast a Cut goes; not answered yet: gentle. */
  pace?: CutPace;
  /** Calories added to the phase's target by the review or by hand (can be negative). */
  kcalAdjust?: number;
  /** An inserted Re-entry or maintenance break: the phase that continues after it. */
  resumes?: string;
  /**
   * §5.4 a return's Re-entry: the day of its first workout, `null` while there's none. Its weeks
   * count from there, so easier weeks can't run out before I've trained. Worked out when the
   * phases are read (lib/phases.ts), never stored.
   */
  firstWorkout?: string | null;
  /** §5.4 a Re-entry's easy weeks, one step each. Older ones only know how many weeks (engine/easy.ts). */
  steps?: EasyStep[];
  /** I stopped again in the middle: its weeks count from here. */
  countFrom?: string;
  /** The workout that put this Re-entry in: discarded without a set, the easy weeks go too. */
  startedBy?: string;
  /** Planned phases: their place in the plan. */
  order?: number;
  /** Part of the suggested first plan I haven't changed or confirmed yet. */
  proposal?: boolean;
  /** Review rule 7 accepted: one accessory set fewer for the rest of this phase. */
  fewerAccessories?: boolean;
  /** The end question was answered with "ask again later" up to this day. */
  askAfter?: string;
  /**
   * What starting this phase moved: where the phases it ended would have ended, the goals it
   * parked, and its own place in the plan. Changing my mind before its first day puts it back.
   */
  before?: { ends: Record<string, string | null>; goals: { id: string; role: string; main?: boolean }[]; order?: number; proposal?: boolean };
  createdAt: number;
}

export interface Pause {
  id: string;
  kind: 'vacation' | 'ill';
  start: string;
  /** Vacation: the day I'm back, as planned. */
  until?: string;
  /** The first day back, once I said so. */
  end?: string;
  /** Vacation level (§6.7): meals only, with camera (rough numbers from photos), or nothing at all. */
  level: 'meals' | 'camera' | 'off';
  /** Filed afterwards, from "Were you away, ill, or just not logging?" */
  filed?: boolean;
}

export const PHASE_NAMES: Record<PhaseType, string> = { reentry: 'Re-entry', cut: 'Cut', maintain: 'Maintain', build: 'Build', peak: 'Peak' };
export const PHASE_FOR: Record<PhaseType, string> = {
  reentry: 'Coming back after a break',
  cut: 'Lose fat, keep muscle',
  maintain: 'Hold, consolidate',
  build: 'Gain muscle',
  peak: 'Go for a lift record',
};
export const TRACKING_NAMES: Record<Tracking, string> = { full: 'Full', light: 'Light', off: 'Off' };
export const TRACKING_WORDS: Record<Tracking, string> = {
  full: 'calories, protein, carbs and fat',
  light: 'meals eaten and protein only',
  off: 'weigh-ins only',
};

export const defaultWeeks = (t: PhaseType): number | undefined => PHASE_WEEKS[t];
export const defaultTracking = (t: PhaseType): Tracking => PHASE_TRACKING[t];

/** The pause a day falls in: from its start up to (not including) the day I was back. */
export function pauseOn(pauses: Pause[], day: string): Pause | undefined {
  return pauses.find((p) => p.start <= day && (p.end === undefined || day < p.end));
}

/**
 * The phase a day belongs to. Started phases that cover the day; when an inserted phase covers
 * it too, the one that started last wins (it holds the other).
 */
export function phaseOn(phases: Phase[], day: string): Phase | undefined {
  let best: Phase | undefined;
  for (const p of phases) {
    if (!p.start || p.start > day || (p.end !== undefined && day >= p.end)) continue;
    if (!best || p.start > best.start! || (p.start === best.start && p.createdAt > best.createdAt)) best = p;
  }
  return best;
}

/** Days that counted for a phase, up to and including `through`: its own days, not paused. */
export function activeDays(p: Phase, phases: Phase[], pauses: Pause[], through: string): number {
  if (!p.start || p.start > through || p.firstWorkout === null) return 0;
  const last = p.end !== undefined && addDays(p.end, -1) < through ? addDays(p.end, -1) : through;
  let n = 0;
  for (let d = p.firstWorkout ?? p.start; d <= last; d = addDays(d, 1)) if (!pauseOn(pauses, d) && phaseOn(phases, d)?.id === p.id) n++;
  return n;
}

export interface PhaseNow {
  phase: Phase;
  /** Day of the phase, 1 on its first day (paused days don't count). */
  day: number;
  week: number;
  /** Planned weeks; none for an open phase. */
  weeks?: number;
  /** The last day of the plan has come (or gone). */
  ending: boolean;
  /** Past the planned length: "week 9, planned 8". */
  over: boolean;
  /** On hold today. */
  paused?: Pause;
  /** An inserted phase: the one that continues after it. */
  then?: Phase;
  tracking: Tracking;
}

/** Where I am today. */
export function phaseNow(phases: Phase[], pauses: Pause[], today: string): PhaseNow | undefined {
  const paused = pauseOn(pauses, today);
  // On a pause, the phase I was in when it started.
  const phase = phaseOn(phases, today) ?? (paused ? phaseOn(phases, addDays(paused.start, -1)) : undefined);
  if (!phase) return undefined;
  const n = activeDays(phase, phases, pauses, today);
  const day = Math.max(1, paused ? n + 1 : n);
  const week = Math.floor((day - 1) / 7) + 1;
  const weeks = phase.weeks;
  const tracking = phase.fullUntil && today < phase.fullUntil ? 'full' : phase.tracking;
  return {
    phase,
    day,
    week,
    weeks,
    ending: weeks !== undefined && day >= weeks * 7,
    over: weeks !== undefined && week > weeks,
    paused,
    then: phase.resumes ? phases.find((p) => p.id === phase.resumes) : undefined,
    tracking,
  };
}

/** "Cut, week 3 of 8", "Maintain, week 5", "Cut, week 9, planned 8". */
export function phaseText(n: PhaseNow): string {
  const name = PHASE_NAMES[n.phase.type];
  if (n.weeks === undefined) return `${name}, week ${n.week}`;
  if (n.over) return `${name}, week ${n.week}, planned ${n.weeks}`;
  return `${name}, week ${n.week} of ${n.weeks}`;
}

/** The phase line on Today: "Cut, week 3 of 8", or "Re-entry, last day. Cut from tomorrow." once that's settled. */
export function phaseLine(n: PhaseNow, next: Phase | undefined): string {
  if (!next) return phaseText(n);
  // An inserted phase only holds the one I'm in: that isn't its last day.
  return `${next.resumes ? phaseText(n) : `${PHASE_NAMES[n.phase.type]}, last day`}. ${PHASE_NAMES[next.type]} from tomorrow.`;
}

/** What the training rules need (§5.4): Re-entry by its step this week, the others by type. */
export function trainingPhaseOf(n: PhaseNow | undefined): TrainingPhase {
  if (!n) return { type: 'maintain' };
  if (n.phase.type !== 'reentry') return { type: n.phase.type };
  const steps = stepsOf(n.phase);
  return { type: 'reentry', step: steps[Math.min(n.week, steps.length) - 1] };
}

/** §5.4 the easy weeks as they stand today. */
export interface EasyNow {
  week: number;
  weeks: number;
  step: EasyStep;
  steps: EasyStep[];
  /** They begin with my next workout; until then the phase I'm in goes on. */
  pending: boolean;
  /** Days since the last workout with real weights. */
  days?: number;
}

/**
 * §5.4 after 10 days or more without real weights the easy weeks begin by themselves, with the
 * next workout (31 December 2026). In the middle of a Re-entry the table starts over, and steps
 * I hadn't got to still come. `lastReal`: the last workout with real weights, also one that's
 * open right now. `mine`: I skipped them or added a week before they began.
 */
export function easyNow(phases: Phase[], pauses: Pause[], today: string, lastReal: string | undefined, mine?: { from: string; steps: EasyStep[] }): EasyNow | undefined {
  const days = lastReal ? daysBetween(lastReal, today) : undefined;
  if (lastReal && days !== undefined) {
    const was = phaseOn(phases, lastReal);
    const open = was?.type === 'reentry' ? stepsOf(was).slice(Math.ceil(activeDays(was, phases, pauses, lastReal) / 7)) : [];
    const table = easySteps(days).length ? startOver(days, open) : [];
    const steps = table.length && mine?.from === lastReal ? mine.steps : table;
    if (steps.length) return { week: 1, weeks: steps.length, step: steps[0], steps, pending: true, days };
    if (table.length) return undefined;
  }
  const n = phaseNow(phases, pauses, today);
  if (n?.phase.type !== 'reentry') return undefined;
  const steps = stepsOf(n.phase);
  const week = Math.min(n.week, steps.length);
  return { week, weeks: steps.length, step: steps[week - 1], steps, pending: false, days };
}

/** "Easy week 1 of 3. Half the sets, on purpose." */
export const easyLabel = (e: EasyNow) => (e.weeks === 1 ? 'One easy week' : `Easy week ${e.week} of ${e.weeks}`);
export const easyLine = (e: EasyNow) => `${easyLabel(e)}. ${STEP_WORDS[e.step]}`;

/** §2 the expected weight trend per week, in % of bodyweight. Re-entry isn't judged. */
export const weightBand = (t: PhaseType): readonly [number, number] | undefined => (t === 'reentry' ? undefined : WEIGHT_BAND_PCT[t]);

/** The band in kg a week, for the words: "−0.2 to −0.6 kg a week". */
export function bandKg(t: PhaseType, kg: number): [number, number] | undefined {
  const b = weightBand(t);
  return b ? [Math.round(b[0] * kg) / 100, Math.round(b[1] * kg) / 100] : undefined;
}

export type CutPace = keyof typeof CUT_RATES;
/** "about 0.3 kg a week": what a pace means at my weight. Without a weight, in percent. */
export const paceWords = (pace: CutPace, kg?: number) => (kg ? `about ${(Math.round(kg * CUT_RATES[pace] * 10) / 10).toFixed(1)} kg a week` : `${Math.round(CUT_RATES[pace] * 10000) / 100} % of your weight a week`);
/** §6.5 a Cut that has just begun and hasn't been asked how fast it should go. */
export const asksPace = (n: PhaseNow | undefined): boolean => !!n && !n.paused && n.phase.type === 'cut' && !n.phase.pace && n.day <= CUT_QUESTION_DAYS;

/** "about 0.4–0.6 kg less a week" / "roughly flat" / "within 0.2 kg either way". */
export function expectedWords(t: PhaseType, kg?: number): string {
  if (t === 'reentry') return 'roughly flat, not judged';
  const b = weightBand(t)!;
  if (!kg) return `${b[0] > 0 ? '+' : ''}${b[0]} to ${b[1] > 0 ? '+' : ''}${b[1]} % a week`;
  const [lo, hi] = bandKg(t, kg)!;
  const f = (x: number) => Math.abs(x).toFixed(1);
  if (lo < 0 && hi > 0) return Math.abs(lo) === hi ? `within ${f(hi)} kg a week either way` : `between −${f(lo)} and +${f(hi)} kg a week`;
  if (hi <= 0) return `${f(hi)}–${f(lo)} kg less a week`;
  return `${f(lo)}–${f(hi)} kg more a week`;
}

/**
 * §7 the phase's expected band, drawn behind the trend line: it opens from the trend on the
 * phase's first day by the band's % a week. A straight fan, so its two ends are enough.
 * None for Re-entry (not judged) or before there's a trend to start from.
 */
export function expectedBand(t: PhaseType, start: string, trend: { day: string; trend: number }[], to: string): { day: string; lo: number; hi: number }[] | undefined {
  const b = weightBand(t);
  if (!b || to <= start) return undefined;
  const before = trend.filter((p) => p.day <= start);
  const at = before[before.length - 1] ?? trend.find((p) => p.day > start && p.day < to);
  if (!at) return undefined;
  const from = at.day > start ? at.day : start;
  const weeks = daysBetween(from, to) / 7;
  return [
    { day: from, lo: at.trend, hi: at.trend },
    { day: to, lo: at.trend * (1 + (b[0] * weeks) / 100), hi: at.trend * (1 + (b[1] * weeks) / 100) },
  ];
}

/** §2 at the planned end, or after 10 weeks of cutting: extend, move on, or 2 weeks at maintenance first. */
export interface EndQuestion {
  /** Why it's asked now. */
  reason: 'end' | 'long-cut';
  /** The phase that would come next: the inserted phase's own, then the plan. */
  next?: Phase | PhaseType;
  /** Suggest the maintenance break first. */
  breakFirst: boolean;
  /** Weeks of cutting since the start or the last break. */
  cutWeeks?: number;
}

/** Weeks of cutting since the Cut started or since its last maintenance break ended. */
export function cutWeeks(p: Phase, phases: Phase[], pauses: Pause[], today: string): number {
  if (p.type !== 'cut' || !p.start) return 0;
  const breaks = phases.filter((q) => q.resumes === p.id && q.type === 'maintain' && q.end && q.end <= today);
  const from = breaks.length ? breaks.map((q) => q.end!).sort().pop()! : p.start;
  let n = 0;
  for (let d = from; d <= today; d = addDays(d, 1)) if (!pauseOn(pauses, d) && phaseOn(phases, d)?.id === p.id) n++;
  return Math.floor(n / 7);
}

/** The phase that's already chosen and starts after today (usually tomorrow morning). */
export const bookedPhase = (phases: Phase[], today: string) => phases.find((p) => p.start !== undefined && p.start > today);

/** The end question, if it's due today and not answered yet. Planned phases in plan order. */
export function endQuestion(phases: Phase[], pauses: Pause[], today: string): EndQuestion | undefined {
  const n = phaseNow(phases, pauses, today);
  if (!n || n.paused || bookedPhase(phases, today)) return undefined;
  if (n.phase.askAfter && today < n.phase.askAfter) return undefined;
  const plan = planned(phases);
  const next = n.then ?? plan[0];
  const cw = cutWeeks(n.phase, phases, pauses, today);
  const longCut = n.phase.type === 'cut' && cw >= CUT_BREAK_AFTER_WEEKS;
  if (n.ending) return { reason: 'end', next, breakFirst: longCut, cutWeeks: n.phase.type === 'cut' ? cw : undefined };
  if (longCut) return { reason: 'long-cut', next, breakFirst: true, cutWeeks: cw };
  return undefined;
}

/** The plan: phases not started yet, in order. */
export const planned = (phases: Phase[]) => phases.filter((p) => !p.start).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

/** A phase that hasn't had a day yet, back in the plan: at the front unless `order` says where. */
export const backToPlan = (p: Phase, phases: Phase[], order = Math.min(1, ...planned(phases).map((x) => x.order ?? 0)) - 1): Phase => ({
  ...p,
  start: undefined,
  end: undefined,
  before: undefined,
  proposal: p.before?.proposal,
  order,
});

/**
 * The day a change starts: today if nothing of today depends on the old phase yet (no food
 * logged, no workout), otherwise tomorrow morning (§2 "starts the next morning").
 */
export const startDay = (today: string, usedToday: boolean) => (usedToday ? addDays(today, 1) : today);

/** The last day a weigh-in is "after a pause" and not judged (§6.7). */
export function notJudged(pauses: Pause[], day: string, days: number): boolean {
  return pauses.some((p) => p.end !== undefined && day >= p.end && daysBetween(p.end, day) < days);
}

/** The most recent day the phase changed or a pause ended, on or before `day`: water shifts start there. */
export function lastSwitch(phases: Phase[], pauses: Pause[], day: string, lookBack = 120): string | undefined {
  let prev = phaseOn(phases, addDays(day, -lookBack))?.id;
  let found: string | undefined;
  for (let k = lookBack - 1; k >= 0; k--) {
    const d = addDays(day, -k);
    const id = phaseOn(phases, d)?.id;
    if (id !== prev) found = d;
    prev = id;
  }
  for (const p of pauses) if (p.end && p.end <= day && (!found || p.end > found)) found = p.end;
  return found;
}

/**
 * §6.7 "If I simply disappear": after 5 or more days without any entry, the first thing on
 * Today is one question, once per gap. Not when a pause already covers it.
 */
export function gapQuestion(lastEntry: string | undefined, today: string, answeredFor: string | undefined, pauses: Pause[]): { from: string; to: string; days: number } | undefined {
  if (!lastEntry || answeredFor === lastEntry) return undefined;
  const days = daysBetween(lastEntry, today) - 1;
  if (days < GAP_QUESTION_DAYS) return undefined;
  const from = addDays(lastEntry, 1);
  const to = addDays(today, -1);
  if (pauseOn(pauses, from) || pauseOn(pauses, today)) return undefined;
  return { from, to, days };
}

/** §6.7 on the return date ask "Back home?" rather than switching by itself. */
export const backHomeDue = (p: Pause | undefined, today: string) => !!p && p.kind === 'vacation' && p.end === undefined && p.until !== undefined && today >= p.until;
