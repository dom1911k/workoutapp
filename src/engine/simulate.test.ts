import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { heavyStats, reversals, simulateAll, simulationMarkdown } from './simulate';

describe('§12 simulation: 16 weeks, 8 made-up people, 10 runs each', () => {
  const all = simulateAll(10);
  const byId = (id: string) => all.find((runs) => runs[0].user.id === id)!;

  it('writes the readable table when asked (npm run simulation)', () => {
    if (process.env.SIMULATION_TABLE) writeFileSync(process.env.SIMULATION_TABLE, simulationMarkdown(all, simulateAll(60)));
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

  it('after a 2-week vacation, bench and squat are back at their weights from before by the 2nd week back (§5.4)', () => {
    for (const r of byId('vacation')) {
      expect(r.backIn?.bench).toBeLessThanOrEqual(2);
      expect(r.backIn?.squat).toBeLessThanOrEqual(2);
    }
  });

  it('“5 or more left” gets the consistent person’s bench to 60 kg or more in week 16 (§5.4 rule 4, changed 30 December 2026)', () => {
    expect(heavyStats(byId('consistent'), 'bench').week16).toBeGreaterThanOrEqual(60);
  });

  it('and stays safe alone: nobody ends a heavy bench with nothing left in more than 10 % of workouts, or below the range in more than 2 %', () => {
    for (const runs of all) {
      const h = heavyStats(runs, 'bench');
      expect(h.empty, `${runs[0].user.name}, 0 left`).toBeLessThanOrEqual(0.1);
      expect(h.below, `${runs[0].user.name}, below the range`).toBeLessThanOrEqual(0.02);
    }
  });

  it('no calorie change is reversed within 3 weeks for the consistent person and the one on target (§8 rule 9, changed 21 December 2026)', () => {
    for (const id of ['consistent', 'exact']) for (const r of byId(id)) expect(reversals(r)).toEqual([]);
  });

  it('consistent person: a start 300 kcal off ends within 150 kcal of the truth by week 12 in at least 9 of 10 runs', () => {
    const ok = byId('consistent').filter((r) => r.week12?.learned !== undefined && Math.abs(r.week12.learned - r.week12.real) <= 150);
    expect(ok.length).toBeGreaterThanOrEqual(9);
  });
});
