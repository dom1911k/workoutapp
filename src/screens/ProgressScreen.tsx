import { useState } from 'react';
import { ChevronDown, ClipboardCopy, Ellipsis, Flag, Scale, Target } from 'lucide-react';
import { laptop } from '../lib/mode';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { Sentence } from '../components/Targets';
import { Seg } from '../components/inputs';
import { LineChart } from '../components/LineChart';
import { Button, ItemRow, KV, List, Screen, Section, Skeleton, Tile } from '../components/ui';
import { useWeight } from '../components/WeighIn';
import { LIBRARY } from '../engine/library';
import { howFarBack, wayBack, wayBackLine, wordCount, type WayBack } from '../engine/lookback';
import { trendChange } from '../engine/weight';
import { fmtKg, fmtNum, fmtWeight } from '../lib/num';
import { dayKey } from '../lib/day';
import { burnOf } from '../engine/targets';
import type { Body } from '../engine/targets';
import { LEARN } from '../engine/tuning';
import { steer } from '../lib/phases';
import { learnedBurn, type Learned } from '../lib/review';
import { bodyNow } from '../lib/targets';
import { historyFor, pastRecords } from '../lib/training';
import { dayName } from './HistoryScreen';
import { RANGES, rangeFrom, WeightChart, type Range } from './WeightScreen';
import { dayShort, dueWords, lastWaistLine, PhotosSheet, WaistSheet } from './LookBackScreens';
import { measureDue, measures, summaryNow, type Measure } from '../lib/lookback';
import { copyText, sendToClaude } from '../lib/claudeApp';

const MAIN = LIBRARY.filter((e) => e.main);

/**
 * Draw the old best as a dashed line only when it's close to where the line is: far above, it
 * would squash the line flat. Then it's in the bar instead.
 */
const near = (old: number, pts: { max: number }[]) => old <= Math.max(...pts.map((p) => p.max)) * 1.15;

const RANGE_WORDS: Record<Range, string> = { phase: 'This phase', 90: '3 months', 365: '1 year', 0: 'All' };

/**
 * §10.2 Progress: where the weight and the main lifts are, then goals and phases. A lift's chart
 * opens on a tap. Everything looked at now and then is behind "More". One range for every chart:
 * the current phase by default, 3 months, 1 year or all.
 */
export function ProgressScreen({ nav }: { nav: Nav }) {
  const w = useWeight();
  const [range, setRange] = useState<Range>('phase');
  const [choose, setChoose] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const today = dayKey();
  const d = useLiveQuery(async () => {
    const lifts = [];
    for (const e of MAIN) {
      const [history, old] = await Promise.all([historyFor(e.id), pastRecords(e.id)]);
      const wb = wayBack(history, old);
      if (wb.points.length) lifts.push({ e, wb, line: wayBackLine(e.name, wb, today) });
    }
    return { lifts, start: (await steer()).now?.phase.start };
  }, [today]);
  if (!w || !d) return <Screen title="Progress"><Skeleton /></Screen>;
  const { lifts } = d;
  const week = trendChange(w.pts, 7);
  const from = rangeFrom(range, d.start, today);
  const charts = w.pts.length >= 2 || lifts.some((l) => l.wb.points.length >= 2);
  const far = howFarBack(lifts.map((l) => l.wb));

  return (
    <Screen
      title="Progress"
      right={
        charts && (
          <button onClick={() => setChoose(!choose)} aria-expanded={choose} aria-label={`${RANGE_WORDS[range]}. Change how far back the charts go`} className="flex min-h-12 items-center gap-2 rounded-full bg-fill pr-3.5 pl-[18px] text-[16px] font-bold active:brightness-95">
            {RANGE_WORDS[range]}
            <ChevronDown size={20} strokeWidth={2.2} className={choose ? 'rotate-180' : ''} aria-hidden />
          </button>
        )
      }
    >
      {choose && <Seg options={RANGES} value={range} onChange={(r) => (setRange(r), setChoose(false))} />}
      {!w.all.length ? (
        <Section label="Weight">
          <p className="text-[16px] leading-snug text-soft">The trend starts with your first weigh-in. Today offers it in the morning, before your first meal.</p>
        </Section>
      ) : (
        <>
          <Sentence>
            {w.collecting
              ? `Not enough weigh-ins for a trend yet: ${w.collecting.replace(/^C/, 'c')}.`
              : `Your weight trend is ${fmtWeight(w.last!.trend)} kg${week === undefined ? '' : Math.abs(week) < 0.05 ? ', steady over 7 days' : `, ${week < 0 ? 'down' : 'up'} ${fmtWeight(Math.abs(week))} kg in 7 days`}.`}
          </Sentence>
          {w.pts.length >= 2 && <WeightChart range={range} quiet />}
        </>
      )}

      <section className="space-y-2">
        <div className="space-y-[3px]">
          <Sentence>{!lifts.length ? 'Your main lifts get a bar here after their first workout.' : far ? `Your lifts are *${far}*.` : 'Your lifts, next to your best in Rack.'}</Sentence>
          {lifts.length > 0 && <p className="text-[15px] leading-snug text-soft">Estimated max, next to your best. Tap for a chart.</p>}
        </div>
        {lifts.map(({ e, wb, line }) => (
          <div key={e.id}>
            <LiftBar name={e.name} wb={wb} open={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)} />
            {open === e.id && <LiftMore wb={wb} line={line?.replace(`${e.name}: `, '')} pts={wb.points.filter((p) => p.day >= from)} />}
          </div>
        ))}
      </section>

      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <Tile icon={Target} onClick={() => nav.open('goals')}>Goals</Tile>
          <Tile icon={Flag} onClick={() => nav.open('phase')}>Phases</Tile>
        </div>
        <List round>
          <ItemRow icon={Ellipsis} title="More" detail="measurements, what you burn, summary" onClick={() => nav.open('progressMore')} />
        </List>
      </div>
    </Screen>
  );
}

