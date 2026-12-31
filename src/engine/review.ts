import { addDays, daysBetween } from '../lib/day';
import { fmtChange } from '../lib/num';
import { PHASE_NAMES, weightBand, type Tracking, type CutPace } from './phases';
import { round10 } from './targets';
import { CUT_RATES, KCAL_PER_KG, LIFT_WORD, REVIEW, SIZE_MINUTES } from './tuning';
import type { PhaseType, Size } from './types';

/**
 * §8 the weekly review: four short cards and one suggestion, from the first rule that applies.
 * The app makes big changes here and nowhere else, one per week. Everything it looks at comes
 * in as plain numbers, so every rule can be tested without the app.
 */

export interface ReviewWeek {
  /** Monday of the week. */
  monday: string;
  sessions: number;
  weighIns: number;
  completeDays: number;
  /** Days of the week not on a pause (7 normally). */
  activeDays: number;
  /** Change of the smoothed weight trend over the week, in % of bodyweight. Undefined: too few weigh-ins. */
  trendPct?: number;
  /** Some of the week's weigh-ins fall in the first 7 days after a pause, which aren't judged (§6.7). */
  afterPause?: boolean;
  /** Only this week: averages on complete days. */
  avgKcal?: number;
  avgProtein?: number;
  /** Days with main meals logged (Light tracking). */
  mealDays?: number;
  /** Share of main meals eaten within an hour of their time. */
  regular?: number;
}

export interface LiftWeeks {
  name: string;
  /** Best estimated max per week, oldest first, the review week last. Undefined: not done that week. */
  weeks: (number | undefined)[];
  /** Weeks whose best is only "at least this much" (5 or more left): lower than before says nothing. */
  open?: boolean[];
  /** The most on the bar in each week (31 December 2026): with more than the week before, a lift isn't down. */
  heaviest?: (number | undefined)[];
}

export interface ReviewInput {
  phase: { type: PhaseType; day: number; tracking: Tracking; pace?: CutPace };
  /** §5.4 the week had workouts of an easy week after a break: the lifts aren't compared. */
  easy?: boolean;
  /** Weeks oldest first, the review week last; up to 4. */
  weeks: ReviewWeek[];
  lifts: LiftWeeks[];
  /** Movements with pain of 3 or more, and on how many days in the last 2 weeks. */
  pain: { exerciseId: string; name: string; days: number }[];
  /** Movements already being kept lighter or swapped after rule 1 (not suggested again). */
  lightening?: string[];
  /** The eating-too-little alert (§6.5), if it's on. */
  tooLittle?: { under: number; days: number; snackKcal: number; snackOn: boolean };
  /** Training now, for "make it smaller". */
  size: Size;
  threeDay: boolean;
  /** Rule 3 was accepted: only weeks from this Monday on count for it again. */
  smallerSince?: string;
  /** The main meal most often missing this week, for "the one thing to log more". */
  missingMeal?: { name: string; days: number };
  /** Targets now. */
  target?: { kcal: number; floor: number; protein: number };
  /** What you burn: the value in use, what the data says (§7), and what it said at the weekly
   *  check before, when both checks could learn (rule 9 needs two in a row). */
  burn?: { used: number; learned?: number; before?: number };
  /** The calorie changes of the last 3 weeks (`REVIEW.keepMoveDays`): rule 9 doesn't take them back yet. */
  moved?: number[];
  kg?: number;
}

export type SuggestionKind = 'pain' | 'snack' | 'smaller' | 'log-more' | 'kcal' | 'burn' | 'accessories' | 'full-tracking' | 'none';

export interface Suggestion {
  /** The rule from the §8 table (0: none applied, "Keep going"). */
  rule: number;
  kind: SuggestionKind;
  /** What to do, one or two sentences. */
  text: string;
  /** The reason, one sentence with the numbers behind it. */
  reason: string;
  /** Calories to add to the target (negative: less). */
  kcal?: number;
  exerciseId?: string;
  /** Rule 3: the smaller options. */
  smaller?: ('short' | 'minimum' | 'three-day')[];
  /** Is it a change I can accept? (Rules 4, 5 and 10 just inform.) */
  change: boolean;
}

