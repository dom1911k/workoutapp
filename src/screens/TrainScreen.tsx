import { useState } from 'react';
import { Dumbbell, Flag, Footprints, History, ListOrdered, ListPlus } from 'lucide-react';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { ActivitySheet } from '../components/ActivitySheet';
import { RackArt } from '../components/Drawings';
import { ActiveCard, OfferCards } from '../components/TrainCards';
import { toast } from '../components/Toast';
import { Button, Heading, Hero, Screen, Section, Skeleton, Tile } from '../components/ui';
import { WeekDots } from '../components/Week';
import { fill } from '../engine/programme';
import { SIZE_MINUTES } from '../engine/tuning';
import { setMeta } from '../lib/db';
import { trainOverview } from '../lib/overview';
import { planFree, startSession } from '../lib/session';
import { fillContext } from '../lib/training';

/** §10.2 Train: the next session with its sizes and a start button, the queue, programme, exercises, history. */
export function TrainScreen({ nav }: { nav: Nav }) {
  const o = useLiveQuery(() => trainOverview(), []);
  const [activity, setActivity] = useState(false);
  const names = useLiveQuery(async () => {
    if (!o) return [];
    const blocks = fill(o.next, await fillContext());
    return blocks.map((b) => b.map((f) => f.exercise.name).join(' with ').toLowerCase());
  }, [o?.next.id]);
  if (!o) return <Screen title="Train" ><Skeleton /></Screen>;

  // "Planned for around 18:30", "Probably tomorrow", "Rest day": the plan without the name, which is the title.
  const plan = o.plan.text
    .replace(/^(Rest day|Done for today)\. (Next: .*, )/, '$2')
    .replace('Next: ', '')
    .replace(o.next.name, '')
    .replace(/^[ ,.]+|[ ,.]+$/g, '')
    .replace(/^./, (c) => c.toUpperCase());
  return (
    <Screen title="Train" right={<WeekDots {...o.dots} onClick={() => nav.open('phase')} />}>
      {o.active ? (
        <Hero title={o.stale ? 'Open workout' : `${o.active.name} is open`} art={o.stale ? undefined : <RackArt />}>
          <ActiveCard nav={nav} o={o} bare />
        </Hero>
      ) : (
        <Hero title={`${o.next.name} is next`} sub={[plan, `${SIZE_MINUTES[o.settings.size ?? 'full'].join('–')} min`].filter(Boolean).join(', ')} art={<RackArt />}>
          {!!names?.length && <p className="!mt-3 text-[15px] leading-snug text-soft">{names.join(', ').replace(/^./, (c) => c.toUpperCase())}</p>}
          <OfferCards o={o} />
          <Button className="w-full" onClick={() => nav.open('start', { t: o.next.id })}>
            Get ready
          </Button>
          {o.plan.training && (
            <Button
              kind="quiet"
              className="!-mt-0 -mb-2 w-full"
              onClick={async () => {
                await setMeta('restDay', o.today);
                toast(`Rest day. ${o.next.name} waits for you.`, { undo: () => setMeta('restDay', null) });
              }}
            >
              Not today
            </Button>
          )}
        </Hero>
      )}

      {o.prefsCard && (
        <Section label="Your first week">
          <p className="text-[16px] leading-snug">These are the exercises of your first week. Anything you don’t want or can’t do right now gets swapped.</p>
          <Button kind="fill" className="w-full" onClick={() => nav.open('exercises', { week: '1' })}>
            Go through them
          </Button>
        </Section>
      )}

      {o.recordsCard && (
        <Section label="Your best times">
          <p className="text-[16px] leading-snug">Want to add your old records? They’re never used as today’s weights, only to show the way back.</p>
          <div className="flex gap-2">
            <Button kind="fill" className="flex-1" onClick={() => nav.open('records')}>
              Add records
            </Button>
            <Button kind="fill" className="flex-1" onClick={() => setMeta('recordsCardDone', true)}>
              Not now
            </Button>
          </div>
        </Section>
      )}

      <section className="space-y-2.5">
        <Heading right="nothing is overdue">Or do another one</Heading>
        <div className="grid grid-cols-3 gap-2">
          {o.queue.slice(1).map((t) => (
            <Button key={t.id} kind="fill" disabled={!!o.active} className="!min-h-14 !px-1" onClick={() => nav.open('start', { t: t.id })}>
              {t.name}
            </Button>
          ))}
        </div>
      </section>

      <section className="space-y-2.5">
        <Heading>Something else</Heading>
        <div className="grid grid-cols-2 gap-2">
          <Tile
            icon={ListPlus}
            onClick={async () => {
              if (o.active) return nav.open('workout', { id: o.active.id });
              const id = await startSession(await planFree());
              nav.open('workout', { id });
            }}
          >
            Free session
          </Tile>
          <Tile icon={Footprints} onClick={() => setActivity(true)}>
            Hike or bike
          </Tile>
        </div>
      </section>

      <section className="space-y-2.5">
        <Heading>Look up</Heading>
        <div className="grid grid-cols-2 gap-2">
          <Tile icon={History} onClick={() => nav.open('history')}>
            History
          </Tile>
          <Tile icon={Dumbbell} onClick={() => nav.open('exercises')}>
            Exercises
          </Tile>
          <Tile icon={Flag} onClick={() => nav.open('best')}>
            Best times
          </Tile>
          <Tile icon={ListOrdered} onClick={() => nav.open('trainingSettings')}>
            Programme
          </Tile>
        </div>
      </section>
      {activity && <ActivitySheet onClose={() => setActivity(false)} />}
    </Screen>
  );
}