/** One lift: how far the level now is on the way to the best. */
function LiftBar({ name, wb, open, onClick }: { name: string; wb: WayBack; open: boolean; onClick: () => void }) {
  const best = Math.max(wb.then ?? 0, ...wb.points.map((p) => p.max));
  const now = wb.now ?? wb.points.at(-1)!.max;
  const at = `${Math.min(100, Math.max(0, (now / best) * 100))}%`;
  return (
    <button onClick={onClick} aria-expanded={open} aria-label={`${name}, estimated max ${Math.round(now)} kg, best ${Math.round(best)}`} className="block w-full py-1 text-left active:opacity-60">
      <span className="mb-[5px] flex items-baseline justify-between gap-3 text-[16px]">
        <span className="font-bold">{name}</span>
        <span className="font-semibold text-soft">best {Math.round(best)}</span>
      </span>
      {/* The number stays inside, also at the very start or the end of the bar. */}
      <span className="relative mr-[34px] ml-[34px] block h-7" aria-hidden>
        <span className="absolute top-[11px] -right-[34px] -left-[34px] h-1.5 rounded-full bg-fill" />
        <span className="absolute top-[11px] -left-[34px] h-1.5 rounded-full bg-bar" style={{ width: `calc(34px + ${at})` }} />
        <span className="absolute top-[7px] -right-[34px] h-3.5 w-3.5 rounded-full border-[3px] border-soft bg-bg" />
        <span className="absolute top-0 h-7 -translate-x-1/2 rounded-full bg-pick px-[11px] text-[15px] leading-7 font-bold whitespace-nowrap text-on-pick" style={{ left: at }}>
          {Math.round(now)} kg
        </span>
      </span>
    </button>
  );
}

/** Then, at my return, now, and the line in between. */
function LiftMore({ wb, line, pts }: { wb: WayBack; line?: string; pts: { day: string; max: number }[] }) {
  return (
    <Section className="mt-1 mb-2">
      <div className="grid grid-cols-3 gap-2">
        <Then label="Then" kg={wb.then} />
        <Then label={wb.atReturn ? `Back, ${dayName(wb.atReturn.day).replace(/^\w+ /, '')}` : 'Back'} kg={wb.atReturn?.max} />
        <Then label="Now, last 3" kg={wb.now} />
      </div>
      {line && <p className="text-[15px] leading-snug text-soft">{line}</p>}
      {pts.length >= 2 ? (
        <LineChart
          height={130}
          unit="kg"
          step={5}
          points={pts.map((p) => ({ day: p.day, y: Math.round(p.max * 10) / 10, label: `${dayName(p.day)}, estimated max ${fmtKg(Math.round(p.max))} kg` }))}
          reference={wb.then && near(wb.then, pts) ? { y: Math.round(wb.then), label: `old best ~${Math.round(wb.then)}` } : undefined}
        />
      ) : (
        <p className="text-[15px] text-soft">{wb.points.length < 2 ? 'One session so far: the line starts with the second.' : 'Fewer than 2 sessions in this range.'}</p>
      )}
    </Section>
  );
}

/** One of then, at my return, now: an estimated max, or a dash. */
function Then({ label, kg }: { label: string; kg?: number }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[15px] text-soft">{label}</div>
      <div className="text-[21px] leading-tight font-bold tracking-[-0.02em]">{kg === undefined ? '–' : `~${Math.round(kg)}`}</div>
    </div>
  );
}

