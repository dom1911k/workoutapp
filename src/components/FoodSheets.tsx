import { useState } from 'react';
import { laptop } from '../lib/mode';
import { useLiveQuery } from '../lib/live';
import { Camera, Check, MessageSquareText, ScanLine, Search } from 'lucide-react';
import { BETWEEN, dayStatus, mealNumbers, reallyFood, roughGuess, sortSaved, totals, usualFor, type Anchor, type Entry, type MealItem, type PlateSize, type ProteinLevel, type SavedMeal, type UsualMeal } from '../engine/food';
import { forAmount, portionOf, regram } from '../engine/foods';
import { PLAN_AHEAD_MIN, PLAN_DAYS, REALLY_KCAL, REALLY_PROTEIN_G } from '../engine/tuning';
import { addEntry, anchors as getAnchors, confirmPlanned, copyEntries, deleteEntry, entriesOn, getFood, logFromPot, logSaved, logUsual, mark, removeEntry, saveEdited, saveEntry, saveMeal, savedMeals, undoLog, usualMeals } from '../lib/food';
import { copyLinks, openPots, potsFor, type OpenPot } from '../lib/pots';
import { lightTap } from '../lib/haptics';
import { addDays, dayKey } from '../lib/day';
import { FoodFlow } from './FoodFlow';
import { DescribeSheet, FillSheet, PhotoView } from './AiSheets';
import { isNative } from '../lib/native';
import { demo } from '../lib/demo';
import { photoFirst, removePhoto, takePhoto } from '../lib/photos';
import type { ClaudeAsk } from '../lib/claudeApp';
import { newId } from '../lib/db';
import { ask } from './Confirm';
import { NumberField, Seg, TextField } from './inputs';
import { logOffer, offerWord, PotLines, PotSheet, type PotChoice } from './PotSheet';
import { fmtNum } from '../lib/num';
import { Sheet } from './Sheet';
import { toast } from './Toast';
import { Button, List, Tick } from './ui';

/** Everything about one day's food, live. */
export function useFoodDay(day: string) {
  return useLiveQuery(async () => {
    const [a, entries, usuals, saved, pots] = await Promise.all([getAnchors(), entriesOn(day), usualMeals(), savedMeals(), openPots()]);
    const sorted = [...a].sort((x, y) => (x.time < y.time ? -1 : 1));
    return { anchors: sorted, entries, usuals, saved, pots, ...dayStatus(sorted, entries) };
  }, [day]);
}

export const mealName = (anchors: Anchor[], id: string) => (id === BETWEEN ? 'Between meals' : (anchors.find((a) => a.id === id)?.name ?? id));

/** "~650 kcal, 30 g protein", "520 kcal", or "no numbers". The "~" marks an estimate (§6.2). */
export function numbers(n: { kcal?: number; protein?: number; estimate?: boolean }) {
  const parts = [n.kcal !== undefined ? `${fmtNum(n.kcal)} kcal` : '', n.protein !== undefined ? `${fmtNum(n.protein)} g protein` : ''].filter(Boolean);
  return parts.length ? `${n.estimate ? '~' : ''}${parts.join(', ')}` : 'no numbers';
}

const checkReally = async (kcal?: number, protein?: number) =>
  !reallyFood(kcal, protein, { kcal: REALLY_KCAL, protein: REALLY_PROTEIN_G }) ||
  ask({ title: 'Really?', text: `${numbers({ kcal, protein })} for one entry. Typo?`, action: 'Yes, save it', cancel: 'Change it' });

const ROUGH_SIZES: { value: PlateSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'normal', label: 'Normal' },
  { value: 'big', label: 'Big' },
];
const ROUGH_PROTEIN: { value: ProteinLevel; label: string }[] = [
  { value: 'low', label: 'low' },
  { value: 'medium', label: 'medium' },
  { value: 'high', label: 'high' },
];

type Panel = 'mine' | 'rough' | 'numbers';

const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const nowMins = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long' });
const weekday = (day: string) => WEEKDAY.format(new Date(`${day}T12:00`));
const SHORT = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric' });
const LONG = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
/** "today", "tomorrow", "Friday": the day of a plan, inside a sentence. */
const planDay = (day: string) => (day === dayKey() ? 'today' : day === addDays(dayKey(), 1) ? 'tomorrow' : weekday(day));

