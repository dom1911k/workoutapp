import { describe, expect, it } from 'vitest';
import { addDays } from '../lib/day';
import { endMove, learnMaintenance, learnNote, slopePerDay, type LearnDay } from './maintenance';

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

  it('never reaches back past day 8 of the phase, and needs 14 days (0.22.1; it was 28)', () => {
    const d = data(40, 2200, -0.5);
    const r = learnMaintenance({ today, ...d, earliest: addDays(today, -13), current: 2500 });
    expect(r.updated).toBe(false);
    if (!r.updated) expect(r.reason).toMatch(/Only 13 usable days .* needs 14/);
    const ok = learnMaintenance({ today, ...d, earliest: addDays(today, -14), current: 2500 });
    expect(ok.updated && ok.days).toBe(14);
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

describe('§7 what’s missing to learn it (0.22.1)', () => {
  /** n usable days up to yesterday; the first `w` have a weigh-in and the first `c` are complete. */
  const input = (n: number, w: number, c: number) => {
    const days = Array.from({ length: n }, (_, k) => addDays(today, k - n));
    return {
      today,
      earliest: days[0],
      current: 2500,
      days: days.map((day, k): LearnDay => ({ day, complete: k < c, kcal: 2200 })),
      weighIns: days.slice(0, w).map((day) => ({ day, kg: 85 })),
    };
  };
  const note = (n: number, w: number, c: number, left?: number) => learnNote(input(n, w, c), { used: 2500, left });

  it('says how many more, in one line', () => {
    expect(note(10, 4, 8)).toBe('3 more weigh-ins, then Rack can work out what you really burn.');
    expect(note(11, 6, 6)).toBe('4 more complete days, then Rack can work out what you really burn.');
    expect(note(10, 4, 5, 30)).toBe('4 more weigh-ins and 5 more complete days, then Rack can work out what you really burn.');
    expect(note(20, 9, 14)).toBe('2 more weigh-ins, then Rack can work out what you really burn.');
  });
  it('is true once they’re there, whatever the numbers', () => {
    for (let n = 5; n <= 28; n++)
      for (let w = 0; w <= n; w += 2)
        for (let c = 0; c <= n; c += 3) {
          const text = note(n, w, c);
          const i = input(n, w, c);
          if (!text) {
            // Nothing to say: it can be learned, or only days are missing.
            expect(learnMaintenance(i).updated || n < 14, `${n} days, ${w} weigh-ins, ${c} complete`).toBe(true);
            continue;
          }
          const more = (what: string) => Number(text.match(new RegExp(`(\\d+) more ${what}`))?.[1] ?? 0);
          const next = Math.max(more('weigh-in'), more('complete day'), 14 - n);
          // From now on every day has both.
          let ok = false;
          for (let k = 1; k <= next && !ok; k++) {
            const later = Array.from({ length: k }, (_, x) => addDays(today, x));
            ok = learnMaintenance({ ...i, today: addDays(today, k), days: [...i.days, ...later.map((day): LearnDay => ({ day, complete: true, kcal: 2200 }))], weighIns: [...i.weighIns, ...later.map((day) => ({ day, kg: 85 }))] }).updated;
          }
          expect(ok, `${n} days, ${w} weigh-ins, ${c} complete: ${text}`).toBe(true);
        }
  });
  it('today isn’t over: its food neither counts as complete nor as missing', () => {
    const i = input(14, 14, 9);
    expect(learnMaintenance(i).updated).toBe(false); // 9 of 14
    const last = i.days[13];
    const open = { ...i, days: [...i.days.slice(0, 13), { ...last, open: true, complete: true, kcal: 300 }] };
    const r = learnMaintenance(open); // 9 of 13, and today's 300 kcal so far stay out of the average
    expect(r).toMatchObject({ updated: true, days: 14, complete: 9, avgKcal: 2200 });
    // 8 of 13: tomorrow it's 14 days without the last one, which need 10.
    const eight = { ...open, days: open.days.map((d, k) => (k === 8 ? { ...d, complete: false } : d)) };
    expect(learnNote(eight, { used: 2500 })).toBe('2 more complete days, then Rack can work out what you really burn.');
  });
  it('the last easy week ends before there are enough: says that it stays as it is', () => {
    expect(note(13, 4, 11, 1)).toBe('3 weigh-ins short to work out what you really burn, so it stays at about 2,500 kcal for now.');
    expect(note(13, 11, 9, 1)).toBeUndefined();
    expect(note(13, 5, 7, 1)).toBe('2 weigh-ins and 3 complete days short to work out what you really burn, so it stays at about 2,500 kcal for now.');
  });
  it('says nothing when it can be learned, when only days are missing, right after a phase began, or without Full tracking', () => {
    expect(note(14, 7, 10)).toBeUndefined();
    expect(note(10, 9, 9)).toBeUndefined();
    expect(note(4, 0, 0)).toBeUndefined();
    // Two easy weeks are too short for it anyway.
    expect(note(6, 0, 0, 1)).toBeUndefined();
    expect(learnNote({ ...input(14, 2, 12), frozen: true }, { used: 2500 })).toBeUndefined();
  });
  it('the next phase only moves when it’s worth it', () => {
    const r = learnMaintenance({ today, ...data(14, 2200, -0.5), current: 2500, earliest: addDays(today, -14) });
    expect(endMove(r, 2500)).toBe(130);
    expect(endMove(r, 2590)).toBeUndefined();
    expect(endMove(undefined, 2500)).toBeUndefined();
    expect(endMove({ updated: false, next: 2700, reason: '' }, 2500)).toBeUndefined();
  });
});
