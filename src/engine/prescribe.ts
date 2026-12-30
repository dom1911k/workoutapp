import { daysBetween } from '../lib/day';
import {
  changeOptions,
  changeTo,
  kg,
  lexLess,
  loadsFor,
  pickWorkedOut,
  roundDown,
  sleeveAfter,
  stepDown,
  stepSize,
  stepUp,
  type Sleeve,
} from './plates';
import { afterFindSet, fromMax, isSmall, ladder, nextSmall, rungOf, tense, workSets, type SmallPlan } from './small';
import { bestRecord, currentLevel, firstGuess, notFound, setMaxes, weightFor, type Layoff } from './strength';
import {
  ACCESSORY_SETS_MAINTAIN,
  BACK,
  BARBELL_ACCESSORY_REPS,
  BIG_JUMP,
  CALIBRATION_JUMP,
  CALIBRATION_MANY,
  CALIBRATION_MAX_SETS,
  CALIBRATION_REPS,
  CALIBRATION_START_SHARE,
  CALIBRATION_STOP_RESERVE,
  EASY_RESERVE,
  FAIL_TWICE_OFF,
  FEWER_REPS_STEPS,
  FULL_BAR,
  GAP,
  LIGHT_SLOT_MAINTAIN,
  LIGHT_SLOT_PEAK,
  LIGHTER_EXTRA_OFF,
  LIGHTER_WEEK_OFF,
  NEW_RANGE_CAP,
  NEW_RANGE_CAP_DAYS,
  PRESCRIPTIONS,
  REENTRY_MIN_RESERVE,
  REST_S,
  SMALL,
  TWO_STEPS_MIN_RESERVE,
  WARMUP_LIGHT_SHARES,
  WARMUP_REPS,
  WARMUP_SHARES,
} from './tuning';
import type { BackTo, Exercise, ExerciseHistory, Gym, LoggedSet, PastRecord, PlannedSet, Role, TrainingPhase } from './types';

/**
 * §5.3, §5.4, §5.6: what to do with one exercise today. Every answer carries one sentence that
 * says why, in plain words.
 */

export type Mode = 'normal' | 'calibrate' | 'find';

export interface Prescription {
  exerciseId: string;
  role: Role;
  mode: Mode;
  sets: PlannedSet[];
  /** The rep range asked for today (wider when every plate is on the bar). */
  reps: [number, number];
  /** The phase's range for this role. */
  base: [number, number];
  /** Target "how many more could you have done?" */
  reserve: [number, number];
  /** How much lighter the lighter sets are (rule 9). */
  lighterOff?: number;
  /** Work sets planned, for calibration (they're added once the weight is found). */
  workSets: number;
  /** One sentence: why today's weight is what it is. */
  reason: string;
  /** Last time's sets, shown small under each set. */
  last?: LoggedSet[];
  /** The way back after a break (§5.4): stored with the session, read next time. */
  back?: BackTo;
}

export interface PrescribeInput {
  gym: Gym;
  exercise: Exercise;
  role: Role;
  phase: TrainingPhase;
  today: string;
  /** Every earlier session with this exercise, any role. */
  history: ExerciseHistory[];
  records: PastRecord[];
  layoff: Layoff;
  /** Pain of 3 or more in this movement since it was last done: no progress (§5.6). */
  painSinceLast?: boolean;
  /** The same within the last BIG_JUMP_PAIN_DAYS: progress goes on, but without the big jump of rule 4. */
  painLately?: boolean;
  lighterWeek?: boolean;
  /** Weekly review (§8 rule 7, during a Cut): one accessory set fewer. */
  fewerAccessories?: boolean;
  /** Weekly review (§8 rule 1): for 2 weeks this movement stays about 10 % under this weight (kg),
   *  the one it was at when the suggestion was accepted. */
  lighten?: number;
  /** The longest stretch without any session since this lift was last done (a real break, §5.4). */
  breakDays?: number;
  /** "3 seconds down, 1 second pause" is on for this exercise: it has reps of its own (§5.4). */
  slow?: boolean;
  /** For the end screen: the reason is about next time, right after the workout it builds on. */
  ahead?: boolean;
}

const weighted = (e: Exercise) => e.load === 'barbell' || e.load === 'dumbbell';
const isWork = (s: LoggedSet) => s.kind === 'work' || s.kind === 'heavy' || s.kind === 'lighter' || s.kind === 'calibration';
const fmt = (n: number) => String(kg(n));

// ---- What the phase asks for ----

interface Row {
  sets: number;
  reps: [number, number];
  reserve: [number, number];
  /** The heavy set + lighter sets of Cut, Maintain, Build and Peak. */
  lighter?: Lighter;
}
type Lighter = { sets: number; reps: [number, number]; off: number };

/** The phase's row of the §5.4 table: Cut trains like Maintain. */
const tableFor = (phase: TrainingPhase) => (phase.type === 'build' ? PRESCRIPTIONS.build : phase.type === 'peak' ? PRESCRIPTIONS.peak : PRESCRIPTIONS.maintain);
const HEAVY_ROWS = [PRESCRIPTIONS.maintain, PRESCRIPTIONS.build, PRESCRIPTIONS.peak];

/** The lighter sets that go with a heavy set's range (from the history's stored range). */
export function lighterFor(heavy?: [number, number]): Lighter {
  const m = HEAVY_ROWS.find((r) => heavy && r.heavy.reps[0] === heavy[0] && r.heavy.reps[1] === heavy[1]) ?? PRESCRIPTIONS.maintain;
  return { sets: m.lighter.sets, reps: [...m.lighter.reps], off: m.lighter.off };
}

/**
 * §5.4 table, for a role. Timed, bodyweight and assisted exercises keep their own rep range.
 * Dumbbells and bands have the range for light weights whatever their role that day.
 */
