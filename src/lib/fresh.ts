import { changedLately, freshOptions, freshTime, type FreshOption, type SlotDone } from '../engine/fresh';
import { AREA_JOINTS, type Area } from '../engine/pain';
import { FRESH } from '../engine/tuning';
import { addDays, dayKey } from './day';
import { db, getMeta, setMeta } from './db';
import { steer } from './phases';
import { chooseForGood, doneSessions, fillContext, getSettings, programmeFor } from './training';

export interface Fresh {
  phaseId: string;
  options: FreshOption[];
  /** Accessories without an alternative, or changed not long ago. */
  without: number;
}

/** §5.2 what the card on Train is about. Once per phase, and only if there's something to offer. */
export async function freshNow(today = dayKey()): Promise<Fresh | undefined> {
  const { now, easy } = await steer(today);
  // §5.4 no new exercises in the easy weeks, also while they wait for the next workout.
  if (easy || !freshTime(now) || (await getMeta('freshAsked', '')) === now!.phase.id) return undefined;
  const settings = await getSettings();
  if (!settings) return undefined;
  const [ctx, sessions, chosenOn, logs] = await Promise.all([
    fillContext(),
    doneSessions(),
    getMeta<Record<string, string>>('slotChosenOn', {}),
    db.painLogs.where('day').above(addDays(today, -FRESH.painDays)).toArray() as unknown as Promise<{ area: Area; level: number }[]>,
  ]);
  const done: SlotDone[] = sessions.flatMap((s) => s.items.filter((i) => i.slot && !i.once && !i.skipped).map((i) => ({ day: s.day, slot: i.slot!.key, exerciseId: i.exerciseId })));
  const found = freshOptions(programmeFor(settings), ctx, {
    avoid: logs.filter((l) => l.level > 0).flatMap((l) => AREA_JOINTS[l.area] ?? []),
    changed: (slot, id) => changedLately(slot, id, done, chosenOn[slot], today),
  });
  return found.options.length ? { phaseId: now!.phase.id, ...found } : undefined;
}

/** My answer, also "Keep them all" (nothing chosen). The answer is the undo. */
export async function answerFresh(phaseId: string, choice: Record<string, string> = {}): Promise<() => Promise<void>> {
  const before = await getMeta('freshAsked', '');
  const undo = Object.keys(choice).length ? await chooseForGood(choice) : undefined;
  await setMeta('freshAsked', phaseId);
  return async () => {
    await undo?.();
    await setMeta('freshAsked', before);
  };
}
