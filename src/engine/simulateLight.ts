import { addDays } from '../lib/day';
import type { EasyStep } from './easy';
import { presetGym } from './gym';
import { libraryExercise } from './library';
import { adjustAfterSet, afterCalibration, barIsLight, calibrationNext, prescribe } from './prescribe';
import { rng } from './simulate';
import { gettingLight, isSmall, ladder, rungOf } from './small';
import { CALIBRATION_MANY } from './tuning';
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
  // Dumbbells in every role. In a heavy slot after a swap, say because the bench press hurts.
  { id: 'db-bench', role: 'heavy', max: 27 },
  { id: 'seated-db-press', role: 'heavy', max: 20.5 },
  { id: 'goblet-squat', role: 'heavy', max: 45 },
  { id: 'seated-db-press', role: 'light', max: 20.5 },
  { id: 'db-bench', role: 'light', max: 27 },
  { id: 'db-curl', role: 'accessory', max: 15 },
  { id: 'overhead-extension', role: 'accessory', max: 16.5 },
  { id: 'reverse-fly', role: 'accessory', max: 7 },
  { id: 'lateral-raise', role: 'accessory', max: 9 },
  { id: 'split-squat', role: 'accessory', max: 24 },
  { id: 'db-row', role: 'accessory', max: 34 },
  { id: 'band-pull-apart', role: 'accessory', max: 14, bands: [6, 9, 13] },
  { id: 'band-row', role: 'accessory', max: 34, bands: [12, 20, 30] },
  { id: 'dead-bug', role: 'accessory', reps: 12 },
  { id: 'push-up', role: 'heavy', reps: 15 },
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
  /** A heavier one was in the plan and too much, so it went back to this one. */
  tried: boolean;
}
export interface LightRun {
  person: Person;
  exercise: LightExercise;
  sessions: LightSession[];
}

/** Four easy weeks, one session each, then the normal rules. */
const phaseAt = (week: number): TrainingPhase => (week <= 4 ? { type: 'reentry', step: week as EasyStep } : { type: 'maintain' });

export function simulateLight(person: Person, x: LightExercise, seed: number, weeks = 16, gym = presetGym()): LightRun {
  const r = rng(seed * 7919 + x.id.length * 131 + Math.round(person.of * 100));
  const e = libraryExercise(x.id)!;
  const rungs = ladder(gym, e);
  let max = (x.max ?? 0) * person.of * (1 + r.normal(0.08));
  let own = (x.reps ?? 0) * person.of * (1 + r.normal(0.08));
  const history: ExerciseHistory[] = [];
  const sessions: LightSession[] = [];
  for (let w = 1; w <= weeks; w++) {
    const today = addDays('2027-01-12', (w - 1) * 7);
    const phase = phaseAt(w);
    const p = prescribe({ gym, exercise: e, role: x.role, phase, today, history, records: [], breakDays: 4 });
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
      const set: LoggedSet = { kind: s.kind, weight: s.weight, band: s.band, reps, reserve: s.ask ? (p.finding && real >= CALIBRATION_MANY ? CALIBRATION_MANY : said) : undefined };
      sets.push(set);
      // A dumbbell in a heavy slot finds its weight with test sets, like a barbell lift (session.ts does the same).
      if (s.kind === 'calibration') {
        const step = calibrationNext(gym, e, sets, p.finding);
        plan = [...plan.slice(0, k + 1), ...('next' in step ? [{ ...s, weight: step.next }] : afterCalibration(gym, e, p, sets).sets)];
        continue;
      }
      const a = adjustAfterSet(gym, e, p, phase, set, k < plan.length - 1);
      if (a) plan = plan.map((q, j) => (j > k ? { ...q, weight: a.weight ?? q.weight, band: a.band ?? q.band, reps: a.reps ?? q.reps } : q));
    }
    const h: ExerciseHistory = { day: today, exerciseId: x.id, role: x.role, reps: p.reps, base: p.base, sets, ...(phase.type === 'reentry' && { reentry: true, easy: phase.step }), back: p.back };
    history.push(h);
    // In a heavy slot the heavy set decides, not the lighter ones after it.
    const end = sets.find((s) => s.kind === 'heavy') ?? sets.at(-1)!;
    sessions.push({ n: w, weight: end.weight, band: end.band, reps: sets.map((s) => s.reps), planned, left: end.reserve ?? 0, below: sets.some((s) => s.reps < p.reps[0]), offered: isSmall(e) ? gettingLight(gym, e, h) : barIsLight(gym, e, h), tried: sets.some((s) => s.kind !== 'lighter' && rungOf(rungs, s) > rungOf(rungs, end)) });
    // Getting stronger, quicker at the start.
    max *= w <= 6 ? 1.015 : 1.008;
    own *= w <= 6 ? 1.03 : 1.015;
  }
  return { person, exercise: x, sessions };
}

