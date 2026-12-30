import { useState } from 'react';
import type { Nav } from '../App';
import { Switch } from '../components/inputs';
import { toast } from '../components/Toast';
import { Button, Empty, Screen, Section, Skeleton } from '../components/ui';
import { answerFresh, freshNow } from '../lib/fresh';
import { useLiveQuery } from '../lib/live';

/** §5.2 the accessories of the programme, each with one alternative. Everything stays unless I switch it. */
export function FreshScreen({ nav }: { nav: Nav }) {
  const data = useLiveQuery(async () => (await freshNow()) ?? null, []);
  const [on, setOn] = useState<Record<string, string>>({});
  if (data === undefined) return <Screen title="New accessories" onBack={nav.back}><Skeleton /></Screen>;
  if (!data)
    return (
      <Screen title="New accessories" onBack={nav.back}>
        <Empty label="Nothing to choose" title="Everything stays as it is">
          <p>In a workout you can still swap any exercise, for today or for good.</p>
        </Empty>
      </Screen>
    );
  const n = Object.keys(on).length;
  const sessions = [...new Set(data.options.map((x) => x.session))];
  return (
    <Screen title="New accessories" subtitle="Everything stays unless you switch it. Main lifts aren’t in here." onBack={nav.back}>
      {sessions.map((name) => (
        <Section key={name} label={name}>
          <div>
            {data.options
              .filter((x) => x.session === name)
              .map((x) => {
                const swap = !!on[x.slot];
                const [big, small] = swap ? [x.other, x.now] : [x.now, x.other];
                return (
                  <button
                    key={x.slot}
                    role="switch"
                    aria-checked={swap}
                    aria-label={`${x.other.name} instead of ${x.now.name}`}
                    onClick={() => setOn(({ [x.slot]: was, ...rest }) => (was ? rest : { ...rest, [x.slot]: x.other.id }))}
                    className="flex min-h-16 w-full items-center gap-3 border-t border-line py-2.5 text-left first:border-t-0 active:opacity-60"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] leading-snug font-bold">{big.name}</span>
                      <span className="block text-[15px] leading-snug text-soft">
                        {swap ? 'instead of' : 'or'} {/^(Pallof|Romanian)/.test(small.name) ? small.name : small.name.charAt(0).toLowerCase() + small.name.slice(1)}
                      </span>
                    </span>
                    <Switch on={swap} />
                  </button>
                );
              })}
          </div>
        </Section>
      ))}
      <p className="px-1 text-[15px] leading-snug text-soft">
        The old ones keep their history, so you can go back to them at your old weight.
        {data.without > 0 && ` ${data.without === 1 ? 'One more stays: it' : `${data.without} more stay: they`} changed not long ago, or nothing else fits right now.`}
      </p>
      <Button
        big
        className="w-full"
        onClick={async () => {
          const undo = await answerFresh(data.phaseId, on);
          toast(n ? `${n} new ${n === 1 ? 'exercise' : 'exercises'} from your next workout.` : 'Everything stays.', { undo });
          nav.back();
        }}
      >
        {n ? `Swap ${n}` : 'Keep them all'}
      </Button>
    </Screen>
  );
}
