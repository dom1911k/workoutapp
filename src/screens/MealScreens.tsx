import { useState } from 'react';
import { ScanLine, Sparkles } from 'lucide-react';
import { laptop } from '../lib/mode';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { ask } from '../components/Confirm';
import { FoodFlow, per100Line, PrepTag, type FoodTarget } from '../components/FoodFlow';
import { numbers, WhichMeal } from '../components/FoodSheets';
import { PotSheet } from '../components/PotSheet';
import { DescribeSheet, SmallName } from '../components/AiSheets';
import { useAi } from '../lib/ai';
import { NumberField, Seg, TextField } from '../components/inputs';
import { Sheet } from '../components/Sheet';
import { toast } from '../components/Toast';
import { Button, List, RowButton, Screen, Section, Skeleton } from '../components/ui';
import { mealNow, mealNumbers, type MealItem, type SavedMeal, type UsualMeal } from '../engine/food';
import { portionOf, regram, scaleItems, shortName, type Per100 } from '../engine/foods';
import { TEMPLATES } from '../engine/templates';
import { blsByCode } from '../lib/catalog';
import { addDays, dayKey } from '../lib/day';
import { db, newId, setMeta } from '../lib/db';
import { anchors as getAnchors, asUsual, entriesOn, logSaved, saveMeal, saveUsual, savedMeals, undoLog, usualMeals } from '../lib/food';
import { lightTap } from '../lib/haptics';
import { fmtNum } from '../lib/num';

/** §6.2, §6.3 my meals: usual meals, saved meals, and dishes I cook to start from. */
export function MealsScreen({ nav }: { nav: Nav }) {
  const [pick, setPick] = useState(false);
  const data = useLiveQuery(async () => ({ usuals: await usualMeals(), saved: await savedMeals(), anchors: await getAnchors() }), []);
  if (!data) return <Screen title="My meals" onBack={nav.back}><Skeleton /></Screen>;
  const { usuals, saved, anchors } = data;
  const names = new Set(saved.map((m) => m.name.toLowerCase()));
  const templates = TEMPLATES.map((t, i) => ({ ...t, i })).filter((t) => !names.has(t.name.toLowerCase()));
  const usual = (a: string, weekend: boolean) => usuals.find((x) => x.anchor === a && x.weekend === weekend);
  const each = anchors.flatMap((a) => [false, true].map((weekend) => ({ a, weekend, u: usual(a.id, weekend) })));
  const open = (x: (typeof each)[number]) => nav.open('meal', { id: x.u?.id ?? 'new', usual: `${x.a.id}${x.weekend ? ':weekend' : ''}` });
  // The weekend one is a different one from the usual: only once that's set.
  const unset = each.filter((x) => !x.u && (!x.weekend || usual(x.a.id, false)));
  const build = (
    <Button kind="fill" className="w-full" onClick={() => nav.open('meal', { id: 'new' })}>
      Build a new meal
    </Button>
  );
  return (
    <Screen title="My meals" onBack={nav.back}>
      {saved.length > 0 && (
        <Section label="Saved meals">
          <div className="rows">
            {[...saved].sort((a, b) => a.name.localeCompare(b.name)).map((m) => (
              <RowButton
                key={m.id}
                title={m.name}
                detail={m.template ? 'Amounts still to fill in' : `${m.pot ? `pot${m.pot.servings ? ` for ${m.pot.servings}` : ''}, ` : ''}${numbers(mealNumbers(m.items))}`}
                onClick={() => nav.open('meal', { id: m.id })}
              />
            ))}
          </div>
          {build}
        </Section>
      )}
      <Section label="Usual meals" right="one tap to log" className="!py-0">
        <div className="rows">
          {each.map(
            (x) =>
              x.u && (
                <RowButton
                  key={x.u.id}
                  title={x.u.name}
                  detail={`${x.a.name}${x.weekend ? ', Sat and Sun' : usual(x.a.id, true) ? ', Mon to Fri' : ''}, ${numbers(mealNumbers(x.u.items))}`}
                  onClick={() => open(x)}
                />
              ),
          )}
          {unset.length > 0 && <RowButton title="Set a usual meal" onClick={() => setPick(true)} />}
        </div>
      </Section>
      {!saved.length && build}
      {templates.length > 0 && (
        <Section label="Dishes you cook" right="fill in the amounts" className="!py-0">
          <div className="rows">
            {templates.map((t) => (
              <RowButton key={t.i} title={t.name} detail={t.items.map((x) => x.name).join(', ')} onClick={() => nav.open('meal', { id: 'new', template: String(t.i) })} />
            ))}
          </div>
        </Section>
      )}
      {pick && (
        <Sheet title="Which meal?" onClose={() => setPick(false)}>
          <List>
            {unset.map((x) => (
              <RowButton
                key={`${x.a.id}${x.weekend}`}
                title={`${x.a.name}${x.weekend ? ' at weekends' : ''}`}
                detail={x.weekend ? 'A different one for Saturday and Sunday' : undefined}
                onClick={() => open(x)}
              />
            ))}
          </List>
        </Sheet>
      )}
    </Screen>
  );
}

