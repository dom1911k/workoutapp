import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findingStats, heavyStats, reversals, simulateAll, simulationMarkdown } from './simulate';
import { heaviestDumbbell, presetGym } from './gym';
import { libraryExercise } from './library';
import { LIGHT_EXERCISES, LIGHT_LIMITS, lightMarkdown, lightResult, PEOPLE } from './simulateLight';

describe('§12 simulation: 16 weeks, 8 made-up people, 10 runs each', () => {
  const all = simulateAll(10);
  const light = LIGHT_EXERCISES.flatMap((x) => PEOPLE.map((p) => lightResult(p, x)));
  const byId = (id: string) => all.find((runs) => runs[0].user.id === id)!;

  it('writes the readable table when asked (npm run simulation)', () => {
    if (process.env.SIMULATION_TABLE) writeFileSync(process.env.SIMULATION_TABLE, simulationMarkdown(all, simulateAll(60), lightMarkdown(light)));
    expect(all).toHaveLength(8);
  }, 60_000);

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

  it('after a 2-week vacation: an easy week, then one plate step a session, so bench and squat are back at their weights from before in week 4 to 8 (§5.4, changed 31 December 2026; it was week 2)', () => {
    for (const r of byId('vacation'))
      for (const week of [r.backIn?.bench, r.backIn?.squat]) {
        expect(week).toBeGreaterThanOrEqual(4);
        expect(week).toBeLessThanOrEqual(8);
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
