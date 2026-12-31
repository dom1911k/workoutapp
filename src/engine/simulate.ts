import { addDays, daysBetween } from '../lib/day';
import { presetGym } from './gym';
import { libraryExercise } from './library';
import { endMove, learnMaintenance, type LearnDay, type LearnResult } from './maintenance';
import { weeksWords } from './easy';
import { easyNow, endQuestion, gapQuestion, lastSwitch, notJudged, pauseOn, phaseNow, planned, PHASE_NAMES, trainingPhaseOf, type Pause, type Phase } from './phases';
import { afterCalibration, calibrationNext, prescribe } from './prescribe';
import { suggest, weekTrendPct, type ReviewWeek, type Suggestion } from './review';
import { weekBest } from './strength';
import { burnOf, dayTargets, tooLittle, type Body, type DayIntake, type Targets } from './targets';
import { AFTER_PAUSE_NOT_JUDGED_DAYS, BIG_JUMP_PAIN_DAYS, CALIBRATION_MANY, CALIBRATION_REPS, EASY_RESERVE, GAP, LEARN, REVIEW, SNACK_SHARE } from './tuning';
import type { ExerciseHistory, LoggedSet, PastRecord, PlannedSet, PhaseType, TrainingPhase } from './types';

/**
 * §12 the simulation: 16 weeks for made-up users, run through the app's own rules (targets,
 * phases, pauses, the learned "what you burn", the weekly review, the training rules) day by
 * day. Their bodies follow simple physics: 7700 kcal per kg, a real "what you burn" the app
 * doesn't know, daily scale noise of about 0.6 kg, a 1 kg water shift at each phase change, and
 * 1 kg of water that comes with training again, most of it in the first 2 weeks.
 * Each simulated person accepts every suggestion. Nothing here touches the app's data.
 */

export const SIM_START = '2027-01-04'; // a Monday
export const SIM_WEEKS = 16;

// ---- Random numbers that repeat for the same seed ----

export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = (sd = 1) => {
    const u = Math.max(1e-9, next());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next()) * sd;
  };
  return { next, normal, chance: (p: number) => next() < p };
}
type Rng = ReturnType<typeof rng>;

// ---- The made-up people (§12) ----

export interface SimUser {
  id: string;
  name: string;
  /** Weekdays they train, 0 = Monday. */
  days: number[];
  /** Chance a day ends complete (every main meal logged). */
  complete: number;
  /** Chance of a weigh-in on a day. */
  weigh: number;
  /** What they eat on a normal day, from the day's target and what they really burn. */
  eats: (t: Targets, real: number, r: Rng) => number;
  /** How far the formula is from what they really burn, kcal. */
  offset: (r: Rng) => number;
  /** Days (from the start) with no entries at all, and how the gap is filed afterwards. */
  away?: { from: number; to: number; filed: 'vacation' | 'ill' | 'not-logging' };
  /** A vacation switched on with "Pause": these days. */
  vacation?: { from: number; to: number };
  /** Logs shoulder pain on the bench press from this day, on about half the sessions. */
  painFrom?: number;
}

const onTarget = (t: Targets, _real: number, r: Rng) => t.kcal * (1 + r.normal(0.04));

export const USERS: SimUser[] = [
  { id: 'consistent', name: 'Consistent', days: [0, 1, 3, 4], complete: 0.95, weigh: 0.9, eats: onTarget, offset: (r) => (r.chance(0.5) ? 300 : -300) },
  { id: 'twice', name: 'Trains twice a week', days: [0, 3], complete: 0.9, weigh: 0.8, eats: onTarget, offset: (r) => r.normal(100) },
  { id: 'forgets', name: 'Forgets to log', days: [0, 1, 3, 4], complete: 0.3, weigh: 0.3, eats: onTarget, offset: (r) => r.normal(100) },
  { id: 'too-little', name: 'Eats too little', days: [0, 1, 3, 4], complete: 0.9, weigh: 0.8, eats: (t, _x, r) => t.kcal - 500 + r.normal(80), offset: (r) => r.normal(100) },
  { id: 'shoulder', name: 'Shoulder pain', days: [0, 1, 3, 4], complete: 0.9, weigh: 0.8, eats: onTarget, offset: (r) => r.normal(100), painFrom: 28 },
  { id: 'stops', name: 'Stops for 5 weeks', days: [0, 1, 3, 4], complete: 0.9, weigh: 0.8, eats: onTarget, offset: (r) => r.normal(100), away: { from: 35, to: 69, filed: 'vacation' } },
  { id: 'vacation', name: '2-week vacation in a Cut', days: [0, 1, 3, 4], complete: 0.9, weigh: 0.8, eats: onTarget, offset: (r) => r.normal(100), vacation: { from: 42, to: 55 } },
  { id: 'exact', name: 'Eats exactly on target in a Cut', days: [0, 1, 3, 4], complete: 0.95, weigh: 0.9, eats: (t) => t.kcal, offset: (r) => r.normal(100) },
];

// ---- One run ----

export interface SimWeek {
  week: number;
  phase: string;
  sessions: number;
  complete: number;
  weighIns: number;
  /** Average eaten on complete days. */
  ate?: number;
  /** The target on Sunday (or the last day not paused). */
  target?: number;
  trend?: number;
  /** What they really burn and what the app has learned (§7). */
  realBurn: number;
  learned?: number;
  /** The "what you burn" the targets use (formula + what the review moved). */
  used: number;
  bench?: string;
  squat?: string;
  /** The heavy weight each lift is at by the end of the week, also when it didn't come up in it. */
  kg: Record<Lift['id'], number>;
  suggestion?: string;
  notes: string[];
}