export function phaseRow(phase: TrainingPhase, role: Role, e: Exercise): Row {
  const own = !!e.seconds || (!weighted(e) && e.load !== 'band');
  const small = isSmall(e);
  if (phase.type === 'reentry') {
    const r = PRESCRIPTIONS.reentry[Math.min(phase.week, PRESCRIPTIONS.reentry.length) - 1];
    const part = role === 'accessory' ? r.accessory : r.main;
    return { sets: part.sets, reps: own ? [...e.reps] : small ? [...r.accessory.reps] : [...part.reps], reserve: [...r.reserve] };
  }
  const m = tableFor(phase);
  if (role === 'heavy' && !small) {
    return { sets: 1, reps: [...m.heavy.reps], reserve: [...m.reserve], lighter: { sets: m.lighter.sets, reps: [...m.lighter.reps], off: m.lighter.off } };
  }
  const light = phase.type === 'peak' ? LIGHT_SLOT_PEAK : LIGHT_SLOT_MAINTAIN;
  const sets = role !== 'accessory' ? light.sets : phase.type === 'peak' ? m.accessory.sets[1] : ACCESSORY_SETS_MAINTAIN;
  if (small) return { sets, reps: own ? [...e.reps] : [...m.accessory.reps], reserve: [...SMALL.reserve] };
  return { sets, reps: role === 'accessory' ? [...BARBELL_ACCESSORY_REPS] : [...light.reps], reserve: [...m.reserve] };
}

const restFor = (role: Role, kind: PlannedSet['kind'], small = false) =>
  kind === 'warmup' ? 0 : kind === 'heavy' ? REST_S.heavy : role === 'accessory' || small ? REST_S.accessory : REST_S.main;

const same = (a?: [number, number], b?: [number, number]) => !!a && !!b && a[0] === b[0] && a[1] === b[1];

// ---- Warm-ups (§5.6) ----

/**
 * Empty bar, then about 40, 60 and 80 % (60 % only for a light lift), rounded to weights I can
 * load. Among the weights near each share, the run that moves the fewest plates in total, up to
 * and including the work weight (rule 12). Warm-ups that would equal the bar or the work weight
 * are left out.
 */
export function warmups(gym: Gym, e: Exercise, role: Role, work: number): PlannedSet[] {
  return warmupPlan(gym, e, role, work).sets;
}

/**
 * The warm-ups and the plates the work set ends up with. With `lighterOff`, the plates moved
 * down to the lighter sets count too, so the heavy set's plates suit both sides.
 */
function warmupPlan(gym: Gym, e: Exercise, role: Role, work: number, lighterOff?: number): { sets: PlannedSet[]; work?: Sleeve } {
  if (role === 'accessory' || e.load !== 'barbell') return { sets: [] };
  const loads = loadsFor(gym, 'barbell');
  if (work <= gym.bar) return { sets: [], work: [] };
  const shares = role === 'heavy' ? WARMUP_SHARES : WARMUP_LIGHT_SHARES;
  const reps = role === 'heavy' ? WARMUP_REPS.slice(1) : [WARMUP_REPS[1]];
  const options = shares.map((s) => loads.filter((l) => l > gym.bar && l < work && Math.abs(l - s * work) <= 2.5 + 0.001));
  // Every run of increasing weights (one per share, or the share left out) and every way of
  // arranging the plates along it, up to the work set. Best: as many warm-ups as fit, then the
  // fewest plates moved in total, then the closest to the shares, then heavier plates inside.
  type Step = { share: number; w: number; sleeve: Sleeve };
  let best: { run: Step[]; work: Sleeve; key: number[] } | null = null;
  const walk = (i: number, run: Step[], sleeve: Sleeve, moves: number) => {
    if (i === options.length) {
      const off = run.reduce((a, r) => a + Math.abs(r.w - shares[r.share] * work), 0);
      for (const c of changeOptions(gym, sleeve, work)) {
        const after = lighterOff === undefined ? 0 : lighterMoves(gym, c.sleeve, work, lighterOff);
        const key = [-run.length, moves + c.moves + after, off, ...c.sleeve.map((p) => -p)];
        if (!best || lexLess(key, best.key)) best = { run: [...run], work: c.sleeve, key };
      }
      return;
    }
    const prev = run[run.length - 1]?.w ?? gym.bar;
    let any = false;
    for (const w of options[i]) {
      if (w <= prev) continue;
      any = true;
      for (const c of changeOptions(gym, sleeve, w)) walk(i + 1, [...run, { share: i, w, sleeve: c.sleeve }], c.sleeve, moves + c.moves);
    }
    if (!any) walk(i + 1, run, sleeve, moves);
  };
  walk(0, [], [], 0);
  const found = best as { run: Step[]; work: Sleeve } | null;
  const sets: PlannedSet[] = [{ kind: 'warmup', weight: gym.bar, reps: WARMUP_REPS[0], ask: false, rest: 0, sleeve: [] }];
  // 40 % × 5, 60 % × 3, 80 % × 2: the reps go with the share.
  for (const r of found?.run ?? []) sets.push({ kind: 'warmup', weight: r.w, reps: reps[r.share], ask: false, rest: 0, sleeve: r.sleeve });
  return { sets, work: found?.work };
}

/** The lighter sets' weight after a heavy set with these plates (rule 9 with rule 12). */
function lighterWeight(gym: Gym, load: 'barbell' | 'dumbbell', heavy: number, off: number, from?: Sleeve): number {
  return pickWorkedOut(gym, load, heavy * (1 - off), { from, max: heavy - 0.01 });
}
const lighterMoves = (gym: Gym, from: Sleeve, heavy: number, off: number) =>
  changeTo(gym, from, lighterWeight(gym, 'barbell', heavy, off, from))?.moves ?? 0;

// ---- Calibration (§5.3) ----

/** The first calibration weight: from an old record if there is one, otherwise the empty bar or lightest dumbbell. */
export function calibrationStart(gym: Gym, e: Exercise, records: PastRecord[], layoff: Layoff): number {
  const loads = loadsFor(gym, e.load === 'barbell' ? 'barbell' : 'dumbbell');
  const best = bestRecord(records);
  if (best === undefined) return e.load === 'dumbbell' && e.start !== undefined ? roundDown(loads, e.start) : loads[0];
  return roundDown(loads, firstGuess(best, layoff) * CALIBRATION_START_SHARE);
}

export type CalibrationStep =
  | { next: number }
  | { needAnswer: true }
  /** `open`: 5 or more were still left, so it isn't found: after the last test set, or with everything loaded (`all`). */
  | { done: true; level?: number; top: number; open?: boolean; all?: boolean };

/** After a test set of 8 with 5–9 left: up to 10 % more, at least one step. With 10+ left: up to 20 %, at least two. */
function nextTest(gym: Gym, load: 'barbell' | 'dumbbell', w: number, left: number, from?: Sleeve): number {
  const jump = left >= CALIBRATION_MANY ? CALIBRATION_JUMP.many : CALIBRATION_JUMP.some;
  const min = stepUp(loadsFor(gym, load), w, jump.steps);
  const next = Math.max(w * (1 + jump.upTo), min);
  // Fewer plate changes, but never for a bigger jump than that.
  return pickWorkedOut(gym, load, next, { from, min, max: next });
}

