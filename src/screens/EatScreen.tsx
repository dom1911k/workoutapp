import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, ListChecks, Plus, CalendarDays, Clock, CookingPot } from 'lucide-react';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { AddSheet, EntrySheet, mealName, numbers, useFoodDay, UsualRow } from '../components/FoodSheets';
import { FillSheet, fillWord } from '../components/AiSheets';
import { FoodFlow } from '../components/FoodFlow';
import { DayTargets, useDayTargets } from '../components/Targets';
import { LowCard, ReminderCard } from '../components/EatCards';
import { logOffer, offerWord, PotLines, PotSheet } from '../components/PotSheet';
import { toast } from '../components/Toast';
import { Button, Heading, List, Screen, Section, Skeleton, Tile } from '../components/ui';
import { BETWEEN, mealAt, mealNumbers, totals, usualFor, type Anchor, type Entry, type UsualMeal } from '../engine/food';
import { dayPicture } from '../engine/targets';
import { PLAN_DAYS } from '../engine/tuning';
import { addDays, dayKey } from '../lib/day';
import { getMeta, setMeta } from '../lib/db';
import { combineEntries, confirmPlanned, copyEntries, deleteEntry, logFromPot, saveEntry, undoLog } from '../lib/food';
import type { OpenPot } from '../lib/pots';
import { lightTap } from '../lib/haptics';
import { onAddRequest } from '../lib/navBus';
import { dayName } from './HistoryScreen';

const hhmm = (t = Date.now()) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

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
 * §10.2 Eat: what's left as a sentence and two bars, then the day by meals with usual meals filled
 * in, arrows for other days. Adding: at each meal, or + in the tab bar, which picks the meal.
 * Days ahead are for planning (§6.2): nothing counts there until it's eaten.
 */
