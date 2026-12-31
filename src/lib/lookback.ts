import { mondayOf, nextIn, noteToShow, summaryText, timelineRows, type SummaryInput } from '../engine/lookback';
import { phaseStory, sentencesOf, spanWords, type PhaseStory } from '../engine/phaseStory';
import { expectedWords, pauseOn, PHASE_NAMES, planned, type Pause } from '../engine/phases';
import { programme } from '../engine/programme';
import { bestOf, bestRecord } from '../engine/strength';
import { bests } from '../engine/records';
import { SUMMARY } from '../engine/tuning';
import { trend } from '../engine/weight';
import { activitiesBetween } from './activities';
import { addDays, dayKey, daysBetween } from './day';
import { db, getMeta, newId, setMeta } from './db';
import { goalViews, progressWords } from './goals';
import { allPauses, allPhases, steer } from './phases';
import type { PhotoRow } from './photos';
import { foodDays, learnedBurn, load, reviews, weekOf } from './review';
import { bodyNow, targetsFor } from './targets';
import { allExercises, doneSessions, exerciseById, getSettings, pastRecords, toHistory } from './training';
import { burnOf } from '../engine/targets';

/**
 * §9 and §7 on the phone: my notes from when it went well (and when one shows), waist and
 * progress photos, and the summary for Claude (§11). The rules are in engine/lookback.ts.
 */

// ---- What worked then (§9) ----

export interface WorkedNote {
  id: string;
  /** The day I wrote it. */
  day: string;
  at: number;
  /** Roughly when it was: "summer 2023". */
  when?: string;
  week?: string;
  trained?: string;
  ate?: string;
  easy?: string;
  ended?: string;
  /** One sentence from the weekly review ("What helped this week?", §8). */
  text?: string;
  /** From the weekly review, or a phase I saved (§2 "How it went"). Left out: written by me. */
  from?: 'review' | 'phase';
  /** A copy of that phase's numbers. */
  story?: PhaseStory;
  photoId?: string;
  /** The last day it was shown on Today. */
  shownOn?: string;
}

/** The questions a note answers (§9), all optional. */
export const NOTE_FIELDS = [
  ['week', 'What my week looked like'],
  ['trained', 'When I trained'],
  ['ate', 'What and when I ate'],
  ['easy', 'What made it easy'],
  ['ended', 'What ended it'],
] as const;
export type NoteField = (typeof NOTE_FIELDS)[number][0];

export const hasWords = (n: Partial<WorkedNote>) => NOTE_FIELDS.some(([k]) => !!n[k]?.trim()) || !!n.text?.trim();

/** Newest first. */
export const allNotes = async () => ((await db.notesThatWorked.toArray()) as unknown as WorkedNote[]).sort((a, b) => b.at - a.at);

/** A note saved. `photo`: a new one, `null` to take it off, or left out to keep it. */
export async function saveNote(n: WorkedNote, photo?: { data: string; width?: number; height?: number } | null): Promise<void> {
  const old = n.photoId;
  let photoId = old;
  if (photo) {
    photoId = newId();
    await db.photos.put({ id: photoId, day: n.day, at: Date.now(), ...photo } as never);
  } else if (photo === null) photoId = undefined;
  const clean = Object.fromEntries(Object.entries({ ...n, photoId }).filter(([, v]) => v !== undefined && v !== '')) as unknown as WorkedNote;
  await db.notesThatWorked.put(clean as never);
  if (old && old !== photoId) await db.photos.delete(old);
}

/** Deleted, with its photo. Returns what's needed to undo it. */
export async function deleteNote(n: WorkedNote): Promise<() => Promise<void>> {
  const photo = n.photoId ? await db.photos.get(n.photoId) : undefined;
  await db.notesThatWorked.delete(n.id);
  if (n.photoId) await db.photos.delete(n.photoId);
  return async () => {
    if (photo) await db.photos.put(photo);
    await db.notesThatWorked.put(n as never);
  };
}

// ---- How a phase went (§2) ----

export interface StoryPage {
  story: PhaseStory;
  running: boolean;
  /** My sentences from its weekly reviews. They're notes of their own already. */
  sentences: { week: string; text: string }[];
  saved?: WorkedNote;
}
const storyId = (phaseId: string) => `phase-${phaseId}`;

