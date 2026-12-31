import type { Area } from '../engine/pain';
import { dayStatus, gapShare, isSnack, type Anchor, type Entry } from '../engine/food';
import { endMove, learnMaintenance, learnNote, type LearnInput, type LearnResult } from '../engine/maintenance';
import { lastSwitch, notJudged, pauseOn, type Pause } from '../engine/phases';
import { plateNews } from '../engine/plates';
import { reviewCards, suggest, weekTrendPct, type ReviewCards, type ReviewInput, type ReviewWeek, type Suggestion } from '../engine/review';
import { weekBest } from '../engine/strength';
import { burnOf, round10, snackKcal } from '../engine/targets';
import { AFTER_PAUSE_NOT_JUDGED_DAYS, LEARN, REVIEW, REVIEW_DAY, REVIEW_OFFER_DAYS } from '../engine/tuning';
import { trend } from '../engine/weight';
import { addDays, dayKey, daysBetween } from './day';
import { db, getMeta, newId, setMeta } from './db';
import { addSnack, anchors as getAnchors } from './food';
import { steer, updatePhase } from './phases';
import type { SessionRow } from './session';
import { answerTooLittle, bodyNow, burnAdjust, ensureDayTargets, logChange, retarget, tooLittleNow } from './targets';
import { activeGym, doneSessions, exerciseById, getSettings, painStops, saveSettings, toHistory } from './training';

/**
 * §8 the weekly review and §7 the learned "what you burn" on the phone. The rules are in
 * engine/review.ts and engine/maintenance.ts; this file gathers the numbers they look at and
 * carries out the answer.
 */

/** The review day, 0 = Monday … 6 = Sunday (§8: Sunday by default, my choice). */
export const reviewDay = () => getMeta<number>('reviewDay', REVIEW_DAY);
export const setReviewDay = (d: number) => setMeta('reviewDay', d);

export interface Learned {
  /** The estimate after the last weekly update. */
  value?: number;
  /** The day it was last worked out. */
  at?: string;
  result?: LearnResult;
  /** The value at the weekly check before, when both checks could learn (§8 rule 9 needs two in a row). */
  before?: number;
}
export const learnedBurn = () => getMeta<Learned | null>('learned', null);

/** Review rule 1, "lighter": this movement stays about 10 % under this weight until then. */
export interface Lighten {
  exerciseId: string;
  kg: number;
  until: string;
}
export const lightenList = async (today = dayKey()) => (await getMeta<Lighten[]>('lighten', [])).filter((l) => today < l.until);

export interface ReviewRow {
  id: string;
  /** First day of the reviewed week. */
  week: string;
  day: string;
  at: number;
  cards: ReviewCards;
  suggestion: Suggestion;
  /** The numbers behind it (§8: keep a log). */
  numbers: { weeks: ReviewWeek[]; learned?: number; used?: number };
  answer?: 'accepted' | 'adjusted' | 'declined' | 'seen';
  /** What was chosen: a size, an amount, "swap". */
  choice?: string;
  helped?: string;
}

export const reviews = async () => ((await db.reviews.toArray()) as unknown as ReviewRow[]).sort((a, b) => b.at - a.at);

/** This week's review day, and the first day of the week it looks back on. */
export async function reviewWindow(today = dayKey()) {
  const rd = await reviewDay();
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const day = addDays(today, -((weekday - rd + 7) % 7));
  return { day, first: addDays(day, -6) };
}

/**
 * Is the review due on Today (§10.1)? On the review day, where it waits for the first meal, and all
 * of the next day; then it waits a week (§8: "a skipped review has no consequences"). Never on a
 * pause.
 */
export async function reviewDue(now = Date.now()): Promise<{ first: string; day: string } | undefined> {
  const today = dayKey(now);
  const st = await steer(today);
  if (!st.now || st.now.paused) return undefined;
  const w = await reviewWindow(today);
  const since = daysBetween(w.day, today);
  if (since >= REVIEW_OFFER_DAYS) return undefined;
  if (await db.reviews.where('week').equals(w.first).count()) return undefined;
  if ((await getMeta<string | null>('reviewSkipped', null)) === today) return undefined;
  // The first week of the app: nothing to look back on yet.
  if (!(await db.weighIns.count()) && !(await db.sessions.count()) && !(await db.foodLog.count())) return undefined;
  return w;
}

export const skipReview = () => setMeta('reviewSkipped', dayKey());

// ---- The numbers ----

export interface Data {
  anchors: Anchor[];
  entries: Entry[];
  weigh: { day: string; kg: number }[];
  sessions: SessionRow[];
  pauses: Pause[];
}

