import { isSnack, loggedMeals, openMeals, openSnack, type Anchor, type Entry } from './food';
import { ASK_YESTERDAY_MEALS, EAT_GAP, WEIGH_IN_UNTIL_HOUR } from './tuning';

/**
 * §10.1 what Today shows: one thing, and the rest of the day quietly below it. It goes by what
 * I've done, my order and what I tapped, not by the clock. The only clock time left is the
 * weigh-in's: a weight from the afternoon doesn't compare with one from the morning.
 */

/** A meal goes by its own id. These are the other things of a day. */
export const WEIGH = 'weigh';
export const TRAIN = 'train';
export const REVIEW = 'review';
/** Yesterday's missing meal (§6.2). */
export const YESTERDAY = 'missing';
/** A photo to fill in: this and the entry's id. */
export const PHOTO = 'fill-';

/** What I tapped on Today. Kept for the day, on this device. */
export interface Taps {
  day: string;
  /** Tapped in the list: it's the one thing until it's done or I move it. */
  first?: string;
  /** Moved down with "Later", the first one first. */
  later: string[];
  /** "Not today", for the weigh-in. (The workout's is `restDay`, which the laptop hears about.) */
  away: string[];
  /** A long gap doesn't bring food up before this moment. */
  gapRest?: number;
}

export const noTaps = (day: string): Taps => ({ day, later: [], away: [] });
/** Yesterday's taps are forgotten when the app's day turns, at 04:00. */
export const tapsOn = (day: string, t: Taps | undefined): Taps => (t?.day === day ? t : noTaps(day));

const resting = (now: number) => now + EAT_GAP.restMin * 60_000;

/** A row tapped: it comes up, and a long gap leaves it there for a while. */
export const pullUp = (t: Taps, id: string, now: number): Taps => ({ ...t, first: id, later: t.later.filter((x) => x !== id), away: t.away.filter((x) => x !== id), gapRest: resting(now) });
/** "Later": to the end of the list. For a meal, a long gap doesn't bring it straight back. */
export const moveDown = (t: Taps, id: string, now: number, meal: boolean): Taps => ({ ...t, first: undefined, later: [...t.later.filter((x) => x !== id), id], ...(meal ? { gapRest: resting(now) } : {}) });
/** "Not today" for the weigh-in. */
export const putAway = (t: Taps, id: string): Taps => ({ ...t, first: t.first === id ? undefined : t.first, away: [...t.away, id] });

export interface Doing {
  /** Now, in ms, and as minutes of the app's day: 04:00 is 240, 01:00 the next morning 1500. */
  now: number;
  minute: number;
  /** The question after 5 or more days without an entry, a pause, or a workout that's open. */
  takeover?: 'gap' | 'pause' | 'workout';
  /** My meals, in my order. */
  anchors: Anchor[];
  /** The weigh-in comes after this many meals. */
  weighAfter: number;
  /** Today's entries. */
  entries: Entry[];
  weighed: boolean;
  /** `rest`: the week's workouts are done. `none`: trained today, "Not today", or switched off. */
  workout: 'open' | 'rest' | 'none';
  tracking: 'full' | 'light' | 'off';
  /** It's the review day (or the day after) and the review isn't done. */
  review: boolean;
  /** The open meals would have to be bigger than normal, or something is left after the last one. */
  room: boolean;
  /** Yesterday has a main meal without an answer (§6.2). */
  yesterday?: boolean;
  /** Not part of the day itself: a photo to fill in, the end of a phase, and so on. */
  extras: string[];
  /** Hours without food until food leads. */
  gapH: number;
  /** §6.7 the day after "were you away?": one thing, no backlog. */
  afterGap?: boolean;
  taps: Taps;
}

export type Why = 'takeover' | 'tapped' | 'review' | 'gap' | 'order' | 'done';

export interface Now {
  /** The one thing. Nothing: "That's it for today". */
  one?: string;
  why: Why;
  /** "Also today", in order. */
  rows: string[];
  /** What can lead by itself, the first one first. */
  line: string[];
  /** "Later" would bring something else up, or let a long gap rest. */
  later: boolean;
  /** Only with nothing left to lead: there's room for this snack, offered in the card itself. */
  snack?: string;
  /** Only with nothing left to lead: these fold into one line, "2 small things for later". */
  small: string[];
}

/** The last food of the day so far. A photo not filled in yet was eaten too. */
export const lastAte = (entries: Entry[]): Entry | undefined =>
  entries.filter((e) => e.kind === 'food' && !e.planned).reduce<Entry | undefined>((last, e) => (!last || e.at > last.at ? e : last), undefined);

/** The day's things in my order: the weigh-in and the meals as I put them, the workout before the last main meal. */
export function dayOrder(anchors: Anchor[], weighAfter: number): string[] {
  const meals = anchors.filter((a) => !isSnack(a));
  const last = meals.map((a) => a.main).lastIndexOf(true);
  const out = meals.map((a) => a.id);
  out.splice(last < 0 ? out.length : last, 0, TRAIN);
  // Counted in meals: the workout isn't one.
  const before = meals.slice(0, Math.max(0, weighAfter)).pop();
  out.splice(before ? out.indexOf(before.id) + 1 : 0, 0, WEIGH);
  return out;
}

