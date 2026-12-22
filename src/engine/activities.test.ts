import { describe, expect, it } from 'vitest';
import { activityLine, activityNames, lastLike, lengthText, type Activity } from './activities';

const a = (name: string, at: number, p: Partial<Activity> = {}): Activity => ({ id: name + at, day: '2026-12-20', at, name, mins: 90, felt: 'medium', ...p });

describe('other activities (§5.8)', () => {
  it('writes lengths in hours and minutes', () => {
    expect([5, 45, 60, 120, 200].map(lengthText)).toEqual(['5 min', '45 min', '1 h', '2 h', '3 h 20 min']);
    expect(activityLine(a('Hike', 1, { mins: 200, felt: 'hard' }))).toBe('Hike, 3 h 20 min, hard');
  });
  it('offers the usual names first time, then mine, most recent first and only once', () => {
    expect(activityNames([])).toEqual(['Hike', 'Walk', 'Bike', 'Swim', 'Run']);
    expect(activityNames([a('Hike', 1), a('Climbing', 2), a('climbing', 3)])).toEqual(['climbing', 'Hike', 'Walk', 'Bike', 'Swim']);
  });
  it('starts from the last one of that name', () => {
    expect(lastLike([a('Hike', 1, { mins: 60 }), a('Hike', 5, { mins: 200 }), a('Bike', 9)], 'hike')?.mins).toBe(200);
    expect(lastLike([], 'Hike')).toBeUndefined();
  });
});