export async function load(from: string, to: string): Promise<Data> {
  const [anchors, entries, weigh, sessions, pauses] = await Promise.all([
    getAnchors(),
    db.foodLog.where('day').between(from, to, true, true).toArray() as unknown as Promise<Entry[]>,
    db.weighIns.toArray() as unknown as Promise<{ day: string; kg: number }[]>,
    doneSessions(),
    db.pauses.toArray() as unknown as Promise<Pause[]>,
  ]);
  return { anchors, entries, weigh, sessions, pauses };
}

/** One day as the rules see it. */
function dayOf(d: Data, day: string) {
  const mine = d.entries.filter((e) => e.day === day && !e.planned);
  const status = dayStatus(d.anchors, mine).status;
  const food = mine.filter((e) => e.kind === 'food');
  return {
    paused: !!pauseOn(d.pauses, day),
    complete: status === 'complete',
    kcal: food.reduce((s, e) => s + (e.kcal ?? 0), 0),
    protein: food.reduce((s, e) => s + (e.protein ?? 0), 0),
    mains: d.anchors.filter((a) => a.main && mine.some((e) => e.meal === a.id)),
    missing: d.anchors.filter((a) => a.main && !mine.some((e) => e.meal === a.id)),
    entries: mine,
  };
}

/** Every day from the 1st to the last with food on it. `complete`: every main meal, and every entry with calories. */
export function foodDays(d: Data, from: string, to: string) {
  const out = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const o = dayOf(d, day);
    if (o.entries.length) out.push({ day, complete: o.complete && o.entries.every((e) => e.kind !== 'food' || e.kcal !== undefined), kcal: o.kcal, protein: o.protein });
  }
  return out;
}

export function weekOf(d: Data, first: string, today: string): ReviewWeek {
  const days = Array.from({ length: 7 }, (_, k) => addDays(first, k)).filter((x) => x <= today);
  const all = days.map((x) => ({ day: x, ...dayOf(d, x) }));
  const active = all.filter((x) => !x.paused);
  const done = active.filter((x) => x.complete);
  const meals = active.filter((x) => x.mains.length > 0);
  const points = trend(d.weigh);
  return {
    monday: first,
    sessions: d.sessions.filter((s) => s.day >= first && s.day <= addDays(first, 6)).length,
    weighIns: d.weigh.filter((w) => w.day >= first && w.day <= addDays(first, 6) && !pauseOn(d.pauses, w.day)).length,
    completeDays: done.length,
    activeDays: 7 - all.filter((x) => x.paused).length,
    afterPause: d.weigh.some((w) => w.day >= first && w.day <= addDays(first, 6) && notJudged(d.pauses, w.day, AFTER_PAUSE_NOT_JUDGED_DAYS)),
    trendPct: weekTrendPct(points, first, (x) => !!pauseOn(d.pauses, x) || notJudged(d.pauses, x, AFTER_PAUSE_NOT_JUDGED_DAYS)),
    avgKcal: done.length ? Math.round(done.reduce((s, x) => s + x.kcal, 0) / done.length) : undefined,
    avgProtein: meals.length ? Math.round(meals.reduce((s, x) => s + x.protein, 0) / meals.length) : undefined,
    mealDays: meals.length,
    regular: gapShare(d.anchors, all),
  };
}

/**
 * §7 as it comes out today: "what you burn" from complete days and the straight line through the raw
 * weigh-ins, at most once a week. A check that couldn't learn moved nothing, so the next day may
 * try again: that way it's there on the last day of the easy weeks, whatever weekday that is.
 */
async function checkBurn(today: string): Promise<{ learned: Learned; input?: LearnInput }> {
  const old = (await learnedBurn()) ?? {};
  if (old.at && old.result?.updated && daysBetween(old.at, today) < 7) return { learned: old };
  const { body } = await bodyNow();
  if (!body) return { learned: old };
  const st = await steer(today);
  const d = await load(addDays(today, -LEARN.windowDays - 1), today);
  const sw = lastSwitch(st.phases, st.pauses, today);
  const days = [];
  for (let x = addDays(today, -LEARN.windowDays); x <= today; x = addDays(x, 1)) {
    const o = dayOf(d, x);
    // Today counts with its weigh-in. Its food isn't finished, so it's neither complete nor missing.
    days.push({ day: x, complete: o.complete, kcal: o.kcal, paused: o.paused, open: x === today });
  }
  const input: LearnInput = {
    today: addDays(today, 1),
    days,
    weighIns: d.weigh.filter((w) => !pauseOn(d.pauses, w.day)),
    earliest: sw ? addDays(sw, LEARN.skipDays) : undefined,
    current: old.value ?? round10(burnOf(body, 0)),
    frozen: (st.now?.tracking ?? 'full') !== 'full',
  };
  const res = learnMaintenance(input);
  return { learned: { value: res.updated ? res.next : old.value, at: today, result: res, before: res.updated && old.result?.updated ? old.value : undefined }, input };
}

