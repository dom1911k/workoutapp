import { useEffect, useState } from 'react';
import { Bandage } from 'lucide-react';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { BigButton, GreenHeader, GreenPage, GreenPill } from '../components/Green';
import { Seg } from '../components/inputs';
import { HurtsSheet } from '../components/HurtsSheet';
import { OfferCards } from '../components/TrainCards';
import { Box, Button, Skeleton } from '../components/ui';
import { template } from '../engine/programme';
import { lowDay, READY, type Level, type Readiness } from '../engine/queue';
import { SIZE_MINUTES } from '../engine/tuning';
import type { Size } from '../engine/types';
import { getMeta } from '../lib/db';
import { fmtKg } from '../lib/num';
import { trainOverview } from '../lib/overview';
import { planSession, startSession, type PlanItem, type SessionRow } from '../lib/session';
import { injuries } from '../lib/training';

const SIZES = (['full', 'short', 'minimum'] as Size[]).map((v) => ({
  value: v,
  label: v === 'full' ? 'Full' : v === 'short' ? 'Short' : 'Minimum',
  sub: `${SIZE_MINUTES[v][0]}–${SIZE_MINUTES[v][1]} min`,
}));

/** The check-in in one line: what isn't "ok" is named. */
function feeling(r: Readiness) {
  const words = (['sleep', 'energy', 'soreness'] as const).filter((k) => r[k] !== 'ok').map((k) => `${k} ${r[k]}`);
  return words.length ? words.join(', ').replace(/^./, (c) => c.toUpperCase()) : 'Feeling ok today';
}

/** The work sets in a few characters: "3 × 8, 35 kg", "3 × 30 s", "finding the weight". */
function firstWork(i: PlanItem) {
  const w = i.sets.find((s) => s.kind !== 'warmup');
  const n = i.sets.filter((s) => s.kind !== 'warmup').length;
  if (!w) return '';
  if (i.mode === 'calibrate') return 'finding the weight';
  if (i.mode === 'find') return `find a weight for ${i.reps[0]}–${i.reps[1]}`;
  const load = w.weight !== undefined && (i.load === 'barbell' || i.load === 'dumbbell') ? `, ${fmtKg(w.weight)} kg` : '';
  return `${n} × ${w.reps}${i.seconds ? ' s' : ''}${load}`;
}

/**
 * §5.6 the start screen: one readiness row, preset to "ok", so on a normal day I tap nothing and
 * just start. Two of three low → Short or one set fewer is offered, never forced.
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
  const shortNext = useLiveQuery(() => getMeta<boolean>('shortNext', false), []);
  // §6.7 after being ill, the first session back is a Short one.
  const chosen = size ?? (shortNext && o?.settings.size === 'full' ? 'short' : o?.settings.size) ?? 'full';

  useEffect(() => {
    if (!t || hurts === undefined) return;
    let live = true;
    void planSession(t, 'full', undefined, fewer).then((p) => live && setPlan(p));
    return () => {
      live = false;
    };
  }, [t?.id, fewer, hurts, o?.phase, o?.lighterWeek]);

  if (!o || !t) return <GreenPage footer={null}><Skeleton /></GreenPage>;
  if (o.active) {
    nav.replace('workout', { id: o.active.id });
    return null;
  }

  const items = plan?.items.filter((i) => i.sizes.includes(chosen)) ?? [];
  const blocks = [...new Set(items.map((i) => i.block))];
  const low = lowDay(r);

  const start = async () => {
    if (!plan || busy) return;
    setBusy(true);
    const now = Date.now();
    const id = await startSession({ ...plan, size: chosen, readiness: r, startedAt: now, touchedAt: now });
    nav.replace('workout', { id });
  };

  const level = (k: keyof Readiness, label: string) => (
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

  return (
    <GreenPage
      header={<GreenHeader onBack={nav.back} title="Get ready" sub={o.phase} />}
      footer={
        <BigButton disabled={!plan || busy} onClick={() => void start()}>
          Start {t.name}
        </BigButton>
      }
    >
      <h1 className="text-[38px] leading-[1.08] tracking-[-0.04em]">{t.name}</h1>
      <Seg options={SIZES} value={chosen} onChange={setSize} />
      <OfferCards o={o} />
      {o.sameMuscles.length > 0 && t.id === o.next.id && (
        <Box>Yesterday already worked your {o.sameMuscles.slice(0, 3).join(', ')}. A rest day or the Short version would spare them. Your call.</Box>
      )}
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
              <p className="text-[15px] leading-snug text-soft">{fewer ? 'one set fewer today' : 'sleep, energy, soreness'}</p>
            </div>
            <GreenPill onClick={() => setChange(!change)}>{change ? 'Close' : 'Change'}</GreenPill>
          </div>
          {change && (
            <div className="space-y-2 pb-1.5">
              {level('sleep', 'Sleep')}
              {level('energy', 'Energy')}
              {level('soreness', 'Soreness')}
            </div>
          )}
          {low && (
            <Box className="mb-1.5 space-y-2.5">
              <p>Two of three are low. A Short session or one set fewer is enough today, and still counts.</p>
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
      <p className="px-[18px] text-[15px] leading-snug text-soft">First, 3–5 minutes of bands and easy movement.</p>
      {sheet && <HurtsSheet onClose={() => setSheet(false)} />}
    </GreenPage>
  );
}
