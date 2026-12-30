import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { laptop } from '../lib/mode';
import { useLiveQuery } from '../lib/live';
import { ScanLine, Search, Star, X } from 'lucide-react';
import { BLS_CREDIT } from '../engine/bls';
import { mealNumbers, type Entry, type MealItem, type SavedMeal } from '../engine/food';
import { amountChoices, forAmount, germanOf, itemFor, addedOnScale, namesOf, shortFood, titleOf, type Food, type Per100 } from '../engine/foods';
import { checkLabel, readLabel, type LabelReading } from '../engine/label';
import type { LabelAnswer } from '../engine/ai';
import { AI_PHOTO_LONG_SIDE, AI_PHOTO_QUALITY } from '../engine/tuning';
import { failureText, readLabelWithAi, useAi } from '../lib/ai';
import { Asking, ClaudeButton, ClaudeWait } from './AiSheets';
import { forgetAsk, labelMessage, pastedLabel, rememberAsk, sendToClaude, type Sent } from '../lib/claudeApp';
import { search, type Hit, type Prep } from '../engine/search';
import { searchIndex, type Pick } from '../lib/catalog';
import { newId } from '../lib/db';
import { demo } from '../lib/demo';
import { deleteEntry, favouriteFoods, getFood, logFood, prepChoices, recentFoods, rememberPrep, saveFood, usedFood } from '../lib/food';
import { lightTap } from '../lib/haptics';
import { isNative, Rack } from '../lib/native';
import { openAdd } from '../lib/navBus';
import { fmtNum } from '../lib/num';
import { lookupBarcode, OFF_CREDIT, searchOnline } from '../lib/off';
import { NumberField, Seg, TextField } from './inputs';
import { Sheet } from './Sheet';
import { SoFar, useSoFar } from './SoFar';
import { toast } from './Toast';
import { Box, Button, List, RoundButton } from './ui';

/**
 * §6.2–6.4 finding a food and how much: search (offline, as you type), scan (barcode, then
 * the label, then typing), and the amount (last time, whole pack, half, or grams). Used by
 * the + sheet (into the diary) and the meal builder (as an ingredient). A food from the search
 * keeps it open for the next one, because a meal is often more than one food; a scanned pack is
 * often all of lunch, so it closes.
 */

export type FoodTarget =
  | { kind: 'log'; day: string; meal: string; mealName: string; planned?: boolean }
  | {
      kind: 'item';
      onItem: (item: MealItem) => void;
      scaleTotal?: number;
      onScaleTotal?: (n: number) => void;
      /** Swapping an ingredient: the grams it had, filled in. */
      presetG?: number;
      /** §6.3 scan while cooking: after each scanned item the camera opens again. */
      scanNext?: boolean;
    };

interface Pair {
  stem: string;
  raw: Food;
  cooked: Food;
}

type Step =
  | { s: 'search' }
  | { s: 'scanning' }
  | { s: 'amount'; food: Food; pair?: Pair; prep?: Prep }
  | { s: 'label'; code: string; why: 'not-found' | 'no-numbers' | 'offline' | 'busy' | 'doubts'; name?: string; food?: Food }
  | { s: 'aiLabel'; since: number }
  /** The phone couldn't read the table: Claude can (Part B), or I type it. */
  | { s: 'unread'; code?: string; start: Partial<Food>; reading: LabelReading; photo: string; failed?: string }
  | { s: 'claudeLabel'; code?: string; start: Partial<Food>; reading?: LabelReading; photo?: string; sent?: Sent }
  | { s: 'form'; start: Partial<Food>; code?: string; reading?: LabelReading; ai?: LabelAnswer; byClaudeApp?: boolean; correcting?: boolean };

const TITLE: Record<Step['s'], string> = { search: 'Find a food', scanning: 'Scanning', amount: 'How much?', label: 'Read the label', aiLabel: 'Reading the label', unread: 'Read the label', claudeLabel: 'Ask Claude', form: 'Values per 100 g' };

