import { libraryExercise } from '../engine/library';
import type { EasyStep } from '../engine/easy';
import { adjustAfterSet, afterCalibration, barIsLight, calibrationNext, oneSetFewer, prescribe, warmups, type Finding, type Mode, type Prescription } from '../engine/prescribe';
import { fullBar, loadsFor, roundDown } from '../engine/plates';
import { candidates, fill, harderOptions, sized, template, type FilledBlock } from '../engine/programme';
import { learnedPace, minutesLeft, type Pace, type Readiness } from '../engine/queue';
import { gettingLight, isSmall, ladder, tooHard } from '../engine/small';
import { EASY_STEPS, REST_S, USUAL_TESTS } from '../engine/tuning';
import type { BackTo, Exercise, ExerciseHistory, Gym, LoadType, LoggedSet, PlannedSet, Role, SessionTemplate, SetKind, Size, Slot, TrainingPhase } from '../engine/types';
import { dayKey } from './day';
import { db, newId, setMeta } from './db';
import { addDays, daysBetween } from './day';
import { beginEasyWeeks, forgetEasyWeeks, reentryLabel, steer } from './phases';
import { lightenList } from './review';
import {
  activeGym,
  doneSessions,
  exerciseById,
  fillContext,
  historyFor,
  noRecord,
  outgrownAsked,
  painLately,
  painSinceLast,
  pastRecords,
  secondHeavy,
  slowOn,
} from './training';

/** What the training rules need from the phase and the weekly review, read once per plan. */
export interface TrainCtx {
  phase: TrainingPhase;
  /** §5.4 the easy week's step. */
  easy?: EasyStep;
  label: string;
  lighterWeek: boolean;
  /** Review rule 7: one accessory set fewer for the rest of the phase. */
  fewerAccessories: boolean;
  /** Review rule 1: kept lighter until a day. */
  lighten: Record<string, number>;
  /** Days with a session that had real weights, oldest first. */
  realDays: string[];
}

export async function trainCtx(day: string): Promise<TrainCtx> {
  const st = await steer(day);
  const done = await doneSessions();
  return {
    phase: st.training,
    easy: st.easy?.step,
    label: st.easy?.pending ? reentryLabel(st.easy) : st.label,
    lighterWeek: st.lighterWeek,
    fewerAccessories: !!st.now?.phase.fewerAccessories,
    lighten: Object.fromEntries((await lightenList(day)).map((l) => [l.exerciseId, l.kg])),
    realDays: [...new Set(done.filter((x) => !x.lightOnly && x.day < day).map((x) => x.day))].sort(),
  };
}

/** §5.4 a real break: the longest stretch without a session with real weights, since `from`. */
export function breakDays(realDays: string[], from: string | undefined, today: string): number | undefined {
  if (!from) return undefined;
  const ds = [...realDays.filter((d) => d >= from && d < today), today];
  if (ds[0] !== from) ds.unshift(from);
  let most = 0;
  for (let k = 1; k < ds.length; k++) most = Math.max(most, daysBetween(ds[k - 1], ds[k]));
  return most;
}

/**
 * A workout as it's stored: the plan (a copy of everything worked out at the start, so later
 * changes to the rules never rewrite history) and the sets, each saved the moment it's tapped.
 */

export interface PlanItem {
  key: string;
  exerciseId: string;
  name: string;
  load: LoadType;
  perSide?: boolean;
  seconds?: boolean;
  role: Role;
  slot?: Slot;
  /** Items with the same block number alternate as a superset. */
  block: number;
  /** Which sizes keep this item (§5.1). */
  sizes: Size[];
  mode: Mode;
  reps: [number, number];
  base: [number, number];
  reserve: [number, number];
  lighterOff?: number;
  /** The way back after a break (§5.4), copied into the history when it's done. */
  back?: BackTo;
  /** Finding the weight is the workout itself, with so many sets (§5.3 in the easy weeks). */
  finding?: Finding;
  workSets: number;
  sets: PlannedSet[];
  reason: string;
  last?: LoggedSet[];
  skipped?: boolean;
  /** Ended early (pain, swap): the sets not done yet are dropped. */
  ended?: boolean;
  /** Pain of 3+ logged on it today. */
  pain?: boolean;
  /** Swapped in for this workout only. */
  once?: boolean;
  /** "3 seconds down, 1 second pause" (§5.4). */
  slow?: boolean;
  /** Never done and no old record, so its weight has to be found from nothing: "What would you manage for 8, easily?" (§5.3). */
  askFirst?: boolean;
  note?: string;
  /** How many test sets finding this weight usually takes, for the time (§5.7). */
  tests?: number;
  /** First time this exercise comes up: ask how I feel about it (§4). */
  askPref?: boolean;
  /** Bench and squat: the safety line on the first warm-up set (§5.6). */
  safety?: boolean;
}

