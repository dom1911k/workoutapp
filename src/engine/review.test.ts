import { describe, expect, it } from 'vitest';
import { falling, outsideBand, reviewCards, suggest, type ReviewInput, type ReviewWeek } from './review';

const wk = (o: Partial<ReviewWeek> = {}): ReviewWeek => ({ monday: '2027-03-01', sessions: 4, weighIns: 5, completeDays: 6, activeDays: 7, trendPct: -0.5, avgKcal: 2200, avgProtein: 165, regular: 0.9, ...o });
const base = (o: Partial<ReviewInput> = {}): ReviewInput => ({
  phase: { type: 'cut', day: 30, tracking: 'full' },
  weeks: [wk(), wk(), wk(), wk()],
  lifts: [
    { name: 'Bench press', weeks: [80, 81, 82, 83] },
    { name: 'Squat', weeks: [100, 100, 101, 102] },
  ],
  pain: [],
  size: 'full',
  threeDay: false,
  target: { kcal: 2200, floor: 2000, protein: 170 },
  burn: { used: 2700 },
  kg: 85,
  ...o,
});

describe('§8 weekly review suggestion: the first rule that applies', () => {
  it('10: regular, on trend, lifts rising → nothing to change, said clearly', () => {
    const s = suggest(base());
    expect(s).toMatchObject({ rule: 10, kind: 'none', change: false });
    expect(s.text).toMatch(/Nothing to change/);
  });

  it('nothing applies → "Keep going, nothing to change"', () => {
    const s = suggest(base({ lifts: [{ name: 'Bench press', weeks: [80, 80, 80, 80] }] }));
    expect(s).toMatchObject({ rule: 0, text: 'Keep going, nothing to change.' });
  });

  it('1: repeated pain wins over everything', () => {
    const s = suggest(base({ pain: [{ exerciseId: 'bench', name: 'Bench press', days: 2 }], weeks: [wk({ weighIns: 0 })] }));
    expect(s).toMatchObject({ rule: 1, kind: 'pain', exerciseId: 'bench', change: true });
    expect(suggest(base({ pain: [{ exerciseId: 'bench', name: 'Bench press', days: 1 }] })).rule).toBe(10);
  });

  it('2: eating too little → add a snack (only with Full tracking)', () => {
    const tl = { under: 500, days: 3, snackKcal: 260, snackOn: false };
    expect(suggest(base({ tooLittle: tl }))).toMatchObject({ rule: 2, kind: 'snack', text: 'A snack of about 260 kcal would help.', change: true });
    // Switched on already: nothing to change, only said.
    expect(suggest(base({ tooLittle: { ...tl, snackOn: true } }))).toMatchObject({ rule: 2, text: 'A bigger snack, or a little more at each meal, would help.', change: false });
    expect(suggest(base({ tooLittle: tl, phase: { type: 'maintain', day: 30, tracking: 'light' } })).rule).not.toBe(2);
  });

  it('3: under 3 sessions two weeks in a row → smaller, never "try harder"', () => {
    const s = suggest(base({ weeks: [wk(), wk(), wk({ sessions: 2 }), wk({ sessions: 1 })] }));
    expect(s).toMatchObject({ rule: 3, kind: 'smaller', smaller: ['short', 'three-day'] });
    expect(s.text).not.toMatch(/harder|more sessions/i);
    // Already short and on 3 days: Minimum.
    expect(suggest(base({ size: 'short', threeDay: true, weeks: [wk({ sessions: 2 }), wk({ sessions: 2 })] })).smaller).toEqual(['minimum']);
    // One low week isn't enough; a week with a pause doesn't count.
    expect(suggest(base({ weeks: [wk(), wk({ sessions: 1 })] })).rule).not.toBe(3);
    expect(suggest(base({ weeks: [wk({ sessions: 1, activeDays: 3 }), wk({ sessions: 1 })] })).rule).not.toBe(3);
  });

  it('4: too little data → the one thing to log more, nothing else changes', () => {
    const few = suggest(base({ weeks: [wk({ trendPct: -1.2 }), wk({ trendPct: -1.2, weighIns: 2 })] }));
    expect(few).toMatchObject({ rule: 4, kind: 'log-more', change: false });
    expect(few.text).toMatch(/weigh in on 3 mornings/);
    const meals = suggest(base({ weeks: [wk(), wk({ completeDays: 3 })], missingMeal: { name: 'Dinner', days: 3 } }));
    expect(meals.text).toMatch(/log dinner/);
    expect(meals.reason).toMatch(/dinner was missing on 3/);
    // Light tracking doesn't need complete days.
    expect(suggest(base({ phase: { type: 'maintain', day: 30, tracking: 'light' }, weeks: [wk({ completeDays: 0, trendPct: 0 })] })).rule).not.toBe(4);
  });

  it('5: the first 2 weeks of a phase change nothing', () => {
    const s = suggest(base({ phase: { type: 'cut', day: 14, tracking: 'full' }, weeks: [wk({ trendPct: -1.5 }), wk({ trendPct: -1.5 })] }));
    expect(s).toMatchObject({ rule: 5, change: false });
  });

  it('6: Cut losing faster than 0.75 % a week for 2 weeks → +100 (up to 1 %) or +150 (faster)', () => {
    expect(suggest(base({ weeks: [wk({ trendPct: -0.8 }), wk({ trendPct: -0.9 })] }))).toMatchObject({ rule: 6, kcal: 100 });
    expect(suggest(base({ weeks: [wk({ trendPct: -0.8 }), wk({ trendPct: -1.1 })] }))).toMatchObject({ rule: 6, kcal: 150 });
    expect(suggest(base({ weeks: [wk({ trendPct: -0.5 }), wk({ trendPct: -1.1 })] })).rule).not.toBe(6);
    expect(suggest(base({ phase: { type: 'maintain', day: 30, tracking: 'full' }, weeks: [wk({ trendPct: -0.8 }), wk({ trendPct: -0.9 })] })).rule).not.toBe(6);
  });

  it('7: Cut, two main lifts falling for 2 weeks → fewer accessory sets; +100 if weight falls fast too', () => {
    const lifts = [
      { name: 'Bench press', weeks: [84, 83, 82] },
      { name: 'Squat', weeks: [104, 102, 100] },
    ];
    expect(suggest(base({ lifts }))).toMatchObject({ rule: 7, kind: 'accessories', kcal: undefined });
    expect(suggest(base({ lifts, weeks: [wk(), wk({ trendPct: -0.9 })] }))).toMatchObject({ rule: 7, kcal: 100 });
    expect(falling({ name: 'x', weeks: [84, 85, 82] })).toBe(false);
    expect(falling({ name: 'x', weeks: [84, undefined, 82] })).toBe(false);
    // An easy week (5 or more left) only says "at least this much", so it's no loss.
    expect(falling({ name: 'x', weeks: [84, 83, 82], open: [false, false, true] })).toBe(false);
    expect(falling({ name: 'x', weeks: [84, 83, 82], open: [true, false, false] })).toBe(true);
    // Heavier with fewer reps is how the plan goes up, whatever the estimate says (31 December 2026).
    expect(falling({ name: 'x', weeks: [84, 82, 80], heaviest: [70, 70, 72.5] })).toBe(false);
    expect(falling({ name: 'x', weeks: [84, 82, 80], heaviest: [70, 70, 67.5] })).toBe(true);
    expect(reviewCards(base({ lifts: [{ name: 'Overhead press', weeks: [51, 49], heaviest: [37.5, 40] }] })).training).toMatch(/Overhead press holding\./);
    expect(reviewCards(base({ lifts: [{ name: 'Overhead press', weeks: [51, 49], heaviest: [40, 40] }] })).training).toMatch(/Overhead press down\./);
  });

  it('8: Light tracking and the trend outside the band 3 weeks → 2 weeks of Full tracking', () => {
    const m = { type: 'maintain' as const, day: 40, tracking: 'light' as const };
    expect(suggest(base({ phase: m, weeks: [wk({ trendPct: 0.4 }), wk({ trendPct: 0.5 }), wk({ trendPct: 0.4 })] }))).toMatchObject({ rule: 8, kind: 'full-tracking' });
    expect(suggest(base({ phase: m, weeks: [wk({ trendPct: 0.4 }), wk({ trendPct: 0.1 }), wk({ trendPct: 0.4 })] })).rule).not.toBe(8);
    expect(outsideBand('reentry', [wk({ trendPct: 2 }), wk({ trendPct: 2 }), wk({ trendPct: 2 })], 3)).toBeUndefined();
  });

  it('9: two weekly checks in a row say the target is 100+ off → move by the smaller, up to 150 kcal', () => {
    const s = suggest(base({ burn: { used: 2700, learned: 2950, before: 2900 } }));
    expect(s).toMatchObject({ rule: 9, kind: 'burn', kcal: 150, change: true });
    expect(s.reason).toMatch(/Two weekly checks in a row/);
    expect(suggest(base({ burn: { used: 2700, learned: 2950, before: 2820 } }))).toMatchObject({ rule: 9, kcal: 120 });
    expect(suggest(base({ burn: { used: 2700, learned: 2620, before: 2580 } })).rule).toBe(10); // 80 off: fine
    expect(suggest(base({ burn: { used: 2700, learned: 2580, before: 2560 } }))).toMatchObject({ rule: 9, kcal: -120 });
  });

  it('9: one check alone, or two that disagree, change nothing (changed 21 December 2026)', () => {
    expect(suggest(base({ burn: { used: 2700, learned: 2950 } })).rule).toBe(10);
    // 0.22.1: a change isn’t taken back within 3 weeks; the same way again is fine.
    expect(suggest(base({ burn: { used: 2700, learned: 2950, before: 2900 }, moved: [-100] })).rule).toBe(10);
    expect(suggest(base({ burn: { used: 2700, learned: 2950, before: 2900 }, moved: [100] }))).toMatchObject({ rule: 9, kcal: 150 });
    expect(suggest(base({ burn: { used: 2700, learned: 2950, before: 2750 } })).rule).toBe(10);
    expect(suggest(base({ burn: { used: 2700, learned: 2950, before: 2550 } })).rule).toBe(10);
  });

  it('9: the trend outside the band 3 weeks with food logged well → move the target the right way', () => {
    const s = suggest(base({ weeks: [wk({ trendPct: -0.1 }), wk({ trendPct: -0.1 }), wk({ trendPct: -0.15 })] }));
    expect(s.rule).toBe(9);
    expect(s.kcal!).toBeLessThan(0);
    expect(s.kcal!).toBeGreaterThanOrEqual(-150);
  });

  it('9: a Cut aims at the pace I chose, and a gentle one isn’t called too slow (31 December 2026)', () => {
    const weeks = (pct: number) => [wk({ trendPct: pct }), wk({ trendPct: pct }), wk({ trendPct: pct })];
    const phase = (pace?: 'gentle' | 'faster') => ({ type: 'cut' as const, day: 30, tracking: 'full' as const, pace });
    // −0.24 % a week at 85 kg: about 100 kcal from the gentle pace, 240 from the faster one.
    expect(suggest(base({ phase: phase(), weeks: weeks(-0.24) }))).toMatchObject({ rule: 9, kcal: -100 });
    expect(suggest(base({ phase: phase('faster'), weeks: weeks(-0.24) }))).toMatchObject({ rule: 9, kcal: -150 });
    for (const p of [-0.25, -0.35, -0.5, -0.75]) expect(suggest(base({ phase: phase('gentle'), weeks: weeks(p) })).rule).toBe(10);
  });

  it('9: never below the floor', () => {
    const atFloor = suggest(base({ target: { kcal: 2000, floor: 2000, protein: 170 }, weeks: [wk({ trendPct: 0 }), wk({ trendPct: 0 }), wk({ trendPct: 0 })] }));
    expect(atFloor).toMatchObject({ rule: 9, change: false });
    expect(atFloor.text).toMatch(/as low as it goes/);
    const near = suggest(base({ target: { kcal: 2060, floor: 2000, protein: 170 }, weeks: [wk({ trendPct: 0 }), wk({ trendPct: 0 }), wk({ trendPct: 0 })] }));
    expect(near.kcal).toBe(-60);
  });
});