interface Draft {
  name: string;
  items: MealItem[];
  /** A pot I cook for two or three and eat a share of. */
  pot?: SavedMeal['pot'];
  /** Filled in from the diary, for the line above it. */
  from?: string;
}

const draftKey = (id: string, usual?: string, template?: string) => `rack.mealDraft:${id}:${usual ?? ''}:${template ?? ''}`;

/** §10.4: half-finished input survives switching apps, even if Android closes Rack. */
function useDraft(key: string): [Draft | null, (d: Draft | null) => void] {
  const [d, setD] = useState<Draft | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') as Draft | null;
    } catch {
      return null;
    }
  });
  const set = (next: Draft | null) => {
    setD(next);
    if (next) localStorage.setItem(key, JSON.stringify(next));
    else localStorage.removeItem(key);
  };
  return [d, set];
}

/** An empty dish to fill in: the ingredients from the food database, the amounts left blank. */
async function fromTemplate(i: number): Promise<Draft> {
  const t = TEMPLATES[i];
  const items: MealItem[] = [];
  for (const x of t.items) {
    const food = x.code ? await blsByCode(x.code) : undefined;
    items.push({ name: x.name, ...(food ? { de: food.name, foodId: food.id, per100: { kcal: food.per100.kcal, protein: food.per100.protein, carbs: food.per100.carbs, fat: food.per100.fat } } : {}), ...(x.prep ? { prep: x.prep } : {}) });
  }
  return { name: t.name, items, pot: { servings: 2 } };
}

async function lastBreakfast(): Promise<Draft | null> {
  for (const day of [dayKey(), addDays(dayKey(), -1)]) {
    const had = await asUsual((await entriesOn(day)).filter((e) => e.meal === 'breakfast'));
    if (had) return { ...had, from: day === dayKey() ? 'today’s breakfast' : 'yesterday’s breakfast' };
  }
  return null;
}

const itemLine = (i: MealItem) => (i.kcal === undefined && i.protein === undefined ? (i.per100 ? 'type the grams' : 'no numbers') : numbers(i));

/**
 * §6.3 the meal builder: scan or search each ingredient and type the grams (the camera is ready
 * for the next scan straight away), or type numbers. A pot gets servings or its weight, and
 * each time I log my share. Usual meals and saved meals are built the same way.
 */
