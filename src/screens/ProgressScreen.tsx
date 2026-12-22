import { useState } from 'react';
import { laptop } from '../lib/mode';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { Gear } from '../components/Gear';
import { Seg } from '../components/inputs';
import { LineChart } from '../components/LineChart';
import { Button, KV, Num, Screen, Section, Skeleton } from '../components/ui';
import { useWeight } from '../components/WeighIn';
import { LIBRARY } from '../engine/library';
import { timelineRows, wayBack, wayBackLine, wordCount } from '../engine/lookback';
import { trendChange, type TrendPoint } from '../engine/weight';
import { fmtKg, fmtNum, fmtWeight } from '../lib/num';
import { dayKey } from '../lib/day';
import { expectedWords, PHASE_NAMES, planned } from '../engine/phases';
import { burnOf } from '../engine/targets';
import type { Body } from '../engine/targets';
import { LEARN } from '../engine/tuning';
import { goalViews, progressWords, type GoalView } from '../lib/goals';
import { steer, type Steer } from '../lib/phases';
import { learnedBurn, type Learned } from '../lib/review';
import { bodyNow } from '../lib/targets';
import { historyFor, pastRecords } from '../lib/training';
import { dayName } from './HistoryScreen';
import { RANGES, rangeFrom, WeightChart, type Range } from './WeightScreen';
import { dayShort, dueWords, lastWaistLine, PhotosSheet, WaistSheet } from './LookBackScreens';
import { measureDue, measures, summaryNow, type Measure } from '../lib/lookback';
import { copyText, sendToClaude } from '../lib/claudeApp';
import { ClipboardCopy } from 'lucide-react';

const MAIN = LIBRARY.filter((e) => e.main);

/**
 * Draw the old best as a dashed line only when it's close to where the line is: far above, it
 * would squash the line flat. Then it's in the sentence instead.
 */
const near = (old: number, pts: { max: number }[]) => old <= Math.max(...pts.map((p) => p.max)) * 1.15;

/**
 * §10.2 Progress: weight trend, main lifts and the way back, goals, the phase timeline,
 * measurements, what I burn, and the summary for Claude. One range for every chart: the current
 * phase by default, 3 months, 1 year or all.
 */
export function ProgressScreen({ nav }: { nav: Nav }) {
  const w = useWeight();
  const [range, setRange] = useState<Range>('phase');
  const today = dayKey();
  const lifts = useLiveQuery(async () => {
    const out = [];
    for (const e of MAIN) {
      const [history, old] = await Promise.all([historyFor(e.id), pastRecords(e.id)]);
      const wb = wayBack(history, old);
      if (!wb.points.length) continue;
      out.push({ e, wb, line: wayBackLine(e.name, wb, today) });
    }
    return out;
  }, [today]);
  const more = useLiveQuery(async () => {
    const [st, views, learned, body, waist, photos, due] = await Promise.all([steer(), goalViews(), learnedBurn(), bodyNow(), measures('waist'), measures('front'), measureDue()]);
    return { st, views, learned, body: body.body, waist, photos, due };
  }, []);
  if (!w || !lifts || !more) return <Screen title="Progress" right={<Gear nav={nav} />}><Skeleton /></Screen>;
  const week = trendChange(w.pts, 7);
  const from = rangeFrom(range, more.st.now?.phase.start, today);
  const charts = w.pts.length >= 2 || lifts.some((l) => l.wb.points.length >= 2);

  return (
    <Screen title="Progress" right={<Gear nav={nav} />}>
      {charts && (
        <div className="flex items-center gap-3 border-b border-rule py-2">
          <span className="label shrink-0 text-ink-soft">Charts</span>
          <Seg options={RANGES} value={range} onChange={setRange} className="flex-1" />
        </div>
      )}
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
                {w.last!.day === today ? 'today' : dayName(w.last!.day).replace(/^\w+ /, '')} {fmtWeight(w.last!.kg)}
              </span>
            </div>
            {w.pts.length >= 2 && <WeightChart range={range} />}
            <Button kind="outline" className="w-full" onClick={() => nav.open('weight')}>
              All weigh-ins
            </Button>
          </>
        )}
      </Section>

      <Section n="02" label="The way back" right="estimated max">
        {!lifts.length && (
          <p className="text-[16px] leading-snug text-ink-soft">Each main lift gets a line here after its first session. Your old records show as a dashed line.</p>
        )}
        {lifts.map(({ e, wb, line }) => {
          const pts = wb.points.filter((p) => p.day >= from);
          const old = wb.then;
          return (
            <div key={e.id} className="space-y-1.5 border-t border-rule pt-3 first:border-t-0 first:pt-0">
              <p className="text-[18px] font-medium">{e.name}</p>
              <div className="grid grid-cols-3 gap-2">
                <Then label="Then" kg={old} />
                <Then label={wb.atReturn ? `Back · ${dayName(wb.atReturn.day).replace(/^\w+ /, '')}` : 'Back'} kg={wb.atReturn?.max} />
                <Then label="Now · last 3" kg={wb.now} />
              </div>
              {line && <p className="text-[14.5px] leading-snug text-ink-soft">{line.replace(`${e.name}: `, '')}</p>}
              {pts.length >= 2 ? (
                <LineChart
                  height={130}
                  unit="kg"
                  step={5}
                  points={pts.map((p) => ({ day: p.day, y: Math.round(p.max * 10) / 10, label: `${dayName(p.day)} · estimated max ${fmtKg(Math.round(p.max))} kg` }))}
                  reference={old && near(old, pts) ? { y: Math.round(old), label: `old best ~${Math.round(old)}` } : undefined}
                />
              ) : (
                <p className="text-[14px] text-ink-soft">{wb.points.length < 2 ? 'One session so far: the line starts with the second.' : 'Fewer than 2 sessions in this range.'}</p>
              )}
            </div>
          );
        })}
        <Button kind="outline" className="w-full" onClick={() => nav.open('best')}>
          My best times
        </Button>
      </Section>

      <GoalsPart views={more.views} nav={nav} />
      <PhasePart st={more.st} nav={nav} kg={w.last?.trend} pts={w.pts} />
      <MeasurePart nav={nav} waist={more.waist} photos={more.photos} due={more.due} />
      <BurnPart learned={more.learned} body={more.body} />
      <SummaryPart />
    </Screen>
  );
}

