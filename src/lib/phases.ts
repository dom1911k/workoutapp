import {
  backHomeDue,
  backToPlan,
  bookedPhase,
  defaultTracking,
  defaultWeeks,
  endQuestion,
  gapQuestion,
  PHASE_NAMES,
  phaseLine,
  phaseNow,
  phaseText,
  planned,
  startDay,
  trainingPhaseOf,
  type EndQuestion,
  type Pause,
  type Phase,
  type PhaseNow,
  type Tracking,
} from '../engine/phases';
import { BREAK_WEEKS, EXTEND_WEEKS, FIRST_PLAN, GAP } from '../engine/tuning';
import type { Goal } from '../engine/goals';
import type { PhaseType, TrainingPhase } from '../engine/types';
import { addDays, dayKey, daysBetween } from './day';
import { db, getMeta, newId, setMeta } from './db';
import { getSettings, inLighterWeek, reentryWeeksForGap } from './training';

/**
 * §2 phases and §6.7 pauses on the phone. The rules live in engine/phases.ts; this file reads
 * and writes the rows, and does each change in one place so every screen behaves the same.
 */

/** All phases. A return's Re-entry (not one put in between, which has a fixed end) knows its first workout. */
export async function allPhases(): Promise<Phase[]> {
  const rows = (await db.phases.toArray()) as unknown as Phase[];
  return Promise.all(rows.map(async (p) => (p.type === 'reentry' && p.start && !p.resumes ? { ...p, firstWorkout: await firstWorkout(p.start) } : p)));
}
/** The first real workout from this day on. Band sessions on vacation don't count (§5.4). */
async function firstWorkout(from: string): Promise<string | null> {
  const real = (s: unknown) => !(s as { lightOnly?: boolean }).lightOnly && (s as { status: string }).status !== 'discarded';
  return ((await db.sessions.where('day').aboveOrEqual(from).filter(real).first()) as { day: string } | undefined)?.day ?? null;
}
export const allPauses = async () => (await db.pauses.toArray()) as unknown as Pause[];
export const putPhase = ({ firstWorkout: _, ...p }: Phase) => db.phases.put(p as never);
const putPause = (p: Pause) => db.pauses.put(p as never);

export interface Steer {
  today: string;
  phases: Phase[];
  pauses: Pause[];
  now?: PhaseNow;
  /** "Cut, week 3 of 8", "Paused, away until 10 Jan". */
  label: string;
  /** The same for Today, with what's settled for tomorrow: "Re-entry, last day. Cut from tomorrow." */
  line: string;
  /** Already chosen, starts tomorrow morning. */
  booked?: Phase;
  training: TrainingPhase;
  lighterWeek: boolean;
}

const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const dayName = (d: string) => DAY.format(new Date(`${d}T12:00`)).replace(',', '');
const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

export function pauseText(p: Pause): string {
  if (p.kind === 'ill') return 'Paused, ill';
  // Short enough for the phase line next to the week's squares.
  return p.until ? `Paused, away until ${SHORT.format(new Date(`${p.until}T12:00`))}` : 'Paused, away';
}

/** Where I am today, in one read. */
export async function steer(today = dayKey()): Promise<Steer> {
  const [phases, pauses, settings] = await Promise.all([allPhases(), allPauses(), getSettings()]);
  const now = phaseNow(phases, pauses, today);
  const lighterWeek = !!settings && inLighterWeek(settings, today);
  const label = !now ? 'Maintain' : now.paused ? pauseText(now.paused) : phaseText(now) + (lighterWeek ? ', lighter week' : '');
  const booked = bookedPhase(phases, today);
  const line = now && !now.paused && booked ? phaseLine(now, booked) : label;
  return { today, phases, pauses, now, label, line, booked, training: trainingPhaseOf(now), lighterWeek };
}

/** A meal that's only planned (§6.2) isn't something I logged. */
const notPlanned = (e: unknown) => !(e as { planned?: boolean }).planned;

/** Did anything of today already depend on the old phase (food logged, a workout)? */
export async function usedToday(today = dayKey()) {
  const food = await db.foodLog.where('day').equals(today).filter(notPlanned).count();
  const sessions = await db.sessions.where('day').equals(today).count();
  return food + sessions > 0;
}

const make = (type: PhaseType, o: Partial<Phase> = {}): Phase => ({
  id: newId(),
  type,
  weeks: defaultWeeks(type),
  tracking: defaultTracking(type),
  createdAt: Date.now(),
  ...o,
});

