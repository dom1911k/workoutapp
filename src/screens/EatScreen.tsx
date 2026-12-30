import { useEffect, useState } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, CookingPot, ListChecks, Plus, SlidersHorizontal } from 'lucide-react';
import type { Nav } from '../App';
import { FillSheet, fillWord } from '../components/AiSheets';
import { leftAt, MealCard, mealIcon, MealRow } from '../components/DayCards';
import { FoodFlow } from '../components/FoodFlow';
import { AddSheet, ateAt, eatenAt, EntrySheet, mealName, MealSheet, numbers, plusMeal, useFoodDay } from '../components/FoodSheets';
import { logOffer, offerWord, PotLines, PotSheet } from '../components/PotSheet';
import { DayTargets, useDayTargets } from '../components/Targets';
import { toast } from '../components/Toast';
import { Button, GroupRow, Heading, ItemRow, List, Screen, Section, Skeleton, Tile } from '../components/ui';
import { BETWEEN, loggedMeals, mealNumbers, openSnack, totals, usualFor, type Anchor, type Entry, type UsualMeal } from '../engine/food';
import { shortName } from '../engine/foods';
import { mealLine } from '../engine/now';
import { dayPicture, roomForSnack } from '../engine/targets';
import { topUpNow } from '../engine/topUp';
import { PLAN_DAYS } from '../engine/tuning';
import { addDays, dayKey } from '../lib/day';
import { getMeta, setMeta } from '../lib/db';
import { confirmPlanned, copyEntries, deleteEntry, logFromPot, saveEntry, undoLog } from '../lib/food';
import { lightTap } from '../lib/haptics';
import { useLiveQuery } from '../lib/live';
import { onAddRequest, setEatDay } from '../lib/navBus';
import { fmtNum } from '../lib/num';
import { steer } from '../lib/phases';
import type { OpenPot } from '../lib/pots';
import { bringUp, later, taps as getTaps } from '../lib/today';
import { couldTopUp } from '../lib/topUp';
import { dayName } from './HistoryScreen';

const STATUS: Record<string, string> = {
  complete: 'Complete: every main meal logged or skipped',
  partial: 'Partial: counts as not complete',
  open: 'Still open',
  'not-tracked': 'Not tracked',
};

/** §6.2 a day ahead: the usual meals come by themselves, so they're part of how the plan adds up. */
const comes = (day: string, anchors: Anchor[], usuals: UsualMeal[], entries: Entry[]): Entry[] =>
  anchors.flatMap((a) => {
    const u = entries.some((e) => e.meal === a.id) ? undefined : usualFor(usuals, a.id, day);
    return u ? [{ id: `usual-${a.id}`, day, meal: a.id, at: 0, kind: 'food' as const, planned: true, name: u.name, ...mealNumbers(u.items) }] : [];
  });

/**
 * §10.2 Eat: one sentence and two bars, the next open meal as the same card as on Today, then what
 * I've eaten with the time I ate it. The arrows open past days to fill in, and days ahead to plan
 * (§6.2): nothing counts there until it's eaten. + in the tab bar adds to the day that's open.
 */
