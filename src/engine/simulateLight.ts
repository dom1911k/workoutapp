import { addDays } from '../lib/day';
import { presetGym } from './gym';
import { libraryExercise } from './library';
import { adjustAfterSet, prescribe } from './prescribe';
import { rng } from './simulate';
import { gettingLight, ladder, rungOf } from './small';
import type { ExerciseHistory, LoggedSet, Role, TrainingPhase } from './types';

/**
 * §12 the simulation of the light exercises (30 December 2026): 16 weeks with dumbbells up to
 * 12 kg, three bands and bodyweight, once a week each, for a lighter, an average and a stronger
 * person. They do what the app asks as far as they can, and answer "how many more?" the way people
 * do: about right, sometimes one off.
 */

export const PEOPLE = [
  { id: 'lighter', name: 'Lighter person', of: 0.75 },
  { id: 'average', name: 'Average person', of: 1 },
  { id: 'stronger', name: 'Stronger person', of: 1.3 },
] as const;
export type Person = (typeof PEOPLE)[number];

/**
 * What the average person could lift once at the start, in kg (per hand where there are two); for
 * bands, what the three feel like (`bands`); for bodyweight, the reps they can do (`reps`).
 */
export interface LightExercise {
  id: string;
  role: Role;
  max?: number;
  bands?: number[];
  reps?: number;
}
export const LIGHT_EXERCISES: LightExercise[] = [
  { id: 'db-curl', role: 'accessory', max: 15 },
  { id: 'seated-db-press', role: 'light', max: 20.5 },
  { id: 'overhead-extension', role: 'accessory', max: 16.5 },
  { id: 'reverse-fly', role: 'accessory', max: 7 },
  { id: 'lateral-raise', role: 'accessory', max: 9 },
  { id: 'split-squat', role: 'accessory', max: 24 },
  { id: 'db-bench', role: 'light', max: 27 },
  { id: 'db-row', role: 'accessory', max: 34 },
  { id: 'band-pull-apart', role: 'accessory', max: 14, bands: [6, 9, 13] },
  { id: 'band-row', role: 'accessory', max: 34, bands: [12, 20, 30] },
  { id: 'dead-bug', role: 'accessory', reps: 12 },
];

export interface LightSession {
  n: number;
  weight?: number;
  band?: string;
  reps: number[];
  planned: number[];
  left: number;
  below: boolean;
  /** "12 kg is getting light for this one": something harder is offered. */
  offered: boolean;
}
export interface LightRun {
  person: Person;
  exercise: LightExercise;
  sessions: LightSession[];
}

const phaseAt = (week: number): TrainingPhase => (week <= 4 ? { type: 'reentry', week } : { type: 'maintain', week: week - 4 }) as TrainingPhase;

export function simulateLight(person: Person, x: LightExercise, seed: number, weeks = 16): LightRun {
  const r = rng(seed * 7919 + x.id.length * 131 + Math.round(person.of * 100));
  const gym = presetGym();
  const e = libraryExercise(x.id)!;
  const rungs = ladder(gym, e);
  let max = (x.max ?? 0) * person.of * (1 + r.normal(0.08));
  let own = (x.reps ?? 0) * person.of * (1 + r.normal(0.08));
  const history: ExerciseHistory[] = [];
  const sessions: LightSession[] = [];
  for (let w = 1; w <= weeks; w++) {
    const today = addDays('2027-01-12', (w - 1) * 7);
    const phase = phaseAt(w);
    const p = prescribe({ gym, exercise: e, role: x.role, phase, today, history, records: [], layoff: 'longer', breakDays: 4 });
    const form = 1 + r.normal(0.03);
    let plan = p.sets.filter((s) => s.kind !== 'warmup');
    const planned = plan.map((s) => s.reps);
    const sets: LoggedSet[] = [];
    for (let k = 0; k < plan.length; k++) {
      const s = plan[k];
      const load = x.bands ? x.bands[rungOf(rungs, s)] : s.weight;
      // Every set done takes a little away from the next one.
      const can = Math.max(1, (load ? 30 * ((max * form) / load - 1) : own * form) * (1 - 0.05 * k));
      const reps = Math.max(1, Math.min(s.reps, Math.floor(can)));
      const real = Math.floor(can) - reps;
      const said = reps < s.reps ? 0 : Math.max(0, Math.min(5, real + Math.round(r.normal(0.6))));
      const set: LoggedSet = { kind: 'work', weight: s.weight, band: s.band, reps, reserve: s.ask ? said : undefined };
      sets.push(set);
      const a = adjustAfterSet(gym, e, p, phase, set, k < plan.length - 1);
      if (a) plan = plan.map((q, j) => (j > k ? { ...q, weight: a.weight ?? q.weight, band: a.band ?? q.band, reps: a.reps ?? q.reps } : q));
    }
    const h: ExerciseHistory = { day: today, exerciseId: x.id, role: x.role, reps: p.reps, base: p.base, sets, reentry: phase.type === 'reentry', back: p.back };
    history.push(h);
    const end = sets.at(-1)!;
    sessions.push({ n: w, weight: end.weight, band: end.band, reps: sets.map((s) => s.reps), planned, left: end.reserve ?? 0, below: sets.some((s) => s.reps < p.reps[0]), offered: gettingLight(gym, e, h) });
    // Getting stronger, quicker at the start.
    max *= w <= 6 ? 1.015 : 1.008;
    own *= w <= 6 ? 1.03 : 1.015;
  }
  return { person, exercise: x, sessions };
}

export interface LightResult {
  id: string;
  name: string;
  person: Person;
  runs: number;
  /** In how many runs the first session with fewer than 5 left came by session 4. */
  hardBy4: number;
  /** Share of all sessions with nothing left, and with fewer reps than the range. */
  empty: number;
  below: number;
  /** Share of sessions after week 6 that ended with 5 or more left and nothing harder on offer. */
  easyAfter6: number;
  /** Runs that were still at "5 or more left" from session 7 on without ever being offered something harder. */
  stuck: number;
  /** The middle run's last session. */
  end: string;
}

export function lightResult(person: Person, x: LightExercise, runs = 60): LightResult {
  const all = Array.from({ length: runs }, (_, k) => simulateLight(person, x, k + 1));
  const sessions = all.flatMap((a) => a.sessions);
  const late = all.flatMap((a) => a.sessions.filter((s) => s.n > 6));
  const last = all.map((a) => a.sessions.at(-1)!);
  const rungs = ladder(presetGym(), libraryExercise(x.id)!);
  const key = (s: LightSession) => rungOf(rungs, s) * 100 + s.reps.at(-1)!;
  const mid = [...last].sort((a, b) => key(a) - key(b))[Math.floor(runs / 2)];
  return {
    id: x.id,
    name: libraryExercise(x.id)!.name,
    person,
    runs,
    hardBy4: all.filter((a) => a.sessions.slice(0, 4).some((s) => s.left < 5)).length / runs,
    empty: sessions.filter((s) => s.left === 0).length / sessions.length,
    below: sessions.filter((s) => s.below).length / sessions.length,
    easyAfter6: late.filter((s) => s.left >= 5 && !s.offered).length / late.length,
    stuck: all.filter((a) => a.sessions.every((s) => s.left >= 5) && !a.sessions.slice(0, 7).some((s) => s.offered)).length / runs,
    end: `${mid.weight !== undefined ? `${mid.weight} kg × ` : mid.band ? `${mid.band} × ` : ''}${mid.reps.at(-1)}`,
  };
}
