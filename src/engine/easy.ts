import { BREAK_LOSS, EASY_STEPS, EASY_WEEKS } from './tuning';

/**
 * §5.4 easy weeks after a break (31 December 2026). After a week and a half off or more, the first
 * weeks are easy on purpose: a light first workout protects the muscles for the next ones. Which
 * steps they take depends on the days since the last workout with real weights.
 */

export type EasyStep = 1 | 2 | 3 | 4;

/** How long ago I last trained regularly (§4 step 3). The last three are from before 0.21, still in backups and on a laptop that's behind. */
export type Layoff = 'under10d' | 'd10to20' | 'w3to4' | 'w4to8' | 'over8w' | 'under4w' | 'm2to6' | 'longer';

/** The answers as they're asked, with about how many days each one means. */
export const LAYOFFS: { value: Layoff; label: string; days: number }[] = [
  { value: 'under10d', label: 'Under 10 days ago', days: 5 },
  { value: 'd10to20', label: '10–20 days ago', days: 15 },
  { value: 'w3to4', label: '3–4 weeks ago', days: 24 },
  { value: 'w4to8', label: '4–8 weeks ago', days: 42 },
  { value: 'over8w', label: 'Over 8 weeks ago', days: 90 },
];
const OLD: Partial<Record<Layoff, Layoff>> = { under4w: 'w3to4', m2to6: 'over8w', longer: 'over8w' };
/** An answer from before 0.21 as one of today's. */
export const layoffNow = (l: Layoff): Layoff => OLD[l] ?? l;
export const layoffDays = (l: Layoff): number => LAYOFFS.find((x) => x.value === layoffNow(l))!.days;

/** The easy weeks after this many days without real weights. None under 10 days. */
export function easySteps(days: number): EasyStep[] {
  let steps: readonly EasyStep[] = [];
  for (const g of EASY_WEEKS) if (days >= g.from) steps = g.steps;
  return [...steps];
}

/** The steps of a Re-entry that only knows its length: one from before 0.21, or one I made longer or shorter. */
export function stepsForWeeks(weeks: number): EasyStep[] {
  if (weeks === 1) return [2];
  return Array.from({ length: Math.max(1, weeks) }, (_, k) => Math.min(4, k + 1) as EasyStep);
}

/** The steps of a Re-entry phase, one per week. */
export function stepsOf(p: { steps?: EasyStep[]; weeks?: number }): EasyStep[] {
  const steps = p.steps?.length ? p.steps : stepsForWeeks(p.weeks ?? 3);
  const n = p.weeks ?? steps.length;
  return Array.from({ length: Math.max(1, n) }, (_, k) => steps[Math.min(k, steps.length - 1)]);
}

/** Stopped again in the middle: the table starts over, and steps I hadn't got to yet still come. */
export function startOver(days: number, open: EasyStep[]): EasyStep[] {
  const table = easySteps(days);
  return table.length ? ([...new Set([...table, ...open])].sort() as EasyStep[]) : open;
}

/** "One more easy week": this week's step once more, then on as before. */
export function onceMore(steps: EasyStep[], week: number): EasyStep[] {
  const at = Math.min(week, steps.length);
  return [...steps.slice(0, at), steps[at - 1], ...steps.slice(at)];
}

/** What's different this week, after "Easy week 1 of 3." */
export const STEP_WORDS: Record<EasyStep, string> = {
  1: 'Half the sets, on purpose.',
  2: 'Fewer sets than usual, on purpose.',
  3: 'Almost normal, a little lighter.',
  4: 'Nearly normal, with a bit left in every set.',
};

/** "3 easy weeks", "1 easy week", "no easy weeks". */
export const weeksWords = (n: number) => (n === 0 ? 'no easy weeks' : `${n} easy ${n === 1 ? 'week' : 'weeks'}`);

/** How much of the strength from before a break of this many days isn't there in this step. */
export function lostAt(days: number, step: EasyStep): number {
  const weeks = Math.max(0, days - BREAK_LOSS.afterDays) / 7;
  return Math.min(BREAK_LOSS.most, weeks * BREAK_LOSS.perWeek) * EASY_STEPS[step].lost;
}