export function EatScreen({ nav }: { nav: Nav }) {
  const today = dayKey();
  const [day, setDay] = useState(today);
  const f = useFoodDay(day);
  const tg = useDayTargets(day);
  const asked = useLiveQuery(() => getMeta('usualAsked', false), []);
  const [add, setAdd] = useState<{ meal: string; scan?: boolean } | null>(null);
  const [scan, setScan] = useState<{ meal: string; code?: string } | null>(null);
  const [edit, setEdit] = useState<Entry | null>(null);
  const [fill, setFill] = useState<Entry | null>(null);
  const [pot, setPot] = useState<OpenPot | null>(null);
  // A notification's "Open" or the app icon's "Scan" lands here with its sheet open.
  useEffect(
    () =>
      onAddRequest((r) => {
        setDay(dayKey());
        if (r.code || r.scan) setScan({ meal: r.meal ?? '', code: r.code });
        else if (r.meal) setAdd({ meal: r.meal });
      }),
    [],
  );
  if (!f || !tg) return <Screen title="Eat"><Skeleton /></Screen>;
  const t = totals(f.entries);
  const isToday = day === today;
  const ahead = day > today;
  const mains = f.anchors.filter((a) => a.main);
  // Planning is mostly about dinner: the last main meal that's still free.
  const free = mains.filter((a) => !f.entries.some((e) => e.meal === a.id) && !usualFor(f.usuals, a.id, day));
  const plusMeal = isToday ? mealAt(f.anchors, hhmm()) : ahead ? ((free.pop() ?? mains.pop())?.id ?? f.anchors[0].id) : (f.missing[0]?.id ?? f.anchors[0].id);
  const inFridge = f.pots.filter((o) => !o.toCook);
  const planned = ahead ? [...f.entries, ...comes(day, f.anchors, f.usuals, f.entries)] : f.entries;
  const breakfastUsual = f.usuals.some((u) => u.anchor === 'breakfast');
  const slots = [...f.anchors.map((a) => ({ id: a.id, name: a.name, time: a.time, main: a.main })), { id: BETWEEN, name: 'Between meals', time: '', main: false }];
  const picture = tg.t ? dayPicture(tg.t, f.anchors, f.entries, isToday ? hhmm() : '23:59') : undefined;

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
        <DayTargets t={tg.t} anchors={f.anchors} entries={planned} isToday={isToday} ahead={ahead} />
      ) : ahead ? (
        <p className="px-1 text-[17px] font-bold">{planned.length ? `${numbers(totals(planned.map((e) => ({ ...e, planned: undefined }))))} planned` : 'Nothing planned'}</p>
      ) : (
        <div className="flex items-baseline justify-between gap-3 px-1">
          <span className="text-[17px] font-bold">{t.kcal || t.protein ? numbers({ kcal: t.kcal, protein: t.protein, estimate: t.estimate }) : 'Nothing logged'}</span>
          <span className="text-[15px] text-soft">{f.status === 'complete' ? 'complete' : f.status === 'partial' ? 'partial' : f.status === 'not-tracked' ? 'not tracked' : `${f.missing.length} to go`}</span>
        </div>
      )}

      {isToday && !tg.t && tg.missing.length > 0 && (
        <Section label="Targets">
          <p className="text-[16px] leading-snug">For calorie and protein targets I need your {tg.missing.join(', ')}.</p>
          <Button kind="fill" className="w-full" onClick={() => nav.open('me')}>
            Fill in
          </Button>
        </Section>
      )}
      {isToday && <LowCard anchors={f.anchors} />}
      {isToday && <ReminderCard anchors={f.anchors} />}

      {isToday && !breakfastUsual && !asked && (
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

      {slots.map((a) => {
        const mine = f.entries.filter((e) => e.meal === a.id);
        const usual = a.id !== BETWEEN ? usualFor(f.usuals, a.id, day) : undefined;
        const food = mine.filter((e) => e.kind === 'food' && !e.planned);
        const goal = picture?.ahead.find((x) => x.anchor.id === a.id);
        const word = ahead ? (usual && !mine.length ? 'Something else' : 'Plan') : a.main && !mine.length ? 'Add or skip' : 'Add';
        const right = food.length > 1 ? numbers(totals(food)) : goal && isToday ? `${a.time}, ~${goal.kcal} kcal, ${goal.protein} g` : a.time;
        return (
          <Section key={a.id} label={a.name} right={right} className="rows !space-y-0 !px-4 !py-0">
            {mine.map((e) => (
              <div key={e.id} className="flex items-center gap-2">
                <button onClick={() => (e.fill ? setFill(e) : setEdit(e))} className="flex min-h-[62px] min-w-0 flex-1 items-center gap-3 py-2 text-left active:opacity-60">
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[16px] leading-snug tracking-[-0.012em] ${e.kind !== 'food' ? 'font-bold text-soft' : 'font-bold'}`}>
                      {e.kind === 'skipped' ? 'Skipped' : e.kind === 'unknown' ? 'Don’t know' : (e.name ?? 'Food')}
                    </span>
                    {e.fill && <span className="block text-[15px] leading-snug text-soft">{fillWord(e.fill)}</span>}
                    {/* Planned: the numbers go under the name, to leave room for "Ate it". */}
                    {e.planned && <span className="block text-[15px] leading-snug text-soft">planned, {numbers(e)}</span>}
                  </span>
                  {e.kind === 'food' && !e.planned && !e.fill && <span className="max-w-[46%] shrink-0 text-right text-[15px] leading-snug font-semibold text-soft">{numbers(e)}</span>}
                </button>
                {e.planned && !ahead && (
                  <Button
                    kind="fill"
                    className="shrink-0"
                    onClick={async () => {
                      await confirmPlanned(e);
                      lightTap();
                      toast(`${e.name ?? 'Meal'} logged.`, { undo: () => void saveEntry(e) });
                    }}
                  >
                    <Check size={20} strokeWidth={2.4} aria-hidden /> Ate it
                  </Button>
                )}
                {e.fill && (
                  <Button kind="fill" className="shrink-0" onClick={() => setFill(e)}>
                    {e.fill.state === 'ready' ? 'Check' : 'Fill in'}
                  </Button>
                )}
              </div>
            ))}
            {!mine.length && usual && ahead && (
              <p className="py-3 text-[16px] leading-snug font-bold tracking-[-0.012em]">
                {usual.name}
                <span className="block text-[15px] font-bold tracking-normal text-soft">your usual, {numbers(mealNumbers(usual.items))}</span>
              </p>
            )}
            {!mine.length && usual && !ahead && (
              <div className="py-3.5">
                <UsualRow u={usual} day={day} main={a.main} />
              </div>
            )}
            {(mine.length > 0 || !usual || ahead) && (
              <div className="flex items-center justify-between gap-2">
                <button onClick={() => setAdd({ meal: a.id })} aria-label={`${word}, ${a.name}`} className="flex min-h-14 flex-1 items-center gap-2 text-left text-[16px] font-semibold active:opacity-60">
                  <Plus size={20} strokeWidth={2.2} aria-hidden /> {word}
                </button>
                {/* §6.2 several entries combined into one. */}
                {food.length > 1 && (
                  <button
                    onClick={async () => {
                      const one = await combineEntries(food, `${a.name}, ${food.length} items`);
                      if (one) toast(`Combined into one entry. Tap it to rename or save it as a meal.`, { ms: 4000, undo: async () => {
                        await deleteEntry(one.id);
                        await Promise.all(food.map((e) => saveEntry(e)));
                      } });
                    }}
                    className="min-h-14 text-[15px] font-semibold text-soft active:opacity-60"
                  >
                    Combine into one
                  </button>
                )}
              </div>
            )}
          </Section>
        );
      })}

      {isToday && inFridge.length > 0 && (
        // §6.3 every pot with something left, however old: it may be in the freezer.
        <section className="space-y-2.5">
          <Heading right={`for ${mealName(f.anchors, plusMeal).toLowerCase()}`}>Left over</Heading>
          <List>
            {inFridge.map((o) => (
              <div key={o.pot.id} className="flex items-center gap-2">
                <button onClick={() => setPot(o)} className="min-h-16 min-w-0 flex-1 py-2.5 text-left active:opacity-60">
                  <PotLines o={o} day={day} />
                </button>
                <Button kind="fill" className="shrink-0" onClick={() => void logOffer(o, plusMeal, day)}>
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
            {STATUS[f.status]}
            {f.status === 'open' ? `: ${f.missing.map((m) => m.name.toLowerCase()).join(', ')}` : ''}. Only complete days count in averages.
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
        <Tile icon={CookingPot} onClick={() => nav.open('meals')}>
          My meals
        </Tile>
        <Tile icon={ListChecks} onClick={() => nav.open('shopping')}>
          Shopping list
        </Tile>
        <Tile icon={CalendarDays} onClick={() => nav.open('foodWeek')}>
          This week
        </Tile>
        <Tile icon={Clock} onClick={() => nav.open('mealTimes')}>
          Meal times
        </Tile>
      </div>

      {add && <AddSheet day={day} meal={add.meal} scan={add.scan} onClose={() => setAdd(null)} />}
      {scan && (
        <FoodFlow start="scan" code={scan.code} target={{ kind: 'log', day, meal: scan.meal || plusMeal, mealName: mealName(f.anchors, scan.meal || plusMeal), ...(ahead ? { planned: true } : {}) }} onClose={() => setScan(null)} />
      )}
      {pot && (
        <PotSheet
          open={[pot]}
          day={day}
          onClose={() => setPot(null)}
          onLog={async ({ share, from }) => {
            const e = await logFromPot(from!, share, plusMeal, day);
            lightTap();
            toast(`${e.name} logged.`, { undo: () => undoLog(e) });
            setPot(null);
          }}
        />
      )}
      {edit && <EntrySheet entry={edit} anchors={f.anchors} onClose={() => setEdit(null)} />}
      {fill && <FillSheet id={fill.id} mealName={mealName(f.anchors, fill.meal)} onClose={() => setFill(null)} />}
    </Screen>
  );
}
