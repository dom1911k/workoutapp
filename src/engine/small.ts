import { lostAt, type EasyStep } from './easy';
import { bandsByLevel } from './gym';
import { kg, loadsFor } from './plates';
import { CALIBRATION_MANY, EASY_SMALL, EASY_STEPS, SECONDS_STEP, SMALL } from './tuning';
import type { BackTo, Exercise, ExerciseHistory, Gym, LoggedSet } from './types';

/**
 * §5.3, §5.4 dumbbells, bands and bodyweight (30 December 2026): light weights and many reps. The
 * last answer to "how many more could you have done?" decides what comes next time. Everything
 * here works on a ladder of what's in the gym, lightest first: 2, 4 … 12 kg, or the bands. An
 * exercise with nothing to add is a ladder with one rung.
 */

export interface Rung {
  weight?: number;
  band?: string;
  /** "10 kg", "the red band"; empty for bodyweight. */
  words: string;
}

/**
 * Every exercise except barbell lifts, whatever its role that day. Dumbbells in a heavy slot (say,
 * because the bench press hurts) were an exception until 30 December 2026: they got 4–6 reps and
 * never became hard, the simulation showed.
 */
export const isSmall = (e: Exercise) => e.load !== 'barbell';

/** What can be taken for this exercise, from the easiest to the hardest. Less help is harder. */
export function ladder(gym: Gym, e: Exercise): Rung[] {
  if (e.load === 'dumbbell') return loadsFor(gym, 'dumbbell').map((w) => ({ weight: w, words: `${kg(w)} kg` }));
  if (e.load === 'band' || e.load === 'assisted') {
    const bands = bandsByLevel(gym).map((b) => ({ band: b.id, words: `the ${b.name.toLowerCase()} band` }));
    return e.load === 'assisted' ? bands.reverse() : bands;
  }
  return [{ words: '' }];
}

/** Where on the ladder a set was. A dumbbell that isn't there any more counts as the next lighter one. */
export function rungOf(rungs: Rung[], s: { weight?: number; band?: string } | undefined): number {
  if (!s) return 0;
  if (s.band !== undefined) return Math.max(0, rungs.findIndex((r) => r.band === s.band));
  if (s.weight === undefined) return 0;
  let at = 0;
  rungs.forEach((r, i) => r.weight !== undefined && r.weight <= s.weight! + 0.001 && (at = i));
  return at;
}

/** The estimated max formula without its limit of 12 reps: only used to compare two dumbbells. */
const strengthOf = (w: number, reps: number, left: number) => w * (1 + (reps + left) / 30);
const repsWith = (max: number, w: number) => 30 * (max / w - 1);

/** Reps with another dumbbell for the same effort as this set, or with `want` left. */
export const sameEffort = (w: number, reps: number, left: number, other: number, want = left) => Math.floor(repsWith(strengthOf(w, reps, left), other) - want + 0.001);

export interface SmallPlan {
  at: number;
  /** One number per set. */
  reps: number[];
  mode: 'normal' | 'find';
  reason: string;
}

export interface SmallInput {
  rungs: Rung[];
  /** Same role, newest first, without lighter weeks. */
  history: ExerciseHistory[];
  sets: number;
  /** A band that helps (pull-ups): on the lightest one, the next step is without it. */
  assisted?: boolean;
  /** Today's rep range and target reserve. */
  range: [number, number];
  reserve: [number, number];
  seconds?: boolean;
  /** For the end screen: the reason is about next time. */
  ahead?: boolean;
}

/** How the reasons say it: before a workout, or on the end screen of the one they're about. */
export const tense = (ahead?: boolean) => ({
  today: ahead ? 'next time' : 'today',
  lastTime: ahead ? '' : ' last time',
  sameWeight: ahead ? 'The same weight again' : 'Same weight as last time',
  same: ahead ? 'The same again' : 'The same as last time',
  thisTime: ahead ? 'then' : 'this time',
});

export const workSets = (h: ExerciseHistory): LoggedSet[] => h.sets.filter((s) => s.kind !== 'warmup');
const final = (h: ExerciseHistory) => workSets(h).at(-1);

/**
 * How many sessions ago something heavier than this was too much (fewer reps than the range);
 * undefined if it never was. 0 = last time.
 */
function tooMuchAgo(history: ExerciseHistory[], rungs: Rung[], at: number): number | undefined {
  const k = history.findIndex((h) => workSets(h).some((s) => rungOf(rungs, s) > at && s.reps < h.reps[0]));
  return k < 0 ? undefined : k;
}

