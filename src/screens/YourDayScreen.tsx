import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Apple, Bell, Dumbbell, GripVertical, Minus, Plus, Scale } from 'lucide-react';
import type { Nav } from '../App';
import { mealIcon } from '../components/DayCards';
import { NumberField, Switch, TextField } from '../components/inputs';
import { Sheet } from '../components/Sheet';
import { toast } from '../components/Toast';
import { Button, Heading, List, RoundButton, Screen, Skeleton, Spot } from '../components/ui';
import { isSnack, reorder, usualFor, withMeal, type Anchor } from '../engine/food';
import { WEIGH } from '../engine/now';
import { ANCHORS_MAX, ANCHORS_MIN, EAT_GAP, SNACK_SHARE } from '../engine/tuning';
import { dayKey } from '../lib/day';
import { newId } from '../lib/db';
import { addSnack, anchors as getAnchors, saveAnchors, usualMeals } from '../lib/food';
import { lightTap } from '../lib/haptics';
import { useLiveQuery } from '../lib/live';
import { laptop } from '../lib/mode';
import { noteAllowed, setNote } from '../lib/note';
import { trainOverview } from '../lib/overview';
import { saveYourDay, yourDay } from '../lib/today';

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * §6.1, §10.1 "Your day": the order Today suggests, which meals I have, what fits in anywhere and
 * when food comes first. No times: Rack goes by what I've done.
 */
export function YourDayScreen({ nav }: { nav: Nav }) {
  const d = useLiveQuery(async () => ({ anchors: await getAnchors(), day: await yourDay(), usuals: await usualMeals(), perWeek: (await trainOverview())?.dots.total }), []);
  // Not in the data: Android's own answer, asked again after the switch.
  const [allowed, setAllowed] = useState(true);
  useEffect(() => void noteAllowed().then(setAllowed), [d?.day.note]);
  const [open, setOpen] = useState<string | null>(null);
  if (!d) return <Screen title="Your day" onBack={nav.back}><Skeleton /></Screen>;
  const { anchors, day } = d;
  const meals = anchors.filter((a) => !isSnack(a));
  const snack = anchors.find(isSnack);
  const ids = meals.map((a) => a.id);
  ids.splice(Math.min(day.weighAfter, ids.length), 0, WEIGH);

  const save = async (next: string[]) => {
    const r = reorder(anchors, next, WEIGH);
    await saveAnchors(r.anchors);
    if (r.weighAfter !== day.weighAfter) await saveYourDay({ weighAfter: r.weighAfter });
  };
  const words = (a: Anchor) => {
    const u = usualFor(d.usuals, a.id, dayKey());
    return u ? `usually ${lower(u.name)}` : a.main ? 'counts for a full day' : 'only if you feel like it';
  };
  const sheet = anchors.find((a) => a.id === open);
  const noteOn = day.note && allowed;

  return (
    <Screen title="Your day" subtitle="Rack goes by what you’ve done, not by the clock. This is the order it suggests." onBack={nav.back}>
      <section className="space-y-1">
        <Order
          ids={ids}
          name={(id) => (id === WEIGH ? 'Weigh-in' : meals.find((a) => a.id === id)!.name)}
          onOrder={save}
          row={(id) => {
            const a = meals.find((x) => x.id === id);
            const inside = (
              <>
                <Spot icon={a ? mealIcon(anchors, id) : Scale} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] leading-[1.3] font-bold tracking-[-0.012em]">{a ? a.name : 'Weigh-in'}</span>
                  <span className="block text-[15px] leading-[1.3] text-soft">{a ? words(a) : 'only before your first meal'}</span>
                </span>
              </>
            );
            const box = 'flex min-h-[66px] min-w-0 flex-1 items-center gap-3 py-2 text-left';
            return a ? (
              <button onClick={() => setOpen(id)} className={`${box} active:opacity-60`}>
                {inside}
              </button>
            ) : (
              <div className={box}>{inside}</div>
            );
          }}
        />
        {meals.length < ANCHORS_MAX && (
          <Button
            kind="quiet"
            className="w-full"
            onClick={async () => {
              const id = newId();
              const last = anchors.map((x) => x.main).lastIndexOf(true);
              await saveAnchors(withMeal(anchors, { id, name: 'Meal', share: SNACK_SHARE, main: false }, Math.max(0, last)));
              setOpen(id);
            }}
          >
            Add a meal
          </Button>
        )}
      </section>

      <section className="space-y-2.5">
        <Heading>Fits in anywhere</Heading>
        <List round>
          <button role="switch" aria-checked={day.workout} onClick={() => (lightTap(), void saveYourDay({ workout: !day.workout }))} className="flex min-h-[66px] w-full items-center gap-3 py-2 text-left active:opacity-60">
            <Spot icon={Dumbbell} />
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] leading-[1.3] font-bold tracking-[-0.012em]">Workout</span>
              <span className="block text-[15px] leading-[1.3] text-soft">{d.perWeek ? `${d.perWeek} a week, on any day` : 'on any day'}</span>
            </span>
            <Switch on={day.workout} />
          </button>
          <div className="flex items-center gap-2">
            <button onClick={() => (snack ? setOpen(snack.id) : void addSnack())} className="flex min-h-[66px] min-w-0 flex-1 items-center gap-3 py-2 text-left active:opacity-60">
              <Spot icon={Apple} />
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] leading-[1.3] font-bold tracking-[-0.012em]">Snack</span>
                <span className="block text-[15px] leading-[1.3] text-soft">when there’s room for one</span>
              </span>
            </button>
            <button
              role="switch"
              aria-checked={!!snack}
              aria-label="Snack"
              onClick={() => (lightTap(), void (snack ? saveAnchors(anchors.filter((a) => !isSnack(a))) : addSnack()))}
              className="flex min-h-12 shrink-0 items-center py-2 active:opacity-60"
            >
              <Switch on={!!snack} />
            </button>
          </div>
        </List>
      </section>

      <section className="space-y-2.5">
        <Heading>After a long gap</Heading>
        <List round>
          <div className="flex min-h-[76px] items-center gap-1.5 py-2">
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] leading-[1.3] font-bold tracking-[-0.012em]">Food comes first</span>
              <span className="block text-[15px] leading-[1.3] text-soft">with no food for</span>
            </span>
            <RoundButton icon={Minus} label="Shorter" disabled={day.gapH <= EAT_GAP.minH} onClick={() => void saveYourDay({ gapH: Math.max(EAT_GAP.minH, day.gapH - 1) })} />
            <span className="min-w-[46px] text-center text-[22px] font-bold tracking-[-0.02em]" aria-live="polite">{day.gapH} h</span>
            <RoundButton icon={Plus} label="Longer" disabled={day.gapH >= EAT_GAP.maxH} onClick={() => void saveYourDay({ gapH: Math.min(EAT_GAP.maxH, day.gapH + 1) })} />
          </div>
          {!laptop && (
            <button
              role="switch"
              aria-checked={noteOn}
              onClick={async () => {
                lightTap();
                const ok = await setNote(!noteOn);
                setAllowed(await noteAllowed());
                if (!ok) toast('Android doesn’t let Rack send notifications. Allow them in Android’s settings for Rack, then switch this on.', 6000);
              }}
              className="flex min-h-[66px] w-full items-center gap-3 py-2 text-left active:opacity-60"
            >
              <Spot icon={Bell} />
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] leading-[1.3] font-bold tracking-[-0.012em]">Also send a quiet note</span>
                <span className="block text-[15px] leading-[1.3] text-soft">{allowed ? 'at most once a day' : 'off, because Rack may not send notifications'}</span>
              </span>
              <Switch on={noteOn} />
            </button>
          )}
        </List>
      </section>

      {sheet && <MealSheet key={sheet.id} a={sheet} anchors={anchors} onClose={() => setOpen(null)} />}
    </Screen>
  );
}

