import { addDays } from '../lib/day';
import { easySteps, type EasyStep } from './easy';
import { presetGym } from './gym';
import { LIBRARY, libraryExercise } from './library';
import { adjustAfterSet, afterCalibration, calibrationNext, prescribe } from './prescribe';
import { fill, programme, type FillContext } from './programme';
import { rng } from './simulate';
import { ladder, rungOf } from './small';
import { CALIBRATION_MANY } from './tuning';
import type { ExerciseHistory, LoggedSet, PastRecord, PlannedSet, Role, TrainingPhase } from './types';

/**
 * §12 the simulation of a return (31 December 2026): the whole upper/lower programme, four
 * workouts a week, for a lighter, an average and a stronger person. Either they start fresh after
 * a break, with or without their old bests, or they train for 8 weeks first and then stop for a
 * number of days. They do what the app asks as far as they can and answer honestly.
 */

/** What the average person could lift once, in kg; for bands what the three feel like (`bands`); for the rest the reps or seconds they can do (`reps`). */
const CAN: Record<string, { max?: number; bands?: number[]; reps?: number }> = {
  bench: { max: 70 },
  squat: { max: 85 },
  ohp: { max: 45 },
  deadlift: { max: 105 },
  rdl: { max: 85 },
  'front-squat': { max: 65 },
  'barbell-row': { max: 62 },
  'seated-db-press': { max: 20.5 },
  'db-bench': { max: 27 },
  'db-curl': { max: 15 },
  'overhead-extension': { max: 16.5 },
  'reverse-fly': { max: 7 },
  'lateral-raise': { max: 9 },
  'split-squat': { max: 24 },
  'bulgarian-split-squat': { max: 22 },
  'db-row': { max: 34 },
};
/** For an exercise the table doesn't have: a guess from how it's loaded. */
const guess = (load: string, seconds?: boolean) => (load === 'barbell' ? { max: 60 } : load === 'dumbbell' ? { max: 16 } : load === 'band' || load === 'assisted' ? { max: 34, bands: [12, 20, 30] } : { reps: seconds ? 60 : 18 });

export const EASY_PEOPLE = [
  { name: 'lighter', of: 0.75 },
  { name: 'average', of: 1 },
  { name: 'stronger', of: 1.3 },
] as const;

export interface EasySet {
  exerciseId: string;
  role: Role;
  kind: LoggedSet['kind'];
  /** What it feels like in kg; the bands have a guess for theirs. None for bodyweight. */
  weight?: number;
  asked: number;
  reps: number;
  left: number;
}
export interface EasyWeek {
  /** The step, or 0 in a normal week. */
  step: EasyStep | 0;
  /** Sets of each workout, without the warm-up. */
  workouts: EasySet[][];
}
export interface EasyRun {
  before: EasyWeek[];
  after: EasyWeek[];
}

export interface EasyCase {
  of: number;
  seed: number;
  /** A clean start with the three easy weeks; or training first, then this many days off. */
  /** `times`: how much stronger they were at their old best than today. None: no old bests. */
  fresh?: { times?: number };
  daysOff?: number;
  weeksBefore?: number;
  weeksAfter?: number;
  steps?: EasyStep[];
  /** How much better or worse a day can be (standard deviation). 0: the same person every day. */
  form?: number;
}

