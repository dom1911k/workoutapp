import { addDays, daysBetween, weekStart } from '../lib/day';
import { slopePerDay } from './maintenance';
import { PHASE_NAMES, weightBand } from './phases';
import { estimatedMax } from './strength';
import { GOAL_ESTIMATE_AFTER_WEEKS, GOAL_ESTIMATE_MAX_WEEKS, GOAL_MAX_LOSS_PCT, GOAL_PACE_RANGE, GOALS_ACTIVE_MAX, SESSIONS_PER_WEEK } from './tuning';
import type { PhaseType } from './types';

/**
 * §3 goals: several at once, different ones per phase, every phase with sensible ones already
 * set. Each active goal is Push (working to improve it) or Hold (it mustn't get worse); at most
 * one main Push goal and two others. Everything else is Parked: visible but quiet.
 */

export type GoalKind = 'lift' | 'weight' | 'sessions' | 'protein' | 'regular' | 'waist' | 'custom';
export type GoalRole = 'push' | 'hold' | 'parked';

export interface Goal {
  id: string;
  kind: GoalKind;
  role: GoalRole;
  /** The one main Push goal. */
  main?: boolean;
  /** The phase it came with (or was set in). */
  phaseId?: string;
  /** The phase brought it by itself; I didn't set it up. */
  preset?: boolean;
  /** …but I changed it since, so it's mine now (§11.2). */
  edited?: boolean;
  /** When it was set: progress counts from here. */
  since: string;
  /** Lift: the exercise and weight × reps (or an estimated max when reps is missing). */
  exerciseId?: string;
  weight?: number;
  reps?: number;
  /** Bodyweight trend: a range per week in % of bodyweight, and optionally a weight to reach. */
  rate?: [number, number];
  targetKg?: number;
  /** Sessions a week, g protein a day, the share of days without a long gap between meals (0–1), or waist in cm. */
  target?: number;
  /** Custom: a name, a unit, whether higher is better, and the numbers I enter. */
  name?: string;
  unit?: string;
  higher?: boolean;
  values?: { day: string; value: number }[];
  /** Where it started, for "from … to …". */
  start?: number;
  /** Reached on this day; answered with hold, next or park. */
  reached?: string;
  createdAt: number;
}

export const KIND_NAMES: Record<GoalKind, string> = {
  lift: 'Reach a lift',
  weight: 'Bodyweight trend',
  sessions: 'Sessions a week',
  protein: 'Protein average',
  regular: 'No long gaps between meals',
  waist: 'Waist',
  custom: 'Your own number',
};

// ---- Limits ----

export const active = (goals: Goal[]) => goals.filter((g) => g.role !== 'parked' && !g.reached);

/** Can this goal take this role? At most one main Push and two others (§3). */
export function canSet(goals: Goal[], id: string | undefined, role: GoalRole, main = false): { ok: true } | { ok: false; why: string } {
  if (role === 'parked') return { ok: true };
  const others = active(goals).filter((g) => g.id !== id);
  if (main && others.some((g) => g.main)) return { ok: false, why: 'There’s already a main goal. Make that one a normal goal first.' };
  if (others.length >= GOALS_ACTIVE_MAX) return { ok: false, why: `At most ${GOALS_ACTIVE_MAX} goals at a time: one main goal and two others. Park one first.` };
  return { ok: true };
}

// ---- Presets per phase (§3 "every phase comes with sensible goals already set") ----

export interface PresetContext {
  phaseId: string;
  today: string;
  /** Bench press: estimated max now, and the all-time best (old records included). */
  bench?: { now?: number; best?: number };
  proteinTarget?: number;
  /** Workouts a week in my programme: 4, or 3 with full body. */
  perWeek?: number;
}

/**
 * Cut: weight trend (main, Push), bench (Hold), 4 sessions a week (Push) — the spec's example.
 * The others are my choice in the same spirit.
 */
