import { dayStatus, totals, type Anchor, type DayStatus, type Entry } from '../engine/food';
import { dayTargets, tooLittle, type Body, type DayFood, type DayIntake, type Targets } from '../engine/targets';
import { TOO_LITTLE_QUIET_DAYS } from '../engine/tuning';
import { trend } from '../engine/weight';
import { addDays, dayKey, daysBetween } from './day';
import { db, getMeta, newId, setMeta } from './db';
import { putPhase, steer } from './phases';
import { getProfile } from './training';

/**
 * §6.5 targets on the phone. Each day keeps a copy of its targets in `days` (§11), taken the
 * first time the day's food is looked at or logged, so a change made by hand starts the next
 * morning and never rewrites a day that's already under way.
 */

/** What the weekly review learned about what you burn (§7, rule 9), added to the formula. */
export const burnAdjust = () => getMeta<number>('burnAdjust', 0);

/** A weight goal's target, for protein on the lower of trend weight and goal weight (§6.5). */
async function goalKg(): Promise<number | undefined> {
  const goals = (await db.goals.toArray()) as unknown as { kind: string; role: string; reached?: string; targetKg?: number }[];
  return goals.find((g) => g.kind === 'weight' && g.role !== 'parked' && !g.reached && g.targetKg !== undefined)?.targetKg;
}

/** The targets a day would get from its phase right now. Undefined on a pause or without a body. */
export async function targetsFor(day = dayKey()): Promise<Targets | undefined> {
  const { body } = await bodyNow();
  if (!body) return undefined;
  const st = await steer(day);
  if (st.now?.paused) return undefined;
  const ph = st.now?.phase;
  return dayTargets(body, ph?.type ?? 'maintain', {
    proteinPerKg: ph?.proteinPerKg,
    kcalAdjust: ph?.kcalAdjust,
    pace: ph?.pace,
    burnAdjust: await burnAdjust(),
    goalKg: await goalKg(),
    tracking: st.now?.tracking ?? 'full',
  });
}

/** What the formula needs, or the fields still missing ("height", "born in", "sex"). */
export async function bodyNow(): Promise<{ body?: Body; missing: string[] }> {
  const p = await getProfile();
  const w = trend(((await db.weighIns.toArray()) as unknown as { day: string; kg: number }[]) ?? []);
  const kg = w.length ? w[w.length - 1].trend : p.weight;
  const missing = [!p.height && 'height', !p.birthYear && 'year of birth', !p.sex && 'sex', !kg && 'weight'].filter(Boolean) as string[];
  if (missing.length) return { missing };
  return { body: { kg: kg!, heightCm: p.height!, age: new Date().getFullYear() - p.birthYear!, sex: p.sex!, activity: p.activity }, missing };
}

export interface DayRow {
  day: string;
  targets?: Targets;
}

/** The day's targets: its copy if it has one; today gets one now. Past days without a copy have none. */
export async function ensureDayTargets(day = dayKey()): Promise<Targets | undefined> {
  const row = (await db.days.get(day)) as DayRow | undefined;
  if (row?.targets) return row.targets;
  if (day > dayKey() || daysBetween(day, dayKey()) > 1) return undefined;
  const t = await targetsFor(day);
  if (!t) return undefined;
  await db.days.put({ ...(row ?? {}), day, targets: t });
  return t;
}

export const dayTargetsOn = async (day: string) => ((await db.days.get(day)) as DayRow | undefined)?.targets;

/**
 * Changing protein by hand (§6.5, 1.6–2.2 g per kg), for the current phase. Starts the next
 * morning, unless nothing is logged today yet, then it starts now. Noted in `changes`.
 */
export async function changeProtein(perKg: number | undefined, why: string): Promise<'now' | 'tomorrow'> {
  const st = await steer();
  const ph = st.now?.phase;
  if (!ph) return 'tomorrow';
  await putPhase({ ...ph, proteinPerKg: perKg });
  await logChange('protein', ph.proteinPerKg, perKg, why);
  return retarget();
}

/** Every change to targets or training, with the reason (§8: "keep a log"). */
export async function logChange(kind: string, from: unknown, to: unknown, why: string) {
  await db.changes.put({ id: newId(), at: Date.now(), day: dayKey(), kind, from, to, why } as never);
}

export interface ChangeRow {
  id: string;
  at: number;
  day?: string;
  kind: string;
  from?: unknown;
  to?: unknown;
  why: string;
}

export const changes = async (n = 20) => ((await db.changes.orderBy('at').reverse().limit(n).toArray()) as unknown as ChangeRow[]);

/**
 * After a change that moves the targets (mode, protein, height, how active): today takes it
 * now if nothing is logged yet, otherwise tomorrow morning (§2). A meal planned for today isn't.
 */
export async function retarget(): Promise<'now' | 'tomorrow'> {
  const today = dayKey();
  const logged = await db.foodLog.where('day').equals(today).filter((e) => !(e as { planned?: boolean }).planned).count();
  if (logged) return 'tomorrow';
  const row = (await db.days.get(today)) as DayRow | undefined;
  if (row?.targets) await db.days.put({ ...row, targets: undefined });
  await ensureDayTargets(today);
  return 'now';
}

/** Days before today, newest last: complete or not, kcal eaten, and that day's target. */
export async function intakes(anchors: Anchor[], n: number, today = dayKey()): Promise<DayIntake[]> {
  const from = addDays(today, -n);
  const entries = (await db.foodLog.where('day').between(from, today, true, false).toArray()) as unknown as Entry[];
  const rows = (await db.days.where('day').between(from, today, true, false).toArray()) as DayRow[];
  const out: DayIntake[] = [];
  for (let d = from; d < today; d = addDays(d, 1)) {
    const mine = entries.filter((e) => e.day === d);
    const t = rows.find((r) => r.day === d)?.targets;
    out.push({ day: d, complete: dayStatus(anchors, mine).status === 'complete', kcal: totals(mine).kcal, target: t?.kcal, resting: t?.resting });
  }
  return out;
}

/** §6.5 the too-little card, unless it was answered in the last 7 days. */
export async function tooLittleNow(anchors: Anchor[], today = dayKey()) {
  const answered = await getMeta<string | null>('tooLittleAnswered', null);
  if (answered && daysBetween(answered, today) < TOO_LITTLE_QUIET_DAYS) return undefined;
  return tooLittle(await intakes(anchors, 5, today), today);
}

export const answerTooLittle = () => setMeta('tooLittleAnswered', dayKey());

/** §6.2 the week Monday to Sunday, up to today: each day's totals, status and targets. */
export async function foodWeek(monday: string, anchors: Anchor[], today = dayKey()): Promise<(DayFood & { status: DayStatus })[]> {
  const sunday = addDays(monday, 6);
  const entries = (await db.foodLog.where('day').between(monday, sunday, true, true).toArray()) as unknown as Entry[];
  const rows = (await db.days.where('day').between(monday, sunday, true, true).toArray()) as DayRow[];
  const out: (DayFood & { status: DayStatus })[] = [];
  for (let d = monday; d <= sunday && d <= today; d = addDays(d, 1)) {
    const mine = entries.filter((e) => e.day === d);
    const t = rows.find((r) => r.day === d)?.targets;
    const sum = totals(mine);
    const { status } = dayStatus(anchors, mine);
    out.push({ day: d, status, complete: status === 'complete', kcal: sum.kcal, protein: sum.protein, target: t?.kcal, proteinTarget: t?.protein });
  }
  return out;
}