/**
 * After each calibration set of 8: with 5–9 left the next set is a little heavier, with 10+ left a
 * good deal; with 4 or fewer left, or fewer than 8 reps, the weight is found. After 7 sets it
 * stops for today, and goes on next time if it was still easy: better than a failed set
 * (30 December 2026).
 */
export function calibrationNext(gym: Gym, e: Exercise, done: LoggedSet[]): CalibrationStep {
  const cal = done.filter((s) => s.kind === 'calibration');
  const last = cal[cal.length - 1];
  if (!last) return { needAnswer: true };
  const load = e.load === 'barbell' ? 'barbell' : 'dumbbell';
  const loads = loadsFor(gym, load);
  const w = last.weight ?? loads[0];
  // "5+" would pass the formula's limit of 12: it counts as exactly 12, like everywhere else.
  const level = () => cal.map((s) => setMaxes([{ ...s, reserve: s.reserve ?? 0 }])[0]).reduce<number | undefined>((best, m) => (m !== undefined && (best === undefined || m > best) ? m : best), undefined);
  if (last.reps < CALIBRATION_REPS) return { done: true, level: level(), top: w };
  if (last.reserve === undefined) return { needAnswer: true };
  if (last.reserve <= CALIBRATION_STOP_RESERVE) return { done: true, level: level(), top: w };
  if (stepSize(loads, w) === 0) return { done: true, level: level(), top: w, open: true, all: true };
  if (cal.length >= CALIBRATION_MAX_SETS) return { done: true, level: level(), top: w, open: true };
  return { next: nextTest(gym, load, w, last.reserve, load === 'barbell' ? sleeveAfter(gym, cal.map((s) => s.weight ?? gym.bar)) : undefined) };
}

/**
 * The last session ended without finding the weight, and there's something heavier to load: the
 * heaviest weight done, to go on from. `left`: my answer there; without one it's that weight again.
 */
function unfound(h: ExerciseHistory, loads: number[]): { top: number; left?: number } | undefined {
  if (!notFound(h)) return undefined;
  const tests = h.sets.filter((s) => s.kind === 'calibration');
  const top = Math.max(...tests.map((s) => s.weight ?? 0));
  return stepSize(loads, top) > 0 ? { top, left: tests.filter((s) => s.weight === top && s.reserve !== undefined).at(-1)?.reserve } : undefined;
}

/**
 * Once calibration has found the weight: the work sets. In Re-entry the last calibration set
 * counts as the first work set when it already matched the target (8 reps, 4 or fewer left but
 * not below the target); otherwise the work weight comes from the level found, for the middle of
 * the range at the target reserve, never above the heaviest calibration set (rule 11).
 */
export function afterCalibration(gym: Gym, e: Exercise, p: Prescription, done: LoggedSet[]): { sets: PlannedSet[]; reason: string } {
  const step = calibrationNext(gym, e, done);
  const cal = done.filter((s) => s.kind === 'calibration');
  const last = cal[cal.length - 1];
  const load = e.load === 'barbell' ? 'barbell' : 'dumbbell';
  const top = 'done' in step ? step.top : (last?.weight ?? 0);
  const level = 'done' in step ? step.level : undefined;
  const open = 'done' in step && !!step.open;
  const counts = !p.lighterOff && !!last && last.reps >= p.reps[0] && last.reserve !== undefined && last.reserve >= p.reserve[0] && (open || last.reserve <= CALIBRATION_STOP_RESERVE);
  // Not found: the heaviest weight I did, not something worked out from an easy set.
  let w = top;
  if (!counts && !open && level !== undefined) {
    const mid = (p.reps[0] + p.reps[1]) / 2;
    const res = (p.reserve[0] + p.reserve[1]) / 2;
    const from = load === 'barbell' ? sleeveAfter(gym, cal.map((s) => s.weight ?? gym.bar)) : undefined;
    w = pickWorkedOut(gym, load, weightFor(level, mid, res), { from, max: Math.min(top, weightFor(level, mid, res)) });
  }
  const remaining = counts ? p.workSets - 1 : p.workSets;
  const calSleeve = load === 'barbell' ? sleeveAfter(gym, cal.map((s) => s.weight ?? gym.bar)) : undefined;
  const heavySleeve = calSleeve && changeTo(gym, calSleeve, w)?.sleeve;
  let sets = plannedWork(gym, e, p.role, w, Math.max(0, remaining), p.reps, p.lighterOff, undefined, heavySleeve ?? undefined, lighterFor(p.base));
  if (load === 'barbell') sets = withSleeves(gym, sets, heavySleeve ?? undefined);
  const reason = open
    ? 'all' in step && step.all
      ? `${fmt(top)} kg is everything you can load, and it was still easy. That’s no estimated max; from here the reps go up.`
      : `Not found yet, we go on next time. Today ${fmt(top)} kg, the heaviest so far.`
    : counts
    ? `Found it: ${fmt(w)} kg × ${last!.reps} with ${last!.reserve} left. That was your first work set.`
    : `Found it: estimated max about ${Math.round(level ?? top)} kg, so ${fmt(w)} kg for ${p.reps[0]}–${p.reps[1]}.`;
  return { sets, reason };
}

// ---- Work sets ----

function plannedWork(
  gym: Gym,
  e: Exercise,
  role: Role,
  w: number,
  n: number,
  reps: [number, number],
  lighterOff?: number,
  prefill?: number[],
  heavySleeve?: Sleeve,
  lighter: Lighter = lighterFor(reps),
  lighterSets = lighter.sets,
): PlannedSet[] {
  const sets: PlannedSet[] = [];
  if (lighterOff !== undefined && n > 0) {
    sets.push({ kind: 'heavy', weight: w, reps: prefill?.[0] ?? reps[0], ask: true, rest: REST_S.heavy });
    const load = e.load === 'barbell' ? 'barbell' : 'dumbbell';
    const from = load === 'barbell' ? (heavySleeve ?? sleeveAfter(gym, [w])) : undefined;
    const lw = lighterWeight(gym, load, w, lighterOff, from);
    const lr = lighter.reps;
    for (let i = 0; i < lighterSets; i++) sets.push({ kind: 'lighter', weight: lw, reps: prefill?.[i + 1] ?? lr[0], ask: i === lighterSets - 1, rest: REST_S.main });
    return sets;
  }
  for (let i = 0; i < n; i++) sets.push({ kind: 'work', weight: w, reps: prefill?.[i] ?? reps[0], ask: i === n - 1, rest: restFor(role, 'work') });
  return sets;
}