export function presetGoals(type: PhaseType, c: PresetContext, newId: () => string): Goal[] {
  const g = (o: Omit<Goal, 'id' | 'since' | 'phaseId' | 'createdAt'>): Goal => ({ id: newId(), since: c.today, phaseId: c.phaseId, preset: true, createdAt: Date.now(), ...o });
  const benchNow = c.bench?.now;
  const sessions = (role: GoalRole, main = false) => g({ kind: 'sessions', role, main, target: c.perWeek ?? SESSIONS_PER_WEEK });
  const weight = (t: PhaseType, role: GoalRole, main = false) => {
    const b = weightBand(t);
    return b ? g({ kind: 'weight', role, main, rate: [b[0], b[1]] }) : undefined;
  };
  const bench = (role: GoalRole, main = false, target?: number) => (benchNow || target ? g({ kind: 'lift', role, main, exerciseId: 'bench', weight: round05(target ?? benchNow!) }) : undefined);
  const list: (Goal | undefined)[] =
    type === 'cut'
      ? [weight('cut', 'push', true), bench('hold'), sessions('push')]
      : type === 'reentry'
        ? [sessions('push', true), g({ kind: 'regular', role: 'push', target: 0.8 }), c.proteinTarget ? g({ kind: 'protein', role: 'hold', target: c.proteinTarget }) : undefined]
        : type === 'maintain'
          ? [sessions('push', true), weight('maintain', 'hold'), bench('push', false, benchNow ? benchNow * 1.025 : undefined)]
          : type === 'build'
            ? [bench('push', true, benchNow ? benchNow * 1.05 : undefined), weight('build', 'hold'), c.proteinTarget ? g({ kind: 'protein', role: 'hold', target: c.proteinTarget }) : undefined]
            : [bench('push', true, c.bench?.best && benchNow ? Math.max(c.bench.best, benchNow * 1.025) : undefined), sessions('hold'), weight('peak', 'hold')];
  const out = list.filter((x): x is Goal => !!x);
  if (!out.some((x) => x.main) && out.length) out[0] = { ...out[0], main: true, role: 'push' };
  return out;
}

const round05 = (n: number) => Math.round(n * 2) / 2;

// ---- Conflict check (§3), in plain words. I can overrule it. ----

export interface ConflictContext {
  phase: PhaseType;
  goals: Goal[];
  /** All-time best estimated max per exercise (old records and since my return). */
  bestMax: Record<string, number>;
  names?: Record<string, string>;
}

export interface Conflict {
  text: string;
  /** What to do instead, if there's a clear one. */
  suggest?: { role: GoalRole };
}

/** Estimated max a lift goal stands for. */
export const goalMax = (g: Goal) => (g.weight === undefined ? undefined : g.reps ? estimatedMax(g.weight, g.reps, 0) : g.weight);

const direction = (g: Goal): -1 | 0 | 1 => {
  if (g.kind !== 'weight' || !g.rate) return 0;
  const mid = (g.rate[0] + g.rate[1]) / 2;
  return mid < -0.1 ? -1 : mid > 0.1 ? 1 : 0;
};

export function conflicts(g: Goal, c: ConflictContext): Conflict[] {
  const out: Conflict[] = [];
  const name = (id?: string) => (id && c.names?.[id]) || 'this lift';
  if (g.kind === 'lift' && g.role === 'push' && c.phase === 'cut') {
    const best = c.bestMax[g.exerciseId ?? ''];
    const target = goalMax(g);
    if (best !== undefined && target !== undefined && target >= best)
      out.push({ text: `An all-time ${name(g.exerciseId).toLowerCase()} record is hard during a Cut: you’re eating less. Hold it now and push it in a Peak?`, suggest: { role: 'hold' } });
  }
  if (g.kind === 'weight' && g.rate && Math.min(...g.rate) < -GOAL_MAX_LOSS_PCT)
    out.push({ text: `Losing faster than ${GOAL_MAX_LOSS_PCT} % a week costs muscle and strength, and it’s hard to keep up. The app keeps a Cut at 0.75 % or slower.` });
  const d = direction(g);
  if (d !== 0 && g.role !== 'parked') {
    const other = active(c.goals).find((x) => x.id !== g.id && direction(x) === -d);
    if (other) out.push({ text: 'A goal to gain weight and one to lose it pull against each other. Which comes first? Park the other one for now.' });
    else if ((d > 0 && c.phase === 'cut') || (d < 0 && c.phase === 'build'))
      out.push({ text: `This goal ${d > 0 ? 'gains' : 'loses'} weight, but you’re in a ${PHASE_NAMES[c.phase]}. Which comes first? You can change the phase, or park this goal.` });
  }
  return out;
}

