import { describe, expect, it } from 'vitest';
import { PROGRAMMES } from './programme';
import { learnedPace, lighterWeekDue, lowDay, minutesLeft, nextInQueue, queueFrom, sameMusclesAsYesterday, upNext, verySoreInARow, weekday, weekDots } from './queue';

const ul = PROGRAMMES[0];

describe('the queue (§5.1)', () => {
  it('starts with Upper A and moves on after any session', () => {
    expect(nextInQueue(ul, []).name).toBe('Upper A');
    expect(nextInQueue(ul, [{ day: '2027-01-04', templateId: 'upper-a' }]).name).toBe('Lower A');
    expect(nextInQueue(ul, [{ day: '2027-01-04', templateId: 'lower-b' }]).name).toBe('Upper A');
  });
  it('a missed day changes nothing: the next one simply waits', () => {
    const done = [{ day: '2027-01-04', templateId: 'upper-a' }];
    expect(nextInQueue(ul, done).name).toBe('Lower A'); // still Lower A three days later
  });
  it('free sessions fill a dot but do not move the queue', () => {
    const done = [{ day: '2027-01-04', templateId: 'upper-a' }, { day: '2027-01-05' }];
    expect(nextInQueue(ul, done).name).toBe('Lower A');
    expect(weekDots(done, '2027-01-06').filled).toBe(2);
  });
  it('shows the queue from the next one', () => {
    expect(queueFrom(ul, ul.sessions[2]).map((s) => s.name)).toEqual(['Upper B', 'Lower B', 'Upper A', 'Lower A']);
  });
});

describe('week dots (§5.1)', () => {
  it('4 dots that fill up, more if I do more, reset on Monday', () => {
    const done = ['2027-01-04', '2027-01-05', '2027-01-07', '2027-01-08', '2027-01-09'].map((day) => ({ day }));
    expect(weekDots(done, '2027-01-06')).toEqual({ filled: 2, total: 4 });
    expect(weekDots(done, '2027-01-10')).toEqual({ filled: 5, total: 5 });
    expect(weekDots(done, '2027-01-11')).toEqual({ filled: 0, total: 4 }); // Monday
    expect(weekDots(done, '2027-01-11', 3)).toEqual({ filled: 0, total: 3 }); // three a week
  });
});

describe('up next (§5.1)', () => {
  // 2027-01-05 is a Tuesday.
  it('knows the weekday', () => expect(weekday('2027-01-04')).toBe(0));
  it('what’s next has no day', () => expect(upNext('Lower B')).toBe('Lower B is up next, on whatever day you like.'));
  it('same muscles as yesterday are named', () => {
    expect(sameMusclesAsYesterday([{ day: '2027-01-04', muscles: ['chest', 'triceps'] }], '2027-01-05', ['chest', 'back'])).toEqual(['chest']);
    expect(sameMusclesAsYesterday([{ day: '2027-01-03', muscles: ['chest'] }], '2027-01-05', ['chest'])).toEqual([]);
  });
});

describe('readiness and the lighter week', () => {
  it('sleep and energy both low → a low day; being sore counts on its own (31 December 2026)', () => {
    expect(lowDay({ sleep: 'low', energy: 'low' })).toBe(true);
    expect(lowDay({ sleep: 'low', energy: 'ok', sore: 'very' })).toBe(false);
  });
  it('offered after 12 steady weeks, not after 11 (31 December 2026: it was 6)', () => {
    const sessions = [];
    for (let w = 0; w < 12; w++) for (const d of [0, 2, 4]) sessions.push({ day: new Date(Date.UTC(2027, 0, 4 + w * 7 + d)).toISOString().slice(0, 10) });
    expect(lighterWeekDue({ today: '2027-03-29', sessions, since: '2027-01-04', mainLiftsDroppingTwice: 0, runDownSessions: 0, verySoreInARow: 0 })).toBe('weeks');
    expect(lighterWeekDue({ today: '2027-03-22', sessions, since: '2027-01-04', mainLiftsDroppingTwice: 0, runDownSessions: 0, verySoreInARow: 0 })).toBeUndefined();
  });
  it('earlier when two main lifts drop twice and I feel run down', () => {
    expect(lighterWeekDue({ today: '2027-01-20', sessions: [], since: '2027-01-04', mainLiftsDroppingTwice: 2, runDownSessions: 2, verySoreInARow: 0 })).toBe('dropping');
    expect(lighterWeekDue({ today: '2027-01-20', sessions: [], since: '2027-01-04', mainLiftsDroppingTwice: 2, runDownSessions: 1, verySoreInARow: 1 })).toBeUndefined();
  });
  it('or when I was very sore before two workouts in a row', () => {
    expect(lighterWeekDue({ today: '2027-01-20', sessions: [], since: '2027-01-04', mainLiftsDroppingTwice: 0, runDownSessions: 0, verySoreInARow: 2 })).toBe('sore');
    const w = (day: string, templateId: string, easy?: boolean) => ({ day, templateId, easy });
    const list = [w('2027-02-01', 'upper-a'), w('2027-02-02', 'lower-a'), w('2027-02-04', 'upper-b')];
    expect(verySoreInARow(list, [])).toBe(0);
    expect(verySoreInARow(list, [{ day: '2027-02-02', half: 'lower' }, { day: '2027-02-04', half: 'upper' }])).toBe(2);
    // Not the newest one: over by now.
    expect(verySoreInARow(list, [{ day: '2027-02-01', half: 'upper' }, { day: '2027-02-02', half: 'lower' }])).toBe(0);
    // One workout put off twice is still one …
    expect(verySoreInARow(list, [{ day: '2027-02-05', half: 'lower' }, { day: '2027-02-06', half: 'lower' }])).toBe(1);
    // … also once it's done, and the other half done in its place, without being sore, ends the count.
    expect(verySoreInARow([...list, w('2027-02-07', 'lower-b')], [{ day: '2027-02-05', half: 'lower' }, { day: '2027-02-06', half: 'lower' }])).toBe(1);
    expect(verySoreInARow(list, [{ day: '2027-02-02', half: 'lower' }, { day: '2027-02-04', half: 'lower' }])).toBe(1);
    // An easy week has its own offer.
    expect(verySoreInARow([w('2027-02-01', 'upper-a', true), w('2027-02-02', 'lower-a')], [{ day: '2027-02-01', half: 'upper' }, { day: '2027-02-02', half: 'lower' }])).toBe(1);
  });
});

describe('time left (§5.7)', () => {
  it('defaults until there are enough sets to learn from, then my pace', () => {
    expect(learnedPace({ main: [200], accessory: [], test: [] })).toEqual({ main: 210, accessory: 110, test: 120 });
    expect(learnedPace({ main: [180, 190, 200, 170, 185, 175, 3000], accessory: [], test: [] }).main).toBe(185);
  });
  it('remaining sets × pace', () => {
    expect(minutesLeft({ main: 3, warmups: 0, accessory: 6, test: 0 }, { main: 200, accessory: 100, test: 120 })).toBe(20);
  });
});
