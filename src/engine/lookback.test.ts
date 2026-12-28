import { describe, expect, it } from 'vitest';
import { howFarBack, mondayOf, nextIn, noteToShow, summaryText, SUMMARY_ASK, timelineRows, wayBack, wayBackLine, wordCount, type SummaryInput } from './lookback';
import type { Pause, Phase } from './phases';
import { SUMMARY } from './tuning';
import type { ExerciseHistory } from './types';
import { trend } from './weight';

const h = (day: string, weight: number, reps: number, reserve = 2, light = false): ExerciseHistory => ({
  day,
  exerciseId: 'bench',
  role: 'heavy',
  reps: [4, 6],
  light,
  sets: [{ kind: 'heavy', weight, reps, reserve }],
});
const old = [{ exerciseId: 'bench', weight: 70, reps: 5, when: 'summer 2023', exact: false }];

describe('how far back the lifts are, in words (§10.2)', () => {
  const w = (now: number, then?: number) => ({ now, then, points: [] });
  it('takes the average of the lifts with an old best', () => {
    expect(howFarBack([w(61, 117), w(41, 73), w(74, 140), w(83, 165)])).toBe('about halfway back');
    expect(howFarBack([w(99, 100), w(40)])).toBe('back at your best');
    expect(howFarBack([w(88, 100)])).toBe('nearly all the way back');
    expect(howFarBack([w(110, 100)])).toBe('past your old best');
  });
  it('says nothing without old records', () => {
    expect(howFarBack([w(60), w(80)])).toBeUndefined();
    expect(howFarBack([])).toBeUndefined();
  });
});

describe('the way back (§9)', () => {
  it('then, at my return, now, and the line', () => {
    const hist = [h('2027-01-11', 42.5, 6), h('2027-01-04', 37.5, 6), h('2027-01-07', 40, 1, 0, true), h('2027-02-15', 52.5, 5)];
    const w = wayBack(hist, old);
    expect(w.atReturn?.day).toBe('2027-01-04');
    expect(w.points.map((p) => p.day)).toEqual(['2027-01-04', '2027-01-11', '2027-02-15']);
    expect(w.then).toBeCloseTo(70 * (1 + 5 / 30));
    expect(wayBackLine('Bench press', w, '2027-03-01')).toMatch(/^Bench press: \d+% of your best, from \d+% in January\.$/);
    // Soon after the return: the day, not the month.
    expect(wayBackLine('Bench press', w, '2027-01-20')).toMatch(/from \d+% on 4 Jan\.$/);
  });
  it('without an old best there is no percentage', () => {
    expect(wayBackLine('Bench press', wayBack([h('2027-01-04', 40, 6)], []), '2027-02-01')).toBeUndefined();
  });
});

describe('one of my notes, at the right moment (§9)', () => {
  const notes = [{ id: 'a', shownOn: '2027-01-01' }, { id: 'b' }, { id: 'c', shownOn: '2026-12-01' }];
  const base = { notes, today: '2027-02-08', lastWeekSessions: 1, lastWeekCounts: true };
  it('after a week with under 2 sessions: the one never shown first', () => {
    expect(noteToShow(base)).toBe('b');
    expect(noteToShow({ ...base, notes: notes.filter((n) => n.id !== 'b') })).toBe('c');
  });
  it('not after a normal week, nor for a week before my return or on a pause', () => {
    expect(noteToShow({ ...base, lastWeekSessions: 2 })).toBeUndefined();
    expect(noteToShow({ ...base, lastWeekCounts: false })).toBeUndefined();
  });
  it('after a longer gap without opening the app', () => {
    expect(noteToShow({ ...base, lastWeekSessions: 3, lastOpen: '2027-01-31' })).toBe('b');
    expect(noteToShow({ ...base, lastWeekSessions: 3, lastOpen: '2027-02-05' })).toBeUndefined();
  });
  it('at most once a week, and nothing without notes', () => {
    expect(noteToShow({ ...base, notes: [{ id: 'a', shownOn: '2027-02-03' }, { id: 'b' }] })).toBeUndefined();
    expect(noteToShow({ ...base, notes: [] })).toBeUndefined();
  });
  it('weeks start on Monday', () => {
    expect(mondayOf('2027-02-08')).toBe('2027-02-08');
    expect(mondayOf('2027-02-14')).toBe('2027-02-08');
  });
});

describe('measurements (§7)', () => {
  it('waist every 2 weeks, photos once a month; the first one is due now', () => {
    expect(nextIn('waist', undefined, '2027-02-08')).toBe(0);
    expect(nextIn('waist', '2027-02-01', '2027-02-08')).toBe(7);
    expect(nextIn('photos', '2027-01-01', '2027-02-08')).toBeLessThanOrEqual(0);
  });
});

describe('the phase timeline', () => {
  const ph = (id: string, type: Phase['type'], start: string, end?: string): Phase => ({ id, type, start, end, tracking: 'full', createdAt: 0 });
  it('each phase with its weeks and what the trend did; planned ones are left out', () => {
    const pts = trend([
      { day: '2027-01-04', kg: 86 },
      { day: '2027-01-24', kg: 85.6 },
      { day: '2027-01-25', kg: 85.5 },
      { day: '2027-03-20', kg: 81.5 },
    ]);
    const pauses: Pause[] = [{ id: 'p', kind: 'vacation', start: '2027-02-10', until: '2027-02-17', level: 'meals' }];
    const rows = timelineRows([ph('c', 'cut', '2027-01-25'), ph('r', 'reentry', '2027-01-04', '2027-01-25'), { ...ph('m', 'maintain', ''), start: undefined }], pauses, pts, '2027-03-21');
    expect(rows.map((r) => r.phase.id)).toEqual(['r', 'c']);
    expect(rows[0]).toMatchObject({ weeks: 3, running: false, last: '2027-01-24' });
    expect(rows[1].running).toBe(true);
    expect(rows[1].pauses).toHaveLength(1);
    expect(rows[1].kg![1]).toBeLessThan(rows[1].kg![0]);
  });
});

