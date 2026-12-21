import { describe, expect, it } from 'vitest';
import { addDays } from '../lib/day';
import { learnMaintenance, slopePerDay, type LearnDay } from './maintenance';

const today = '2027-03-07';
/** n days before today, eating `kcal`, losing `perWeek` kg a week from 85 kg. */
function data(n: number, kcal: number, perWeek: number, o: { completeEvery?: number; weighEvery?: number; pausedFrom?: number } = {}) {
  const days: LearnDay[] = [];
  const weighIns: { day: string; kg: number }[] = [];
  for (let k = n; k >= 1; k--) {
    const day = addDays(today, -k);
    const i = n - k;
    days.push({ day, complete: i % (o.completeEvery ?? 1) === 0, kcal, paused: o.pausedFrom !== undefined && k <= o.pausedFrom });
    if (i % (o.weighEvery ?? 1) === 0) weighIns.push({ day, kg: 85 + (perWeek / 7) * i });
  }
  return { days, weighIns };
}

describe('§7 learned "what you burn"', () => {
  it('a straight line through the raw weigh-ins', () => {
    expect(slopePerDay([{ day: '2027-01-01', kg: 80 }, { day: '2027-01-08', kg: 79.3 }])).toBeCloseTo(-0.1);
  });

  it('eating 2,200 and losing 0.5 kg a week means burning about 2,750', () => {
    const r = learnMaintenance({ today, ...data(28, 2200, -0.5), current: 2500 });
    expect(r.updated).toBe(true);
    if (!r.updated) return;
    expect(r.learned).toBe(2750);
    // Halfway would be +125: allowed.
    expect(r.next).toBe(2630);
    expect(r.days).toBe(28);
  });

  it('moves at most 150 kcal a week', () => {
    const r = learnMaintenance({ today, ...data(28, 2200, -0.5), current: 2000 });
    expect(r.next).toBe(2150);
  });

  it('uses at most the last 28 days', () => {
    const r = learnMaintenance({ today, ...data(60, 2200, -0.5), current: 2750 });
    expect(r.updated && r.days).toBe(28);
  });

  it('never reaches back past day 8 of the phase, and needs all 28 days (changed 21 December 2026)', () => {
    const d = data(40, 2200, -0.5);
    const r = learnMaintenance({ today, ...d, earliest: addDays(today, -21), current: 2500 });
    expect(r.updated).toBe(false);
    if (!r.updated) expect(r.reason).toMatch(/needs 28/);
    const ok = learnMaintenance({ today, ...d, earliest: addDays(today, -28), current: 2500 });
    expect(ok.updated && ok.days).toBe(28);
  });

  it('paused days never count', () => {
    const r = learnMaintenance({ today, ...data(28, 2200, -0.5, { pausedFrom: 20 }), current: 2500 });
    expect(r.updated).toBe(false); // 8 days left
  });

  it('needs two thirds of the days complete, and half with a weigh-in; otherwise keeps the old value and says what is missing', () => {
    const few = learnMaintenance({ today, ...data(28, 2200, -0.5, { completeEvery: 2 }), current: 2500 });
    expect(few).toEqual({ updated: false, next: 2500, reason: '14 complete days of 28; it needs 19.' });
    const fewW = learnMaintenance({ today, ...data(28, 2200, -0.5, { weighEvery: 3 }), current: 2500 });
    expect(fewW).toEqual({ updated: false, next: 2500, reason: '10 weigh-ins in 28 days; it needs 14.' });
  });

  it('stays frozen with Light or Off tracking', () => {
    const r = learnMaintenance({ today, ...data(28, 2200, -0.5), current: 2500, frozen: true });
    expect(r.updated).toBe(false);
    expect(r.next).toBe(2500);
  });
});