export interface ReviewCards {
  training: string;
  food: string;
  weight: string;
}

const pct = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(Math.round(x * 100) / 100).toFixed(2)} %`;
const kcal = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)} kcal`;
const fmt = (n: number) => n.toLocaleString('en-GB');

/** Was the trend outside the phase's band in each of the last n weeks? 'low', 'high', or undefined. */
export function outsideBand(type: PhaseType, weeks: ReviewWeek[], n: number): 'low' | 'high' | undefined {
  const band = weightBand(type);
  const last = weeks.slice(-n);
  if (!band || last.length < n || last.some((w) => w.trendPct === undefined)) return undefined;
  if (last.every((w) => w.trendPct! < band[0])) return 'low';
  if (last.every((w) => w.trendPct! > band[1])) return 'high';
  return undefined;
}

/** Really less than the week before, not just another weight and other reps. */
const lower = (a: number, b: number) => b < a * (1 - LIFT_WORD.down);
/** Did week k go down from the one before? With 5 or more left nobody knows what I could have done, and a heavier bar isn't a weaker week: heavier with fewer reps is how the plan goes up. */
const fell = (l: LiftWeeks, k: number) => lower(l.weeks[k - 1]!, l.weeks[k]!) && !l.open?.[k] && !((l.heaviest?.[k] ?? 0) > (l.heaviest?.[k - 1] ?? Infinity));
/** A lift is falling when its best got lower two weeks running (rule 7). */
export function falling(l: LiftWeeks, weeks = REVIEW.liftsFallingWeeks): boolean {
  const n = l.weeks.length;
  if (n < weeks + 1 || l.weeks.slice(-(weeks + 1)).some((x) => x === undefined)) return false;
  for (let k = n - weeks; k < n; k++) if (!fell(l, k)) return false;
  return true;
}
const liftWord = (l: LiftWeeks): 'up' | 'holding' | 'down' | undefined => {
  const [a, b] = l.weeks.slice(-2);
  if (a === undefined || b === undefined) return undefined;
  if (b > a * (1 + LIFT_WORD.up)) return 'up';
  // An easy week isn't a weaker one: with 5 or more left nobody knows what I could have done.
  if (lower(a, b) && l.open?.at(-1)) return undefined;
  return fell(l, l.weeks.length - 1) ? 'down' : 'holding';
};

/** The four cards' text: training, food, weight (the suggestion is the fourth). */
export function reviewCards(i: ReviewInput): ReviewCards {
  const w = i.weeks[i.weeks.length - 1];
  const words = i.lifts.map((l) => ({ name: l.name, word: liftWord(l) })).filter((x) => x.word);
  const group = (k: string) => words.filter((x) => x.word === k).map((x) => x.name);
  const parts = [['up', 'up'], ['holding', 'holding'], ['down', 'down']]
    .map(([k, label]) => (group(k).length ? `${list(group(k))} ${label}` : ''))
    .filter(Boolean);
  const n = `${w.sessions} session${w.sessions === 1 ? '' : 's'} this week`;
  const training = i.easy ? `${n}, easy on purpose. Your lifts aren’t compared yet.` : `${n}.${parts.length ? ` ${cap(parts.join(', '))}.` : ''}`;

  let food: string;
  if (i.phase.tracking === 'off') food = 'Food tracking is off in this phase.';
  else if (i.phase.tracking === 'light')
    food = `Meals logged on ${w.mealDays ?? 0} of ${w.activeDays} days${w.avgProtein !== undefined ? `, about ${w.avgProtein} g protein a day` : ''}.${regularWords(w)}`;
  else if (!w.completeDays) food = `No complete days this week, so no averages. That’s fine.`;
  else food = `About ${fmt(w.avgKcal!)} kcal and ${w.avgProtein} g protein on ${w.completeDays} complete day${w.completeDays === 1 ? '' : 's'}.${regularWords(w)}`;

  let weight: string;
  const band = weightBand(i.phase.type);
  if (w.trendPct === undefined && w.afterPause) weight = `${w.weighIns} weigh-in${w.weighIns === 1 ? '' : 's'} this week. The first week back isn’t judged: a break shifts a lot of water.`;
  else if (w.trendPct === undefined) weight = `${w.weighIns} weigh-in${w.weighIns === 1 ? '' : 's'} this week: not enough to say where the trend is going.`;
  else {
    const kgw = i.kg ? ` (${fmtChange((w.trendPct * i.kg) / 100)} kg)` : '';
    const where = !band ? 'Re-entry doesn’t judge it.' : w.trendPct < band[0] ? 'Below the expected band.' : w.trendPct > band[1] ? 'Above the expected band.' : 'Inside the expected band.';
    weight = `Trend ${pct(w.trendPct)} this week${kgw}. ${where}`;
  }
  return { training, food, weight };
}