export interface LightResult {
  exercise: LightExercise;
  name: string;
  person: Person;
  runs: number;
  /** In how many runs the first session with fewer than 5 left came by session 4. */
  hardBy4: number;
  /** Share of all sessions with nothing left, and with fewer reps than the range. */
  empty: number;
  below: number;
  /** The most sessions in a row, in any run, that ended with 5 or more left while nothing harder was offered or tried. */
  easyInARow: number;
  /** In how many runs 25 reps with the heaviest came up, so something harder was offered; the middle one's session. */
  offered: number;
  offeredIn?: number;
  /** The middle run's last session. */
  end: string;
}

const middle = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

export function lightResult(person: Person, x: LightExercise, runs = 60): LightResult {
  const all = Array.from({ length: runs }, (_, k) => simulateLight(person, x, k + 1));
  const sessions = all.flatMap((a) => a.sessions);
  const last = all.map((a) => a.sessions.at(-1)!);
  const rungs = ladder(presetGym(), libraryExercise(x.id)!);
  const key = (s: LightSession) => rungOf(rungs, s) * 100 + s.reps.at(-1)!;
  const mid = [...last].sort((a, b) => key(a) - key(b))[Math.floor(runs / 2)];
  const offers = all.flatMap((a) => a.sessions.find((s) => s.offered)?.n ?? []);
  return {
    exercise: x,
    name: libraryExercise(x.id)!.name,
    person,
    runs,
    hardBy4: all.filter((a) => a.sessions.slice(0, 4).some((s) => s.left < 5)).length / runs,
    empty: sessions.filter((s) => s.left === 0).length / sessions.length,
    below: sessions.filter((s) => s.below).length / sessions.length,
    easyInARow: Math.max(
      ...all.map((a) => {
        // Once it's offered it stays my choice: "Keep it as it is" is a full answer.
        const until = a.sessions.findIndex((s) => s.offered);
        let run = 0;
        return Math.max(0, ...(until < 0 ? a.sessions : a.sessions.slice(0, until)).map((s) => (run = s.left >= 5 && !s.tried ? run + 1 : 0)));
      }),
    ),
    offered: offers.length / runs,
    offeredIn: offers.length > runs / 2 ? middle(offers) : undefined,
    end: `${mid.weight !== undefined ? `${mid.weight} kg × ` : mid.band ? `${mid.band} × ` : ''}${mid.reps.at(-1)}`,
  };
}

/** What must hold (Stage 10, D1). */
export const LIGHT_LIMITS = { easyInARow: 6, below: 0.12 } as const;

const ROLE_WORDS: Record<Role, string> = { heavy: 'heavy slot', light: 'second lift', accessory: 'accessory' };
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** The part of docs/simulation.md about dumbbells, bands and bodyweight. */
export function lightMarkdown(results: LightResult[]): string {
  const gym = presetGym();
  const rungs = ladder(gym, libraryExercise('db-curl')!);
  const worst = (f: (r: LightResult) => number) => results.reduce((a, b) => (f(b) > f(a) ? b : a));
  const easy = worst((r) => r.easyInARow);
  const below = worst((r) => r.below);
  const says = (r: LightResult) => `${r.person.name.toLowerCase()}, ${r.name.toLowerCase()}`;
  return [
    `## Dumbbells, bands and bodyweight, with ${rungs.at(-1)!.weight} kg as the heaviest dumbbell`,
    '',
    `16 weeks, once a week, ${results[0].runs} runs each, for a lighter, an average and a stronger person. They do what the app asks as far as they can, and answer “how many more?” about right, sometimes one off.`,
    '',
    `- Nobody ended more than ${easy.easyInARow} sessions in a row with 5 or more left without being offered something harder, or trying it and finding it too much (${says(easy)}; at most ${LIGHT_LIMITS.easyInARow} allowed).`,
    `- Fewer reps than the range in at most ${pct(below.below)} of anyone’s sessions (${says(below)}; at most ${pct(LIGHT_LIMITS.below)} allowed).`,
    '- Where it says “offered”, all sets reached 25 reps with the heaviest dumbbell or band, and the app offered something harder. The person here keeps it as it is.',
    '',
    '| Exercise | Role | Person | Hard by session 4 | 0 left | Below the range | Easy in a row, at most | Week 16 (middle run) |',
    '|---|---|---|---|---|---|---|---|',
    ...results.map((r) => `| ${r.name} | ${ROLE_WORDS[r.exercise.role]} | ${r.person.name.replace(' person', '')} | ${Math.round(r.hardBy4 * 100)}% | ${pct(r.empty)} | ${pct(r.below)} | ${r.easyInARow} | ${r.end}${r.offeredIn ? `, offered in week ${r.offeredIn}` : ''} |`),
    '',
  ].join('\n');
}