/** The open meals as they come up on Today: what I tapped first, what I moved down last. */
export function mealLine(anchors: Anchor[], entries: Entry[], taps: Taps): Anchor[] {
  const logged = loggedMeals(entries);
  const snack = openSnack(anchors, logged);
  const open = [...openMeals(anchors, logged), ...(snack && taps.first === snack.id ? [snack] : [])];
  const rank = (a: Anchor) => (a.id === taps.first ? -1 : taps.later.indexOf(a.id) + 1);
  return open.sort((a, b) => rank(a) - rank(b));
}

/**
 * My last meal is behind me: the last main one is eaten, or every main one is logged or skipped.
 * By what I've logged, not by the clock. Skipping dinner in the morning isn't the end of the day.
 */
export function mealsOver(anchors: Anchor[], entries: Entry[]): boolean {
  const main = anchors.filter((a) => a.main);
  const last = main[main.length - 1];
  const logged = loggedMeals(entries);
  return !!last && (entries.some((e) => e.meal === last.id && e.kind === 'food' && !e.planned) || main.every((a) => logged.has(a.id)));
}

export function decide(d: Doing): Now {
  if (d.takeover) return { one: d.takeover, why: 'takeover', rows: [], line: [d.takeover], later: false, small: [] };
  const { taps } = d;
  const logged = loggedMeals(d.entries);
  const ate = lastAte(d.entries);
  const meals = d.tracking === 'off' ? [] : openMeals(d.anchors, logged);
  const snack = d.tracking === 'off' ? undefined : openSnack(d.anchors, logged);
  const isMeal = (id: string) => meals.some((a) => a.id === id);

  // The weigh-in leaves as soon as I eat. Pulled up before 14:00, it stays until it's done or moved.
  const weigh = !d.weighed && !ate && !taps.away.includes(WEIGH) && (d.minute < WEIGH_IN_UNTIL_HOUR * 60 || taps.first === WEIGH);
  // Without meals there's nothing for the review to wait for.
  const review = d.review && (d.tracking === 'off' || d.entries.some((e) => !e.planned));
  // After my last meal the workout stays in the list, but doesn't lead by itself any more.
  const late = d.workout === 'open' && d.tracking !== 'off' && mealsOver(d.anchors, d.entries);
  const open = [...(review ? [REVIEW] : []), ...dayOrder(d.anchors, d.weighAfter).filter((id) => (id === WEIGH ? weigh : id === TRAIN ? d.workout === 'open' && !late : isMeal(id)))];
  const line = [...open.filter((id) => !taps.later.includes(id)), ...taps.later.filter((id) => open.includes(id))];

  if (d.afterGap) {
    const one = line.find((id) => id === TRAIN && !taps.later.includes(id)) ?? line.find(isMeal) ?? line.find((id) => id === TRAIN);
    return { one, why: one ? 'order' : 'done', rows: late ? [TRAIN] : [], line: one ? [one] : [], later: one === TRAIN && meals.length > 0, small: [] };
  }

  // §6.2 asked while there's still a morning to remember it in: after two main meals it lets go.
  const mains = d.anchors.filter((a) => a.main);
  const ask = !!d.yesterday && mains.filter((a) => logged.has(a.id)).length < Math.min(ASK_YESTERDAY_MEALS, mains.length);
  const snackPlanned = !!snack && d.entries.some((e) => e.planned && e.meal === snack.id);
  const snackRow = snack && (d.room || snackPlanned) ? [snack.id] : [];
  const all = [...(ask ? [YESTERDAY] : []), ...line, ...(late ? [TRAIN] : []), ...snackRow, ...d.extras, ...(d.workout === 'rest' ? [TRAIN] : [])];

  const nextMeal = line.find(isMeal);
  const gap = !!ate && !!nextMeal && meals.some((a) => a.main) && d.now - ate.at >= d.gapH * 3_600_000 && d.now >= (taps.gapRest ?? 0);
  const [one, why]: [string | undefined, Why] =
    taps.first && all.includes(taps.first)
      ? [taps.first, 'tapped']
      : review && !taps.later.includes(REVIEW)
        ? [REVIEW, 'review']
        : gap
          ? [nextMeal, 'gap']
          : line.length
            ? [line[0], 'order']
            : [undefined, 'done'];
  // "That's it for today" has to be true: only what's still open stays a row of its own.
  if (!one) {
    const own = (id: string) => (id === TRAIN && late) || id.startsWith(PHOTO) || (id === snack?.id && snackPlanned);
    return { why, rows: all.filter(own), line, later: false, ...(snack && snackRow.length && !snackPlanned ? { snack: snack.id } : {}), small: all.filter((id) => !own(id) && id !== snack?.id) };
  }
  return {
    one,
    why,
    small: [],
    rows: all.filter((id) => id !== one),
    line: line.includes(one) ? [one, ...line.filter((id) => id !== one)] : line,
    later: (!line.includes(one) || line.length > 1 || why === 'gap'),
  };
}