// ---- Progress (§3): where I started, where I am, and a range for when ----

export interface Progress {
  /** "from 62 kg", "from 2.1 a week". */
  start?: number;
  now?: number;
  target?: number;
  /** 0–1 of the way from start to target, where that makes sense. */
  share?: number;
  /** A Hold goal: still where it was? */
  holding?: boolean;
  reached: boolean;
  /** "between late March and early May", or why there's none yet. */
  when?: string;
  /** Weeks of data behind it. */
  weeks: number;
}

export interface GoalData {
  today: string;
  /** Lift: estimated max per session (current level), oldest first. */
  lift?: { day: string; max: number }[];
  /** Weight: the trend per weigh-in, oldest first. */
  weight?: { day: string; kg: number; trend: number }[];
  /**
   * Sessions per week, oldest first, the current week last (it may be unfinished). Undefined for a
   * week that doesn't count: one with paused days (§6.7), or from before the first workout.
   */
  sessions?: (number | undefined)[];
  /** Average protein a day over the last 2 weeks (days with food logged). */
  protein?: number;
  /** Share of days without a long gap between meals over the last 2 weeks. */
  regular?: number;
  /** Waist measurements in cm, oldest first (§7). */
  waist?: { day: string; value: number }[];
}

const PART = (d: number) => (d <= 10 ? 'early' : d <= 20 ? 'mid' : 'late');
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long' });
const MONTH_YEAR = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
function when(day: string, today: string) {
  const d = new Date(`${day}T12:00:00Z`);
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return `${PART(d.getUTCDate())} ${(sameYear ? MONTH : MONTH_YEAR).format(d)}`;
}

/** "between late March and early May", never a single date. */
export function whenWords(today: string, weeksNeeded: number): string {
  if (weeksNeeded > GOAL_ESTIMATE_MAX_WEEKS) return 'not at this pace';
  const a = when(addDays(today, Math.round((weeksNeeded / GOAL_PACE_RANGE[1]) * 7)), today);
  const b = when(addDays(today, Math.round((weeksNeeded / GOAL_PACE_RANGE[0]) * 7)), today);
  return a === b ? `around ${a}` : `between ${a} and ${b}`;
}

/** Pace per week from a straight line through the last 8 weeks of points. */
function pace(points: { day: string; v: number }[], today: string): number | undefined {
  const recent = points.filter((p) => daysBetween(p.day, today) <= 56);
  const s = slopePerDay(recent.map((p) => ({ day: p.day, kg: p.v })));
  return s === undefined ? undefined : s * 7;
}

/** Estimate when, if there are 4 weeks of data and it's moving the right way. */
function eta(points: { day: string; v: number }[], now: number, target: number, today: string, since: string): string | undefined {
  const first = points.find((p) => p.day >= since)?.day ?? points[0]?.day;
  const weeks = first ? daysBetween(first, today) / 7 : 0;
  if (weeks < GOAL_ESTIMATE_AFTER_WEEKS) return `An estimate after ${GOAL_ESTIMATE_AFTER_WEEKS} weeks of data.`;
  const p = pace(points, today);
  if (p === undefined) return undefined;
  const need = target - now;
  if (Math.sign(p) !== Math.sign(need) || Math.abs(p) < 1e-6) return 'not at this pace';
  return whenWords(today, need / p);
}