export interface SimRun {
  user: SimUser;
  seed: number;
  weeks: SimWeek[];
  /** Day the "eating too little" alert first came, if it did. */
  tooLittleDay?: number;
  /** Learned and real "what you burn" at the end of week 12. */
  week12?: { learned?: number; real: number; start: number };
  violations: string[];
  suggestions: Suggestion[];
  /** Every accepted calorie change: the week, kcal and the phase it came in. */
  kcalChanges: { week: number; kcal: number; phase: PhaseType }[];
  /** What they really lost in the 8 weeks of the Cut, without the water, kg. */
  lost: number;
  /** After a vacation or a stop: in which week back each lift reached its weight from before (§5.4). */
  backIn?: { bench?: number; squat?: number };
  /** Workouts with this lift heavy: how many, how many ended it with nothing left, and in how many it fell below the range. */
  heavy: Record<Lift['id'], { workouts: number; empty: number; below: number }>;
  /** §5.3 finding the first weight: the test sets it took, and how many of them were at the limit (0 left) or past it (fewer than 8 reps). */
  finding: Record<Lift['id'], { tests: number; empty: number; failed: number }>;
}

interface Lift {
  id: 'bench' | 'squat';
  max: number;
  history: ExerciseHistory[];
  /** The best from years ago, as typed in before the first workout. */
  record: PastRecord;
}

/** §5.3 how much stronger they were at their old best than today, one of these per person. */
const OLD_BEST = [1.15, 1.4, 1.8];
/** What a workout in an easy week leaves in the history (training.ts does the same). */
const easyRow = (p: TrainingPhase) => (p.type === 'reentry' ? { reentry: true, easy: p.step } : {});
/** Reps each set takes away from the next one: a set that counts, and a test set, which is easy. */
const TIRED = { work: 0.7, test: 0.3 };
/** The first set of a session that counts: the heavy one, never a test set. */
const mainSet = (h: ExerciseHistory) => h.sets.find((s) => s.kind !== 'calibration') ?? h.sets.at(-1)!;

const QUEUE = ['upper-a', 'lower-a', 'upper-b', 'lower-b'] as const;
const QUEUE3 = ['full-a', 'full-b', 'full-c'] as const;