export interface SessionRow {
  id: string;
  day: string;
  startedAt: number;
  endedAt?: number;
  /** When a set was last logged: for "left open for 3 hours". */
  touchedAt: number;
  status: 'active' | 'done' | 'discarded';
  templateId?: string;
  name: string;
  size: Size;
  phase: string;
  gymId: string;
  readiness?: Readiness;
  items: PlanItem[];
  /** §5.4 done in an easy week after a break: its step. */
  easy?: EasyStep;
  /** §5.6 a bit sore: nothing goes up. Very: "Lighter today", which counts like a lighter week. */
  sore?: 'bit' | 'very';
  lighterWeek?: boolean;
  /** A band or bodyweight session on a break: doesn't count as real weights. */
  lightOnly?: boolean;
  /** Logged afterwards (§5.7). */
  past?: boolean;
  free?: boolean;
  fewerSets?: boolean;
}

export interface SetRow {
  id: string;
  sessionId: string;
  day: string;
  at: number;
  itemKey: string;
  exerciseId: string;
  role: Role;
  idx: number;
  kind: SetKind;
  weight?: number;
  band?: string;
  reps: number;
  reserve?: number;
  /** What was planned, for the history ("planned 55 × 5"). */
  planned: { weight?: number; band?: string; reps: number };
  /** The item before this set changed it (calibration, finding a weight), for Undo. */
  before?: PlanItem;
}

// ---- Planning ----

const SAFETY = new Set(['bench', 'squat', 'paused-bench', 'close-grip-bench', 'paused-squat', 'front-squat']);

/** Does the barbell or rack exercise need the safety bars? (§5.6) */
const needsSafety = (e: Exercise) => SAFETY.has(e.id);

/** The last day this exercise was done with real weights in this role. */
const lastReal = (history: ExerciseHistory[], role: Role) => history.filter((h) => h.role === role && !h.light).map((h) => h.day).sort().pop();

async function itemFor(e: Exercise, role: Role, block: number, sizes: Size[], gym: Gym, today: string, c: TrainCtx, sore?: SessionRow['sore'], slot?: Slot): Promise<PlanItem> {
  const history = await historyFor(e.id);
  const records = await pastRecords(e.id);
  const slow = (await slowOn())[e.id];
  const p: Prescription = prescribe({
    gym,
    exercise: e,
    role,
    slow,
    twoHeavy: (await secondHeavy())[e.id] === 'yes',
    phase: c.phase,
    today,
    history,
    records,
    painSinceLast: await painSinceLast(e, history, role),
    painLately: await painLately(e, history, today),
    lighterWeek: c.lighterWeek,
    fewerAccessories: c.fewerAccessories,
    lighten: c.lighten[e.id],
    breakDays: breakDays(c.realDays, lastReal(history, role), today),
    sore,
  });
  const seen = history.length > 0 || (await db.exercisePrefs.get(e.id)) !== undefined;
  return {
    key: `${block}:${e.id}:${role}:${newId().slice(0, 6)}`,
    exerciseId: e.id,
    name: e.name,
    load: e.load,
    perSide: e.perSide,
    seconds: e.seconds,
    role,
    slot,
    block,
    sizes,
    mode: p.mode,
    reps: p.reps,
    base: p.base,
    reserve: p.reserve,
    lighterOff: p.lighterOff,
    back: p.back,
    finding: p.finding,
    workSets: p.workSets,
    sets: p.sets,
    reason: p.reason,
    last: p.last,
    askPref: !seen,
    tests: p.mode === 'calibrate' ? USUAL_TESTS[history.length || records.length ? 'known' : 'none'] : undefined,
    slow: slow || undefined,
    askFirst: (p.mode === 'calibrate' && !history.length && !records.length && !(await noRecord())[e.id]) || undefined,
    safety: needsSafety(e),
  };
}

