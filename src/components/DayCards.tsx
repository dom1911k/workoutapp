import { useState } from 'react';
import { Apple, Check, ChevronDown, Coffee, Plus, Sandwich, ScanLine, Soup, Utensils, type LucideIcon } from 'lucide-react';
import { BETWEEN, isSnack, loggedMeals, mealNumbers, openMeals, sortSaved, totals, usualFor, type Anchor, type Entry } from '../engine/food';
import { lastAte } from '../engine/now';
import type { DayPicture, Targets } from '../engine/targets';
import { confirmPlanned, deleteEntry, logSaved, logUsual, saveEntry, skipMeal } from '../lib/food';
import { lightTap } from '../lib/haptics';
import { laptop } from '../lib/mode';
import { fmtNum } from '../lib/num';
import { potsFor } from '../lib/pots';
import { Breakfast, Dinner, Plate } from './Drawings';
import { FoodFlow } from './FoodFlow';
import { AddSheet, ChangeSheet, EntrySheet, numbers, type FoodDay } from './FoodSheets';
import { logOffer, offerWord, potFacts } from './PotSheet';
import { leftSentence } from './Targets';
import { toast } from './Toast';
import { Button, Hero, ItemRow, List, QuietRow, RoundButton } from './ui';

/** The icon in front of a meal: a cup for the first one, a bowl for the last, an apple in between. */
export function mealIcon(anchors: Anchor[], id: string): LucideIcon {
  const meals = anchors.filter((a) => !isSnack(a));
  if (id === 'breakfast') return Coffee;
  if (id === BETWEEN || id === 'snack' || anchors.some((a) => a.id === id && isSnack(a))) return Apple;
  if (id === 'dinner') return Soup;
  if (id === 'lunch') return Sandwich;
  return id === meals[0]?.id ? Coffee : id === meals[meals.length - 1]?.id ? Soup : meals.some((a) => a.id === id) ? Sandwich : Utensils;
}

/** The drawing for a usual meal: the bowl of oats for oats, the plate for anything else. */
const mealArt = (name: string) => (/\boat|porridge|muesli|müsli|hafer/i.test(name) ? <Breakfast /> : <Plate />);

/**
 * §6.3 the main meal a pot with something left is offered at: the one on the card, or else the next
 * open one. Never the first meal of the day, and never two at once.
 */
export function leftAt(f: FoodDay, day: string, card?: string): string | undefined {
  if (!potsFor(f.pots, day).length) return undefined;
  const free = openMeals(f.anchors, loggedMeals(f.entries)).filter((a) => a.main && a.id !== f.anchors[0].id && !usualFor(f.usuals, a.id, day) && !f.entries.some((e) => e.planned && e.meal === a.id));
  return (free.find((a) => a.id === card) ?? free[0])?.id;
}

/** What's known about an open meal: planned, my usual, or a pot with something left. */
function offer(f: FoodDay, a: Anchor, day: string, card?: string) {
  const planned = f.entries.filter((e) => e.meal === a.id && e.planned);
  const usual = planned.length ? undefined : usualFor(f.usuals, a.id, day);
  const left = leftAt(f, day, card) === a.id ? potsFor(f.pots, day)[0] : undefined;
  return { planned, usual, left, names: planned.map((e) => e.name ?? 'Meal').join(', ') };
}
type Offer = ReturnType<typeof offer>;

/** One tap on the ✓: what was planned, my usual, or the rest of the pot. */
async function ateIt(o: Offer, a: Anchor, day: string) {
  lightTap();
  if (o.planned.length) {
    for (const e of o.planned) await confirmPlanned(e);
    toast(`${a.name} logged.`, { undo: () => void Promise.all(o.planned.map((e) => saveEntry(e))) });
  } else if (o.usual) {
    const e = await logUsual(o.usual, day);
    toast(`${o.usual.name} logged.`, { undo: () => deleteEntry(e.id) });
  } else if (o.left) await logOffer(o.left, a.id, day);
}

/** "Breakfast was over 4 hours ago, and you’ve trained since." */
export function gapWords(anchors: Anchor[], entries: Entry[], now: number, trainedAt?: number): string {
  const last = lastAte(entries)!;
  const meal = anchors.find((a) => a.id === last.meal && !isSnack(a));
  return `${meal ? `${meal.name} was` : 'You last ate'} over ${Math.floor((now - last.at) / 3_600_000)} hours ago${trainedAt && trainedAt > last.at ? ', and you’ve trained since' : ''}`;
}

