import type { Nav } from '../App';
import { dayKey } from '../lib/day';
import { setMeta } from '../lib/db';
import type { Overview } from '../lib/overview';
import { discardSession, finishSession, type SessionRow } from '../lib/session';
import { easyLine } from '../engine/phases';
import { oneMoreEasyWeek, sameWeekAsked } from '../lib/phases';
import { restTimer } from '../lib/restTimer';
import { useLiveQuery } from '../lib/live';
import { fmtKg } from '../lib/num';
import { changedNow, chooseForGood, defaultsSeen, gymIsRight, gymToCheck, saveGym, saveSettings } from '../lib/training';
import { GYM_PRESET } from '../engine/tuning';
import { ask } from './Confirm';
import { toast } from './Toast';
import { Box, Button, QuietRow, Section } from './ui';

const time = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/**
 * §5.7: a workout still open. Within 3 hours: back to it. Left open longer: Finish it or Discard,
 * asked once, without blame. `bare` on the big card, whose title already says which one.
 */
export function ActiveCard({ nav, o, bare }: { nav: Nav; o: Overview; bare?: boolean }) {
  const s = o.active!;
  if (!o.stale)
    return (
      <div className="space-y-3">
        {!bare && (
          <p className="text-[17px] leading-snug">
            <b>{s.name}</b> is open, started at {time(s.startedAt)}.
          </p>
        )}
        <Button className="w-full" onClick={() => nav.open('workout', { id: s.id })}>
          Back to your workout
        </Button>
        <QuietRow
          items={[
            [
              'Finish here',
              async () => {
                await restTimer.skip().catch(() => undefined);
                const done = await finishSession(s);
                if (done.status === 'done') nav.open('end', { id: s.id });
                else toast('Nothing was logged, so nothing is kept.');
              },
            ],
          ]}
        />
      </div>
    );
  return <StaleCard nav={nav} s={s} />;
}

function StaleCard({ nav, s }: { nav: Nav; s: SessionRow }) {
  return (
    <div className="space-y-3">
      <p className="text-[17px] leading-snug">
        <b>{s.name}</b> from {s.day === dayKey() ? 'today' : s.day} was left open. The last set was at {time(s.touchedAt)}.
      </p>
      <div className="flex gap-2">
        <Button
          className="flex-1"
          onClick={async () => {
            const done = await finishSession(s);
            if (done.status === 'done') nav.open('end', { id: s.id });
          }}
        >
          Finish it
        </Button>
        <Button
          kind="fill"
          className="flex-1"
          onClick={async () => {
            if (await ask({ title: 'Discard this workout?', text: 'Its sets are deleted. This can’t be undone.', action: 'Discard', danger: true })) {
              await discardSession(s);
              toast('Workout discarded.');
            }
          }}
        >
          Discard
        </Button>
      </div>
    </div>
  );
}

/** §5.4 "One more easy week", from wherever it's offered. */
export const onceMore = () => void oneMoreEasyWeek().then((r) => r && toast(r.text, { undo: r.undo }));

/** §5.4 "Easy week 1 of 3. Half the sets, on purpose." */
export function EasyLine({ o }: { o: Overview }) {
  return o.easy ? <p className="text-[16px] leading-snug font-semibold">{easyLine(o.easy)}</p> : null;
}

/** §5.4 the same easy week again after "Very" sore twice, and the lighter week: offered, never forced. */
export function OfferCards({ o }: { o: Overview }) {
  return (
    <>
      {o.sameWeek && (
        <Box className="space-y-2.5">
          <p>Very sore twice this week. The same easy week once more?</p>
          <div className="flex gap-2">
            <Button
              kind="fill"
              className="flex-1 !px-2"
              onClick={async () => {
                const key = o.sameWeek!;
                const r = await oneMoreEasyWeek(o.today);
                await sameWeekAsked(key);
                if (r) toast(r.text, { undo: () => r.undo().then(() => sameWeekAsked(null)) });
              }}
            >
              Once more
            </Button>
            <Button kind="fill" className="flex-1 !px-2" onClick={() => void sameWeekAsked(o.sameWeek!)}>
              No, go on
            </Button>
          </div>
        </Box>
      )}
      {o.lighterWeekOffer && (
        <Box className="space-y-2.5">
          <p>Six steady weeks, or a few heavy sessions that felt hard. A lighter week (half the sets, about 10% less weight) lets the body catch up.</p>
          <div className="flex gap-2">
            <Button
              kind="fill"
              className="flex-1"
              onClick={async () => {
                await saveSettings({ ...o.settings, lighterWeekFrom: o.today });
                toast('Lighter week for the next 7 days.');
              }}
            >
              Lighter week
            </Button>
            <Button kind="fill" className="flex-1" onClick={() => setMeta('lighterWeekDismissed', o.today)}>
              Not now
            </Button>
          </div>
        </Box>
      )}
    </>
  );
}

/** §5.2 told once each (30 December 2026): check the dumbbells in My gym, and which exercises light dumbbells change. */
export function GymCards() {
  const gym = useLiveQuery(() => gymToCheck(), []);
  const changed = useLiveQuery(() => changedNow(), []);
  const has = gym?.dumbbells.kind === 'adjustable' ? gym.dumbbells : undefined;
  if (gym && has)
    return (
      <Section label="Check your dumbbells">
        <p className="text-[16px] leading-snug">
          Rack has them down as {fmtKg(has.min)} to {fmtKg(has.max)} kg each. That was only a guess at the start. How heavy do yours go?
        </p>
        <div className="flex gap-2">
          <Button
            kind="fill"
            className="flex-1 !px-2"
            onClick={async () => {
              await saveGym({ ...gym, dumbbells: { ...has, max: GYM_PRESET.dumbbells.max } });
              await gymIsRight();
              toast(`Changed in My gym: ${fmtKg(has.min)} to ${GYM_PRESET.dumbbells.max} kg.`);
            }}
          >
            {GYM_PRESET.dumbbells.max} kg each
          </Button>
          <Button kind="fill" className="flex-1 !px-2" onClick={() => void gymIsRight()}>
            {fmtKg(has.max)} kg is right
          </Button>
        </div>
      </Section>
    );
  if (!changed?.length) return null;
  return (
    <Section label="Better with light dumbbells">
      <p className="text-[16px] leading-snug">Your dumbbells are too light for {changed.length > 1 ? 'some exercises' : 'one exercise'} in your programme, so there’s something else now.</p>
      <div>
        {changed.map((c) => (
          <div key={c.slot} className="flex items-center gap-3 border-t border-line py-2.5">
            <p className="min-w-0 flex-1 text-[16px] leading-snug font-bold tracking-[-0.012em]">
              {c.now.name}
              <span className="block text-[15px] font-medium tracking-normal text-soft">
                {c.session}, before: {c.was.name.toLowerCase()}
              </span>
            </p>
            <Button
              kind="fill"
              className="shrink-0 !px-4"
              onClick={async () => {
                const undo = await chooseForGood({ [c.slot]: c.was.id });
                toast(`${c.was.name} stays.`, { undo });
              }}
            >
              Keep the old one
            </Button>
          </div>
        ))}
      </div>
      <Button kind="fill" className="w-full" onClick={() => void defaultsSeen()}>
        Fine with me
      </Button>
    </Section>
  );
}