/**
 * §6.2 the + sheet: the meal is picked from the time of day and one tap changes it. Scan and
 * search first, then my meals (sorted by what I usually eat at this meal, with "same as
 * yesterday"), a rough guess in one tap, or plain numbers. A meal later today is planned
 * (confirmed with one tap after eating), unless I say it's eaten; one on a later day always is.
 */
export function AddSheet({ day, meal: start, onClose, scan, waiting }: {
  day: string;
  meal: string;
  onClose: () => void;
  scan?: boolean;
  /** Part B: opened again after Android closed Rack while a request was in the Claude app. */
  waiting?: Extract<ClaudeAsk, { kind: 'describe' | 'label' }>;
}) {
  const f = useFoodDay(day);
  const [meal, setMeal] = useState(start);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [flow, setFlow] = useState<'search' | 'scan' | 'describe' | 'label' | null>(waiting ? (waiting.kind === 'describe' ? 'describe' : 'label') : scan ? 'scan' : null);
  const [fillId, setFillId] = useState<string | null>(null);
  const [potFor, setPotFor] = useState<{ m?: SavedMeal; open: OpenPot[] } | null>(null);
  const [planned, setPlanned] = useState<boolean | null>(waiting?.planned ?? null);
  const [n, setN] = useState<{ name: string; kcal?: number; protein?: number }>({ name: '' });
  const same = useLiveQuery(async () => {
    const out: { label: string; entries: Entry[] }[] = [];
    const last = [addDays(day, -7), `Same as last ${weekday(day)}`];
    for (const [from, label] of day > dayKey() ? [[dayKey(), 'Same as today'], [addDays(dayKey(), -1), 'Same as yesterday'], last] : [[addDays(day, -1), 'Same as yesterday'], last]) {
      const es = (await entriesOn(from)).filter((e) => e.meal === meal && e.kind === 'food' && !e.planned);
      if (es.length && !out.some((o) => o.entries.map((e) => e.name).join() === es.map((e) => e.name).join())) out.push({ label, entries: es });
    }
    return out;
  }, [day, meal]);
  if (!f) return null;
  const ahead = day > dayKey();
  // On a day ahead the usual meal comes by itself: there's nothing to plan.
  const usual = ahead ? undefined : usualFor(f.usuals, meal, day);
  const saved = sortSaved(f.saved, meal);
  // §6.3 leftovers: the pots cooked in the last days, to finish first.
  const left = potsFor(f.pots, day);
  const p: Panel = panel ?? (left.length || saved.length || same?.length ? 'mine' : 'rough');
  const anchor = f.anchors.find((a) => a.id === meal);
  const isMain = anchor?.main;
  const logged = f.entries.some((e) => e.meal === meal && e.kind === 'food' && !e.planned);
  const later = day === dayKey() && !!anchor && mins(anchor.time) - nowMins() > PLAN_AHEAD_MIN;
  const plan = ahead || (planned ?? later);
  const word = ahead ? `planned for ${planDay(day)}` : plan ? 'planned' : 'logged';
  const name = mealName(f.anchors, meal);
  const camera = (isNative || demo) && !laptop && !plan;
  const done = (text: string, undo?: () => void) => {
    lightTap();
    toast(text, undo ? { undo } : undefined);
    onClose();
  };
  const logMeal = async (m: SavedMeal) => {
    if (m.pot) return setPotFor({ m, open: left.filter((o) => o.pot.mealId === m.id) });
    const e = await logSaved(m, meal, day, { planned: plan });
    done(`${m.name} ${word}.`, () => void deleteEntry(e.id));
  };

  const photo = async () => {
    let p;
    try {
      p = await takePhoto();
    } catch (e) {
      return toast((e as Error).message, 4000);
    }
    if (!p) return;
    const e = await photoFirst(day, meal, name, p);
    lightTap();
    setFillId(e.id);
  };
  if (fillId) return <FillSheet id={fillId} mealName={name} onClose={onClose} />;
  if (flow === 'describe')
    return (
      <DescribeSheet
        mode="log"
        day={day}
        meal={meal}
        mealName={name}
        planned={plan}
        waiting={waiting?.kind === 'describe'}
        onClose={() => setFlow(null)}
        onRough={() => (setFlow(null), setPanel('rough'))}
        onMeal={(m) => (setFlow(null), void logMeal(m))}
        onDone={onClose}
      />
    );
  if (flow)
    return (
      <FoodFlow
        start={flow === 'label' ? 'search' : flow}
        waitingLabel={flow === 'label' && waiting?.kind === 'label' ? { code: waiting.code, start: waiting.start } : undefined}
        target={{ kind: 'log', day, meal, mealName: name, planned: plan }}
        onClose={() => setFlow(null)}
        onFinished={onClose}
        onMeal={(m) => (setFlow(null), void logMeal(m))}
      />
    );
  if (potFor)
    return (
      <PotSheet
        {...potFor}
        day={day}
        plan={plan}
        onClose={() => setPotFor(null)}
        onLog={async ({ share, from, keep }: PotChoice) => {
          const e = from ? await logFromPot(from, share, meal, day, plan) : await logSaved(potFor.m!, meal, day, { share, keep, planned: plan });
          done(`${e.name} ${word}.`, () => void undoLog(e));
        }}
      />
    );

  return (
    <Sheet title={`${plan ? 'Plan' : meal === BETWEEN ? 'Add' : 'Add to'} ${name.toLowerCase()}`} onClose={onClose}>
      <div className="no-bar -mx-5 overflow-x-auto px-5">
        <Seg fit options={[...f.anchors.map((a) => ({ value: a.id, label: a.name })), { value: BETWEEN, label: 'Between' }]} value={meal} onChange={setMeal} />
      </div>
      {day !== dayKey() && <p className="text-[16px] font-semibold text-soft">{LONG.format(new Date(`${day}T12:00`))}</p>}
      {day === dayKey() && meal !== BETWEEN && (later || planned !== null) && (
        <Seg
          options={[
            { value: 0, label: 'Eaten' },
            { value: 1, label: 'Plan it for later' },
          ]}
          value={plan ? 1 : 0}
          onChange={(v) => setPlanned(!!v)}
        />
      )}
      {usual && (
        <div className="surface flex items-center gap-3 py-2 pr-2 pl-[18px]">
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] leading-snug font-bold tracking-[-0.012em]">{usual.name}</span>
            <span className="block text-[15px] leading-snug text-soft">your usual, {numbers(mealNumbers(usual.items))}</span>
          </span>
          <Button kind={p === 'numbers' ? 'fill' : 'primary'} className="shrink-0" onClick={async () => (await logUsual(usual, day, usual.items, plan), done(`${usual.name} ${word}.`))}>
            {plan ? 'Plan it' : 'Ate it'}
          </Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        {!laptop && (
          <Button kind="fill" onClick={() => setFlow('scan')}>
            <ScanLine size={21} strokeWidth={2} aria-hidden /> Scan
          </Button>
        )}
        <Button kind="fill" onClick={() => setFlow('search')}>
          <Search size={21} strokeWidth={2} aria-hidden /> Search
        </Button>
        <Button kind="fill" className={laptop || camera ? '' : 'col-span-2'} onClick={() => setFlow('describe')}>
          <MessageSquareText size={21} strokeWidth={2} aria-hidden /> Describe
        </Button>
        {camera && (
          <Button kind="fill" onClick={() => void photo()}>
            <Camera size={21} strokeWidth={2} aria-hidden /> Photo
          </Button>
        )}
      </div>
      <Seg
        options={[
          { value: 'mine', label: 'My meals' },
          { value: 'rough', label: 'Rough guess' },
          { value: 'numbers', label: 'Numbers' },
        ]}
        value={p}
        onChange={setPanel}
      />
      {p === 'mine' && (left.length > 0 || saved.length > 0 || !!same?.length) && (
        <List>
          {left.map((o) => (
            <div key={o.pot.id} className="flex items-center gap-2">
              <button onClick={() => setPotFor({ open: [o] })} className="min-h-16 min-w-0 flex-1 py-2.5 text-left active:opacity-60">
                <PotLines o={o} day={day} />
              </button>
              <Button kind="fill" className="-mr-1.5 shrink-0" onClick={() => void logOffer(o, meal, day, plan).then(onClose)}>
                {offerWord(o)}
              </Button>
            </div>
          ))}
          {same?.map((o) => (
            <button
              key={o.label}
              onClick={async () => {
                const copies = await copyEntries(o.entries, day, meal);
                if (plan) for (const c of copies) await saveEntry({ ...c, planned: true });
                done(`${o.label.replace('Same as', 'Copied from')}${ahead ? `, ${word}` : ''}.`, () => void Promise.all(copies.map((c) => deleteEntry(c.id))));
              }}
              className="flex min-h-16 w-full items-center gap-3 py-2.5 text-left active:opacity-60"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] leading-snug font-bold tracking-[-0.012em]">{o.label}</span>
                <span className="block truncate text-[15px] text-soft">
                  {o.entries.map((e) => e.name ?? 'food').join(', ')}, {numbers(totals(o.entries))}
                </span>
              </span>
              <span className="text-[15px] font-semibold text-soft">Copy</span>
            </button>
          ))}
          {saved.map((m) => (
            <button key={m.id} onClick={() => void logMeal(m)} className="flex min-h-16 w-full items-center gap-3 py-2.5 text-left active:opacity-60">
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] leading-snug font-bold tracking-[-0.012em]">{m.name}</span>
                <span className="block text-[15px] leading-snug text-soft">{m.pot ? `pot, your share ${Math.round((m.pot.usualShare ?? 1) * 100)} %, ${numbers(portionOf(mealNumbers(m.items), m.pot.usualShare ?? 1))}` : numbers(mealNumbers(m.items))}</span>
              </span>
              <span className="text-[15px] font-semibold text-soft">{plan ? 'Plan' : 'Log'}</span>
            </button>
          ))}
        </List>
      )}
      {p === 'mine' && !saved.length && !same?.length && !left.length && <p className="text-[15px] leading-snug text-soft">No saved meals yet. Any logged meal can be saved from its entry, or build one under My meals.</p>}
      {p === 'rough' && (
        <div className="space-y-2.5">
          <p className="text-[15px] leading-snug text-soft">How big was the plate, and how much protein? Marked as an estimate.</p>
          <RoughGrid
            onPick={async (size, protein) => {
              const g = roughGuess(size, protein);
              const label = ROUGH_SIZES.find((x) => x.value === size)!.label;
              const e = await addEntry({ day, meal, kind: 'food', name: `${label} plate, ${protein} protein`, ...g, estimate: true, source: 'rough', ...(plan ? { planned: true } : {}) });
              done(`~${g.kcal} kcal ${word}.`, () => void deleteEntry(e.id));
            }}
          />
        </div>
      )}
      {p === 'numbers' && (
        <div className="space-y-2">
          <TextField label="What (optional)" placeholder="Kebab, coffee with milk …" value={n.name} onChange={(nm) => setN({ ...n, name: nm })} />
          <div className="flex gap-2">
            <NumberField stack className="flex-1" label="kcal" decimal={false} value={n.kcal} onChange={(kcal) => setN({ ...n, kcal })} />
            <NumberField stack className="flex-1" label="Protein" unit="g" value={n.protein} onChange={(protein) => setN({ ...n, protein })} />
          </div>
          <Button
            className="w-full"
            disabled={n.kcal === undefined && n.protein === undefined}
            onClick={async () => {
              if (!(await checkReally(n.kcal, n.protein))) return;
              const e = await addEntry({ day, meal, kind: 'food', name: n.name.trim() || undefined, kcal: n.kcal, protein: n.protein, source: 'numbers', ...(plan ? { planned: true } : {}) });
              done(`${word.charAt(0).toUpperCase()}${word.slice(1)}.`, () => void deleteEntry(e.id));
            }}
          >
            {plan ? 'Plan' : 'Log'}
          </Button>
        </div>
      )}
      {isMain && !logged && !plan && (
        <Button kind="quiet" className="w-full" onClick={async () => (await mark(day, meal, 'skipped'), done(`${name} marked as skipped.`))}>
          Skipped {name.toLowerCase()}
        </Button>
      )}
    </Sheet>
  );
}