/** One meal: its name, its share of the day and whether a day is full without it. */
function MealSheet({ a, anchors, onClose }: { a: Anchor; anchors: Anchor[]; onClose: () => void }) {
  const change = (x: Partial<Anchor>) => void saveAnchors(anchors.map((y) => (y.id === a.id ? { ...y, ...x } : y)));
  const [name, setName] = useState(a.name);
  const snack = isSnack(a);
  const total = Math.round(anchors.reduce((s, x) => s + x.share, 0) * 100);
  const lastMain = a.main && anchors.filter((x) => x.main).length === 1;
  const need = () => toast('At least one meal has to count for a full day.', 4000);
  const close = () => {
    if (name.trim() && name.trim() !== a.name) change({ name: name.trim() });
    onClose();
  };
  return (
    <Sheet title={a.name} onClose={close}>
      {!snack && <TextField label="Name" value={name} onChange={setName} />}
      <NumberField label="Share" unit="%" decimal={false} value={Math.round(a.share * 100)} onChange={(n) => n !== undefined && change({ share: Math.min(n, 100) / 100 })} />
      <p className="px-1 text-[15px] leading-snug text-soft">
        The share of the day splits your calories and protein over the meals.{total !== 100 ? ` All together they’re ${total} % now, so Rack scales them to 100 %.` : ''}
      </p>
      {!snack && (
        <button role="switch" aria-checked={a.main} onClick={() => (lastMain ? need() : change({ main: !a.main }))} className="flex min-h-[66px] w-full items-center gap-3 px-1 py-2 text-left active:opacity-60">
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] leading-[1.3] font-bold tracking-[-0.012em]">Counts for a full day</span>
            <span className="block text-[15px] leading-[1.3] text-soft">{a.main ? 'a day is complete once it’s logged or skipped' : 'a day is complete without it'}</span>
          </span>
          <Switch on={a.main} />
        </button>
      )}
      <div className="flex gap-2">
        {!snack && anchors.filter((x) => !isSnack(x)).length > ANCHORS_MIN && (
          <Button
            kind="fill"
            className="flex-1"
            onClick={async () => {
              if (lastMain) return need();
              await saveAnchors(anchors.filter((x) => x.id !== a.id));
              toast(`${a.name} removed.`, { undo: () => saveAnchors(anchors) });
              onClose();
            }}
          >
            Remove
          </Button>
        )}
        <Button className="flex-1" onClick={close}>
          Done
        </Button>
      </div>
    </Sheet>
  );
}

