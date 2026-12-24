import { useState } from 'react';
import { Check, ClipboardCopy, Minus, Plus, X } from 'lucide-react';
import type { Nav } from '../App';
import { Seg, TextField } from '../components/inputs';
import { Sheet } from '../components/Sheet';
import { toast } from '../components/Toast';
import { Button, Empty, Screen, Section, Skeleton } from '../components/ui';
import { addOwn, dropOwn, freshPlan, lastDay, listText, needText, tick, tickOwn, touched, type ShoppingPlan } from '../engine/shopping';
import { SHOPPING } from '../engine/tuning';
import { copyText } from '../lib/claudeApp';
import { dayKey } from '../lib/day';
import { newId } from '../lib/db';
import { lightTap } from '../lib/haptics';
import { useLiveQuery } from '../lib/live';
import { saveShopping, shopping } from '../lib/shopping';
import { dayName } from './HistoryScreen';

type Data = Awaited<ReturnType<typeof shopping>>;

const SHORT = new Intl.DateTimeFormat('en-GB', { weekday: 'short' });
/** "today", "Fri" */
const onDay = (day: string) => (day === dayKey() ? 'today' : SHORT.format(new Date(`${day}T12:00`)));

/** "Usual breakfast 5 ×, Tofu stir-fry (Fri)." */
function forWhat(d: Data): string {
  const { plan } = d;
  const usual = d.usuals.filter((u) => !plan.off.includes(u.id) && d.times.get(u.id)).map((u) => `${u.name} ${d.times.get(u.id)} ×`);
  const cook = d.meals.filter((m) => plan.cook[m.id]).map((m) => `${m.name}${plan.cook[m.id] > 1 ? ` ${plan.cook[m.id]} ×` : ''}`);
  return [...usual, ...cook, ...d.planned.map((e) => `${e.name} (${onDay(e.day)})`)].join(' · ');
}

/** §6.3 what to buy for the week: from my usual meals, dishes I pick, and planned meals. */
export function ShoppingScreen({ nav }: { nav: Nav }) {
  const d = useLiveQuery(() => shopping(), []);
  const [choose, setChoose] = useState(false);
  const [name, setName] = useState('');
  if (!d) return <Screen title="Shopping list" onBack={nav.back}><Skeleton /></Screen>;
  const { plan, list } = d;
  const change = (p: ShoppingPlan) => void saveShopping(p);
  const own = plan.own ?? [];
  const all = list.length + own.length;
  const open = [...list, ...own].filter((x) => !x.got).length;
  const add = () => {
    change(addOwn(plan, name, newId()));
    setName('');
  };
  const what = forWhat(d);
  return (
    <Screen title="Shopping list" meta={`${dayName(plan.from)} to ${dayName(lastDay(plan))}`} onBack={nav.back}>
      <Section label="For">
        <p className="text-[16px] leading-snug">{what || 'Nothing picked yet.'}</p>
        <Button kind={list.length ? 'outline' : 'primary'} className="w-full" onClick={() => setChoose(true)}>
          {list.length ? 'Change' : 'Pick meals'}
        </Button>
      </Section>
      {all ? (
        <Section label="To buy" right={open ? `${open} of ${all} left` : 'all ticked'}>
          <ul>
            {list.map((x) => (
              <li key={x.key} className="border-t border-rule first:border-t-0">
                <Line name={x.name} detail={needText(x)} got={x.got} onTick={() => change(tick(plan, x))} />
              </li>
            ))}
            {own.map((o) => (
              <li key={o.id} className="flex border-t border-rule first:border-t-0">
                <Line name={o.name} got={o.got} onTick={() => change(tickOwn(plan, o.id))} />
                <button
                  aria-label={`Take out ${o.name}`}
                  onClick={() => {
                    change(dropOwn(plan, o.id));
                    toast(`${o.name} taken out.`, { undo: () => saveShopping(plan) });
                  }}
                  className="flex w-12 shrink-0 items-center justify-center text-ink-soft active:bg-fill"
                >
                  <X size={18} strokeWidth={1.8} />
                </button>
              </li>
            ))}
          </ul>
          <OwnField name={name} onChange={setName} onAdd={add} />
          {list.length > 0 && <p className="text-[14px] leading-snug text-ink-soft">Rack doesn’t know what’s in your cupboard: tick what you already have.</p>}
          {open > 0 && (
            <Button kind="outline" className="w-full" onClick={async () => toast((await copyText(listText(list, own), 'Shopping list')) ? 'Copied: paste it into a message.' : 'Copying didn’t work.')}>
              <ClipboardCopy size={18} strokeWidth={1.8} /> Copy what’s left
            </Button>
          )}
          {touched(plan) && (
            <Button
              kind="quiet"
              className="w-full"
              onClick={() => {
                change(freshPlan(dayKey(), plan));
                toast('New list.', { undo: () => saveShopping(plan) });
              }}
            >
              Start a new list
            </Button>
          )}
        </Section>
      ) : (
        <Empty label="To buy" title="What to buy for the week">
          <p>Your usual meals and the dishes you want to cook, added up. {d.usuals.length || d.meals.length ? '' : 'Set a usual meal or save a dish under My meals first.'}</p>
          <OwnField name={name} onChange={setName} onAdd={add} />
        </Empty>
      )}
      {choose && <ChooseSheet d={d} onChange={change} onClose={() => setChoose(false)} />}
    </Screen>
  );
}

