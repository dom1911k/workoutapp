import { useEffect, useState } from 'react';
import { useLiveQuery } from '../lib/live';
import type { Anchor, Entry } from '../engine/food';
import { dayPicture, type DayPicture, type Targets } from '../engine/targets';
import { dayKey } from '../lib/day';
import { db } from '../lib/db';
import { ChevronDown } from 'lucide-react';
import { fmtNum } from '../lib/num';
import { bodyNow, ensureDayTargets, targetsFor, type DayRow } from '../lib/targets';

/**
 * The day's targets, live. Today gets its copy taken the first time it's looked at (§11). A day
 * ahead shows what its phase would give it now; nothing is saved, since that may still change.
 */
export function useDayTargets(day: string): { t?: Targets; missing: string[] } | undefined {
  useEffect(() => {
    if (day === dayKey()) void ensureDayTargets(day);
  }, [day]);
  return useLiveQuery(async () => {
    const row = (await db.days.get(day)) as DayRow | undefined;
    if (row?.targets) return { t: row.targets, missing: [] };
    if (day > dayKey()) return { t: await targetsFor(day), missing: [] };
    return { missing: (await bodyNow()).missing };
  }, [day]);
}

const hhmm = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export const kcalText = (n: number) => `${fmtNum(n)} kcal`;

/** Calories and protein as two big numbers side by side (they don't fit on one line as a sentence). */
export function KcalProtein({ kcal, protein }: { kcal: number; protein: number }) {
  return (
    <p className="flex flex-wrap items-baseline justify-between gap-x-4 text-[23px] leading-tight font-bold tracking-[-0.028em]">
      <span>{kcalText(kcal)}</span>
      <span>{Math.round(protein)} g protein</span>
    </p>
  );
}

/** A sentence with its numbers in bold: "Left today: about **990 kcal** and **55 g protein**." */
export function Sentence({ children }: { children: string }) {
  return (
    <p className="text-[23px] leading-[1.34] font-semibold tracking-[-0.028em] text-pretty text-soft">
      {children.split(/(\d[\d,.]*(?: (?:kcal|kg|g protein|g))?)/).map((x, i) => (i % 2 ? <b key={i} className="whitespace-nowrap text-ink">{x.replace(/[.,]$/, '')}{/[.,]$/.test(x) ? <span className="font-semibold text-soft">{x.slice(-1)}</span> : ''}</b> : x))}
    </p>
  );
}

/**
 * One bar: what's eaten (green), what's planned (apricot), and for calories the band of the
 * target as two marks. The line above it says the same in words.
 */
function Bar({ label, value, of, eaten, planned, band, max }: { label: string; value: string; of: string; eaten: number; planned: number; band?: [number, number]; max: number }) {
  const pc = (n: number) => `${Math.max(0, Math.min(100, (n / max) * 100))}%`;
  return (
    <span className="block space-y-[7px]">
      <span className="flex items-baseline justify-between gap-3 text-[15px] font-semibold">
        <span>{label}</span>
        <span className="text-soft">
          <b className="text-ink">{value}</b> of {of}
        </span>
      </span>
      <span className="relative block py-1" aria-hidden>
        <span className="relative block h-3.5 overflow-hidden rounded-full bg-fill">
          <span className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: pc(eaten + planned) }} />
          {eaten > 0 && <span className="absolute inset-y-0 left-0 rounded-full bg-bar shadow-[2px_0_0_var(--color-bg)]" style={{ width: pc(eaten) }} />}
        </span>
        {band?.map((x) => <span key={x} className="absolute inset-y-0 w-[3px] -translate-x-1/2 rounded-full bg-ink shadow-[0_0_0_2px_var(--color-bg)]" style={{ left: pc(x) }} />)}
      </span>
    </span>
  );
}

/** "Lunch: around 810 kcal, 43 g protein." */
export const mealTargetText = (a: DayPicture['ahead'][number]) => `${a.anchor.name}: around ${kcalText(a.kcal)}, ${a.protein} g protein${a.bigger ? ' (a bit more today)' : ''}.`;

/** What's left today, in one sentence (§10.1 evening). */
export function leftSentence(p: DayPicture, t: Targets): string {
  if (p.over !== undefined) return `Around ${fmtNum(p.over)} over today. Nothing to do.`;
  if (p.onTarget) return p.eaten.protein >= t.protein ? 'On target today, protein too.' : `On target. Protein: ${Math.max(0, Math.round(t.protein - p.eaten.protein))} g to go.`;
  if (p.comesInLow) return 'Today will come in a bit low. Normal breakfast tomorrow.';
  const planned = p.planned.kcal ? ` (with what’s planned)` : '';
  return `Left today${planned}: about ${kcalText(p.left.kcal)} and ${p.left.protein} g protein.`;
}