/** `from`: the weekday everything starts, 0 = Monday. */
export function simulate(user: SimUser, seed: number, from = 0): SimRun {
  const r = rng(seed);
  const gym = presetGym();
  const violations: string[] = [];
  const suggestions: Suggestion[] = [];
  const kcalChanges: SimRun['kcalChanges'] = [];
  const day = (i: number) => addDays(SIM_START, i + from);
  const t0 = Date.parse('2027-01-01');
  let created = 0;
  const phase = (o: Omit<Phase, 'createdAt' | 'id' | 'tracking'> & { tracking?: Phase['tracking'] }): Phase => ({ id: `p${++created}`, createdAt: t0 + created, tracking: o.type === 'maintain' || o.type === 'peak' ? 'light' : 'full', ...o });

  // §2 the suggested first plan: Re-entry 3 weeks → Cut 8 weeks → Maintain.
  const phases: Phase[] = [phase({ type: 'reentry', start: day(0), weeks: 3 }), phase({ type: 'cut', weeks: 8, order: 1 }), phase({ type: 'maintain', order: 2 })];
  const pauses: Pause[] = [];

  // The body.
  const me = { heightCm: 180, age: 38, sex: 'male' as const, activity: 'some' as const };
  const offset = user.offset(r);
  let kg = 85;
  let water = 0;
  /** Water in the muscles, from training again. */
  let trainWater = 0;
  /** Without any water, by day. */
  const leanKg: number[] = [];
  let waterGoal = 0;
  const startBurn = burnOf({ ...me, kg });
  const real = () => burnOf({ ...me, kg }) + offset;

  // What the app knows.
  const weighIns: { day: string; kg: number }[] = [];
  const food: (DayIntake & { protein: number; paused?: boolean })[] = [];
  const sessions: string[] = [];
  const pain: { day: string; lift: Lift['id'] }[] = [];
  let burnAdjust = 0;
  let learned: number | undefined;
  let lastLearned = false;
  let learnedOn: number | undefined;
  let learnedBefore: number | undefined;
  let lastResult: LearnResult | undefined;
  let size: 'full' | 'short' | 'minimum' = 'full';
  let threeDay = false;
  let lighten: { until: string; kg: number } | undefined;
  let queue = 0;
  let lastEntry: string | undefined;
  let gapAnswered: string | undefined;
  let tooLittleDay: number | undefined;
  // They start like I do: no weights yet, only an old best, and the test sets find today's weight.
  const times = OLD_BEST[seed % OLD_BEST.length];
  const lift = (id: Lift['id'], max: number): Lift => ({ id, max, history: [], record: { exerciseId: id, weight: (max * times) / (1 + 5 / 30), reps: 5, when: 'long ago', exact: false } });
  const lifts: Lift[] = [lift('bench', 70), lift('squat', 85)];

  let snack = false;
  let smallerSince: string | undefined;
  let learnedAt12: SimRun['week12'];
  const weeks: SimWeek[] = [];
  let week: SimWeek | undefined;
  let changesThisWeek = 0;
  const bodyNow = (): Body => {
    const tr = trendNow();
    return { ...me, kg: tr ?? 85 };
  };
  let trendVal: number | undefined;
  let trendDay: string | undefined;
  const trendPts: { day: string; trend: number }[] = [];
  const trendNow = () => trendVal;

  for (let i = 0; i < SIM_WEEKS * 7; i++) {
    const today = day(i);
    const wd = (i + from) % 7;
    if (wd === 0 || i === 0) {
      week = { week: weeks.length + 1, phase: '', sessions: 0, complete: 0, weighIns: 0, realBurn: 0, used: 0, kg: { bench: 0, squat: 0 }, notes: [] };
      weeks.push(week);
      changesThisWeek = 0;
    }
    const away = user.away && i >= user.away.from && i <= user.away.to;
    if (away && i === user.away!.from) week!.notes.push('Stops: nothing logged from here');

    // Back after disappearing: the gap question (§6.7). The easy weeks begin with the next workout (§5.4).
    if (user.away && i === user.away.to + 1) {
      const q = gapQuestion(lastEntry, today, gapAnswered, pauses);
      if (q) {
        gapAnswered = lastEntry;
        week!.notes.push(`Back after ${q.days} days: “${user.away.filed === 'vacation' ? 'Away' : user.away.filed === 'ill' ? 'Ill' : 'Just not logging'}”`);
        if (user.away.filed !== 'not-logging') pauses.push({ id: `gap${i}`, kind: user.away.filed, start: q.from, end: today, level: 'meals', filed: true });
      }
    }
    // A vacation switched on with Pause, and "Back home?" answered on the return date.
    if (user.vacation && i === user.vacation.from) {
      pauses.push({ id: 'vac', kind: 'vacation', start: today, until: day(user.vacation.to + 1), level: 'meals' });
      week!.notes.push('Vacation starts');
    }
    if (user.vacation && i === user.vacation.to + 1) {
      const p = pauses.find((x) => x.id === 'vac')!;
      p.end = today;
      week!.notes.push('Back home');
    }

    // §7 opening the app checks what they burn, at most once a week.
    if (!away) learn(i);

    // §2 the end of a phase: this person always moves on (the plan, or back to the held phase).
    const q = endQuestion(phases, pauses, today);
    if (q?.reason === 'end') {
      const n = phaseNow(phases, pauses, today)!;
      // §7 the phase after the easy weeks starts with what they really burn.
      const move = n.phase.type === 'reentry' && !n.then ? endMove(lastResult, Math.round(burnOf(bodyNow(), burnAdjust) / 10) * 10) : undefined;
      if (move !== undefined) {
        burnAdjust += move;
        kcalChanges.push({ week: week!.week, kcal: move, phase: 'reentry' });
        week!.notes.push(`Burn ${move > 0 ? '+' : '−'}${Math.abs(move)} kcal for the next phase`);
      }
      const next = planned(phases)[0];
      if (n.then) {
        n.phase.end = day(i + 1);
      } else if (next) {
        n.phase.end = day(i + 1);
        next.start = day(i + 1);
      }
    }
    const before = phaseNow(phases, pauses, addDays(today, -1));
    const now = phaseNow(phases, pauses, today)!;
    if (before && before.phase.id !== now.phase.id) {
      // A 1 kg water shift at every phase change: down into a Cut, up out of it.
      if (now.phase.type === 'cut') waterGoal -= 1;
      else if (before.phase.type === 'cut') waterGoal += 1;
      week!.notes.push(`${PHASE_NAMES[now.phase.type]} starts`);
    }
    const paused = pauseOn(pauses, today);
    if (!week!.phase) week!.phase = paused ? 'Paused' : PHASE_NAMES[now.phase.type] + (now.weeks ? ` ${now.week}/${now.weeks}` : ` ${now.week}`);

    // Today's targets: from the trend weight, the phase and what the review moved.
    const tracking = now.phase.fullUntil && today < now.phase.fullUntil ? 'full' : now.phase.tracking;
    const t = dayTargets(bodyNow(), now.phase.type, { burnAdjust, kcalAdjust: now.phase.kcalAdjust, pace: now.phase.pace, tracking });
    if (t.kcal < t.floor) violations.push(`${today}: target ${t.kcal} below the floor ${t.floor}`);

    // Eating.
    const realNow = real();
    let ate: number;
    let protein = 0;
    if (away || paused) ate = realNow * (paused ? 1.08 : 1) + r.normal(150);
    else {
      ate = user.eats(t, realNow, r);
      // An accepted snack (rule 2) adds a tenth of the day.
      if (snack) ate += t.kcal * SNACK_SHARE;
      protein = t.protein * (0.9 + r.next() * 0.2);
    }
    kg += (ate - realNow) / 7700;
    water += (waterGoal - water) * 0.4;
    trainWater += (1 - trainWater) * 0.2;
    leanKg.push(kg);
    const logged = !away && !paused && r.chance(user.complete);
    food.push({ day: today, complete: logged, kcal: Math.round(ate), protein: Math.round(protein), target: t.kcal, resting: t.resting, paused: !!paused || undefined });
    if (!away && !paused) lastEntry = today;
    if (logged) week!.complete++;

    // Weigh-in, with the scale's daily noise.
    if (!away && !paused && r.chance(user.weigh)) {
      const w = Math.round((kg + water + trainWater + r.normal(0.6)) * 10) / 10;
      weighIns.push({ day: today, kg: w });
      trendVal = trendVal === undefined ? w : trendVal + (w - trendVal) * (1 - Math.exp(-daysBetween(trendDay!, today) / 10));
      trendDay = today;
      trendPts.push({ day: today, trend: trendVal });
      week!.weighIns++;
    }

    // §6.5 the too-little alert.
    if (tooLittleDay === undefined && !paused && tooLittle(food.filter((f) => !f.paused).slice(-6), today)) tooLittleDay = i;

    // Training: the next session in the queue on their days.
    if (!away && !paused && user.days.includes(wd)) {
      // 4 days: bench heavy on Upper A, squat on Lower A. 3 days (rule 3): squat on A, bench on B.
      const kind = threeDay ? QUEUE3[queue % 3] : QUEUE[queue % 4];
      queue++;
      beginEasy(today, i);
      sessions.push(today);
      week!.sessions++;
      const lift = kind === 'upper-a' || kind === 'full-b' ? lifts[0] : kind === 'lower-a' || kind === 'full-a' ? lifts[1] : undefined;
      if (lift) trainLift(lift, today, i);
    }
    // Real strength: back towards the old level, a bit slower in a Cut, lost while away.
    for (const l of lifts) l.max *= away ? 0.9975 : now.phase.type === 'cut' ? 1.0012 : 1.0025;

    // Sunday: the weekly review (§8). No review on a pause.
    if (wd === 6) {
      week!.realBurn = Math.round(real() / 10) * 10;
      week!.target = t.kcal;
      week!.trend = trendVal === undefined ? undefined : Math.round(trendVal * 10) / 10;
      const done = food.filter((f) => f.day >= day(i - 6) && f.complete);
      week!.ate = done.length ? Math.round(done.reduce((s, f) => s + f.kcal, 0) / done.length / 10) * 10 : undefined;
      week!.bench = liftWords(lifts[0], day(i - 6), today);
      week!.squat = liftWords(lifts[1], day(i - 6), today);
      week!.kg = { bench: mainSet(lifts[0].history.at(-1)!).weight!, squat: mainSet(lifts[1].history.at(-1)!).weight! };
      if (!paused && !away) review(i, now, t);
      week!.learned = learned;
      week!.used = Math.round(burnOf(bodyNow(), burnAdjust) / 10) * 10;
      if (week!.week === 12) learnedAt12 = { learned, real: real(), start: startBurn };
    }
  }

  // §5.4 the way back: the first week back in which the heavy set was at its weight from before.
  let backIn: SimRun['backIn'];
  const gone = user.vacation ?? user.away;
  if (gone) {
    backIn = {};
    const back = day(gone.to + 1);
    for (const l of lifts) {
      const before = l.history.filter((h) => h.day < day(gone.from)).pop();
      const was = (before && mainSet(before).weight) ?? 0;
      const at = l.history.find((h) => h.day >= back && (mainSet(h).weight ?? 0) >= was);
      backIn[l.id] = at ? Math.floor(daysBetween(back, at.day) / 7) + 1 : undefined;
    }
  }

  const heavyOf = (l: Lift) => {
    // The set that decides: the heavy one, in the Re-entry the last one. A test set only when the
    // workout had nothing else, as in the easy weeks.
    const of = (h: ExerciseHistory, kind: LoggedSet['kind']) => h.sets.filter((s) => s.kind === kind);
    const hs = l.history.map((h) => ({ h, sets: [of(h, 'heavy'), of(h, 'work'), of(h, 'calibration')].find((s) => s.length) ?? [] })).filter((x) => x.sets.length);
    return { workouts: hs.length, empty: hs.filter((x) => x.sets.at(-1)!.reserve === 0).length, below: hs.filter((x) => x.sets.some((s) => s.reps < x.h.reps[0])).length };
  };
  const findingOf = (l: Lift) => {
    const tests = l.history.flatMap((h) => h.sets.filter((s) => s.kind === 'calibration'));
    return { tests: tests.length, empty: tests.filter((s) => s.reps >= CALIBRATION_REPS && s.reserve === 0).length, failed: tests.filter((s) => s.reps < CALIBRATION_REPS).length };
  };
  const cut = daysBetween(day(0), phases.find((p) => p.type === 'cut')!.start!);
  return { user, seed, weeks, lost: leanKg[cut - 1] - leanKg[cut + 55], tooLittleDay, week12: learnedAt12, violations, suggestions, backIn, kcalChanges, heavy: { bench: heavyOf(lifts[0]), squat: heavyOf(lifts[1]) }, finding: { bench: findingOf(lifts[0]), squat: findingOf(lifts[1]) } };

  // ---- Helpers that use the run's state ----

  /** §7 as on the phone: at most once a week, and again the next day while it can't learn. Today's food isn't finished, so it stays out. */
  function learn(i: number) {
    if (learnedOn !== undefined && lastLearned && i - learnedOn < 7) return;
    const today = day(i);
    const sw = lastSwitch(phases, pauses, today);
    const at = phaseNow(phases, pauses, today)!;
    lastResult = learnMaintenance({
      today: addDays(today, 1),
      days: food.map((f): LearnDay => ({ day: f.day, complete: f.complete, kcal: f.kcal, paused: f.paused, open: f.day === today })),
      weighIns,
      earliest: sw ? addDays(sw, LEARN.skipDays) : undefined,
      current: learned ?? Math.round(burnOf(bodyNow(), 0) / 10) * 10,
      frozen: at.tracking !== 'full',
    });
    // Rule 9 compares this check with the one a week before, when both could learn.
    learnedBefore = lastResult.updated && lastLearned ? learned : undefined;
    lastLearned = lastResult.updated;
    if (!lastResult.updated) return;
    learned = lastResult.next;
    learnedOn = i;
  }

  /** The longest stretch without any session from a day until today. */
  function breakSince(from: string, today: string) {
    const ds = [...sessions.filter((d) => d >= from && d < today), today];
    let most = 0;
    for (let k = 1; k < ds.length; k++) most = Math.max(most, daysBetween(ds[k - 1], ds[k]));
    return most;
  }

  /** §5.4 the workout after a break begins the easy weeks, and the phase waits for them. */
  function beginEasy(today: string, i: number) {
    const easy = easyNow(phases, pauses, today, sessions.at(-1));
    if (!easy?.pending) return;
    const { steps, weeks: n } = easy;
    const now = phaseNow(phases, pauses, today)!;
    week!.notes.push(`${weeksWords(n)} first`);
    if (now.phase.type === 'reentry') Object.assign(now.phase, { steps, weeks: n, countFrom: today, end: now.phase.end && day(i + n * 7) });
    else phases.push(phase({ type: 'reentry', start: today, end: day(i + n * 7), steps, weeks: n, resumes: now.phase.id }));
  }

  function trainLift(l: Lift, today: string, i: number) {
    const e = libraryExercise(l.id)!;
    const n = phaseNow(phases, pauses, today)!;
    const last = l.history.at(-1);
    const painSince = !!last && pain.some((p) => p.lift === l.id && p.day > last.day);
    const off = last && breakSince(last.day, today);
    const p = prescribe({
      gym,
      exercise: e,
      role: 'heavy',
      phase: trainingPhaseOf(n),
      today,
      history: l.history,
      records: [l.record],
      painSinceLast: painSince,
      painLately: pain.some((p) => p.lift === l.id && daysBetween(p.day, today) <= BIG_JUMP_PAIN_DAYS),
      fewerAccessories: n.phase.fewerAccessories,
      lighten: lighten && l.id === 'bench' && today < lighten.until ? lighten.kg : undefined,
      breakDays: off,
    });
    let work = p.sets.filter((s) => s.kind !== 'warmup');
    if (last) {
      const deciding = last.sets.some((s) => s.kind === 'heavy') ? last.sets.filter((s) => s.kind === 'heavy') : last.sets.filter((s) => s.kind === 'work');
      const lastW = Math.max(...deciding.map((s) => s.weight ?? 0));
      const w = work[0]?.weight ?? 0;
      // §12 checks: no weight goes up after a failed session or while pain is logged; nobody is
      // pushed harder for having missed sessions.
      if (deciding.some((s) => s.reps < last.reps[0]) && w > lastW) violations.push(`${today} ${l.id}: ${w} kg after a session below the range at ${lastW} kg`);
      if (painSince && w > lastW) violations.push(`${today} ${l.id}: ${w} kg after pain at ${lastW} kg`);
      // A real break: a week or more without any session, or a long time since this lift (§5.4).
      if ((off! >= GAP.sameFrom || daysBetween(last.day, today) >= GAP.reentryFrom) && w > lastW) violations.push(`${today} ${l.id}: ${w} kg after ${off} days off, last time ${lastW} kg`);
    }

    // How it goes: what they can do today, a little worse with each set.
    const form = 1 + r.normal(0.03);
    let tired = 0;
    const does = (s: PlannedSet): LoggedSet => {
      const test = s.kind === 'calibration';
      const can = 30 * ((l.max * form) / (s.weight ?? 1) - 1) - tired;
      tired += test ? TIRED.test : TIRED.work;
      const reps = Math.max(1, Math.min(s.reps, Math.floor(can)));
      const left = Math.max(0, Math.floor(can - reps));
      return { kind: s.kind, weight: s.weight, reps, reserve: s.ask ? (test && left >= CALIBRATION_MANY ? CALIBRATION_MANY : Math.min(EASY_RESERVE, left)) : undefined };
    };
    const sets: LoggedSet[] = [];
    // §5.3 the weight has to be found first: test sets until it is, then the work sets.
    if (p.mode === 'calibrate') {
      for (let s: PlannedSet | undefined = work[0]; s; ) {
        sets.push(does(s));
        const step = calibrationNext(gym, e, sets, p.finding);
        s = 'next' in step ? { ...s, weight: step.next } : undefined;
      }
      work = afterCalibration(gym, e, p, sets).sets;
    }
    sets.push(...work.map(does));
    l.history.push({ day: today, exerciseId: l.id, role: 'heavy', reps: p.reps, base: p.base, lighterOff: p.lighterOff, sets, ...easyRow(trainingPhaseOf(n)), back: p.back });
    if (user.painFrom !== undefined && i >= user.painFrom && l.id === 'bench' && r.chance(0.5)) pain.push({ day: today, lift: l.id });
  }

  function liftWords(l: Lift, from: string, to: string) {
    const h = l.history.filter((x) => x.day >= from && x.day <= to).pop();
    if (!h) return undefined;
    const top = mainSet(h);
    return `${top.weight}×${top.reps}`;
  }

  function weekData(monday: string): ReviewWeek {
    const sunday = addDays(monday, 6);
    const days = food.filter((f) => f.day >= monday && f.day <= sunday);
    const done = days.filter((f) => f.complete);
    return {
      monday,
      sessions: sessions.filter((d) => d >= monday && d <= sunday).length,
      weighIns: weighIns.filter((w) => w.day >= monday && w.day <= sunday).length,
      completeDays: done.length,
      activeDays: days.filter((f) => !f.paused).length,
      trendPct: weekTrendPct(trendPts, monday, (d) => notJudged(pauses, d, AFTER_PAUSE_NOT_JUDGED_DAYS)),
      avgKcal: done.length ? Math.round(done.reduce((s, f) => s + f.kcal, 0) / done.length) : undefined,
      avgProtein: done.length ? Math.round(done.reduce((s, f) => s + f.protein, 0) / done.length) : undefined,
      mealDays: done.length,
      regular: 0.9,
    };
  }

  function review(i: number, now: NonNullable<ReturnType<typeof phaseNow>>, t: Targets) {
    const today = day(i);
    const monday = day(i - 6);
    learn(i);
    const tl = tooLittle(food.filter((f) => !f.paused).slice(-6), addDays(today, 1));
    const weeksIn = [3, 2, 1, 0].map((k) => weekData(addDays(monday, -7 * k)));
    const s = suggest({
      phase: { type: now.phase.type, day: now.day, tracking: t.tracking ?? 'full', pace: now.phase.pace },
      weeks: weeksIn,
      lifts: lifts.map((l) => {
        const w = [3, 2, 1, 0].map((k) => weekBest(l.history.filter((h) => h.day >= addDays(monday, -7 * k) && h.day <= addDays(monday, 6 - 7 * k)).map((h) => h.sets)));
        return { name: l.id === 'bench' ? 'Bench press' : 'Back squat', weeks: w.map((x) => x.best), open: w.map((x) => x.open) };
      }),
      pain: lifts.map((l) => ({ exerciseId: l.id, name: l.id === 'bench' ? 'Bench press' : 'Back squat', days: pain.filter((p) => p.lift === l.id && daysBetween(p.day, today) < REVIEW.painWithinDays).length })),
      lightening: lighten && addDays(today, 1) < lighten.until ? ['bench'] : [],
      tooLittle: tl ? { ...tl, snackKcal: Math.round((t.kcal * SNACK_SHARE) / 10) * 10, snackOn: false } : undefined,
      size,
      threeDay,
      smallerSince,
      target: { kcal: t.kcal, floor: t.floor, protein: t.protein },
      burn: { used: t.burn, learned, before: learnedBefore },
      moved: kcalChanges.filter((c) => (week!.week - c.week) * 7 <= REVIEW.keepMoveDays).map((c) => c.kcal),
      kg: bodyNow().kg,
    });
    suggestions.push(s);
    week!.suggestion = `${s.rule ? `${s.rule}: ` : ''}${short(s)}`;
    if (!s.change) return;
    // This person accepts. §12: never more than one change a week, and never without enough data.
    changesThisWeek++;
    if (changesThisWeek > 1) violations.push(`${today}: more than one change this week`);
    if (s.kcal !== undefined) {
      const w = weeksIn[3];
      if (w.weighIns < REVIEW.minWeighIns || (t.tracking === 'full' && w.completeDays < REVIEW.minCompleteDays)) violations.push(`${today}: calories changed with too little data`);
    }
    if (s.kcal) kcalChanges.push({ week: week!.week, kcal: s.kcal, phase: now.phase.type });
    if (s.kind === 'kcal') now.phase.kcalAdjust = (now.phase.kcalAdjust ?? 0) + s.kcal!;
    else if (s.kind === 'burn') burnAdjust += s.kcal!;
    else if (s.kind === 'accessories') {
      now.phase.fewerAccessories = true;
      if (s.kcal) now.phase.kcalAdjust = (now.phase.kcalAdjust ?? 0) + s.kcal;
    } else if (s.kind === 'smaller') {
      if (s.smaller?.includes('short')) size = 'short';
      else if (s.smaller?.includes('minimum')) size = 'minimum';
      if (s.smaller?.includes('three-day')) {
        threeDay = true;
        queue = 0;
      }
      smallerSince = day(i + 1);
    } else if (s.kind === 'full-tracking') now.phase.fullUntil = day(i + 1 + REVIEW.fullTrackingWeeks * 7);
    else if (s.kind === 'pain') {
      const h = lifts[0].history[lifts[0].history.length - 1];
      lighten = { until: day(i + 1 + REVIEW.adjustWeeks * 7), kg: Math.max(...h.sets.map((x) => x.weight ?? 0)) };
    }
    else if (s.kind === 'snack') snack = true;
  }

}
function short(s: Suggestion): string {
  switch (s.kind) {
    case 'none':
      return s.rule === 5 ? 'first 2 weeks, nothing' : s.rule === 9 ? 'at the floor, nothing' : s.rule === 10 ? 'on track, nothing' : 'nothing to change';
    case 'kcal':
    case 'burn':
      return `${s.kcal! > 0 ? '+' : ''}${s.kcal} kcal`;
    case 'log-more':
      return s.text.includes('weigh') ? 'weigh in more' : 'log meals more';
    case 'smaller':
      return `smaller (${s.smaller!.join(', ')})`;
    case 'accessories':
      return `fewer accessory sets${s.kcal ? `, +${s.kcal} kcal` : ''}`;
    case 'full-tracking':
      return '2 weeks Full tracking';
    case 'pain':
      return 'lighten bench 2 weeks';
    case 'snack':
      return 'add a snack';
  }
}