/** Still finding the weight: no session has ended with fewer than 5 left yet, and the next one up hasn't been too much. */
export const stillFinding = (history: ExerciseHistory[], rungs: Rung[]) =>
  rungs.length > 1 && history.every((h) => (final(h)?.reserve ?? 5) >= 5) && tooMuchAgo(history, rungs, rungOf(rungs, history[0] && final(history[0]))) === undefined;

/**
 * Reps per set for next time, from what was done; sets that weren't done take the last one's, and
 * so do sets that were only on the way there (5 or more left).
 */
function repsFrom(h: ExerciseHistory, rungs: Rung[], n: number): number[] {
  const sets = workSets(h);
  const at = rungOf(rungs, sets.at(-1));
  // Sets with another weight say nothing about this one's reps.
  const mine = sets.filter((s) => rungOf(rungs, s) === at).map((s) => ((s.reserve ?? 0) >= 5 ? Math.max(s.reps, sets.at(-1)!.reps) : s.reps));
  return Array.from({ length: n }, (_, i) => mine[i] ?? mine[mine.length - 1]);
}

const more = (n: number, unit: string) => (n === 1 ? `one more ${unit === 'reps' ? 'rep' : 'second'}` : `${n} more ${unit}`);

/** The next session after a normal one: no pain, no break, not a lighter week (§5.4 has its own rules for those). */
export function nextSmall(i: SmallInput): SmallPlan {
  const { rungs, history, sets: n, range } = i;
  const last = history[0];
  const [bottom] = range;
  const step = i.seconds ? SECONDS_STEP : 1;
  const unit = i.seconds ? 'seconds' : 'reps';
  const most = Math.max(i.seconds ? SMALL.maxSeconds : SMALL.maxReps, range[1]);
  const done = workSets(last);
  const end = done.at(-1)!;
  const at = rungOf(rungs, end);
  const here = rungs[at];
  const up = rungs[at + 1];
  const left = end.reserve;
  const reps = repsFrom(last, rungs, n);
  const all = (r: number) => Array<number>(n).fill(r);
  const plan = (o: Partial<SmallPlan> & { reason: string }): SmallPlan => ({ at, reps, mode: 'normal', ...o });
  const newRange = (last.base ?? last.reps)[1] !== range[1];
  const withIt = here.words ? ` with ${here.words}` : '';
  const say = tense(i.ahead);

  // Too heavy: straight to the lighter one, for the reps that take the same effort.
  const low = done.filter((s) => rungOf(rungs, s) === at && s.reps < last.reps[0]);
  if (low.length) {
    const down = rungs[at - 1];
    if (!down) return plan({ reps: reps.map((r) => Math.max(r, 1)), reason: `Fewer ${unit} than the range${say.lastTime}. The same again${here.words ? `, ${here.words}` : ''}.` });
    if (down.weight === undefined || here.weight === undefined || i.seconds) {
      // No formula for these: the reps I did with it before, or the middle of the range.
      const before = history.find((h) => rungOf(rungs, final(h)) === at - 1);
      const r = clamp(before ? final(before)!.reps : Math.round((bottom + range[1]) / 2 / step) * step, bottom, most);
      return plan({ at: at - 1, reps: all(r), reason: `${cap(here.words)} was a bit too much, so ${down.words} for ${r} ${unit}.` });
    }
    const r = clamp(sameEffort(here.weight, end.reps, left ?? 0, down.weight, i.reserve[0] > SMALL.reserve[1] ? i.reserve[0] : undefined), bottom, most);
    return plan({ at: at - 1, reps: all(r), reason: `${here.words} was a bit too much, so ${down.words} for ${r} reps.` });
  }

  // Finding goes on until a session ends with fewer than 5 left.
  if (stillFinding(history, rungs)) {
    if (left === undefined) return plan({ mode: 'find', reason: `Still finding your weight: ${here.words} again, and ${say.thisTime} say how many more you had.` });
    if (up) return plan({ at: at + 1, reps: all(bottom), mode: 'find', reason: `Still finding your weight: 5 or more left with ${here.words}, so ${up.words} ${say.today}.` });
    if (end.reps < most) {
      const r = Math.min(most, end.reps + SMALL.atHeaviest * step);
      return plan({ reps: all(r), mode: 'find', reason: `5 or more left with ${here.words}, the heaviest you have, so ${r} ${unit} ${say.today}.` });
    }
  }

  if (left === undefined) return plan({ reason: `${say.same}${withIt}.` });
  if (i.assisted && !up && left >= SMALL.nextBandReserve && reps.every((r) => r >= range[1])) return plan({ reason: 'Top of the range on the lightest band: you may be ready to try it without one.' });

  // The next dumbbell or band.
  const full = reps.every((r) => r >= most);
  // The next one up was too much not long ago: it gets another try later, and only from the very top.
  const ago = tooMuchAgo(history, rungs, at);
  const wait = ago !== undefined && ago < SMALL.tryAgainAfter;
  const reached = up && wait && (left ?? 0) >= 2 ? `${most} ${unit}${withIt}. ${cap(up.words)} was too much not long ago, so a little longer with this.` : `${most} ${unit}${withIt}: that’s as far as it goes. The same again.`;
  if (up && here.weight !== undefined && up.weight !== undefined && !i.seconds) {
    const could = repsWith(strengthOf(here.weight, end.reps, left), up.weight);
    const easyEnough = Math.max(SMALL.next.reserve, (i.reserve[0] + i.reserve[1]) / 2);
    if (could >= SMALL.next.reps + easyEnough || (full && !wait && (could >= bottom || left >= 5)))
      return plan({ at: at + 1, reps: all(bottom), reason: `${end.reps} reps${withIt} and ${leftWords(left)}, so ${up.words} for ${bottom} ${say.today}.` });
  } else if (up && !newRange && !wait && left >= SMALL.nextBandReserve && reps.every((r) => r >= (ago === undefined ? range[1] : most))) {
    return plan({ at: at + 1, reps: all(bottom), reason: `${ago === undefined ? 'Top of the range' : `${most} ${unit}`}${withIt}, so ${up.words} for ${bottom} ${unit} ${say.today}.` });
  }

  // The table: the last answer decides.
  const add = (k: number) => reps.map((r) => clamp(r + k * step, Math.min(bottom, r + left), most));
  if (left >= 5) {
    // The next one up was just too much: until it gets another try, this is the heaviest I can use.
    const k = i.seconds || (up && !wait) ? SMALL.more.easy : SMALL.atHeaviest;
    const why = up && wait && !i.seconds ? `5 or more left, and ${up.words} was too much` : '5 or more left';
    return full ? plan({ reason: reached }) : plan({ reps: add(k), reason: `${why}, so ${more(k * step, unit)} in every set.` });
  }
  if (left >= 3) return full ? plan({ reason: reached }) : plan({ reps: add(SMALL.more.some), reason: `${left} left, so ${more(step, unit)} in every set.` });
  if (left === 2) {
    if (full) return plan({ reason: reached });
    const next = add(0);
    const k = next.indexOf(Math.min(...next));
    next[k] = Math.min(most, next[k] + step);
    return plan({ reps: next, reason: `2 left, so ${more(step, unit)} in one set.` });
  }
  if (left === 1) return plan({ reps: add(0), reason: `1 left is right where it should be. The same again.` });
  const fewer = add(-1);
  return plan({ reps: fewer, reason: fewer.some((r, k) => r < reps[k]) ? `Nothing left${say.lastTime}, so ${i.seconds ? `${step} seconds` : 'one rep'} fewer in every set.` : `Nothing left${say.lastTime}, so the same again.` });
}