/** The plan for a session from the programme, every size included, ready to save. */
export async function planSession(t: SessionTemplate, size: Size, readiness?: Readiness, fewerSets = false, sore?: SessionRow['sore']): Promise<SessionRow> {
  const today = dayKey();
  const gym = await activeGym();
  const ctx = await fillContext(gym);
  const c = await trainCtx(today);
  const blocks: FilledBlock[] = fill(t, ctx);
  const short = new Set(sized(blocks, 'short'));
  const min = new Set(sized(blocks, 'minimum'));
  const items: PlanItem[] = [];
  for (const [b, block] of blocks.entries()) {
    const sizes: Size[] = ['full', ...(short.has(block) ? (['short'] as Size[]) : []), ...(min.has(block) ? (['minimum'] as Size[]) : [])];
    for (const f of block) {
      let item = await itemFor(f.exercise, f.slot.role, b, sizes, gym, today, c, sore, f.slot);
      if (fewerSets) item = { ...item, ...pick(oneSetFewer(asPrescription(item))) };
      items.push(item);
    }
  }
  const now = Date.now();
  return {
    id: newId(),
    day: today,
    startedAt: now,
    touchedAt: now,
    status: 'active',
    templateId: t.id,
    name: t.name,
    size,
    phase: c.label,
    gymId: gym.id,
    readiness,
    items,
    easy: c.easy,
    sore,
    lighterWeek: c.lighterWeek || undefined,
    lightOnly: !gym.barbell && gym.dumbbells.kind === 'none' ? true : undefined,
    fewerSets: fewerSets || undefined,
  };
}

/** A free session (§5.1): exercises I pick myself, added one by one. */
export async function planFree(): Promise<SessionRow> {
  const gym = await activeGym();
  const today = dayKey();
  const now = Date.now();
  const c = await trainCtx(today);
  return { id: newId(), day: today, startedAt: now, touchedAt: now, status: 'active', name: 'Free session', size: 'full', phase: c.label, gymId: gym.id, items: [], easy: c.easy, free: true };
}

const asPrescription = (i: PlanItem): Prescription => ({
  exerciseId: i.exerciseId,
  role: i.role,
  mode: i.mode,
  sets: i.sets,
  reps: i.reps,
  base: i.base,
  reserve: i.reserve,
  lighterOff: i.lighterOff,
  back: i.back,
  finding: i.finding,
  workSets: i.workSets,
  reason: i.reason,
  last: i.last,
});
const pick = (p: Prescription) => ({ sets: p.sets, workSets: p.workSets });

/** The first one after a break begins the easy weeks (§5.4). */
export async function startSession(row: SessionRow) {
  await beginEasyWeeks(row.id, row.day);
  await db.sessions.put(row as never);
  return row.id;
}

export async function activeSession(): Promise<SessionRow | undefined> {
  return (await db.sessions.where('status').equals('active').first()) as unknown as SessionRow | undefined;
}

// ---- Order and position ----

/** The items this size keeps, plus anything already started. */
export const visibleItems = (s: SessionRow, sets: SetRow[]) => s.items.filter((i) => i.sizes.includes(s.size) || sets.some((x) => x.itemKey === i.key));

export interface Slotted {
  item: PlanItem;
  idx: number;
  set: PlannedSet;
}

/** §4 the exercise whose last set I just did, if it's new and I haven't said how I feel about it. */
export function newJustDone(s: SessionRow, sets: SetRow[]): PlanItem | undefined {
  const last = sets[sets.length - 1];
  const item = last && s.items.find((i) => i.key === last.itemKey);
  if (!item?.askPref || item.skipped || item.ended || !item.sets.every((_, idx) => isDone(sets, { item, idx }))) return undefined;
  // A test set that still needs its answer: there's more to come.
  return last.kind === 'calibration' && last.reserve === undefined ? undefined : item;
}

/**
 * §5.7 about how many minutes this workout still takes, in one of its sizes: the same calculation
 * on Today, on Train, on the start screen and in the workout (30 December 2026; the first three
 * used to show a fixed length). While a weight is being found only the next test set is planned,
 * so the usual number of them and the work sets after them are added. In the easy weeks the sets
 * to find it are the workout, so there it's never more than those.
 */