export async function storyPage(phaseId: string, today = dayKey()): Promise<StoryPage | undefined> {
  const [phases, pauses, exercises, revs] = await Promise.all([allPhases(), allPauses(), allExercises(), reviews()]);
  const first = phases.find((p) => p.id === phaseId)?.start;
  if (!first) return undefined;
  const d = await load(first, today);
  const row = timelineRows(phases, pauses, trend(d.weigh), today).find((r) => r.phase.id === phaseId);
  if (!row) return undefined;
  const { start, last } = row;
  // §5.4 a break in the middle of a phase says nothing about how the lifts went in it.
  const history = toHistory(d.sessions, (await db.sets.where('day').between(start, last, true, true).toArray()) as never).filter((h) => row.phase.type === 'reentry' || !(h.easy || h.lighterWeek));
  const story = phaseStory({
    type: row.phase.type,
    start,
    last,
    weeks: row.weeks,
    why: row.phase.why,
    kg: row.kg,
    weighDays: d.weigh.map((w) => w.day),
    sessions: d.sessions.map((s) => s.day),
    food: foodDays(d, start, last),
    lifts: exercises.filter((e) => e.main).map((e) => ({ name: e.name, history: history.filter((h) => h.exerciseId === e.id) })).filter((l) => l.history.length),
    pauses,
  });
  return {
    story,
    running: row.running,
    sentences: sentencesOf(revs, start, last).map((r) => ({ week: r.week, text: r.helped!.trim() })),
    saved: (await db.notesThatWorked.get(storyId(phaseId))) as unknown as WorkedNote | undefined,
  };
}

/** One entry per phase in My best times: my sentence and a copy of the numbers. Returns the way back. */
export async function saveStory(phaseId: string, story: PhaseStory, text: string): Promise<() => Promise<void>> {
  const id = storyId(phaseId);
  const old = await db.notesThatWorked.get(id);
  await saveNote({ ...(old as unknown as WorkedNote), id, day: dayKey(), at: Date.now(), from: 'phase', when: spanWords(story.start, story.last), text: text.trim(), story: JSON.parse(JSON.stringify(story)) as PhaseStory });
  return async () => void (await (old ? db.notesThatWorked.put(old) : db.notesThatWorked.delete(id)));
}

// ---- One note at the right moment (§9) ----

interface NoteCard {
  id: string;
  day: string;
}

/**
 * Once a day at start: after a week with under 2 sessions, or after a longer gap, one of my notes
 * goes on Today. At most once a week, never on a pause, and only notes with words in them.
 */
export async function noteMoment(today = dayKey()): Promise<void> {
  const lastOpen = await getMeta<string | null>('lastOpen', null);
  if (lastOpen === today) return;
  await setMeta('lastOpen', today);
  const settings = await getSettings();
  if (!settings) return;
  const pauses = await allPauses();
  if (pauseOn(pauses, today)) return;
  // Oldest first: of the notes never shown, the one written first comes first.
  const notes = (await allNotes()).filter(hasWords).reverse();
  const lastMonday = addDays(mondayOf(today), -7);
  const days = Array.from({ length: 7 }, (_, k) => addDays(lastMonday, k));
  const id = noteToShow({
    notes,
    today,
    lastWeekSessions: (await doneSessions()).filter((s) => s.day >= lastMonday && s.day <= addDays(lastMonday, 6)).length,
    // Not a week before my return, nor one mostly on a pause.
    lastWeekCounts: settings.returnDay <= lastMonday && days.filter((d) => pauseOn(pauses, d)).length <= 3,
    lastOpen: lastOpen ?? undefined,
  });
  if (!id) return;
  await db.notesThatWorked.update(id, { shownOn: today });
  await setMeta('noteCard', { id, day: today } satisfies NoteCard);
}

/** The note on Today, for a week or until I close it. */
export async function noteCardNow(today = dayKey()): Promise<WorkedNote | undefined> {
  const c = await getMeta<NoteCard | null>('noteCard', null);
  if (!c || daysBetween(c.day, today) >= 7) return undefined;
  return (await db.notesThatWorked.get(c.id)) as unknown as WorkedNote | undefined;
}

export const closeNoteCard = () => setMeta('noteCard', null);

// ---- Waist and progress photos (§7) ----

export type MeasureKind = 'waist' | 'front' | 'side';

export interface Measure {
  id: string;
  day: string;
  at: number;
  kind: MeasureKind;
  /** Waist. */
  cm?: number;
  /** Front or side photo. */
  photoId?: string;
}

/** Oldest first. */
export async function measures(kind?: MeasureKind): Promise<Measure[]> {
  const rows = (await (kind ? db.measurements.where('kind').equals(kind).toArray() : db.measurements.toArray())) as unknown as Measure[];
  return rows.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.at - b.at));
}

