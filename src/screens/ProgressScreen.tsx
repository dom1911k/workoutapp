import { useState } from 'react';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { Gear } from '../components/Gear';
import { Seg } from '../components/inputs';
import { LineChart } from '../components/LineChart';
import { Button, KV, Num, Screen, Section, Skeleton } from '../components/ui';
import { useWeight } from '../components/WeighIn';
import { LIBRARY } from '../engine/library';
import { bestRecord, bestOf, currentLevel } from '../engine/strength';
import { trendChange } from '../engine/weight';
import { fmtKg, fmtNum, fmtWeight } from '../lib/num';
import { dayKey, daysBetween } from '../lib/day';
import { expectedWords, PHASE_NAMES, planned, timeline } from '../engine/phases';
import { burnOf } from '../engine/targets';
import type { Body } from '../engine/targets';
import { LEARN } from '../engine/tuning';
import { goalViews, type GoalView } from '../lib/goals';
import { steer, type Steer } from '../lib/phases';
import { learnedBurn, type Learned } from '../lib/review';
import { bodyNow } from '../lib/targets';
import { progressWords } from './GoalsScreen';
import { historyFor, pastRecords } from '../lib/training';
import { dayName } from './HistoryScreen';
import { RANGES, WeightChart, type Range } from './WeightScreen';

const MAIN = LIBRARY.filter((e) => e.main);

/**
 * Draw the old best as a dashed line only when it's close to where the line is: far above, it
 * would squash the line flat. Then it's in the sentence instead.
 */
const near = (old: number, pts: { max: number }[]) => old <= Math.max(...pts.map((p) => p.max)) * 1.15;

/**
 * §10.2 Progress: the weight trend with the phase's band, the main lifts and the way back,
 * goals, the phase timeline and what I burn. Measurements (waist, photos) come in a later version.
 */
export function ProgressScreen({ nav }: { nav: Nav }) {
  const w = useWeight();
  const [range, setRange] = useState<Range>('phase');
  const lifts = useLiveQuery(async () => {
    const out = [];
    for (const e of MAIN) {
      const h = (await historyFor(e.id)).filter((x) => !x.light).sort((a, b) => (a.day < b.day ? -1 : 1));
      const old = bestRecord(await pastRecords(e.id));
      const pts = h.map((x) => ({ day: x.day, max: bestOf(x.sets) })).filter((p): p is { day: string; max: number } => p.max !== undefined);
      if (!pts.length) continue;
      const now = currentLevel(h);
      out.push({ e, pts, old, now, share: old && now ? Math.round((now / old) * 100) : undefined, first: old ? Math.round((pts[0].max / old) * 100) : undefined });
    }
    return out;
  }, []);
  const more = useLiveQuery(async () => {
    const [st, views, learned, body] = await Promise.all([steer(), goalViews(), learnedBurn(), bodyNow()]);
    return { st, views, learned, body: body.body };
  }, []);
  if (!w || !lifts || !more) return <Screen title="Progress" right={<Gear nav={nav} />}><Skeleton /></Screen>;
  const week = trendChange(w.pts, 7);

  return (
    <Screen title="Progress" right={<Gear nav={nav} />}>
      <Section n="01" label="Weight" right={w.collecting ?? (week !== undefined ? `${week > 0 ? '+' : ''}${fmtWeight(week)} kg in 7 days` : undefined)}>
        {!w.all.length ? (
          <p className="text-[16px] leading-snug text-ink-soft">The trend starts with your first weigh-in. It’s on Today every morning until noon.</p>
        ) : (
          <>
            <div className="flex items-baseline gap-3">
              {w.collecting ? (
                <span className="text-[20px] leading-snug">Not enough weigh-ins to say anything about the trend yet.</span>
              ) : (
                <>
                  <span className="text-[56px] leading-none font-medium tracking-[-0.04em]">
                    <Num>{fmtWeight(w.last!.trend)}</Num>
                  </span>
                  <span className="font-mono text-[14px] text-ink-soft">kg trend</span>
                </>
              )}
              <span className="ml-auto shrink-0 font-mono text-[14px] whitespace-nowrap text-ink-soft">
                {w.last!.day === dayKey() ? 'today' : dayName(w.last!.day).replace(/^\w+ /, '')} {fmtWeight(w.last!.kg)}
              </span>
            </div>
            {w.pts.length >= 2 && (
              <>
                <Seg options={RANGES} value={range} onChange={setRange} />
                <WeightChart range={range} />
              </>
            )}
            <Button kind="outline" className="w-full" onClick={() => nav.open('weight')}>
              All weigh-ins
            </Button>
          </>
        )}
      </Section>

      <Section n="02" label="Main lifts" right="estimated max">
        {!lifts.length && (
          <p className="text-[16px] leading-snug text-ink-soft">Each main lift gets a line here after its first session. Your old records show as a dashed line.</p>
        )}
        {lifts.map(({ e, pts, old, now, share, first }) => (
          <div key={e.id} className="space-y-1 border-t border-rule pt-3 first:border-t-0 first:pt-0">
            <div className="flex items-baseline gap-2">
              <span className="flex-1 text-[18px] font-medium">{e.name}</span>
              {now !== undefined && <span className="font-mono text-[14px]">now ~{fmtKg(Math.round(now))} kg</span>}
            </div>
            {share !== undefined && (
              <p className="text-[14.5px] text-ink-soft">
                {share}% of your old best{old && !near(old, pts) ? ` (~${Math.round(old)} kg)` : ''}
                {first !== undefined && first !== share ? `, from ${first}% on ${dayName(pts[0].day)}` : ''}.
              </p>
            )}
            {pts.length >= 2 ? (
              <LineChart
                height={130}
                unit="kg"
                step={5}
                points={pts.map((p) => ({ day: p.day, y: Math.round(p.max * 10) / 10, label: `${dayName(p.day)} · estimated max ${fmtKg(Math.round(p.max))} kg` }))}
                reference={old && near(old, pts) ? { y: Math.round(old), label: `old best ~${Math.round(old)}` } : undefined}
              />
            ) : (
              <p className="text-[14px] text-ink-soft">One session so far: the line starts with the second.</p>
            )}
          </div>
        ))}
        <Button kind="quiet" className="w-full" onClick={() => nav.open('records')}>
          Earlier records
        </Button>
      </Section>

      <GoalsPart views={more.views} nav={nav} />
      <PhasePart st={more.st} nav={nav} kg={w.last?.trend} />
      <BurnPart learned={more.learned} body={more.body} />
    </Screen>
  );
}

