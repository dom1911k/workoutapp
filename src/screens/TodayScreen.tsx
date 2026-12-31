import { useState, type ReactNode } from 'react';
import { Apple, ArrowUp, Camera, ChevronDown, ClipboardCheck, Dumbbell, Flag, Footprints, Play, Plus, Scale as ScaleIcon, Target, Utensils } from 'lucide-react';
import type { Nav } from '../App';
import { CameraBody, FillCardBody, FillSheet, fillWord, RangeBody } from '../components/AiSheets';
import { DoneToday, gapWords, MealCard, mealIcon, MealRow, type DoneItem } from '../components/DayCards';
import { Night, Plate, RackArt, Scale } from '../components/Drawings';
import { LowBody, useTooLittle } from '../components/EatCards';
import { AddSheet, eatenAt, EntrySheet, hhmm, mealName, MealSheet, MissingCard, useFoodDay } from '../components/FoodSheets';
import { Gear } from '../components/Gear';
import { AteBody, BackHomeBody, EndBody, GapBody, IllBody, PaceBody, ProposalBody, reviewWords } from '../components/SteerCards';
import { SyncNotice } from '../components/SyncLine';
import { andList, cameInLow, capital, endSentence, useDayTargets } from '../components/Targets';
import { toast } from '../components/Toast';
import { ActiveCard, OfferCards } from '../components/TrainCards';
import { Button, Heading, Hero, ItemRow, List, QuietRow, Screen, Section, Skeleton } from '../components/ui';
import { UpdateNotice } from '../components/Updates';
import { WeekDots } from '../components/Week';
import { useWeight, WeighInCard } from '../components/WeighIn';
import { activityLine } from '../engine/activities';
import { dayRange } from '../engine/ai';
import { askAboutYesterday, isSnack, nextMeal, type Entry } from '../engine/food';
import { inWords, shortName } from '../engine/foods';
import { decide, lastAte, mealsOver, PHOTO, REVIEW, TRAIN, WEIGH, YESTERDAY } from '../engine/now';
import { asksPace, PHASE_NAMES } from '../engine/phases';
import { dayPicture } from '../engine/targets';
import { topUpNow, topUpSentence } from '../engine/topUp';
import { TODAY_ROWS, VACATION_SESSION_MIN } from '../engine/tuning';
import { activitiesBetween } from '../lib/activities';
import { addDays, afterMidnight, dayKey } from '../lib/day';
import { setMeta } from '../lib/db';
import { reachedGoal } from '../lib/goals';
import { useLiveQuery } from '../lib/live';
import { closeNoteCard, noteCardNow } from '../lib/lookback';
import { fmtNum, fmtWeight } from '../lib/num';
import { trainOverview, type Overview } from '../lib/overview';
import { todaySteer, type TodaySteer } from '../lib/phases';
import { planFree, startSession } from '../lib/session';
import { bringUp, doingNow, later, notToday, taps as getTaps, yourDay } from '../lib/today';
import { couldTopUp, logTopUp } from '../lib/topUp';
import { useNow } from '../lib/useNow';
import { ReachedBody } from './GoalsScreen';
import { NoteBody, noteTitle } from './LookBackScreens';

const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long' });
/** "Thursday". Until 04:00 the day before still counts, and the line under it says so. */
const weekday = (day: string) => WEEKDAY.format(new Date(`${day}T12:00`));

/**
 * §10.1 Today shows one thing as the big card, and the rest of the day as quiet rows below it. What
 * comes first is decided in engine/now.ts, from what I've done, my order and my taps. What's done
 * shrinks to one line. The phase and the week's dots are always at the top.
 */
