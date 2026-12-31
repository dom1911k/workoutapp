import { addDays } from '../lib/day';
import type { PhaseNow } from './phases';
import { tooLight } from './gym';
import { barbellSetup, candidates, fill, type FillContext } from './programme';
import type { Exercise, Joint, Programme } from './types';
import { FRESH } from './tuning';

/** §5.2 "Same accessories, or some new ones?" at the start of a phase. */
export interface FreshOption {
  slot: string;
  session: string;
  now: Exercise;
  /** One other exercise for the same slot. */
  other: Exercise;
}

/** Not in Re-entry, not on a pause, and not in two weeks at maintenance inside another phase: that one just goes on. */
export const freshTime = (n: PhaseNow | undefined): boolean => !!n && !n.paused && !n.phase.resumes && n.phase.type !== 'reentry' && n.day <= FRESH.cardDays;

/** A slot in a finished workout, oldest first. Swapped for one day only doesn't count. */
export interface SlotDone {
  day: string;
  slot: string;
  exerciseId: string;
}

/**
 * Did this slot get another exercise in the last 6 weeks? Either I chose it (`chosenOn`), or it
 * took the place of another one by itself, for example because the gym changed.
 */
export function changedLately(slot: string, now: string, done: SlotDone[], chosenOn: string | undefined, today: string): boolean {
  const from = addDays(today, -FRESH.sameDays);
  if (chosenOn && chosenOn > from) return true;
  const here = done.filter((x) => x.slot === slot);
  const first = here.find((x) => x.exerciseId === now)?.day;
  return here.some((x) => x.exerciseId !== now && (!first || x.day < first)) && (!first || first > from);
}

/**
 * Every accessory of the programme with one alternative for its slot: one my gear allows, that I
 * like or find fine, that isn't in the programme already and spares every sore area. Main lifts and
 * their lighter versions aren't accessories. A slot that evens out the sets (31 December 2026) only
 * gets something of the same kind, or the hamstrings would be short again. `without`: how many accessories have none to offer.
 */
export function freshOptions(p: Programme, c: FillContext, o: { avoid: Joint[]; changed: (slot: string, exerciseId: string) => boolean }): { options: FreshOption[]; without: number } {
  const sessions = p.sessions.map((t) => ({ t, blocks: fill(t, c) }));
  const taken = new Set(sessions.flatMap((s) => s.blocks.flat().map((f) => f.exercise.id)));
  const avoid = new Set([...c.sore, ...o.avoid]);
  const options: FreshOption[] = [];
  let without = 0;
  for (const { t, blocks } of sessions)
    for (const block of blocks)
      for (const f of block) {
        if (f.slot.role !== 'accessory' || f.exercise.main) continue;
        // Never two barbell set-ups in one superset, whichever of the two I switch.
        const partner = block.filter((x) => x !== f).flatMap((x) => [x.exercise, ...options.filter((y) => y.slot === x.slot.key).map((y) => y.other)]);
        const other = o.changed(f.slot.key, f.exercise.id)
          ? undefined
          : candidates(f.slot, c).find((e) => !taken.has(e.id) && !e.main && (!f.slot.before || e.pattern === f.exercise.pattern) && !tooLight(c.gym, e) && !e.joints.some((j) => avoid.has(j)) && !(barbellSetup(e) && partner.some(barbellSetup)));
        if (!other) {
          without++;
          continue;
        }
        taken.add(other.id);
        options.push({ slot: f.slot.key, session: t.name, now: f.exercise, other });
      }
  return { options, without };
}