/** §6.2 the rough guess: plate size by protein, one tap. */
export function RoughGrid({ onPick }: { onPick: (size: PlateSize, protein: ProteinLevel) => void }) {
  return (
    <div className="grid grid-cols-[62px_1fr_1fr_1fr] gap-1.5">
      <span />
      {ROUGH_PROTEIN.map((pr) => (
        <span key={pr.value} className="self-end text-center text-[15px] leading-tight font-semibold text-soft">
          {pr.label} protein
        </span>
      ))}
      {ROUGH_SIZES.map((sz) => (
        <RoughRow key={sz.value} size={sz} onPick={(protein) => onPick(sz.value, protein)} />
      ))}
    </div>
  );
}

function RoughRow({ size, onPick }: { size: { value: PlateSize; label: string }; onPick: (p: ProteinLevel) => void }) {
  return (
    <>
      <span className="self-center text-[15px] font-bold">{size.label}</span>
      {ROUGH_PROTEIN.map((pr) => {
        const g = roughGuess(size.value, pr.value);
        return (
          <button key={pr.value} onClick={() => onPick(pr.value)} className="flex min-h-15 flex-col items-center justify-center rounded-[24px] bg-card active:opacity-60">
            <span className="text-[17px] leading-tight font-bold">~{g.kcal}</span>
            <span className="text-[14px] leading-tight text-soft">{g.protein} g</span>
          </button>
        );
      })}
    </>
  );
}