const regularWords = (w: ReviewWeek) => (w.regular === undefined ? '' : w.regular >= 0.8 ? ' No long gaps between meals.' : w.regular >= 0.5 ? ' No long gaps on most days.' : ' There were long gaps on most days.');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** §8 the suggestion: the first rule that applies. */
export function suggest(i: ReviewInput): Suggestion {
  const w = i.weeks[i.weeks.length - 1];
  const prev = i.weeks[i.weeks.length - 2];
  const type = i.phase.type;
  const name = PHASE_NAMES[type];
  const none = (rule: number, text: string, reason: string): Suggestion => ({ rule, kind: 'none', text, reason, change: false });

  // 1. Repeated pain in a movement.
  const hurt = [...i.pain].filter((p) => p.days >= REVIEW.painDays && !i.lightening?.includes(p.exerciseId)).sort((a, b) => b.days - a.days)[0];
  if (hurt)
    return {
      rule: 1,
      kind: 'pain',
      exerciseId: hurt.exerciseId,
      text: `Swap ${hurt.name.toLowerCase()} for something easier on that joint for ${REVIEW.adjustWeeks} weeks, or keep it lighter.`,
      reason: `It hurt on ${hurt.days} days in the last two weeks.`,
      change: true,
    };

  // 2. Eating too little.
  if (i.tooLittle && i.phase.tracking === 'full')
    return {
      rule: 2,
      kind: 'snack',
      text: i.tooLittle.snackOn ? 'A bigger snack, or a little more at each meal, would help.' : `A snack of about ${i.tooLittle.snackKcal} kcal would help.`,
      reason: `You’ve been around ${i.tooLittle.under} kcal under for ${i.tooLittle.days} days.`,
      // With the snack switched on already there's nothing to change.
      change: !i.tooLittle.snackOn,
    };

  // 3. Under 3 sessions two weeks in a row: make it smaller. Never "try harder". In an easy week it is smaller already.
  const fresh = !i.smallerSince || (prev && prev.monday >= i.smallerSince);
  if (prev && fresh && !i.easy && w.sessions < REVIEW.fewSessions && prev.sessions < REVIEW.fewSessions && w.activeDays === 7 && prev.activeDays === 7) {
    const smaller: Suggestion['smaller'] = [];
    if (i.size === 'full') smaller.push('short');
    else if (i.size === 'short') smaller.push('minimum');
    if (!i.threeDay) smaller.push('three-day');
    if (smaller.length) {
      const opts = smaller.map((s) => (s === 'short' ? `Short sessions (${SIZE_MINUTES.short[0]}–${SIZE_MINUTES.short[1]} min)` : s === 'minimum' ? `Minimum sessions (${SIZE_MINUTES.minimum[0]}–${SIZE_MINUTES.minimum[1]} min)` : 'the 3-day programme'));
      return {
        rule: 3,
        kind: 'smaller',
        smaller,
        text: `Make it smaller: ${opts.join(', or ')}. Every size fills a square.`,
        reason: `${prev.sessions} and ${w.sessions} sessions in the last two weeks.`,
        change: true,
      };
    }
  }

  // 4. Too little data for this phase's tracking depth: name the one thing to log more.
  const needWeigh = Math.ceil((REVIEW.minWeighIns * w.activeDays) / 7);
  const needComplete = Math.ceil((REVIEW.minCompleteDays * w.activeDays) / 7);
  if (w.weighIns < needWeigh)
    return {
      rule: 4,
      kind: 'log-more',
      text: `The one thing for next week: weigh in on ${REVIEW.minWeighIns} mornings. Nothing else changes.`,
      reason: `${w.weighIns} weigh-in${w.weighIns === 1 ? '' : 's'} this week isn’t enough to see the trend.`,
      change: false,
    };
  if (i.phase.tracking === 'full' && w.completeDays < needComplete) {
    const meal = i.missingMeal;
    return {
      rule: 4,
      kind: 'log-more',
      text: meal
        ? `The one thing for next week: log ${meal.name.toLowerCase()}, or tap “Skipped”. Nothing else changes.`
        : `The one thing for next week: log every main meal on ${REVIEW.minCompleteDays} days. Nothing else changes.`,
      reason: meal
        ? `${w.completeDays} complete day${w.completeDays === 1 ? '' : 's'}; ${meal.name.toLowerCase()} was missing on ${meal.days}.`
        : `${w.completeDays} complete day${w.completeDays === 1 ? '' : 's'} this week; the averages need ${REVIEW.minCompleteDays}.`,
      change: false,
    };
  }

  // 5. The first 2 weeks of a phase: change nothing.
  if (i.phase.day <= REVIEW.firstWeeks * 7)
    return none(5, `Nothing to change: the first two weeks of a ${name} are for settling in.`, `Weight moves a lot with water in the first days of a phase, so it isn’t judged yet.`);

  // 6. Cut: losing faster than 0.75 % a week for 2 weeks.
  const fast = (x?: ReviewWeek) => x?.trendPct !== undefined && x.trendPct < -REVIEW.cutFastPct;
  if (type === 'cut' && fast(w) && fast(prev)) {
    const add = w.trendPct! < -REVIEW.cutVeryFastPct ? REVIEW.cutAdd[1] : REVIEW.cutAdd[0];
    return {
      rule: 6,
      kind: 'kcal',
      kcal: add,
      text: `Eat a little more: ${kcal(add)} a day.`,
      reason: `You lost ${pct(prev!.trendPct!)} and ${pct(w.trendPct!)} in the last two weeks. Faster than 0.75 % a week costs muscle and strength.`,
      change: true,
    };
  }

  // 7. Cut: two or more main lifts falling for 2 weeks.
  const down = i.lifts.filter((l) => falling(l));
  if (type === 'cut' && down.length >= REVIEW.liftsFalling) {
    const also = fast(w);
    return {
      rule: 7,
      kind: 'accessories',
      kcal: also ? REVIEW.liftsFallingAdd : undefined,
      text: also ? `One accessory set fewer per exercise, and ${kcal(REVIEW.liftsFallingAdd)} a day. The main lifts stay as they are.` : `One accessory set fewer per exercise. The main lifts stay as they are.`,
      reason: `${list(down.map((l) => l.name))} dropped two weeks running${also ? `, and weight is falling fast (${pct(w.trendPct!)})` : ''}.`,
      change: true,
    };
  }

  // 8. Light or Off tracking, trend outside the band for 3 weeks.
  const out = outsideBand(type, i.weeks, REVIEW.outsideWeeks);
  if (i.phase.tracking !== 'full' && out)
    return {
      rule: 8,
      kind: 'full-tracking',
      text: `Track everything for ${REVIEW.fullTrackingWeeks} weeks, so the app can see why, instead of guessing a new target.`,
      reason: `The trend was ${out === 'low' ? 'below' : 'above'} the expected band three weeks running.`,
      change: true,
    };

  // 9. Food logged well, and the trend was outside the band for 3 weeks, or the learned value puts the target off by 100+.
  if (i.phase.tracking === 'full' && i.target && i.burn) {
    // Changed 21 December 2026: only when two weekly checks in a row point the same way by more
    // than 100 kcal, and then by the smaller of the two. One noisy week moves nothing.
    const off = i.burn.learned !== undefined ? i.burn.learned - i.burn.used : 0;
    const offBefore = i.burn.before !== undefined ? i.burn.before - i.burn.used : 0;
    const twice = Math.abs(off) > REVIEW.offByKcal && Math.abs(offBefore) > REVIEW.offByKcal && Math.sign(off) === Math.sign(offBefore);
    let move = 0;
    let kind: SuggestionKind = 'kcal';
    let reason = '';
    if (twice) {
      move = Math.sign(off) * Math.min(REVIEW.maxMoveKcal, Math.abs(off), Math.abs(offBefore));
      kind = 'burn';
      reason = `Two weekly checks in a row say you burn about ${fmt(i.burn.learned!)} kcal a day (a week ago ${fmt(i.burn.before!)}), not ${fmt(i.burn.used)}.`;
    } else if (out && i.kg) {
      const band = weightBand(type)!;
      // §6.5 a Cut aims at the pace I chose, everything else at the middle of its band.
      const aim = type === 'cut' ? -100 * CUT_RATES[i.phase.pace ?? 'gentle'] : (band[0] + band[1]) / 2;
      const avg = i.weeks.slice(-REVIEW.outsideWeeks).reduce((s, x) => s + x.trendPct!, 0) / REVIEW.outsideWeeks;
      const gap = ((aim - avg) / 100) * i.kg * KCAL_PER_KG / 7;
      move = Math.sign(gap) * Math.min(REVIEW.maxMoveKcal, Math.max(50, round10(Math.abs(gap))));
      reason = `The trend was ${out === 'low' ? 'below' : 'above'} the expected band three weeks running (${pct(avg)} a week on average).`;
    }
    // 14 days of weigh-ins are noisy (0.22.1), so a change gets 3 weeks before the next one goes the other way.
    if (i.moved?.some((x) => x * move < 0)) move = 0;
    if (move) {
      move = round10(move);
      // Never below the floor.
      if (move < 0 && i.target.kcal + move < i.target.floor) move = Math.min(0, round10(i.target.floor - i.target.kcal));
      if (!move) return none(9, `Nothing to change: your target is already as low as it goes. The ${name} just takes a little longer.`, reason);
      if (move)
        return {
          rule: 9,
          kind,
          kcal: move,
          text: `Move your target by ${kcal(move)}, to about ${fmt(round10(i.target.kcal + move))} kcal a day.`,
          reason,
          change: true,
        };
    }
  }

  // 10. Regular, on trend, lifts rising.
  const band = weightBand(type);
  const onTrend = !band || (w.trendPct !== undefined && w.trendPct >= band[0] && w.trendPct <= band[1]);
  const rising = i.lifts.some((l) => liftWord(l) === 'up') && !i.lifts.some((l) => liftWord(l) === 'down');
  if (w.sessions >= REVIEW.fewSessions && onTrend && rising) return none(10, 'Nothing to change. Regular, on trend, and your lifts are going up.', 'Everything is moving the way this phase says.');
  return none(0, 'Keep going, nothing to change.', 'No rule calls for a change this week.');
}

/** The review's Monday for a review day: the week that's ending. */
export const reviewMonday = (day: string, weekdayIndex: number) => addDays(day, -weekdayIndex);

/**
 * The trend's change over a week, in % of bodyweight per week: from the last trend point before
 * Monday (if it's within a week) to the last one by Sunday. Weigh-ins that aren't judged (the
 * first 7 days after a pause) are left out. Undefined with fewer than 2 weigh-ins that week.
 */
export function weekTrendPct(points: { day: string; trend: number }[], monday: string, skip?: (day: string) => boolean): number | undefined {
  const sunday = addDays(monday, 6);
  const ok = points.filter((p) => !skip?.(p.day));
  const inWeek = ok.filter((p) => p.day >= monday && p.day <= sunday);
  if (inWeek.length < 2) return undefined;
  const before = ok.filter((p) => p.day < monday).pop();
  const a = before && daysBetween(before.day, monday) <= 7 ? before : inWeek[0];
  const b = inWeek[inWeek.length - 1];
  const days = daysBetween(a.day, b.day);
  if (days < 3) return undefined;
  return Math.round((((b.trend - a.trend) / a.trend) * 100 * 7 * 100) / days) / 100;
}