/** The suggested first plan after Re-entry (§2), as a proposal I can edit. */
export const firstPlan = (): Phase[] => FIRST_PLAN.map((x, k) => make(x.type, { weeks: x.weeks, order: k + 1, proposal: true }));

/**
 * Phases from the quick start: Re-entry for the weeks the layoff calls for, then the suggested
 * plan as a proposal.
 */
export async function startPhases(reentryWeeks: number, today = dayKey()) {
  if ((await db.phases.count()) > 0) return;
  await db.phases.bulkPut(freshPhases(reentryWeeks, today) as never[]);
}
export const freshPhases = (reentryWeeks: number, today: string): Phase[] => [make('reentry', { start: today, weeks: reentryWeeks }), ...firstPlan()];

/**
 * Stage 2 kept the Re-entry in the training settings and Maintain or Cut in the eating settings.
 * The first time Stage 3 opens, that becomes phases: the Re-entry as it was, then Maintain or Cut
 * from the day it ended. Runs once; does nothing when there are phases already.
 */
export async function ensurePhases(today = dayKey()) {
  if ((await db.phases.count()) > 0) return;
  const s = await getSettings();
  if (!s) return;
  const eating = await getMeta<{ mode?: string; proteinPerKg?: number } | null>('eating', null);
  const end = addDays(s.reentryStart, s.reentryWeeks * 7);
  const rows: Phase[] = [];
  if (s.reentryWeeks > 0) rows.push(make('reentry', { start: s.reentryStart, weeks: s.reentryWeeks, end: end <= today ? end : undefined }));
  const protein = eating?.proteinPerKg !== undefined ? { proteinPerKg: eating.proteinPerKg } : {};
  if (end <= today || s.reentryWeeks === 0) {
    const from = s.reentryWeeks === 0 ? s.reentryStart : end;
    rows.push(eating?.mode === 'cut' ? make('cut', { start: from, ...protein }) : make('maintain', { start: from, ...protein }));
  } else rows.push(...firstPlan().map((p) => (p.type === 'cut' ? { ...p, ...protein } : p)));
  await db.phases.bulkPut(rows as never[]);
}

/** The plan: phases not started yet, in order. */
export const planOf = (phases: Phase[]) => planned(phases);

export async function savePlan(plan: Phase[]) {
  const old = planned(await allPhases());
  await db.transaction('rw', db.phases, async () => {
    for (const p of old) if (!plan.some((x) => x.id === p.id)) await db.phases.delete(p.id);
    for (const [k, p] of plan.entries()) await putPhase({ ...p, start: undefined, order: k + 1, proposal: false });
  });
}

export async function confirmPlan() {
  for (const p of planned(await allPhases())) if (p.proposal) await putPhase({ ...p, proposal: false });
}

export interface PhaseChoice {
  type: PhaseType;
  weeks?: number;
  why?: string;
  tracking?: Tracking;
  /** Start this planned phase instead of a new one. */
  plannedId?: string;
}

/**
 * Change phase (§2). Starts today if nothing of today depends on the old one yet, otherwise
 * tomorrow morning. The old phase ends; an inserted phase it was holding for ends with it.
 * A phase that hasn't had a single day is never lost: it goes back to the front of the plan.
 * Returns the first day.
 */
