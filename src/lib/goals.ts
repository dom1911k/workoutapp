import { active, conflicts, presetGoals, progress, type Conflict, type Goal, type GoalData, type Progress } from '../engine/goals';
import type { Anchor, Entry } from '../engine/food';
import type { Phase } from '../engine/phases';
import { bestOf, bestRecord, currentLevel } from '../engine/strength';
import { REGULAR_MEAL_MIN } from '../engine/tuning';
import { trend } from '../engine/weight';
import { addDays, dayKey, weekStart } from './day';
import { db, newId } from './db';
import { anchors as getAnchors } from './food';
import { steer } from './phases';
import { doneSessions, exerciseById, pastRecords, toHistory } from './training';

/**
 * §3 goals on the phone. Every phase comes with sensible goals already set; a new phase parks the
 * old phase's goals (still visible) and brings its own. Inserted phases (an easier Re-entry, a
 * maintenance break) leave the goals alone.
 */

export const allGoals = async () => ((await db.goals.toArray()) as unknown as Goal[]).sort((a, b) => a.createdAt - b.createdAt);
export const saveGoal = (g: Goal) => db.goals.put(g as never);
export const deleteGoal = (id: string) => db.goals.delete(id);

/** Bench now and at its best, for the presets and the conflict check. */
async function benchLevels() {
  const sessions = await doneSessions();
  const sets = (await db.sets.where('exerciseId').equals('bench').toArray()) as never;
  const h = toHistory(sessions, sets).filter((x) => x.exerciseId === 'bench');
  const now = currentLevel(h);
  const mine = h.map((x) => bestOf(x.sets)).filter((m): m is number => m !== undefined);
  const old = bestRecord(await pastRecords('bench'));
  const best = Math.max(0, ...mine, old ?? 0) || undefined;
  return { now, best };
}

/** The new phase's preset goals, unless it has goals already. Old phases' goals are parked. */
export async function goalsForPhase(p: Phase, today = dayKey()) {
  if (p.resumes) return;
  const goals = await allGoals();
  if (goals.some((g) => g.phaseId === p.id)) return;
  for (const g of active(goals)) await saveGoal({ ...g, role: 'parked', main: false });
  const { ensureDayTargets } = await import('./targets');
  const t = await ensureDayTargets(today);
  for (const g of presetGoals(p.type, { phaseId: p.id, today, bench: await benchLevels(), proteinTarget: t?.protein }, newId)) await saveGoal(g);
}

/** Goals for the phase I'm in, the first time Stage 3 opens. */
export async function ensureGoals(today = dayKey()) {
  if ((await db.goals.count()) > 0) return;
  const st = await steer(today);
  const p = st.now?.phase;
  if (p) await goalsForPhase(p.resumes ? (st.now?.then ?? p) : p, today);
}

const hhmm = (t: number) => {
  const d = new Date(t);
  return d.getHours() * 60 + d.getMinutes();
};
const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

/** What progress needs: lift levels, the weight trend, sessions a week, protein and meal times. */
export async function goalData(goals: Goal[], today = dayKey()): Promise<Record<string, GoalData>> {
  const sessions = await doneSessions();
  const weighIns = trend((await db.weighIns.toArray()) as unknown as { day: string; kg: number }[]);
  // Sessions per week, oldest first, this week last.
  const monday = weekStart(today);
  const perWeek = [5, 4, 3, 2, 1, 0].map((k) => {
    const from = addDays(monday, -7 * k);
    return sessions.filter((s) => s.day >= from && s.day <= addDays(from, 6)).length;
  });
  // Protein and meal times over the last 2 weeks.
  const from = addDays(today, -14);
  const anchors: Anchor[] = await getAnchors();
  const entries = (await db.foodLog.where('day').between(from, today, true, false).toArray()) as unknown as Entry[];
  const days = [...new Set(entries.map((e) => e.day))];
  const proteinDays = days.map((d) => entries.filter((e) => e.day === d && e.kind === 'food' && !e.planned).reduce((s, e) => s + (e.protein ?? 0), 0)).filter((p) => p > 0);
  const protein = proteinDays.length ? Math.round(proteinDays.reduce((a, b) => a + b, 0) / proteinDays.length) : undefined;
  const mains = entries.filter((e) => e.kind === 'food' && !e.planned && anchors.some((a) => a.main && a.id === e.meal));
  const onTime = mains.map((e) => Math.abs(hhmm(e.at) - mins(anchors.find((a) => a.id === e.meal)!.time)) <= REGULAR_MEAL_MIN);
  const regular = onTime.length ? Math.round((onTime.filter(Boolean).length / onTime.length) * 100) / 100 : undefined;

  const out: Record<string, GoalData> = {};
  const all = toHistory(sessions, (await db.sets.toArray()) as never);
  for (const g of goals) {
    const d: GoalData = { today, sessions: perWeek, protein, regular, weight: weighIns };
    if (g.kind === 'lift' && g.exerciseId) {
      d.lift = all
        .filter((h) => h.exerciseId === g.exerciseId && !h.light)
        .map((h) => ({ day: h.day, max: bestOf(h.sets) }))
        .filter((x): x is { day: string; max: number } => x.max !== undefined);
    }
    out[g.id] = d;
  }
  return out;
}