/** Plates for each barbell work set: the planned ones for the first, then the fewest moves. */
export function withSleeves(gym: Gym, sets: PlannedSet[], first?: Sleeve): PlannedSet[] {
  let sleeve = first;
  return sets.map((s, i) => {
    if (s.weight === undefined) return s;
    if (i > 0 || !sleeve) sleeve = changeTo(gym, sleeve ?? [], s.weight)?.sleeve;
    return { ...s, sleeve };
  });
}

/** "Last time 50 × 6, 2 left" for the lines under each set. */
export function lastTime(history: ExerciseHistory[], role: Role): ExerciseHistory | undefined {
  return [...history].filter((h) => h.role === role).sort((a, b) => (a.day < b.day ? 1 : -1))[0];
}

/** Days since the lift was last done with real weights, any role. */
function gapDays(history: ExerciseHistory[], today: string): number | undefined {
  const real = history.filter((h) => !h.light && h.sets.some(isWork)).map((h) => h.day).sort();
  const last = real[real.length - 1];
  return last ? daysBetween(last, today) : undefined;
}

/** The sets that decide progress (rule 9): the heavy set when there is one, else every work set. */
function deciding(h: ExerciseHistory): LoggedSet[] {
  const heavy = h.sets.filter((s) => s.kind === 'heavy');
  if (heavy.length) return heavy;
  // The test sets only looked for the weight; without a work set after them, the last one counts.
  const work = h.sets.filter((s) => s.kind === 'work');
  return work.length ? work : h.sets.filter((s) => s.kind === 'calibration').slice(-1);
}

/** §5.4 every plate is on the bar and every set that counts had 12 reps: time for the harder version. */
export function barIsLight(gym: Gym, e: Exercise, h: ExerciseHistory): boolean {
  const top = e.load === 'barbell' ? loadsFor(gym, 'barbell').at(-1) : undefined;
  const sets = deciding(h);
  return top !== undefined && sets.length > 0 && sets.every((s) => (s.weight ?? 0) >= top && s.reps >= FULL_BAR.maxReps);
}

const belowRange = (h: ExerciseHistory) => deciding(h).some((s) => s.reps < h.reps[0]);
const lighterBelow = (h: ExerciseHistory) => {
  const l = h.sets.filter((s) => s.kind === 'lighter');
  const min = lighterFor(h.base ?? h.reps).reps[0];
  return l.length > 0 && l.some((s) => s.reps < min);
};

/** The heaviest work set of the last 2 weeks (rule 11's cap). */
function heaviestRecent(history: ExerciseHistory[], today: string): number | undefined {
  let best: number | undefined;
  for (const h of history) {
    if (h.light || daysBetween(h.day, today) > NEW_RANGE_CAP_DAYS) continue;
    for (const s of h.sets) if (isWork(s) && s.weight !== undefined && (best === undefined || s.weight > best)) best = s.weight;
  }
  return best;
}