/**
 * A list I can put in order: drag a row by its handle. The arrow keys do the same, and for a screen
 * reader there are "Move up" and "Move down".
 */
function Order({ ids, name, row, onOrder }: { ids: string[]; name: (id: string) => string; row: (id: string) => ReactNode; onOrder: (ids: string[]) => Promise<void> }) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number; startY: number; tops: number[]; heights: number[] } | null>(null);
  // Shown right away, until the saved order comes back.
  const [mine, setMine] = useState<{ was: string; now: string[] } | null>(null);
  const list = mine && mine.was === ids.join() ? mine.now : ids;

  const move = (from: number, to: number) => {
    if (to < 0 || to >= list.length || to === from) return;
    const next = list.filter((_, i) => i !== from);
    next.splice(to, 0, list[from]);
    setMine({ was: ids.join(), now: next });
    lightTap();
    void onOrder(next);
  };

  const down = (i: number) => (e: PointerEvent<HTMLButtonElement>) => {
    const rows = [...box.current!.children].filter((c): c is HTMLElement => c instanceof HTMLElement && 'row' in c.dataset);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from: i, to: i, dy: 0, startY: e.clientY, tops: rows.map((r) => r.offsetTop), heights: rows.map((r) => r.offsetHeight) });
  };
  const drags = (e: PointerEvent) => {
    if (!drag) return;
    const { from, tops, heights } = drag;
    const last = tops.length - 1;
    const dy = Math.min(Math.max(e.clientY - drag.startY, tops[0] - tops[from]), tops[last] + heights[last] - tops[from] - heights[from]);
    // The row goes where its middle is.
    const middle = tops[from] + heights[from] / 2 + dy;
    let to = tops.findIndex((t, i) => middle < t + heights[i]);
    if (to < 0) to = last;
    if (to !== drag.to) lightTap();
    setDrag({ ...drag, dy, to });
  };
  const up = () => {
    if (drag) move(drag.from, drag.to);
    setDrag(null);
  };
  const key = (i: number) => (e: KeyboardEvent) => {
    const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!step) return;
    e.preventDefault();
    move(i, i + step);
  };

  return (
    <div ref={box} className="surface rows relative overflow-hidden pr-3 pl-3.5">
      {list.map((id, i) => {
        const on = drag?.from === i;
        const h = drag ? drag.heights[drag.from] : 0;
        const shift = !drag || on ? 0 : i > drag.from && i <= drag.to ? -h : i < drag.from && i >= drag.to ? h : 0;
        return (
          <div
            key={id}
            data-row
            className={`flex items-center gap-1 ${on ? 'relative z-10 bg-card' : ''} ${drag && !on ? 'transition-transform duration-150' : ''}`}
            style={drag ? { transform: `translateY(${on ? drag.dy : shift}px)` } : undefined}
          >
            {row(id)}
            <button tabIndex={-1} className="sr-only" onClick={() => move(i, i - 1)} disabled={i === 0}>
              Move {name(id)} up
            </button>
            <button tabIndex={-1} className="sr-only" onClick={() => move(i, i + 1)} disabled={i === list.length - 1}>
              Move {name(id)} down
            </button>
            <button
              aria-label={`Move ${name(id)}, with the arrow keys or by dragging`}
              onPointerDown={down(i)}
              onPointerMove={drags}
              onPointerUp={up}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={key(i)}
              className="flex h-14 w-12 shrink-0 cursor-grab touch-none items-center justify-center text-soft active:cursor-grabbing"
            >
              <GripVertical size={22} strokeWidth={2} aria-hidden />
            </button>
          </div>
        );
      })}
    </div>
  );
}