/** §10.2 behind "More": what I look at now and then. */
export function ProgressMoreScreen({ nav }: { nav: Nav }) {
  const d = useLiveQuery(async () => {
    const [learned, body, waist, photos, due] = await Promise.all([learnedBurn(), bodyNow(), measures('waist'), measures('front'), measureDue()]);
    return { learned, body: body.body, waist, photos, due };
  }, []);
  if (!d) return <Screen title="More" onBack={nav.back}><Skeleton /></Screen>;
  return (
    <Screen title="More" meta="Progress" onBack={nav.back}>
      <div className="grid grid-cols-2 gap-2">
        <Tile icon={Scale} onClick={() => nav.open('weight')}>Weigh-ins</Tile>
        <Tile icon={Flag} onClick={() => nav.open('best')}>Best times</Tile>
      </div>
      <MeasurePart nav={nav} waist={d.waist} photos={d.photos} due={d.due} />
      <BurnPart learned={d.learned} body={d.body} />
      <SummaryPart />
    </Screen>
  );
}

const MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const date = (d: string) => MONTH.format(new Date(`${d}T12:00`));

/** §7 optional: waist every 2 weeks, front and side photos once a month. */
function MeasurePart({ nav, waist, photos, due }: { nav: Nav; waist: Measure[]; photos: Measure[]; due: { waist: number; photos: number; started: boolean } }) {
  const [add, setAdd] = useState<'waist' | 'photos' | null>(null);
  const line = lastWaistLine(waist);
  const lastPhoto = photos.at(-1);
  return (
    <Section label="Measurements" right={due.started ? undefined : 'optional'}>
      {!due.started ? (
        <p className="text-[16px] leading-snug text-soft">Waist every 2 weeks, front and side photos once a month. Photos stay in Rack, never in your gallery.</p>
      ) : (
        <div>
          <KV k="Waist">
            {line ?? 'not yet'}
            <span className="block text-[15px] text-soft">{dueWords(due.waist)}</span>
          </KV>
          <KV k="Photos">
            {lastPhoto ? `last on ${dayShort(lastPhoto.day)}` : 'not yet'}
            <span className="block text-[15px] text-soft">{dueWords(due.photos)}</span>
          </KV>
        </div>
      )}
      <div className="flex gap-2">
        <Button kind="fill" className="flex-1" onClick={() => setAdd('waist')}>
          Add waist
        </Button>
        {!laptop && (
          <Button kind="fill" className="flex-1" onClick={() => setAdd('photos')}>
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
    <Section label="Summary for Claude">
      <p className="text-[16px] leading-snug text-soft">Your last 4 weeks as text: phase, goals, sessions, lifts, weight, food and reviews, with a question at the top. Paste it into a chat with Claude.</p>
      <Button
        kind="fill"
        className="w-full"
        onClick={async () => {
          const text = await summaryNow();
          setCopied({ text, ok: await copyText(text, 'Summary for Claude') });
        }}
      >
        <ClipboardCopy size={18} strokeWidth={2} /> Copy summary for Claude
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
          <textarea readOnly value={copied.text} rows={8} className="field w-full p-4 text-[14px]" onFocus={(e) => e.currentTarget.select()} />
        </>
      )}
    </Section>
  );
}

/** §7 what I burn, learned from my own numbers once a week. It reaches the target through the review, and once at the end of the easy weeks. */
function BurnPart({ learned, body }: { learned: Learned | null; body?: Body }) {
  const formula = body ? Math.round(burnOf(body) / 10) * 10 : undefined;
  const r = learned?.result;
  return (
    <Section label="What you burn" right="kcal a day">
      {learned?.value !== undefined ? (
        <div className="flex items-baseline gap-3">
          <span className="text-[34px] leading-none font-bold tracking-[-0.04em]">
            {fmtNum(learned.value)}
          </span>
          <span className="text-[15px] text-soft">learned</span>
          {formula !== undefined && <span className="ml-auto text-[15px] text-soft">formula {fmtNum(formula)}</span>}
        </div>
      ) : (
        <p className="text-[16px] leading-snug">
          Not learned yet{formula !== undefined ? <>. Until then the formula: about {fmtNum(formula)}</> : ''}.
        </p>
      )}
      {r?.updated && (
        <p className="text-[15px] leading-snug text-soft">
          From {r.days} days ({date(r.from)} to {date(r.to)}): you ate about {fmtNum(r.avgKcal)} kcal on {r.complete} complete days, and {r.weighIns} weigh-ins say{' '}
          {Math.abs(r.slope) < 0.05 ? 'your weight held' : `${fmtWeight(Math.abs(r.slope))} kg ${r.slope < 0 ? 'less' : 'more'} a week`}. That points to {fmtNum(r.learned)}; it moves halfway, at most 150 at a time.
        </p>
      )}
      {r && !r.updated && <p className="text-[15px] leading-snug text-soft">{r.reason}</p>}
      {!r && <p className="text-[15px] leading-snug text-soft">Worked out once a week from complete days and your weigh-ins. It needs at least {LEARN.minDays} days.</p>}
      <p className="text-[15px] leading-snug text-soft">It only changes your calorie target through the weekly review, and once when the easy weeks end.</p>
    </Section>
  );
}