export function FoodFlow({ start, code: scanned, target, onClose, onFinished = onClose, onMeal, waitingLabel }: {
  start: 'search' | 'scan';
  /** Opened again after Android closed Rack while a label was in the Claude app (Part B). */
  waitingLabel?: { code?: string; start: Partial<Food> };
  /** A barcode scanned already (the app icon's Scan). */
  code?: string;
  target: FoodTarget;
  /** Closed without choosing anything. */
  onClose: () => void;
  /** Logged or added. */
  onFinished?: () => void;
  /** A saved meal picked from the search. */
  onMeal?: (m: SavedMeal) => void;
}) {
  const [step, setStep] = useState<Step>(waitingLabel ? { s: 'claudeLabel', ...waitingLabel } : start === 'scan' ? { s: 'scanning' } : { s: 'search' });
  const ai = useAi();

  // Part B: the label photo to the Claude app; the answer comes back by paste.
  const askClaude = async (o: { code?: string; start: Partial<Food>; reading?: LabelReading; photo?: string }) => {
    const sent = await sendToClaude(labelMessage(), o.photo);
    if (target.kind === 'log') rememberAsk({ kind: 'label', at: Date.now(), day: target.day, meal: target.meal, planned: target.planned, code: o.code, start: o.start });
    setStep({ s: 'claudeLabel', ...o, sent });
  };
  const log = target.kind === 'log' ? target : undefined;
  const so = useSoFar(log);
  // What I've added since the sheet opened, the last one at the end: that's what Undo takes out.
  const [added, setAdded] = useState<Entry[]>([]);
  const last = added[added.length - 1];
  const close = () => (forgetAsk(), last ? onFinished() : onClose());

  const logged = (e: Entry, text: string) => {
    if (viaScan && !added.length) {
      toast(text, { undo: () => deleteEntry(e.id), more: { label: 'Add more', on: () => openAdd({ day: log!.day, meal: log!.meal, planned: log!.planned, how: 'search' }) } });
      return onFinished();
    }
    setAdded([...added, e]);
    setStep({ s: 'search' });
  };

  // Scanned items in the meal builder: once its grams are in, the camera is ready for the next.
  const [viaScan, setViaScan] = useState(false);
  const scan = async (next = false) => {
    setStep({ s: 'scanning' });
    let code: string | undefined;
    if (isNative) {
      try {
        const r = await Rack.scanBarcode();
        code = r.cancelled ? undefined : r.value;
      } catch (e) {
        toast((e as Error).message, 4000);
      }
    } else if (demo) code = (window as unknown as { rackDemoScan?: string }).rackDemoScan ?? '4000417025005';
    else toast('Scanning works in the app on the phone.');
    if (!code) return next ? onFinished() : setStep({ s: 'search' });
    setViaScan(true);
    await found(code);
  };

  const found = async (code: string) => {
    const r = await lookupBarcode(code);
    if (r.food && !r.food.doubts?.length) setStep({ s: 'amount', food: r.food });
    else if (r.food) setStep({ s: 'label', code, why: 'doubts', food: r.food });
    else setStep({ s: 'label', code, why: r.result === 'found' ? 'not-found' : r.result, name: r.name });
  };

  // The scan button opens the camera straight away (§6.4), no screen in between.
  useEffect(() => {
    if (scanned) void found(scanned);
    else if (start === 'scan') void scan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = async (h: Hit<Pick>, prefer: Record<string, Prep>) => {
    setViaScan(false);
    if (h.item.meal) return onMeal?.(h.item.meal);
    const food = h.item.food!;
    const stored = (await getFood(food.id)) ?? food;
    if (h.stem && h.prep) {
      const ix = await searchIndex();
      const pair = ix.pairs.get(h.stem);
      if (pair?.raw?.item.food && pair.cooked?.item.food) {
        const raw = (await getFood(pair.raw.item.id)) ?? pair.raw.item.food;
        const cooked = (await getFood(pair.cooked.item.id)) ?? pair.cooked.item.food;
        return setStep({ s: 'amount', food: h.prep === 'raw' ? raw : cooked, pair: { stem: h.stem, raw, cooked }, prep: h.prep });
      }
    }
    void prefer;
    setStep({ s: 'amount', food: { ...food, ...stored, per100: food.per100 } });
  };

  const soFar = !!so?.entries.length && log && (
    <SoFar
      name={log.mealName}
      so={so}
      undo={last && { last, on: () => void deleteEntry(last.id).then(() => setAdded(added.slice(0, -1))) }}
      onDone={onFinished}
    />
  );
  return (
    <Sheet
      title={step.s === 'amount' ? titleOf(step.food) : TITLE[step.s]}
      onClose={close}
      footer={
        step.s === 'search' && soFar ? (
          <Button className="w-full" onClick={() => (forgetAsk(), onFinished())}>
            Done
          </Button>
        ) : undefined
      }
    >
      {step.s === 'search' && <SearchPanel onPick={pick} onScan={() => void scan()} onNew={(name) => (setViaScan(false), setStep({ s: 'form', start: { name } }))} target={target} meals={!!onMeal} soFar={soFar} />}
      {step.s === 'scanning' && <p className="py-6 text-center text-[15px] text-soft">Looking it up …</p>}
      {step.s === 'amount' && (
        <AmountPanel
          key={step.food.id}
          food={step.food}
          pair={step.pair}
          prep={step.prep}
          target={target}
          onSwitch={(prep) => step.pair && setStep({ ...step, food: prep === 'raw' ? step.pair.raw : step.pair.cooked, prep })}
          onCorrect={() => setStep({ s: 'form', start: step.food, code: step.food.barcode, correcting: true })}
          onLogged={logged}
          onDone={() => (target.kind === 'item' && target.scanNext && viaScan ? void scan(true) : onFinished())}
          onBack={() => setStep({ s: 'search' })}
        />
      )}
      {step.s === 'label' && (
        <LabelPanel
          step={step}
          aiReady={ai?.ready}
          onRead={async () => {
            if (!isNative && !demo) return toast('Label reading works in the app on the phone.');
            const start = { name: step.food?.name ?? step.name ?? '', brand: step.food?.brand, packG: step.food?.packG };
            try {
              // A copy of the photo comes back too, for a label the phone can't read.
              const r = isNative ? await Rack.readLabel({ withPhoto: true, longSide: AI_PHOTO_LONG_SIDE, quality: AI_PHOTO_QUALITY }) : { lines: [], photo: 'demo' };
              if (r.cancelled || !r.lines) return;
              const reading = readLabel(r.lines);
              // §6.6 foreign labels: when on-device reading fails (a Japanese pack), the AI reads the photo.
              let failed: string | undefined;
              if (!reading.plausible && r.photo && ai?.ready) {
                setStep({ s: 'aiLabel', since: Date.now() });
                const a = await readLabelWithAi(r.photo);
                if (a.ok) return setStep({ s: 'form', start: withLabel(start, a.label), code: step.code, ai: a.label });
                failed = failureText(a.why);
              }
              // Part B: without a key (or if the request failed), Claude in the Claude app can read it.
              if (!reading.plausible && r.photo) return setStep({ s: 'unread', code: step.code, start, reading, photo: r.photo, failed });
              setStep({ s: 'form', start: { ...start, per100: reading.values }, code: step.code, reading });
            } catch (e) {
              toast((e as Error).message, 4000);
            }
          }}
          onType={() => setStep({ s: 'form', start: { name: step.food?.name ?? step.name ?? '', brand: step.food?.brand, packG: step.food?.packG, per100: step.food?.per100 ?? {} }, code: step.code })}
          onUseAnyway={() => step.food && setStep({ s: 'amount', food: step.food })}
          onScanAgain={() => void scan()}
        />
      )}
      {step.s === 'aiLabel' && <Asking model={ai?.model} since={step.since} />}
      {step.s === 'unread' && (
        <div className="space-y-3">
          {step.failed && <Box warn>{step.failed}</Box>}
          <p className="text-[16px] leading-snug">
            The phone couldn’t read all of this label{step.reading.values.kcal !== undefined ? ` (it found ${fmtNum(step.reading.values.kcal)} kcal)` : ''}. Claude can read the photo, in any language.
          </p>
          <ClaudeButton main big onClick={() => void askClaude({ code: step.code, start: step.start, reading: step.reading, photo: step.photo })} />
          <Button kind="fill" className="w-full" onClick={() => setStep({ s: 'form', start: { ...step.start, per100: step.reading.values }, code: step.code, reading: step.reading })}>
            Type the values
          </Button>
        </div>
      )}
      {step.s === 'claudeLabel' && (
        <ClaudeWait
          sent={step.sent}
          roughLabel="Type the values"
          onRough={() => (forgetAsk(), setStep({ s: 'form', start: { ...step.start, per100: { ...step.start.per100, ...step.reading?.values } }, code: step.code, reading: step.reading }))}
          onAgain={() => void askClaude(step)}
          onPaste={async (text) => {
            const label = pastedLabel(text);
            if (!label) return false;
            forgetAsk();
            setStep({ s: 'form', start: withLabel(step.start, label), code: step.code, ai: label, byClaudeApp: true });
            return true;
          }}
        />
      )}
      {step.s === 'form' && (
        <FoodForm
          step={step}
          onSaved={(food) => setStep({ s: 'amount', food })}
          onBack={() => setStep({ s: 'search' })}
        />
      )}
    </Sheet>
  );
}

// ---- Search ----

/** "347 kcal, 6.8 g protein per 100 g" */
export const per100Line = (p: Per100, unit: 'g' | 'ml' = 'g') =>
  [p.kcal !== undefined ? `${fmtNum(p.kcal)} kcal` : '', p.protein !== undefined ? `${fmtNum(p.protein, 1)} g protein` : ''].filter(Boolean).join(', ') + ` per 100 ${unit}`;

export function PrepTag({ prep }: { prep?: Prep }) {
  if (!prep) return null;
  return <span className="ml-1.5 inline-block rounded-full bg-fill px-2 align-[1px] text-[14px] font-semibold">{prep === 'raw' ? 'raw/dry' : 'cooked'}</span>;
}

function SearchPanel({ onPick, onScan, onNew, target, meals, soFar }: { onPick: (h: Hit<Pick>, prefer: Record<string, Prep>) => void; onScan: () => void; onNew: (name: string) => void; target: FoodTarget; meals: boolean; /** Under the search until I type. */ soFar?: ReactNode }) {
  const [q, setQ] = useState('');
  const [index, setIndex] = useState<Awaited<ReturnType<typeof searchIndex>>>();
  const prefer = useLiveQuery(prepChoices, []);
  const recents = useLiveQuery(() => recentFoods(10), []);
  const favs = useLiveQuery(favouriteFoods, []);
  const [online, setOnline] = useState<{ q: string; foods: Food[]; result: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void searchIndex().then(setIndex);
  }, []);
  const hits = useMemo(() => (index && q.trim() ? search(index, q, { prefer: prefer ?? {} }).filter((h) => meals || !h.item.meal) : []), [index, q, prefer, meals]);
  const asHit = (f: Food): Hit<Pick> => ({ item: { id: f.id, kind: f.source === 'off' ? 'off' : f.source === 'bls' ? 'bls' : 'mine', names: [f.name], food: f }, score: 0 });

  return (
    <>
      <div className="flex items-center gap-2">
        <label className="field flex min-h-13 min-w-0 flex-1 items-center gap-2.5 pl-[18px]">
          <Search size={21} strokeWidth={2} className="shrink-0 text-soft" aria-hidden />
          <input
            autoFocus
            type="search"
            enterKeyHint="search"
            value={q}
            aria-label="Search foods"
            placeholder="Reis, Skyr, chicken breast …"
            onChange={(e) => setQ(e.target.value)}
            className="w-full min-w-0 bg-transparent py-2.5 text-[17px] font-semibold outline-none placeholder:font-medium placeholder:text-soft [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button type="button" aria-label="Clear" onClick={() => setQ('')} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-soft active:opacity-60">
              <X size={20} strokeWidth={2} />
            </button>
          )}
        </label>
        {!laptop && (
          <RoundButton icon={ScanLine} label="Scan" onClick={onScan} className="!h-13 !w-13" />
        )}
      </div>

      {q.trim() ? (
        <div className="space-y-3">
          {hits.length > 0 && (
            <List>
              {hits.map((h) => (
                <ResultRow key={h.item.id} h={h} onClick={() => onPick(h, prefer ?? {})} target={target} />
              ))}
            </List>
          )}
          {!hits.length && index && <p className="text-[15px] leading-snug text-soft">Nothing {laptop ? 'here' : 'on the phone'} for “{q}”. Search online, or add it as your own food.</p>}
          {online?.q === q.trim() &&
            (online.foods.length ? (
              <>
                <h3 className="label px-1">Online, Open Food Facts</h3>
                <List>
                  {online.foods.map((f) => (
                    <ResultRow key={f.id} h={asHit(f)} onClick={async () => (await saveFood(f), onPick(asHit(f), {}))} target={target} />
                  ))}
                </List>
              </>
            ) : (
              <p className="text-[15px] text-soft">{online.result === 'offline' ? 'No internet right now. Try again later.' : online.result === 'busy' ? 'Too many searches in a minute. Wait a moment.' : 'Nothing found online either.'}</p>
            ))}
          <div className="grid grid-cols-2 gap-2">
            <Button
              kind="fill"
              disabled={busy || q.trim().length < 3}
              onClick={async () => {
                setBusy(true);
                const r = await searchOnline(q.trim());
                setOnline({ q: q.trim(), ...r });
                setBusy(false);
              }}
            >
              {busy ? 'Searching …' : 'Search online'}
            </Button>
            <Button kind="fill" onClick={() => onNew(q.trim())}>
              Own food
            </Button>
          </div>
        </div>
      ) : (
        <>
          {soFar}
          {!!favs?.length && (
            <div className="space-y-2">
              <h3 className="label px-1">Favourites</h3>
              <List>
                {favs.map((f) => (
                  <ResultRow key={f.id} h={asHit(f)} onClick={() => onPick(asHit(f), prefer ?? {})} target={target} mine />
                ))}
              </List>
            </div>
          )}
          {!!recents?.length && (
            <div className="space-y-2">
              <h3 className="label px-1">Recent</h3>
              <List>
                {recents.map((f) => (
                  <ResultRow key={f.id} h={asHit(f)} onClick={() => onPick(asHit(f), prefer ?? {})} target={target} mine last />
                ))}
              </List>
            </div>
          )}
          {!favs?.length && !recents?.length && <p className="text-[15px] leading-snug text-soft">Type to search: German or English, umlauts optional, typos are fine. Foods you log show up here next time.</p>}
          <Button kind="quiet" className="w-full" onClick={() => onNew('')}>
            Add your own food
          </Button>
        </>
      )}
      <p className="text-[14px] leading-snug text-soft">{BLS_CREDIT} {OFF_CREDIT}</p>
    </>
  );
}