/** Runs every person `runs` times with different seeds. */
export function simulateAll(runs = 10, users = USERS): SimRun[][] {
  return users.map((u, k) =>
    Array.from({ length: runs }, (_, run) => simulate(u, 1000 * (k + 1) + run)),
  );
}

// ---- The readable table (§12 "show me the simulation as a readable table per user") ----

const n0 = (x?: number) => (x === undefined ? '–' : x.toLocaleString('en-GB'));

/**
 * `many`: more runs of the same people, for how heavy the lifts get (10 runs are too few to judge
 * that). `light`: the parts about light weights and breaks (simulateLight.ts, simulateEasy.ts).
 * `formula`: the part about a formula that's off.
 */
export function simulationMarkdown(all: SimRun[][], many = all, light = '', formula = ''): string {
  const out: string[] = [];
  out.push('# Simulation: 16 weeks, 8 made-up people');
  out.push('');
  out.push('Made by `npm run simulation` from `src/engine/simulate.ts`. Every person runs through the app’s own rules day by day: targets, phases, pauses, the learned “what you burn”, the weekly review and the training rules. Nothing here is real data.');
  out.push('');
  out.push('How their bodies work: 1 kg is 7,700 kcal, each person really burns a different amount than the formula thinks, the scale adds about 0.6 kg of noise a day, every phase change shifts about 1 kg of water, and training again brings about 1 kg more in the first two weeks. Each person accepts every suggestion. The plan for everyone is the suggested first plan: Re-entry 3 weeks, Cut 8 weeks, then Maintain.');
  out.push('');
  out.push('Columns: **Sess** sessions, **Compl** complete days, **Weigh** weigh-ins, **Ate** average kcal on complete days, **Target** Sunday’s calorie target, **Trend** smoothed weight, **Burn real / learned / used**: what the person really burns, what the app learned (§7), and what the targets use, **Bench, Squat**: the heavy set that week, **Review**: the weekly suggestion with its rule number from §8.');
  out.push('');
  out.push('## What it proves (all runs)');
  out.push('');
  for (const line of checks(all, many)) out.push(`- ${line}`);
  out.push('');
  out.push('## How heavy the main lifts get');
  out.push('');
  out.push(`The heavy set in kg, averaged over ${many[0].length} runs, and in how many workouts it was too much: nothing left, or fewer reps than the range.`);
  for (const [lift, name] of [['bench', 'Bench press'], ['squat', 'Back squat']] as const) {
    out.push('');
    out.push(`| ${name} | Week 8 | Week 12 | Week 16 | 0 left | Below the range |`);
    out.push('|---|---|---|---|---|---|');
    for (const runs of many) {
      const h = heavyStats(runs, lift);
      const kg = (x: number) => (Math.round(x * 10) / 10).toString();
      const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
      out.push(`| ${runs[0].user.name} | ${kg(h.week8)} | ${kg(h.week12)} | ${kg(h.week16)} | ${pct(h.empty)} | ${pct(h.below)} |`);
    }
  }
  if (formula) out.push('', formula);
  out.push('');
  out.push('## Finding the first weight');
  out.push('');
  out.push(`Nobody starts from a given weight: they type in an old best, ${OLD_BEST.slice(0, -1).join(', ')} or ${OLD_BEST.at(-1)} times what they can lift today, and the test sets of 8 find the weight. How many it took on average over ${many[0].length} runs, and how many of them ended with nothing left or with fewer than 8 reps.`);
  out.push('');
  out.push('| Lift | Test sets per person | 0 left | Fewer than 8 reps |');
  out.push('|---|---|---|---|');
  for (const [lift, name] of [['bench', 'Bench press'], ['squat', 'Back squat']] as const) {
    const f = findingStats(many, lift);
    out.push(`| ${name} | ${f.perPerson.toFixed(1)}, at most ${f.most} | ${f.empty} of ${f.tests} | ${f.failed} of ${f.tests} |`);
  }
  if (light) out.push('', light.trimEnd());
  for (const runs of all) {
    const run = runs[0];
    out.push('');
    out.push(`## ${run.user.name}`);
    out.push('');
    out.push(describe(run.user, run));
    out.push('');
    out.push('| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |');
    out.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const w of run.weeks)
      out.push(
        `| ${w.week} | ${w.phase} | ${w.sessions} | ${w.complete} | ${w.weighIns} | ${n0(w.ate)} | ${n0(w.target)} | ${w.trend?.toFixed(1) ?? '–'} | ${n0(w.realBurn)} / ${n0(w.learned)} / ${n0(w.used)} | ${w.bench ?? '–'} | ${w.squat ?? '–'} | ${w.suggestion ?? '–'} | ${w.notes.join('; ') || ''} |`,
      );
  }
  out.push('');
  return out.join('\n');
}

