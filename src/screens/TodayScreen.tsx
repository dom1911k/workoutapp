import { useState, type ReactNode } from 'react';
import { SyncNotice } from '../components/SyncLine';
import { laptop } from '../lib/mode';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { Check, ScanLine } from 'lucide-react';
import { AddSheet, MissingCard, numbers, useFoodDay, UsualRow } from '../components/FoodSheets';
import { FoodFlow } from '../components/FoodFlow';
import { LowBody, useTooLittle } from '../components/EatCards';
import { leftSentence, mealTargetText, useDayTargets } from '../components/Targets';
import { logOffer, offerWord, potFacts, PotLines, PotSheet } from '../components/PotSheet';
import { toast } from '../components/Toast';
import { dayPicture } from '../engine/targets';
import { confirmPlanned, logFromPot, saveEntry, undoLog } from '../lib/food';
import { potsFor, type OpenPot } from '../lib/pots';
import { lightTap } from '../lib/haptics';
import { Gear } from '../components/Gear';
import { ActiveCard, OfferCards } from '../components/TrainCards';
import { Button, Hero, List, RoundButton, Screen, Section, Skeleton } from '../components/ui';
import { UpdateNotice } from '../components/Updates';
import { useWeight, WeighInCard } from '../components/WeighIn';
import { WeekDots } from '../components/Week';
import { Breakfast, Dinner, Night, Plate, RackArt, Scale } from '../components/Drawings';
import { askAboutYesterday, mealNumbers, nextMeal, totals, usualFor } from '../engine/food';
import { SIZE_MINUTES, SNACK_BEFORE_TRAINING_H, TODAY_HOURS, VACATION_SESSION_MIN, WEIGH_IN_UNTIL_HOUR } from '../engine/tuning';
import { addDays, afterMidnight, dayKey } from '../lib/day';
import { fmtWeight } from '../lib/num';
import { activityLine } from '../engine/activities';
import { activitiesBetween } from '../lib/activities';
import { trainOverview } from '../lib/overview';
import { todaySteer } from '../lib/phases';
import { reachedGoal } from '../lib/goals';
import { planFree, startSession } from '../lib/session';
import { AteBody, BackHomeBody, EndBody, GapBody, IllBody, ProposalBody, ReviewBody } from '../components/SteerCards';
import { ReachedBody } from './GoalsScreen';
import { CameraBody, FillCardBody, FillSheet, fillWord, RangeBody } from '../components/AiSheets';
import { dayRange } from '../engine/ai';
import type { Entry } from '../engine/food';
import { closeNoteCard, noteCardNow } from '../lib/lookback';
import { NoteBody, noteTitle } from './LookBackScreens';

const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long' });
/** "Thursday". Until 04:00 the day before still counts, and the line under it says so. */
const weekday = (day: string) => WEEKDAY.format(new Date(`${day}T12:00`));

const hhmm = (t = Date.now()) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

interface Card {
  key: string;
  label: string;
  right?: string;
  /** What the big card says and shows. Without a title it takes the label. */
  title?: ReactNode;
  sub?: ReactNode;
  art?: ReactNode;
  /** `first`: the first open card is the big green one, with the one apricot button (§10.6). */
  body: (first: boolean) => ReactNode;
}

/** The drawing for a usual meal: the bowl of oats for oats, the plate for anything else. */
const mealArt = (name: string) => (/\boat|porridge|muesli|müsli|hafer/i.test(name) ? <Breakfast /> : <Plate />);

/**
 * §10.1 Today changes with the day. Never more than 3 open cards: the first is the big green one,
 * the others are white. Finished things shrink to one line. The phase and the week's dots are
 * always at the top.
 */