function ResultRow({ h, onClick, mine, last }: { h: Hit<Pick>; onClick: () => void; target: FoodTarget; /** Favourites and recents: the short name is enough. */ mine?: boolean; last?: boolean }) {
  const f = h.item.food;
  const m = h.item.meal;
  const sub = m
    ? `My meal, ${fmtNum(mealNumbers(m.items).kcal ?? 0)} kcal`
    : f
      ? [f.brand, f.source === 'mine' ? 'mine' : f.source === 'off' ? 'pack' : '', per100Line(f.per100, f.unit), last && f.lastG ? `last ${f.lastG} ${f.unit ?? 'g'}` : ''].filter(Boolean).join(', ')
      : '';
  return (
    <button onClick={onClick} className="flex min-h-16 w-full items-center gap-3 py-2.5 text-left active:opacity-60">
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] leading-snug font-bold tracking-[-0.012em]">
          {f ? (mine ? shortFood(f) : titleOf(f)) : m?.name}
          <PrepTag prep={h.prep} />
        </span>
        {f?.en && germanOf(namesOf(f)) && <span className="block truncate text-[15px] text-soft">{f.name}</span>}
        <span className="block truncate text-[15px] text-soft">{sub}</span>
      </span>
    </button>
  );
}

// ---- Amount ----