/** The whole prescription for one exercise today. */
export function prescribe(i: PrescribeInput): Prescription {
  const { gym, exercise: e, role, phase, today } = i;
  const row = phaseRow(phase, role, e);
  // Review rule 7 (a Cut where the main lifts fall): one accessory set fewer, at least 2.
  if (i.fewerAccessories && role === 'accessory') row.sets = Math.max(2, row.sets - 1);
  // Stopped after the warm-up sets: that says nothing about this lift, so it doesn't count as "last time".
  const history = i.history.filter((h) => h.sets.some((s) => s.kind !== 'warmup')).sort((a, b) => (a.day < b.day ? 1 : -1));
  const mine = history.filter((h) => h.role === role && !h.light && !h.lighterWeek);
  // "3 seconds down" has reps of its own, so it only looks at sessions done that way.
  const sameRole = mine.filter((h) => !!h.slow === !!i.slow);
  const last = sameRole[0] ?? mine[0];
  const slowStart = !!i.slow && !sameRole.length && !!last;
  const base: [number, number] = row.reps;
  const out = (o: Partial<Prescription> & { sets: PlannedSet[]; reason: string }): Prescription => ({
    exerciseId: e.id,
    role,
    mode: 'normal',
    reps: base,
    base,
    reserve: row.reserve,
    workSets: row.sets + (row.lighter?.sets ?? 0),
    lighterOff: row.lighter?.off,
    last: lastTime(history, role)?.sets,
    ...o,
  });

  if (isSmall(e)) return smallPrescription(i, row, { all: history, mine, sameRole, slowStart }, out);

  const load = e.load === 'barbell' ? 'barbell' : 'dumbbell';
  const loads = loadsFor(gym, load);
  if (!loads.length) return out({ sets: [], reason: 'No weights for this one in this gym.' });

  let lighterOff = row.lighter?.off;
  let reps: [number, number] = base;
  let w: number;
  let prefill: number[] | undefined;
  let reason: string;
  let setsN = row.sets;
  // Sets taken away by a break; for a heavy set with lighter sets after it, they come off the lighter ones.
  let fewer = 0;
  let back: BackTo | undefined;
  const level = currentLevel(history);
  const gap = gapDays(history, today);
  const say = tense(i.ahead);

  if (!last) {
    if (level !== undefined) {
      // Done in its other role before (rule 10): start from the level, like a new rep range.
      w = fromLevel(i, row, level, history);
      reason = `First time in this role: ${fmt(w)} kg, worked out from your current level.`;
    } else {
      const start = calibrationStart(gym, e, i.records, i.layoff);
      const warm: PlannedSet[] = start > gym.bar && load === 'barbell' ? [{ kind: 'warmup', weight: gym.bar, reps: WARMUP_REPS[0], ask: false, rest: 0 }] : [];
      const hasRecord = bestRecord(i.records) !== undefined;
      return out({
        mode: 'calibrate',
        sets: [...warm, { kind: 'calibration', weight: start, reps: CALIBRATION_REPS, ask: true, rest: REST_S.test }],
        reason: hasRecord
          ? `Finding today's weight: sets of 8, starting well below your old best, until about 4 are left.`
          : `Finding today's weight: sets of 8 from the ${load === 'barbell' ? 'empty bar' : 'lightest weight'}, a bit heavier each time, until about 4 are left.`,
      });
    }
  } else {
    const lastSets = deciding(last);
    const lastW = Math.max(...lastSets.map((s) => s.weight ?? 0));
    const prev = sameRole[1];
    const off = i.breakDays ?? gap;
    // Not found last time (every test set was easy): the test sets go on from there.
    const testedTo = unfound(last, loads);
    if (testedTo !== undefined && !i.painSinceLast && !i.lighterWeek && i.lighten === undefined && (off ?? 0) < GAP.lighterFrom && (gap ?? 0) < GAP.reentryFrom) {
      const start = testedTo.left !== undefined ? nextTest(gym, load, testedTo.top, testedTo.left) : testedTo.top;
      return out({
        mode: 'calibrate',
        sets: [...warmups(gym, e, role === 'accessory' ? 'light' : role, start), { kind: 'calibration', weight: start, reps: CALIBRATION_REPS, ask: true, rest: REST_S.test }],
        reason: testedTo.left !== undefined
          ? `Not found yet: ${fmt(testedTo.top)} kg was still easy${say.lastTime}. Going on from there with ${fmt(start)} kg.`
          : `Not found yet. ${fmt(start)} kg again, and ${say.thisTime} say how many more you had.`,
      });
    }
    // The reps from last time, for as long as 5 or more are left (30 December 2026).
    const staying = () => {
      const r = lastSets.map((s) => Math.min(base[1], Math.max(base[0], s.reps)));
      return row.lighter ? [Math.min(...r)] : Array.from({ length: setsN }, (_, k) => r[k] ?? r[r.length - 1]);
    };
    // Every plate is on the bar: the reps go on from where they were, also in a new phase (30 December 2026).
    const allOn = stepSize(loads, lastW) === 0;
    if (slowStart) {
      w = lastW;
      reps = [Math.min(base[0], FULL_BAR.slowReps), FULL_BAR.maxReps];
      prefill = lastSets.map(() => FULL_BAR.slowReps);
      reason = `Slower now: 3 seconds down, 1 second pause. ${fmt(w)} kg again, from ${FULL_BAR.slowReps} reps.`;
    } else if (allOn && !same(last.base ?? last.reps, base) && !i.painSinceLast && !belowRange(last)) {
      w = lastW;
      reps = [base[0], Math.max(base[1], FULL_BAR.maxReps)];
      prefill = lastSets.map((s) => Math.max(s.reps, base[0]));
      reason = `${fmt(w)} kg is everything you can load, so the reps go on from ${i.ahead ? 'here' : 'last time'}.`;
    } else if (!same(last.base ?? last.reps, base)) {
      // Rule 11: a new rep range (new week of Re-entry, new phase). Fewer reps must not make it
      // easier (30 December 2026): then the weight goes up by at least one step, and with 5 or more
      // left the reps stay. Not after pain or a session below the range.
      const well = !i.painSinceLast && !i.painLately && !belowRange(last);
      const fewerReps = base[0] < Math.min(...lastSets.map((s) => s.reps));
      w = level !== undefined ? fromLevel(i, row, level, history, well && fewerReps ? stepUp(loads, lastW, FEWER_REPS_STEPS) : undefined) : lastW;
      reason = `New rep range (${base[0]}–${base[1]}): ${fmt(w)} kg, worked out from your current level.`;
      if (well && (lastSets.at(-1)?.reserve ?? 0) >= EASY_RESERVE) {
        prefill = staying();
        if (prefill[0] > base[0]) reason += ` Still ${prefill[0]} reps, because 5 or more were left${say.lastTime}.`;
      }
      // Not in the spec, my addition: after pain or a session below the range, a new rep range
      // never brings a heavier weight either (§12: no weight goes up after a failed session).
      if ((i.painSinceLast || belowRange(last)) && w > lastW) w = lastW;
    } else {
      w = lastW;
      reps = last.reps;
      const top = lastSets.every((s) => s.reps >= last.reps[1]);
      const lastReserve = lastSets[lastSets.length - 1]?.reserve;
      const below = belowRange(last);
      if (lighterOff !== undefined && last.lighterOff !== undefined) {
        lighterOff = last.lighterOff;
        if (prev && lighterBelow(last) && lighterBelow(prev)) lighterOff = kg(last.lighterOff + LIGHTER_EXTRA_OFF);
      }
      if (i.painSinceLast) {
        reason = `Pain was logged in this movement, so the weight stays at ${fmt(w)} kg.`;
        prefill = lastSets.map((s) => s.reps);
      } else if (below) {
        if (prev && belowRange(prev) && same(prev.base ?? prev.reps, base)) {
          const from = load === 'barbell' ? [] : undefined;
          w = pickWorkedOut(gym, load, lastW * (1 - FAIL_TWICE_OFF), { from, max: stepDown(loads, lastW) });
          reps = base;
          reason = `Below the range twice in a row: ${fmt(w)} kg (about 10 % off) to build back up.`;
        } else {
          reason = `Fewer reps than the range${say.lastTime}. Same weight again: ${fmt(w)} kg.`;
          prefill = lastSets.map((s) => s.reps);
        }
      } else if (
        // Rule 4 (30 December 2026): "5 or more left" already counts inside the range. Not in a
        // Re-entry and not on the way back after a break: a gradual return matters more there.
        !top && load === 'barbell' && (lastReserve ?? 0) >= EASY_RESERVE && phase.type !== 'reentry' && !i.painLately && !(last.back && lastW < backGoal(last.back, row, loads)) && stepSize(loads, lastW) > 0
      ) {
        w = bigJump(loads, lastW);
        reps = base;
        prefill = staying();
        reason = `5 or more left at ${fmt(lastW)} kg, so ${fmt(w)} kg ${say.today}.`;
      } else if (top && (lastReserve ?? row.reserve[0]) >= row.reserve[0]) {
        const step = stepSize(loads, lastW);
        const reentryTooHard = phase.type === 'reentry' && lastReserve !== undefined && lastReserve < REENTRY_MIN_RESERVE;
        if (reentryTooHard) {
          reason = `Top of the range, but with less than ${REENTRY_MIN_RESERVE} left. Same weight while you're getting back into it.`;
        } else if (step === 0) {
          reps = [last.reps[0], Math.max(last.reps[1], FULL_BAR.maxReps)];
          prefill = lastSets.map((s) => Math.min(reps[1], s.reps + 1));
          reason = lastSets.every((s) => s.reps >= reps[1]) ? `${reps[1]} reps with ${fmt(w)} kg, everything you can load. The same again.` : `${fmt(w)} kg is everything you can load. Same weight, one more rep.`;
        } else if ((lastReserve ?? 0) >= EASY_RESERVE && !(load === 'barbell' && i.painLately)) {
          // Rule 4: 5+ left → up to 10 %. In a Re-entry from the bottom of the range again, or the
          // step could leave fewer than the 2 of rule 6.
          w = bigJump(loads, lastW, e.lower && load === 'barbell' ? 2 : 1);
          reps = base;
          if (phase.type !== 'reentry') prefill = staying();
          reason = `5 or more left at ${fmt(lastW)} kg, so ${fmt(w)} kg ${say.today}.`;
        } else if (e.lower && load === 'barbell' && (lastReserve ?? 0) >= TWO_STEPS_MIN_RESERVE) {
          w = stepUp(loads, lastW, 2);
          reps = base;
          reason = `All sets hit ${last.reps[1]} reps with ${lastReserve} left, so +${fmt(w - lastW)} kg (two steps for a lower-body lift).`;
        } else {
          w = stepUp(loads, lastW);
          reps = base;
          reason = `All sets hit ${last.reps[1]} reps with ${lastReserve ?? row.reserve[0]} left, so +${fmt(w - lastW)} kg.`;
        }
      } else {
        // Rule 2: inside the range. Nothing left on a barbell lift: no extra rep (30 December 2026).
        const r = lastSets.map((s) => s.reps);
        const k = lastReserve === 0 ? -1 : r.findIndex((x) => x < last.reps[1]);
        if (k >= 0) r[k] += 1;
        prefill = r;
        reason = lastReserve === 0 && k < 0 ? `Nothing left${say.lastTime}, so the same again.` : `${say.sameWeight}. ${k >= 0 ? 'Aim for one more rep.' : 'The same reps too.'}`;
      }
    }

    // §5.4 the way back after a break (changed 21 December 2026): faster than normal progress,
    // never above the weight from before, never after pain or a session below the range.
    const prevBack = last.back;
    const goal = prevBack ? backGoal(prevBack, row, loads) : undefined;
    if (prevBack && goal !== undefined && w < goal && !i.painSinceLast && !belowRange(last) && same(last.base ?? last.reps, base)) {
      const lastReserve = deciding(last).at(-1)?.reserve;
      if (prevBack.kind === 'short' && prevBack.first && !lighterBelow(last) && (lastReserve ?? row.reserve[0]) >= row.reserve[0]) {
        w = goal;
      } else if (prevBack.kind === 'reentry' && (lastReserve ?? 0) >= BACK.climbMinReserve) {
        w = Math.max(w, Math.min(stepUp(loads, lastW, BACK.climbSteps), goal));
      }
      if (w > lastW) {
        reps = base;
        prefill = undefined;
        reason = w >= goal ? `Back to your weight from before the break: ${fmt(w)} kg.` : `${lastReserve} left, so two steps closer to your weight from before the break (${fmt(goal)} kg): ${fmt(w)} kg.`;
      }
    }
    if (prevBack && goal !== undefined && w < goal) back = { ...prevBack, first: false };

    // Gaps (§5.4). The 28+ day row counts since the lift was last done with real weights. Not in
    // the spec, my fix: the 7–13 and 14–27 day rows count the longest stretch without any session
    // since then (a real break). Counted per lift, a lift that comes once a week (exactly 7 days)
    // would never go up, and one that comes every two weeks would lose 10 % every time.
    const brk = off !== undefined && off >= GAP.sameFrom;
    // The weight from before the break; a second break on the way back keeps the first one's.
    const before = (): Omit<BackTo, 'kind'> => (prevBack && prevBack.kg > lastW ? prevBack : { kg: lastW, base: last.base ?? last.reps, level });
    // §5.2 an accessory that made room for another one while I kept training: that's no break, so
    // it comes back at its old weight.
    const rested = role === 'accessory' && !last.pain && gap !== undefined && gap >= GAP.reentryFrom && i.breakDays !== undefined && i.breakDays < GAP.lighterFrom;
    if (gap !== undefined && gap >= GAP.reentryFrom && !rested) {
      w = Math.min(w, pickWorkedOut(gym, load, lastW * (1 - GAP.reentryOff), { from: [], max: lastW }));
      reps = base;
      prefill = undefined;
      reason = `Last time was ${gap} days ago. Starting about 20 % lighter: ${fmt(w)} kg.`;
      back = { ...before(), kind: 'reentry', first: true };
    } else if (brk && off! >= GAP.lighterFrom) {
      w = Math.min(w, pickWorkedOut(gym, load, lastW * (1 - GAP.lighterOff), { from: [], max: lastW }));
      reps = base;
      prefill = undefined;
      setsN = Math.max(1, setsN - 1);
      fewer = 1;
      reason = `After ${off} days off, starting a bit lighter: ${fmt(w)} kg, one set fewer.`;
      back = { ...before(), kind: 'short', first: true };
    } else if ((brk && off! <= GAP.sameUntil && w > lastW) || (rested && w >= lastW)) {
      w = lastW;
      if (same(last.base ?? last.reps, base)) {
        reps = last.reps;
        prefill = deciding(last).map((s) => s.reps);
      }
      reason = rested ? `Back in the programme after ${Math.round(gap! / 7)} weeks: your weight from then, ${fmt(w)} kg.` : `After ${off} days off: same weights as last time.`;
    }
  }

  if (i.lighten !== undefined && last) {
    // Measured from the weight before the pain, so it doesn't drop again every session.
    w = Math.min(w, pickWorkedOut(gym, load, i.lighten * (1 - LIGHTER_WEEK_OFF), { from: [], max: stepDown(loads, i.lighten) }));
    prefill = undefined;
    reason = `Lighter for two weeks because this movement kept hurting: ${fmt(w)} kg.`;
  }

  if (i.lighterWeek) {
    w = pickWorkedOut(gym, load, w * (1 - LIGHTER_WEEK_OFF), { from: [], max: w });
    setsN = Math.max(1, Math.ceil(setsN / 2));
    prefill = undefined;
    reason = `Lighter week: half the sets and about 10 % less, ${fmt(w)} kg.`;
  }

  const warm = warmupPlan(gym, e, role, w, lighterOff);
  // Heavy set plus lighter sets: one set fewer after a break comes off the lighter sets.
  let work = plannedWork(gym, e, role, w, setsN, reps, lighterOff, prefill, warm.work, row.lighter, Math.max(0, (row.lighter?.sets ?? 0) - fewer));
  if (i.lighterWeek && lighterOff !== undefined) work = work.slice(0, Math.max(1, Math.ceil(work.length / 2)));
  if (load === 'barbell') work = withSleeves(gym, work, warm.work);
  return out({ sets: [...warm.sets, ...work], reps, lighterOff, reason, back });
}

