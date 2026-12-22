import { type Anchor, type UsualMeal, usualFor } from './food';
import { planLine } from './queue';
import { DAY_START_HOUR, MEAL_PICK_WINDOW_MIN, WEIGH_IN_UNTIL_HOUR, WIDGET } from './tuning';

/**
 * §10.7 the home screen widget: Today's next thing (weigh-in, the next meal, the session), with one
 * button. Rack isn't running most of the time, so it writes down what's next for the coming days,
 * each thing with the time it's due, and Android (RackWidget.kt) shows the first one that fits the
 * clock and isn't done. `pick` is the same rule, here so it's tested along with the plan.
 *
 * Every button opens Rack at the right place. Nothing is logged behind my back from the home
 * screen: "Ate it" opens Rack, logs the meal and has its Undo, like the app icon's shortcut (§6.2).
 */

export interface WidgetItem {
  /** A meal's id, so a meal answered in a notification is skipped; or "weigh", "train", "note". */
  id: string;
  /** Small print on top: "Lunch · 13:00". */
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

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export interface WidgetInput {
  today: string;
  anchors: Anchor[];
  usuals: UsualMeal[];
  /** Meals already logged or skipped today. */
  logged: string[];
  /** Planned for today and not eaten yet: meal id → name. */
  planned: Record<string, string>;
  /** Leftovers: the pot to offer on a day, if any (§6.3). */
  leftover: (day: string) => string | undefined;
  weighedToday: boolean;
  tracking: 'full' | 'light' | 'off';
  /** The next session in the queue, my days (0 = Monday) and time. */
  next: string;
  days: number[];
  time?: string;
  trainedToday: boolean;
  restToday: boolean;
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

function itemsOn(o: WidgetInput, day: string, today: boolean): WidgetItem[] {
  if (today && o.open) return [item({ id: 'open', label: 'Workout', title: o.open, detail: 'Still open', button: 'Go on' })];
  if (o.pause) {
    if (o.pause.kind === 'vacation' && o.pause.until && day >= o.pause.until) return [item({ id: 'back', label: 'Vacation', title: 'Back home?', detail: 'Rack starts again when you say so', button: 'Open' })];
    return [item({ id: 'pause', label: 'Pause', title: o.pause.kind === 'ill' ? 'Get well' : 'Vacation', detail: 'Nothing is expected' })];
  }
  const out: WidgetItem[] = [];
  if (!(today && o.weighedToday)) out.push(item({ id: 'weigh', label: 'This morning', title: 'Weigh-in', button: 'Weigh in', until: WEIGH_IN_UNTIL_HOUR * 60 }));

  const plan = planLine({ today: day, days: today && o.restToday ? [] : o.days, time: o.time, next: o.next, trainedToday: today && o.trainedToday });
  const training = plan.training && !(today && (o.trainedToday || o.restToday));
  const session = item({ id: 'train', label: o.time && o.days.length ? `Training · ${o.time}` : 'Training', title: o.next, button: 'Start', link: 'rack://workout' });
  if (training && o.time && o.days.length) out.push({ ...session, from: Math.max(DAY_FROM, mins(o.time) - WIDGET.sessionBeforeMin), until: Math.min(DAY_UNTIL, mins(o.time) + WIDGET.sessionAfterMin) });

  if (o.tracking !== 'off') {
    const sorted = [...o.anchors].sort((a, b) => mins(a.time) - mins(b.time));
    for (const a of sorted) {
      if (today && o.logged.includes(a.id)) continue;
      const planned = today ? o.planned[a.id] : undefined;
      const usual = usualFor(o.usuals, a.id, day);
      const left = a.main && a !== sorted[0] ? o.leftover(day) : undefined;
      out.push(
        item({
          id: a.id,
          label: `Next · ${a.time}`,
          title: a.name,
          until: mins(a.time) + MEAL_PICK_WINDOW_MIN + 1,
          ...(planned
            ? { detail: `Planned: ${planned}`, button: 'Ate it', link: `rack://planned/${encodeURIComponent(a.id)}` }
            : usual
              ? { detail: usual.name, button: 'Ate it', link: `rack://usual/${encodeURIComponent(a.id)}` }
              : { detail: left ? `Left over: ${left}` : '', button: 'Add', link: `rack://add/${encodeURIComponent(a.id)}` }),
        }),
      );
    }
  }
  if (training) out.push(session);
  out.push(item({ id: 'end', label: 'Rack', title: 'Nothing due now', detail: today && o.restToday ? `Rest day. Next: ${o.next}` : training ? '' : plan.text }));
  return out;
}

/** What the widget shows: the first thing that's due at this minute and not done. */
export const pick = (d: WidgetDay | undefined, minute: number, done: string[] = []): WidgetItem | undefined => d?.items.find((x) => minute >= x.from && minute < x.until && !done.includes(x.id));

/** The minute the widget has to look again: when something starts or stops being due. */
export const nextLook = (d: WidgetDay | undefined, minute: number): number => Math.min(DAY_UNTIL, ...(d?.items ?? []).flatMap((x) => [x.from, x.until]).filter((m) => m > minute));

