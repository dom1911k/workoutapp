import { describe, expect, it } from 'vitest';
import type { Anchor, Entry, UsualMeal } from './food';
import { gapNote, inQuiet, type NoteInput } from './note';
import { moveDown, noTaps } from './now';

const DAY = '2026-12-17';
/** On the clock where I am, so the quiet hours are right in any time zone. */
const at = (h: number, m = 0) => new Date(2026, 11, 17, h, m).getTime();
const meal = (id: string, main = true): Anchor => ({ id, name: id[0].toUpperCase() + id.slice(1), time: '12:00', share: 0.3, main });
const MEALS = [meal('breakfast'), meal('lunch'), meal('dinner')];
const ate = (meal: string, when: number, x: Partial<Entry> = {}): Entry => ({ id: `${meal}${when}`, day: DAY, at: when, meal, kind: 'food', name: 'Food', kcal: 500, ...x });
const oats: UsualMeal = { id: 'u', anchor: 'lunch', weekend: false, name: 'Chicken wrap', items: [] };
const base: NoteInput = { now: at(9, 5), day: DAY, on: true, away: false, tracking: 'full', gapH: 4, anchors: MEALS, entries: [ate('breakfast', at(9))], taps: noTaps(DAY), usuals: [], seen: at(8) };

describe('the note after a long gap (§6.1)', () => {
  it('comes 45 minutes after the gap is reached, and says what’s next', () => {
    expect(gapNote(base)).toEqual({ at: at(13, 45), meal: 'lunch', title: 'It’s been a while since breakfast.', text: 'Lunch is next.', usual: false });
    expect(gapNote({ ...base, gapH: 3 })?.at).toBe(at(12, 45));
    expect(gapNote({ ...base, usuals: [oats] })).toMatchObject({ text: 'Lunch is next. Your usual: Chicken wrap.', usual: true });
  });
  it('counts from the last food, a snack or something between meals too', () => {
    expect(gapNote({ ...base, entries: [...base.entries, ate('between', at(11))] })).toMatchObject({ at: at(15, 45), title: 'It’s been a while since you last ate.' });
    const snack = { ...meal('snack', false) };
    expect(gapNote({ ...base, anchors: [...MEALS, snack], entries: [...base.entries, ate('snack', at(11))] })?.title).toBe('It’s been a while since snack.');
    // "Eaten at" moved back: the gap started earlier.
    expect(gapNote({ ...base, entries: [ate('breakfast', at(8, 30))] })?.at).toBe(at(13, 15));
  });
  it('only while a main meal is open', () => {
    const all = [ate('breakfast', at(9)), ate('lunch', at(13)), ate('dinner', at(14))];
    expect(gapNote({ ...base, now: at(14, 1), entries: all })).toBeUndefined();
    expect(gapNote({ ...base, now: at(14, 1), entries: [all[0], all[1], { ...all[2], kind: 'skipped' }] })).toBeUndefined();
    // Only something that doesn't count for a full day is left.
    expect(gapNote({ ...base, now: at(14, 1), anchors: [...MEALS, meal('shake', false)], entries: all })).toBeUndefined();
  });
  it('a planned meal isn’t my usual, and hasn’t been eaten', () => {
    const plan = ate('lunch', at(9, 1), { planned: true, name: 'Salmon rice' });
    expect(gapNote({ ...base, usuals: [oats], entries: [...base.entries, plan] })).toMatchObject({ at: at(13, 45), text: 'Lunch is next. Planned: Salmon rice.', usual: false });
  });
  it('is about the meal Today would bring up', () => {
    expect(gapNote({ ...base, taps: moveDown(noTaps(DAY), 'lunch', at(9, 5), true) })?.text).toBe('Dinner is next.');
  });
  it('before the first food it counts from when I first opened Rack, else it stays silent', () => {
    expect(gapNote({ ...base, entries: [] })).toMatchObject({ at: at(12, 45), title: 'No food logged yet today.', text: 'Breakfast is next.' });
    expect(gapNote({ ...base, entries: [{ ...ate('breakfast', at(9)), kind: 'skipped' }] })).toMatchObject({ at: at(12, 45), text: 'Lunch is next.' });
    expect(gapNote({ ...base, entries: [], seen: undefined })).toBeUndefined();
  });
  it('is dropped between 21:30 and 8:00, not moved', () => {
    expect(gapNote({ ...base, now: at(16, 50), entries: [ate('lunch', at(16, 44))] })?.at).toBe(at(21, 29));
    expect(gapNote({ ...base, now: at(16, 50), entries: [ate('lunch', at(16, 45))] })).toBeUndefined();
    expect(gapNote({ ...base, now: at(4, 10), entries: [], seen: at(4, 5) })?.at).toBe(at(8, 50));
    expect(gapNote({ ...base, now: at(4, 10), gapH: 3, entries: [], seen: at(4, 10) })).toBeUndefined();
    expect([21 * 60 + 29, 21 * 60 + 30, 3 * 60, 7 * 60 + 59, 8 * 60].map((m) => inQuiet(m))).toEqual([false, true, true, true, false]);
  });
  it('isn’t sent late when its moment is over', () => {
    expect(gapNote({ ...base, now: at(13, 45) })).toBeUndefined();
  });
  it('none when switched off, on a pause or with tracking off', () => {
    expect(gapNote({ ...base, on: false })).toBeUndefined();
    expect(gapNote({ ...base, away: true })).toBeUndefined();
    expect(gapNote({ ...base, tracking: 'off' })).toBeUndefined();
    expect(gapNote({ ...base, tracking: 'light' })).toBeDefined();
  });
});