export function EatScreen({ nav }: { nav: Nav }) {
  const today = dayKey();
  const [day, setDay] = useState(today);
  const f = useFoodDay(day);
  const tg = useDayTargets(day);
  const mine = useLiveQuery(async () => ({ topUps: await couldTopUp(today), taps: await getTaps(today), paused: !!(await steer(today)).now?.paused, asked: await getMeta('usualAsked', false) }), [today]);
  const [add, setAdd] = useState<string | null>(null);
  const [scan, setScan] = useState<{ meal?: string; code?: string } | null>(null);
  const [edit, setEdit] = useState<Entry | null>(null);
  const [meal, setMeal] = useState<string | null>(null);
  const [fill, setFill] = useState<Entry | null>(null);
  const [pot, setPot] = useState<OpenPot | null>(null);
  // A notification's "Open" or the app icon's "Scan" lands here with its sheet open.
  useEffect(
    () =>
      onAddRequest((r) => {
        setDay(dayKey());
        if (r.code || r.scan) setScan({ meal: r.meal, code: r.code });
        else if (r.meal) setAdd(r.meal);
      }),
    [],
  );
  useEffect(() => {
    setEatDay(day);
    return () => setEatDay();
  }, [day]);
  if (!f || !tg || !mine) return <Screen title="Eat"><Skeleton /></Screen>;
  const t = totals(f.entries);
  const isToday = day === today;
  const ahead = day > today;
  const next = plusMeal(f, day);
  const inFridge = f.pots.filter((o) => !o.toCook);
  const potMeal = leftAt(f, day) ?? next;
  const planned = ahead ? [...f.entries, ...comes(day, f.anchors, f.usuals, f.entries)] : f.entries;
  const breakfastUsual = f.usuals.some((u) => u.anchor === 'breakfast');
  const picture = tg.t ? dayPicture(tg.t, f.anchors, f.entries, !isToday) : undefined;
  const tracking = tg.t?.tracking ?? 'full';
  // §6.5 short on protein near the end of the day: one food I eat anyway.
  const top = picture && isToday && tracking === 'full' && !mine.paused ? topUpNow(picture, f.anchors, f.entries, mine.topUps) : undefined;

  // ---- Today: the next open meal as the card, the other open ones as rows ----
  const snack = openSnack(f.anchors, loggedMeals(f.entries));
  const open = isToday && tracking !== 'off' ? mealLine(f.anchors, f.entries, mine.taps) : [];
  const card = mine.paused ? undefined : open[0];
  const showSnack = isToday && tracking !== 'off' && snack && snack !== card && !open.includes(snack) && ((picture && !mine.paused && roomForSnack(picture)) || f.entries.some((e) => e.planned && e.meal === snack.id));
  const others = [...open.filter((a) => a !== card), ...(showSnack ? [snack] : [])];
  const offered = new Set([...(card ? [card.id] : []), ...others.map((a) => a.id)]);
  // What's planned for a meal shows on its card or row; everything else is in the list below.
  const list = f.entries.filter((e) => !(e.planned && offered.has(e.meal))).reverse();
  const place = (meal: string) => (f.anchors.findIndex((a) => a.id === meal) + 1 || f.anchors.length + 1);

  const worth = (e: Entry) => (tracking === 'light' ? (e.protein !== undefined ? `${Math.round(e.protein)} g protein` : '') : e.kcal !== undefined ? numbers({ kcal: e.kcal, estimate: e.estimate }) : numbers(e));
  /** §6.2 a meal of two or more foods goes under one heading, where its last food would stand. Snacks between meals aren't one meal. */
  const listRow = (e: Entry) => {
    const foods = e.planned || e.fill || e.meal === BETWEEN ? [] : ateAt(f.entries, e.meal);
    if (foods.length < 2) return entryRow(e);
    if (e !== foods[foods.length - 1]) return null;
    const name = mealName(f.anchors, e.meal);
    const time = eatenAt(foods[0]);
    const sum = totals(foods);
    return (
      <GroupRow
        key={e.meal}
        icon={mealIcon(f.anchors, e.meal)}
        title={time ? `${name}, ${time}` : name}
        value={tracking === 'light' ? `${Math.round(sum.protein)} g protein` : `${sum.estimate ? '~' : ''}${fmtNum(sum.kcal)} kcal, ${Math.round(sum.protein)} g`}
        label={`${name}, add to it`}
        onClick={() => setMeal(e.meal)}
        parts={foods.map((x) => ({ key: x.id, title: shortName(x), value: worth(x), onClick: () => setEdit(x) }))}
      />
    );
  };

  const entryRow = (e: Entry) => {
    const name = mealName(f.anchors, e.meal);
    const time = eatenAt(e);
    const change = () => (e.fill ? setFill(e) : setEdit(e));
    if (e.kind !== 'food') return <ItemRow key={e.id} icon={mealIcon(f.anchors, e.meal)} title={name} detail={e.kind === 'skipped' ? 'skipped' : 'don’t know'} onClick={change} />;
    return (
      <ItemRow
        key={e.id}
        icon={mealIcon(f.anchors, e.meal)}
        title={shortName(e)}
        detail={
          <>
            <span className="block">{e.planned ? `${name}, planned` : time ? `${name} at ${time}` : name}</span>
            {e.fill && <span className="block">{fillWord(e.fill)}</span>}
          </>
        }
        value={e.fill ? undefined : worth(e)}
        onClick={change}
        action={
          e.planned && !ahead
            ? {
                icon: Check,
                label: `Ate ${shortName(e, 'it')}`,
                on: async () => {
                  await confirmPlanned(e);
                  lightTap();
                  toast(`${shortName(e, 'Meal')} logged.`, { undo: () => void saveEntry(e) });
                },
              }
            : undefined
        }
      />
    );
  };

  // ---- Another day: a past one shows what's missing first; one ahead is a single list in my order ----
  const slots = (ahead ? f.anchors : f.missing).filter((a) => !f.entries.some((e) => e.meal === a.id && (ahead || !e.planned)));
  const slotRow = (a: Anchor) => {
    const usual = ahead ? usualFor(f.usuals, a.id, day) : undefined;
    return ahead ? (
      <ItemRow
        key={a.id}
        icon={mealIcon(f.anchors, a.id)}
        title={a.name}
        detail={usual ? `your usual, ${usual.name}` : 'nothing planned yet'}
        label={`Plan ${a.name.toLowerCase()}`}
        onClick={() => setAdd(a.id)}
        action={{ icon: Plus }}
      />
    ) : (
      <MealRow key={a.id} f={f} a={a} day={day} missing onTap={() => setAdd(a.id)} onAdd={() => setAdd(a.id)} />
    );
  };

  return (
    <Screen
      title="Eat"
      right={
        <span className="-mr-2.5 flex items-center">
          <button aria-label="Day before" onClick={() => setDay(addDays(day, -1))} className="flex h-12 w-12 items-center justify-center rounded-full active:bg-fill">
            <ChevronLeft size={22} strokeWidth={2.2} />
          </button>
          <span className="min-w-[72px] text-center text-[16px] font-bold">{isToday ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : day === addDays(today, 1) ? 'Tomorrow' : dayName(day)}</span>
          <button aria-label="Next day" disabled={day >= addDays(today, PLAN_DAYS)} onClick={() => setDay(addDays(day, 1))} className="flex h-12 w-12 items-center justify-center rounded-full active:bg-fill disabled:opacity-25">
            <ChevronRight size={22} strokeWidth={2.2} />
          </button>
        </span>
      }
    >
      {tg.t ? (
        <DayTargets t={tg.t} anchors={f.anchors} entries={planned} isToday={isToday} ahead={ahead} top={top} />
      ) : ahead ? (
        <p className="px-1 text-[17px] font-bold">{planned.length ? `${numbers(totals(planned.map((e) => ({ ...e, planned: undefined }))))} planned` : 'Nothing planned'}</p>
      ) : (
        <div className="flex items-baseline justify-between gap-3 px-1">
          <span className="text-[17px] font-bold">{t.kcal || t.protein ? numbers({ kcal: t.kcal, protein: t.protein, estimate: t.estimate }) : 'Nothing logged'}</span>
          <span className="text-[15px] text-soft">{f.status === 'complete' ? 'complete' : f.status === 'partial' ? 'partial' : f.status === 'not-tracked' ? 'not tracked' : `${f.missing.length} to go`}</span>
        </div>
      )}

      {card && (
        <MealCard
          key={card.id}
          f={f}
          a={card}
          day={day}
          t={tg.t}
          picture={picture}
          onLater={open.length > 1 ? () => void later(card.id, true).then((undo) => toast(`${card.name} moved down.`, { undo })) : undefined}
        />
      )}
      {(others.length > 0 || ahead || (!isToday && slots.length > 0)) && (
        <section className="space-y-2.5">
          {card && <Heading right="tap to do it first">Also today</Heading>}
          <List round>
            {others.map((a) => (
              <MealRow key={a.id} f={f} a={a} day={day} card={card?.id} picture={tracking === 'full' && !mine.paused ? picture : undefined} onTap={() => void bringUp(a.id)} onAdd={() => setAdd(a.id)} />
            ))}
            {!isToday && !ahead && slots.map(slotRow)}
            {ahead && [...slots.map((a) => ({ at: place(a.id), row: slotRow(a) })), ...f.entries.map((e) => ({ at: place(e.meal), row: entryRow(e) }))].sort((x, y) => x.at - y.at).map((x) => x.row)}
          </List>
        </section>
      )}
      {!ahead && list.length > 0 && (
        <section className="space-y-2.5">
          {(others.length > 0 || (!isToday && slots.length > 0)) && <Heading>Eaten</Heading>}
          <List round>{list.map(listRow)}</List>
        </section>
      )}

      {isToday && !tg.t && tg.missing.length > 0 && (
        <Section label="Targets">
          <p className="text-[16px] leading-snug">For calorie and protein targets I need your {tg.missing.join(', ')}.</p>
          <Button kind="fill" className="w-full" onClick={() => nav.open('me')}>
            Fill in
          </Button>
        </Section>
      )}

      {isToday && !breakfastUsual && !mine.asked && f.anchors.some((a) => a.id === 'breakfast') && (
        <Section label="Your usual breakfast">
          <p className="text-[16px] leading-snug">If breakfast is mostly the same, set it once. From then on it’s one tap each morning.</p>
          <div className="flex gap-2">
            <Button kind="fill" className="flex-1" onClick={() => nav.open('meal', { id: 'new', usual: 'breakfast' })}>
              Set it up
            </Button>
            <Button kind="fill" className="flex-1" onClick={() => setMeta('usualAsked', true)}>
              It varies
            </Button>
          </div>
        </Section>
      )}

      {isToday && inFridge.length > 0 && (
        // §6.3 every pot with something left, however old: it may be in the freezer.
        <section className="space-y-2.5">
          <Heading right={`for ${mealName(f.anchors, potMeal).toLowerCase()}`}>Left over</Heading>
          <List>
            {inFridge.map((o) => (
              <div key={o.pot.id} className="flex items-center gap-2">
                <button onClick={() => setPot(o)} className="min-h-16 min-w-0 flex-1 py-2.5 text-left active:opacity-60">
                  <PotLines o={o} day={day} />
                </button>
                <Button kind="fill" className="shrink-0" onClick={() => void logOffer(o, potMeal, day)}>
                  {offerWord(o)}
                </Button>
              </div>
            ))}
          </List>
        </section>
      )}

      <p className="px-1 text-[15px] leading-snug text-soft">
        {ahead ? (
          'A plan counts once you tap “Ate it” on the day. The shopping list knows about it.'
        ) : (
          <>
            {isToday && f.status === 'not-tracked' ? STATUS.open : STATUS[f.status]}
            {f.missing.length && (f.status === 'open' || (isToday && f.status === 'not-tracked')) ? `: ${f.missing.map((m) => m.name.toLowerCase()).join(', ')}` : ''}. Only complete days count in averages.
          </>
        )}
      </p>
      {day < today && f.entries.some((e) => e.kind === 'food') && (
        <Button
          kind="fill"
          className="w-full"
          onClick={async () => {
            const copies = await copyEntries(f.entries, today);
            toast(`${copies.length} ${copies.length === 1 ? 'entry' : 'entries'} copied to today.`, { undo: () => void Promise.all(copies.map((c) => deleteEntry(c.id))) });
          }}
        >
          Copy this day to today
        </Button>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Tile icon={ListChecks} onClick={() => nav.open('shopping')}>
          Shopping list
        </Tile>
        <Tile icon={CookingPot} onClick={() => nav.open('meals')}>
          My meals
        </Tile>
        <Tile icon={CalendarDays} onClick={() => nav.open('foodWeek')}>
          This week
        </Tile>
        <Tile icon={SlidersHorizontal} onClick={() => nav.open('yourDay')}>
          Your day
        </Tile>
      </div>

      {add && <AddSheet day={day} meal={add} onClose={() => setAdd(null)} />}
      {scan && (
        <FoodFlow start="scan" code={scan.code} target={{ kind: 'log', day, meal: scan.meal ?? next, mealName: mealName(f.anchors, scan.meal ?? next), ...(ahead ? { planned: true } : {}) }} onClose={() => setScan(null)} />
      )}
      {pot && (
        <PotSheet
          open={[pot]}
          day={day}
          onClose={() => setPot(null)}
          onLog={async ({ share, from }) => {
            const e = await logFromPot(from!, share, potMeal, day);
            lightTap();
            toast(`${e.name} logged.`, { undo: () => undoLog(e) });
            setPot(null);
          }}
        />
      )}
      {meal && <MealSheet day={day} meal={meal} onClose={() => setMeal(null)} />}
      {edit && <EntrySheet entry={edit} anchors={f.anchors} onClose={() => setEdit(null)} />}
      {fill && <FillSheet id={fill.id} mealName={mealName(f.anchors, fill.meal)} onClose={() => setFill(null)} />}
    </Screen>
  );
}