/** A food on the big card: one tap logs it. */
function Pick({ name, value, on }: { name: string; value: string; on: () => void }) {
  return (
    <button onClick={on} aria-label={`Ate ${name}`} className="flex min-h-14 w-full items-center gap-2.5 rounded-[28px] bg-fill py-1.5 pr-2 pl-[18px] text-left active:brightness-95">
      <span className="min-w-0 flex-1 text-[16px] leading-tight font-bold">{name}</span>
      <span className="shrink-0 text-[15px] font-semibold text-soft">{value}</span>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-hero" aria-hidden>
        <Check size={20} strokeWidth={2.2} />
      </span>
    </button>
  );
}

/**
 * §10.1, §10.2 the next meal as the big card, on Today and on Eat. What's planned, my usual or a
 * pot with something left has its name on it and one button. Without one: what there's room for,
 * and what I often eat at this meal. After a long gap it says so instead.
 */
export function MealCard({ f, a, day, t, picture, gap, onLater }: {
  f: FoodDay;
  a: Anchor;
  day: string;
  t?: Targets;
  picture?: DayPicture;
  /** Why it leads: "Breakfast was over 4 hours ago". */
  gap?: string;
  onLater?: () => void;
}) {
  const [sheet, setSheet] = useState<'add' | 'scan' | 'change' | 'edit' | null>(null);
  const o = offer(f, a, day, a.id);
  const light = t?.tracking === 'light';
  const name = a.name.toLowerCase();
  // A main meal after it is logged already: more likely forgotten than still to come.
  const passed = f.anchors.slice(f.anchors.indexOf(a) + 1).some((x) => x.main && loggedMeals(f.entries).has(x.id));
  const some = o.planned.length > 0 || !!o.usual || !!o.left;
  const short = (n: { kcal?: number; protein?: number }) => (light ? (n.protein !== undefined ? `${fmtNum(n.protein)} g protein` : '') : n.kcal !== undefined ? `${fmtNum(n.kcal)} kcal` : '');
  const plannedSum = totals(o.planned.map((e) => ({ ...e, planned: false })));

  // §10.1 what there's room for. With only one main meal left it's what's left today.
  const goal = picture?.ahead.find((x) => x.anchor.id === a.id);
  const soFar = totals(f.entries);
  const room =
    light && t
      ? `Protein so far: ${Math.round(soFar.protein)} of ${t.protein} g`
      : !picture || !t
        ? soFar.kcal || soFar.protein
          ? `So far today: ${numbers(soFar)}`
          : undefined
        : !goal || picture.over !== undefined || picture.onTarget || (!picture.comesInLow && openMeals(f.anchors, loggedMeals(f.entries)).filter((x) => x.main).length < 2)
          ? leftSentence(picture, t)
          : `Room for about ${fmtNum(goal.kcal)} kcal and ${goal.protein} g protein`;

  const [title, facts, art] = gap
    ? ['Time to eat something', [gap], <Plate key="art" />]
    : o.planned.length
      ? [o.names, [`Planned for ${name}`, numbers(plannedSum)], <Dinner key="art" />]
      : o.usual
        ? [o.usual.name, [`Your usual ${name}`, numbers(mealNumbers(o.usual.items))], mealArt(o.usual.name)]
        : o.left
          ? [o.left.pot.name, potFacts(o.left, day), <Dinner key="art" />]
          : [isSnack(a) ? 'A snack?' : passed ? `${a.name} is still open` : `What’s for ${name}?`, room ? [room] : [], <Plate key="art" />];

  const picks = [
    ...(gap && some ? [{ key: 'offer', name: o.planned.length ? o.names : o.usual ? o.usual.name : `${o.left!.pot.name}, ${offerWord(o.left!).toLowerCase()}`, value: o.planned.length ? short(plannedSum) : o.usual ? short(mealNumbers(o.usual.items)) : '', on: () => void ateIt(o, a, day) }] : []),
    ...(gap || !some
      ? sortSaved(f.saved, a.id)
          // A dish cooked as a pot asks how much of it first, so it isn't one tap.
          .filter((m) => !m.pot && (m.uses[a.id] ?? 0) > 0)
          .map((m) => ({
            key: m.id,
            name: m.name,
            value: short(mealNumbers(m.items)),
            on: async () => {
              const e = await logSaved(m, a.id, day);
              lightTap();
              toast(`${m.name} logged.`, { undo: () => deleteEntry(e.id) });
            },
          }))
      : []),
  ].slice(0, 2);

  const later = onLater && (['Later', onLater] as const);
  const skip = ['Skip', () => void skipMeal(day, a.id).then((undo) => toast(`${a.name} skipped.`, { undo }))] as const;
  const close = () => setSheet(null);
  return (
    <>
      <Hero title={title} sub={facts.length > 0 && facts.map((x) => <span key={x} className="block">{x}</span>)} art={art}>
        {some && !gap ? (
          <>
            <Button className="w-full" onClick={() => void ateIt(o, a, day)}>
              {o.left ? (
                `Ate ${offerWord(o.left).toLowerCase()}`
              ) : (
                <>
                  <Check size={22} strokeWidth={2.4} aria-hidden /> Ate it
                </>
              )}
            </Button>
            <QuietRow items={[['Change', () => setSheet(o.planned.length === 1 ? 'edit' : o.usual ? 'change' : 'add')], later, skip]} />
          </>
        ) : (
          <>
            {picks.length > 0 && (
              <div className="space-y-2">
                {picks.map(({ key, ...p }) => (
                  <Pick key={key} {...p} />
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => setSheet('add')}>
                {picks.length ? 'Something else' : `Add ${name}`}
              </Button>
              {!laptop && <RoundButton icon={ScanLine} label="Scan a pack" onClick={() => setSheet('scan')} className="!h-15 !w-15 [&>svg]:h-6.5 [&>svg]:w-6.5" />}
            </div>
            <QuietRow items={[later, skip]} />
          </>
        )}
      </Hero>
      {sheet === 'add' && <AddSheet day={day} meal={a.id} eaten onClose={close} />}
      {sheet === 'scan' && <FoodFlow start="scan" target={{ kind: 'log', day, meal: a.id, mealName: a.name }} onClose={close} />}
      {sheet === 'change' && o.usual && <ChangeSheet u={o.usual} day={day} onClose={close} />}
      {sheet === 'edit' && o.planned[0] && <EntrySheet entry={o.planned[0]} anchors={f.anchors} onClose={close} />}
    </>
  );
}

/**
 * An open meal as a row under the big card: ✓ for what's planned, my usual or the leftovers, + for
 * anything else. The row itself makes it the one thing.
 */
export function MealRow({ f, a, day, card, picture, missing, onTap, onAdd }: { f: FoodDay; a: Anchor; day: string; /** The meal on the big card. */ card?: string; picture?: DayPicture; /** On a past day. */ missing?: boolean; onTap: () => void; onAdd: () => void }) {
  const o = offer(f, a, day, card);
  const goal = picture?.ahead.find((x) => x.anchor.id === a.id);
  const last = [...f.anchors].reverse().find((x) => x.main);
  const what = o.planned.length ? o.names : (o.usual?.name ?? (o.left && `${o.left.pot.name}, left over`));
  const detail = missing
    ? `not logged${what ? `: ${what}?` : ''}`
    : (what ?? (goal && goal.kcal > 0 && a !== last ? `${isSnack(a) ? 'room for ' : ''}about ${fmtNum(goal.kcal)} kcal` : isSnack(a) ? 'when there’s room for one' : 'nothing planned yet'));
  return (
    <ItemRow
      icon={mealIcon(f.anchors, a.id)}
      title={a.name}
      detail={detail}
      onClick={onTap}
      action={what ? { icon: Check, label: `Ate ${what}`, on: () => void ateIt(o, a, day) } : { icon: Plus, label: `Add ${a.name.toLowerCase()}`, on: onAdd }}
    />
  );
}

export interface DoneItem {
  key: string;
  at: number;
  icon: LucideIcon;
  title: string;
  detail: string;
  /** In the one line that sums them up: "Weigh-in, breakfast and Upper B". */
  word: string;
  on: () => void;
}

/** What I did today: one line that opens, or the whole list when the day is over. */
export function DoneToday({ items, all, single }: { items: DoneItem[]; all: boolean; single?: string }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  const inOrder = [...items].sort((a, b) => a.at - b.at);
  const words = inOrder.map((i) => i.word);
  const line = items.length === 1 ? (single ?? words[0]) : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
  const list = (
    <List round>
      {inOrder.reverse().map((i) => (
        <ItemRow key={i.key} icon={i.icon} title={i.title} detail={i.detail} onClick={i.on} />
      ))}
    </List>
  );
  if (all)
    return (
      <section className="space-y-2.5">
        <h2 className="px-1 text-[17px] tracking-[-0.015em]">Done</h2>
        {list}
      </section>
    );
  return (
    <section className="space-y-1.5">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-13 w-full items-center gap-2.5 rounded-[26px] py-1.5 pr-4 pl-3 text-left text-[15px] leading-snug font-semibold text-soft active:bg-fill">
        <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-ink text-bg" aria-hidden>
          <Check size={15} strokeWidth={3} />
        </span>
        <span className="min-w-0 flex-1">{line.charAt(0).toUpperCase() + line.slice(1)}</span>
        <ChevronDown size={20} strokeWidth={2} className={`shrink-0 ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && list}
    </section>
  );
}