/** Rule 4: up to 10 % more, and at least this many steps. */
const bigJump = (loads: number[], w: number, steps = 1) => Math.max(roundDown(loads, w * (1 + BIG_JUMP)), stepUp(loads, w, steps));

/** §5.4 the weight to climb back to today: the one from before the break at the same reps; at
 *  other reps the same strength, never more than that weight. */
function backGoal(b: BackTo, row: Row, loads: number[]): number {
  if (same(b.base, row.reps) || b.level === undefined) return roundDown(loads, b.kg);
  const mid = (row.reps[0] + row.reps[1]) / 2;
  const res = (row.reserve[0] + row.reserve[1]) / 2;
  return Math.min(b.kg, roundDown(loads, weightFor(b.level, mid, res)));
}

/**
 * Rule 11: the middle of the range at the target reserve, rounded down, at most 5 % above the last
 * 2 weeks' heaviest set. `atLeast`: one step up from last time, taken when the level allows it,
 * also past the 5 % and whatever the plate changes.
 */
function fromLevel(i: PrescribeInput, row: Row, level: number, history: ExerciseHistory[], atLeast?: number): number {
  const load = i.exercise.load === 'barbell' ? 'barbell' : 'dumbbell';
  const mid = (row.reps[0] + row.reps[1]) / 2;
  const res = (row.reserve[0] + row.reserve[1]) / 2;
  const target = weightFor(level, mid, res);
  const recent = heaviestRecent(history, i.today);
  const step = atLeast !== undefined && atLeast <= target ? atLeast : 0;
  const cap = Math.max(step, recent !== undefined ? Math.min(target, recent * (1 + NEW_RANGE_CAP)) : target);
  return pickWorkedOut(i.gym, load, cap, { from: [], max: cap, min: Math.max(step, cap - 2.5) });
}