export function simulateEasy(c: EasyCase): EasyRun {
  const r = rng(c.seed * 104729 + Math.round(c.of * 100));
  const gym = presetGym();
  const p = programme('upper-lower');
  const ctx: FillContext = { gym, exercises: LIBRARY, prefs: {}, sore: [], stopped: [], chosen: {} };
  const history = new Map<string, ExerciseHistory[]>();
  const could = new Map<string, number>();
  /** What the day's strength is, next to when the simulation began. */
  let level = 1;
  /** The part lost in the break. It comes back faster than it was built: about a third of it a week. */
  let lost = 0;
  const own = (id: string) => {
    if (!could.has(id)) {
      const e = libraryExercise(id)!;
      const t = CAN[id] ?? guess(e.load, e.seconds);
      could.set(id, (t.max ?? t.reps!) * c.of * (1 + r.normal(0.08)));
    }
    return could.get(id)!;
  };
  const records = (id: string): PastRecord[] => (c.fresh?.times && libraryExercise(id)!.load === 'barbell' ? [{ exerciseId: id, weight: (own(id) * c.fresh.times) / (1 + 5 / 30), reps: 5, when: 'long ago', exact: false }] : []);
  let day = '2027-01-12';
  const days: string[] = [];

  const week = (phase: TrainingPhase): EasyWeek => {
    const out: EasyWeek = { step: phase.type === 'reentry' ? phase.step : 0, workouts: [] };
    for (const [k, t] of p.sessions.entries()) {
      const today = addDays(day, [0, 1, 3, 4][k]);
      const done: EasySet[] = [];
      for (const f of fill(t, ctx).flat()) done.push(...lift(f.exercise.id, f.slot.role, phase, today));
      days.push(today);
      out.workouts.push(done);
    }
    day = addDays(day, 7);
    level *= 1.008;
    lost *= 0.67;
    return out;
  };

  function lift(id: string, role: Role, phase: TrainingPhase, today: string): EasySet[] {
    const e = libraryExercise(id)!;
    const t = CAN[id] ?? guess(e.load, e.seconds);
    const hs = history.get(id) ?? [];
    const last = hs.filter((h) => h.role === role).at(-1)?.day;
    const ds = last ? [...days.filter((d) => d >= last), today] : [];
    const off = last ? Math.max(...ds.slice(1).map((d, k) => (Date.parse(d) - Date.parse(ds[k])) / 86400000)) : undefined;
    const plan = prescribe({ gym, exercise: e, role, phase, today, history: hs, records: records(id), breakDays: off });
    const rungs = ladder(gym, e);
    const form = 1 + r.normal(c.form ?? 0.02);
    const mine = own(id) * level * (1 - lost) * form;
    let tired = 0;
    const out: EasySet[] = [];
    const sets: LoggedSet[] = [];
    let todo: PlannedSet[] = plan.sets.filter((s) => s.kind !== 'warmup');
    const chips = !!plan.finding;
    for (let k = 0; k < todo.length; k++) {
      const s = todo[k];
      const load = t.bands ? t.bands[Math.max(0, rungOf(rungs, s))] : s.weight;
      const can = Math.max(1, (load ? 30 * (mine / load - 1) : mine) - tired);
      const reps = Math.max(1, Math.min(s.reps, Math.floor(can)));
      const left = Math.max(0, Math.floor(can - reps));
      tired += (left >= 5 ? 0.3 : 0.8) * (e.seconds ? 3 : 1);
      const ten = s.kind === 'calibration' || (chips && plan.mode === 'find');
      const set: LoggedSet = { kind: s.kind, weight: s.weight, band: s.band, reps, reserve: s.ask ? (ten && left >= CALIBRATION_MANY ? CALIBRATION_MANY : Math.min(5, left)) : undefined };
      sets.push(set);
      out.push({ exerciseId: id, role, kind: s.kind, weight: load, asked: s.reps, reps, left });
      if (s.kind === 'calibration') {
        const step = calibrationNext(gym, e, sets, plan.finding);
        todo = [...todo.slice(0, k + 1), ...('next' in step ? [{ ...s, weight: step.next }] : afterCalibration(gym, e, plan, sets).sets)];
        continue;
      }
      const a = adjustAfterSet(gym, e, plan, phase, set, k < todo.length - 1);
      if (a && k < todo.length - 1) todo = todo.map((q, j) => (j > k ? { ...q, weight: a.weight ?? q.weight, band: a.band ?? q.band, reps: a.reps ?? q.reps } : q));
    }
    history.set(id, [...hs, { day: today, exerciseId: id, role, reps: plan.reps, base: plan.base, lighterOff: plan.lighterOff, sets, back: plan.back, ...(phase.type === 'reentry' && { reentry: true, easy: phase.step }) }]);
    return out;
  }

  const run: EasyRun = { before: [], after: [] };
  let steps = c.steps ?? [];
  if (c.fresh) steps = c.steps ?? [1, 2, 3];
  else {
    for (let k = 0; k < (c.weeksBefore ?? 8); k++) run.before.push(week({ type: 'maintain' }));
    // The last workout was on day 5 of its week, the next one is `daysOff` later.
    const off = c.daysOff ?? 35;
    day = addDays(days.at(-1)!, off);
    // Strength lasts a while, then goes slowly: 7 % after 5 weeks, 12 % after 8 and a half.
    lost = 1 - 0.9975 ** Math.max(0, off - 7);
    steps = c.steps ?? easySteps(off);
    if (!steps.length) return { ...run, after: [week({ type: 'maintain' })] };
  }
  for (const s of steps) run.after.push(week({ type: 'reentry', step: s }));
  for (let k = 0; k < (c.weeksAfter ?? 4); k++) run.after.push(week({ type: 'cut' }));
  return run;
}

