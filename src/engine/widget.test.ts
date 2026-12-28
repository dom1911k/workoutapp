import { describe, expect, it } from 'vitest';
import type { Entry, UsualMeal } from './food';
import { moveDown, noTaps, pullUp, type Doing } from './now';
import { DEFAULT_ANCHORS } from './tuning';
import { nextLook, pick, widgetPlan, type WidgetInput } from './widget';

// Tuesday 22 December 2026. Rack last looked at 10:00.
const DAY = '2026-12-22';
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const ms = (t: string) => new Date(`${DAY}T00:00`).getTime() + min(t) * 60_000;
const oats: UsualMeal = { id: 'u1', anchor: 'breakfast', weekend: false, name: 'Oats with skyr', items: [] };
const eggs: UsualMeal = { id: 'u2', anchor: 'breakfast', weekend: true, name: 'Eggs on toast', items: [] };
const ate = (meal: string, t: string): Entry => ({ id: meal + t, day: DAY, meal, at: ms(t), kind: 'food', kcal: 600 });
const doing = (o: Partial<Doing> = {}, seen = '10:00'): Doing => ({ now: ms(seen), minute: min(seen), anchors: DEFAULT_ANCHORS.map((a) => ({ ...a })), weighAfter: 0, entries: [], weighed: true, workout: 'open', tracking: 'full', review: false, room: false, extras: [], gapH: 4, taps: noTaps(DAY), ...o });
const base: WidgetInput = { today: DAY, doing: doing(), usuals: [oats, eggs], planned: () => undefined, leftover: () => undefined, next: 'Upper B', workoutOn: true, weekDone: false };
const at = (o: Partial<WidgetInput>, time: string, day = 0, done: string[] = []) => {
  const m = min(time);
  return pick(widgetPlan({ ...base, ...o })[day], m < 240 ? m + 1440 : m, done);
};
const said = (o: Partial<WidgetInput>, time: string, day = 0, done: string[] = []) => {
  const x = at(o, time, day, done);
  return x && `${x.title}${x.detail ? ` (${x.detail})` : ''} [${x.button}]`;
};
const b = ate('breakfast', '09:00');
const l = ate('lunch', '12:30');
const d = ate('dinner', '19:00');

describe('the home screen widget: Today’s one thing (§10.7)', () => {
  it('the weigh-in until 14:00, then the usual breakfast, whatever the time', () => {
    const o = { doing: doing({ weighed: false }, '07:30') };
    expect(said(o, '07:30')).toBe('Weigh-in [Weigh in]');
    expect(said(o, '13:59')).toBe('Weigh-in [Weigh in]');
    expect(said(o, '14:00')).toBe('Breakfast (Oats with skyr) [Ate it]');
    expect(said({}, '20:00')).toBe('Breakfast (Oats with skyr) [Ate it]');
    expect(at({}, '08:00')?.link).toBe('rack://usual/breakfast');
  });
  it('the next meal, a planned one by name, leftovers at main meals', () => {
    const o = { doing: doing({ entries: [b] }) };
    expect(said(o, '10:30')).toBe('Lunch [Add]');
    expect(said({ ...o, planned: (_, meal) => (meal === 'lunch' ? 'Salmon rice' : undefined) }, '10:30')).toBe('Lunch (Planned: Salmon rice) [Ate it]');
    expect(said({ ...o, leftover: () => 'Chili' }, '10:30')).toBe('Lunch (Left over: Chili) [Add]');
    expect(said({ leftover: () => 'Chili', usuals: [] }, '08:00')).toBe('Breakfast [Add]');
  });
  it('the workout before dinner, until 4 hours without food are reached: then dinner', () => {
    const o = { doing: doing({ entries: [b, l] }, '12:31') };
    expect(said(o, '13:00')).toBe('Upper B [Start]');
    expect(said(o, '16:29')).toBe('Upper B [Start]');
    expect(said(o, '16:30')).toBe('Dinner [Add]');
    // The same when Rack itself was looked at during the gap.
    expect(said({ doing: doing({ entries: [b, l] }, '16:45') }, '16:45')).toBe('Dinner [Add]');
  });
  it('“Later” in a gap rests it for an hour here too', () => {
    const o = { doing: doing({ entries: [b], taps: moveDown(noTaps(DAY), 'lunch', ms('13:30'), true) }, '13:30') };
    expect(said(o, '13:31')).toBe('Upper B [Start]');
    expect(said(o, '14:30')).toBe('Dinner [Add]');
  });
  it('what I tapped on Today and the weekly review stay first, gap or not', () => {
    expect(said({ doing: doing({ entries: [b, l], taps: pullUp(noTaps(DAY), 'train', ms('12:35')) }, '12:35') }, '18:00')).toBe('Upper B [Start]');
    expect(said({ doing: doing({ entries: [b], review: true }, '10:00') }, '18:00')).toBe('Weekly review (About 3 minutes) [Open]');
  });
  it('everything done: that’s it, and what comes next', () => {
    const all = doing({ entries: [b, l, d], workout: 'none' }, '19:30');
    expect(said({ doing: all, next: 'Lower B' }, '21:30')).toBe('That’s it for today (Next workout: Lower B) []');
    expect(said({ doing: all, workoutOn: false }, '21:30')).toBe('That’s it for today []');
    // The week's workouts are done: it isn't pushed here either.
    expect(said({ doing: doing({ entries: [b, l, d], workout: 'rest' }, '19:30'), weekDone: true }, '21:30')).toBe('That’s it for today (Next workout: Upper B) []');
  });
  it('a phase with tracking off has no meals', () => expect(said({ doing: doing({ tracking: 'off' }) }, '09:00')).toBe('Upper B [Start]'));
  it('an open workout comes before everything', () => expect(said({ open: 'Upper B' }, '08:00')).toBe('Upper B (Still open) [Go on]'));
  it('no times anywhere, no weight, no calories', () => {
    const words = JSON.stringify(widgetPlan({ ...base, planned: () => 'Rice' }).map((x) => x.items.map((i) => [i.label, i.title, i.detail])));
    expect(words).not.toMatch(/\d/);
  });
});