export function minutesOf(s: SessionRow, sets: SetRow[], pace: Pace, size = s.size): number {
  const n = { warmups: 0, main: 0, accessory: 0, test: 0 };
  for (const item of visibleItems({ ...s, size }, sets)) {
    if (item.skipped || item.ended) continue;
    const mine = item.role === 'accessory' ? 'accessory' : 'main';
    item.sets.forEach((x, idx) => {
      if (!isDone(sets, { item, idx })) n[x.kind === 'warmup' ? 'warmups' : x.kind === 'calibration' ? 'test' : mine]++;
    });
    if (item.mode !== 'calibrate' || item.sets.some((x) => x.kind !== 'warmup' && x.kind !== 'calibration')) continue;
    const did = sets.filter((x) => x.itemKey === item.key && x.kind === 'calibration');
    const open = item.sets.filter((x) => x.kind === 'calibration').length - did.length;
    // Found, and that was the only work set; with the last answer still missing it isn't found yet.
    if (!open && did[did.length - 1]?.reserve !== undefined) continue;
    if (item.finding) {
      n.test += Math.max(0, item.finding.most - did.length - open);
      continue;
    }
    n.test += Math.max(0, (item.tests ?? USUAL_TESTS.known) - did.length - open);
    n[mine] += item.workSets - 1;
  }
  return minutesLeft(n, pace);
}

/** §5.7 my real pace: the gaps between logged sets in the last sessions. */
export async function paceNow(): Promise<Pace> {
  const recent = ((await db.sessions.where('status').equals('done').reverse().sortBy('startedAt')) as unknown as SessionRow[]).slice(0, 6);
  const gaps: Record<keyof Pace, number[]> = { main: [], accessory: [], test: [] };
  for (const s of recent) {
    if (s.past) continue;
    const rows = await setsOf(s.id);
    for (let i = 1; i < rows.length; i++) {
      const item = s.items.find((it) => it.key === rows[i].itemKey);
      if (!item || rows[i].kind === 'warmup') continue;
      gaps[rows[i].kind === 'calibration' ? 'test' : item.role === 'accessory' ? 'accessory' : 'main'].push((rows[i].at - rows[i - 1].at) / 1000);
    }
  }
  return learnedPace(gaps);
}

/**
 * The order the sets come in. Single exercises: set by set. A superset: each exercise's warm-ups
 * first, then the work sets alternate, A1 B1 A2 B2 … (§5.7).
 */
export function order(s: SessionRow, sets: SetRow[]): Slotted[] {
  const items = visibleItems(s, sets).filter((i) => !i.skipped);
  const out: Slotted[] = [];
  const blocks = [...new Set(items.map((i) => i.block))];
  for (const b of blocks) {
    const inBlock = items.filter((i) => i.block === b);
    for (const it of inBlock) it.sets.forEach((set, idx) => set.kind === 'warmup' && out.push({ item: it, idx, set }));
    const work = inBlock.map((it) => it.sets.map((set, idx) => ({ item: it, idx, set })).filter((x) => x.set.kind !== 'warmup'));
    const n = Math.max(0, ...work.map((w) => w.length));
    for (let k = 0; k < n; k++) for (const w of work) if (w[k]) out.push(w[k]);
  }
  return out;
}

export const isDone = (sets: SetRow[], x: { item: PlanItem; idx: number }) => sets.some((s) => s.itemKey === x.item.key && s.idx === x.idx);

/** The next set to do: the first in order not done, skipping exercises that were ended. */
export function current(s: SessionRow, sets: SetRow[]): Slotted | undefined {
  return order(s, sets).find((x) => !x.item.ended && !isDone(sets, x));
}

