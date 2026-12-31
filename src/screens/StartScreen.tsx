import { useEffect, useState } from 'react';
import { Bandage } from 'lucide-react';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { BigButton, GreenHeader, GreenPage, GreenPill } from '../components/Green';
import { NumberField, Seg } from '../components/inputs';
import { HurtsSheet } from '../components/HurtsSheet';
import { toast } from '../components/Toast';
import { EasyLine, GymCards, OfferCards, onceMore } from '../components/TrainCards';
import { Box, Button, Skeleton } from '../components/ui';
import { template } from '../engine/programme';
import { halfOf, lowDay, otherHalf, READY, type Level, type Readiness, type Sore } from '../engine/queue';
import { OLD_RECORD_REPS, SORE_LIGHTER } from '../engine/tuning';
import type { Size } from '../engine/types';
import { addDays } from '../lib/day';
import { setMeta } from '../lib/db';
import { fmtKg } from '../lib/num';
import { trainOverview } from '../lib/overview';
import { logVerySore, verySoreOn } from '../lib/phases';
import { exerciseOf, minutesOf, paceNow, planSession, startSession, type PlanItem, type SessionRow } from '../lib/session';
import { fillContext, injuries, noRecord, saveOldRecord, setNoRecord } from '../lib/training';

const SIZES = (['full', 'short', 'minimum'] as Size[]).map((v) => ({
  value: v,
  label: v === 'full' ? 'Full' : v === 'short' ? 'Short' : 'Minimum',
}));

/** The check-in in one line: what isn't "ok" is named. */
function feeling(r: Readiness) {
  const words = (['sleep', 'energy'] as const).filter((k) => r[k] !== 'ok').map((k) => `${k} ${r[k]}`);
  if (r.sore && r.sore !== 'no') words.push(r.sore === 'bit' ? 'a bit sore' : 'very sore');
  return words.length ? words.join(', ').replace(/^./, (c) => c.toUpperCase()) : 'Feeling ok today';
}

/** The work sets in a few characters: "3 × 8, 35 kg", "3 × 30 s", "finding the weight". */
function firstWork(i: PlanItem) {
  const w = i.sets.find((s) => s.kind !== 'warmup');
  const n = i.sets.filter((s) => s.kind !== 'warmup').length;
  if (!w) return '';
  // §5.3 in the easy weeks the sets to find the weight are the workout.
  if (i.mode === 'calibrate') return i.finding ? `${i.finding.most} × ${w.reps}, ${i.finding.most > 1 ? 'from ' : ''}${fmtKg(w.weight ?? 0)} kg` : 'finding the weight';
  if (i.mode === 'find' && !i.finding) return `find a ${i.load === 'band' || i.load === 'assisted' ? 'band' : 'weight'} for ${i.reps[0]}–${i.reps[1]}`;
  const load = w.weight !== undefined && (i.load === 'barbell' || i.load === 'dumbbell') ? `, ${fmtKg(w.weight)} kg` : '';
  return `${n} × ${w.reps}${i.seconds ? ' s' : ''}${load}`;
}

type Lifted = Record<string, { weight?: number; reps?: number }>;

/** §5.3 lifts that have never been done and have no old record: a rough number saves most of the search. */
function BeforeCard({ lifts, value, onChange }: { lifts: PlanItem[]; value: Lifted; onChange: (v: Lifted) => void }) {
  return (
    <section className="surface space-y-3.5 px-[18px] py-4">
      <div>
        <h2 className="text-[19px] leading-tight tracking-[-0.02em]">What could you lift before?</h2>
        <p className="mt-1 text-[15px] leading-snug text-soft">A rough number is enough. We start below it.</p>
      </div>
      {lifts.map((i) => (
        <div key={i.exerciseId} className="space-y-1.5">
          <div className="-mr-2.5 flex items-center gap-2">
            <p className="min-w-0 flex-1 text-[17px] leading-snug font-bold tracking-[-0.012em]">{i.name}</p>
            <GreenPill
              onClick={async () => {
                const before = await noRecord();
                await setNoRecord(i.exerciseId);
                toast('Then we find it from the bottom up.', { undo: () => setMeta('noRecord', before) });
              }}
            >
              I don’t know
            </GreenPill>
          </div>
          <div className="flex gap-2">
            <NumberField stack className="flex-1" label="Weight" unit="kg" value={value[i.exerciseId]?.weight} onChange={(weight) => onChange({ ...value, [i.exerciseId]: { ...value[i.exerciseId], weight } })} />
            <NumberField
              stack
              className="w-28"
              label="Reps"
              decimal={false}
              value={value[i.exerciseId]?.reps ?? OLD_RECORD_REPS}
              onChange={(reps) => onChange({ ...value, [i.exerciseId]: { ...value[i.exerciseId], reps } })}
            />
          </div>
        </div>
      ))}
    </section>
  );
}

/**
 * §5.6 the start screen: one readiness row, preset to "ok", so on a normal day I tap nothing and
 * just start. Sleep and energy both low → Short or one set fewer is offered, never forced. Sore
 * counts on its own: a bit, nothing goes up; very, a lighter day or another one.
 */