/** §6.2: every entry can be edited, moved, copied or deleted, always with Undo. */
export function EntrySheet({ entry, anchors, onClose }: { entry: Entry; anchors: Anchor[]; onClose: () => void }) {
  const [e, setE] = useState(entry);
  const today = dayKey();
  const food = useLiveQuery(async () => (entry.foodId ? ((await getFood(entry.foodId)) ?? null) : null), [entry.foodId]);
  const regramTo = (g: number | undefined) => {
    if (!g) return setE({ ...e, grams: g });
    if (food) return setE({ ...e, grams: g, ...forAmount(food.per100, g) });
    const item = regram({ name: e.name ?? '', grams: e.grams, kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat }, g);
    setE({ ...e, grams: g, kcal: item.kcal, protein: item.protein, carbs: item.carbs, fat: item.fat });
  };
  return (
    <Sheet title={entry.kind === 'food' ? (entry.name ?? 'Entry') : entry.kind === 'skipped' ? 'Skipped' : 'Don’t know'} onClose={onClose}>
      {entry.planned && e.day <= today && (
        <Button
          big
          className="w-full"
          onClick={async () => {
            await confirmPlanned({ ...e, planned: true });
            lightTap();
            toast(`${e.name ?? 'Meal'} logged.`, { undo: () => void saveEdited(entry) });
            onClose();
          }}
        >
          Ate it
        </Button>
      )}
      {entry.kind === 'food' && (
        <>
          <TextField label="What" value={e.name ?? ''} onChange={(name) => setE({ ...e, name })} />
          {e.grams !== undefined && <NumberField label="Amount" unit={food?.unit ?? 'g'} decimal={false} value={e.grams} onChange={regramTo} />}
          <div className="flex gap-2">
            <NumberField stack className="flex-1" label="kcal" decimal={false} value={e.kcal} onChange={(kcal) => setE({ ...e, kcal })} />
            <NumberField stack className="flex-1" label="Protein" unit="g" value={e.protein} onChange={(protein) => setE({ ...e, protein })} />
          </div>
          <Seg
            options={[
              { value: 0, label: 'Exact' },
              { value: 1, label: '~ Estimate' },
            ]}
            value={e.estimate ? 1 : 0}
            onChange={(v) => setE({ ...e, estimate: !!v })}
          />
          {(e.carbs !== undefined || e.fat !== undefined) && (
            <p className="text-[15px] text-soft">
              {[e.carbs !== undefined && `carbs ${fmtNum(e.carbs, 1)} g`, e.fat !== undefined && `fat ${fmtNum(e.fat, 1)} g`].filter(Boolean).join(', ')}
            </p>
          )}
          {e.items && e.items.length > 1 && <p className="text-[15px] text-soft">{e.items.map((i) => (i.grams ? `${i.name} ${i.grams} g` : i.name)).join(', ')}</p>}
          {entry.photoId && (
            <div className="space-y-1">
              <PhotoView id={entry.photoId} small />
              <Button
                kind="quiet"
                onClick={async () => {
                  if (!(await ask({ title: 'Remove the photo?', text: 'The entry stays; only the photo goes.', action: 'Remove', danger: true }))) return;
                  await removePhoto(entry);
                  toast('Photo removed.');
                  onClose();
                }}
              >
                Remove photo
              </Button>
            </div>
          )}
        </>
      )}
      {entry.planned && (
        <div className="space-y-2">
          <div className="label">Day</div>
          <div className="no-bar -mx-5 overflow-x-auto px-5">
            <Seg
              fit
              options={Array.from({ length: PLAN_DAYS + 1 }, (_, i) => addDays(today, i)).map((d) => ({ value: d, label: d === today ? 'Today' : SHORT.format(new Date(`${d}T12:00`)) }))}
              value={e.day}
              onChange={(d) => setE({ ...e, day: d })}
            />
          </div>
        </div>
      )}
      <div className="space-y-2">
        <div className="label">Meal</div>
        <div className="no-bar -mx-5 overflow-x-auto px-5">
          <Seg fit options={[...anchors.map((a) => ({ value: a.id, label: a.name })), { value: BETWEEN, label: 'Between' }]} value={e.meal} onChange={(meal) => setE({ ...e, meal })} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button
          kind="fill"
          onClick={async () => {
            const back = await removeEntry(entry);
            toast('Deleted.', { undo: () => void back() });
            onClose();
          }}
        >
          Delete
        </Button>
        {entry.kind === 'food' && entry.day <= today && (
          <Button
            kind="fill"
            onClick={async () => {
              const copy = await addEntry({ ...e, id: undefined, at: undefined, photoId: undefined, pots: await copyLinks(e.pots), day: today, source: 'copy' } as never);
              toast(entry.day === today ? 'Copied.' : 'Copied to today.', { undo: () => void deleteEntry(copy.id) });
              onClose();
            }}
          >
            {entry.day === today ? 'Copy' : 'Copy to today'}
          </Button>
        )}
        {entry.kind === 'food' && !entry.mealId && (
          <Button
            kind="fill"
            onClick={async () => {
              const m: SavedMeal = { id: newId(), name: e.name?.trim() || 'My meal', items: e.items ?? [{ name: e.name?.trim() || 'My meal', kcal: e.kcal, protein: e.protein }], uses: { [e.meal]: 1 }, lastUsed: Date.now() };
              await saveMeal(m);
              await saveEntry({ ...e, mealId: m.id });
              toast(`Saved as “${m.name}” in My meals.`);
              onClose();
            }}
          >
            Save as my meal
          </Button>
        )}
        <Button
          className={entry.kind === 'food' && entry.day > today === !!entry.mealId ? '' : 'col-span-2'}
          onClick={async () => {
            if (!(await checkReally(e.kcal, e.protein))) return;
            const old = entry;
            await saveEdited(e);
            toast(e.day !== old.day ? `Moved to ${planDay(e.day)}.` : e.meal !== old.meal ? `Moved to ${mealName(anchors, e.meal).toLowerCase()}.` : 'Saved.', { undo: () => void saveEdited(old) });
            onClose();
          }}
        >
          Save
        </Button>
      </div>
    </Sheet>
  );
}