/**
 * Keeps today's check. Moves halfway, at most 150 kcal a week. Shown in Progress; it reaches the
 * calorie target only through the review, and once at the end of the easy weeks (`burnNews`).
 */
export async function updateLearned(today = dayKey()): Promise<Learned> {
  const old = await learnedBurn();
  const { learned } = await checkBurn(today);
  // Written only when it says something new: every write is sent to the laptop.
  const words = (l: Learned | null) => JSON.stringify({ ...l, at: undefined });
  if (words(learned) !== words(old)) await setMeta('learned', learned);
  return learned;
}

export interface BurnNews {
  used: number;
  learned: number;
}

/**
 * §7 on the last day of the easy weeks (0.22.1): what my own numbers say I burn, if that's not what
 * the targets use. The next phase starts with it. The weekly review can't do this: its day is
 * hardly ever the last one, and it wants two checks in a row. Only reads.
 */
export async function burnNews(today = dayKey()): Promise<BurnNews | undefined> {
  const n = (await steer(today)).now;
  if (!n?.ending || n.paused || n.phase.type !== 'reentry') return undefined;
  const { result } = (await checkBurn(today)).learned;
  const { body } = await bodyNow();
  if (!body || !result?.updated || result.from < n.phase.start!) return undefined;
  const used = round10(burnOf(body, await burnAdjust()));
  const move = endMove(result, used);
  return move === undefined ? undefined : { used, learned: used + move };
}

/** The next phase starts now: from here on the targets use it. */
export async function applyBurnNews(today = dayKey()) {
  const n = await burnNews(today);
  if (!n) return;
  await updateLearned(today);
  await setMeta('burnAdjust', (await burnAdjust()) + n.learned - n.used);
  await logChange('burn', undefined, n.learned - n.used, 'learned in the easy weeks');
}

export interface ReviewNow {
  first: string;
  input: ReviewInput;
  cards: ReviewCards;
  suggestion: Suggestion;
  learned?: number;
  /** §7 why what I burn can't be worked out yet: weigh-ins or complete days are missing. */
  burnNote?: string;
  /** §5.4 once per lift, about 2 steps before every plate is on the bar. */
  plates?: { id: string; text: string }[];
  /** §11: once, after 60 days without a copy outside the phone. */
  backupDays?: number;
  /** §5.4 easy weeks are running or about to begin: one more is a tap away. */
  easy?: boolean;
}