export function progress(g: Goal, d: GoalData): Progress {
  const weeksSince = Math.max(0, daysBetween(g.since, d.today) / 7);
  const base: Progress = { reached: false, weeks: Math.floor(weeksSince) };
  if (g.kind === 'lift') {
    const pts = d.lift ?? [];
    const target = goalMax(g);
    const now = pts.length ? pts[pts.length - 1].max : undefined;
    const start = g.start ?? pts.filter((p) => p.day <= g.since).pop()?.max ?? pts.find((p) => p.day >= g.since)?.max;
    if (now === undefined || target === undefined) return { ...base, target };
    const reached = now >= target;
    const holding = g.role === 'hold' ? start === undefined || now >= start * 0.97 : undefined;
    const share = start !== undefined && target > start ? Math.max(0, Math.min(1, (now - start) / (target - start))) : undefined;
    return {
      ...base,
      start,
      now,
      target,
      share,
      holding,
      reached: g.role === 'push' && reached,
      when: g.role === 'push' && !reached ? eta(pts.map((p) => ({ day: p.day, v: p.max })), now, target, d.today, g.since) : undefined,
    };
  }
  if (g.kind === 'weight') {
    const pts = d.weight ?? [];
    if (pts.length < 2) return base;
    const last = pts[pts.length - 1];
    const from = [...pts].reverse().find((p) => daysBetween(p.day, last.day) >= 28) ?? pts[0];
    const days = daysBetween(from.day, last.day);
    const rate = days >= 7 ? (((last.trend - from.trend) / from.trend) * 100 * 7) / days : undefined;
    const inRange = rate !== undefined && !!g.rate && rate >= g.rate[0] && rate <= g.rate[1];
    const start = g.start ?? pts.filter((p) => p.day <= g.since).pop()?.trend ?? pts[0].trend;
    const reachedKg = g.targetKg !== undefined && (start > g.targetKg ? last.trend <= g.targetKg : last.trend >= g.targetKg);
    return {
      ...base,
      start,
      now: rate === undefined ? undefined : Math.round(rate * 100) / 100,
      target: g.targetKg,
      holding: g.role === 'hold' ? inRange || rate === undefined : undefined,
      reached: reachedKg,
      when:
        g.targetKg !== undefined && !reachedKg
          ? eta(
              pts.map((p) => ({ day: p.day, v: p.trend })),
              last.trend,
              g.targetKg,
              d.today,
              g.since,
            )
          : undefined,
    };
  }
  if (g.kind === 'sessions') {
    // Full weeks only, and only from the first full week of the goal: weeks before it don't count.
    const w = d.sessions ?? [];
    const monday = weekStart(d.today);
    const full = w
      .map((n, i) => ({ n, from: addDays(monday, -7 * (w.length - 1 - i)) }))
      .slice(0, -1)
      .filter((x) => x.from >= g.since)
      .map((x) => x.n)
      .filter((n): n is number => n !== undefined)
      .slice(-4);
    const avg = full.length ? full.reduce((s, x) => s + x, 0) / full.length : undefined;
    return { ...base, now: avg === undefined ? undefined : Math.round(avg * 10) / 10, target: g.target, holding: g.role === 'hold' ? avg === undefined || avg >= (g.target ?? 0) - 0.5 : undefined, reached: false };
  }
  if (g.kind === 'protein' || g.kind === 'regular') {
    const now = g.kind === 'protein' ? d.protein : d.regular;
    return { ...base, now, target: g.target, holding: g.role === 'hold' ? now === undefined || now >= (g.target ?? 0) * 0.95 : undefined, reached: false };
  }
  // Custom: the numbers I enter. Waist: my measurements (§7), lower is better.
  const vals = g.kind === 'waist' ? (d.waist ?? []) : (g.values ?? []);
  const lower = g.kind === 'waist' || g.higher === false;
  const now = vals.length ? vals[vals.length - 1].value : undefined;
  const start = g.start ?? vals[0]?.value;
  const target = g.target;
  if (now === undefined || target === undefined) return { ...base, start, target };
  const better = lower ? now <= target : now >= target;
  const share = start !== undefined && target !== start ? Math.max(0, Math.min(1, (now - start) / (target - start))) : undefined;
  return {
    ...base,
    start,
    now,
    target,
    share,
    reached: g.role === 'push' && better,
    holding: g.role === 'hold' ? start === undefined || (lower ? now <= start : now >= start) : undefined,
    when: g.role === 'push' && !better ? eta(vals.map((v) => ({ day: v.day, v: v.value })), now, target, d.today, g.since) : undefined,
  };
}