/**
 * §6.2 the usual meal, filled in: one tap on "Ate it" logs it; "Change" opens today's copy
 * without changing the saved version; "Skipped" is real information.
 */
export function UsualRow({ u, day, main, big }: { u: UsualMeal; day: string; main: boolean; big?: boolean }) {
  const [change, setChange] = useState(false);
  // On the big card its name is the title already; there "Ate it" has a line to itself.
  return (
    <div className={big ? '' : 'space-y-3'}>
      {!big && (
        <p className="text-[17px] leading-snug">
          <b>{u.name}</b>
          <span className="block text-[15px] text-soft">your usual, {numbers(mealNumbers(u.items))}</span>
        </p>
      )}
      <div className={`flex gap-2 ${big ? 'flex-wrap gap-y-3' : ''}`}>
        <Button
          kind={big ? 'primary' : 'fill'}
          className={big ? 'w-full' : 'flex-[1.6]'}
          onClick={async () => {
            lightTap();
            await logUsual(u, day);
            toast(`${u.name} logged.`, {
              undo: async () => {
                const e = (await entriesOn(day)).filter((x) => x.mealId === u.id).pop();
                if (e) await deleteEntry(e.id);
              },
            });
          }}
        >
          <Check size={22} strokeWidth={2.4} aria-hidden /> Ate it
        </Button>
        <Button kind={big ? 'quiet' : 'fill'} className="flex-1" onClick={() => setChange(true)}>
          Change
        </Button>
        {main && (
          <Button kind={big ? 'quiet' : 'fill'} className="flex-1" onClick={() => void mark(day, u.anchor, 'skipped').then(() => toast('Marked as skipped.'))}>
            Skip
          </Button>
        )}
      </div>
      {change && <ChangeSheet u={u} day={day} onClose={() => setChange(false)} />}
    </div>
  );
}