describe('the summary for Claude (§11)', () => {
  const week = (monday: string) => ({ monday, sessions: 4, weighIns: 6, completeDays: 6, activeDays: 7, trendPct: -0.6, avgKcal: 2310, avgProtein: 152 });
  const full: SummaryInput = {
    today: '2027-02-28',
    from: '2027-02-01',
    to: '2027-02-28',
    phase: { label: 'Cut, week 5 of 8', expected: 'about 0.4 to 0.9 kg less a week', why: 'Get back under 80 kg before summer.', next: 'Maintain' },
    goals: [
      { name: 'Bench 70 × 5', progress: '52.5 × 5 now, 75% of the way', main: true },
      { name: 'Weight 80 to 82 kg', progress: 'trend 82.9 kg', role: 'hold' },
      { name: 'Protein 150 g a day', progress: '6 of 7 days' },
    ],
    weeks: ['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22'].map(week),
    target: { kcal: 2300, protein: 155 },
    burn: { formula: 2780, learned: 2740 },
    lifts: ['Bench press', 'Back squat', 'Deadlift', 'Overhead press', 'Barbell row', 'Pull-up', 'Romanian deadlift', 'Hip thrust'].map((name, i) => ({ name, weeks: [50 + i, 51 + i, undefined, 53 + i], heaviest: '52.5 × 5', oldBest: 80 + i })),
    weight: { from: 84.2, to: 82.9, weighIns: 24 },
    waist: { from: ['2027-02-01', 94], to: ['2027-02-15', 92.5] },
    pain: [{ name: 'Bench press', days: 2 }],
    reviews: [
      { day: '2027-02-07', text: 'Keep going.', answer: 'seen' },
      { day: '2027-02-14', text: '100 kcal less a day from tomorrow: the trend is flat for two weeks.', answer: 'accepted' },
      { day: '2027-02-21', text: 'One accessory set fewer for the rest of this phase.', answer: 'declined' },
      { day: '2027-02-28', text: 'Keep going.', answer: 'seen' },
    ],
    pauses: ['vacation 10 to 17 Feb, meals only'],
    programme: 'Upper/Lower, 4 days',
    sessionsPerWeek: 4,
  };

  it('starts with the question, so it can be pasted as it is', () => {
    const t = summaryText(full);
    expect(t.split('\n')[0]).toBe(SUMMARY_ASK(4));
    expect(t.split('\n')[0]).toBe('Here are my last 4 weeks of training, food and weight. What stands out, and what would you change?');
  });

  it('lists other activities, the last 30 at most (§5.8)', () => {
    const hike = (n: number) => ({ day: `2027-02-${String(n).padStart(2, '0')}`, name: `Hike ${n}`, mins: 200, felt: 'hard' as const });
    expect(summaryText({ ...full, activities: [hike(3), hike(7)] })).toContain('Other activities: 3 Feb Hike 3, 3 h 20 min, hard; 7 Feb Hike 7, 3 h 20 min, hard.');
    expect(summaryText(full)).not.toContain('Other activities');
    expect(summaryText({ ...full, activities: Array.from({ length: 40 }, () => hike(3)) }).match(/Hike/g)).toHaveLength(30);
  });

  it('holds phase, goals, sessions, lifts, weight, food and reviews, compactly', () => {
    const t = summaryText(full);
    for (const s of ['Phase: Cut, week 5 of 8', 'Goals:', 'Bench 70 × 5 (main)', 'Week of 1 Feb: 4 sessions', '2,310 kcal, 152 g protein', 'trend 84.2 → 82.9 kg (−1.3 kg)', 'Bench press: 50, 51, –, 53', 'Waist: 94 cm', 'Pain of 3 or more', 'accepted', 'Targets now: 2,300 kcal']) expect(t).toContain(s);
    expect(wordCount(t)).toBeLessThan(SUMMARY.maxWords);
    // Even with everything full, it stays well under the limit.
    expect(wordCount(t)).toBeLessThan(700);
  });

  it('with almost nothing logged it still says what there is, without empty headings', () => {
    const t = summaryText({ today: '2027-02-28', from: '2027-02-01', to: '2027-02-28', goals: [], weeks: [], lifts: [], pain: [], reviews: [], pauses: [], weight: { weighIns: 2, lastKg: 85 } });
    expect(t).toContain('too few for a trend');
    expect(t).not.toMatch(/Goals:|Week by week|Lifts/);
  });

  it('a week paused from start to end says so, without a row of zeros', () => {
    const away = { monday: '2027-02-01', sessions: 0, weighIns: 0, completeDays: 0, activeDays: 0 };
    const t = summaryText({ ...full, weeks: [away, ...full.weeks.slice(1)] });
    expect(t).toContain('- Week of 1 Feb: paused all week\n');
    expect(t).not.toContain('0 of 0');
  });
});
