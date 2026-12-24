import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { RackArt } from '../components/Drawings';
import { BigButton, GreenPage } from '../components/Green';
import { Button, Skeleton } from '../components/ui';
import { bandsByLevel } from '../engine/gym';
import { estimatedMax } from '../engine/strength';
import { recordsIn } from '../engine/records';
import type { Gym, PlannedSet } from '../engine/types';
import { db, setMeta } from '../lib/db';
import { fmtKg } from '../lib/num';
import { trainOverview } from '../lib/overview';
import { historyWithout, nextPrescription, setsLine, setsOf, type PlanItem, type SessionRow } from '../lib/session';
import { activeGym, pastRecords } from '../lib/training';

/** The heaviest work weight of a plan or of logged sets. */
const top = (xs: { kind: string; weight?: number }[]) => Math.max(0, ...xs.filter((x) => x.kind !== 'warmup').map((x) => x.weight ?? 0));

/** The plan for next time in a few characters: "30 kg, 3 × 6", "green band, 3 × 5". */
function plannedText(item: PlanItem, sets: PlannedSet[], bandName: (b?: string) => string | undefined) {
  const work = sets.filter((x) => x.kind !== 'warmup');
  if (!work.length) return '';
  const what = item.load === 'barbell' || item.load === 'dumbbell' ? `${fmtKg(work[0].weight ?? 0)} kg, ` : work[0].band ? `${bandName(work[0].band)?.toLowerCase()} band, ` : '';
  return `${what}${work.length} × ${work[0].reps}${item.seconds ? ' s' : ''}`;
}

/** §5.7 end screen: any records, what comes next time, what's next. Calm, one screen, no confetti. */
export function EndScreen({ nav, id }: { nav: Nav; id: string }) {
  const data = useLiveQuery(async () => {
    const s = (await db.sessions.get(id)) as unknown as SessionRow | undefined;
    if (!s) return null;
    const sets = await setsOf(id);
    const gym = ((await db.equipmentProfiles.get(s.gymId)) as unknown as Gym | undefined) ?? (await activeGym());
    const bands = bandsByLevel(gym);
    const bandName = (b?: string) => bands.find((x) => x.id === b)?.name;
    const lines = [];
    for (const item of s.items) {
      const mine = sets.filter((r) => r.itemKey === item.key);
      if (!mine.length) continue;
      const next = item.pain ? undefined : await nextPrescription(item.exerciseId, item.role, s.day);
      const record = recordsIn(
        mine.map((r) => ({ kind: r.kind, weight: r.weight, reps: r.reps, reserve: r.reserve })),
        await historyWithout(item.exerciseId, s.id),
        await pastRecords(item.exerciseId),
      );
      const up = next && (item.load === 'barbell' || item.load === 'dumbbell') && top(next.sets) > top(mine) ? top(next.sets) : undefined;
      lines.push({ item, done: setsLine(item, mine, bandName), next, plan: next && plannedText(item, next.sets, bandName), record, up });
    }
    return { s, sets, lines, o: await trainOverview() };
  }, [id]);

  if (data === undefined) return <GreenPage footer={null}><Skeleton /></GreenPage>;
  if (data === null)
    return (
      <GreenPage footer={<BigButton onClick={nav.back}>Back</BigButton>}>
        <p className="py-10 text-[18px]">This workout no longer exists.</p>
      </GreenPage>
    );
  const { s, lines, o } = data;
  const minutes = Math.max(1, Math.round(((s.endedAt ?? s.touchedAt) - s.startedAt) / 60000));
  const records = lines.filter((l) => l.record);
  const small = 'text-[15px] leading-snug text-soft';

  return (
    <GreenPage footer={<BigButton onClick={() => (s.past ? nav.back() : nav.tab('today'))}>{s.past ? 'Close' : 'Back to today'}</BigButton>}>
      <div className="space-y-2 pt-6">
        <RackArt />
        <h1 className="pt-3.5 text-[38px] leading-[1.08] tracking-[-0.04em]">{s.name} is done</h1>
        <p className="text-[17px] leading-snug text-soft">
          {s.past ? 'Logged later.' : `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.${o ? ` That’s ${o.dots.filled} of ${o.dots.total} this week.` : ''}`}
        </p>
      </div>
      {records.length > 0 && (
        <section className="surface px-5 pt-4 pb-1">
          <h2 className="pb-2 text-[15px] font-medium tracking-normal text-soft">{records.length > 1 ? 'Records' : 'A record'}</h2>
          {records.map(({ item, record }) => (
            <div key={item.key} className="border-t border-line py-[13px]">
              <div className="flex items-baseline justify-between gap-2.5">
                <p className="min-w-0 text-[17px] leading-snug font-bold tracking-[-0.012em]">{item.name}</p>
                <p className="shrink-0 text-[15px] font-semibold text-soft">
                  {fmtKg(record!.set.weight ?? 0)} kg × {record!.set.reps}
                </p>
              </div>
              <p className={small}>
                Best {record!.kind === 'all-time' ? 'ever' : 'since your return'}. Estimated max {fmtKg(Math.round(estimatedMax(record!.set.weight, record!.set.reps, record!.set.reserve) ?? 0))} kg
                {record!.previous ? `, before ${fmtKg(Math.round(record!.previous.max))} kg` : ''}.
              </p>
            </div>
          ))}
        </section>
      )}
      <section className="surface px-5 pt-4 pb-1">
        <h2 className="pb-2 text-[15px] font-medium tracking-normal text-soft">{lines.length ? 'Next time' : 'Nothing was logged.'}</h2>
        {lines.map(({ item, done, next, plan, up }) => (
          <div key={item.key} className="border-t border-line py-[13px]">
            <div className="flex items-baseline justify-between gap-2.5">
              <p className="min-w-0 text-[17px] leading-snug font-bold tracking-[-0.012em]">{item.name}</p>
              <p className="shrink-0 text-[15px] font-semibold text-soft">
                {up !== undefined && <span aria-label="goes up to">↑ </span>}
                {plan ?? done}
              </p>
            </div>
            {(item.pain || next) && <p className={small}>{item.pain ? 'Pain was logged here: no step up next time.' : next!.reason}</p>}
          </div>
        ))}
      </section>
      {o && <p className="px-1 text-[16px] leading-snug text-soft">{o.plan.text.startsWith('Done for today') ? `${o.plan.text.replace('Done for today. ', '')}.` : `Next: ${o.next.name}.`}</p>}
      {o?.recordsCard && (
        <section className="surface space-y-3 px-[18px] py-4">
          <p className="text-[16px] leading-snug">Want to add your best times from before? They’re never used as today’s weights, only to show how far back you are.</p>
          <div className="flex gap-2">
            <Button kind="fill" className="flex-1" onClick={() => nav.replace('records')}>
              Add records
            </Button>
            <Button kind="fill" className="flex-1" onClick={() => setMeta('recordsCardDone', true)}>
              Not now
            </Button>
          </div>
        </section>
      )}
    </GreenPage>
  );
}
