import { lighterWeekDue, lowDay, nextInQueue, queueFrom, sameMusclesAsYesterday, verySoreInARow, weekDots, type DoneSession, type LighterWhy } from '../engine/queue';
import { programme as programmeById, fill } from '../engine/programme';
import { loadsFor, stepSize } from '../engine/plates';
import { bestOf, standsStill } from '../engine/strength';
import { PHASE_NAMES, type EasyNow } from '../engine/phases';
import { SECOND_HEAVY, STALE_SESSION_HOURS } from '../engine/tuning';
import type { Programme, SessionTemplate, Size } from '../engine/types';
import { addDays, dayKey, daysBetween } from './day';
import { db, getMeta } from './db';
import { activeSession, minutesOf, paceNow, planSession, type SessionRow } from './session';
import { reentryLabel, sameWeekOffer, steer } from './phases';
import { asDone, doneSessions, fillContext, getSettings, noRecord, secondHeavy, toHistory, type TrainingSettings } from './training';

/** A session left open this long is asked about next time: Finish it or Discard (§5.7). */
export const STALE_MS = STALE_SESSION_HOURS * 60 * 60 * 1000;

export interface Overview {
  today: string;
  settings: TrainingSettings;
  programme: Programme;
  done: SessionRow[];
  next: SessionTemplate;
  queue: SessionTemplate[];
  dots: { filled: number; total: number };
  /** How many exercises the next session has in its full size. */
  exercises: number;
  /** §6.7 the size it starts in: mine, or Short for the first one after being ill. */
  size: Size;
  /** About how many minutes that takes, by the same calculation as in the workout (§5.7). */
  minutes: number;
  phase: string;
  /** §10.1 `open`: offered today. `rest`: the week's workouts are done. `none`: trained today, or "Not today". */
  workout: 'open' | 'rest' | 'none';
  /** A workout that's still open; `stale` after 3 hours without a set. */
  active?: SessionRow;
  stale: boolean;
  trainedToday: boolean;
  /** Marked as a rest day with "Not today". */
  restToday: boolean;
  /** §5.4 an easy week after a break: running, or it begins with the next workout. */
  easy?: EasyNow;
  /** §5.6 "Very" sore twice in this easy week → offer it once more; put away with this key. */
  sameWeek?: string;
  lighterWeekOffer?: LighterWhy;
  /** §5.4 the next workout's main lift has stood still for 6 weeks: "A second heavy set?" */
  secondHeavy?: { id: string; name: string };
  lighterWeek: boolean;
  /** Muscles the next session shares with yesterday's. */
  sameMuscles: string[];
  /** §4: the first week's exercises, to say how I feel about them. */
  prefsCard: boolean;
  /** §4: "Want to add your old records?" after the first workout. */
  recordsCard: boolean;
}