export async function changePhase(c: PhaseChoice, today = dayKey()): Promise<string> {
  const from = startDay(today, await usedToday(today));
  const phases = await allPhases();
  const goals = (await db.goals.toArray()) as unknown as Goal[];
  /** Chosen earlier, but without a day so far. */
  const unused = phases.filter((p) => p.start !== undefined && p.start >= from);
  // The planned one, or the same kind already chosen for tomorrow: then only its weeks change.
  const base = c.plannedId ? phases.find((p) => p.id === c.plannedId) : unused.find((p) => p.type === c.type && !p.resumes);
  // What my first change of mind moved counts: "stay" goes back to before that one.
  const first = unused.find((p) => p.before)?.before;
  const ends: Record<string, string | null> = {};
  for (const p of phases) if (p.start && p.start < from && (p.end === undefined || p.end > from)) ends[p.id] = p.end ?? null;
  const before: Phase['before'] = {
    ends: { ...ends, ...first?.ends },
    goals: first?.goals ?? goals.filter((g) => g.role !== 'parked').map((g) => ({ id: g.id, role: g.role, main: g.main })),
    ...(base && !base.start ? { order: base.order, proposal: base.proposal } : { order: base?.before?.order, proposal: base?.before?.proposal }),
  };
  const next: Phase = base
    ? { ...base, start: from, before, order: undefined, proposal: false, weeks: c.weeks ?? base.weeks, why: c.why ?? base.why, tracking: c.tracking ?? base.tracking }
    : make(c.type, { start: from, before, weeks: c.weeks ?? defaultWeeks(c.type), why: c.why, tracking: c.tracking ?? defaultTracking(c.type) });
  await db.transaction('rw', db.phases, db.goals, async () => {
    // Everything that covers the new start ends there: the current phase and what it was holding.
    for (const p of phases) if (p.id !== next.id && p.id in ends) await putPhase({ ...p, end: from });
    for (const p of unused) {
      if (p.id === next.id) continue;
      await dropPresets(p.id, goals);
      // One put in between only makes sense inside the phase it held.
      if (p.resumes) await db.phases.delete(p.id);
      else await putPhase(backToPlan(p, phases));
    }
    await putPhase(next);
  });
  if (from === today) await retargetToday();
  const { logChange } = await import('./targets');
  await logChange('phase', undefined, PHASE_NAMES[next.type], c.why ?? 'phase changed');
  await (await import('./goals')).goalsForPhase(next, today);
  return from;
}

/** The goals a phase brought by itself. They come back when it starts. */
async function dropPresets(phaseId: string, goals: Goal[]) {
  for (const g of goals) if (g.phaseId === phaseId && g.preset) await db.goals.delete(g.id);
}

/**
 * §2 I changed my mind: what was chosen for tomorrow doesn't start, and the phase I'm in carries
 * on with its goals. A phase from the plan goes back to its place there.
 */
export async function cancelBooked(today = dayKey()) {
  const phases = await allPhases();
  const b = bookedPhase(phases, today);
  if (!b) return;
  const goals = (await db.goals.toArray()) as unknown as Goal[];
  await db.transaction('rw', db.phases, db.goals, async () => {
    for (const p of phases) if (b.before && p.id in b.before.ends) await putPhase({ ...p, end: b.before.ends[p.id] ?? undefined });
    if (b.before?.order === undefined) await db.phases.delete(b.id);
    else await putPhase(backToPlan(b, phases, b.before.order));
    await dropPresets(b.id, goals);
    for (const was of b.before?.goals ?? []) {
      const g = goals.find((x) => x.id === was.id);
      if (g) await db.goals.put({ ...g, role: was.role, main: was.main } as never);
    }
  });
}

/**
 * For Undo right after a change: everything about phases as it is now, put back exactly when the
 * function it returns is called.
 */
export async function rememberPhases(): Promise<() => Promise<void>> {
  const tables = [db.phases, db.goals, db.changes] as const;
  const was = await Promise.all(tables.map((t) => t.toArray() as Promise<{ id: string }[]>));
  return async () => {
    await db.transaction('rw', [...tables], async () => {
      for (const [k, t] of tables.entries()) {
        const now = (await t.toArray()) as unknown as { id: string }[];
        for (const r of now) if (!was[k].some((x) => x.id === r.id)) await t.delete(r.id);
        // Only rows that changed: every write is sent to the laptop.
        for (const r of was[k]) if (JSON.stringify(now.find((x) => x.id === r.id)) !== JSON.stringify(r)) await t.put(r as never);
      }
    });
    await retargetToday();
  };
}

/**
 * Insert a phase that holds the current one: an easier Re-entry after a gap (§5.4) or 2 weeks at
 * maintenance in a long Cut (§2). It ends by itself after its weeks; the held phase carries on.
 */
export async function insertPhase(type: PhaseType, weeks: number, today = dayKey()): Promise<string> {
  const from = startDay(today, await usedToday(today));
  const phases = await allPhases();
  const pauses = await allPauses();
  const n = phaseNow(phases, pauses, from);
  // Hold the phase underneath, never another inserted one.
  const held = n?.then ?? n?.phase;
  if (n?.phase.resumes) await putPhase({ ...n.phase, end: from });
  await putPhase(make(type, { start: from, weeks, end: addDays(from, weeks * 7), resumes: held?.id, tracking: held?.tracking ?? defaultTracking(type) }));
  if (from === today) await retargetToday();
  return from;
}