export function TodayScreen({ nav }: { nav: Nav }) {
  const now = useNow();
  const today = dayKey(now);
  const yesterday = addDays(today, -1);
  const o = useLiveQuery(() => trainOverview(), [today]);
  const f = useFoodDay(today);
  const y = useFoodDay(yesterday);
  const w = useWeight();
  const tg = useDayTargets(today);
  const low = useTooLittle(f?.anchors);
  const s = useLiveQuery(() => todaySteer(), [today]);
  const mine = useLiveQuery(async () => ({ day: await yourDay(), taps: await getTaps(today), topUps: await couldTopUp(today) }), [today]);
  const reached = useLiveQuery(async () => (await reachedGoal(today)) ?? null, [today]);
  const note = useLiveQuery(async () => (await noteCardNow(today)) ?? null, [today]);
  const other = useLiveQuery(() => activitiesBetween(today, today), [today]);
  const [add, setAdd] = useState<string | null>(null);
  const [edit, setEdit] = useState<Entry | null>(null);
  const [meal, setMeal] = useState<string | null>(null);
  const [fillId, setFillId] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [unfoldedOn, setUnfoldedOn] = useState('');
  // Right after the day turns, the overview can still be yesterday's for a moment.
  if (o === undefined || o.today !== today || !f || !y || !w || !tg || low === undefined || !s || !mine || reached === undefined || note === undefined) return <Screen title={weekday(today)} right={<Gear nav={nav} />}><Skeleton /></Screen>;
  if (!o) return null;

  const tracking = tg.t?.tracking ?? 'full';
  const missing = tracking === 'off' ? [] : askAboutYesterday(y.anchors, y.entries);

  // ---- Not part of the day itself: rows, opened one at a time ----
  const extras: { id: string; name: string; /** In "For later: your plan". */ word?: string; detail: string; icon: typeof Camera; art?: ReactNode; body: ReactNode }[] = [];
  if (tracking !== 'off')
    for (const e of f.entries.filter((x) => x.fill))
      extras.push({ id: `${PHOTO}${e.id}`, name: mealName(f.anchors, e.meal), detail: fillWord(e.fill!), icon: Camera, art: <Plate />, body: <FillCardBody e={e} first onOpen={() => setFillId(e.id)} /> });
  if (missing.length) extras.push({ id: YESTERDAY, name: 'Yesterday', detail: `${andList(missing.map((m) => m.name.toLowerCase()))} ${missing.length > 1 ? 'are' : 'is'} missing`, icon: Utensils, body: <MissingCard day={yesterday} missing={missing} /> });
  if (low && tracking === 'full') extras.push({ id: 'low', name: 'Eating too little', word: 'eating too little', detail: `${fmtNum(low.under)} kcal under for ${low.days} days`, icon: Utensils, body: <LowBody anchors={f.anchors} low={low} /> });
  if (s.end) {
    const name = PHASE_NAMES[s.st.now!.phase.type];
    extras.push({ id: 'end', name: s.end.reason === 'long-cut' ? 'A break?' : `The ${name} ends`, word: s.end.reason === 'long-cut' ? 'a break from the Cut' : `the ${name} ends`, detail: s.end.reason === 'long-cut' ? `after ${s.end.cutWeeks} weeks of cutting` : 'what comes next?', icon: Flag, body: <EndBody q={s.end} st={s.st} nav={nav} burn={s.burn} first /> });
  }
  if (asksPace(s.st.now)) extras.push({ id: 'pace', name: 'Your Cut starts', word: 'how fast the Cut goes', detail: 'how fast should it go?', icon: Flag, body: <PaceBody phase={s.st.now!.phase} first /> });
  if (reached) extras.push({ id: 'reached', name: 'Goal reached', word: 'a goal you reached', detail: reached.name, icon: Target, body: <ReachedBody v={reached} first /> });
  if (s.proposal) extras.push({ id: 'plan', name: 'Your plan', word: 'your plan', detail: 'a suggestion to look at', icon: Flag, body: <ProposalBody st={s.st} nav={nav} first /> });

  const weighed = w.all.find((x) => x.day === today);
  const doing = doingNow({ now, o, s, anchors: f.anchors, entries: f.entries, weighed: !!weighed, targets: tg.t, day: mine.day, taps: mine.taps, yesterday: missing.length > 0, extras: extras.map((x) => x.id).filter((id) => id !== YESTERDAY) });
  const d = decide(doing);
  const picture = tg.t ? dayPicture(tg.t, f.anchors, f.entries) : undefined;
  const trained = o.done.filter((x) => x.day === today);
  const trend = w.collecting ?? (w.last ? `Trend ${fmtWeight(w.last.trend)} kg` : undefined);
  const minutes = `about ${o.minutes} min`;
  const facts = [...(o.size === 'full' ? [`${o.exercises} exercises`] : []), minutes];

  // ---- Moving things around: every one with Undo ----
  const nameOf = (id: string) => (id === WEIGH ? 'Weigh-in' : id === TRAIN ? o.next.name : id === REVIEW ? 'Weekly review' : (extras.find((x) => x.id === id)?.name ?? mealName(f.anchors, id)));
  const up = (id: string) => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void bringUp(id);
  };
  const down = (id: string) => () => void later(id, f.anchors.some((a) => a.id === id)).then((undo) => toast(`${nameOf(id)} moved down.`, { undo }));
  const laterFor = (id: string) => (d.later ? down(id) : undefined);

  const big = (id: string) => {
    if (id === WEIGH)
      return (
        <Hero title="Step on the scale" sub={trend} art={<Scale />}>
          <WeighInCard primary bare />
          <QuietRow items={[d.later && ['Later', down(id)], ['Not today', () => void notToday(WEIGH).then((undo) => toast('No weigh-in today.', { undo }))]]} />
        </Hero>
      );
    if (id === REVIEW)
      return (
        <Hero title="Weekly review" sub={reviewWords(s.review!.day)}>
          <Button className="w-full" onClick={() => nav.open('review')}>
            Look at the week
          </Button>
          <QuietRow items={[d.later && ['Later', down(id)]]} />
        </Hero>
      );
    if (id === TRAIN) {
      const last = lastAte(f.entries);
      const hungry = tracking !== 'off' && (!last || now - last.at >= mine.day.gapH * 3_600_000);
      return (
        <Hero
          title={o.next.name}
          sub={facts.map((x) => <span key={x} className="block">{x}</span>)}
          art={<RackArt />}
        >
          <OfferCards o={o} />
          {hungry && <p className="text-[16px] leading-snug text-soft">{last ? `Nothing eaten for over ${mine.day.gapH} hours. A` : 'If you haven’t eaten yet, a'} small snack first makes the workout easier.</p>}
          <Button className="w-full" onClick={() => nav.open('start', { t: o.next.id })}>
            Get ready
          </Button>
          <QuietRow
            items={[
              d.later && ['Later', down(id)],
              o.workout === 'open' && ['Not today', () => void setMeta('restDay', today).then(() => toast(`Not today. ${o.next.name} waits for you.`, { undo: () => setMeta('restDay', null) }))],
            ]}
          />
        </Hero>
      );
    }
    const x = extras.find((e) => e.id === id);
    if (x)
      return (
        <Hero title={x.name} art={x.art}>
          {x.body}
          {/* The end of a phase has its own "Ask me later". */}
          <QuietRow items={[id !== 'end' && ['Later', down(id)]]} />
        </Hero>
      );
    const a = f.anchors.find((m) => m.id === id);
    return a && <MealCard f={f} a={a} day={today} t={tg.t} picture={picture} gap={d.why === 'gap' ? gapWords(f.anchors, f.entries, now, trained[trained.length - 1]?.endedAt) : undefined} onLater={laterFor(id)} />;
  };

  const row = (id: string) => {
    if (id === WEIGH) return <ItemRow key={id} icon={ScaleIcon} title="Weigh-in" detail="only before your first meal" onClick={() => up(id)} label="Weigh in now" action={{ icon: ArrowUp }} />;
    if (id === REVIEW) return <ItemRow key={id} icon={ClipboardCheck} title="Weekly review" detail="about 3 minutes" onClick={() => up(id)} action={{ icon: Play, label: 'Open the weekly review', on: () => nav.open('review') }} />;
    if (id === TRAIN) {
      const rest = o.workout === 'rest';
      // §10.1 after my last meal it doesn't lead by itself any more, but it's still there.
      const late = !rest && tracking !== 'off' && mealsOver(f.anchors, f.entries);
      return <ItemRow key={id} icon={Dumbbell} title={rest ? 'Rest day' : o.next.name} detail={rest ? `${o.next.name} is next, if you feel like it` : late ? 'still open if you feel like it' : facts.join(', ')} onClick={() => up(id)} action={{ icon: Play, label: `Get ready for ${o.next.name}`, on: () => nav.open('start', { t: o.next.id }) }} />;
    }
    const x = extras.find((e) => e.id === id);
    if (x) return <ItemRow key={id} icon={x.icon} title={x.name} detail={x.detail} onClick={() => up(id)} action={{ icon: ArrowUp }} />;
    const a = f.anchors.find((m) => m.id === id);
    return a && <MealRow key={id} f={f} a={a} day={today} card={d.one} picture={tracking === 'full' ? picture : undefined} onTap={() => up(id)} onAdd={() => setAdd(id)} />;
  };

  // ---- What I did ----
  const done: DoneItem[] = [];
  const firstMeal = f.entries.filter((e) => e.kind === 'food' && !e.planned)[0];
  if (weighed) {
    const before = firstMeal && f.anchors.find((a) => a.id === firstMeal.meal && !isSnack(a) && firstMeal.at > weighed.at);
    done.push({ key: 'weigh', at: weighed.at, icon: ScaleIcon, title: 'Weigh-in', detail: `${fmtWeight(weighed.kg)} kg${before ? `, before ${before.name.toLowerCase()}` : ''}`, word: 'weigh-in', on: () => nav.open('weight') });
  }
  for (const meal of new Set(f.entries.filter((e) => !e.planned && !e.fill).map((e) => e.meal))) {
    const es = f.entries.filter((e) => e.meal === meal && !e.planned && !e.fill);
    const food = es.filter((e) => e.kind === 'food');
    const name = mealName(f.anchors, meal);
    const time = food[0] && eatenAt(food[0]);
    const open = () => (food.length ? setMeal(meal) : setEdit(es[0]));
    done.push(
      food.length
        ? { key: meal, at: food[0].at, icon: mealIcon(f.anchors, meal), title: food.map((e, i) => (i ? inWords(e) : shortName(e))).join(', '), detail: time ? `${name} at ${time}` : name, word: name.toLowerCase(), on: open }
        : { key: meal, at: es[0].at, icon: mealIcon(f.anchors, meal), title: name, detail: es[0].kind === 'skipped' ? 'skipped' : 'don’t know', word: `${name.toLowerCase()} (${es[0].kind === 'skipped' ? 'skipped' : 'don’t know'})`, on: open },
    );
  }
  for (const x of trained) {
    const mins = x.endedAt ? Math.round((x.endedAt - x.startedAt) / 60_000) : 0;
    done.push({ key: x.id, at: x.endedAt ?? x.startedAt, icon: Dumbbell, title: x.name, detail: mins > 0 && !x.past ? `${mins} minutes, done at ${hhmm(x.endedAt!)}` : 'done', word: x.name, on: () => nav.open('session', { id: x.id }) });
  }
  // §5.8 only noted: no dot, no change to the plan.
  for (const a of other ?? []) done.push({ key: a.id, at: a.at, icon: Footprints, title: a.name, detail: activityLine(a).slice(a.name.length + 2), word: a.name.toLowerCase(), on: () => nav.open('history') });
  const single = weighed && done.length === 1 ? `Weighed in, ${fmtWeight(weighed.kg)} kg` : undefined;

  // §10.1 "That's it for today": the small things fold into one line. One of them goes by its name.
  const wordOf = (id: string) => (id === TRAIN ? 'an extra workout' : (extras.find((x) => x.id === id)?.word ?? nameOf(id).toLowerCase()));
  const unfolded = unfoldedOn === today;
  const folded = !unfolded && d.small.length > 0 && (d.small.length === 1 ? `For later: ${wordOf(d.small[0])}` : `${d.small.length} small things for later`);
  const room = d.snack && picture?.ahead.find((x) => x.anchor.id === d.snack);
  const top = d.snack && picture && tracking === 'full' ? topUpNow(picture, f.anchors, f.entries, mine.topUps) : undefined;
  // Eating too little for days is said once, by its own row.
  const words = tracking === 'full' && tg.t && picture && firstMeal && !(low && cameInLow(picture, tg.t)) ? endSentence(picture, tg.t) : undefined;

  const rows = [...d.rows, ...(unfolded ? d.small : [])].map(row).filter(Boolean);
  const shown = more || rows.length <= TODAY_ROWS + 1 ? rows : rows.slice(0, TODAY_ROWS);
  return (
    <Screen
      title={weekday(today)}
      meta={
        <button onClick={() => nav.open('phase')} className={`-mb-2 block max-w-full pb-2 text-left active:opacity-60 ${s.st.booked ? 'leading-snug' : 'truncate'}`}>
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
      <div key={d.one ?? 'done'} data-card className="space-y-4">
        {d.why === 'takeover' ? (
          <Takeover kind={d.one as 'gap' | 'pause' | 'workout'} nav={nav} o={o} s={s} entries={f.entries} anchors={f.anchors} today={today} onFill={setFillId} />
        ) : d.one ? (
          big(d.one)
        ) : (
          <Hero title="That’s it for today" sub={words} className="overflow-hidden">
            {d.snack && (
              <Button kind="fill" className="w-full !justify-start !px-[18px] !text-left !text-[16px]" onClick={() => (top ? void logTopUp(top, f.anchors, f.entries) : setAdd(d.snack!))}>
                <Apple size={20} strokeWidth={2} className="shrink-0" aria-hidden />
                <span className="flex-1 py-1 leading-snug">
                  There’s room for a snack{room && tracking === 'full' ? `, about ${fmtNum(room.kcal)}\u00a0kcal` : ''}
                  {top && <span className="block font-medium text-soft">{capital(topUpSentence(top))}</span>}
                </span>
                {top && <Plus size={22} strokeWidth={2.2} className="shrink-0" aria-hidden />}
              </Button>
            )}
            <div className="-mx-5 -mb-5">
              <Night />
            </div>
          </Hero>
        )}
      </div>
      {rows.length > 0 && (
        <section className="space-y-2.5">
          <Heading right={d.one && 'tap to do it first'}>Also today</Heading>
          <List round>
            {shown}
            {shown.length < rows.length && (
              <button onClick={() => setMore(true)} className="flex min-h-13 w-full items-center justify-center text-[16px] font-semibold text-soft active:opacity-60">
                {rows.length - shown.length} more
              </button>
            )}
          </List>
        </section>
      )}
      {folded && (
        <button onClick={() => setUnfoldedOn(today)} className="flex min-h-13 w-full items-center gap-2.5 rounded-[26px] py-1.5 pr-4 pl-4 text-left text-[16px] leading-snug font-semibold text-soft active:bg-fill">
          <span className="min-w-0 flex-1">{folded}</span>
          <ChevronDown size={20} strokeWidth={2} className="shrink-0" aria-hidden />
        </button>
      )}
      <DoneToday items={done} all={!d.one} single={single} />
      {note && (
        // §9: one of my own notes, as I wrote it. Below the list, and no comment from the app.
        <Section label="Your note" right={note.story ? note.when : noteTitle(note, today)}>
          <NoteBody n={note} line />
          <Button kind="quiet" className="w-full" onClick={() => void closeNoteCard()}>
            Close
          </Button>
        </Section>
      )}
      {add && <AddSheet day={today} meal={add} onClose={() => setAdd(null)} />}
      {meal && <MealSheet day={today} meal={meal} onClose={() => setMeal(null)} />}
      {edit && <EntrySheet entry={edit} anchors={f.anchors} onClose={() => setEdit(null)} />}
      {fillId && <FillSheet id={fillId} mealName={mealName(f.anchors, f.entries.find((e) => e.id === fillId)?.meal ?? '')} onClose={() => setFillId(null)} />}
    </Screen>
  );
}