/** Rest after a set: none between the two halves of a superset, the pair's rest after the second (§5.7). */
export function restAfter(s: SessionRow, sets: SetRow[], done: Slotted): number {
  const seq = order(s, sets);
  const at = seq.findIndex((x) => x.item.key === done.item.key && x.idx === done.idx);
  const next = seq.slice(at + 1).find((x) => !x.item.ended && !isDone(sets, x));
  if (done.set.kind === 'warmup') return 0;
  // §5.3 after a test set that was easy, a short rest; the long one comes before the first real set.
  if (done.set.kind === 'calibration') return (sets.find((r) => r.itemKey === done.item.key && r.idx === done.idx)?.reserve ?? 5) >= 5 ? REST_S.test : REST_S.main;
  const pair = s.items.filter((i) => i.block === done.item.block && !i.skipped && !i.ended && i.sizes.includes(s.size));
  if (pair.length < 2) return done.set.rest;
  // First half of the pair: straight on to the second. Second half: the pair's rest.
  const first = pair[0].key === done.item.key;
  return first && next && next.item.key !== done.item.key && next.item.block === done.item.block ? 0 : REST_S.afterPair;
}

// ---- Logging ----

export async function saveSession(s: SessionRow) {
  await db.sessions.put(s as never);
}

export async function setsOf(sessionId: string): Promise<SetRow[]> {
  return ((await db.sets.where('sessionId').equals(sessionId).toArray()) as unknown as SetRow[]).sort((a, b) => a.at - b.at);
}

/**
 * Saves a set the moment it's tapped, then lets the rules react within the session:
 * calibration picks the next weight or the work sets, a first-time exercise adjusts, Re-entry
 * eases off after a very hard set.
 */
export async function logSet(s: SessionRow, x: Slotted, done: { weight?: number; band?: string; reps: number; reserve?: number }): Promise<{ row: SetRow; session: SessionRow; note?: string }> {
  const prior = await setsOf(s.id);
  // Strictly after the set before, so the order survives two taps in the same millisecond.
  const now = Math.max(Date.now(), (prior[prior.length - 1]?.at ?? 0) + 1);
  const row: SetRow = {
    id: newId(),
    sessionId: s.id,
    day: s.day,
    at: now,
    itemKey: x.item.key,
    exerciseId: x.item.exerciseId,
    role: x.item.role,
    idx: x.idx,
    kind: x.set.kind,
    weight: done.weight,
    band: done.band,
    reps: done.reps,
    reserve: done.reserve,
    planned: { weight: x.set.weight, band: x.set.band, reps: x.set.reps },
  };
  const { session, note } = await react(s, x, row, [...prior, row]);
  if (session !== s) row.before = x.item;
  await db.transaction('rw', db.sets, db.sessions, async () => {
    await db.sets.put(row as never);
    await db.sessions.put({ ...session, touchedAt: now } as never);
  });
  return { row, session: { ...session, touchedAt: now }, note };
}

/** The answer to "How many more could you have done?", given during the rest. */
export async function answerReserve(s: SessionRow, row: SetRow, reserve: number): Promise<{ session: SessionRow; note?: string }> {
  const updated = { ...row, reserve };
  const item = s.items.find((i) => i.key === row.itemKey);
  const all = (await setsOf(s.id)).map((r) => (r.id === row.id ? updated : r));
  let session = s;
  let note: string | undefined;
  if (item) {
    const before = row.before ?? item;
    const restored = { ...s, items: s.items.map((i) => (i.key === item.key ? before : i)) };
    const x = { item: before, idx: row.idx, set: before.sets[row.idx] };
    const r = await react(restored, x, updated, all);
    session = r.session;
    note = r.note;
    if (session !== restored) updated.before = before;
    else if (row.before) session = restored;
  }
  await db.transaction('rw', db.sets, db.sessions, async () => {
    await db.sets.put(updated as never);
    await db.sessions.put(session as never);
  });
  return { session, note };
}