function AmountPanel({ food, pair, prep, target, onSwitch, onCorrect, onLogged, onDone, onBack }: {
  food: Food;
  pair?: Pair;
  prep?: Prep;
  target: FoodTarget;
  onSwitch: (p: Prep) => void;
  onCorrect: () => void;
  /** Into the diary. */
  onLogged: (e: Entry, text: string) => void;
  /** Into a meal I'm building. */
  onDone: () => void;
  onBack: () => void;
}) {
  const [g, setG] = useState<number | undefined>(target.kind === 'item' ? target.presetG : undefined);
  const [scale, setScale] = useState<number | undefined>(undefined);
  const [pack, setPack] = useState<number | undefined>(undefined);
  const [fav, setFav] = useState(!!food.favourite);
  const u = food.unit ?? 'g';
  const choices = amountChoices(food);
  const fromScale = target.kind === 'item' && scale !== undefined ? addedOnScale(target.scaleTotal ?? 0, scale) : undefined;
  const grams = fromScale ?? g;
  const preview = grams ? forAmount(food.per100, grams) : undefined;

  const done = async (amount: number) => {
    lightTap();
    const f = { ...food, favourite: fav || undefined, packG: food.packG ?? pack };
    if (target.kind === 'log') {
      const e = await logFood(f, amount, { day: target.day, meal: target.meal, planned: target.planned, prep, stem: pair?.stem });
      return onLogged(e, `${shortFood(food)}, ${amount} ${u}${target.planned ? ' planned' : ''}.`);
    }
    await usedFood(f, amount);
    if (prep && pair) await rememberPrep(pair.stem, prep);
    target.onItem(itemFor(f, amount, prep));
    if (scale !== undefined) target.onScaleTotal?.(scale);
    toast(`${shortFood(food)}, ${amount} ${u} added.`);
    onDone();
  };

  return (
    <>
      <div className="text-[15px] leading-snug text-soft">
        {food.en && germanOf(namesOf(food)) && <p>{food.name}</p>}
        <p>{[food.brand, per100Line(food.per100, u)].filter(Boolean).join(', ')}</p>
      </div>
      {pair && (
        <Seg
          options={[
            { value: 'raw', label: 'Raw / dry' },
            { value: 'cooked', label: 'Cooked' },
          ]}
          value={prep ?? 'raw'}
          onChange={(p) => onSwitch(p as Prep)}
        />
      )}
      {pair && <p className="-mt-2 text-[15px] text-soft">Weigh it the way you chose: 100 g dry and 100 g cooked differ a lot.</p>}
      {!!food.doubts?.length && (
        <Box warn>
          {food.doubts.join(' ')}{' '}
          <button className="font-semibold underline underline-offset-4" onClick={onCorrect}>
            Correct the values
          </button>
        </Box>
      )}
      {choices.length > 0 && (
        <div className="grid gap-2">
          {choices.map((c, i) => (
            <Button key={c.label} kind={i === 0 ? 'primary' : 'fill'} className="w-full !justify-between" onClick={() => void done(c.g)}>
              <span>{c.label}</span>
              <span className="font-semibold">{fmtNum(forAmount(food.per100, c.g).kcal ?? 0)} kcal</span>
            </Button>
          ))}
        </div>
      )}
      <NumberField label="Amount" unit={u} decimal={false} autoFocus={!choices.length} value={g} onChange={setG} />
      {target.kind === 'item' && (
        <div className="space-y-2">
          <NumberField label="Scale shows" unit={`${u} in all`} decimal={false} value={scale} onChange={setScale} />
          <p className="text-[15px] text-soft">
            {fromScale ? `So you just added ${fromScale} ${u}.` : `Or type the running total on the kitchen scale${target.scaleTotal ? ` (it showed ${target.scaleTotal} ${u} before)` : ''}, and the app works out what you added.`}
          </p>
        </div>
      )}
      {!food.packG && food.source !== 'bls' && <NumberField label="Whole pack" unit={u} decimal={false} placeholder="asked once" value={pack} onChange={setPack} />}
      <div className="flex gap-2">
        <Button kind="fill" pressed={fav} className="flex-1 !px-2" onClick={() => setFav(!fav)}>
          <Star size={20} strokeWidth={2} fill={fav ? 'currentColor' : 'none'} aria-hidden /> Favourite
        </Button>
        <Button kind={choices.length ? 'fill' : 'primary'} className="flex-[2]" disabled={!grams} onClick={() => grams && void done(grams)}>
          {target.kind === 'log' ? (target.planned ? 'Plan' : 'Log') : 'Add'}
          {preview?.kcal !== undefined ? `, ${fmtNum(preview.kcal)} kcal` : ''}
        </Button>
      </div>
      <Button kind="quiet" className="w-full" onClick={onBack}>
        Another food
      </Button>
    </>
  );
}

