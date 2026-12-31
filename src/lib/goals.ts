import { active, conflicts, presetGoals, progress, type Conflict, type Goal, type GoalData, type Progress } from '../engine/goals';
import { gapShare, type Anchor, type Entry } from '../engine/food';
import { pauseOn, type Phase } from '../engine/phases';
import { programme } from '../engine/programme';
import { bestOf, bestRecord, currentLevel } from '../engine/strength';
import { trend } from '../engine/weight';
import { addDays, dayKey, weekStart } from './day';
import { db, newId } from './db';
import { anchors as getAnchors } from './food';
import { allPauses, steer } from './phases';
import { doneSessions, exerciseById, getSettings, pastRecords, toHistory } from './training';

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

/** The new phase's preset goals, unless it has some running already. Old phases' goals are parked. */
export async function goalsForPhase(p: Phase, today = dayKey()) {
  if (p.resumes) return;
  const goals = await allGoals();
  if (goals.some((g) => g.phaseId === p.id && g.role !== 'parked')) return;
  for (const g of active(goals)) await saveGoal({ ...g, role: 'parked', main: false });
  const { ensureDayTargets } = await import('./targets');
  const [t, settings] = [await ensureDayTargets(today), await getSettings()];
  for (const g of presetGoals(p.type, { phaseId: p.id, today, bench: await benchLevels(), proteinTarget: t?.protein, perWeek: settings ? programme(settings.programmeId).sessions.length : undefined }, newId)) await saveGoal(g);
}

/** Goals for the phase I'm in, the first time Stage 3 opens. */
export async function ensureGoals(today = dayKey()) {
  if ((await db.goals.count()) > 0) return;
  const st = await steer(today);
  const p = st.now?.phase;
  if (p) await goalsForPhase(p.resumes ? (st.now?.then ?? p) : p, today);
}

/** What progress needs: lift levels, the weight trend, sessions a week, protein and gaps between meals. */
export async function goalData(goals: Goal[], today = dayKey()): Promise<Record<string, GoalData>> {
  const [sessions, pauses] = await Promise.all([doneSessions(), allPauses()]);
  const weighIns = trend((await db.weighIns.toArray()) as unknown as { day: string; kg: number }[]);
  // Sessions per week, oldest first, this week last.
  const monday = weekStart(today);
  const perWeek = [5, 4, 3, 2, 1, 0].map((k) => {
    const from = addDays(monday, -7 * k);
    const week = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(from, i));
    if (!sessions.length || from < sessions[0].day || week.some((d) => pauseOn(pauses, d))) return undefined;
    return sessions.filter((s) => s.day >= from && s.day <= addDays(from, 6)).length;
  });
  // Protein and gaps between meals over the last 2 weeks.
  const from = addDays(today, -14);
  const anchors: Anchor[] = await getAnchors();
  const entries = (await db.foodLog.where('day').between(from, today, true, false).toArray()) as unknown as Entry[];
  const days = [...new Set(entries.map((e) => e.day))];
  const proteinDays = days.map((d) => entries.filter((e) => e.day === d && e.kind === 'food' && !e.planned).reduce((s, e) => s + (e.protein ?? 0), 0)).filter((p) => p > 0);
  const protein = proteinDays.length ? Math.round(proteinDays.reduce((a, b) => a + b, 0) / proteinDays.length) : undefined;
  const share = gapShare(anchors, days.map((d) => ({ day: d, entries: entries.filter((e) => e.day === d), paused: !!pauseOn(pauses, d) })));
  const regular = share === undefined ? undefined : Math.round(share * 100) / 100;

  const waist = ((await db.measurements.where('kind').equals('waist').toArray()) as unknown as { day: string; cm: number }[])
    .sort((a, b) => (a.day < b.day ? -1 : 1))
    .map((m) => ({ day: m.day, value: m.cm }));

  const out: Record<string, GoalData> = {};
  const all = toHistory(sessions, (await db.sets.toArray()) as never);
  for (const g of goals) {
    const d: GoalData = { today, sessions: perWeek, protein, regular, weight: weighIns, waist };
    if (g.kind === 'lift' && g.exerciseId) {
      const mine = all.filter((h) => h.exerciseId === g.exerciseId && !h.light);
      // §5.4 easy weeks after a break don't say what I can lift now.
      const real = mine.filter((h) => !h.easy && !h.lighterWeek);
      d.lift = (real.length ? real : mine)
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
  if (g.kind === 'regular') return `No long gaps between meals, ${Math.round((g.target ?? 0) * 100)} % of days`;
  if (g.kind === 'waist') return `Waist ${fmt(g.target)} cm`;
  return g.name ?? 'My number';
}

const fmt = (n?: number) => (n === undefined ? '–' : String(n).replace(/\.0$/, ''));
const sgn = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x)}`;
const rate = (r?: [number, number]) => (r ? `${sgn(r[0])} to ${sgn(r[1])} % a week` : '');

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

const kg = (n?: number) => (n === undefined ? '–' : `${Math.round(n * 2) / 2}`.replace(/\.0$/, ''));
const pctWeek = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)} % a week`;

/** One line of progress: where I started, where I am, and when, never a single date (§3). */
export function progressWords(g: Goal, p: Progress): string {
  const hold = g.role === 'hold' && p.holding !== undefined ? (p.holding ? ' Holding.' : ' Slipping a little.') : '';
  if (g.kind === 'lift') {
    if (p.now === undefined) return 'No sessions with it yet.';
    const from = p.start !== undefined && Math.abs(p.start - p.now) >= 0.5 ? `, from ${kg(p.start)}` : '';
    return `Estimated max ${kg(p.now)} kg${from}. Goal ${kg(p.target)}.${hold}${p.when ? ` ${cap(p.when)}.` : ''}`;
  }
  if (g.kind === 'weight') {
    const range = g.rate ? ` Aim: ${pctWeek(g.rate[0]).replace(' a week', '')} to ${pctWeek(g.rate[1])}.` : '';
    const now = p.now === undefined ? 'Not enough weigh-ins for a pace yet.' : `Trend ${pctWeek(p.now)} lately.`;
    const target = g.targetKg !== undefined && p.start !== undefined ? ` From ${p.start.toFixed(1)} to ${g.targetKg.toFixed(1)} kg${p.when ? `, ${p.when}` : ''}.` : '';
    return `${now}${range}${target}${hold}`;
  }
  if (g.kind === 'sessions') return p.now === undefined ? `Goal ${g.target} a week. Counted from the first full week.` : `${p.now} a week lately. Goal ${g.target}.${hold}`;
  if (g.kind === 'protein') return p.now === undefined ? `Goal ${g.target} g a day. Nothing logged yet.` : `About ${p.now} g a day lately. Goal ${g.target} g.${hold}`;
  if (g.kind === 'regular') return p.now === undefined ? `Goal ${Math.round((g.target ?? 0) * 100)} % of days. Counted from days with every main meal logged.` : `${Math.round(p.now * 100)} % of days without a long gap lately. Goal ${Math.round((g.target ?? 0) * 100)} %.${hold}`;
  if (g.kind === 'waist' && p.now === undefined) return `Goal ${g.target ?? '–'} cm. Measure your waist in Progress, every 2 weeks.`;
  if (p.now === undefined) return `Goal ${g.target ?? '–'} ${g.unit ?? ''}. Add a number when you have one.`;
  return `${p.now} ${g.unit ?? ''} now${p.start !== undefined && p.start !== p.now ? `, from ${p.start}` : ''}. Goal ${g.target} ${g.unit ?? ''}.${hold}`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