/** One of then, at my return, now: an estimated max, or a dash. */
function Then({ label, kg }: { label: string; kg?: number }) {
  return (
    <div className="border-l-2 border-rule pl-2">
      <div className="label truncate text-[10.5px] text-ink-soft">{label}</div>
      <div className="font-mono text-[19px] font-medium">{kg === undefined ? '–' : `~${Math.round(kg)}`}</div>
    </div>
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

/** §10.2 the phase timeline: where I am, then every phase so far with its weeks and what the trend did. */
function PhasePart({ st, nav, kg, pts }: { st: Steer; nav: Nav; kg?: number; pts: TrendPoint[] }) {
  const n = st.now;
  const today = dayKey();
  const rows = timelineRows(st.phases, st.pauses, pts, today).reverse();
  const next = planned(st.phases)[0];
  return (
    <Section n="04" label="Phase timeline">
      {n && (
        <div>
          <p className="text-[20px] leading-snug font-medium tracking-[-0.01em]">{st.label}</p>
          <p className="text-[14.5px] leading-snug text-ink-soft">
            {n.phase.type === 'reentry' ? 'Weight isn’t judged in Re-entry.' : `Expected: ${expectedWords(n.phase.type, kg)}.`}
            {next ? ` Then ${PHASE_NAMES[next.type]}${next.weeks ? `, ${next.weeks} weeks` : ''}.` : ''}
          </p>
        </div>
      )}
      {rows.length > 0 && (
        <ol className="border-l-2 border-ink">
          {rows.map((r) => (
            <li key={r.phase.id} className="relative py-1.5 pl-3">
              <span className={`absolute top-[0.95rem] -left-[5px] h-2 w-2 ${r.running ? 'bg-ink' : 'border-[1.5px] border-ink bg-bg'}`} aria-hidden />
              <p className="flex items-baseline gap-2">
                <span className="text-[16.5px] font-medium">{PHASE_NAMES[r.phase.type]}</span>
                <span className="font-mono text-[13px] text-ink-soft">
                  {r.weeks} wk{r.running ? ', running' : ''}
                </span>
                <span className="ml-auto shrink-0 font-mono text-[13px] text-ink-soft">
                  {date(r.start)}
                  {r.running ? '' : ` – ${date(r.last)}`}
                </span>
              </p>
              {(r.kg || r.pauses.length > 0) && (
                <p className="text-[14px] text-ink-soft">
                  {r.kg ? `${fmtWeight(r.kg[0])} → ${fmtWeight(r.kg[1])} kg trend` : ''}
                  {r.kg && r.pauses.length ? ' · ' : ''}
                  {r.pauses.length ? `${r.pauses.length} ${r.pauses.length === 1 ? 'pause' : 'pauses'}` : ''}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
      <Button kind="outline" className="w-full" onClick={() => nav.open('phase')}>
        Phase and plan
      </Button>
    </Section>
  );
}

/** §7 optional: waist every 2 weeks, front and side photos once a month. */
function MeasurePart({ nav, waist, photos, due }: { nav: Nav; waist: Measure[]; photos: Measure[]; due: { waist: number; photos: number; started: boolean } }) {
  const [add, setAdd] = useState<'waist' | 'photos' | null>(null);
  const line = lastWaistLine(waist);
  const lastPhoto = photos.at(-1);
  return (
    <Section n="05" label="Measurements" right={due.started ? undefined : 'optional'}>
      {!due.started ? (
        <p className="text-[15.5px] leading-snug text-ink-soft">Waist every 2 weeks, front and side photos once a month. Photos stay in Rack, never in your gallery.</p>
      ) : (
        <div>
          <KV k="Waist">
            {line ?? 'not yet'}
            <span className="block text-[13.5px] text-ink-soft">{dueWords(due.waist)}</span>
          </KV>
          <KV k="Photos">
            {lastPhoto ? `last on ${dayShort(lastPhoto.day)}` : 'not yet'}
            <span className="block text-[13.5px] text-ink-soft">{dueWords(due.photos)}</span>
          </KV>
        </div>
      )}
      <div className="flex gap-2">
        <Button kind="outline" className="flex-1" onClick={() => setAdd('waist')}>
          Add waist
        </Button>
        {!laptop && (
          <Button kind="outline" className="flex-1" onClick={() => setAdd('photos')}>
            Add photos
          </Button>
        )}
      </div>
      {due.started && (
        <Button kind="quiet" className="w-full" onClick={() => nav.open('measurements')}>
          All measurements
        </Button>
      )}
      {add === 'waist' && <WaistSheet m={{ day: dayKey(), cm: waist.at(-1)?.cm }} onClose={() => setAdd(null)} />}
      {add === 'photos' && <PhotosSheet onClose={() => setAdd(null)} />}
    </Section>
  );
}

/** §11 "Copy summary for Claude": the last 4 weeks as text, question first, ready to paste. */
function SummaryPart() {
  const [copied, setCopied] = useState<{ text: string; ok: boolean } | null>(null);
  return (
    <Section n="07" label="Summary for Claude">
      <p className="text-[15.5px] leading-snug text-ink-soft">Your last 4 weeks as text: phase, goals, sessions, lifts, weight, food and reviews, with a question at the top. Paste it into a chat with Claude.</p>
      <Button
        kind="outline"
        className="w-full"
        onClick={async () => {
          const text = await summaryNow();
          setCopied({ text, ok: await copyText(text, 'Summary for Claude') });
        }}
      >
        <ClipboardCopy size={18} strokeWidth={1.8} /> Copy summary for Claude
      </Button>
      {copied?.ok && (
        <>
          <p className="text-[15px]" role="status">
            Copied, {wordCount(copied.text)} words.
          </p>
          {!laptop && (
            <Button kind="quiet" className="w-full" onClick={() => void sendToClaude(copied.text)}>
              Open it in the Claude app
            </Button>
          )}
        </>
      )}
      {copied && !copied.ok && (
        <>
          <p className="text-[15px]">Couldn’t copy. Select the text and copy it by hand:</p>
          <textarea readOnly value={copied.text} rows={8} className="w-full border border-rule bg-transparent p-2 font-mono text-[12.5px]" onFocus={(e) => e.currentTarget.select()} />
        </>
      )}
    </Section>
  );
}

/** §7 what I burn, learned from my own numbers once a week. It reaches the target only through the review. */
function BurnPart({ learned, body }: { learned: Learned | null; body?: Body }) {
  const formula = body ? Math.round(burnOf(body) / 10) * 10 : undefined;
  const r = learned?.result;
  return (
    <Section n="06" label="What you burn" right="kcal a day">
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