export const leftWords = (left: number) => (left >= 5 ? '5 or more left' : `${left} left`);
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

/** First time in this role, but done in another one: the heaviest dumbbell that still gives the range. */
export function fromMax(rungs: Rung[], max: number, range: [number, number], reserve: number): { at: number; reps: number } {
  let at = 0;
  rungs.forEach((r, k) => r.weight !== undefined && repsWith(max, r.weight) - reserve >= range[0] && (at = k));
  return { at, reps: clamp(Math.floor(repsWith(max, rungs[at].weight ?? 1) - reserve), range[0], SMALL.maxReps) };
}

/**
 * After a set while finding a weight: what the next set changes to, or, when there is no next set,
 * what happens next time. `again`: nothing changes and the weight is found.
 */
export function afterFindSet(rungs: Rung[], range: [number, number], reserve: [number, number], set: LoggedSet, more: boolean): { at: number; reps: number; reason: string } | undefined {
  const at = rungOf(rungs, set);
  const here = rungs[at];
  if (set.reserve === undefined) return undefined;
  if (set.reserve >= 5) {
    const up = rungs[at + 1];
    if (up) return { at: at + 1, reps: range[0], reason: more ? `5 or more left: next set with ${up.words}.` : `5 or more left: next time ${up.words}.` };
    const r = Math.min(SMALL.maxReps, set.reps + SMALL.atHeaviest);
    if (r === set.reps) return undefined;
    return { at, reps: r, reason: more ? `5 or more left: next set ${r} reps.` : `5 or more left: next time ${r} reps.` };
  }
  const down = rungs[at - 1];
  const tooMuch = set.reps < range[0] || set.reserve <= reserve[0] - 2;
  if (!tooMuch || !down) return undefined;
  if (!more) return set.reps < range[0] ? { at, reps: set.reps, reason: `A bit too much: next time ${down.words}.` } : undefined;
  const r = down.weight !== undefined && here.weight !== undefined ? clamp(sameEffort(here.weight, set.reps, set.reserve, down.weight, reserve[0]), range[0], range[1]) : range[0];
  return { at: at - 1, reps: r, reason: `That was hard: next set with ${down.words}.` };
}

