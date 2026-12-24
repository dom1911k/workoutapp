import { describe, expect, it } from 'vitest';
import type { UsualMeal } from './food';
import { DEFAULT_ANCHORS } from './tuning';
import { nextLook, pick, widgetPlan, type WidgetInput } from './widget';

// Tuesday 22 December 2026, training on Mon, Tue, Thu, Fri at 18:30.
const oats: UsualMeal = { id: 'u1', anchor: 'breakfast', weekend: false, name: 'Oats with skyr', items: [] };
const eggs: UsualMeal = { id: 'u2', anchor: 'breakfast', weekend: true, name: 'Eggs on toast', items: [] };
const base: WidgetInput = {
  today: '2026-12-22',
  anchors: DEFAULT_ANCHORS.map((a) => ({ ...a })),
  usuals: [oats, eggs],
  logged: [],
  planned: () => undefined,
  leftover: () => undefined,
  weighedToday: false,
  tracking: 'full',
  next: 'Upper B',
  days: [0, 1, 3, 4],
  time: '18:30',
  trainedToday: false,
  restToday: false,
};
const at = (o: Partial<WidgetInput>, time: string, day = 0, done: string[] = []) => {
  const m = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  return pick(widgetPlan({ ...base, ...o })[day], m < 240 ? m + 1440 : m, done);
};
const said = (o: Partial<WidgetInput>, time: string, day = 0, done: string[] = []) => {
  const x = at(o, time, day, done);
  return x && `${x.title}${x.detail ? ` (${x.detail})` : ''} [${x.button}]`;
};

describe('the home screen widget through the day (§10.7)', () => {
  it('morning: the weigh-in, then the usual breakfast', () => {
    expect(said({}, '07:30')).toBe('Weigh-in [Weigh in]');
    expect(said({ weighedToday: true }, '07:30')).toBe('Breakfast (Oats with skyr) [Ate it]');
    expect(at({ weighedToday: true }, '07:30')?.link).toBe('rack://usual/breakfast');
  });
  it('no weigh-in after noon', () => expect(said({}, '12:10')).toBe('Lunch [Add]'));
  it('the next meal, and a planned one by name', () => {
    expect(said({ logged: ['breakfast'], weighedToday: true }, '10:30')).toBe('Lunch [Add]');
    expect(said({ logged: ['breakfast'], weighedToday: true, planned: (_, meal) => (meal === 'lunch' ? 'Salmon rice' : undefined) }, '10:30')).toBe('Lunch (Planned: Salmon rice) [Ate it]');
  });
  it('leftovers are named at main meals, not at breakfast', () => {
    const o = { leftover: () => 'Chili', weighedToday: true, usuals: [] };
    expect(said(o, '08:00')).toBe('Breakfast [Add]');
    expect(said({ ...o, logged: ['breakfast'] }, '12:00')).toBe('Lunch (Left over: Chili) [Add]');
  });
  it('the session from an hour before its time until 2 hours after, then dinner, then the session again', () => {
    const o = { logged: ['breakfast', 'lunch', 'snack'], weighedToday: true };
    expect(said(o, '17:29')).toBe('Dinner [Add]');
    expect(said(o, '17:30')).toBe('Upper B [Start]');
    expect(at(o, '17:30')?.label).toBe('Next · 18:30');
    expect(said(o, '20:29')).toBe('Upper B [Start]');
    expect(said(o, '20:30')).toBe('Dinner [Add]');
    expect(said({ ...o, logged: [...o.logged, 'dinner'] }, '20:30')).toBe('Upper B [Start]');
  });
  it('everything done: nothing due, and what comes next', () => {
    expect(said({ logged: ['breakfast', 'lunch', 'snack', 'dinner'], weighedToday: true, trainedToday: true, next: 'Lower B' }, '21:30')).toBe('Nothing due now (Done for today. Next: Lower B, probably on Thursday) []');
  });
  it('“Not today” leaves the session out', () => {
    expect(said({ logged: ['breakfast', 'lunch', 'snack', 'dinner'], weighedToday: true, restToday: true }, '18:30')).toBe('Nothing due now (Rest day. Next: Upper B) []');
  });
  it('no planned time or days: the session comes after the meals', () => {
    const o = { time: undefined, days: [], weighedToday: true };
    expect(said({ ...o, logged: ['breakfast'] }, '10:00')).toBe('Lunch [Add]');
    expect(said({ ...o, logged: ['breakfast', 'lunch', 'snack', 'dinner'] }, '20:00')).toBe('Upper B [Start]');
  });
  it('a phase with tracking off has no meals', () => expect(said({ tracking: 'off', weighedToday: true }, '09:00')).toBe('Upper B [Start]'));
  it('an open workout comes before everything', () => expect(said({ open: 'Upper B' }, '08:00')).toBe('Upper B (Still open) [Go on]'));
});

describe('the days after, without opening Rack', () => {
  it('starts fresh every day at 04:00, with the weekend breakfast on Saturday', () => {
    const o = { logged: ['breakfast', 'lunch', 'snack', 'dinner'], weighedToday: true, trainedToday: true };
    expect(widgetPlan({ ...base, ...o }).map((d) => d.day)).toEqual(['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']);
    expect(said(o, '07:30', 1)).toBe('Weigh-in [Weigh in]');
    expect(said(o, '12:30', 1, ['lunch'])).toBe('Snack [Add]');
    expect(said({ ...o, usuals: [oats, eggs] }, '07:30', 4, ['weigh'])).toBe('Breakfast (Eggs on toast) [Ate it]');
    // Wednesday isn't a training day.
    expect(said(o, '22:00', 1)).toBe('Nothing due now (Rest day. Next: Upper B, probably tomorrow) []');
  });
  it('after midnight it’s still the day before', () => expect(said({}, '00:30')).toBe('Upper B [Start]'));
  it('a meal answered in a notification is skipped', () => expect(said({ weighedToday: true }, '09:50', 0, ['breakfast'])).toBe('Lunch [Add]'));
});

describe('on a pause (§6.7)', () => {
  it('nothing is expected, and there is no button', () => {
    expect(said({ pause: { kind: 'vacation', until: '2026-12-25' } }, '07:30')).toBe('Vacation (Nothing is expected) []');
    expect(said({ pause: { kind: 'ill' } }, '18:30', 3)).toBe('Get well (Nothing is expected) []');
  });
  it('the return day asks', () => expect(said({ pause: { kind: 'vacation', until: '2026-12-25' } }, '07:30', 3)).toBe('Back home? (Rack starts again when you say so) [Open]'));
});

describe('when to look again', () => {
  it('at the next time something starts or stops being due, at the latest at 04:00', () => {
    const [d] = widgetPlan({ ...base, weighedToday: true, logged: ['breakfast', 'lunch', 'snack'] });
    expect(nextLook(d, 10 * 60)).toBe(17 * 60 + 30);
    expect(nextLook(d, 17 * 60 + 30)).toBe(20 * 60 + 30);
    expect(nextLook(d, 23 * 60)).toBe(28 * 60);
    expect(nextLook(undefined, 600)).toBe(28 * 60);
  });
});