/** Everything the Train tab and Today need to know about training, in one read. */
export async function trainOverview(now = Date.now()): Promise<Overview | undefined> {
  const settings = await getSettings();
  if (!settings) return undefined;
  const today = dayKey(now);
  const p = programmeById(settings.programmeId);
  const done = await doneSessions();
  const lite: DoneSession[] = await asDone(done);
  const next = nextInQueue(p, lite);
  const active = await activeSession();
  const trainedToday = done.some((s) => s.day === today);
  const restToday = (await getMeta<string | null>('restDay', null)) === today;
  const dots = weekDots(lite, today, p.sessions.length);

  const st = await steer(today);
  const phase = st.training;

  // Lighter week, only when I need one. What came before the last one is dealt with.
  const since = settings.lighterWeekCountFrom ?? settings.returnDay;
  const history = toHistory(done, (await db.sets.toArray()) as never);
  const heavyIds = [...new Set(history.filter((h) => h.role === 'heavy').map((h) => h.exerciseId))];
  const dropping = heavyIds.filter((id) => {
    const last3 = history.filter((h) => h.exerciseId === id && h.role === 'heavy' && h.day >= since && !h.light && !h.easy && !h.lighterWeek).slice(-3).map((h) => bestOf(h.sets) ?? 0);
    return last3.length === 3 && last3[2] < last3[1] && last3[1] < last3[0];
  }).length;
  const runDown = done.filter((s) => s.day >= since && s.day >= addDays(today, -14) && s.readiness && lowDay(s.readiness)).length;
  const lighterDismissed = await getMeta<string | null>('lighterWeekDismissed', null);
  const lighterWeek = st.lighterWeek;
  const said = ((await db.readiness.where('day').aboveOrEqual(since).toArray()) as unknown as { day: string; sore?: string; half?: string }[]).filter((r) => r.sore === 'very');
  const lighterWeekOffer =
    phase.type === 'reentry' || lighterWeek || (lighterDismissed && daysBetween(lighterDismissed, today) < 14)
      ? undefined
      : lighterWeekDue({
          today,
          sessions: lite.filter((_, i) => !done[i].lightOnly && !done[i].easy),
          since,
          mainLiftsDroppingTwice: dropping,
          runDownSessions: runDown,
          verySoreInARow: verySoreInARow(done.filter((s) => !s.lightOnly && s.day >= since).map((s) => ({ day: s.day, templateId: s.templateId, easy: !!s.easy })), said.map((r) => ({ day: r.day, half: r.half ?? 'full' }))),
        });

  const ctx = await fillContext();
  const planned = fill(next, ctx).flat();
  // §5.4 "A second heavy set?" Not in a Cut, and not when the last 6 weeks were partly one.
  const main = planned.find((f) => f.slot.role === 'heavy' && f.exercise.load === 'barbell')?.exercise;
  const cutLately = done.some((s) => s.day > addDays(today, -7 * SECOND_HEAVY.weeks) && s.phase.startsWith(PHASE_NAMES.cut));
  const lift = main && history.filter((h) => h.exerciseId === main.id);
  const still =
    main && lift && phase.type !== 'reentry' && phase.type !== 'cut' && !lighterWeek && !lighterWeekOffer && !cutLately && !(await secondHeavy())[main.id] &&
    stepSize(loadsFor(ctx.gym, 'barbell'), Math.max(...lift.slice(-3).flatMap((h) => h.sets.map((x) => x.weight ?? 0)))) > 0 &&
    standsStill(lift, today);
  const nextMuscles = [...new Set(planned.flatMap((f) => f.exercise.muscles))];
  const prefsCard = !(await getMeta('prefsCardDone', false)) && daysBetween(settings.returnDay, today) < 14;
  const recordsCard = done.length > 0 && !(await getMeta('recordsCardDone', false)) && (await db.pastRecords.count()) === 0 && !Object.keys(await noRecord()).length;

  const mine = settings.size ?? 'full';
  const size = mine === 'full' && (await getMeta('shortNext', false)) ? 'short' : mine;
  const minutes = minutesOf(await planSession(next, size), [], await paceNow());

  return {
    today,
    settings,
    programme: p,
    done,
    next,
    queue: queueFrom(p, next),
    dots,
    exercises: planned.length,
    size,
    minutes,
    // On the training screens an easy week counts from the workout it begins with.
    phase: st.easy?.pending ? reentryLabel(st.easy) : st.line,
    workout: trainedToday || restToday ? 'none' : dots.filled >= p.sessions.length ? 'rest' : 'open',
    active,
    stale: !!active && now - active.touchedAt > STALE_MS,
    trainedToday,
    restToday,
    easy: st.easy,
    sameWeek: await sameWeekOffer(st),
    lighterWeekOffer,
    secondHeavy: still ? { id: main.id, name: main.name } : undefined,
    lighterWeek,
    sameMuscles: trainedToday ? [] : sameMusclesAsYesterday(lite, today, nextMuscles),
    prefsCard,
    recordsCard,
  };
}
