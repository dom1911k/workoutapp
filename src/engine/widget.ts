import { usualFor, type UsualMeal } from './food';
import { decide, lastAte, noTaps, REVIEW, TRAIN, WEIGH, type Doing } from './now';
import { DAY_START_HOUR, WEIGH_IN_UNTIL_HOUR, WIDGET } from './tuning';

/**
 * §10.7 the home screen widget: Today's one thing (weigh-in, the next meal, the workout), with one
 * button. The rules are Today's (now.ts), without meal times. Rack isn't running most of the time,
 * so it writes down what's next for the coming days, and Android (RackWidget.kt) shows the first
 * thing that fits the clock and isn't done. The clock only matters twice: the weigh-in stops at
 * 14:00, and food comes first from the moment a long gap is reached. `pick` is the same rule, here
 * so it's tested along with the plan.
 *
 * Every button opens Rack at the right place. Nothing is logged behind my back from the home
 * screen: "Ate it" opens Rack, logs the meal and has its Undo, like the app icon's shortcut (§6.2).
 */

export interface WidgetItem {
  /** A meal's id, so a meal answered in a notification is skipped; or "weigh", "train", "note". */
  id: string;
  /** Small print on top: "Next". */
  label: string;
  title: string;
  detail: string;
  /** No button: a tap anywhere opens Rack. */
  button: string;
  link: string;
  /** Minutes since midnight of the app's day, from 04:00 (240) to 04:00 the next morning (1680). */
  from: number;
  until: number;
}

export interface WidgetDay {
  day: string;
  items: WidgetItem[];
}

export const DAY_FROM = DAY_START_HOUR * 60;
export const DAY_UNTIL = DAY_FROM + 24 * 60;

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const monday = (day: string) => addDays(day, -((new Date(`${day}T12:00Z`).getUTCDay() + 6) % 7));

export interface WidgetInput {
  today: string;
  /** The day so far, as Today sees it. */
  doing: Doing;
  usuals: UsualMeal[];
  /** Planned for a day's meal and not eaten yet, by name (§6.2). */
  planned: (day: string, meal: string) => string | undefined;
  /** Leftovers: the pot to offer on a day, if any (§6.3). */
  leftover: (day: string) => string | undefined;
  /** The next session in the queue; the workout is switched on in Your day; this week's are done. */
  next: string;
  workoutOn: boolean;
  weekDone: boolean;
  /** A workout that's still open. */
  open?: string;
  /** On vacation or ill (§6.7): nothing is expected. `until` is the planned return day. */
  pause?: { kind: 'vacation' | 'ill'; until?: string };
}

const item = (i: Partial<WidgetItem> & Pick<WidgetItem, 'id' | 'title'>): WidgetItem => ({ label: 'Next', detail: '', button: '', link: 'rack://today', from: DAY_FROM, until: DAY_UNTIL, ...i });

/** What's next on each of the coming days, in the order it's offered. */
export function widgetPlan(o: WidgetInput): WidgetDay[] {
  return Array.from({ length: WIDGET.days }, (_, i) => {
    const day = addDays(o.today, i);
    return { day, items: itemsOn(o, day, i === 0) };
  });
}

/** A coming day, before anything has been done on it. */
const fresh = (o: WidgetInput, day: string): Doing => ({
  ...o.doing,
  takeover: undefined,
  minute: DAY_FROM,
  entries: [],
  weighed: false,
  workout: !o.workoutOn ? 'none' : o.weekDone && monday(day) === monday(o.today) ? 'rest' : 'open',
  review: false,
  room: false,
  extras: [],
  afterGap: false,
  taps: noTaps(day),
});

function itemsOn(o: WidgetInput, day: string, today: boolean): WidgetItem[] {
  if (today && o.open) return [item({ id: 'open', label: 'Workout', title: o.open, detail: 'Still open', button: 'Go on' })];
  if (o.pause) {
    if (o.pause.kind === 'vacation' && o.pause.until && day >= o.pause.until) return [item({ id: 'back', label: 'Vacation', title: 'Back home?', detail: 'Rack starts again when you say so', button: 'Open' })];
    return [item({ id: 'pause', label: 'Pause', title: o.pause.kind === 'ill' ? 'Get well' : 'Vacation', detail: 'Nothing is expected' })];
  }
  const d = today ? { ...o.doing, takeover: undefined } : fresh(o, day);
  const now = decide(d);

  const mealItem = (id: string): WidgetItem | undefined => {
    const a = d.anchors.find((x) => x.id === id);
    if (!a) return undefined;
    const planned = o.planned(day, id);
    const usual = usualFor(o.usuals, id, day);
    const left = a.main && a !== d.anchors[0] ? o.leftover(day) : undefined;
    return item({
      id,
      title: a.name,
      ...(planned
        ? { detail: `Planned: ${planned}`, button: 'Ate it', link: `rack://planned/${encodeURIComponent(id)}` }
        : usual
          ? { detail: usual.name, button: 'Ate it', link: `rack://usual/${encodeURIComponent(id)}` }
          : { detail: left ? `Left over: ${left}` : '', button: 'Add', link: `rack://add/${encodeURIComponent(id)}` }),
    });
  };
  const out = now.line.flatMap((id): WidgetItem[] => {
    if (id === WEIGH) return [item({ id, label: 'This morning', title: 'Weigh-in', button: 'Weigh in', until: d.taps.first === WEIGH ? DAY_UNTIL : WEIGH_IN_UNTIL_HOUR * 60 })];
    if (id === TRAIN) return [item({ id, label: 'Training', title: o.next, button: 'Start', link: 'rack://workout' })];
    if (id === REVIEW) return [item({ id, title: 'Weekly review', detail: 'About 3 minutes', button: 'Open' })];
    const m = mealItem(id);
    return m ? [m] : [];
  });

  // A long gap: food comes first from that moment on, unless something was tapped or the review waits.
  const ate = lastAte(d.entries);
  const meal = now.line.map(mealItem).find((x) => x);
  if (ate && meal && now.line[0] !== meal.id) {
    const at = Math.max(ate.at + d.gapH * 3_600_000, d.taps.gapRest ?? 0);
    const from = Math.max(DAY_FROM, d.minute + Math.ceil((at - d.now) / 60_000));
    if (from < DAY_UNTIL) out.splice(now.why === 'tapped' || now.why === 'review' ? 1 : 0, 0, { ...meal, from });
  }
  out.push(item({ id: 'end', label: 'Rack', title: 'That’s it for today', detail: o.workoutOn ? `Next workout: ${o.next}` : '' }));
  return out;
}

/** What the widget shows: the first thing that's due at this minute and not done. */
export const pick = (d: WidgetDay | undefined, minute: number, done: string[] = []): WidgetItem | undefined => d?.items.find((x) => minute >= x.from && minute < x.until && !done.includes(x.id));

/** The minute the widget has to look again: when something starts or stops being due. */
export const nextLook = (d: WidgetDay | undefined, minute: number): number => Math.min(DAY_UNTIL, ...(d?.items ?? []).flatMap((x) => [x.from, x.until]).filter((m) => m > minute));