/** Everything the review screen shows, worked out for the week ending on `day`. */
export async function buildReview(today = dayKey()): Promise<ReviewNow | undefined> {
  const st = await steer(today);
  if (!st.now) return undefined;
  const { first } = await reviewWindow(today);
  const firsts = [3, 2, 1, 0].map((k) => addDays(first, -7 * k));
  const d = await load(firsts[0], addDays(first, 6));
  const weeks = firsts.map((f) => weekOf(d, f, today));
  const learned = await updateLearned(today);
  // §7 what's missing for it, only in the last easy week and in the Cut (0.22.1).
  const { phase, week, day: phaseDay, weeks: planned } = st.now;
  let burnNote: string | undefined;
  if (phase.type === 'cut' || (phase.type === 'reentry' && planned !== undefined && week >= planned)) {
    const { input: seen } = await checkBurn(today);
    const { body } = await bodyNow();
    if (seen && body) burnNote = learnNote(seen, { used: round10(burnOf(body, await burnAdjust())), left: planned === undefined ? undefined : Math.max(0, planned * 7 - phaseDay) });
  }

  // Main lifts: the best estimated max each week. Easy weeks and lighter days say nothing about it (§5.4).
  const history = toHistory(d.sessions, (await db.sets.toArray()) as never);
  const real = history.filter((h) => !h.easy && !h.lighterWeek);
  const heavyIds = [...new Set(history.filter((h) => h.role === 'heavy' && !h.light).map((h) => h.exerciseId))];
  const lifts = await Promise.all(
    heavyIds.map(async (id) => {
      const w = firsts.map((f) => weekBest(real.filter((h) => h.exerciseId === id && h.role === 'heavy' && h.day >= f && h.day <= addDays(f, 6)).map((h) => h.sets)));
      return { name: (await exerciseById(id))?.name ?? id, weeks: w.map((x) => x.best), open: w.map((x) => x.open), heaviest: w.map((x) => x.heaviest) };
    }),
  );

  // §5.4 lifts that are about to need more plates than I have, told once each.
  const gym = await activeGym();
  const told = await getMeta<Record<string, boolean>>('platesTold', {});
  const plates: { id: string; text: string }[] = [];
  for (const id of new Set(history.filter((h) => !h.light).map((h) => h.exerciseId))) {
    const e = told[id] ? undefined : await exerciseById(id);
    if (e?.load !== 'barbell') continue;
    const last = history.filter((h) => h.exerciseId === id && !h.light).at(-1)!;
    const text = plateNews(gym, e.name, Math.max(0, ...last.sets.filter((x) => x.kind !== 'warmup').map((x) => x.weight ?? 0)));
    if (text) plates.push({ id, text });
  }

  // Pain of 3 or more per movement, on how many days in the last 2 weeks.
  const logs = (await db.painLogs.where('day').aboveOrEqual(addDays(today, -REVIEW.painWithinDays + 1)).toArray()) as unknown as { day: string; exerciseId?: string; level: number }[];
  const byEx = new Map<string, Set<string>>();
  for (const l of logs) if (l.exerciseId && l.level >= 3) byEx.set(l.exerciseId, new Set([...(byEx.get(l.exerciseId) ?? []), l.day]));
  const pain = await Promise.all([...byEx.entries()].map(async ([id, days]) => ({ exerciseId: id, name: (await exerciseById(id))?.name ?? id, days: days.size })));
  const lightening = [...(await lightenList(today)).map((l) => l.exerciseId), ...(await painStops()).filter((p) => p.until).map((p) => p.exerciseId)];

  const low = await tooLittleNow(d.anchors, today);
  const settings = (await getSettings())!;
  const t = await ensureDayTargets(today);
  const { body } = await bodyNow();
  // The main meal missing most often on days that weren't complete.
  const miss = new Map<string, number>();
  for (let k = 0; k < 7; k++) {
    const x = addDays(first, k);
    if (x > today) continue;
    const o = dayOf(d, x);
    if (!o.paused && !o.complete) for (const a of o.missing) miss.set(a.id, (miss.get(a.id) ?? 0) + 1);
  }
  const top = [...miss.entries()].sort((a, b) => b[1] - a[1])[0];

  const input: ReviewInput = {
    phase: { type: st.now.phase.type, day: st.now.day, tracking: st.now.tracking, pace: st.now.phase.pace },
    easy: d.sessions.some((s) => s.easy && s.day >= first && s.day <= addDays(first, 6)),
    weeks,
    lifts,
    pain,
    lightening,
    tooLittle: low && t ? { ...low, snackKcal: snackKcal(t, d.anchors), snackOn: d.anchors.some(isSnack) } : undefined,
    size: settings.size,
    threeDay: settings.programmeId === 'full-body',
    smallerSince: (await getMeta<string | null>('smallerSince', null)) ?? undefined,
    missingMeal: top ? { name: d.anchors.find((a) => a.id === top[0])?.name ?? 'a meal', days: top[1] } : undefined,
    target: t ? { kcal: t.kcal, floor: t.floor, protein: t.protein } : undefined,
    burn: t ? { used: t.burn, learned: learned.value, before: learned.before } : undefined,
    moved: ((await db.changes.toArray()) as unknown as { day?: string; kind: string; to?: unknown }[])
      .filter((c) => ['kcal', 'burn', 'accessories'].includes(c.kind) && typeof c.to === 'number' && c.day && daysBetween(c.day, today) <= REVIEW.keepMoveDays)
      .map((c) => c.to as number),
    kg: body?.kg,
  };
  // §11 the review mentions it once after 60 days without a copy outside this phone (or since the start).
  const { isNative, Rack } = await import('./native');
  const info = isNative ? await Rack.backups().catch(() => null) : null;
  const { lastSyncAt } = await import('./syncDb');
  const since = Math.max(info?.lastSentAt ?? 0, isNative ? await lastSyncAt(db) : 0) || new Date(`${settings.returnDay}T12:00`).getTime();
  const shownBackup = await getMeta<string | null>('reviewBackupShown', null);
  const backupDays = isNative ? Math.floor((Date.now() - since) / 86_400_000) : undefined;
  return {
    first,
    input,
    cards: reviewCards(input),
    suggestion: suggest(input),
    learned: learned.value,
    burnNote,
    easy: !!st.easy,
    plates,
    backupDays: backupDays !== undefined && backupDays >= 60 && !shownBackup ? backupDays : undefined,
  };
}

