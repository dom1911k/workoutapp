import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { averageLost, findingStats, formulaMarkdown, formulaRuns, heavyStats, reversals, simulateAll, simulationMarkdown } from './simulate';
import { backMarkdown } from './simulateEasy';
import { heaviestDumbbell, presetGym } from './gym';
import { libraryExercise } from './library';
import { LIGHT_EXERCISES, LIGHT_LIMITS, lightMarkdown, lightResult, PEOPLE } from './simulateLight';

describe('§12 simulation: 16 weeks, 8 made-up people, 10 runs each', () => {
  const all = simulateAll(10);
  const light = LIGHT_EXERCISES.flatMap((x) => PEOPLE.map((p) => lightResult(p, x)));
  const byId = (id: string) => all.find((runs) => runs[0].user.id === id)!;

  it('writes the readable table when asked (npm run simulation)', () => {
    if (process.env.SIMULATION_TABLE) writeFileSync(process.env.SIMULATION_TABLE, simulationMarkdown(all, simulateAll(60), `${lightMarkdown(light).trimEnd()}\n\n${backMarkdown()}`, formulaMarkdown()));
    expect(all).toHaveLength(8);
  }, 180_000);

  it('the calorie target never goes below the floor, never changes without enough data, at most one change a week; no weight goes up after a failed session or pain, nobody pushed harder after missed sessions', () => {
    expect(all.flat().flatMap((r) => r.violations.map((v) => `${r.user.name} (seed ${r.seed}): ${v}`))).toEqual([]);
  });

  it('missed sessions only ever lead to "make it smaller"', () => {
    const twice = byId('twice');
    for (const r of twice) for (const s of r.suggestions) expect(['smaller', 'none', 'log-more', 'kcal', 'burn', 'snack', 'pain', 'full-tracking', 'accessories']).toContain(s.kind);
    expect(twice.filter((r) => r.suggestions.some((s) => s.kind === 'smaller')).length).toBeGreaterThanOrEqual(9);
  });

  it('the one who eats exactly on target never gets the "too little" alert', () => {
    expect(byId('exact').filter((r) => r.tooLittleDay !== undefined)).toHaveLength(0);
  });

  it('the one who eats 500 kcal too little gets it within 14 days in at least 9 of 10 runs', () => {
    expect(byId('too-little').filter((r) => r.tooLittleDay !== undefined && r.tooLittleDay < 14).length).toBeGreaterThanOrEqual(9);
  });

  it('after a 2-week vacation: an easy week, then two steps, so bench and squat are back at their weights from before in week 3 or 4 (§5.4, 0.22.1; with one plate step a session it was week 4 to 8)', () => {
    for (const r of byId('vacation'))
      for (const week of [r.backIn?.bench, r.backIn?.squat]) {
        expect(week).toBeGreaterThanOrEqual(3);
        expect(week).toBeLessThanOrEqual(4);
      }
  });

  it('“5 or more left” gets the consistent person’s bench to 60 kg or more in week 16 (§5.4 rule 4, changed 30 December 2026)', () => {
    expect(heavyStats(byId('consistent'), 'bench').week16).toBeGreaterThanOrEqual(60);
  });

  // In the three easy weeks the test sets are the workout: 3, 3 and 4 of them at most (31 December 2026).
  it('the test sets find everyone’s first weight without a failed set, and hardly ever with nothing left (§5.3, 30 December 2026)', () => {
    for (const lift of ['bench', 'squat'] as const) {
      const f = findingStats(all, lift);
      expect(f.tests).toBeGreaterThan(160);
      expect(f.failed).toBe(0);
      expect(f.empty / f.tests).toBeLessThanOrEqual(0.01);
      expect(f.most).toBeLessThanOrEqual(10);
    }
  });

  it('no calorie change is reversed within 3 weeks for the consistent person and the one on target (§8 rule 9, changed 21 December 2026)', () => {
    for (const id of ['consistent', 'exact']) for (const r of byId(id)) expect(reversals(r)).toEqual([]);
  });

  it('consistent person: a start 300 kcal off ends within 150 kcal of the truth by week 12 in at least 9 of 10 runs', () => {
    const ok = byId('consistent').filter((r) => r.week12?.learned !== undefined && Math.abs(r.week12.learned - r.week12.real) <= 150);
    expect(ok.length).toBeGreaterThanOrEqual(9);
  });

  // Stage 10, D1: dumbbells up to 12 kg in every role, bands and bodyweight, 60 runs each.
  const who = (r: (typeof light)[number]) => `${r.person.name}, ${r.name}, ${r.exercise.role}`;
  it('nobody stays at “5 or more left” for more than 6 sessions without being offered something harder', () => {
    expect(light.filter((r) => r.easyInARow > LIGHT_LIMITS.easyInARow).map((r) => `${who(r)}: ${r.easyInARow} in a row`)).toEqual([]);
  });
  it('and nobody falls below the range in more than 12 % of the sessions', () => {
    expect(light.filter((r) => r.below > LIGHT_LIMITS.below).map((r) => `${who(r)}: ${(r.below * 100).toFixed(1)} %`)).toEqual([]);
  });
  it('the heaviest dumbbell is 12 kg, and every role is in it', () => {
    const roles = (load: string) => new Set(LIGHT_EXERCISES.filter((x) => libraryExercise(x.id)!.load === load).map((x) => x.role));
    expect(heaviestDumbbell(presetGym())).toBe(12);
    expect([...roles('dumbbell')].sort()).toEqual(['accessory', 'heavy', 'light']);
    expect(roles('band').size && roles('bodyweight').size).toBeTruthy();
  });
});

// The table from the request, 31 December 2026. With 28 days the three rows were 0.8, 2.4 and 3.9 kg,
// and the first correction came in week 6 of the Cut. On a Tuesday start the Sunday review falls one
// day before the easy weeks end, so this is the harder of the two calendars.
describe('§7 learning what I burn before the Cut starts, planned loss about 2.4 kg (0.22.1)', () => {
  it.each([
    ['300 kcal too high', -300, 1.2, 1.9],
    ['right', 0, 2.2, 2.7],
    ['300 kcal too low', 300, 3, 3.6],
  ])('the formula is %s', (_, offset, least, most) => {
    const runs = formulaRuns(offset, 60, 1);
    expect(averageLost(runs)).toBeGreaterThanOrEqual(least);
    expect(averageLost(runs)).toBeLessThanOrEqual(most);
    // The first correction comes when the third easy week ends, never more than 150 kcal.
    const first = runs.map((r) => r.kcalChanges[0]).filter((c) => c?.phase === 'reentry');
    expect(first.length / runs.length).toBeGreaterThanOrEqual(0.7);
    for (const c of first) expect(Math.abs(c.kcal)).toBeLessThanOrEqual(150);
    expect(runs.flatMap((r) => r.violations)).toEqual([]);
  }, 30_000);
});
