import { totals, type Entry } from '../engine/food';
import { inWords } from '../engine/foods';
import { getMeta, setMeta } from '../lib/db';
import { entriesOn, makeUsual, usualMeals } from '../lib/food';
import { useLiveQuery } from '../lib/live';
import { numbers } from './FoodSheets';
import { andList } from './Targets';
import { toast } from './Toast';
import { Button } from './ui';

export interface MealSoFar {
  entries: Entry[];
  /** §6.1 a breakfast of two or more foods, and no usual one yet. */
  offer: boolean;
}

/** What this meal has already, while I'm adding to it. */
export function useSoFar(t: { day: string; meal: string; planned?: boolean } | undefined): MealSoFar | undefined {
  return useLiveQuery(async () => {
    if (!t) return undefined;
    const entries = (await entriesOn(t.day)).filter((e) => e.meal === t.meal && e.kind === 'food' && !e.fill && !!e.planned === !!t.planned);
    const foods = entries.filter((e) => e.source !== 'rough').reduce((n, e) => n + (e.items?.length || 1), 0);
    const offer = t.meal === 'breakfast' && !t.planned && foods > 1 && !(await getMeta('usualAsked', false)) && !(await usualMeals()).some((u) => u.anchor === 'breakfast');
    return { entries, offer };
  }, [t?.day, t?.meal, t?.planned]);
}

/** §6.2 "Breakfast so far: oat flakes and skyr, 337 kcal", under the search that's ready for the next food. */
export function SoFar({ name, so, undo, onDone }: { name: string; so: MealSoFar; /** Takes the last one out again. */ undo?: { last: Entry; on: () => void }; onDone: () => void }) {
  return (
    <div className="surface space-y-2.5 py-3 pr-2.5 pl-[18px]">
      <div className="flex items-center gap-2">
        <p role="status" className="min-w-0 flex-1 text-[16px] leading-snug">
          <b>{name} so far:</b> {andList(so.entries.map((e) => inWords(e)))}, {numbers(totals(so.entries.map((e) => ({ ...e, planned: undefined }))))}
        </p>
        {undo && (
          <button onClick={undo.on} aria-label={`Undo ${inWords(undo.last)}`} className="min-h-12 shrink-0 rounded-full px-4 text-[16px] font-bold active:bg-fill">
            Undo
          </button>
        )}
      </div>
      {so.offer && (
        <div className="pr-2">
          <Button
            kind="fill"
            className="w-full"
            onClick={async () => {
              const undo = await makeUsual('breakfast', so.entries);
              toast('That’s your usual breakfast now. One tap from tomorrow.', { undo });
              onDone();
            }}
          >
            Make this your usual breakfast
          </Button>
          <Button kind="quiet" className="-mb-2 w-full" onClick={() => setMeta('usualAsked', true)}>
            It varies
          </Button>
        </div>
      )}
    </div>
  );
}
