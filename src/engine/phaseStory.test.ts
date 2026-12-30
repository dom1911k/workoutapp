import { describe, expect, it } from 'vitest';
import { addDays } from '../lib/day';
import { phaseStory, sentencesOf, spanWords, storyLine, type StoryInput } from './phaseStory';
import type { ExerciseHistory, Role } from './types';

const START = '2027-02-01';
const day = (n: number) => addDays(START, n);
const lift = (n: number, weight: number, reps: number, role: Role = 'heavy', o: Partial<ExerciseHistory> = {}): ExerciseHistory => ({ day: day(n), exerciseId: 'bench', role, reps: [4, 6], sets: [{ kind: 'warmup', weight: 40, reps: 5 }, { kind: 'work', weight, reps, reserve: 0 }], ...o });
const input = (o: Partial<StoryInput> = {}): StoryInput => ({
  type: 'cut',
  start: START,
  last: day(27),
  weeks: 4,
  why: ' Feel lighter on hikes ',
  kg: [86.4, 84.6],
  weighDays: [day(0), day(14), day(27)],
  sessions: [0, 2, 4, 7, 9, 11, 14, 16, 18, 21, 23, 25].map(day),
  food: Array.from({ length: 28 }, (_, k) => ({ day: day(k), complete: k % 2 === 0, kcal: 2000 + k * 10, protein: 150 })),
  lifts: [{ name: 'Bench press', history: [lift(0, 60, 6), lift(2, 50, 8, 'light'), lift(7, 62.5, 5), lift(25, 65, 6)] }],
  pauses: [],
  ...o,
});

describe('§2 how a phase went', () => {
  it('the facts, from start to end', () => {
    const s = phaseStory(input());
    expect(s).toMatchObject({ why: 'Feel lighter on hikes', kg: [86.4, 84.6], perWeek: 3, kcal: 2130, protein: 150, days: 14 });
    expect(s.lifts).toEqual([{ name: 'Bench press', from: { weight: 60, reps: 6, max: 72 }, to: { weight: 65, reps: 6, max: 78 } }]);
    expect(storyLine(s)).toBe('Cut, 4 weeks, 86.4 to 84.6 kg, 3 workouts a week, 150 g protein a day');
    expect(spanWords(s.start, s.last)).toBe('1 Feb to 28 Feb 2027');
  });

  it('says nothing where too little is logged', () => {
    const s = phaseStory(input({ weighDays: [day(0), day(3)], food: input().food.slice(0, 8), lifts: [{ name: 'Bench press', history: [lift(0, 60, 6)] }, { name: 'Back squat', history: [] }] }));
    expect(s.kg).toBeUndefined();
    expect(s.kcal).toBeUndefined();
    expect(s.protein).toBeUndefined();
    expect(s.lifts).toEqual([{ name: 'Bench press' }, { name: 'Back squat' }]);
    expect(phaseStory(input({ last: day(4), sessions: [day(0)] })).perWeek).toBeUndefined();
    expect(phaseStory(input({ sessions: [] })).perWeek).toBe(0);
  });

  it('paused days don’t count: two weeks away change no average', () => {
    const pauses = [{ id: 'p', kind: 'vacation' as const, level: 'camera' as const, start: day(14), end: day(28), createdAt: 1 }];
    const food = input().food.map((f) => (f.day >= day(14) ? { ...f, complete: true, kcal: 5000 } : f));
    const s = phaseStory(input({ pauses, food, sessions: [0, 2, 4, 7, 9, 11, 16].map(day) }));
    expect(s.perWeek).toBe(3);
    expect(s.kcal).toBe(2060);
    expect(s.days).toBe(7);
  });

  it('a lighter week or a band session isn’t where a lift ended', () => {
    const s = phaseStory(input({ lifts: [{ name: 'Bench press', history: [lift(0, 60, 6), lift(20, 65, 6), lift(25, 55, 6, 'heavy', { lighterWeek: true }), lift(26, 20, 6, 'heavy', { light: true })] }] }));
    expect(s.lifts[0].to).toMatchObject({ weight: 65 });
  });

  it('my review sentences: the week they’re about decides, not the day I wrote them', () => {
    const rs = [{ week: day(-6), helped: 'before' }, { week: day(1), helped: 'first' }, { week: day(8), helped: ' ' }, { week: day(22), helped: 'last, written in the next phase' }, { week: day(29), helped: 'after' }];
    expect(sentencesOf(rs, START, day(27)).map((r) => r.helped)).toEqual(['first', 'last, written in the next phase']);
  });
});
