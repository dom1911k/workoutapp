import { describe, expect, it } from 'vitest';
import { addDays } from '../lib/day';
import { canSet, conflicts, presetGoals, progress, whenWords, type Goal } from './goals';
import { backHomeDue, gapQuestion } from './phases';

let n = 0;
const id = () => `g${++n}`;
const goal = (o: Partial<Goal> & Pick<Goal, 'kind' | 'role'>): Goal => ({ id: id(), since: '2027-01-04', createdAt: n, ...o });

describe('§3 goals', () => {
  it('every phase comes with goals already set; Cut: weight trend (main Push), bench (Hold), 4 sessions (Push)', () => {
    const cut = presetGoals('cut', { phaseId: 'p', today: '2027-01-04', bench: { now: 80 } }, id);
    expect(cut.map((g) => [g.kind, g.role, !!g.main])).toEqual([
      ['weight', 'push', true],
      ['lift', 'hold', false],
      ['sessions', 'push', false],
    ]);
    expect(cut[0].rate).toEqual([-0.75, -0.25]);
    for (const t of ['reentry', 'maintain', 'build', 'peak'] as const) {
      const gs = presetGoals(t, { phaseId: 'p', today: '2027-01-04', bench: { now: 80, best: 95 }, proteinTarget: 150 }, id);
      expect(gs.filter((g) => g.main)).toHaveLength(1);
      expect(gs.length).toBeLessThanOrEqual(3);
    }
  });

  it('at most one main Push goal and two others', () => {
    const gs = [goal({ kind: 'weight', role: 'push', main: true }), goal({ kind: 'sessions', role: 'push' }), goal({ kind: 'lift', role: 'hold' })];
    expect(canSet(gs, undefined, 'push').ok).toBe(false);
    expect(canSet(gs, undefined, 'parked').ok).toBe(true);
    expect(canSet(gs, gs[1].id, 'hold').ok).toBe(true);
    expect(canSet(gs.slice(1), undefined, 'push', true).ok).toBe(true);
    expect(canSet(gs.slice(0, 2), undefined, 'push', true).ok).toBe(false);
  });

  it('conflict: an all-time bench record as a Push goal during a Cut → suggest Hold now, Push in Peak', () => {
    const g = goal({ kind: 'lift', role: 'push', exerciseId: 'bench', weight: 100, reps: 1 });
    const c = conflicts(g, { phase: 'cut', goals: [], bestMax: { bench: 95 }, names: { bench: 'Bench press' } });
    expect(c[0].text).toMatch(/all-time bench press record is hard during a Cut/);
    expect(c[0].suggest).toEqual({ role: 'hold' });
    expect(conflicts(g, { phase: 'peak', goals: [], bestMax: { bench: 95 } })).toEqual([]);
  });

  it('conflict: losing faster than 0.75 % a week costs muscle and strength', () => {
    const c = conflicts(goal({ kind: 'weight', role: 'push', rate: [-1.2, -0.8] }), { phase: 'cut', goals: [], bestMax: {} });
    expect(c[0].text).toMatch(/costs muscle and strength/);
  });

  it('conflict: a Build goal and a Cut goal together → which comes first?', () => {
    const lose = goal({ kind: 'weight', role: 'push', rate: [-0.75, -0.25] });
    const gain = goal({ kind: 'weight', role: 'push', rate: [0.1, 0.25] });
    expect(conflicts(gain, { phase: 'maintain', goals: [lose], bestMax: {} })[0].text).toMatch(/Which comes first/);
    expect(conflicts(gain, { phase: 'cut', goals: [], bestMax: {} })[0].text).toMatch(/you’re in a Cut/);
  });

  it('progress: no estimate before 4 weeks of data, then a range, never a single date', () => {
    const g = goal({ kind: 'lift', role: 'push', exerciseId: 'bench', weight: 90, since: '2027-01-04' });
    const pts = (weeks: number) => Array.from({ length: weeks * 2 + 1 }, (_, k) => ({ day: addDays('2027-01-04', k * 3.5 | 0), max: 70 + k * 0.5 }));
    expect(progress(g, { today: '2027-01-25', lift: pts(3) }).when).toBe('An estimate after 4 weeks of data.');
    const p = progress(g, { today: '2027-02-01', lift: pts(4) });
    expect(p.when).toMatch(/^between \w+ \w+ and \w+ \w+$/);
    expect(p.start).toBe(70);
    expect(p.reached).toBe(false);
    // Going the wrong way: no promise.
    const down = Array.from({ length: 10 }, (_, k) => ({ day: addDays('2027-01-04', k * 4), max: 80 - k }));
    expect(progress(g, { today: '2027-02-15', lift: down }).when).toBe('not at this pace');
  });

  it('progress: reached is noticed; a Hold goal says whether it holds', () => {
    const g = goal({ kind: 'lift', role: 'push', exerciseId: 'bench', weight: 80 });
    expect(progress(g, { today: '2027-02-01', lift: [{ day: '2027-01-30', max: 81 }] }).reached).toBe(true);
    const h = goal({ kind: 'lift', role: 'hold', exerciseId: 'bench', weight: 80 });
    expect(progress(h, { today: '2027-02-01', lift: [{ day: '2027-01-02', max: 80 }, { day: '2027-01-30', max: 79 }] }).holding).toBe(true);
    expect(progress(h, { today: '2027-02-01', lift: [{ day: '2027-01-02', max: 80 }, { day: '2027-01-30', max: 74 }] }).holding).toBe(false);
  });

  it('progress of a weight trend goal: the rate a week in %', () => {
    const g = goal({ kind: 'weight', role: 'push', rate: [-0.75, -0.25] });
    const pts = Array.from({ length: 29 }, (_, k) => ({ day: addDays('2027-01-04', k), kg: 85, trend: 85 - (0.425 / 7) * k }));
    const p = progress(g, { today: '2027-02-01', weight: pts });
    expect(p.now).toBeCloseTo(-0.5, 1);
  });

  it('"between late March and early May"', () => {
    expect(whenWords('2027-01-04', 12)).toBe('between early March and early May');
    expect(whenWords('2027-01-04', 200)).toBe('not at this pace');
  });
});