/** "No banana today": a copy for today only. */
function ChangeSheet({ u, day, onClose }: { u: UsualMeal; day: string; onClose: () => void }) {
  const [items, setItems] = useState<(MealItem & { on: boolean })[]>(u.items.map((i) => ({ ...i, on: true })));
  const chosen = items.filter((i) => i.on).map(({ on: _on, ...i }) => i);
  return (
    <Sheet title={`${u.name}, today`} onClose={onClose}>
      <p className="text-[15px] text-soft">Only today changes. Your usual stays as it is.</p>
      <List>
        {items.map((it, k) => (
          <div key={k} className="flex items-center gap-2 py-1.5">
            <button aria-pressed={it.on} onClick={() => setItems(items.map((x, j) => (j === k ? { ...x, on: !x.on } : x)))} className="flex min-h-13 min-w-0 flex-1 items-center gap-3 text-left text-[16px] leading-snug font-semibold active:opacity-60">
              <Tick on={it.on} />
              <span className={it.on ? '' : 'text-soft line-through'}>{it.name}</span>
            </button>
            <NumberField className="w-32 !px-3.5" decimal={false} unit="kcal" value={it.kcal} onChange={(kcal) => setItems(items.map((x, j) => (j === k ? { ...x, kcal } : x)))} />
          </div>
        ))}
      </List>
      <Button
        className="w-full"
        disabled={!chosen.length}
        onClick={async () => {
          await logUsual(u, day, chosen);
          lightTap();
          toast('Logged.');
          onClose();
        }}
      >
        Log {numbers(mealNumbers(chosen))}
      </Button>
    </Sheet>
  );
}