/** §2 the end question: extend, move on, or 2 weeks at maintenance first; or not now. */
export async function endQuestionNow(today = dayKey()): Promise<EndQuestion | undefined> {
  const phases = await allPhases();
  const pauses = await allPauses();
  // An inserted phase ends by itself and hands back; nothing to ask.
  if (phaseNow(phases, pauses, today)?.phase.resumes) return undefined;
  return endQuestion(phases, pauses, today);
}

export type EndAnswer = 'extend' | 'next' | 'break' | 'later' | 'keep-cutting';

/**
 * Answers the end question and says exactly what happens now, with an undo. Also right if the
 * card was still open somewhere after I'd answered it elsewhere: nothing I chose is lost.
 */
export async function answerEnd(a: EndAnswer, q: EndQuestion, today = dayKey()): Promise<{ text: string; undo: () => Promise<void> } | undefined> {
  const s = await steer(today);
  const cur = s.now?.phase;
  if (!cur) return undefined;
  const undo = await rememberPhases();
  const name = PHASE_NAMES[cur.type];
  const when = (from: string) => (from === today ? 'today' : 'tomorrow');
  const say = (text: string) => ({ text, undo });
  if (a === 'extend' || a === 'later' || a === 'keep-cutting') {
    // I'm staying, so nothing starts tomorrow.
    await cancelBooked(today);
    const n = (await steer(today)).now!;
    if (a !== 'extend') {
      const askAfter = addDays(today, a === 'later' ? 3 : 14);
      await putPhase({ ...n.phase, askAfter });
      return say(`${name} carries on. I’ll ask again on ${dayName(askAfter)}.`);
    }
    // Two weeks from the planned end; if that's long gone, from the last full week.
    const weeks = Math.max(n.weeks ?? 0, n.week - 1) + EXTEND_WEEKS;
    await putPhase({ ...n.phase, weeks, askAfter: undefined, end: n.phase.end && addDays(n.phase.end, EXTEND_WEEKS * 7) });
    return say(`${name} is ${EXTEND_WEEKS} weeks longer, until ${dayName(addDays(today, weeks * 7 - n.day))}.`);
  }
  if (a === 'break') {
    // In a long Cut: the Cut waits. At its planned end: Maintain for 2 weeks, then I choose again.
    if (q.reason === 'long-cut') {
      await cancelBooked(today);
      return say(`${BREAK_WEEKS} weeks of Maintain start ${when(await insertPhase('maintain', BREAK_WEEKS, today))}. The ${name} waits.`);
    }
    return say(`Maintain starts ${when(await changePhase({ type: 'maintain', weeks: BREAK_WEEKS }, today))}, for ${BREAK_WEEKS} weeks.`);
  }
  // Move on: an inserted phase hands back to the one it held; otherwise the plan's next.
  const next = q.next;
  const type = typeof next === 'object' ? next.type : (next ?? 'maintain');
  if (typeof next === 'object' && next.start && next.id === cur.resumes) {
    const from = startDay(today, await usedToday(today));
    await putPhase({ ...cur, end: from });
    await retargetToday();
    return say(`${PHASE_NAMES[type]} carries on ${when(from)}.`);
  }
  return say(`${PHASE_NAMES[type]} starts ${when(await changePhase({ type, plannedId: typeof next === 'object' ? next.id : undefined }, today))}.`);
}

export async function updatePhase(id: string, patch: Partial<Phase>) {
  const p = (await db.phases.get(id)) as unknown as Phase | undefined;
  if (p) await putPhase({ ...p, ...patch });
}

// ---- Pauses (§6.7) ----

export async function startPause(kind: Pause['kind'], o: { until?: string; level?: Pause['level'] } = {}, today = dayKey()) {
  const p: Pause = { id: newId(), kind, start: today, until: kind === 'vacation' ? o.until : undefined, level: o.level ?? 'meals' };
  await putPause(p);
  return p;
}

export async function updatePause(id: string, patch: Partial<Pause>) {
  const p = (await db.pauses.get(id)) as unknown as Pause | undefined;
  if (p) await putPause({ ...p, ...patch });
}

export interface BackHome {
  /** "Week 4 of your Cut continues." */
  text: string;
  /** Easier weeks first, if the gap rules call for it (§5.4). */
  reentryWeeks: number;
}

/**
 * Back home, or better (§6.7). The phase carries on with the same weeks left. An inserted phase
 * that ran into the pause moves its end by the paused days. After 28+ days without real weights,
 * one or two easier weeks first. After being ill, the first session back is a Short one.
 */