function describe(u: SimUser, run: SimRun): string {
  const off = run.week12 ? Math.round((run.week12.real - run.week12.start) / 10) * 10 : undefined;
  const base: Record<string, string> = {
    consistent: 'Trains 4 times a week, logs nearly every day, weighs in most mornings, eats the target. The formula is 300 kcal off what this person really burns.',
    twice: 'Trains only twice a week, otherwise logs well.',
    forgets: 'Logs about one day in three, weighs in about twice a week.',
    'too-little': 'Logs well but eats about 500 kcal under the target every day.',
    shoulder: 'From week 5 the bench press hurts on about half the sessions.',
    stops: 'Stops everything in weeks 6 to 10 (no entries at all), then comes back and answers “Away”. In those weeks the Phase column shows what the app thought then; the answer turns them into a pause, so the Cut carries on from week 3.',
    vacation: 'Switches on a 2-week vacation pause in weeks 7 and 8, in the middle of the Cut.',
    exact: 'Eats exactly the target every day, also in the Cut.',
  };
  return `${base[u.id]}${off !== undefined && u.id !== 'consistent' ? ` (Really burns about ${off > 0 ? '+' : ''}${off} kcal compared with the formula.)` : ''} First of ${10} runs shown.`;
}

/** §7 the same careful person with a formula that's so far off (minus: it's too high): what the first phases make of it (0.22.1). */
export function formulaRuns(offset: number, runs: number, from = 0, seed = 20_000): SimRun[] {
  const u: SimUser = { ...USERS[0], offset: () => offset };
  return Array.from({ length: runs }, (_, k) => simulate(u, seed + k, from));
}
export const averageLost = (runs: SimRun[]) => runs.reduce((s, r) => s + r.lost, 0) / runs.length;

