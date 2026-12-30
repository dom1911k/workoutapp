import { useEffect, useState } from 'react';
import { laptop } from '../lib/mode';
import { useLiveQuery } from '../lib/live';
import { Camera, Check, ChevronDown, CookingPot, Copy, MessageSquareText, Pencil, Plus, ScanLine, Search, type LucideIcon } from 'lucide-react';
import { BETWEEN, dayStatus, loggedMeals, mealNow, mealNumbers, openMeals, reallyFood, roughGuess, sortSaved, totals, usualFor, type Anchor, type Entry, type MealItem, type PlateSize, type ProteinLevel, type SavedMeal, type UsualMeal } from '../engine/food';
import { firstShare, forAmount, germanOf, portionOf, regram, servingsIn, shareWords, shortName } from '../engine/foods';
import { PLAN_DAYS, REALLY_KCAL, REALLY_PROTEIN_G } from '../engine/tuning';
import { addEntry, anchors as getAnchors, combineEntries, confirmPlanned, copyEntries, deleteEntry, entriesOn, getFood, itemsOf, logFromPot, logSaved, logUsual, mark, removeEntry, saveEdited, saveEntry, saveMeal, savedMeals, skipMeal, undoLog, usualMeals } from '../lib/food';
import { copyLinks, openPots, potsFor, type OpenPot } from '../lib/pots';
import { lightTap } from '../lib/haptics';
import { addDays, atOn, dayKey } from '../lib/day';
import { FoodFlow } from './FoodFlow';
import { DescribeSheet, FillSheet, PhotoView, SmallName } from './AiSheets';
import { isNative } from '../lib/native';
import { openAdd } from '../lib/navBus';
import { demo } from '../lib/demo';
import { photoFirst, removePhoto, takePhoto } from '../lib/photos';
import type { ClaudeAsk } from '../lib/claudeApp';
import { newId } from '../lib/db';
import { ask } from './Confirm';
import { NumberField, Seg, TextField, TimeField } from './inputs';
import { logOffer, offerWord, potFacts, PotSheet, type PotChoice } from './PotSheet';
import { fmtNum } from '../lib/num';
import { Sheet } from './Sheet';
import { toast } from './Toast';
import { capital } from './Targets';
import { Button, Fit, ItemRow, List, RoundButton, Tick } from './ui';

/** Everything about one day's food, live. */
export function useFoodDay(day: string) {
  return useLiveQuery(async () => {
    const [a, entries, usuals, saved, pots] = await Promise.all([getAnchors(), entriesOn(day), usualMeals(), savedMeals(), openPots()]);
    return { anchors: a, entries, usuals, saved, pots, ...dayStatus(a, entries) };
  }, [day]);
}
export type FoodDay = NonNullable<ReturnType<typeof useFoodDay>>;

/** What a meal was called that isn't in my day any more. */
const GONE: Record<string, string> = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner' };
export const mealName = (anchors: Anchor[], id: string) => (id === BETWEEN ? 'Between meals' : (anchors.find((a) => a.id === id)?.name ?? GONE[id] ?? 'Another meal'));

/** The meal + stands for on a day: the one I just ate at or the next open one today, a missing one on a past day, the dinner to plan ahead. */
export function plusMeal(f: FoodDay, day: string): string {
  if (day === dayKey()) return mealNow(f.anchors, f.entries, Date.now());
  if (day < dayKey()) return f.missing[0]?.id ?? BETWEEN;
  const mains = f.anchors.filter((a) => a.main);
  const free = mains.filter((a) => !f.entries.some((e) => e.meal === a.id) && !usualFor(f.usuals, a.id, day));
  return (free.pop() ?? mains.pop() ?? f.anchors[0]).id;
}

/** The meals of my day side by side, one chosen. */
export const WhichMeal = ({ anchors, value, onChange }: { anchors: Anchor[]; value: string; onChange: (meal: string) => void }) => (
  <div className="no-bar -mx-5 overflow-x-auto px-5">
    <Seg fit options={[...anchors.map((a) => ({ value: a.id, label: a.name })), { value: BETWEEN, label: 'Between' }]} value={value} onChange={onChange} />
  </div>
);

