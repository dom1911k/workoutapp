import { afterMidnight, dayKey } from './day';
import type { Anchor, Entry } from '../engine/food';
import { moveDown, pullUp, putAway, tapsOn, type Doing, type Taps } from '../engine/now';
import { dayPicture, roomForSnack, type Targets } from '../engine/targets';
import { EAT_GAP } from '../engine/tuning';
import { getMeta, setMeta } from './db';
import type { Overview } from './overview';
import type { TodaySteer } from './phases';

/** §10.1 my settings for Today ("Your day"), next to the meals themselves. The laptop has them too. */
export interface YourDay {
  /** The weigh-in comes after this many meals. */
  weighAfter: number;
  /** The workout is offered on Today. */
  workout: boolean;
  /** Food leads after this many hours without any. */
  gapH: number;
  /** One quiet note after a long gap (§6.1). */
  note: boolean;
}

export const yourDay = async (): Promise<YourDay> => ({ weighAfter: 0, workout: true, gapH: EAT_GAP.h, note: true, ...(await getMeta<Partial<YourDay>>('yourDay', {})) });
export const saveYourDay = async (d: Partial<YourDay>) => setMeta('yourDay', { ...(await yourDay()), ...d });

/** What I tapped today, on this device only (LOCAL_META in stamps.ts). */
export const taps = async (day = dayKey()): Promise<Taps> => tapsOn(day, (await getMeta<Taps | null>('taps', null)) ?? undefined);

async function change(f: (t: Taps) => Taps): Promise<() => Promise<void>> {
  const before = await taps();
  await setMeta('taps', f(before));
  return () => setMeta('taps', before);
}

/** A row tapped: that's the one thing now. */
export const bringUp = (id: string, now = Date.now()) => change((t) => pullUp(t, id, now));
/** "Later". The answer is the undo. */
export const later = (id: string, meal: boolean, now = Date.now()) => change((t) => moveDown(t, id, now, meal));
/** "Not today", for the weigh-in. */
export const notToday = (id: string) => change((t) => putAway(t, id));

/** The day so far, for the rules in engine/now.ts. Today and the widget both ask here. */
export function doingNow(p: { now: number; o: Overview; s: TodaySteer; anchors: Anchor[]; entries: Entry[]; weighed: boolean; targets?: Targets; day: YourDay; taps: Taps; yesterday?: boolean; extras?: string[] }): Doing {
  const { o, s, now } = p;
  const d = new Date(now);
  return {
    now,
    minute: d.getHours() * 60 + d.getMinutes() + (afterMidnight(now) ? 24 * 60 : 0),
    takeover: s.gap && !o.active ? 'gap' : s.st.now?.paused && !(o.active && !o.stale) ? 'pause' : o.active ? 'workout' : undefined,
    anchors: p.anchors,
    weighAfter: p.day.weighAfter,
    entries: p.entries,
    weighed: p.weighed,
    workout: p.day.workout ? o.workout : 'none',
    tracking: s.st.now?.tracking ?? 'full',
    review: !!s.review,
    room: !!p.targets && roomForSnack(dayPicture(p.targets, p.anchors, p.entries)),
    yesterday: p.yesterday,
    extras: p.extras ?? [],
    gapH: p.day.gapH,
    afterGap: s.afterGap,
    taps: p.taps,
  };
}
