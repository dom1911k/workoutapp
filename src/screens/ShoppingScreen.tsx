import { useState } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import type { Nav } from '../App';
import { Seg } from '../components/inputs';
import { Sheet } from '../components/Sheet';
import { toast } from '../components/Toast';
import { Button, Empty, Screen, Section, Skeleton } from '../components/ui';
import { freshPlan, lastDay, needText, tick, type ShoppingPlan } from '../engine/shopping';
import { SHOPPING } from '../engine/tuning';
import { dayKey } from '../lib/day';
import { lightTap } from '../lib/haptics';
import { useLiveQuery } from '../lib/live';
import { saveShopping, shopping } from '../lib/shopping';
import { dayName } from './HistoryScreen';

type Data = Awaited<ReturnType<typeof shopping>>;

/** "Your usual breakfast on 5 days, Tofu stir-fry, and what's planned for today." */
function forWhat(d: Data): string {
  const { plan } = d;
  const usual = d.usuals.filter((u) => !plan.off.includes(u.id) && d.times.get(u.id)).map((u) => `${u.name} ${d.times.get(u.id)} ×`);
  const cook = d.meals.filter((m) => plan.cook[m.id]).map((m) => `${m.name}${plan.cook[m.id] > 1 ? ` ${plan.cook[m.id]} ×` : ''}`);
  const planned = d.planned.map((e) => `${e.name ?? 'a meal'}, planned`);
  return [...usual, ...cook, ...planned].join(' · ');
}

/** §6.3 what to buy for the week: from my usual meals, dishes I pick, and planned meals. */
export function ShoppingScreen({ nav }: { nav: Nav }) {
  const d = useLiveQuery(() => shopping(), []);
  const [choose, setChoose] = useState(false);
  if (!d) return <Screen title="Shopping list" onBack={nav.back}><Skeleton /></Screen>;
  const { plan, list } = d;
  const change = (p: ShoppingPlan) => void saveShopping(p);
  const open = list.filter((x) => !x.got).length;
  const what = forWhat(d);
  return (
    <Screen title="Shopping list" meta={`${dayName(plan.from)} to ${dayName(lastDay(plan))}`} onBack={nav.back}>
      <Section label="For">
        <p className="text-[16px] leading-snug">{what || 'Nothing picked yet.'}</p>
        <Button kind={list.length ? 'outline' : 'primary'} className="w-full" onClick={() => setChoose(true)}>
          {list.length ? 'Change' : 'Pick meals'}
        </Button>
      </Section>
      {list.length ? (
        <Section label="To buy" right={open ? `${open} of ${list.length} left` : 'all ticked'}>
          <ul>
            {list.map((x) => (
              <li key={x.key} className="border-t border-rule first:border-t-0">
                <button
                  role="checkbox"
                  aria-checked={x.got}
                  onClick={() => {
                    lightTap();
                    change(tick(plan, x));
                  }}
                  className="flex min-h-13 w-full items-center gap-3 py-2 text-left active:bg-fill"
                >
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center border-[1.5px] border-ink ${x.got ? 'bg-ink text-bg' : ''}`} aria-hidden>
                    {x.got && <Check size={18} strokeWidth={2.6} />}
                  </span>
                  <span className={`min-w-0 flex-1 ${x.got ? 'text-ink-soft line-through' : ''}`}>
                    <span className="block text-[17px] leading-snug">{x.name}</span>
                    <span className="block font-mono text-[13.5px] text-ink-soft">{needText(x)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="text-[14px] leading-snug text-ink-soft">Rack doesn’t know what’s in your cupboard: tick what you already have.</p>
          {(Object.keys(plan.got).length > 0 || Object.values(plan.cook).some((n) => n > 0)) && (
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
        </Empty>
      )}
      {choose && <ChooseSheet d={d} onChange={change} onClose={() => setChoose(false)} />}
    </Screen>
  );
}

function ChooseSheet({ d, onChange, onClose }: { d: Data; onChange: (p: ShoppingPlan) => void; onClose: () => void }) {
  const { plan } = d;
  const usuals = d.usuals.filter((u) => d.times.get(u.id));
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
      {d.planned.length > 0 && <p className="text-[14px] leading-snug text-ink-soft">What’s planned for later today counts too: {d.planned.map((e) => e.name ?? 'a meal').join(', ')}.</p>}
      <Button kind="solid" className="w-full" onClick={onClose}>
        Show the list
      </Button>
    </Sheet>
  );
}