export function formulaMarkdown(runs = 100): string {
  const out = ['## When the formula for what I burn is wrong', '', `The consistent person, ${runs} runs per row, starting on a Monday or on a Tuesday; the review is on Sunday. The gentle Cut plans about 2.4 kg in its 8 weeks. The first correction comes on the last day of the third easy week, from 14 days of weigh-ins and meals; what the review changes after that needs two checks in a row.`, '', '| The formula is | Lost, start on Monday | Lost, start on Tuesday | Corrected when the easy weeks end |', '|---|---|---|---|'];
  for (const [offset, words] of [[-300, '300 kcal too high'], [0, 'right'], [300, '300 kcal too low']] as const) {
    const [mon, tue] = [0, 1].map((from) => formulaRuns(offset, runs, from));
    const at = [...mon, ...tue].map((r) => r.kcalChanges.find((c) => c.phase === 'reentry')?.kcal).filter((x) => x !== undefined);
    const mean = Math.round(at.reduce((s, x) => s + x, 0) / at.length / 10) * 10;
    out.push(`| ${words} | ${averageLost(mon).toFixed(1)} kg | ${averageLost(tue).toFixed(1)} kg | ${Math.round((at.length / (2 * runs)) * 100)}% of the runs, ${mean > 0 ? '+' : mean < 0 ? '−' : ''}${Math.abs(mean)} kcal on average |`);
  }
  return out.join('\n');
}