export function MealScreen({ nav, id, usual, template }: { nav: Nav; id: string; usual?: string; template?: string }) {
  const [anchor, weekendFlag] = (usual ?? '').split(':');
  const stored = useLiveQuery(async () => {
    if (id === 'new') return null;
    return ((usual ? await db.usualMeals.get(id) : await db.meals.get(id)) as unknown as UsualMeal | SavedMeal | undefined) ?? null;
  }, [id]);
  const anchorsList = useLiveQuery(getAnchors, []);
  // §6.1 my usual breakfast starts with today's, or yesterday's.
  const fresh = useLiveQuery(async () => (template !== undefined ? fromTemplate(Number(template)) : usual === 'breakfast' && id === 'new' ? await lastBreakfast() : null), [template]);
  const [draft, setDraft] = useDraft(draftKey(id, usual, template));
  const [restored] = useState(() => !!readDraft(draftKey(id, usual, template)));
  const [flow, setFlow] = useState<null | { start: 'search' | 'scan'; swap?: number }>(null);
  const [describe, setDescribe] = useState(false);
  const ai = useAi();
  const [editing, setEditing] = useState<number | null>(null);
  const [scale, setScale] = useState(false);
  /** A new pot, and the meal it's for: the next open one until I say otherwise. */
  const [potLog, setPotLog] = useState<{ m: SavedMeal; meal: string } | null>(null);
  const [scaleTotal, setScaleTotal] = useState<number | undefined>(undefined);
  if (stored === undefined || !anchorsList || fresh === undefined) return <Screen title="Meal" onBack={nav.back}><Skeleton /></Screen>;
  const a = anchorsList.find((x) => x.id === anchor);
  const saved = stored && !usual ? (stored as SavedMeal) : null;
  const base: Draft = stored ? { name: stored.name, items: stored.items, pot: saved?.pot } : (fresh ?? { name: usual ? `Usual ${a?.name.toLowerCase() ?? 'meal'}` : '', items: [] });
  const cur = draft ?? base;
  const change = (p: Partial<Draft>) => setDraft({ ...cur, ...p });
  const items = cur.items.filter((i) => i.name.trim() || i.kcal !== undefined);
  const total = mealNumbers(items);
  const unfinished = items.some((i) => i.kcal === undefined && i.protein === undefined);
  const leave = () => {
    setDraft(null);
    nav.back();
  };

  const save = async (): Promise<SavedMeal | undefined> => {
    const clean = items.map((i) => ({ ...i, name: i.name.trim() || 'Item' }));
    if (usual) {
      const u: UsualMeal = { id: stored?.id ?? newId(), anchor, weekend: weekendFlag === 'weekend', name: cur.name.trim() || 'Usual', items: clean };
      await saveUsual(u);
      if (anchor === 'breakfast') await setMeta('usualAsked', true);
      return undefined;
    }
    const m: SavedMeal = { id: saved?.id ?? newId(), name: cur.name.trim() || 'My meal', items: clean, uses: saved?.uses ?? {}, lastUsed: saved?.lastUsed, ...(cur.pot ? { pot: cur.pot } : {}), ...(unfinished ? { template: true } : {}) };
    await saveMeal(m);
    return m;
  };

  const itemTarget = (swap?: number): FoodTarget => ({
    kind: 'item',
    scanNext: swap === undefined,
    presetG: swap !== undefined ? cur.items[swap].grams : undefined,
    scaleTotal,
    onScaleTotal: setScaleTotal,
    onItem: (it) => {
      // Read the latest draft: several items can arrive while the sheet stays open.
      const now = readDraft(draftKey(id, usual, template)) ?? cur;
      if (swap !== undefined) setDraft({ ...now, items: now.items.map((x, j) => (j === swap ? it : x)) });
      else setDraft({ ...now, items: [...now.items, it] });
    },
  });

  return (
    <Screen title={cur.name || (usual ? 'Usual meal' : 'New meal')} meta={usual ? `${a?.name ?? ''}${weekendFlag ? ', Saturday and Sunday' : ''}` : cur.pot ? 'Cooking a pot' : 'Saved meal'} onBack={nav.back}>
      {draft && (restored || stored) && (
        <div className="surface flex items-center gap-3 py-1.5 pr-2 pl-[18px] text-[15px] leading-snug">
          <span className="flex-1">{restored && !stored ? 'Your unsaved meal from before.' : 'Changes not saved yet.'}</span>
          <Button kind="fill" className="!min-h-12" onClick={() => setDraft(null)}>
            Throw them away
          </Button>
        </div>
      )}
      <Section>
        {!stored && cur.from && <p className="text-[15px] leading-snug text-soft">Filled in from {cur.from}. Change what’s usually different.</p>}
        <TextField label="Name" placeholder={usual ? 'Oats with berries' : 'Salmon rice'} value={cur.name} onChange={(name) => change({ name })} />
      </Section>
      <Section label="What’s in it" right={cur.items.length ? `${cur.items.length} ${cur.items.length === 1 ? 'item' : 'items'}` : undefined}>
        {!cur.items.length && <p className="text-[15px] leading-snug text-soft">{laptop ? 'Search for each thing and type the grams. Packs you scanned on the phone are found too.' : 'Scan each pack as it goes in and type the grams. The camera is ready for the next one straight away. Loose things come from search.'}</p>}
        <div>
          {cur.items.map((it, k) => (
            <button key={k} onClick={() => setEditing(k)} className="block min-h-14 w-full border-t border-line py-2.5 text-left first:border-t-0 active:opacity-60">
              <span className="block text-[16px] leading-snug font-bold">
                {shortName(it, 'Item')}
                <PrepTag prep={it.prep} />
              </span>
              <SmallName item={it} />
              <span className={`block text-[15px] ${it.kcal === undefined && it.protein === undefined ? 'font-semibold text-ink' : 'text-soft'}`}>
                {it.grams !== undefined ? `${fmtNum(it.grams)} g, ` : ''}
                {itemLine(it)}
              </span>
            </button>
          ))}
        </div>
        {(total.kcal !== undefined || total.protein !== undefined) && (
          <p className="border-t border-line pt-3 text-[16px] font-bold">
            {cur.pot ? 'Whole pot' : 'Together'}: {numbers(total)}
            {unfinished ? ' so far' : ''}
          </p>
        )}
        <div className={`grid gap-2 ${laptop ? 'grid-cols-2' : 'grid-cols-3'}`}>
          {!laptop && (
            <Button kind="fill" onClick={() => setFlow({ start: 'scan' })}>
              <ScanLine size={18} strokeWidth={2} aria-hidden /> Scan
            </Button>
          )}
          <Button kind="fill" onClick={() => setFlow({ start: 'search' })}>
            Search
          </Button>
          <Button
            kind="fill"
            onClick={() => {
              change({ items: [...cur.items, { name: '' }] });
              setEditing(cur.items.length);
            }}
          >
            Type
          </Button>
        </div>
        {ai && (
          <Button kind="fill" className="w-full" onClick={() => setDescribe(true)}>
            <Sparkles size={18} strokeWidth={2} aria-hidden /> Describe it
          </Button>
        )}
        {scaleTotal !== undefined && <p className="text-[15px] text-soft">Kitchen scale last showed {fmtNum(scaleTotal)} g</p>}
      </Section>
      {!usual && (
        <Section label="Who eats it">
          <Seg
            options={[
              { value: 0, label: 'Just me' },
              { value: 1, label: 'A pot I share' },
            ]}
            value={cur.pot ? 1 : 0}
            onChange={(v) => change({ pot: v ? { ...saved?.pot, ...cur.pot, servings: cur.pot?.servings ?? 2 } : undefined })}
          />
          {cur.pot && (
            <>
              <div className="flex gap-2">
                <NumberField stack className="flex-1" label="Servings" unit="in the pot" decimal={false} value={cur.pot.servings} onChange={(servings) => change({ pot: { ...cur.pot, servings } })} />
                <NumberField stack className="flex-1" label="Finished pot" unit="g, if weighed" decimal={false} value={cur.pot.potG} onChange={(potG) => change({ pot: { ...cur.pot, potG } })} />
              </div>
              <p className="text-[15px] leading-snug text-soft">
                The items are the whole pot. Each time, you log your portion: the servings you ate, a share, or the grams on your plate. {cur.pot.servings && total.kcal !== undefined ? `One serving is ${numbers(portionOf(total, 1 / cur.pot.servings))}.` : ''}
              </p>
            </>
          )}
        </Section>
      )}
      {saved && !draft && (
        <Section label="Change it">
          <div className="grid grid-cols-3 gap-2">
            <Button
              kind="fill"
              onClick={async () => {
                const copy: SavedMeal = { ...saved, id: newId(), name: `${saved.name} (copy)`, uses: {}, lastUsed: undefined };
                await saveMeal(copy);
                toast('Copied. This is the copy.');
                nav.replace('meal', { id: copy.id });
              }}
            >
              Duplicate
            </Button>
            <Button kind="fill" onClick={() => setScale(true)}>
              Scale
            </Button>
            <Button
              kind="fill"
              onClick={async () => {
                if (!(await ask({ title: `Delete ${saved.name}?`, text: 'Meals already logged keep their numbers.', action: 'Delete', danger: true }))) return;
                await db.meals.delete(saved.id);
                leave();
              }}
            >
              Delete
            </Button>
          </div>
          <p className="text-[15px] text-soft">To swap one ingredient, tap it.</p>
        </Section>
      )}
      <div className="flex gap-2">
        {usual && stored && (
          <Button
            kind="fill"
            className="flex-1"
            onClick={async () => {
              if (!(await ask({ title: `Delete ${stored.name}?`, text: 'Meals already logged keep their numbers.', action: 'Delete', danger: true }))) return;
              await db.usualMeals.delete(stored.id);
              leave();
            }}
          >
            Delete
          </Button>
        )}
        <Button
          big
          kind={!draft && stored ? 'fill' : 'primary'}
          className="flex-[2]"
          disabled={!items.length || (!draft && !!stored)}
          onClick={async () => {
            const m = await save();
            setDraft(null);
            toast(unfinished ? 'Saved. Fill in the rest when you know the amounts.' : stored ? 'Saved. Already logged meals keep their numbers.' : 'Saved to your meals.', 2500);
            if (m?.pot && !unfinished && !stored) setPotLog({ m, meal: mealNow(anchorsList, await entriesOn(dayKey()), Date.now()) });
            else nav.back();
          }}
        >
          {!draft && stored ? 'Saved' : 'Save'}
        </Button>
      </div>

      {describe && (
        <DescribeSheet
          mode="items"
          onClose={() => setDescribe(false)}
          onItems={(add) => {
            const now = readDraft(draftKey(id, usual, template)) ?? cur;
            setDraft({ ...now, items: [...now.items, ...add] });
          }}
        />
      )}
      {flow && (
        <FoodFlow
          start={flow.start}
          target={itemTarget(flow.swap)}
          onClose={() => setFlow(null)}
        />
      )}
      {editing !== null && cur.items[editing] && (
        <ItemSheet
          item={cur.items[editing]}
          onChange={(it) => change({ items: cur.items.map((x, j) => (j === editing ? it : x)) })}
          onRemove={() => {
            change({ items: cur.items.filter((_, j) => j !== editing) });
            setEditing(null);
          }}
          onSwap={() => {
            setFlow({ start: 'search', swap: editing });
            setEditing(null);
          }}
          onClose={() => {
            if (!cur.items[editing].name.trim() && cur.items[editing].kcal === undefined) change({ items: cur.items.filter((_, j) => j !== editing) });
            setEditing(null);
          }}
        />
      )}
      {scale && (
        <ScaleSheet
          onScale={(k) => {
            change({ items: scaleItems(cur.items, k), pot: cur.pot?.potG ? { ...cur.pot, potG: Math.round(cur.pot.potG * k) } : cur.pot });
            setScale(false);
            toast(`Everything × ${fmtNum(k, 2)}. Save to keep it.`);
          }}
          onClose={() => setScale(false)}
        />
      )}
      {potLog && (
        <PotSheet
          m={potLog.m}
          top={<WhichMeal anchors={anchorsList} value={potLog.meal} onChange={(meal) => setPotLog({ ...potLog, meal })} />}
          onClose={() => nav.back()}
          onLog={async ({ share, keep }) => {
            const e = await logSaved(potLog.m, potLog.meal, dayKey(), { share, keep });
            lightTap();
            toast(`${e.name} logged.`, { undo: () => undoLog(e) });
            nav.back();
          }}
        />
      )}
    </Screen>
  );
}