/** When it was eaten, "14:35". Nothing when it was filed on another day: then nobody knows. */
export const eatenAt = (e: Entry) => (e.kind === 'food' && !e.planned && dayKey(e.at) === e.day ? hhmm(e.at) : undefined);
export const hhmm = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** "~650 kcal, 30 g protein", "520 kcal", or "no numbers". The "~" marks an estimate (§6.2). */
export function numbers(n: { kcal?: number; protein?: number; estimate?: boolean }) {
  const parts = [n.kcal !== undefined ? `${fmtNum(n.kcal)} kcal` : '', n.protein !== undefined ? `${fmtNum(n.protein)} g protein` : ''].filter(Boolean);
  return parts.length ? `${n.estimate ? '~' : ''}${parts.join(', ')}` : 'no numbers';
}

/** "1 of 2 servings, 1,235 kcal". A share is only mine once I've logged it; without either it's the whole pot. */
export function potWords(pot: NonNullable<SavedMeal['pot']>, whole: { kcal?: number; protein?: number }): string {
  const share = firstShare(pot);
  const words = pot.usualShare === undefined && !pot.servings ? 'the whole pot' : `${pot.usualShare === undefined ? '' : 'your '}${shareWords(share, pot.servings)} ${servingsIn(share, pot.servings) ? 'servings' : 'of the pot'}`;
  return `${words}, ${numbers({ kcal: portionOf(whole, share).kcal })}`;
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

type Panel = 'rough' | 'numbers';

const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long' });
const weekday = (day: string) => WEEKDAY.format(new Date(`${day}T12:00`));
const SHORT = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric' });
const LONG = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
/** "today", "tomorrow", "Friday": the day of a plan, inside a sentence. */
const planDay = (day: string) => (day === dayKey() ? 'today' : day === addDays(dayKey(), 1) ? 'tomorrow' : weekday(day));

/**
 * §6.2 the add sheet: what I usually eat at this meal first, one tap each, and the other ways at the
 * bottom near the thumb: search, scan, a rough guess, a photo, words or plain numbers. The meal is
 * the next open one; a tap on the title changes it. A meal further down my day is planned (confirmed
 * with one tap after eating), unless I say it's eaten; one on a later day always is.
 */
export function AddSheet({ day, meal: start, onClose, how, planned: asPlan, eaten, waiting }: {
  day: string;
  meal: string;
  onClose: () => void;
  /** Straight to the search ("Add more") or the camera; closing that closes it all. */
  how?: 'search' | 'scan';
  planned?: boolean;
  /** Opened from the big card: I'm eating it now, wherever it is in my order. */
  eaten?: boolean;
  /** Part B: opened again after Android closed Rack while a request was in the Claude app. */
  waiting?: Extract<ClaudeAsk, { kind: 'describe' | 'label' }>;
}) {
  const f = useFoodDay(day);
  const [meal, setMeal] = useState(start);
  const [choose, setChoose] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [flow, setFlow] = useState<'search' | 'scan' | 'describe' | 'label' | null>(waiting ? (waiting.kind === 'describe' ? 'describe' : 'label') : (how ?? null));
  const [fillId, setFillId] = useState<string | null>(null);
  const [potFor, setPotFor] = useState<{ m?: SavedMeal; open: OpenPot[] } | null>(null);
  const [planned, setPlanned] = useState<boolean | null>(waiting?.planned ?? asPlan ?? null);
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
  const today = day === dayKey();
  const ahead = day > dayKey();
  // On a day ahead the usual meal comes by itself: there's nothing to plan.
  const usual = ahead ? undefined : usualFor(f.usuals, meal, day);
  const saved = sortSaved(f.saved, meal);
  // §6.3 leftovers: the pots cooked in the last days, to finish first.
  const left = potsFor(f.pots, day);
  const empty = !usual && !left.length && !saved.length && !same?.length;
  // Nothing of mine to offer yet: the rough guess is the quickest way.
  const p: Panel | undefined = panel ?? (empty ? 'rough' : undefined);
  const anchor = f.anchors.find((a) => a.id === meal);
  const logged = f.entries.some((e) => e.meal === meal && e.kind === 'food' && !e.planned);
  const open = openMeals(f.anchors, loggedMeals(f.entries));
  const later = today && !(eaten && meal === start) && open.findIndex((a) => a.id === meal) > 0;
  const plan = meal === BETWEEN && !ahead ? false : ahead || (planned ?? later);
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
        onClose={() => (how ? onClose() : setFlow(null))}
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

  const title = `${plan ? 'Plan' : meal === BETWEEN ? 'Add' : 'Add to'} ${name.toLowerCase()}`;
  const tool = (Icon: LucideIcon, label: string, on: () => void, chosen?: boolean) => (
    <button onClick={on} aria-pressed={chosen} className={`flex min-h-16 min-w-0 flex-auto flex-col items-center justify-center gap-1 rounded-[24px] px-2 text-[14px] leading-tight font-bold active:brightness-95 ${chosen ? 'bg-pick text-on-pick' : 'bg-card'}`}>
      <Icon size={21} strokeWidth={2} aria-hidden />
      <Fit width={inTool}>{label}</Fit>
    </button>
  );
  const show = (x: Panel) => () => setPanel(p === x && !empty ? null : x);
  return (
    <Sheet
      title={
        <button onClick={() => setChoose(!choose)} aria-expanded={choose} aria-label={`${title}. Change the meal`} className="-my-1 flex min-h-12 max-w-full items-center gap-1.5 text-left active:opacity-60">
          <span className="min-w-0">{title}</span>
          <ChevronDown size={22} strokeWidth={2.4} className={`shrink-0 ${choose ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      }
      name={title}
      onClose={onClose}
      footer={
        <div className="space-y-2">
          <div className="flex gap-2">
            {tool(CookingPot, 'Rough guess', show('rough'), p === 'rough')}
            {camera && tool(Camera, 'Photo', () => void photo())}
            {tool(MessageSquareText, 'Describe', () => setFlow('describe'))}
            {tool(Pencil, 'Numbers', show('numbers'), p === 'numbers')}
          </div>
          <div className="flex gap-2">
            <button onClick={() => setFlow('search')} className="flex min-h-15 min-w-0 flex-1 items-center gap-3 rounded-full bg-card px-5 text-left text-[17px] font-semibold text-soft active:brightness-95">
              <Search size={21} strokeWidth={2} aria-hidden /> Search food
            </button>
            {!laptop && <RoundButton icon={ScanLine} label="Scan a pack" onClick={() => setFlow('scan')} className="!h-15 !w-15 !bg-pick !text-on-pick [&>svg]:h-6.5 [&>svg]:w-6.5" />}
          </div>
        </div>
      }
    >
      {!today && <p className="text-[16px] font-semibold text-soft">{LONG.format(new Date(`${day}T12:00`))}</p>}
      {choose && (
        <WhichMeal anchors={f.anchors} value={meal} onChange={setMeal} />
      )}
      {/* A meal further down my day starts as a plan; any other one can become one behind the title. */}
      {today && meal !== BETWEEN && (later || planned !== null || choose) && (
        <Seg
          options={[
            { value: 0, label: 'Eaten' },
            { value: 1, label: 'Plan it for later' },
          ]}
          value={plan ? 1 : 0}
          onChange={(v) => setPlanned(!!v)}
        />
      )}
      {!p && (usual || left.length > 0 || saved.length > 0) && (
        <List round>
          {usual && (
            <ItemRow
              title={usual.name}
              detail={`your usual, ${numbers(mealNumbers(usual.items))}`}
              label={`${plan ? 'Plan' : 'Ate'} ${usual.name}`}
              onClick={async () => {
                const e = await logUsual(usual, day, usual.items, plan);
                done(`${usual.name} ${word}.`, () => void deleteEntry(e.id));
              }}
              action={{ icon: plan ? Plus : Check }}
            />
          )}
          {left.map((o) => (
            <ItemRow
              key={o.pot.id}
              title={o.pot.name}
              detail={potFacts(o, day).join(', ')}
              label={`${o.pot.name}, another amount`}
              onClick={() => setPotFor({ open: [o] })}
              action={{ icon: Plus, label: `${plan ? 'Plan' : 'Log'} ${offerWord(o).toLowerCase()} of ${o.pot.name}`, on: () => void logOffer(o, meal, day, plan).then(onClose) }}
            />
          ))}
          {saved.map((m) => (
            <ItemRow
              key={m.id}
              title={m.name}
              detail={m.pot ? potWords(m.pot, mealNumbers(m.items)) : numbers(mealNumbers(m.items))}
              label={`${plan ? 'Plan' : 'Log'} ${m.name}`}
              onClick={() => void logMeal(m)}
              action={{ icon: Plus }}
            />
          ))}
        </List>
      )}
      {!p &&
        same?.map((o) => (
          <button
            key={o.label}
            onClick={async () => {
              const copies = await copyEntries(o.entries, day, meal);
              if (plan) for (const c of copies) await saveEntry({ ...c, planned: true });
              done(`${o.label.replace('Same as', 'Copied from')}${ahead ? `, ${word}` : ''}.`, () => void Promise.all(copies.map((c) => deleteEntry(c.id))));
            }}
            className="-mt-2 flex min-h-13 w-full items-center gap-3 px-1.5 py-1.5 text-left active:opacity-60"
          >
            <Copy size={20} strokeWidth={2} className="shrink-0 text-soft" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] leading-snug font-bold">{o.label}</span>
              <span className="block truncate text-[15px] text-soft">
                {o.entries.map((e) => shortName(e, 'food')).join(', ')}, {numbers(totals(o.entries))}
              </span>
            </span>
          </button>
        ))}
      {p === 'rough' && (
        <div className="space-y-2.5">
          <p className="text-[15px] leading-snug text-soft">How big was the plate, and how much protein? Marked as an estimate.{empty ? ' Meals you save show up here first.' : ''}</p>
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
              done(`${capital(word)}.`, () => void deleteEntry(e.id));
            }}
          >
            {plan ? 'Plan' : 'Log'}
          </Button>
        </div>
      )}
      {!p && anchor?.main && !logged && !plan && (
        <Button kind="quiet" className="-mt-2 w-full" onClick={async () => done(`${name} skipped.`, await skipMeal(day, meal))}>
          Skipped {name.toLowerCase()}
        </Button>
      )}
    </Sheet>
  );
}

const inTool = (box: HTMLElement) => box.clientWidth - 14;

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
  // §6.2 several entries of one meal can become one.
  const mates = useLiveQuery(async () => (entry.kind === 'food' && !entry.planned && !entry.fill ? (await entriesOn(entry.day)).filter((x) => x.meal === entry.meal && x.kind === 'food' && !x.planned && !x.fill) : []), [entry.id]);
  const time = eatenAt(e);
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
            toast(`${shortName(e, 'Meal')} logged.`, { undo: () => void saveEdited(entry) });
            onClose();
          }}
        >
          Ate it
        </Button>
      )}
      {entry.kind === 'food' && (
        <>
          <TextField label="What" value={e.name ?? ''} onChange={(name) => setE({ ...e, name, named: name !== entry.name || entry.named })} />
          {germanOf(e) && <p className="-mt-1 px-[18px] text-[15px] text-soft">{e.de}</p>}
          {e.grams !== undefined && <NumberField label="Amount" unit={food?.unit ?? 'g'} decimal={false} value={e.grams} onChange={regramTo} />}
          <div className="flex gap-2">
            <NumberField stack className="flex-1" label="kcal" decimal={false} value={e.kcal} onChange={(kcal) => setE({ ...e, kcal })} />
            <NumberField stack className="flex-1" label="Protein" unit="g" value={e.protein} onChange={(protein) => setE({ ...e, protein })} />
          </div>
          {!entry.planned && !entry.fill && (
            // Set to when I logged it. The gap between meals goes by this (§3, §10.1).
            <TimeField label="Eaten at" value={time} onChange={(v) => setE({ ...e, at: Math.min(atOn(e.day, v), e.day === today ? Date.now() : Infinity) })} />
          )}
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
          {e.items && (e.items.length > 1 || e.items[0]?.from) ? (
            <div className="space-y-1.5 text-[15px]">
              {e.items.map((i, k) => (
                <p key={k}>
                  {i.grams ? `${shortName(i)} ${fmtNum(i.grams)} g` : shortName(i)}
                  <SmallName item={i} />
                </p>
              ))}
            </div>
          ) : null}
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
              const m: SavedMeal = { id: newId(), name: shortName(e, 'My meal').trim(), items: await itemsOf([{ ...e, name: e.name?.trim() || 'My meal' }]), uses: { [e.meal]: 1 }, lastUsed: Date.now() };
              await saveMeal(m);
              await saveEntry({ ...e, mealId: m.id });
              toast(`Saved as “${m.name}” in My meals.`);
              onClose();
            }}
          >
            Save as my meal
          </Button>
        )}
        {(mates?.length ?? 0) > 1 && (
          <Button
            kind="fill"
            onClick={async () => {
              const one = await combineEntries(mates!, `${mealName(anchors, entry.meal)}, ${mates!.length} items`);
              if (one)
                toast('Combined into one entry. Tap it to rename or save it as a meal.', {
                  ms: 4000,
                  undo: async () => {
                    await deleteEntry(one.id);
                    await Promise.all(mates!.map((x) => saveEntry(x)));
                  },
                });
              onClose();
            }}
          >
            Combine all {mates!.length}
          </Button>
        )}
        <Button
          className={(1 + (entry.kind === 'food' && entry.day <= today ? 1 : 0) + (entry.kind === 'food' && !entry.mealId ? 1 : 0) + ((mates?.length ?? 0) > 1 ? 1 : 0)) % 2 ? '' : 'col-span-2'}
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

/** §6.2 one meal of a day: its foods, each to change with a tap, and "Add to it". */
export function MealSheet({ day, meal, onClose }: { day: string; meal: string; onClose: () => void }) {
  const f = useFoodDay(day);
  const [open, setOpen] = useState<Entry | 'add' | null>(null);
  const foods = f && ateAt(f.entries, meal);
  const gone = foods?.length === 0;
  useEffect(() => {
    if (gone) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone]);
  if (!f || !foods?.length) return null;
  if (open === 'add') return <AddSheet day={day} meal={meal} eaten onClose={onClose} />;
  if (open) return <EntrySheet entry={open} anchors={f.anchors} onClose={() => setOpen(null)} />;
  return (
    <Sheet
      title={mealName(f.anchors, meal)}
      onClose={onClose}
      footer={
        <Button className="w-full" onClick={() => setOpen('add')}>
          Add to it
        </Button>
      }
    >
      <p className="text-[16px] font-semibold text-soft">{[eatenAt(foods[0]), numbers(totals(foods))].filter(Boolean).join(', ')}</p>
      <List>
        {foods.map((e) => (
          <ItemRow key={e.id} title={shortName(e)} value={e.kcal !== undefined ? numbers({ kcal: e.kcal, estimate: e.estimate }) : numbers(e)} onClick={() => setOpen(e)} />
        ))}
      </List>
    </Sheet>
  );
}
/** What I ate at a meal, in the order I ate it. */
export const ateAt = (entries: Entry[], meal: string) => entries.filter((e) => e.meal === meal && e.kind === 'food' && !e.planned && !e.fill);

/** "No banana today": a copy for today only. */
export function ChangeSheet({ u, day, onClose }: { u: UsualMeal; day: string; onClose: () => void }) {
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
              <span className={it.on ? '' : 'text-soft line-through'}>{shortName(it)}</span>
            </button>
            <NumberField className="w-32 !px-3.5" decimal={false} unit="kcal" value={it.kcal} onChange={(kcal) => setItems(items.map((x, j) => (j === k ? { ...x, kcal } : x)))} />
          </div>
        ))}
      </List>
      <Button
        className="w-full"
        disabled={!chosen.length}
        onClick={async () => {
          const e = await logUsual(u, day, chosen);
          lightTap();
          toast(`${u.name} logged.`, { undo: () => deleteEntry(e.id) });
          onClose();
        }}
      >
        Log {numbers(mealNumbers(chosen))}
      </Button>
    </Sheet>
  );
}

/** §6.2: the next morning, one card for yesterday's missing main meals: Add, Skipped, Don't know. */
export function MissingCard({ day, missing }: { day: string; missing: Anchor[] }) {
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
        <Button  className="w-full" onClick={() => setFill(photo.id)}>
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
        {plans.length > 0 && <span className="block text-soft">Planned: {plans.map((e) => shortName(e, 'a meal')).join(', ')}.</span>}
      </p>
      {plans.length > 0 && (
        <Button
          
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
        <Button kind={plans.length ? 'fill' : 'primary'} className="flex-1" onClick={() => openAdd({ day, meal: a.id })}>
          {plans.length ? 'Other' : 'Add'}
        </Button>
        <Button kind="fill" className="flex-1" onClick={() => void skipMeal(day, a.id).then((undo) => toast(`${a.name} skipped.`, { undo }))}>
          Skipped
        </Button>
        <Button kind="fill" className="flex-1 !px-1" onClick={() => void mark(day, a.id, 'unknown').then((e) => toast('Noted.', { undo: () => deleteEntry(e.id) }))}>
          Don’t know
        </Button>
      </div>
    </div>
  );
}
