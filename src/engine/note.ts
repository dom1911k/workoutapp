import { usualFor, type Anchor, type Entry, type UsualMeal } from './food';
import { shortName } from './foods';
import { lastAte, mealLine, type Taps } from './now';
import { EAT_GAP, NOTE_QUIET } from './tuning';

/**
 * §6.1 the note after a long gap: one quiet notification, 45 minutes after the gap is reached, only
 * if a main meal is still open, at most once a day. When and what is worked out here; Android's
 * alarm clock sends it (GapNote.kt), also with Rack closed, and checks the quiet hours and "once a
 * day" again at that moment.
 */
export interface GapNote {
  /** When, in ms. */
  at: number;
  /** The next open meal: what "Ate my usual" and "Skipped" are about. */
  meal: string;
  title: string;
  text: string;
  /** "Ate my usual" is offered: the meal has one and nothing else is planned for it. */
  usual: boolean;
}

export interface NoteInput {
  now: number;
  day: string;
  /** The switch in Your day. */
  on: boolean;
  /** On vacation or ill, or the question after a break is still open. */
  away: boolean;
  tracking: 'full' | 'light' | 'off';
  gapH: number;
  /** My meals in my order, today's entries and what I tapped on Today. */
  anchors: Anchor[];
  entries: Entry[];
  taps: Taps;
  usuals: UsualMeal[];
  /** When I first opened Rack today. Before the first food it counts from there. */
  seen?: number;
}

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Inside 21:30–08:00 (over midnight) nothing is sent. `t` in minutes from midnight. */
export function inQuiet(t: number, from = mins(NOTE_QUIET.from), to = mins(NOTE_QUIET.to)): boolean {
  return from <= to ? t >= from && t < to : t >= from || t < to;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function gapNote(o: NoteInput): GapNote | undefined {
  if (!o.on || o.away || o.tracking === 'off') return undefined;
  const open = mealLine(o.anchors, o.entries, o.taps);
  if (!open.some((a) => a.main)) return undefined;
  const ate = lastAte(o.entries);
  const since = ate?.at ?? o.seen;
  if (since === undefined) return undefined;
  const at = since + (o.gapH * 60 + EAT_GAP.noteMin) * 60_000;
  const clock = new Date(at);
  // Dropped, not moved: neither to the morning, nor to right now when it's already over.
  if (at <= o.now || inQuiet(clock.getHours() * 60 + clock.getMinutes())) return undefined;
  const next = open[0];
  const planned = o.entries.filter((e) => e.planned && e.meal === next.id).map((e) => shortName(e, 'food')).join(', ');
  const usual = planned ? undefined : usualFor(o.usuals, next.id, o.day);
  const last = ate && o.anchors.find((a) => a.id === ate.meal);
  return {
    at,
    meal: next.id,
    title: !ate ? 'No food logged yet today.' : `It’s been a while since ${last ? lower(last.name) : 'you last ate'}.`,
    text: `${next.name} is next.${planned ? ` Planned: ${planned}.` : usual ? ` Your usual: ${usual.name}.` : ''}`,
    usual: !!usual,
  };
}
