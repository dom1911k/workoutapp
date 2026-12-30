import { App as CapApp } from '@capacitor/app';
import Dexie from 'dexie';
import type { Entry, UsualMeal } from '../engine/food';
import { shortName } from '../engine/foods';
import { widgetPlan, type WidgetDay } from '../engine/widget';
import { db, getMeta } from './db';
import { isNative, Rack } from './native';
import { trainOverview } from './overview';
import { todaySteer } from './phases';
import { openPots, potsFor } from './pots';
import { dayTargetsOn, targetsFor } from './targets';
import { doingNow, taps, yourDay } from './today';

/**
 * §10.7 what the home screen widget shows, worked out here and handed to Android. The rules are in
 * engine/widget.ts. It's names only: no weight, no calories, since anybody can see the
 * home screen.
 */
export async function widgetNow(now = Date.now()): Promise<WidgetDay[] | undefined> {
  if (!(await getMeta('setupDone', false))) return undefined;
  const o = await trainOverview(now);
  if (!o) return undefined;
  const today = o.today;
  const [s, food, open, entries, usuals, day, tapped] = await Promise.all([todaySteer(now), import('./food'), openPots(), db.foodLog.where('day').aboveOrEqual(today).toArray() as unknown as Promise<Entry[]>, db.usualMeals.toArray() as unknown as Promise<UsualMeal[]>, yourDay(), taps(today)]);
  const paused = s.st.now?.paused;
  return widgetPlan({
    today,
    doing: doingNow({
      now,
      o,
      s,
      anchors: await food.anchors(),
      entries: entries.filter((e) => e.day === today),
      weighed: (await db.weighIns.where('day').equals(today).count()) > 0,
      targets: (await dayTargetsOn(today)) ?? (await targetsFor(today)),
      day,
      taps: tapped,
    }),
    usuals,
    planned: (day, meal) => entries.filter((e) => e.planned && e.day === day && e.meal === meal).map((e) => shortName(e, 'food')).join(', ') || undefined,
    leftover: (day) => potsFor(open, day)[0]?.pot.name,
    next: o.next.name,
    workoutOn: day.workout,
    weekDone: o.dots.filled >= o.programme.sessions.length,
    ...(o.active && !o.stale ? { open: o.active.name } : {}),
    ...(paused ? { pause: { kind: paused.kind, until: paused.until } } : {}),
  });
}

let sent = '';

/** Hands the plan to Android, if it changed. */
export async function sendWidget(): Promise<void> {
  if (!isNative) return;
  const days = await widgetNow();
  if (!days) return;
  const text = JSON.stringify(days);
  if (text === sent) return;
  await Rack.setWidget({ days });
  sent = text;
}

/** A few seconds after the last change, and when Rack leaves the screen: that's when the widget is seen. */
const AFTER_CHANGE_MS = 3000;

/** Tells Android something now, a moment after every change, and whenever Rack comes or goes. */
export function keepSending(what: () => Promise<void>, afterMs: number): () => void {
  const send = () => void what().catch((e) => console.error('Android not told', e));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(send, afterMs);
  };
  send();
  Dexie.on('storagemutated', changed);
  // On coming back the day may have changed; on leaving, the last tap must be in it.
  const sub = CapApp.addListener('appStateChange', send);
  return () => {
    clearTimeout(timer);
    Dexie.on('storagemutated').unsubscribe(changed);
    void sub.then((s) => s.remove());
  };
}

export const startWidget = (): (() => void) => (isNative ? keepSending(sendWidget, AFTER_CHANGE_MS) : () => undefined);