// ---- Dumbbells, bands and bodyweight (rules 5 and 8, 30 December 2026) ----

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

type Out = (o: Partial<Prescription> & { sets: PlannedSet[]; reason: string }) => Prescription;

/**
 * The table for light weights (engine/small.ts) with the rules around it: pain, a break, the way
 * back, a lighter week and an exercise that comes back after a swap keep their own.
 */
function smallPrescription(i: PrescribeInput, row: Row, h: { all: ExerciseHistory[]; mine: ExerciseHistory[]; sameRole: ExerciseHistory[]; slowStart: boolean }, out: Out): Prescription {
  const { gym, exercise: e, role, today } = i;
  const rungs = ladder(gym, e);
  if (!rungs.length) return out({ sets: [], reason: e.load === 'dumbbell' ? 'No dumbbells in this gym.' : 'No bands in this gym.' });
  const [bottom, top] = row.reps;
  const unit = e.seconds ? 'seconds' : 'reps';
  let back: BackTo | undefined;
  const build = (p: SmallPlan, n = row.sets): Prescription => {
    const reps = Array.from({ length: n }, (_, k) => p.reps[k] ?? p.reps[p.reps.length - 1]);
    const { weight, band } = rungs[p.at];
    return out({
      mode: p.mode,
      sets: reps.map((r, k) => ({ kind: 'work', ...(weight !== undefined && { weight }), ...(band !== undefined && { band }), reps: r, ask: p.mode === 'find' || k === n - 1, rest: restFor(role, 'work', true) })),
      reps: [Math.min(bottom, ...reps), Math.max(top, ...reps)],
      reason: p.reason,
      back,
    });
  };

  const last = h.sameRole[0] ?? h.mine[0];
  if (!last) {
    const other = h.all.find((x) => !x.light && workSets(x).length);
    const set = other && workSets(other).at(-1);
    if (set?.weight !== undefined && rungs[0].weight !== undefined) {
      const f = fromMax(rungs, set.weight * (1 + (set.reps + (set.reserve ?? 0)) / 30), row.reps, row.reserve[0]);
      return build({ at: f.at, reps: [f.reps], mode: 'normal', reason: `First time in this role: ${rungs[f.at].words}, worked out from last time.` });
    }
    if (rungs.length === 1) return build({ at: 0, reps: [bottom], mode: 'normal', reason: `First time: ${bottom}–${top} ${unit}, as many as feel right.` });
    const at = e.load === 'dumbbell' && e.start !== undefined ? rungOf(rungs, { weight: e.start }) : 0;
    const words = rungs[at].words;
    return build({ at, reps: [bottom], mode: 'find', reason: e.load === 'assisted' ? `Start with ${words} for the most help. If it’s easy, the next set gets less.` : `First time: ${words} to start. If it’s easy, the next set goes up.` });
  }

  const sets = workSets(last);
  const at = rungOf(rungs, sets.at(-1));
  const lastReps = sets.filter((s) => rungOf(rungs, s) === at).map((s) => s.reps);
  const here = rungs[at].words;
  const again = (reason: string): SmallPlan => ({ at, reps: lastReps, mode: 'normal', reason });
  const loads = rungs.map((r) => r.weight ?? 0);
  const kilos = rungs[0].weight !== undefined;
  const lastW = rungs[at].weight ?? 0;

  let p: SmallPlan;
  if (i.painSinceLast) p = again(kilos ? `Pain was logged in this movement, so the weight stays at ${here}.` : `Pain was logged in this movement, so it stays the same.`);
  else if (h.slowStart) p = { ...again(`Slower now: 3 seconds down, 1 second pause. ${here ? `${here[0].toUpperCase()}${here.slice(1)} again, from` : 'From'} ${SMALL.slowReps} reps.`), reps: [SMALL.slowReps] };
  else p = nextSmall({ rungs, history: h.sameRole, sets: row.sets, range: row.reps, reserve: row.reserve, seconds: e.seconds, assisted: e.load === 'assisted', ahead: i.ahead });

  // The way back after a break: towards the dumbbell from before, as for the barbell.
  const prevBack = last.back;
  const goal = kilos && prevBack ? backGoal(prevBack, row, loads) : undefined;
  if (prevBack && goal !== undefined && loads[p.at] < goal && !i.painSinceLast && !belowRange(last) && same(last.base ?? last.reps, row.reps)) {
    const left = sets.at(-1)?.reserve;
    let w = loads[p.at];
    if (prevBack.kind === 'short' && prevBack.first && (left ?? row.reserve[0]) >= row.reserve[0]) w = goal;
    else if (prevBack.kind === 'reentry' && (left ?? 0) >= BACK.climbMinReserve) w = Math.max(w, Math.min(stepUp(loads, lastW, BACK.climbSteps), goal));
    if (w > loads[p.at]) p = { at: rungOf(rungs, { weight: w }), reps: [bottom], mode: 'normal', reason: w >= goal ? `Back to your weight from before the break: ${fmt(w)} kg.` : `${left} left, so two steps closer to your weight from before the break (${fmt(goal)} kg): ${fmt(w)} kg.` };
  }
  if (prevBack && goal !== undefined && loads[p.at] < goal) back = { ...prevBack, first: false };

  // Gaps, as for the barbell. Bands and bodyweight have no weight to take off: they stay the same.
  const gap = gapDays(h.all, today);
  const off = i.breakDays ?? gap;
  const rested = !last.pain && gap !== undefined && gap >= GAP.reentryFrom && i.breakDays !== undefined && i.breakDays < GAP.lighterFrom;
  const long = gap !== undefined && gap >= GAP.reentryFrom && !rested;
  const before = (): Omit<BackTo, 'kind'> => (prevBack && prevBack.kg > lastW ? prevBack : { kg: lastW, base: last.base ?? last.reps });
  const lighter = (share: number) => rungOf(rungs, { weight: Math.min(loads[p.at], pickWorkedOut(gym, 'dumbbell', lastW * (1 - share), { max: lastW })) });
  let n = row.sets;
  if (rested) p = again(kilos ? `Back in the programme after ${Math.round(gap! / 7)} weeks: your weight from then, ${here}.` : `Back in the programme after ${Math.round(gap! / 7)} weeks: the same as then.`);
  else if (kilos && long) {
    p = { at: lighter(GAP.reentryOff), reps: [bottom], mode: 'normal', reason: '' };
    p.reason = `Last time was ${gap} days ago. Starting about 20 % lighter: ${rungs[p.at].words}.`;
    back = { ...before(), kind: 'reentry', first: true };
  } else if (kilos && off !== undefined && off >= GAP.lighterFrom) {
    p = { at: lighter(GAP.lighterOff), reps: [bottom], mode: 'normal', reason: '' };
    n = Math.max(1, n - 1);
    p.reason = `After ${off} days off, starting a bit lighter: ${rungs[p.at].words}, one set fewer.`;
    back = { ...before(), kind: 'short', first: true };
  } else if (off !== undefined && off >= GAP.sameFrom && !h.slowStart && !i.painSinceLast && p.at >= at && sum(p.reps) >= sum(lastReps)) p = { ...again(`After ${off} days off: ${kilos ? 'same weights as last time' : 'the same as last time'}.`), mode: p.mode };

  if (kilos && i.lighten !== undefined) {
    const w = Math.min(loads[p.at], pickWorkedOut(gym, 'dumbbell', i.lighten * (1 - LIGHTER_WEEK_OFF), { max: stepDown(loads, i.lighten) }));
    p = { at: rungOf(rungs, { weight: w }), reps: [bottom], mode: 'normal', reason: `Lighter for two weeks because this movement kept hurting: ${fmt(w)} kg.` };
  }
  if (kilos && i.lighterWeek) {
    const w = pickWorkedOut(gym, 'dumbbell', loads[p.at] * (1 - LIGHTER_WEEK_OFF), { max: loads[p.at] });
    n = Math.max(1, Math.ceil(n / 2));
    p = { at: rungOf(rungs, { weight: w }), reps: [bottom], mode: 'normal', reason: `Lighter week: half the sets and about 10 % less, ${fmt(w)} kg.` };
  }
  return build(p, n);
}