/** §6.2: the next morning, one card for yesterday's missing main meals: Add, Skipped, Don't know. */
export function MissingCard({ day, missing, first }: { day: string; missing: Anchor[]; first: boolean }) {
  const [add, setAdd] = useState<string | null>(null);
  const [fill, setFill] = useState<string | null>(null);
  const mine = useLiveQuery(() => entriesOn(day), [day]);
  const a = missing[0];
  // §6.6 a photo taken yesterday and not filled in: that's the thing to do, not "Skipped".
  const photo = mine?.find((e) => e.fill && e.meal === a.id);
  // §6.2 it was planned and never confirmed: most likely it was eaten.
  const plans = mine?.filter((e) => e.planned && e.meal === a.id) ?? [];
  if (photo)
    return (
      <div className="space-y-2">
        <p className="text-[17px] leading-snug">Yesterday’s {a.name.toLowerCase()}: a photo, not filled in yet.</p>
        <Button kind={first ? 'primary' : 'fill'} className="w-full" onClick={() => setFill(photo.id)}>
          {photo.fill?.state === 'ready' ? 'Check the list' : 'Fill in'}
        </Button>
        {fill && <FillSheet id={fill} mealName={a.name} onClose={() => setFill(null)} />}
      </div>
    );
  return (
    <div className="space-y-2">
      <p className="text-[17px] leading-snug">
        Yesterday’s {missing.map((m) => m.name.toLowerCase()).join(' and ')} {missing.length > 1 ? 'are' : 'is'} missing.
        {missing.length > 1 && <span className="text-soft"> First: {a.name.toLowerCase()}.</span>}
        {plans.length > 0 && <span className="block text-soft">Planned: {plans.map((e) => e.name ?? 'a meal').join(', ')}.</span>}
      </p>
      {plans.length > 0 && (
        <Button
          kind={first ? 'primary' : 'fill'}
          className="w-full"
          onClick={async () => {
            lightTap();
            for (const e of plans) await confirmPlanned(e);
            toast(`${a.name} logged.`, { undo: () => void Promise.all(plans.map((e) => saveEntry(e))) });
          }}
        >
          Ate it
        </Button>
      )}
      <div className="flex gap-2">
        <Button kind={first && !plans.length ? 'primary' : 'fill'} className="flex-1" onClick={() => setAdd(a.id)}>
          {plans.length ? 'Other' : 'Add'}
        </Button>
        <Button kind="fill" className="flex-1" onClick={() => void mark(day, a.id, 'skipped')}>
          Skipped
        </Button>
        <Button kind="fill" className="flex-1 !px-1" onClick={() => void mark(day, a.id, 'unknown')}>
          Don’t know
        </Button>
      </div>
      {add && <AddSheet day={day} meal={add} onClose={() => setAdd(null)} />}
    </div>
  );
}