export function StartScreen({ nav, t: tId }: { nav: Nav; t?: string }) {
  const o = useLiveQuery(() => trainOverview(), []);
  const hurts = useLiveQuery(async () => (await injuries()).filter((i) => i.now).length, []);
  const t = template(tId ?? '') ?? o?.next;
  const [size, setSize] = useState<Size | undefined>();
  const [r, setR] = useState<Readiness>(READY);
  const [fewer, setFewer] = useState(false);
  const [plan, setPlan] = useState<SessionRow | null>(null);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [change, setChange] = useState(false);
  const [lifted, setLifted] = useState<Lifted>({});
  // Anything that changes the plan: an answer below, another gym, an exercise kept.
  const changed = useLiveQuery(async () => JSON.stringify([await noRecord(), (await fillContext()).chosen, (await fillContext()).gym]), []);
  const pace = useLiveQuery(paceNow, []);
  const chosen = size ?? o?.size ?? 'full';
  const sore = r.sore === 'bit' || r.sore === 'very' ? r.sore : undefined;
  // §5.6 "Not today": the other half of the body, unless that's very sore today as well.
  const other = t && o ? otherHalf(o.programme, t) : undefined;
  const otherSore = useLiveQuery(async () => !!other && !!o && (await verySoreOn(o.today, halfOf(other.id)!)), [other?.id, o?.today]);

  useEffect(() => {
    if (!t || hurts === undefined) return;
    let live = true;
    void planSession(t, 'full', undefined, fewer, sore).then((p) => live && setPlan(p));
    return () => {
      live = false;
    };
  }, [t?.id, fewer, sore, hurts, changed, o?.phase, o?.easy?.step, o?.lighterWeek]);

  if (!o || !t) return <GreenPage footer={null}><Skeleton /></GreenPage>;
  if (o.active) {
    nav.replace('workout', { id: o.active.id });
    return null;
  }

  const items = plan?.items.filter((i) => i.sizes.includes(chosen)) ?? [];
  const blocks = [...new Set(items.map((i) => i.block))];
  const low = lowDay(r);
  const unknown = items.filter((i) => i.askFirst && (i.role === 'heavy' || exerciseOf(i)?.main));

  const start = async () => {
    if (!plan || busy) return;
    setBusy(true);
    const known = unknown.map((i) => ({ id: i.exerciseId, weight: lifted[i.exerciseId]?.weight, reps: lifted[i.exerciseId]?.reps ?? OLD_RECORD_REPS })).filter((x) => x.weight && x.reps);
    for (const x of known) await saveOldRecord(x.id, x.weight!, x.reps);
    if (sore === 'very') await logVerySore(t.id, o.today);
    const now = Date.now();
    const id = await startSession({ ...(known.length ? await planSession(t, 'full', undefined, fewer, sore) : plan), size: chosen, readiness: r, startedAt: now, touchedAt: now });
    nav.replace('workout', { id });
  };

  const notToday = async (to?: string) => {
    await logVerySore(t.id, o.today);
    if (to) return nav.replace('start', { t: to });
    await setMeta('restDay', o.today);
    toast(`Not today. ${t.name} waits for you.`, { undo: () => setMeta('restDay', null) });
    nav.back();
  };

  const level = (k: 'sleep' | 'energy', label: string) => (
    <div className="flex items-center gap-2">
      <span className="w-20 shrink-0 text-[16px] font-semibold">{label}</span>
      <Seg<Level>
        className="flex-1"
        options={[
          { value: 'low', label: 'Low' },
          { value: 'ok', label: 'Ok' },
          { value: 'good', label: 'Good' },
        ]}
        value={r[k]}
        onChange={(v) => setR({ ...r, [k]: v })}
      />
    </div>
  );

  const half = halfOf(t.id);
  const lately = o.done.some((s) => s.day >= addDays(o.today, -7));
  /** §5.6 what this workout uses. "Still" only if something could have made it sore. */
  const soreWords = `${half === 'lower' ? 'Legs' : half === 'upper' ? 'Upper body' : 'Anything'}${lately ? ' still' : ''} sore?`;
  const soreRow = (
    <Seg<Sore>
      label={soreWords}
      options={[
        { value: 'no', label: 'No' },
        { value: 'bit', label: 'A bit' },
        { value: 'very', label: 'Very' },
      ]}
      value={r.sore ?? 'no'}
      onChange={(v) => setR({ ...r, sore: v })}
    />
  );
  const soreBox = sore && (
    <Box className="space-y-2.5">
      {sore === 'bit' ? (
        <p>The plan stays, but nothing goes up today.</p>
      ) : (
        <>
          <p>Lighter today means one set of everything, with {Math.round(SORE_LIGHTER.off * 100)} % less.</p>
          <div className="flex flex-wrap gap-2">
            <Button kind="fill" className="flex-1 !px-2 whitespace-nowrap" onClick={() => void notToday()}>
              Not today
            </Button>
            {other && otherSore === false && (
              <Button kind="fill" className="flex-1 !px-2 whitespace-nowrap" onClick={() => void notToday(other.id)}>
                {other.name} instead
              </Button>
            )}
          </div>
          <p className="text-[15px] leading-snug text-soft">Dark urine or strong swelling? See a doctor today.</p>
        </>
      )}
    </Box>
  );

  return (
    <GreenPage
      header={<GreenHeader onBack={nav.back} title="Get ready" sub={o.phase} />}
      footer={
        <BigButton sub={sore === 'very' ? t.name : undefined} disabled={!plan || busy} onClick={() => void start()}>
          {sore === 'very' ? 'Lighter today' : `Start ${t.name}`}
        </BigButton>
      }
    >
      <div className="space-y-1">
        <h1 className="text-[38px] leading-[1.08] tracking-[-0.04em]">{t.name}</h1>
        {o.easy && (
          <div className="-mr-1 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <EasyLine o={o} />
            </div>
            <GreenPill onClick={onceMore}>One more easy week</GreenPill>
          </div>
        )}
      </div>
      {o.easy && (
        <section className="surface space-y-2.5 px-[18px] py-4">
          <h2 className="text-[19px] leading-tight tracking-[-0.02em]">{soreWords}</h2>
          {soreRow}
          {soreBox}
        </section>
      )}
      <Seg options={SIZES.map((x) => ({ ...x, sub: plan && pace && `${minutesOf(plan, [], pace, x.value)} min` }))} value={chosen} onChange={setSize} />
      <OfferCards o={o} />
      <GymCards />
      {o.sameMuscles.length > 0 && t.id === o.next.id && (
        <Box>Yesterday already worked your {o.sameMuscles.slice(0, 3).join(', ')}. A rest day or the Short version would spare them. Your call.</Box>
      )}
      {unknown.length > 0 && <BeforeCard lifts={unknown} value={lifted} onChange={setLifted} />}
      {!plan ? (
        <Skeleton blocks={['h-64']} />
      ) : (
        <ol className="surface space-y-2.5 py-2.5 pr-[18px] pl-3">
          {blocks.map((b) => {
            const inBlock = items.filter((i) => i.block === b);
            return (
              // Two exercises done in turns are joined by a bar at the side.
              <li key={b} className="relative pl-[15px]" aria-label={inBlock.length > 1 ? 'In turns' : undefined}>
                {inBlock.length > 1 && <span className="absolute inset-y-1 left-0 w-[5px] rounded-full bg-accent" aria-hidden />}
                {inBlock.map((i) => (
                  <div key={i.key} className="flex min-h-[38px] items-center gap-3 py-1">
                    <span className="min-w-0 flex-1 text-[17px] leading-snug font-bold tracking-[-0.012em]">{i.name}</span>
                    <span className="shrink-0 text-[15px] font-semibold text-soft">{firstWork(i)}</span>
                  </div>
                ))}
              </li>
            );
          })}
        </ol>
      )}
      <div className="surface rows px-[18px]">
        <div className="space-y-2.5 py-2">
          <div className="-mr-2.5 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[17px] leading-snug font-bold tracking-[-0.012em]">{feeling(r)}</p>
              <p className="text-[15px] leading-snug text-soft">{fewer ? 'one set fewer today' : o.easy ? 'sleep, energy' : 'sleep, energy, soreness'}</p>
            </div>
            <GreenPill onClick={() => setChange(!change)}>{change ? 'Close' : 'Change'}</GreenPill>
          </div>
          {change && (
            <div className="space-y-2 pb-1.5">
              {level('sleep', 'Sleep')}
              {level('energy', 'Energy')}
              {!o.easy && (
                <div className="flex items-center gap-2">
                  <span className="w-20 shrink-0 text-[16px] font-semibold">Sore?</span>
                  <div className="flex-1">{soreRow}</div>
                </div>
              )}
            </div>
          )}
          {!o.easy && soreBox}
          {low && (
            <Box className="mb-1.5 space-y-2.5">
              <p>Sleep and energy are both low. A Short session or one set fewer is enough today, and still counts.</p>
              <div className="flex gap-2">
                <Button kind={chosen === 'short' ? 'primary' : 'fill'} className="flex-1 !px-2" onClick={() => setSize('short')}>
                  Short
                </Button>
                <Button kind={fewer ? 'primary' : 'fill'} className="flex-1 !px-2" onClick={() => setFewer(!fewer)}>
                  One set fewer
                </Button>
              </div>
            </Box>
          )}
        </div>
        <button onClick={() => setSheet(true)} className="flex min-h-14 w-full items-center gap-2.5 py-2 text-left active:opacity-60">
          <Bandage size={22} strokeWidth={2} className="shrink-0" aria-hidden />
          <span className="text-[17px] leading-snug font-bold tracking-[-0.012em]">
            Something hurts
            {hurts ? <span className="block text-[15px] font-medium tracking-normal text-soft">Exercises that load what hurts are left out today.</span> : null}
          </span>
        </button>
      </div>
      <p className="px-[18px] text-[15px] leading-snug text-soft">First, 3–5 minutes of bands and easy movement, on top of that time.</p>
      {sheet && <HurtsSheet onClose={() => setSheet(false)} />}
    </GreenPage>
  );
}