// ---- Label and own values ----

const WHY: Record<string, string> = {
  'not-found': 'This barcode isn’t in Open Food Facts yet.',
  'no-numbers': 'Open Food Facts knows this pack, but without calories.',
  offline: 'No internet right now, so the barcode can’t be looked up.',
  busy: 'Too many lookups in the last minute.',
  doubts: 'The values from Open Food Facts look wrong:',
};

/** The values Claude read, over what was there (the scanned name and pack size win). */
const withLabel = (start: Partial<Food>, l: LabelAnswer): Partial<Food> => ({ ...start, name: start.name || l.name, per100: l.per100, packG: start.packG ?? l.packG, unit: l.unit });

function LabelPanel({ step, aiReady, onRead, onType, onUseAnyway, onScanAgain }: { step: Extract<Step, { s: 'label' }>; aiReady?: boolean; onRead: () => void; onType: () => void; onUseAnyway: () => void; onScanAgain: () => void }) {
  return (
    <>
      <p className="text-[17px] leading-snug">
        {WHY[step.why]} {step.name && <b>“{step.name}”</b>}
      </p>
      {step.why === 'doubts' && step.food?.doubts && <Box warn>{step.food.doubts.join(' ')}</Box>}
      <p className="text-[15px] leading-snug text-soft">
        Photograph the nutrition table and the phone reads it, offline. If it can’t (a Japanese pack, say), {aiReady ? 'the AI helper' : 'Claude'} reads the photo. It’s saved under this barcode, so next time the scan just works.
      </p>
      <Button big className="w-full" onClick={onRead}>
        Read the label
      </Button>
      <div className="grid grid-cols-2 gap-2">
        <Button kind="fill" onClick={onType}>
          Type the values
        </Button>
        {step.why === 'doubts' ? (
          <Button kind="fill" onClick={onUseAnyway}>
            Use them anyway
          </Button>
        ) : (
          <Button kind="fill" onClick={onScanAgain}>
            Scan again
          </Button>
        )}
      </div>
      <p className="text-[14px] text-soft">Barcode {step.code}</p>
    </>
  );
}