describe('§6.7 coming back', () => {
  it('asks once after 5 or more days without any entry, not when a pause covers it', () => {
    expect(gapQuestion('2027-01-01', '2027-01-06', undefined, [])).toBeUndefined(); // 4 empty days
    expect(gapQuestion('2027-01-01', '2027-01-07', undefined, [])).toEqual({ from: '2027-01-02', to: '2027-01-06', days: 5 });
    expect(gapQuestion('2027-01-01', '2027-01-07', '2027-01-01', [])).toBeUndefined();
    expect(gapQuestion('2027-01-01', '2027-01-09', undefined, [{ id: 'p', kind: 'vacation', start: '2027-01-02', level: 'meals' }])).toBeUndefined();
  });
  it('"Back home?" on the return date, not before', () => {
    const p = { id: 'p', kind: 'vacation' as const, start: '2027-01-02', until: '2027-01-16', level: 'meals' as const };
    expect(backHomeDue(p, '2027-01-15')).toBe(false);
    expect(backHomeDue(p, '2027-01-16')).toBe(true);
    expect(backHomeDue({ ...p, end: '2027-01-16' }, '2027-01-17')).toBe(false);
  });
});

describe('§3 sessions a week', () => {
  it('counts full weeks from the goal on, never the empty weeks before it', () => {
    // Today Sun 20 Dec; weeks from Mon 9 Nov to this one. The goal started Wed 2 Dec.
    const g = goal({ kind: 'sessions', role: 'push', target: 4, since: '2026-12-02' });
    const p = progress(g, { today: '2026-12-20', sessions: [0, 0, 0, 3, 4, 4] });
    // Only the week of 7 Dec is full and after the start: 4. This week isn't over yet.
    expect(p.now).toBe(4);
    const later = progress(g, { today: '2027-01-10', sessions: [4, 4, 3, 2, 4, 1] });
    // 4, 3, 2, 4 from the week of 7 Dec: 3.25, shown as 3.3.
    expect(later.now).toBe(3.3);
  });
  it('says nothing until the first full week is over', () => {
    const g = goal({ kind: 'sessions', role: 'push', target: 4, since: '2026-12-16' });
    expect(progress(g, { today: '2026-12-20', sessions: [0, 0, 0, 3, 4, 2] }).now).toBeUndefined();
  });
});
