import { App as CapApp } from '@capacitor/app';
import Dexie from 'dexie';
import type { Anchor, Entry, UsualMeal } from '../engine/food';
import { widgetPlan, type WidgetDay } from '../engine/widget';
import { db, getMeta } from './db';
import { isNative, Rack } from './native';
import { trainOverview } from './overview';
import { steer } from './phases';
import { openPots, potsFor } from './pots';

/**
 * §10.7 what the home screen widget shows, worked out here and handed to Android. The rules are in
 * engine/widget.ts. It's names and times only: no weight, no calories, since anybody can see the
 * home screen.
 */
export async function widgetNow(now = Date.now()): Promise<WidgetDay[] | undefined> {
  if (!(await getMeta('setupDone', false))) return undefined;
  const o = await trainOverview(now);
  if (!o) return undefined;
  const today = o.today;
  const [st, food, open, entries, usuals] = await Promise.all([steer(today), import('./food'), openPots(), db.foodLog.where('day').equals(today).toArray() as unknown as Promise<Entry[]>, db.usualMeals.toArray() as unknown as Promise<UsualMeal[]>]);
  const anchors: Anchor[] = await food.anchors();
  const paused = st.now?.paused;
  const planned: Record<string, string> = {};
  for (const e of entries) if (e.planned) planned[e.meal] = planned[e.meal] ? `${planned[e.meal]}, ${e.name ?? 'food'}` : (e.name ?? 'food');
  return widgetPlan({
    today,
    anchors,
    usuals,
    logged: [...new Set(entries.filter((e) => !e.planned).map((e) => e.meal))],
    planned,
    leftover: (day) => potsFor(open, day)[0]?.pot.name,
    weighedToday: (await db.weighIns.where('day').equals(today).count()) > 0,
    tracking: st.now?.tracking ?? 'full',
    next: o.next.name,
    days: o.settings.days,
    time: o.settings.time,
    trainedToday: o.trainedToday,
    restToday: o.restToday,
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

export function startWidget(): () => void {
  if (!isNative) return () => undefined;
  const send = () => void sendWidget().catch((e) => console.error('Widget not updated', e));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(send, AFTER_CHANGE_MS);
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