function GoalsPart({ views, nav }: { views: GoalView[]; nav: Nav }) {
  const act = views.filter((v) => v.goal.role !== 'parked' && !v.goal.reached);
  return (
    <Section n="03" label="Goals" right={`${act.length} of 3`}>
      {!act.length && <p className="text-[15px] text-ink-soft">No active goals.</p>}
      <div>
        {act.map((v) => (
          <div key={v.goal.id} className="border-t border-rule py-2.5 first:border-t-0 first:pt-0">
            <p className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 text-[17px] font-medium">{v.name}</span>
              <span className="label shrink-0 text-[11px] text-ink-soft">{v.goal.main ? 'Main · Push' : v.goal.role === 'hold' ? 'Hold' : 'Push'}</span>
            </p>
            <p className="text-[14.5px] leading-snug text-ink-soft">{progressWords(v.goal, v.progress)}</p>
          </div>
        ))}
      </div>
      <Button kind="outline" className="w-full" onClick={() => nav.open('goals')}>
        Goals
      </Button>
    </Section>
  );
}

const MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const date = (d: string) => MONTH.format(new Date(`${d}T12:00`));

/** §10.2 the phase timeline: now, then what came before, newest first. */
function PhasePart({ st, nav, kg }: { st: Steer; nav: Nav; kg?: number }) {
  const n = st.now;
  const past = timeline(st.phases)
    .filter((p) => p.id !== n?.phase.id)
    .reverse()
    .slice(0, 4);
  const next = planned(st.phases)[0];
  return (
    <Section n="04" label="Phase">
      {n && (
        <div>
          <p className="text-[20px] leading-snug font-medium tracking-[-0.01em]">{st.label}</p>
          <p className="text-[14.5px] leading-snug text-ink-soft">
            {n.phase.type === 'reentry' ? 'Weight isn’t judged in Re-entry.' : `Expected: ${expectedWords(n.phase.type, kg)}.`}
            {next ? ` Then ${PHASE_NAMES[next.type]}${next.weeks ? `, ${next.weeks} weeks` : ''}.` : ''}
          </p>
        </div>
      )}
      {past.length > 0 && (
        <div>
          {past.map((p) => (
            <KV key={p.id} k={date(p.start!)}>
              {PHASE_NAMES[p.type]}
              <span className="text-ink-soft"> · {p.end ? `${Math.max(1, Math.round(daysBetween(p.start!, p.end) / 7))} wk` : 'running'}</span>
            </KV>
          ))}
        </div>
      )}
      <Button kind="outline" className="w-full" onClick={() => nav.open('phase')}>
        Phase and plan
      </Button>
    </Section>
  );
}

/** §7 what I burn, learned from my own numbers once a week. It reaches the target only through the review. */
function BurnPart({ learned, body }: { learned: Learned | null; body?: Body }) {
  const formula = body ? Math.round(burnOf(body) / 10) * 10 : undefined;
  const r = learned?.result;
  return (
    <Section n="05" label="What you burn" right="kcal a day">
      {learned?.value !== undefined ? (
        <div className="flex items-baseline gap-3">
          <span className="text-[40px] leading-none font-medium tracking-[-0.03em]">
            <Num>{fmtNum(learned.value)}</Num>
          </span>
          <span className="font-mono text-[14px] text-ink-soft">learned</span>
          {formula !== undefined && <span className="ml-auto font-mono text-[14px] text-ink-soft">formula {fmtNum(formula)}</span>}
        </div>
      ) : (
        <p className="text-[16px] leading-snug">
          Not learned yet{formula !== undefined ? <>. Until then the formula: about {fmtNum(formula)}</> : ''}.
        </p>
      )}
      {r?.updated && (
        <p className="text-[14.5px] leading-snug text-ink-soft">
          From {r.days} days ({date(r.from)} to {date(r.to)}): you ate about {fmtNum(r.avgKcal)} kcal on {r.complete} complete days, and {r.weighIns} weigh-ins say{' '}
          {Math.abs(r.slope) < 0.05 ? 'your weight held' : `${fmtWeight(Math.abs(r.slope))} kg ${r.slope < 0 ? 'less' : 'more'} a week`}. That points to {fmtNum(r.learned)}; it moves halfway, at most 150 at a time.
        </p>
      )}
      {r && !r.updated && <p className="text-[14.5px] leading-snug text-ink-soft">{r.reason}</p>}
      {!r && <p className="text-[14.5px] leading-snug text-ink-soft">Worked out once a week from complete days and your weigh-ins. It needs at least {LEARN.minDays} days.</p>}
      <p className="text-[14px] leading-snug text-ink-soft">It only changes your calorie target through the weekly review.</p>
    </Section>
  );
}