/** One waist a day: a second one that day replaces the first. */
export async function saveWaist(day: string, cm: number): Promise<void> {
  const same = (await measures('waist')).find((m) => m.day === day);
  await db.measurements.put({ id: same?.id ?? newId(), day, at: Date.now(), kind: 'waist', cm } as never);
}

/** A front or side photo, kept in the app only (never in the gallery). One of each a day. */
export async function saveBodyPhoto(kind: 'front' | 'side', day: string, photo: { data: string; width?: number; height?: number }): Promise<void> {
  const same = (await measures(kind)).find((m) => m.day === day);
  const photoId = newId();
  await db.photos.put({ id: photoId, day, at: Date.now(), ...photo } as never);
  await db.measurements.put({ id: same?.id ?? newId(), day, at: Date.now(), kind, photoId } as never);
  if (same?.photoId) await db.photos.delete(same.photoId);
}

export async function deleteMeasure(m: Measure): Promise<() => Promise<void>> {
  const photo = m.photoId ? await db.photos.get(m.photoId) : undefined;
  await db.measurements.delete(m.id);
  if (m.photoId) await db.photos.delete(m.photoId);
  return async () => {
    if (photo) await db.photos.put(photo);
    await db.measurements.put(m as never);
  };
}

export const photoOf = async (m?: Measure) => (m?.photoId ? ((await db.photos.get(m.photoId)) as unknown as PhotoRow | undefined) : undefined);

/** Days until the next waist and photos (0 or less: due), and whether I've started at all. */
export async function measureDue(today = dayKey()) {
  const all = await measures();
  const last = (k: MeasureKind[]) => all.filter((m) => k.includes(m.kind)).at(-1)?.day;
  return { waist: nextIn('waist', last(['waist']), today), photos: nextIn('photos', last(['front', 'side']), today), started: all.length > 0 };
}

// ---- Photos in backups (§11) ----

/** How much the photos take, for the switch: "12 photos, about 1.4 MB". */
export async function photoSize(): Promise<{ count: number; mb: number }> {
  let count = 0;
  let chars = 0;
  await db.photos.each((p) => {
    count++;
    chars += String((p as unknown as PhotoRow).data ?? '').length;
  });
  return { count, mb: Math.round(((chars * 3) / 4 / 1e6) * 10) / 10 };
}

// ---- The summary for Claude (§11) ----

const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const short = (d: string) => SHORT.format(new Date(`${d}T12:00`));

function pauseWords(p: Pause, today: string): string {
  const last = p.end ? addDays(p.end, -1) : p.until && p.until <= today ? addDays(p.until, -1) : undefined;
  const span = last ? `${short(p.start)} to ${short(last)}` : `since ${short(p.start)}`;
  if (p.kind === 'ill') return `ill ${span}`;
  return `vacation ${span}, ${p.level === 'meals' ? 'meals only' : p.level === 'camera' ? 'rough numbers from photos' : 'nothing logged'}`;
}

/** An adjusted answer: "−50 kcal", or the option chosen ("short"). */
const choiceWords = (c: string) => (/^-?\d+$/.test(c) ? `${Number(c) < 0 ? '−' : '+'}${Math.abs(Number(c))} kcal` : c);