async function react(s: SessionRow, x: Slotted, row: SetRow, all: SetRow[]): Promise<{ session: SessionRow; note?: string }> {
  const e = await exerciseById(x.item.exerciseId);
  if (!e) return { session: s };
  const gym = await activeGym();
  const phase = (await steer(s.day)).training;
  const mine: LoggedSet[] = all.filter((r) => r.itemKey === x.item.key).map((r) => ({ kind: r.kind, weight: r.weight, band: r.band, reps: r.reps, reserve: r.reserve }));
  const setItem = (item: PlanItem) => ({ ...s, items: s.items.map((i) => (i.key === item.key ? item : i)) });

  if (x.item.mode === 'calibrate' && row.kind === 'calibration') {
    const step = calibrationNext(gym, e, mine, x.item.finding);
    const kept = x.item.sets.slice(0, x.idx + 1);
    // The answer decides; until then the same set again stands in for the next one. Twice without
    // an answer is enough for today: the test sets would never end.
    if ('needAnswer' in step && mine.filter((r) => r.kind === 'calibration').slice(-2).filter((r) => r.reserve === undefined).length === 2)
      return { session: setItem({ ...x.item, sets: kept }), note: `Without an answer that’s enough for today. Next time ${row.weight} kg again.` };
    if ('needAnswer' in step) return { session: setItem({ ...x.item, sets: [...kept, { ...x.item.sets[x.idx], weight: row.weight, sleeve: undefined }] }) };
    if ('next' in step) {
      const next: PlannedSet = { kind: 'calibration', weight: step.next, reps: 8, ask: true, rest: REST_S.test };
      return { session: setItem({ ...x.item, sets: [...kept, next] }), note: `Next: ${step.next} kg × ${next.reps}` };
    }
    const a = afterCalibration(gym, e, asPrescription(x.item), mine);
    return { session: setItem({ ...x.item, sets: [...kept, ...a.sets], reason: a.reason }), note: a.reason };
  }
  if (row.reserve === undefined) return { session: s };
  const more = x.item.sets.some((p, i) => i > x.idx && p.kind !== 'warmup' && !all.some((r) => r.itemKey === x.item.key && r.idx === i));
  const adj = adjustAfterSet(gym, e, asPrescription(x.item), phase, { kind: row.kind, weight: row.weight, band: row.band, reps: row.reps, reserve: row.reserve }, more);
  if (!adj) return { session: s };
  // After the last set nothing changes today: it's what happens next time.
  if (!more) return { session: s, note: adj.reason };
  const sets = x.item.sets.map((p, i) => {
    if (i <= x.idx || p.kind === 'warmup' || all.some((r) => r.itemKey === x.item.key && r.idx === i)) return p;
    return { ...p, weight: adj.weight ?? p.weight, band: adj.band ?? p.band, reps: adj.reps ?? p.reps, sleeve: undefined };
  });
  return { session: setItem({ ...x.item, sets }), note: adj.reason };
}

/** §5.3 "What would you manage for 8, easily?": the test sets start there, after the empty bar and one or two on the way. In the first two easy weeks below it (§5.4). */
export async function startTestAt(s: SessionRow, item: PlanItem, w: number): Promise<SessionRow> {
  const e = await exerciseById(item.exerciseId);
  const test = item.sets.find((x) => x.kind === 'calibration');
  if (!e || !test) return s;
  const gym = await activeGym();
  const start = roundDown(loadsFor(gym, e.load === 'barbell' ? 'barbell' : 'dumbbell'), w * (1 - easyOff(s)));
  return updateItem(s, item.key, { sets: [...warmups(gym, e, 'light', start), { ...test, weight: start }], askFirst: undefined });
}

/** How much under a weight I name myself an easy week starts. */
export const easyOff = (s: SessionRow) => (s.easy && s.easy < 3 ? EASY_STEPS[s.easy].off : 0);

/** Undo the last set: it's deleted, and whatever it changed in the plan goes back. */
export async function undoLast(s: SessionRow): Promise<SessionRow | undefined> {
  const sets = await setsOf(s.id);
  const last = sets[sets.length - 1];
  if (!last) return undefined;
  const session = last.before ? { ...s, items: s.items.map((i) => (i.key === last.itemKey ? last.before! : i)) } : s;
  await db.transaction('rw', db.sets, db.sessions, async () => {
    await db.sets.delete(last.id);
    await db.sessions.put(session as never);
  });
  return session;
}

export async function updateItem(s: SessionRow, key: string, change: Partial<PlanItem>): Promise<SessionRow> {
  const session = { ...s, items: s.items.map((i) => (i.key === key ? { ...i, ...change } : i)) };
  await saveSession(session);
  return session;
}

/** + Set: one more like the last work set. */
export async function addSet(s: SessionRow, key: string): Promise<SessionRow> {
  const item = s.items.find((i) => i.key === key)!;
  const lastWork = [...item.sets].reverse().find((x) => x.kind !== 'warmup');
  if (!lastWork) return s;
  const sets = item.sets.map((x) => (x === lastWork ? { ...x, ask: false } : x));
  return updateItem(s, key, { sets: [...sets, { ...lastWork, kind: lastWork.kind === 'heavy' || lastWork.kind === 'calibration' ? 'work' : lastWork.kind, ask: true }] });
}

