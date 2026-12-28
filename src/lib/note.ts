import { isWeekend, loggedMeals, type Entry } from '../engine/food';
import { gapNote, type GapNote } from '../engine/note';
import { EAT_GAP, NOTE_QUIET } from '../engine/tuning';
import { toast } from '../components/Toast';
import { dayKey } from './day';
import { getMeta, setMeta } from './db';
import { anchors, entriesOn, logUsual, mark, usualMeals } from './food';
import { isNative, Rack } from './native';
import { todaySteer } from './phases';
import { saveYourDay, taps, yourDay } from './today';
import { keepSending } from './widget';

/**
 * §6.1 the note after a long gap: "It's been a while since breakfast." with the answer built in,
 * "Ate my usual", "Skipped", "Open". The rules are in engine/note.ts.
 *
 * The phone's own alarm clock (Android) sends it, also when Rack is closed, after a restart and
 * after an update. Answers tapped in it are kept by Android first and taken over here when Rack
 * opens (§11), so nothing gets lost.
 */

/** When I first opened Rack today, on this device. */
async function seenToday(now: number): Promise<number> {
  const day = dayKey(now);
  const s = await getMeta<{ day: string; at: number } | null>('openedAt', null);
  if (s?.day === day) return s.at;
  await setMeta('openedAt', { day, at: now });
  return now;
}

/** What Android has to know: today's note, if there is one, and what's logged already. */
export async function noteNow(now = Date.now()): Promise<{ day: string; logged: string[]; ate: number; note?: GapNote }> {
  const day = dayKey(now);
  const [entries, mine, s] = await Promise.all([entriesOn(day), yourDay(), todaySteer(now)]);
  const note = gapNote({
    now,
    day,
    on: mine.note,
    away: !!s.st.now?.paused || !!s.gap,
    tracking: s.st.now?.tracking ?? 'full',
    gapH: mine.gapH,
    anchors: await anchors(),
    entries,
    taps: await taps(day),
    usuals: await usualMeals(),
    seen: await seenToday(now),
  });
  const eaten = entries.filter((e) => e.kind === 'food' && !e.planned);
  return { day, logged: [...loggedMeals(entries)], ate: Math.max(0, ...eaten.map((e) => e.at)), ...(note ? { note } : {}) };
}

let sent = '';

async function sendNote(): Promise<void> {
  if (!isNative || !(await getMeta('setupDone', false))) return;
  const n = await noteNow();
  // Asked the first time it's needed: food is logged and the next long gap would have a note.
  if (n.note && n.ate && !(await Rack.notificationsAllowed()).allowed) {
    if (await getMeta('noteAsked', false)) return;
    await setMeta('noteAsked', true);
    toast('Allow notifications for one quiet note a day, if you haven’t eaten for a long time.', 5000);
    if (!(await Rack.askNotifications()).allowed) await saveYourDay({ note: false });
  }
  const text = JSON.stringify(n);
  if (text === sent) return;
  await Rack.setNote({ ...n, quietFrom: NOTE_QUIET.from, quietTo: NOTE_QUIET.to, maxPerDay: EAT_GAP.notes });
  sent = text;
}

/** The switch in Your day. False: Android doesn't let Rack send notifications. */
export async function setNote(on: boolean): Promise<boolean> {
  if (on && isNative && !(await Rack.askNotifications().catch(() => ({ allowed: false }))).allowed) return false;
  await saveYourDay({ note: on });
  return true;
}

export interface NoteAnswer {
  day: string;
  meal: string;
  answer: 'usual' | 'skipped';
  at: number;
}

/** What was tapped in the note, into the diary, with the time I tapped it. */
export async function takeOver(answers: NoteAnswer[]): Promise<void> {
  for (const a of answers) {
    if ((await entriesOn(a.day)).some((e: Entry) => e.meal === a.meal && !e.planned)) continue;
    if (a.answer === 'skipped') {
      await mark(a.day, a.meal, 'skipped');
      continue;
    }
    const mine = (await usualMeals()).filter((u) => u.anchor === a.meal);
    const u = (isWeekend(a.day) && mine.find((x) => x.weekend)) || mine.find((x) => !x.weekend) || mine[0];
    if (u) await logUsual(u, a.day, u.items, false, a.at);
  }
}

const takeAnswers = async () => {
  const { answers } = await Rack.takeNoteAnswers().catch(() => ({ answers: [] as NoteAnswer[] }));
  await takeOver(answers);
};

/** A moment after the last change. Shorter than the widget's: a meal just logged must keep it quiet. */
const AFTER_CHANGE_MS = 500;

/** Keeps the phone's alarm and Rack's answers in step. */
export function startNote(): () => void {
  if (!isNative) return () => undefined;
  const stop = keepSending(async () => {
    await takeAnswers();
    await sendNote();
  }, AFTER_CHANGE_MS);
  const sub = Rack.addListener('noteAnswer', () => void takeAnswers());
  return () => {
    stop();
    void sub.then((s) => s.remove());
  };
}

/** Whether the note can be sent at all, for Your day. In the browser there's nothing to allow. */
export const noteAllowed = async () => !isNative || (await Rack.notificationsAllowed().catch(() => ({ allowed: false }))).allowed;