/** One line to tick, with 48 dp and more to tap. */
function Line({ name, detail, got, onTick }: { name: string; detail?: string; got: boolean; onTick: () => void }) {
  return (
    <button
      role="checkbox"
      aria-checked={got}
      onClick={() => {
        lightTap();
        onTick();
      }}
      className="flex min-h-13 w-full min-w-0 flex-1 items-center gap-3 py-2 text-left active:bg-fill"
    >
      <span className={`flex h-7 w-7 shrink-0 items-center justify-center border-[1.5px] border-ink ${got ? 'bg-ink text-bg' : ''}`} aria-hidden>
        {got && <Check size={18} strokeWidth={2.6} />}
      </span>
      <span className={`min-w-0 flex-1 ${got ? 'text-ink-soft line-through' : ''}`}>
        <span className="block text-[17px] leading-snug">{name}</span>
        {detail && <span className="block font-mono text-[13.5px] text-ink-soft">{detail}</span>}
      </span>
    </button>
  );
}

/** Anything that isn't in a meal: coffee, kitchen roll. Enter adds it, ready for the next one. */
function OwnField({ name, onChange, onAdd }: { name: string; onChange: (s: string) => void; onAdd: () => void }) {
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onAdd();
      }}
    >
      <div className="min-w-0 flex-1">
        <TextField label="Something else" placeholder="Coffee, kitchen roll …" value={name} onChange={onChange} />
      </div>
      <Button kind="outline" disabled={!name.trim()}>
        Add
      </Button>
    </form>
  );
}

function ChooseSheet({ d, onChange, onClose }: { d: Data; onChange: (p: ShoppingPlan) => void; onClose: () => void }) {
  const { plan } = d;
  const usuals = d.usuals.filter((u) => d.times.get(u.id));
  const other = d.planned.filter((e) => !d.meals.some((m) => m.id === e.mealId));
  const cook = (id: string, n: number) => onChange({ ...plan, cook: { ...plan.cook, [id]: Math.max(0, n) } });
  return (
    <Sheet title="What for?" onClose={onClose}>
      <div className="space-y-2">
        <div className="label">Days, from {plan.from === freshPlan(dayKey()).from ? 'tomorrow' : dayName(plan.from)}</div>
        <Seg options={SHOPPING.days.map((n) => ({ value: n as number, label: `${n} days` }))} value={plan.days} onChange={(days) => onChange({ ...plan, days })} />
      </div>
      {usuals.length > 0 && (
        <div>
          <div className="label pb-1">Usual meals</div>
          {usuals.map((u) => {
            const on = !plan.off.includes(u.id);
            return (
              <button key={u.id} role="checkbox" aria-checked={on} onClick={() => onChange({ ...plan, off: on ? [...plan.off, u.id] : plan.off.filter((x) => x !== u.id) })} className="flex min-h-13 w-full items-center gap-3 border-t border-rule py-2 text-left active:bg-fill">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center border-[1.5px] border-ink ${on ? 'bg-ink text-bg' : ''}`} aria-hidden>
                  {on && <Check size={18} strokeWidth={2.6} />}
                </span>
                <span className="min-w-0 flex-1 text-[17px] leading-snug">{u.name}</span>
                <span className="font-mono text-[14px] text-ink-soft">{d.times.get(u.id)} ×</span>
              </button>
            );
          })}
        </div>
      )}
      <div>
        <div className="label pb-1">Dishes to make</div>
        {!d.meals.length && <p className="text-[15px] text-ink-soft">No saved meals yet. Build them under My meals.</p>}
        {d.meals.map((m) => {
          const n = plan.cook[m.id] ?? 0;
          return (
            <div key={m.id} className="flex items-center gap-1 border-t border-rule">
              <span className="min-w-0 flex-1 py-2 text-[17px] leading-snug">
                {m.name}
                {m.pot && <span className="block font-mono text-[13px] text-ink-soft">whole pot{m.pot.servings ? ` for ${m.pot.servings}` : ''}</span>}
                {/* Planned under Eat: it's on the list already, so + would be a second pot. */}
                {d.planned.some((e) => e.mealId === m.id) && <span className="block font-mono text-[13px] text-ink-soft">planned {d.planned.filter((e) => e.mealId === m.id).map((e) => onDay(e.day)).join(', ')}, on the list</span>}
              </span>
              <button aria-label={`${m.name}, one less`} disabled={!n} onClick={() => cook(m.id, n - 1)} className="flex h-13 w-12 items-center justify-center active:bg-fill disabled:opacity-25">
                <Minus size={20} strokeWidth={2} />
              </button>
              <span className={`w-6 text-center font-mono text-[18px] ${n ? 'font-semibold' : 'text-ink-soft'}`}>{n}</span>
              <button aria-label={`${m.name}, one more`} onClick={() => cook(m.id, n + 1)} className="flex h-13 w-12 items-center justify-center active:bg-fill">
                <Plus size={20} strokeWidth={2} />
              </button>
            </div>
          );
        })}
      </div>
      {!d.planned.length && <p className="text-[14px] leading-snug text-ink-soft">Dishes you plan under Eat, with the arrow to the next days, get on the list by themselves.</p>}
      {other.length > 0 && <p className="text-[14px] leading-snug text-ink-soft">Planned and on the list too: {other.map((e) => `${e.name} (${onDay(e.day)})`).join(', ')}.</p>}
      <Button kind="solid" className="w-full" onClick={onClose}>
        Show the list
      </Button>
    </Sheet>
  );
}