function FoodForm({ step, onSaved, onBack }: { step: Extract<Step, { s: 'form' }>; onSaved: (f: Food) => void; onBack: () => void }) {
  const [f, setF] = useState<{ name: string; brand?: string; per100: Per100; packG?: number; unit: 'g' | 'ml' }>({
    name: step.start.name ?? '',
    brand: step.start.brand,
    per100: { ...(step.start.per100 ?? {}) },
    packG: step.start.packG,
    unit: step.start.unit ?? 'g',
  });
  const set = (k: keyof Per100) => (n: number | undefined) => setF({ ...f, per100: { ...f.per100, [k]: n } });
  const doubts = checkLabel(f.per100);
  const ok = f.name.trim() && f.per100.kcal !== undefined && f.per100.protein !== undefined;
  return (
    <>
      {step.reading && (
        <Box>
          Read from the {step.reading.column} column. Check each number against the pack before saving.{step.reading.notes.length ? ` ${step.reading.notes.join(' ')}` : ''}
        </Box>
      )}
      {step.ai && (
        <Box>
          Read by {step.byClaudeApp ? 'Claude' : 'the AI helper'}{step.ai.notes.length ? `: ${step.ai.notes.join(' ')}` : '.'} Check each number against the pack before saving.
        </Box>
      )}
      <TextField label="Name" placeholder="Kimchi, Protein bar …" value={f.name} onChange={(name) => setF({ ...f, name })} />
      <Seg
        options={[
          { value: 'g', label: 'Per 100 g' },
          { value: 'ml', label: 'Per 100 ml' },
        ]}
        value={f.unit}
        onChange={(unit) => setF({ ...f, unit })}
      />
      <div className="grid grid-cols-2 gap-2">
        <NumberField stack label="kcal" decimal={false} value={f.per100.kcal} onChange={set('kcal')} />
        <NumberField stack label="Protein" unit="g" value={f.per100.protein} onChange={set('protein')} />
        <NumberField stack label="Carbs" unit="g" value={f.per100.carbs} onChange={set('carbs')} />
        <NumberField stack label="Fat" unit="g" value={f.per100.fat} onChange={set('fat')} />
      </div>
      <NumberField label="Whole pack" unit={f.unit} decimal={false} placeholder="optional" value={f.packG} onChange={(packG) => setF({ ...f, packG })} />
      {doubts.length > 0 && <Box warn>{doubts.join(' ')}</Box>}
      <Button
        big
        className="w-full"
        disabled={!ok}
        onClick={async () => {
          const existing = step.start.id ? await getFood(step.start.id) : undefined;
          const per100 = Object.fromEntries(Object.entries(f.per100).filter(([, v]) => v !== undefined)) as Per100;
          const food: Food = {
            ...(existing ?? {}),
            id: existing?.id ?? (step.code ? `mine:${step.code}` : newId()),
            source: existing?.source === 'off' && step.correcting ? 'off' : (existing?.source ?? 'mine'),
            name: f.name.trim(),
            brand: f.brand,
            barcode: step.code ?? existing?.barcode,
            per100,
            unit: f.unit,
            packG: f.packG,
            fixed: step.correcting || undefined,
            fromLabel: step.reading || step.ai ? true : existing?.fromLabel,
            doubts: undefined,
          };
          await saveFood(food);
          onSaved(food);
        }}
      >
        Save
      </Button>
      <Button kind="quiet" className="w-full" onClick={onBack}>
        Back to search
      </Button>
    </>
  );
}