/** What takes over the whole of Today: a workout that's open, a pause, or the question after days without an entry. */
function Takeover({ kind, nav, o, s, entries, anchors, today, onFill }: { kind: 'gap' | 'pause' | 'workout'; nav: Nav; o: Overview; s: TodaySteer; entries: Entry[]; anchors: Parameters<typeof nextMeal>[0]; today: string; onFill: (id: string) => void }) {
  // §6.7 after 5+ days without an entry: one question first, nothing else.
  if (kind === 'gap')
    return (
      <Hero title="Welcome back" sub={`${s.gap!.days} days without an entry`}>
        <GapBody gap={s.gap!} first />
      </Hero>
    );
  // During a workout only the way back to it. Left open for hours: finish it or discard it (§5.7).
  if (kind === 'workout')
    return o.stale ? (
      <Hero title="Open workout">
        <ActiveCard nav={nav} o={o} />
      </Hero>
    ) : (
      <Hero title={`${o.active!.name} is open`} sub={`since ${hhmm(o.active!.startedAt)}`} art={<RackArt />}>
        <ActiveCard nav={nav} o={o} bare />
      </Hero>
    );

  // §6.7 on a pause: no weigh-ins, no review, nothing expected.
  const paused = s.st.now!.paused!;
  const cards: { key: string; title: string; sub?: string; art?: ReactNode; body: (first: boolean) => ReactNode }[] = [];
  if (s.backHome) cards.push({ key: 'home', title: 'Back home?', sub: 'Today is the day you planned to be back.', body: (first) => <BackHomeBody st={s.st} nav={nav} first={first} /> });
  if (paused.kind === 'ill') cards.push({ key: 'ill', title: 'Get well', sub: 'Nothing to do here.', body: (first) => <IllBody nav={nav} first={first} /> });
  else {
    const next = paused.level !== 'off' ? nextMeal(anchors, new Set(entries.map((e) => e.meal))) : undefined;
    if (next) cards.push({ key: next.id, title: next.name, art: <Plate />, body: (first) => (paused.level === 'camera' ? <CameraBody day={today} meal={next.id} name={next.name} first={first} onFill={onFill} /> : <AteBody meal={next.id} name={next.name} first={first} />) });
    if (paused.level === 'camera') {
      for (const e of entries.filter((x) => x.fill)) cards.push({ key: `fill-${e.id}`, title: `${mealName(anchors, e.meal)}, ${fillWord(e.fill!)}`, body: (first) => <FillCardBody e={e} first={first} onOpen={() => onFill(e.id)} /> });
      const r = dayRange(entries);
      if (r) cards.push({ key: 'range', title: 'Today, roughly', body: () => <RangeBody r={r} /> });
    }
    if (!o.trainedToday)
      cards.push({
        key: 'band',
        title: 'If you feel like it',
        body: (first) => (
          <div className="space-y-2">
            <p className="text-[16px] leading-snug">A {VACATION_SESSION_MIN[0]}–{VACATION_SESSION_MIN[1]} minute session with bands or bodyweight fills a dot. Nothing is expected.</p>
            <Button kind={first ? 'primary' : 'fill'} className="w-full" onClick={async () => nav.open('workout', { id: await startSession(await planFree()) })}>
              Free session
            </Button>
          </div>
        ),
      });
  }
  const [first, ...rest] = cards;
  return (
    <>
      {first && (
        <Hero title={first.title} sub={first.sub} art={first.art}>
          {first.body(true)}
        </Hero>
      )}
      {rest.slice(0, 2).map((c) => (
        <Section key={c.key} label={c.title}>
          {c.body(false)}
        </Section>
      ))}
    </>
  );
}