/**
 * §6.1, §6.5 the top of the Eat screen: eaten against the band, the next meal's target and
 * what's left. Only calories and protein up front; carbs and fat one tap away.
 */
export function DayTargets({ t, anchors, entries, isToday, ahead }: {
  t: Targets;
  anchors: Anchor[];
  entries: Entry[];
  isToday: boolean;
  /** §6.2 a day I'm planning: how the plan adds up, nothing is eaten yet. */
  ahead?: boolean;
}) {
  const [more, setMore] = useState(false);
  const p = dayPicture(t, anchors, entries, isToday ? hhmm() : '23:59');
  const food = entries.filter((e) => e.kind === 'food' && !e.planned);
  const carbs = food.reduce((s, e) => s + (e.carbs ?? 0), 0);
  const fat = food.reduce((s, e) => s + (e.fat ?? 0), 0);
  const unknownMacros = food.some((e) => e.carbs === undefined || e.fat === undefined);
  const next = isToday ? p.ahead[0] : undefined;
  const shown = ahead ? p.planned : p.eaten;
  const sentence = ahead
    ? p.over !== undefined
      ? `The plan is around ${fmtNum(p.over)} over the target.`
      : p.onTarget
        ? 'The plan is on target.'
        : `Not planned yet: about ${kcalText(p.left.kcal)} and ${p.left.protein} g protein.`
    : isToday
      ? leftSentence(p, t)
      : p.onTarget
        ? 'On target.'
        : p.over !== undefined
          ? `Around ${fmtNum(p.over)} over.`
          : `${fmtNum(Math.max(0, t.kcal - Math.round(p.eaten.kcal)))} kcal under the target.`;
  // §2 Light tracking: meals eaten and protein only, no calories shown. Off: weigh-ins only.
  if (t.tracking === 'off') return <p className="px-1 text-[16px] leading-snug text-soft">Tracking is off in this phase: weigh-ins only. Logging food is still fine.</p>;
  if (t.tracking === 'light')
    return (
      <div className="space-y-1.5">
        <Bar label="Protein" value={`${Math.round(shown.protein)} g`} of={`${t.protein} g`} eaten={p.eaten.protein} planned={p.planned.protein} max={Math.max(t.protein, p.eaten.protein + p.planned.protein)} />
        <p className="text-[15px] leading-snug text-soft">Light tracking: meals and protein only.</p>
      </div>
    );
  const bars = (
    <span className="block space-y-2">
      <Bar label="Calories" value={fmtNum(Math.round(shown.kcal))} of={fmtNum(t.kcal)} eaten={p.eaten.kcal} planned={p.planned.kcal} band={[t.low, t.high]} max={Math.max(t.high, p.eaten.kcal + p.planned.kcal) * 1.04} />
      <Bar label="Protein" value={`${Math.round(shown.protein)} g`} of={`${t.protein} g`} eaten={p.eaten.protein} planned={p.planned.protein} max={Math.max(t.protein, p.eaten.protein + p.planned.protein)} />
    </span>
  );
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Sentence>{sentence}</Sentence>
        {next && !p.comesInLow && <p className="text-[16px] leading-snug text-soft">{mealTargetText(next)}</p>}
      </div>
      {ahead ? (
        bars
      ) : (
        // Carbs and fat open with a tap on the bars.
        <button onClick={() => setMore(!more)} aria-expanded={more} aria-label="Carbs and fat" className="block w-full text-left active:opacity-80">
          {bars}
          <span className="mt-1 flex items-center justify-end gap-1 text-[15px] text-soft">
            Carbs and fat <ChevronDown size={18} strokeWidth={2} className={more ? 'rotate-180' : ''} aria-hidden />
          </span>
        </button>
      )}
      {more && (
        <p className="!mt-1 text-[15px] leading-relaxed text-soft">
          Carbs {Math.round(carbs)} g of about {t.carbs} g. Fat {Math.round(fat)} g, at least {t.fat} g.
          {unknownMacros ? ' Some entries have only calories and protein.' : ''}
          <br />
          The two marks: {fmtNum(t.low)}–{fmtNum(t.high)} kcal is on target{t.mode === 'cut' ? ' in this Cut' : ''}.
        </p>
      )}
    </div>
  );
}