/** How heavy a lift gets, averaged over the runs, and how often its heavy set was too much. */
export function heavyStats(runs: SimRun[], lift: 'bench' | 'squat') {
  const at = (week: number) => runs.reduce((s, r) => s + r.weeks[week - 1].kg[lift], 0) / runs.length;
  const sum = (k: 'workouts' | 'empty' | 'below') => runs.reduce((s, r) => s + r.heavy[lift][k], 0);
  return { week8: at(8), week12: at(12), week16: at(16), empty: sum('empty') / Math.max(1, sum('workouts')), below: sum('below') / Math.max(1, sum('workouts')) };
}

/** §5.3 the test sets of everyone's first weight: how many, and how many were at or past the limit. */
export function findingStats(all: SimRun[][], lift: 'bench' | 'squat') {
  const each = all.flat().map((r) => r.finding[lift]);
  const sum = (k: 'tests' | 'empty' | 'failed') => each.reduce((s, f) => s + f[k], 0);
  return { tests: sum('tests'), empty: sum('empty'), failed: sum('failed'), perPerson: sum('tests') / each.length, most: Math.max(...each.map((f) => f.tests)) };
}

/** Calorie changes taken back (the other way) within this many weeks. */
export function reversals(r: SimRun, weeks = 3): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  const c = r.kcalChanges;
  for (let a = 0; a < c.length; a++)
    for (let b = a + 1; b < c.length; b++)
      if (c[b].week - c[a].week <= weeks && Math.sign(c[b].kcal) !== Math.sign(c[a].kcal)) out.push({ from: c[a].week, to: c[b].week });
  return out;
}