function readDraft(key: string): Draft | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as Draft | null;
  } catch {
    return null;
  }
}

/** One ingredient: grams (numbers follow), or typed numbers. Swap keeps the grams. */
function ItemSheet({ item, onChange, onRemove, onSwap, onClose }: { item: MealItem; onChange: (i: MealItem) => void; onRemove: () => void; onSwap: () => void; onClose: () => void }) {
  const fromFood = !!item.per100;
  return (
    <Sheet title={shortName(item, 'Item')} onClose={onClose}>
      {fromFood ? (
        <>
          <div className="text-[15px] leading-snug text-soft">
            <SmallName item={item} />
            <p>
              {per100Line(item.per100 as Per100)}
              <PrepTag prep={item.prep} />
            </p>
          </div>
          <NumberField label="Amount" unit="g" decimal={false} autoFocus={item.grams === undefined} value={item.grams} onChange={(g) => onChange(g ? regram(item, g) : { ...item, grams: undefined, kcal: undefined, protein: undefined, carbs: undefined, fat: undefined })} />
          <p className="text-[15px]">{item.grams ? numbers(item) : 'Type the grams.'}</p>
        </>
      ) : (
        <>
          <TextField label="Name" placeholder="Kimchi" value={item.name} onChange={(name) => onChange({ ...item, name })} />
          <div className="flex gap-2">
            <NumberField stack className="flex-1" label="Calories" decimal={false} unit="kcal" value={item.kcal} onChange={(kcal) => onChange({ ...item, kcal })} />
            <NumberField stack className="flex-1" label="Protein" unit="g" value={item.protein} onChange={(protein) => onChange({ ...item, protein })} />
          </div>
          <NumberField label="Amount, optional" unit="g" decimal={false} value={item.grams} onChange={(grams) => onChange({ ...item, grams })} />
        </>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button kind="fill" onClick={onSwap}>
          Swap
        </Button>
        <Button kind="fill" onClick={onRemove}>
          Remove
        </Button>
      </div>
      <Button className="w-full" onClick={onClose}>
        Done
      </Button>
    </Sheet>
  );
}

/** §6.3 scale a meal up or down: every amount and number follows. */
function ScaleSheet({ onScale, onClose }: { onScale: (k: number) => void; onClose: () => void }) {
  const [k, setK] = useState<number | undefined>(undefined);
  return (
    <Sheet title="Scale it" onClose={onClose}>
      <div className="grid grid-cols-4 gap-2">
        {[0.5, 0.75, 1.5, 2].map((x) => (
          <Button key={x} kind="fill" onClick={() => onScale(x)}>
            × {fmtNum(x, 2)}
          </Button>
        ))}
      </div>
      <NumberField label="Or by" unit="×" value={k} onChange={setK} />
      <Button className="w-full" disabled={!k || k <= 0} onClick={() => k && onScale(k)}>
        Scale
      </Button>
    </Sheet>
  );
}