// ---- The easy weeks after a break (§5.4, 31 December 2026) ----

export interface EasySmallInput {
  rungs: Rung[];
  step: EasyStep;
  sets: number;
  range: [number, number];
  seconds?: boolean;
  /** Where to start when it was never done. */
  start: number;
  /** The last session, any role. */
  last?: ExerciseHistory;
  /** That was before the break. */
  broke: boolean;
  /** How many days ago. */
  days: number;
  painSinceLast?: boolean;
}

/**
 * Light weights in an easy week: lighter than before the break, or with fewer reps where nothing
 * lighter can be taken. Never done before: the first weight in step 1, and looking for the right
 * one from step 2 on.
 */
export function easySmall(i: EasySmallInput): SmallPlan & { back?: BackTo } {
  const { rungs, step, sets: n, range, last } = i;
  const s = EASY_STEPS[step];
  const [bottom, top] = range;
  const unit = i.seconds ? 'seconds' : 'reps';
  const grid = (r: number) => (i.seconds ? Math.max(SECONDS_STEP * 2, Math.round(r / SECONDS_STEP) * SECONDS_STEP) : Math.max(EASY_SMALL.minReps, Math.round(r)));
  const all = (r: number) => Array<number>(n).fill(r);
  const what = (at: number, r: number) => (rungs[at].words ? `${rungs[at].words}, ${r} ${unit}` : `${r} ${unit}`);
  if (!last) {
    // Bodyweight has nothing lighter to begin with: fewer reps instead.
    const r = rungs.length === 1 ? grid(bottom * (1 - s.off)) : bottom;
    return { at: i.start, reps: all(r), mode: 'find', reason: `First time, easy on purpose: ${what(i.start, r)}. Stop early if it gets hard.` };
  }
  const end = final(last)!;
  const lastAt = rungOf(rungs, end);
  const left = end.reserve;
  const lastStep = last.easy;
  const kilos = rungs[0].weight !== undefined;
  const tooHard = !i.broke && lastStep !== undefined && ((left !== undefined && left < EASY_STEPS[lastStep].ease) || end.reps < last.reps[0]);
  const easier = (): SmallPlan => {
    const at = kilos ? Math.max(0, lastAt - 1) : lastAt;
    const r = at < lastAt ? bottom : grid(end.reps - (i.seconds ? SECONDS_STEP : EASY_SMALL.fewer));
    return { at, reps: all(r), mode: 'normal', reason: `That was harder than an easy week should be: ${what(at, r)}.` };
  };
  const again = (): SmallPlan => ({ at: lastAt, reps: all(end.reps), mode: last.back ? 'normal' : 'find', reason: `Easy on purpose, so the same again: ${what(lastAt, end.reps)}.` });
  if (tooHard) return { ...easier(), back: last.back };
  if (!i.broke && (lastStep === step || i.painSinceLast)) return { ...again(), back: last.back };

  const before: BackTo | undefined = !i.broke
    ? last.back
    : last.back && (last.back.kg > (end.weight ?? 0) || (!kilos && (last.back.reps ?? 0) > end.reps))
    ? { ...last.back, days: Math.max(last.back.days ?? 0, i.days) }
    : { kg: end.weight ?? 0, base: last.base ?? last.reps, reps: end.reps, left, ...(end.band !== undefined && { band: end.band }), days: i.days };

  if (!before) {
    // Never done before the break: on from the last set.
    const next = afterEasySet(rungs, range, i.seconds, end, step);
    if (next) return { at: next.at, reps: all(next.reps), mode: 'find', reason: `10 or more left last time, so ${what(next.at, next.reps)}.` };
    return again();
  }

  const lost = lostAt(before.days ?? 0, step);
  // What the last set before the break says I could do, without the strength lost since.
  const could = (before.reps ?? bottom) + (before.left ?? EASY_SMALL.leftUnknown);
  let at: number;
  let r: number;
  if (kilos) {
    let max = strengthOf(before.kg, could, 0) * (1 - lost);
    // An easy week that wasn't that easy says more than the days do.
    if (!i.broke && left !== undefined && left < 5 && end.weight !== undefined) max = Math.min(max, strengthOf(end.weight, end.reps, left));
    const fits = (w: number) => repsWith(max, w) - s.left;
    at = 0;
    rungs.forEach((x, k) => x.weight! <= before.kg * (1 - s.off) + 0.001 && fits(x.weight!) >= bottom && (at = k));
    if (!i.broke) at = Math.max(at, lastAt);
    const w = rungs[at].weight!;
    // Nothing lighter to take: fewer reps instead.
    const share = w > before.kg * (1 - s.off) + 0.001 ? (before.reps ?? bottom) * (1 - s.off) : step === 1 ? bottom : top;
    r = grid(Math.min(share, Math.floor(fits(w))));
    if (!i.broke && at === lastAt) r = Math.max(r, end.reps);
  } else {
    at = before.band !== undefined ? rungOf(rungs, { band: before.band }) : 0;
    const now = i.seconds ? Infinity : Math.floor(could - lost * (30 + could)) - s.left;
    r = Math.min((before.reps ?? bottom) * (1 - s.off), now);
    // A band easier in the first week, and for as long as the old one leaves too few reps.
    if (at > 0 && (step === 1 || r < bottom)) {
      at -= 1;
      r = step === 1 ? bottom : Math.max(bottom, Math.min(top, before.reps ?? bottom));
    }
    r = grid(r);
    if (!i.broke && at === lastAt) r = Math.max(r, end.reps);
  }
  const was = `Before${i.broke ? '' : ' the break'}, it was ${kilos ? `${kg(before.kg)} kg` : `${before.reps} ${unit}`}.`;
  return { at, reps: all(r), mode: 'normal', reason: `${i.broke ? `${i.days} days off, so easy at first` : step === 2 ? 'Building up' : 'Almost back to normal'}: ${what(at, r)}. ${was}`, back: before };
}