export function TodayScreen({ nav, now: fixed }: { nav: Nav; now?: number }) {
  const now = fixed ?? Date.now();
  const today = dayKey(now);
  const yesterday = addDays(today, -1);
  const o = useLiveQuery(() => trainOverview(fixed ?? Date.now()), [today, fixed]);
  const f = useFoodDay(today);
  const y = useFoodDay(yesterday);
  const w = useWeight();
  const tg = useDayTargets(today);
  const low = useTooLittle(f?.anchors);
  const s = useLiveQuery(() => todaySteer(fixed ?? Date.now()), [today, fixed]);
  const reached = useLiveQuery(async () => (await reachedGoal(today)) ?? null, [today]);
  const note = useLiveQuery(async () => (await noteCardNow(today)) ?? null, [today]);
  const other = useLiveQuery(() => activitiesBetween(today, today), [today]);
  const [add, setAdd] = useState<string | null>(null);
  const [scan, setScan] = useState<string | null>(null);
  const [fillId, setFillId] = useState<string | null>(null);
  const [pot, setPot] = useState<{ o: OpenPot; meal: string } | null>(null);
  // Right after the day turns, the overview can still be yesterday's for a moment.
  if (o === undefined || o.today !== today || !f || !y || !w || !tg || low === undefined || !s || reached === undefined || note === undefined) return <Screen title={weekday(today)} right={<Gear nav={nav} />}><Skeleton /></Screen>;
  if (!o) return null;

  const hour = new Date(now).getHours() + (afterMidnight(now) ? 24 : 0);
  const time = hhmm(now);
  const open: Card[] = [];
  const done: string[] = [];

  const paused = s.st.now?.paused;
  const tracking = tg.t?.tracking ?? 'full';
  const mealOf = (id: string) => f.anchors.find((a) => a.id === id)?.name ?? 'Between meals';
  // §6.6 photos taken and not filled in yet, today: one card each, after the next meal.
  const fillCards: Card[] = f.entries
    .filter((e) => e.fill)
    .map((e: Entry) => ({ key: `fill-${e.id}`, label: mealOf(e.meal), right: fillWord(e.fill!), body: (first) => <FillCardBody e={e} first={first} onOpen={() => setFillId(e.id)} /> }));
  const doneLine = (name: string, mine: Entry[]) => {
    const food = mine.filter((e) => e.kind === 'food' && !e.fill);
    if (food.length) return paused ? `${name}: ${food.map((e) => (e.name ?? 'ate').toLowerCase()).join(', ')}` : `${name}: ${food.map((e) => e.name ?? 'food').join(', ')}, ${numbers(totals(food))}`;
    if (mine.some((e) => e.fill)) return undefined;
    return `${name}: ${mine[0].kind === 'skipped' ? 'skipped' : 'don’t know'}`;
  };

  // §6.7 after 5+ days without an entry: one question first, nothing else.
  if (s.gap && !o.active) {
    open.push({ key: 'gap', label: 'Welcome back', sub: `${s.gap.days} days without an entry`, body: (first) => <GapBody gap={s.gap!} first={first} /> });
  } else if (paused && !(o.active && !o.stale)) {
    // §6.7 on a pause: no weigh-ins, no review, nothing expected.
    if (s.backHome) open.push({ key: 'home', label: 'Vacation', right: 'return day', title: 'Back home?', sub: 'Today is the day you planned to be back.', body: (first) => <BackHomeBody st={s.st} nav={nav} first={first} /> });
    if (paused.kind === 'ill') open.push({ key: 'ill', label: 'Ill', title: 'Get well', sub: 'Nothing to do here.', body: (first) => <IllBody nav={nav} first={first} /> });
    else {
      const logged = new Set(f.entries.map((e) => e.meal));
      const next = paused.level !== 'off' ? nextMeal(f.anchors, hhmm(now), logged) : undefined;
      if (next && paused.level === 'camera') open.push({ key: `photo-${next.id}`, label: next.name, right: next.time, art: <Plate />, body: (first) => <CameraBody day={today} meal={next.id} name={next.name} first={first} onFill={setFillId} /> });
      else if (next) open.push({ key: `ate-${next.id}`, label: next.name, right: next.time, art: <Plate />, body: (first) => <AteBody meal={next.id} name={next.name} first={first} /> });
      if (paused.level === 'camera') {
        open.push(...fillCards);
        const r = dayRange(f.entries);
        if (r) open.push({ key: 'range', label: 'Today, roughly', body: () => <RangeBody r={r} /> });
      }
      if (!o.trainedToday)
        open.push({
          key: 'band',
          label: 'If you feel like it',
          body: () => (
            <div className="space-y-2">
              <p className="text-[16px] leading-snug">A {VACATION_SESSION_MIN[0]}–{VACATION_SESSION_MIN[1]} minute session with bands or bodyweight fills a dot. Nothing is expected.</p>
              <Button kind="fill" className="w-full" onClick={async () => nav.open('workout', { id: await startSession(await planFree()) })}>
                Free session
              </Button>
            </div>
          ),
        });
      for (const a of f.anchors) {
        const mine = f.entries.filter((e) => e.meal === a.id && !e.planned);
        const line = mine.length ? doneLine(a.name, mine) : undefined;
        if (line) done.push(line);
      }
    }
    if (o.trainedToday) done.push('Workout done');
  } else if (o.active && !o.stale) {
    // During a session: only "Back to your workout".
    open.push({ key: 'workout', label: 'Workout', title: `${o.active.name} is open`, sub: `since ${hhmm(o.active.startedAt)}`, art: <RackArt />, body: () => <ActiveCard nav={nav} o={o} bare /> });
  } else {
    if (o.active) open.push({ key: 'stale', label: 'Open workout', body: () => <ActiveCard nav={nav} o={o} /> });

    // Planned meals aren't eaten yet: they stay the next meal, with "Ate it" (§6.2).
    const logged = new Set(f.entries.filter((e) => !e.planned).map((e) => e.meal));
    const t = totals(f.entries);
    const picture = tg.t ? dayPicture(tg.t, f.anchors, f.entries, time) : undefined;
    const missingY = hour < WEIGH_IN_UNTIL_HOUR ? askAboutYesterday(y.anchors, y.entries) : [];
    const weighed = w.all.find((x) => x.day === today);
    const lastFood = f.entries.filter((e) => e.kind === 'food' && !e.planned).pop()?.at;
    const planMins = o.settings.time ? mins(o.settings.time) : undefined;
    const beforeTraining = o.plan.training && !o.trainedToday && planMins !== undefined && mins(time) >= planMins - 180;
    const snack = beforeTraining && (lastFood === undefined ? hour >= 12 : now - lastFood > SNACK_BEFORE_TRAINING_H * 3_600_000);
    const allLogged = f.status === 'complete';

    const planned = o.plan.text.includes('planned') ? `planned ${o.settings.time ?? ''}`.trim() : undefined;
    const minutes = `${SIZE_MINUTES[o.settings.size ?? 'full'].join('–')} min`;
    const sessionCard: Card = {
      key: 'train',
      label: o.next.name,
      right: planned ?? minutes,
      sub: planned ? (
        <>
          {planned.replace(/^p/, 'P')}
          <br />
          {minutes}
        </>
      ) : (
        minutes
      ),
      art: <RackArt />,
      body: (first) => (
        <div className="space-y-3">
          <OfferCards o={o} />
          {snack && <p className="text-[16px] leading-snug">Nothing logged for {SNACK_BEFORE_TRAINING_H}+ hours. If you haven’t eaten, a small snack first makes the session easier.</p>}
          <Button kind={first ? 'primary' : 'fill'} className="w-full" onClick={() => nav.open('start', { t: o.next.id })}>
            Get ready
          </Button>
        </div>
      ),
    };
    const mealCard = (id: string): Card => {
      const a = f.anchors.find((x) => x.id === id)!;
      const u = usualFor(f.usuals, id, today);
      const planned = f.entries.filter((e) => e.meal === id && e.planned);
      // §6.3 a pot cooked in the last days comes first at a main meal, but not at the day's first one.
      const left = a.main && !planned.length && !u && a.id !== f.anchors[0].id ? potsFor(f.pots, today)[0] : undefined;
      const ahead = picture?.ahead.find((x) => x.anchor.id === id);
      // §10.1 midday: lunch with its target. Evening: what's left today, in one sentence.
      const line = tracking === 'light' && tg.t ? `Protein so far: ${Math.round(t.protein)} of ${tg.t.protein} g.` : picture && tg.t ? (hour >= TODAY_HOURS.evening ? leftSentence(picture, tg.t) : ahead && !picture.comesInLow ? mealTargetText(ahead) : leftSentence(picture, tg.t)) : hour >= TODAY_HOURS.evening && (t.kcal > 0 || t.protein > 0) ? `So far today: ${numbers(t)}.` : undefined;
      const name = a.name.toLowerCase();
      const names = planned.map((e) => e.name ?? 'Meal').join(', ');
      const ateIt = async () => {
        lightTap();
        for (const e of planned) await confirmPlanned(e);
        toast(`${a.name} logged.`, { undo: () => void Promise.all(planned.map((e) => saveEntry(e))) });
      };
      // What the big card says. In a white card the same facts are small lines of text.
      const [title, facts, art] = planned.length
        ? [names, [`Planned for ${name}`, numbers(totals(planned.map((e) => ({ ...e, planned: false }))))], <Dinner key="art" />]
        : u
          ? [u.name, [`Your usual ${name}`, numbers(mealNumbers(u.items))], mealArt(u.name)]
          : left
            ? [left.pot.name, potFacts(left, today), <Dinner key="art" />]
            : [a.main ? `What’s for ${name}?` : a.name, line ? [line] : [], <Plate key="art" />];
      return {
        key: `meal-${id}`,
        label: a.name,
        right: a.time,
        title,
        sub: facts.map((x) => <span key={x} className="block">{x}</span>),
        art,
        body: (first) => (
          <div className="space-y-3">
            {line && !(first && facts[0] === line) && <p className={`leading-snug ${first ? 'text-[15px] text-soft' : 'text-[16px]'}`}>{line}</p>}
            {planned.length > 0 ? (
              <>
                {!first &&
                  planned.map((e) => (
                    <p key={e.id} className="text-[17px] leading-snug">
                      <b>{e.name ?? 'Meal'}</b>
                      <span className="block text-[15px] text-soft">planned, {numbers(e)}</span>
                    </p>
                  ))}
                <Button kind={first ? 'primary' : 'fill'} className="w-full" onClick={() => void ateIt()}>
                  <Check size={22} strokeWidth={2.4} aria-hidden /> Ate it
                </Button>
              </>
            ) : u ? (
              <UsualRow u={u} day={today} main={a.main} big={first} />
            ) : (
              <>
                {left && (
                  <>
                    {!first && <PotLines o={left} day={today} />}
                    <div className="flex gap-2">
                      <Button kind={first ? 'primary' : 'fill'} className="flex-[2]" onClick={() => void logOffer(left, id, today)}>
                        Ate {offerWord(left).toLowerCase()}
                      </Button>
                      <Button kind="fill" className="flex-1" onClick={() => setPot({ o: left, meal: id })}>
                        Other
                      </Button>
                    </div>
                  </>
                )}
                <div className="flex gap-2">
                  <Button kind={first && !left ? 'primary' : 'fill'} className="flex-1" onClick={() => setAdd(id)}>
                    Add {name}
                  </Button>
                  {!laptop && <RoundButton icon={ScanLine} label="Scan a pack" onClick={() => setScan(id)} className={first && !left ? '!h-15 !w-15' : '!h-13 !w-13 in-[.on-hero]:!h-14 in-[.on-hero]:!w-14'} />}
                </div>
              </>
            )}
          </div>
        ),
      };
    };

    // Late evening with everything logged: "That's it for today." Nothing else.
    if (hour >= TODAY_HOURS.late && allLogged && !o.active) {
      open.length = 0;
      open.push({ key: 'night', label: 'Today', title: 'That’s it for today', body: () => null });
    } else {
      // §10.1 review day, from midday: the review, on top.
      if (s.review) open.push({ key: 'review', label: 'Weekly review', body: (first) => <ReviewBody nav={nav} first={first} day={s.review!.day} /> });
      if (hour < WEIGH_IN_UNTIL_HOUR && !weighed) open.push({ key: 'weigh', label: 'Weigh-in', title: 'Step on the scale', sub: w.collecting ?? (w.last ? `Trend ${fmtWeight(w.last.trend)} kg` : undefined), art: <Scale />, body: (first) => <WeighInCard primary={first} bare={first} /> });
      // Tracking Off in this phase: weigh-ins only, no meal cards.
      const next = tracking === 'off' ? undefined : nextMeal(f.anchors, time, logged);
      // Before training: the session comes first.
      if (beforeTraining) open.push(sessionCard);
      if (next) open.push(mealCard(next.id));
      if (tracking !== 'off') open.push(...fillCards);
      // §6.5 a real alert, right after the next meal.
      if (low && tracking === 'full') open.push({ key: 'low', label: 'Eating too little', body: (first) => <LowBody anchors={f.anchors} low={low} first={first} /> });
      // §2 at the planned end of a phase; §3 a goal reached; the first plan, once.
      if (s.end) open.push({ key: 'end', label: s.end.reason === 'long-cut' ? 'A break?' : 'Phase ends', body: (first) => <EndBody q={s.end!} st={s.st} nav={nav} first={first} /> });
      if (reached) open.push({ key: 'reached', label: 'Goal reached', body: (first) => <ReachedBody v={reached} first={first} /> });
      if (s.proposal) open.push({ key: 'plan', label: 'Your plan', body: (first) => <ProposalBody st={s.st} nav={nav} first={first} /> });
      if (missingY.length && tracking !== 'off' && !s.afterGap) open.push({ key: 'missing', label: 'Yesterday', body: (first) => <MissingCard day={yesterday} missing={missingY} first={first} /> });
      if (!beforeTraining && o.plan.training && !o.trainedToday) open.push(sessionCard);
      // §6.7 right after a gap: one action, usually a Short session or the next meal. No backlog.
      if (s.afterGap) {
        const one = open.find((c) => c.key === 'train') ?? open.find((c) => c.key.startsWith('meal-'));
        open.length = 0;
        if (one) open.push(one);
      }
    }

    if (weighed) done.push(`Weighed in: ${fmtWeight(weighed.kg)} kg`);
    for (const a of f.anchors) {
      const mine = f.entries.filter((e) => e.meal === a.id && !e.planned);
      const line = mine.length ? doneLine(a.name, mine) : undefined;
      if (line) done.push(line);
    }
    if (o.trainedToday) {
      const s = o.done.filter((d) => d.day === today).pop();
      if (s) done.push(`${s.name} done. Next: ${o.next.name}`);
    }
  }

  // §5.8 only noted: no dot, no change to the plan.
  for (const a of other ?? []) done.push(activityLine(a));

  const shown = open.slice(0, 3);
  return (
    <Screen
      title={weekday(today)}
      meta={
        <button onClick={() => nav.open('phase')} className="-mb-2 block max-w-full truncate pb-2 text-left active:opacity-60">
          {afterMidnight(now) ? 'after midnight, the day before still counts' : o.phase}
        </button>
      }
      right={
        <>
          <WeekDots {...o.dots} onClick={() => nav.open('phase')} />
          <Gear nav={nav} />
        </>
      }
    >
      <UpdateNotice />
      <SyncNotice onOpen={() => nav.open('sync')} />
      {shown.map((c, i) => (
        <div key={c.key} data-card>
          {i ? (
            <Section label={c.label} right={c.right}>
              {c.body(false)}
            </Section>
          ) : c.key === 'night' ? (
            <Hero title={c.title} className="overflow-hidden">
              <div className="-mx-5 -mb-5">
                <Night />
              </div>
            </Hero>
          ) : (
            <Hero title={c.title ?? c.label} sub={c.sub ?? c.right} art={c.art}>
              {c.body(true)}
            </Hero>
          )}
        </div>
      ))}
      {!o.active && !o.trainedToday && !paused && !s.gap && !shown.some((c) => c.key === 'train') && (
        <List>
          <div className="flex min-h-16 items-center gap-3 py-2">
            <p className="flex-1 text-[16px] leading-snug">{o.plan.text}.</p>
            {/* §10.3: today's workout is always two taps away, even when its card isn't open yet. */}
            {o.plan.training && (
              <Button kind="fill" className="-mr-1.5 shrink-0" onClick={() => nav.open('start', { t: o.next.id })}>
                Get ready
              </Button>
            )}
          </div>
        </List>
      )}
      {note && (
        // §9: one of my own notes, as I wrote it. Not one of the 3 cards, and no comment from the app.
        <Section label="Your note" right={noteTitle(note, today)}>
          <NoteBody n={note} />
          <Button kind="quiet" className="w-full" onClick={() => void closeNoteCard()}>
            Close
          </Button>
        </Section>
      )}
      {done.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="px-1 text-[17px]">Done</h2>
          <ul className="surface rows px-4">
            {done.map((d) => (
              <li key={d} className="flex min-h-13 items-center gap-3 py-2.5 text-[16px] leading-snug">
                <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-ink text-bg" aria-hidden>
                  <Check size={15} strokeWidth={3} />
                </span>
                <span className="min-w-0 flex-1">{d}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {pot && (
        <PotSheet
          open={[pot.o]}
          day={today}
          onClose={() => setPot(null)}
          onLog={async ({ share, from }) => {
            const e = await logFromPot(from!, share, pot.meal, today);
            lightTap();
            toast(`${e.name} logged.`, { undo: () => undoLog(e) });
            setPot(null);
          }}
        />
      )}
      {add && <AddSheet day={today} meal={add} onClose={() => setAdd(null)} />}
      {fillId && <FillSheet id={fillId} mealName={mealOf(f.entries.find((e) => e.id === fillId)?.meal ?? '')} onClose={() => setFillId(null)} />}
      {scan && <FoodFlow start="scan" target={{ kind: 'log', day: today, meal: scan, mealName: f.anchors.find((a) => a.id === scan)?.name ?? 'Meal' }} onClose={() => setScan(null)} />}
    </Screen>
  );
}
