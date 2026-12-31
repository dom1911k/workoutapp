import type { ReactNode } from 'react';
import type { Nav } from '../App';
import { addDays, dayKey } from '../lib/day';
import { getMeta, setMeta } from '../lib/db';
import type { Overview } from '../lib/overview';
import { discardSession, finishSession, type SessionRow } from '../lib/session';
import { easyLine } from '../engine/phases';
import { oneMoreEasyWeek, sameWeekAsked } from '../lib/phases';
import { restTimer } from '../lib/restTimer';
import { useLiveQuery } from '../lib/live';
import { fmtKg } from '../lib/num';
import type { ChangedDefault } from '../engine/programme';
import { answerSecondHeavy, changedNow, chooseForGood, defaultsSeen, gymIsRight, gymToCheck, saveGym, saveSettings, spreadNow, spreadSeen } from '../lib/training';
import type { LighterWhy } from '../engine/queue';
import { GYM_PRESET, LIGHTER_WEEK_AFTER_WEEKS, SECOND_HEAVY } from '../engine/tuning';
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

const LIGHTER_WHY: Record<LighterWhy, string> = {
  dropping: 'Two main lifts dropped twice, and you’ve felt run down.',
  sore: 'Very sore before two workouts in a row.',
  weeks: `${LIGHTER_WEEK_AFTER_WEEKS} steady weeks without a break.`,
};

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
          <p>{LIGHTER_WHY[o.lighterWeekOffer]} A lighter week (half the sets, about 10 % less weight) lets the body catch up.</p>
          <div className="flex gap-2">
            <Button
              kind="fill"
              className="flex-1"
              onClick={async () => {
                await saveSettings({ ...o.settings, lighterWeekFrom: o.today, lighterWeekCountFrom: addDays(o.today, 7) });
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
      {o.secondHeavy && (
        <Box className="space-y-2.5">
          <p>
            {o.secondHeavy.name}: the same for {SECOND_HEAVY.weeks} weeks. A second heavy set? It takes the place of a lighter one.
          </p>
          <div className="flex gap-2">
            <Button
              kind="fill"
              className="flex-1 !px-2"
              onClick={async () => {
                const before = await getMeta('secondHeavy', {});
                await answerSecondHeavy(o.secondHeavy!.id, 'yes');
                toast(`Two heavy sets from now on for ${o.secondHeavy!.name}.`, { undo: () => setMeta('secondHeavy', before) });
              }}
            >
              Yes, two
            </Button>
            <Button kind="fill" className="flex-1 !px-2" onClick={() => void answerSecondHeavy(o.secondHeavy!.id, 'no')}>
              One is enough
            </Button>
          </div>
        </Box>
      )}
    </>
  );
}

/** §5.2 told once each: check the dumbbells in My gym, which exercises light dumbbells change (30 December 2026), and the three that spread the sets better (31 December 2026). */
export function GymCards() {
  const gym = useLiveQuery(() => gymToCheck(), []);
  const changed = useLiveQuery(() => changedNow(), []);
  const spread = useLiveQuery(() => spreadNow(), []);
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
  if (changed?.length)
    return (
      <ChangeList label="Better with light dumbbells" changes={changed} seen={defaultsSeen}>
        Your dumbbells are too light for {changed.length > 1 ? 'some exercises' : 'one exercise'} in your programme, so there’s something else now.
      </ChangeList>
    );
  if (!spread?.length) return null;
  return (
    <ChangeList label={spread.length > 1 ? `${['', '', 'Two', 'Three'][spread.length]} new exercises` : 'One new exercise'} changes={spread} seen={spreadSeen}>
      Your sets are spread more evenly now: {listed(spread.map((c) => GAINS[c.slot]).filter(Boolean))} got less than the rest. No extra sets, no extra time.
    </ChangeList>
  );
}

/** What each of the new slots of 31 December 2026 is for. */
const GAINS: Record<string, string> = { 'upper-a/vpush': 'chest', 'upper-b/rear': 'the side of the shoulders', 'lower-b/single': 'the back of the thighs' };
const listed = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : (xs[0] ?? ''));

/** Exercises that changed without my doing: each can stay the old one. */
function ChangeList({ label, changes, seen, children }: { label: string; changes: ChangedDefault[]; seen: () => Promise<unknown>; children: ReactNode }) {
  return (
    <Section label={label}>
      <p className="text-[16px] leading-snug">{children}</p>
      <div>
        {changes.map((c) => (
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
      <Button kind="fill" className="w-full" onClick={() => void seen()}>
        Fine with me
      </Button>
    </Section>
  );
}