describe('§8 the cards', () => {
  it('training, food and weight in plain words', () => {
    const c = reviewCards(base());
    expect(c.training).toBe('4 sessions this week. Bench press and Squat up.');
    // Lower than last week, but with 5 or more left: that isn't "down".
    const easy = base({ lifts: [{ name: 'Bench press', weeks: [63, 59.5], open: [false, true] }, { name: 'Squat', weeks: [90, 84], open: [true, false] }] });
    expect(reviewCards(easy).training).toBe('4 sessions this week. Squat down.');
    // 70 kg × 6 with 5 left, then 75 kg × 6 with 2 left: 0.7 % less on paper, and nobody got weaker.
    const same = base({ lifts: [{ name: 'Squat', weeks: [95.67, 95], open: [false, false] }] });
    expect(reviewCards(same).training).toBe('4 sessions this week. Squat holding.');
    expect(falling({ name: 'x', weeks: [96, 95.4, 94.9] })).toBe(false);
    expect(c.food).toBe('About 2,200 kcal and 165 g protein on 6 complete days. No long gaps between meals.');
    expect(c.weight).toBe('Trend −0.50 % this week (−0.4 kg). Inside the expected band.');
  });
  it('says so when there is too little to say', () => {
    const c = reviewCards(base({ weeks: [wk({ completeDays: 0, weighIns: 1, trendPct: undefined, regular: undefined })] }));
    expect(c.food).toMatch(/No complete days/);
    expect(c.weight).toMatch(/not enough to say/);
  });
  it('the first week back says why the weight isn’t judged, and nothing is “−0.0 kg”', () => {
    expect(reviewCards(base({ weeks: [wk({ weighIns: 5, trendPct: undefined, afterPause: true })] })).weight).toBe('5 weigh-ins this week. The first week back isn’t judged: a break shifts a lot of water.');
    expect(reviewCards(base({ weeks: [wk({ trendPct: -0.03 })] })).weight).toContain('(0.0 kg)');
  });
});