/** The §12 properties across all runs, as sentences with the numbers. */
export function checks(all: SimRun[][], many = all): string[] {
  const flat = all.flat();
  const v = flat.flatMap((r) => r.violations.map((x) => `${r.user.name}: ${x}`));
  const lines: string[] = [];
  lines.push(v.length ? `Problems found: ${v.length} (${v.slice(0, 3).join('; ')})` : 'The calorie target never went below the floor, there was never more than one change a week, calories never changed without enough data, no weight went up after a failed session or while pain was logged, and nobody got heavier weights for having missed sessions.');
  const pushed = flat.filter((r) => r.suggestions.some((s) => s.kind === 'smaller' && s.text.match(/harder|more sessions/i)));
  lines.push(pushed.length ? `Someone was pushed harder: ${pushed.length}` : `Missed sessions only ever led to “make it smaller” (twice-a-week person: ${all.find((x) => x[0].user.id === 'twice')!.filter((r) => r.suggestions.some((s) => s.kind === 'smaller')).length} of ${all[0].length} runs got it).`);
  const exact = all.find((x) => x[0].user.id === 'exact')!;
  lines.push(`Eats exactly on target in a Cut: the “too little” alert came in ${exact.filter((r) => r.tooLittleDay !== undefined).length} of ${exact.length} runs (must be 0).`);
  const low = all.find((x) => x[0].user.id === 'too-little')!;
  const fast = low.filter((r) => r.tooLittleDay !== undefined && r.tooLittleDay < 14).length;
  lines.push(`Eats 500 kcal too little: the alert came within 14 days in ${fast} of ${low.length} runs (must be at least 9), on day ${low.map((r) => (r.tooLittleDay ?? -1) + 1).join(', ')}.`);
  const con = all.find((x) => x[0].user.id === 'consistent')!;
  const ok = con.filter((r) => r.week12?.learned !== undefined && Math.abs(r.week12.learned - r.week12.real) <= 150).length;
  lines.push(
    `Consistent person, formula 300 kcal off: by week 12 the learned value was within 150 kcal of the truth in ${ok} of ${con.length} runs (must be at least 9). Off by: ${con.map((r) => (r.week12?.learned === undefined ? 'none' : Math.round(r.week12.learned - r.week12.real))).join(', ')} kcal.`,
  );
  for (const id of ['consistent', 'exact']) {
    const runs = all.find((x) => x[0].user.id === id)!;
    const bad = runs.filter((r) => reversals(r).length);
    lines.push(`${runs[0].user.name}: no calorie change was reversed within 3 weeks in ${runs.length - bad.length} of ${runs.length} runs (must be all)${bad.length ? `; reversed: ${bad.map((r) => reversals(r).map((x) => `week ${x.from} → ${x.to}`).join(', ')).join('; ')}` : ''}.`);
  }
  const wk = (n?: number) => (n === undefined ? 'not yet' : String(n));
  const vac = all.find((x) => x[0].user.id === 'vacation')!;
  const inTime = (n?: number) => n !== undefined && n >= 3 && n <= 4;
  const vacOk = vac.filter((r) => inTime(r.backIn?.bench) && inTime(r.backIn?.squat)).length;
  lines.push(`2-week vacation in a Cut: bench and squat were back at their weights from before the vacation in the 3rd or 4th week back in ${vacOk} of ${vac.length} runs (must be all). Week back, bench: ${vac.map((r) => wk(r.backIn?.bench)).join(', ')}; squat: ${vac.map((r) => wk(r.backIn?.squat)).join(', ')}.`);
  const stop = all.find((x) => x[0].user.id === 'stops')!;
  lines.push(`Stops for 5 weeks: week back in which the weight from before was reached, bench: ${stop.map((r) => wk(r.backIn?.bench)).join(', ')}; squat: ${stop.map((r) => wk(r.backIn?.squat)).join(', ')}.`);
  // §5.4 rule 4, changed 30 December 2026: fast enough when it's too light, and still safe alone.
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  lines.push(`Consistent person: the heavy bench is at ${Math.round(heavyStats(con, 'bench').week16 * 10) / 10} kg in week 16, averaged over the ${con.length} runs (must be 60 or more).`);
  for (const [lift, name] of [['bench', 'bench'], ['squat', 'squat']] as const) {
    const s = many.map((runs) => ({ who: runs[0].user.name, ...heavyStats(runs, lift) }));
    const e = s.reduce((a, b) => (b.empty > a.empty ? b : a));
    const b = s.reduce((x, y) => (y.below > x.below ? y : x));
    lines.push(`Over ${many[0].length} runs per person, the heavy ${name} ended with nothing left in ${pct(s.reduce((a, x) => a + x.empty, 0) / s.length)} of the workouts (at most 10% allowed), at most ${pct(e.empty)} for one person (${e.who}; at most 15% allowed), and never fell below the range in more than ${pct(b.below)} (${b.who}; at most 2% allowed).`);
  }
  return lines;
}