/**
 * While finding a weight in the easy weeks, from step 2 on. After "10+": more reps with the same
 * one, or the next dumbbell if this set shows that I can. From step 3 on also with fewer reps, once
 * there are no more to add: from 4 to 6 kg is a big step. 5–9 is enough for the week. The next band
 * waits until the easy weeks are over: nothing says how much heavier it is.
 */
export function afterEasySet(rungs: Rung[], range: [number, number], seconds: boolean | undefined, set: LoggedSet, step: EasyStep): { at: number; reps: number } | undefined {
  if (step === 1 || (set.reserve ?? 0) < CALIBRATION_MANY) return undefined;
  const at = rungOf(rungs, set);
  const [here, up] = [rungs[at], rungs[at + 1]];
  if (!seconds && here.weight !== undefined && up?.weight !== undefined) {
    const sure = sameEffort(here.weight, set.reps, CALIBRATION_MANY, up.weight, step === 2 ? EASY_STEPS[2].ease : 0);
    if (sure >= range[0] || (step > 2 && set.reps >= range[1] && sure >= EASY_SMALL.nextFrom)) return { at: at + 1, reps: Math.min(range[0], sure) };
  }
  const reps = Math.min(range[1], set.reps + SMALL.more.easy * (seconds ? SECONDS_STEP : 1));
  return reps > set.reps ? { at, reps } : undefined;
}

/** §5.4 every set at 25 with 2 or more left, and nothing heavier to take: "12 kg is getting light for this one". */
export function gettingLight(gym: Gym, e: Exercise, h: ExerciseHistory): boolean {
  if (e.seconds) return false;
  const rungs = ladder(gym, e);
  const sets = workSets(h);
  if (!sets.length || !rungs.length || rungOf(rungs, sets.at(-1)) < rungs.length - 1) return false;
  return sets.every((s) => s.reps >= SMALL.maxReps) && (sets.at(-1)!.reserve ?? 0) >= SMALL.lightReserve;
}

/** §5.4 couldn't I have done about 10 in one go? Only from my own answers, and "5 or more left" isn't too hard. */
export function tooHard(h: ExerciseHistory): boolean {
  const said = workSets(h).filter((s) => s.reserve !== undefined && s.reps > 0);
  return said.length > 0 && said.every((s) => s.reserve! < 5 && s.reps + s.reserve! < SMALL.easierBelow);
}