export async function endPause(today = dayKey()): Promise<BackHome | undefined> {
  const pauses = await allPauses();
  const p = pauses.find((x) => x.start <= today && x.end === undefined);
  if (!p) return undefined;
  const days = daysBetween(p.start, today);
  await putPause({ ...p, end: today });
  for (const ph of await allPhases()) if (ph.resumes && ph.end && ph.end > p.start) await putPhase({ ...ph, end: addDays(ph.end, days) });
  if (p.kind === 'ill') await setMeta('shortNext', true);
  const sessions = ((await db.sessions.where('status').equals('done').toArray()) as unknown as { day: string; lightOnly?: boolean }[]).filter((s) => !s.lightOnly);
  const lastReal = sessions.map((s) => s.day).sort().pop();
  const gap = lastReal ? daysBetween(lastReal, today) : 0;
  const weeks = gap >= GAP.reentryFrom ? reentryWeeksForGap(gap) : 0;
  const s = await steer(today);
  const n = s.now;
  const name = n ? PHASE_NAMES[n.phase.type] : 'phase';
  const cont = n ? `week ${n.week} of your ${name}` : 'your plan';
  if (weeks > 0 && n?.phase.type !== 'reentry') {
    await insertPhase('reentry', weeks, today);
    return { text: `${weeks === 1 ? 'One easier week' : `${weeks} easier weeks`} first, then ${cont}.`, reentryWeeks: weeks };
  }
  await retargetToday();
  return { text: `${cap(cont)} continues.`, reentryWeeks: 0 };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const backHome = (p: Pause | undefined, today = dayKey()) => backHomeDue(p, today);

// ---- "If I simply disappear" (§6.7) ----

/** The last day with any entry: food, a weigh-in or a workout. */
export async function lastEntryDay(before = dayKey()): Promise<string | undefined> {
  const days = await Promise.all([
    db.foodLog.where('day').below(before).reverse().filter(notPlanned).first(),
    db.weighIns.where('day').below(before).last(),
    db.sessions.where('day').below(before).last(),
  ]);
  return (days as ({ day: string } | undefined)[]).map((d) => d?.day).filter((d): d is string => !!d).sort().pop();
}

export async function gapNow(today = dayKey()) {
  const [last, answered, pauses] = await Promise.all([lastEntryDay(today), getMeta<string | null>('gapAnswered', null), allPauses()]);
  if (await usedToday(today)) return undefined;
  if ((await db.weighIns.where('day').equals(today).count()) > 0) return undefined;
  return gapQuestion(last, today, answered ?? undefined, pauses);
}

export type GapAnswer = 'away' | 'ill' | 'not-logging';

/** One tap files the gap: away and ill become a pause after the fact, so those days don't count. */
export async function answerGap(a: GapAnswer, gap: { from: string }, today = dayKey()) {
  const last = await lastEntryDay(today);
  await setMeta('gapAnswered', last ?? today);
  await setMeta('gapAnsweredOn', today);
  if (a === 'not-logging') return;
  await putPause({ id: newId(), kind: a === 'away' ? 'vacation' : 'ill', start: gap.from, end: today, level: 'off', filed: true });
  if (a === 'ill') await setMeta('shortNext', true);
}

/** Today's targets follow a phase change made before anything was logged. */
async function retargetToday() {
  const { retarget } = await import('./targets');
  await retarget();
}

// ---- What Today shows about phases, pauses, the review and goals (§10.1) ----

export interface TodaySteer {
  st: Steer;
  gap?: { from: string; to: string; days: number };
  /** The gap was answered today: one action, no backlog (§6.7). */
  afterGap: boolean;
  backHome: boolean;
  end?: EndQuestion;
  review?: { first: string; day: string };
  proposal: boolean;
  /** The first session back after being ill is a Short one. */
  shortNext: boolean;
}

export async function todaySteer(now = Date.now()): Promise<TodaySteer> {
  const today = dayKey(now);
  const st = await steer(today);
  const { reviewDue } = await import('./review');
  const paused = st.now?.paused;
  return {
    st,
    gap: paused ? undefined : await gapNow(today),
    afterGap: (await getMeta<string | null>('gapAnsweredOn', null)) === today,
    backHome: backHomeDue(paused, today),
    end: paused ? undefined : await endQuestionNow(today),
    review: await reviewDue(now),
    proposal: !paused && !st.booked && planned(st.phases).some((p) => p.proposal) && !(await getMeta<boolean>('proposalSeen', false)),
    shortNext: await getMeta<boolean>('shortNext', false),
  };
}