export const setsIn = (w: EasyWeek) => w.workouts.reduce((n, x) => n + x.length, 0);

export interface BackStats {
  /** The week back in which the old weight was on the bar again: in the middle of all runs, and the latest one. */
  week: number;
  latest: number;
  /** Workouts with this lift until then: how many, how many ended the heavy set with nothing left, and how many had it below the range. */
  workouts: number;
  empty: number;
  below: number;
}

/** §5.4 how long the way back takes after so many days off (0.22.1). */
export function backStats(daysOff: number, runs: number, weeksAfter = 4): Record<'bench' | 'squat', BackStats> {
  const all = Array.from({ length: runs }, (_, k) => simulateEasy({ of: EASY_PEOPLE[k % EASY_PEOPLE.length].of, seed: 1 + k, daysOff, weeksAfter }));
  const of = (id: string): BackStats => {
    const heavy = (w: EasyWeek) => w.workouts.flat().filter((s) => s.exerciseId === id && s.role === 'heavy' && s.kind !== 'lighter');
    const top = (w: EasyWeek) => Math.max(...heavy(w).map((s) => s.weight!));
    const weeks: number[] = [];
    let [workouts, empty, below] = [0, 0, 0];
    for (const r of all) {
      const old = top(r.before.at(-1)!);
      const at = r.after.findIndex((w) => top(w) >= old);
      weeks.push(at < 0 ? Infinity : at + 1);
      for (const w of r.after.slice(0, at < 0 ? undefined : at + 1)) {
        workouts++;
        if (heavy(w).at(-1)!.left === 0) empty++;
        if (heavy(w).some((s) => s.reps < s.asked)) below++;
      }
    }
    weeks.sort((a, b) => a - b);
    return { week: weeks[Math.floor(runs / 2)], latest: weeks.at(-1)!, workouts, empty, below };
  };
  return { bench: of('bench'), squat: of('squat') };
}

/** The table for docs/simulation.md. */
export function backMarkdown(runs = 60): string {
  const out = ['## Back after a break', '', `${runs} runs each with a lighter, an average and a stronger person: 8 weeks of training, then so many days off, the easy weeks, and the way back to the weight from before. The week back in which the heavy set was at that weight again (in the middle of all runs), and how often it was too much until then.`, '', '| Days off | Bench: week | Squat: week | 0 left | Below the range |', '|---|---|---|---|---|'];
  for (const d of [12, 16, 24, 35, 60]) {
    const { bench: b, squat: q } = backStats(d, runs, d > 56 ? 9 : 4);
    const n = b.workouts + q.workouts;
    out.push(`| ${d} | ${b.week} | ${q.week} | ${(((b.empty + q.empty) / n) * 100).toFixed(1)}% | ${(((b.below + q.below) / n) * 100).toFixed(1)}% |`);
  }
  return out.join('\n');
}