describe('the days after, without opening Rack', () => {
  const o = { doing: doing({ entries: [b, l, d], workout: 'none', taps: pullUp(noTaps(DAY), 'dinner', 0) }, '19:30') };
  it('starts fresh every day at 04:00, with the weekend breakfast on Saturday', () => {
    expect(widgetPlan({ ...base, ...o }).map((x) => x.day)).toEqual(['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']);
    expect(said(o, '07:30', 1)).toBe('Weigh-in [Weigh in]');
    expect(said(o, '07:30', 4, ['weigh'])).toBe('Breakfast (Eggs on toast) [Ate it]');
    expect(said(o, '22:00', 1, ['breakfast', 'lunch'])).toBe('Upper B [Start]');
  });
  it('the week’s workouts done: none until Monday', () => {
    expect(widgetPlan({ ...base, ...o, weekDone: true }).map((x) => x.items.some((i) => i.id === 'train'))).toEqual([false, false, false, false, false]);
    const sunday = widgetPlan({ ...base, ...o, today: '2026-12-27', weekDone: true });
    expect(sunday.map((x) => x.items.some((i) => i.id === 'train'))).toEqual([false, true, true, true, true]);
  });
  it('after midnight it’s still the day before', () => expect(said({ doing: doing({ entries: [b, l] }, '12:31') }, '00:30')).toBe('Dinner [Add]'));
  it('a meal answered in a notification is skipped', () => expect(said({}, '09:50', 0, ['breakfast'])).toBe('Lunch [Add]'));
});

describe('on a pause (§6.7)', () => {
  it('nothing is expected, and there is no button', () => {
    expect(said({ pause: { kind: 'vacation', until: '2026-12-25' } }, '07:30')).toBe('Vacation (Nothing is expected) []');
    expect(said({ pause: { kind: 'ill' } }, '18:30', 3)).toBe('Get well (Nothing is expected) []');
  });
  it('the return day asks', () => expect(said({ pause: { kind: 'vacation', until: '2026-12-25' } }, '07:30', 3)).toBe('Back home? (Rack starts again when you say so) [Open]'));
});

describe('when to look again', () => {
  it('when the weigh-in stops, when the gap is reached, at the latest at 04:00', () => {
    const [x] = widgetPlan({ ...base, doing: doing({ weighed: false }, '08:00') });
    expect(nextLook(x, 9 * 60)).toBe(14 * 60);
    const [y] = widgetPlan({ ...base, doing: doing({ entries: [b, l] }, '12:31') });
    expect(nextLook(y, 13 * 60)).toBe(16 * 60 + 30);
    expect(nextLook(y, 23 * 60)).toBe(28 * 60);
    expect(nextLook(undefined, 600)).toBe(28 * 60);
  });
});