// ---- During the session ----

/**
 * After a set: should the rest of this exercise change? While finding a weight, 5+ left → one
 * dumbbell or band up (or 5 more reps with the heaviest), far below the target → one down. During
 * Re-entry, a set with fewer than 2 left makes the next ones one step lighter (rule 6). `more`:
 * there's another set of it today. Without one the plan stays, and the note is about next time.
 */
export function adjustAfterSet(gym: Gym, e: Exercise, p: Prescription, phase: TrainingPhase, set: LoggedSet, more = true): { weight?: number; band?: string; reps?: number; reason: string } | undefined {
  if (set.reserve === undefined || set.kind === 'warmup' || set.kind === 'calibration') return undefined;
  if (p.mode === 'find') {
    const rungs = ladder(gym, e);
    const a = afterFindSet(rungs, p.base, p.reserve, set, more);
    if (!a) return undefined;
    return more ? { weight: rungs[a.at].weight, band: rungs[a.at].band, reps: a.reps, reason: a.reason } : { reason: a.reason };
  }
  if (!more || !weighted(e) || set.weight === undefined) return undefined;
  const loads = loadsFor(gym, e.load === 'barbell' ? 'barbell' : 'dumbbell');
  if (phase.type === 'reentry' && set.reserve < REENTRY_MIN_RESERVE) {
    const w = stepDown(loads, set.weight);
    if (w < set.weight) return { weight: w, reason: `That was hard: next set a bit lighter, ${fmt(w)} kg.` };
  }
  return undefined;
}

/** Readiness low (§5.6): one set fewer, taken from the end (a lighter set before the heavy one). */
export function oneSetFewer(p: Prescription): Prescription {
  const work = p.sets.filter((s) => s.kind !== 'warmup');
  if (work.length <= 1 || p.mode === 'calibrate') return p;
  const idx = p.sets.length - 1;
  const sets = p.sets.slice(0, idx);
  const lastWork = sets[sets.length - 1];
  if (lastWork && lastWork.kind !== 'warmup') sets[sets.length - 1] = { ...lastWork, ask: true };
  return { ...p, sets, workSets: p.workSets - 1 };
}