/** The last 4 full weeks (and this week so far, from its 3rd day), gathered for summaryText. */
export async function summaryInput(today = dayKey()): Promise<SummaryInput> {
  // The last 4 full weeks, and this week so far once it has a few days in it.
  const monday = mondayOf(today);
  const from = addDays(monday, -7 * SUMMARY.weeks);
  const soFar = daysBetween(monday, today) + 1;
  const firsts = [...Array.from({ length: SUMMARY.weeks }, (_, k) => addDays(from, 7 * k)), ...(soFar >= SUMMARY.thisWeekFromDays ? [monday] : [])];
  const to = firsts.at(-1) === monday ? today : addDays(monday, -1);
  const [st, d, views, learned, t, body, settings, revs] = await Promise.all([
    steer(today),
    load(from, today),
    goalViews(today),
    learnedBurn(),
    targetsFor(today),
    bodyNow(),
    getSettings(),
    reviews(),
  ]);
  const weeks = firsts.map((f) => {
    const w = weekOf(d, f, today);
    // This week so far: only the days up to today.
    return f === monday ? { ...w, soFar, activeDays: w.activeDays - (7 - soFar) } : w;
  });

  // Lifts done heavy in these weeks, main lifts first.
  const history = toHistory(d.sessions, (await db.sets.where('day').aboveOrEqual(from).toArray()) as never).filter((h) => h.role === 'heavy' && !h.light && h.day >= from);
  const ids = [...new Set(history.map((h) => h.exerciseId))];
  const lifts = (
    await Promise.all(
      ids.map(async (id) => {
        const e = await exerciseById(id);
        const mine = history.filter((h) => h.exerciseId === id);
        // The best set in these weeks, picked exactly as My best times picks it.
        const top = bests(mine, []).sinceReturn;
        return {
          main: !!e?.main,
          name: e?.name ?? id,
          weeks: firsts.map((f) => {
            const xs = mine.filter((h) => h.day >= f && h.day <= addDays(f, 6)).map((h) => bestOf(h.sets) ?? 0).filter((x) => x > 0);
            return xs.length ? Math.max(...xs) : undefined;
          }),
          heaviest: top ? `${String(top.weight).replace(/\.0$/, '')} × ${top.reps}` : undefined,
          oldBest: bestRecord(await pastRecords(id)),
        };
      }),
    )
  ).sort((a, b) => Number(b.main) - Number(a.main));

  // Weight: the trend from the start of the 4 weeks to now.
  const pts = trend(d.weigh);
  const inside = d.weigh.filter((w) => w.day >= from && w.day <= to);
  const before = [...pts].reverse().find((p) => p.day < from && daysBetween(p.day, from) <= 10) ?? pts.find((p) => p.day >= from);
  const last = [...pts].reverse().find((p) => p.day <= to);
  const enough = inside.length >= 5 && before && last && last.day > before.day;

  const waist = await measures('waist');
  const wTo = waist.at(-1);
  const wFrom = [...waist].reverse().find((m) => m.day <= from) ?? waist.find((m) => m.day >= from);

  const logs = (await db.painLogs.where('day').between(from, to, true, true).toArray()) as unknown as { day: string; exerciseId?: string; level: number }[];
  const byEx = new Map<string, Set<string>>();
  for (const l of logs) if (l.exerciseId && l.level >= 3) byEx.set(l.exerciseId, new Set([...(byEx.get(l.exerciseId) ?? []), l.day]));
  const pain = await Promise.all([...byEx.entries()].map(async ([id, days]) => ({ name: (await exerciseById(id))?.name ?? id, days: days.size })));

  const n = st.now;
  const next = st.booked ?? planned(st.phases)[0];
  const ANSWER = { accepted: 'accepted', adjusted: 'accepted, changed to', declined: 'declined', seen: 'seen' } as const;
  return {
    today,
    from,
    to,
    phase: n
      ? {
          label: st.label,
          expected: n.phase.type === 'reentry' ? 'weight isn’t judged in Re-entry' : expectedWords(n.phase.type, last?.trend),
          why: n.phase.why?.trim() || undefined,
          next: next ? `${PHASE_NAMES[next.type]}${next.weeks ? `, ${next.weeks} weeks` : ''}` : undefined,
        }
      : undefined,
    goals: views.filter((v) => v.goal.role !== 'parked' && !v.goal.reached).map((v) => ({ name: v.name, progress: progressWords(v.goal, v.progress), main: v.goal.main, role: v.goal.role })),
    weeks,
    target: t ? { kcal: t.kcal, protein: t.protein } : undefined,
    burn: { learned: learned?.value, formula: body.body ? Math.round(burnOf(body.body) / 10) * 10 : undefined },
    lifts: lifts.map(({ main: _main, ...l }) => l),
    weight: { from: enough ? before!.trend : undefined, to: enough ? last!.trend : undefined, weighIns: inside.length, lastKg: inside.at(-1)?.kg },
    waist: wTo ? { from: wFrom ? [wFrom.day, wFrom.cm!] : undefined, to: [wTo.day, wTo.cm!] } : undefined,
    pain,
    reviews: revs
      .filter((r) => r.day >= from && r.day <= to)
      .reverse()
      .map((r) => ({ day: r.day, text: r.suggestion.text, why: r.suggestion.reason, answer: r.answer ? ANSWER[r.answer] + (r.choice && r.answer === 'adjusted' ? `: ${choiceWords(r.choice)}` : '') : undefined })),
    pauses: d.pauses.filter((p) => (p.end ?? '9999') > from && p.start <= to).map((p) => pauseWords(p, today)),
    activities: await activitiesBetween(from, to),
    programme: settings ? programme(settings.programmeId).name : undefined,
    sessionsPerWeek: settings ? programme(settings.programmeId).sessions.length : undefined,
  };
}

/** "Copy summary for Claude" (§11): ready to paste, question first. */
export async function summaryNow(today = dayKey()): Promise<string> {
  return summaryText(await summaryInput(today));
}