/** Do this exercise next: it moves to the front of what's left. */
export async function doNext(s: SessionRow, key: string): Promise<SessionRow> {
  const item = s.items.find((i) => i.key === key)!;
  const minBlock = Math.min(...s.items.map((i) => i.block));
  const session = { ...s, items: s.items.map((i) => (i.block === item.block ? { ...i, block: minBlock - 1 } : i)) };
  // Keep finished blocks first so the order of what's done doesn't jump around.
  const sets = await setsOf(s.id);
  const started = new Set(sets.map((x) => x.itemKey));
  session.items = [...session.items].sort((a, b) => {
    const sa = started.has(a.key) ? 0 : 1;
    const sb = started.has(b.key) ? 0 : 1;
    return sa - sb || a.block - b.block;
  });
  await saveSession(session);
  return session;
}

/**
 * Swap for today (§5.2): the new exercise takes the old one's place, worked out from its own
 * history. Sets already done stay with the old one.
 */
export async function swapItem(s: SessionRow, key: string, exerciseId: string, once = false): Promise<SessionRow> {
  const old = s.items.find((i) => i.key === key)!;
  const e = (await exerciseById(exerciseId))!;
  const gym = await activeGym();
  const fresh = { ...(await itemFor(e, old.role, old.block, old.sizes, gym, s.day, await trainCtx(s.day), s.sore, old.slot)), ...(once ? { once } : {}) };
  const started = (await setsOf(s.id)).some((x) => x.itemKey === key);
  const items = s.items.flatMap((i) => (i.key !== key ? [i] : started ? [{ ...i, ended: true }, fresh] : [fresh]));
  const session = { ...s, items };
  await saveSession(session);
  return session;
}

/** Add an exercise to a free session (or any session). */
export async function addExercise(s: SessionRow, exerciseId: string, role: Role = 'accessory'): Promise<SessionRow> {
  const e = (await exerciseById(exerciseId))!;
  const gym = await activeGym();
  const block = Math.max(0, ...s.items.map((i) => i.block + 1));
  const item = await itemFor(e, role, block, ['full', 'short', 'minimum'], gym, s.day, await trainCtx(s.day), s.sore);
  const session = { ...s, items: [...s.items, item] };
  await saveSession(session);
  return session;
}

export async function finishSession(s: SessionRow): Promise<SessionRow> {
  // §6.7 the Short first session after being ill is done.
  await setMeta('shortNext', false);
  const sets = await setsOf(s.id);
  if (!sets.length) {
    await db.sessions.delete(s.id);
    await forgetEasyWeeks(s.id);
    return { ...s, status: 'discarded' };
  }
  const session: SessionRow = { ...s, status: 'done', endedAt: Math.max(s.touchedAt, ...sets.map((x) => x.at)) };
  await saveSession(session);
  return session;
}

export async function discardSession(s: SessionRow) {
  await db.transaction('rw', db.sets, db.sessions, async () => {
    await db.sets.where('sessionId').equals(s.id).delete();
    await db.sessions.delete(s.id);
  });
  await forgetEasyWeeks(s.id);
}

/** The template a session came from, if any. */
export const templateOf = (s: SessionRow) => (s.templateId ? template(s.templateId) : undefined);

/** "52.5 kg with bar", "14 kg in each hand", "green band", "bodyweight" (§5.7). */
export function weightWords(i: Pick<PlanItem, 'load'>, weight?: number, bandName?: string): { value: string; unit: string } {
  if (i.load === 'barbell') return { value: String(weight ?? ''), unit: 'kg with bar' };
  if (i.load === 'dumbbell') return { value: String(weight ?? ''), unit: 'kg in each hand' };
  if (i.load === 'band' || i.load === 'assisted') return { value: bandName ?? 'band', unit: i.load === 'assisted' ? 'band for help' : 'band' };
  return { value: '', unit: 'bodyweight' };
}

/** Exercise lookups for the plan items of a session. */
export const exerciseOf = (i: PlanItem) => libraryExercise(i.exerciseId);