// ---- The answer ----

export type Answer = { kind: 'accept'; choice?: string; kcal?: number } | { kind: 'decline' } | { kind: 'seen' };

/**
 * Carry out the answer: the one change this week (§8). Calories start the next morning unless
 * nothing is logged today. Everything goes into the review log and the change log.
 */
export async function answerReview(r: ReviewNow, a: Answer, helped?: string, today = dayKey()) {
  const s = r.suggestion;
  const row: ReviewRow = {
    id: newId(),
    week: r.first,
    day: today,
    at: Date.now(),
    cards: r.cards,
    suggestion: s,
    numbers: { weeks: r.input.weeks, learned: r.learned, used: r.input.burn?.used },
    answer: a.kind === 'accept' ? (a.choice || (a.kcal !== undefined && a.kcal !== s.kcal) ? 'adjusted' : 'accepted') : a.kind === 'decline' ? 'declined' : 'seen',
    choice: a.kind === 'accept' ? (a.choice ?? (a.kcal !== undefined ? String(a.kcal) : undefined)) : undefined,
    helped: helped?.trim() || undefined,
  };
  await db.reviews.put(row as never);
  if (row.helped) await db.notesThatWorked.put({ id: newId(), day: today, at: Date.now(), text: row.helped, from: 'review' } as never);
  if (r.backupDays) await setMeta('reviewBackupShown', today);
  if (r.plates?.length) await setMeta('platesTold', { ...(await getMeta('platesTold', {})), ...Object.fromEntries(r.plates.map((p) => [p.id, true])) });
  if (a.kind !== 'accept' || !s.change) return;

  const why = `weekly review, rule ${s.rule}`;
  const st = await steer(today);
  const ph = st.now?.phase;
  const kcal = a.kcal ?? s.kcal;
  switch (s.kind) {
    case 'pain': {
      const id = s.exerciseId!;
      if (a.choice === 'swap') {
        const log = (await db.painLogs.where('exerciseId').equals(id).last()) as unknown as { area?: Area } | undefined;
        await setMeta('painStops', [...(await painStops()).filter((p) => p.exerciseId !== id), { exerciseId: id, area: log?.area ?? 'other', day: today, until: addDays(today, REVIEW.adjustWeeks * 7) }]);
        await logChange('swap', undefined, id, why);
      } else {
        const sets = (await db.sets.where('exerciseId').equals(id).toArray()) as unknown as { weight?: number; kind: string; day: string }[];
        const last = sets.filter((x) => x.kind !== 'warmup' && x.weight !== undefined).sort((x, y) => (x.day < y.day ? -1 : 1));
        const day = last[last.length - 1]?.day;
        const kg = Math.max(0, ...last.filter((x) => x.day === day).map((x) => x.weight!));
        if (kg > 0) await setMeta('lighten', [...(await lightenList(today)).filter((l) => l.exerciseId !== id), { exerciseId: id, kg, until: addDays(today, REVIEW.adjustWeeks * 7) }]);
        await logChange('lighten', undefined, id, why);
      }
      return;
    }
    case 'snack': {
      await addSnack();
      await answerTooLittle();
      await logChange('snack', undefined, 'on', why);
      return;
    }
    case 'smaller': {
      const c = (a.choice ?? s.smaller?.[0]) as 'short' | 'minimum' | 'three-day';
      const set = (await getSettings())!;
      await saveSettings(c === 'three-day' ? { ...set, programmeId: 'full-body' } : { ...set, size: c });
      await setMeta('smallerSince', addDays(today, 1));
      await logChange('smaller', undefined, c, why);
      return;
    }
    case 'kcal':
      if (ph && kcal) await updatePhase(ph.id, { kcalAdjust: (ph.kcalAdjust ?? 0) + kcal });
      await logChange('kcal', undefined, kcal, why);
      await retarget();
      return;
    case 'burn':
      if (kcal) await setMeta('burnAdjust', (await burnAdjust()) + kcal);
      await logChange('burn', undefined, kcal, why);
      await retarget();
      return;
    case 'accessories':
      if (ph) await updatePhase(ph.id, { fewerAccessories: true, kcalAdjust: (ph.kcalAdjust ?? 0) + (kcal ?? 0) });
      await logChange('accessories', undefined, kcal ?? 0, why);
      if (kcal) await retarget();
      return;
    case 'full-tracking':
      if (ph) await updatePhase(ph.id, { fullUntil: addDays(today, 1 + REVIEW.fullTrackingWeeks * 7) });
      await logChange('tracking', undefined, 'full', why);
      await retarget();
      return;
  }
}