export interface GoalView {
  goal: Goal;
  progress: Progress;
  name: string;
}

/** Goals with their progress and a name, active ones first. */
export async function goalViews(today = dayKey()): Promise<GoalView[]> {
  const goals = await allGoals();
  const data = await goalData(goals, today);
  const views = await Promise.all(goals.map(async (g) => ({ goal: g, progress: progress(g, data[g.id]), name: await goalName(g) })));
  const rank = (g: Goal) => (g.reached ? 3 : g.role === 'parked' ? 2 : g.main ? 0 : 1);
  return views.sort((a, b) => rank(a.goal) - rank(b.goal));
}

export async function goalName(g: Goal): Promise<string> {
  if (g.kind === 'lift') {
    const e = g.exerciseId ? await exerciseById(g.exerciseId) : undefined;
    return `${e?.name ?? 'Lift'}: ${fmt(g.weight)} kg${g.reps ? ` × ${g.reps}` : ' estimated max'}`;
  }
  if (g.kind === 'weight') return g.targetKg !== undefined ? `Weight to ${g.targetKg.toFixed(1)} kg` : `Weight trend ${rate(g.rate)}`;
  if (g.kind === 'sessions') return `${g.target} sessions a week`;
  if (g.kind === 'protein') return `Protein ${g.target} g a day`;
  if (g.kind === 'regular') return `Meals on time ${Math.round((g.target ?? 0) * 100)} %`;
  return g.name ?? 'My number';
}

const fmt = (n?: number) => (n === undefined ? '–' : String(n).replace(/\.0$/, ''));
const rate = (r?: [number, number]) => (r ? `${r[0] > 0 ? '+' : ''}${r[0]} to ${r[1] > 0 ? '+' : ''}${r[1]} % a week` : '');

/** §3 the conflict check, in plain words, before a goal becomes active. */
export async function checkGoal(g: Goal): Promise<Conflict[]> {
  const st = await steer();
  const goals = await allGoals();
  const bestMax: Record<string, number> = {};
  if (g.exerciseId) {
    const h = toHistory(await doneSessions(), (await db.sets.where('exerciseId').equals(g.exerciseId).toArray()) as never).filter((x) => x.exerciseId === g.exerciseId);
    const mine = h.map((x) => bestOf(x.sets)).filter((m): m is number => m !== undefined);
    const best = Math.max(0, ...mine, bestRecord(await pastRecords(g.exerciseId)) ?? 0);
    if (best) bestMax[g.exerciseId] = best;
  }
  const names: Record<string, string> = {};
  if (g.exerciseId) names[g.exerciseId] = (await exerciseById(g.exerciseId))?.name ?? g.exerciseId;
  return conflicts(g, { phase: st.now?.phase.type ?? 'maintain', goals, bestMax, names });
}

/** §3 when a goal is reached: one calm card. The first reached goal not answered yet. */
export async function reachedGoal(today = dayKey()): Promise<GoalView | undefined> {
  const views = await goalViews(today);
  return views.find((v) => !v.goal.reached && v.goal.role === 'push' && v.progress.reached);
}

export type ReachedAnswer = 'hold' | 'next' | 'park';

export async function answerReached(v: GoalView, a: ReachedAnswer, today = dayKey()) {
  const g = v.goal;
  if (a === 'hold') return saveGoal({ ...g, role: 'hold', main: false, start: v.progress.now, since: today });
  if (a === 'park') return saveGoal({ ...g, role: 'parked', main: false, reached: today });
  // The next one: a little further, from here.
  await saveGoal({ ...g, reached: today, role: 'parked', main: false });
  const next: Goal = { ...g, id: newId(), since: today, start: v.progress.now, reached: undefined, createdAt: Date.now() };
  if (g.kind === 'lift' && g.weight !== undefined) next.weight = Math.round(g.weight * 1.025 * 2) / 2;
  if (g.kind === 'custom' && g.target !== undefined) next.target = g.higher === false ? g.target * 0.95 : g.target * 1.05;
  if (g.kind === 'weight') next.targetKg = undefined;
  return saveGoal(next);
}