/** What the rules plan for an exercise next time, from everything logged so far (for the end screen). */
export async function nextPrescription(exerciseId: string, role: Role, day = dayKey()): Promise<Prescription | undefined> {
  const e = await exerciseById(exerciseId);
  if (!e) return undefined;
  const gym = await activeGym();
  const history = await historyFor(e.id);
  const c = await trainCtx(addDays(day, 1));
  return prescribe({
    gym,
    exercise: e,
    role,
    slow: (await slowOn())[e.id],
    twoHeavy: (await secondHeavy())[e.id] === 'yes',
    phase: c.phase,
    today: day,
    ahead: true,
    history,
    records: await pastRecords(e.id),
    painSinceLast: await painSinceLast(e, history, role),
    painLately: await painLately(e, history, day),
    lighterWeek: c.lighterWeek,
    fewerAccessories: c.fewerAccessories,
    lighten: c.lighten[e.id],
    breakDays: breakDays(c.realDays, lastReal(history, role), day),
  });
}

/** History of an exercise without one session: "before today" for records. */
export async function historyWithout(exerciseId: string, sessionId: string) {
  return (await historyFor(exerciseId)).filter((h) => h.sessionId !== sessionId);
}

/** "40 × 8, 40 × 8, 37.5 × 9", or "green × 12", or "8, 8, 7" for bodyweight. */
export function setsLine(i: Pick<PlanItem, 'load' | 'seconds'>, rows: Pick<SetRow, 'weight' | 'band' | 'reps' | 'kind'>[], bandName: (id?: string) => string | undefined = (x) => x) {
  return rows
    .filter((r) => r.kind !== 'warmup')
    .map((r) => {
      const reps = `${r.reps}${i.seconds ? ' s' : ''}`;
      if ((i.load === 'barbell' || i.load === 'dumbbell') && r.weight !== undefined) return `${String(r.weight).replace(/\.0$/, '')} × ${reps}`;
      if (r.band) return `${(bandName(r.band) ?? 'band').toLowerCase()} × ${reps}`;
      return reps;
    })
    .join(', ');
}

/** §5.4 an exercise the weight has run out for, and what's harder. */
export interface Outgrown {
  /** "12 kg", "80 kg", "the purple band". */
  words: string;
  options: Exercise[];
  /** "3 seconds down" is possible too. */
  slow: boolean;
}

/** §5.4 an exercise with an easier version, and not even about 10 in one go: offered once, in an easy week too. */
export async function easierOne(s: SessionRow, item: PlanItem): Promise<Exercise | undefined> {
  const e = await exerciseById(item.exerciseId);
  if (!e?.easier || !item.slot || item.pain || (await outgrownAsked())[easierKey(e.id)]) return undefined;
  const h = (await historyFor(e.id)).find((x) => x.sessionId === s.id && x.role === item.role);
  const c = await fillContext();
  return h && tooHard(h) ? candidates(item.slot, c).find((x) => x.id === e.easier) : undefined;
}
/** The two offers of one exercise are asked once each. */
export const easierKey = (exerciseId: string) => `${exerciseId}/easier`;

/** Did this workout show that the weight has run out for an exercise? Asked once per exercise, on the end screen, and not in the easy weeks: nothing new there (§5.4). */
export async function outgrown(s: SessionRow, item: PlanItem): Promise<Outgrown | undefined> {
  if (s.easy) return undefined;
  const e = await exerciseById(item.exerciseId);
  const h = (await historyFor(item.exerciseId)).find((x) => x.sessionId === s.id && x.role === item.role);
  if (!e || !h || item.pain || (await outgrownAsked())[e.id]) return undefined;
  const gym = await activeGym();
  const small = isSmall(e);
  if (!(small ? gettingLight(gym, e, h) : barIsLight(gym, e, h))) return undefined;
  const mate = s.items.find((i) => i.block === item.block && i.key !== item.key && !i.skipped && !i.ended);
  const options = item.slot ? harderOptions(item.slot, e, await fillContext(gym), s.items.map((i) => i.exerciseId), mate && (await exerciseById(mate.exerciseId))) : [];
  const words = small ? ladder(gym, e).at(-1)!.words : `${fullBar(gym)?.kg} kg`;
  return { words: words || 'bodyweight', options, slow: !item.slow };
}
