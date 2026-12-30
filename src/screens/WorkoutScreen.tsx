import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bandage, Check, CircleAlert, Ellipsis, Info, NotebookPen, Repeat2, Undo2, type LucideIcon } from 'lucide-react';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { BigButton, GreenHeader, GreenPage, GreenPill } from '../components/Green';
import { NumberPanel, ReserveChips } from '../components/inputs';
import { BandSwatch, PlateChangeText, Sleeve } from '../components/Plates';
import { SyncLine } from '../components/SyncLine';
import { toast } from '../components/Toast';
import { Button, Fit, Name, Skeleton } from '../components/ui';
import { AddExerciseSheet, EasyRow, MenuSheet, NoteSheet, PainSheet, PrefRow, SwapSheet } from '../components/WorkoutSheets';
import { bandsByLevel } from '../engine/gym';
import { changeBetween, changeTo, loadsFor, nearest, stepDown, stepUp, type Sleeve as SleeveT } from '../engine/plates';
import { learnedPace, minutesLeft } from '../engine/queue';
import { SECONDS_STEP, SMALL } from '../engine/tuning';
import type { Gym } from '../engine/types';
import { db, getMeta, setMeta } from '../lib/db';
import { lightTap } from '../lib/haptics';
import { laptop } from '../lib/mode';
import { isNative, Rack } from '../lib/native';
import { fmtKg } from '../lib/num';
import { keepScreenOn, restTimer, type Rest } from '../lib/restTimer';
import {
  answerReserve,
  current,
  finishSession,
  isDone,
  logSet,
  order,
  restAfter,
  setsOf,
  undoLast,
  visibleItems,
  weightWords,
  type PlanItem,
  type SessionRow,
  type SetRow,
} from '../lib/session';
import { activeGym, setupNote } from '../lib/training';

const KIND: Record<string, string> = { warmup: 'Warm-up', calibration: 'Finding the weight', heavy: 'Heavy set', lighter: 'Lighter set', work: 'Set' };

/** Done sits at the same place on every set, so a second tap right after the first doesn't count. */
const SECOND_TAP_MS = 350;

/** The plates on the bar before a set: every barbell set done so far, in the order it was done. */
function sleeveBefore(gym: Gym, s: SessionRow, sets: SetRow[]): SleeveT {
  let sleeve: SleeveT = [];
  for (const r of sets) {
    const item = s.items.find((i) => i.key === r.itemKey);
    if (item?.load !== 'barbell' || r.weight === undefined) continue;
    sleeve = sleeveFor(gym, sleeve, item.sets[r.idx]?.sleeve, item.sets[r.idx]?.weight, r.weight);
  }
  return sleeve;
}

/** The planned plates when they still fit the weight and move no more plates than the simplest way; otherwise the simplest way. */
function sleeveFor(gym: Gym, from: SleeveT, planned: SleeveT | undefined, plannedW: number | undefined, w: number): SleeveT {
  const simple = changeTo(gym, from, w);
  if (planned && plannedW === w && simple && changeBetween(from, planned).moves <= simple.moves) return planned;
  return simple?.sleeve ?? from;
}

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (s: number) => `${Math.floor(s / 60)}:${pad(Math.max(0, s) % 60)}`;
const setText = (i: PlanItem, w: number | undefined, reps: number, band?: string) => {
  const r = `${reps}${i.seconds ? ' s' : ''}`;
  if (i.load === 'barbell' || i.load === 'dumbbell') return `${fmtKg(w ?? 0)} kg × ${r}`;
  if (band) return `${band} band × ${r}`;
  return i.seconds ? `${reps} seconds` : `${reps} reps`;
};

/**
 * §5.7 the workout screen: one exercise at a time, big numbers, usable with one sweaty thumb.
 * One big tap logs a set as planned. Every set is saved the moment it's tapped.
 */
export function WorkoutScreen({ nav, id }: { nav: Nav; id: string }) {
  const session = useLiveQuery(() => db.sessions.get(id), [id]) as SessionRow | undefined | null;
  const sets = useLiveQuery(() => setsOf(id), [id]);
  const gym = useLiveQuery(async () => ((session ? await db.equipmentProfiles.get(session.gymId) : undefined) as unknown as Gym | undefined) ?? activeGym(), [session?.gymId]);
  const pace = useLiveQuery(paceFromHistory, []);
  const [rest, setRest] = useState<Rest | null>(null);
  const [now, setNow] = useState(Date.now());
  const [lastRow, setLastRow] = useState<SetRow | null>(null);
  // Whether that set had a rest after it, and whether I answered "how many more" here, not on the rest screen.
  const [rested, setRested] = useState(false);
  const [answeredHere, setAnsweredHere] = useState(false);
  const [why, setWhy] = useState('');
  const [sheet, setSheet] = useState<null | 'pain' | 'swap' | 'note' | 'menu' | 'add'>(null);
  const [edit, setEdit] = useState<{ key: string; weight?: number; band?: string; reps: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const past = !!session?.past;
  // §5.3 said once: the weight can be typed.
  const typeHint = useLiveQuery(async () => !(await getMeta('typeHintSeen', false)), []);

  // §5.7: the screen stays on while the workout is open.
  useEffect(() => {
    if (!past) return keepScreenOn();
  }, [past]);

  // The rest timer runs on its own (lib/restTimer); the screen follows it.
  useEffect(() => {
    void restTimer.now().then(setRest);
    return restTimer.listen(setRest);
  }, []);
  useEffect(() => {
    if (!rest) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [rest]);

  // The laptop's tab shows the seconds left, for when something else is in front.
  const secondsLeft = laptop && rest && rest.until > now ? Math.ceil((rest.until - now) / 1000) : 0;
  useEffect(() => {
    document.title = secondsLeft ? `${clock(secondsLeft)} rest` : 'Rack';
    return () => void (document.title = 'Rack');
  }, [secondsLeft]);

  const x = session && sets ? current(session, sets) : undefined;
  const xKey = x ? `${x.item.key}#${x.idx}` : '';
  const editing = edit && edit.key === xKey ? edit : null;
  const weight = editing?.weight ?? x?.set.weight;
  const band = editing?.band ?? x?.set.band;
  const reps = editing?.reps ?? x?.set.reps ?? 0;

  const note = useLiveQuery(() => (x ? setupNote(x.item.exerciseId) : ''), [x?.item.exerciseId]);

  const loads = useMemo(() => (gym && x && (x.item.load === 'barbell' || x.item.load === 'dumbbell') ? loadsFor(gym, x.item.load) : []), [gym, x]);
  const bands = useMemo(() => (gym ? bandsByLevel(gym) : []), [gym]);
  const bandName = (id?: string) => bands.find((b) => b.id === id)?.name;

  const startRest = useCallback(
    async (seconds: number, text: string) => {
      if (past || seconds <= 0) return;
      // §4: notifications are asked when the first rest timer starts, with one sentence why.
      if (isNative && !(await getMeta('notifAsked', false))) {
        await setMeta('notifAsked', true);
        toast('Allow notifications so the rest timer can ring with the screen off.', 4000);
        await Rack.askNotifications().catch(() => undefined);
      }
      setRest(await restTimer.start(seconds, text));
    },
    [past],
  );

  const skipRest = async () => {
    await restTimer.skip();
    setRest(null);
  };

  if (!session || !sets || !gym) return <GreenPage footer={null}><Skeleton /></GreenPage>;
  if (session.status !== 'active')
    return (
      <GreenPage footer={<BigButton onClick={() => nav.back()}>Back</BigButton>}>
        <p className="py-10 text-[18px]">This workout is finished.</p>
      </GreenPage>
    );

  const seq = order(session, sets);
  const visible = visibleItems(session, sets).filter((i) => !i.skipped);
  const remaining = seq.filter((s) => !s.item.ended && !isDone(sets, s));
  const minutes = minutesLeft(
    {
      warmups: remaining.filter((s) => s.set.kind === 'warmup').length,
      main: remaining.filter((s) => s.set.kind !== 'warmup' && s.item.role !== 'accessory').length,
      accessory: remaining.filter((s) => s.item.role === 'accessory').length,
    },
    pace ?? learnedPace({ main: [], accessory: [] }),
  );

  const done = async () => {
    if (!x || busy) return;
    setBusy(true);
    try {
      lightTap();
      const ask = x.set.ask;
      const asked = x.item.mode === 'normal' && ask ? Math.round((x.item.reserve[0] + x.item.reserve[1]) / 2) : undefined;
      const r = await logSet(session, x, { weight: x.item.load === 'barbell' || x.item.load === 'dumbbell' ? weight : undefined, band, reps, reserve: asked });
      setEdit(null);
      if (x.set.kind === 'calibration') await setMeta('typeHintSeen', true);
      setLastRow(ask ? r.row : null);
      setAnsweredHere(false);
      if (r.note) toast(r.note, 3500);
      const after = [...sets, r.row];
      const next = current(r.session, after);
      const secs = next ? restAfter(r.session, after, x) : 0;
      setRested(!past && secs > 0);
      // My answer still decides the weight: the message leaves it out.
      const open = next && ask && r.row.reserve === undefined && next.item.key === x.item.key && x.item.mode !== 'normal';
      if (next && secs > 0) await startRest(secs, open ? `Next: ${next.item.name}` : `Next: ${next.item.name}, ${setText(next.item, next.set.weight, next.set.reps, bandName(next.set.band))}`);
      else if (rest) await skipRest();
    } finally {
      setTimeout(() => setBusy(false), SECOND_TAP_MS);
    }
  };

  const tickWarmups = async () => {
    if (!x || busy) return;
    setBusy(true);
    let s = session;
    let all = sets;
    try {
      for (const w of seq.filter((y) => y.item.key === x.item.key && y.set.kind === 'warmup' && !isDone(all, y))) {
        const r = await logSet(s, w, { weight: w.set.weight, reps: w.set.reps });
        s = r.session;
        all = [...all, r.row];
      }
      lightTap();
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    const s = await undoLast(session);
    if (s) {
      setLastRow(null);
      setEdit(null);
      if (rest) await skipRest();
      toast('Last set taken back.');
    }
  };

  const finish = async () => {
    if (rest) await skipRest().catch(() => undefined);
    const s = await finishSession(session);
    if (s.status === 'done') nav.replace('end', { id: s.id });
    else nav.back();
  };

  const stepWeight = (dir: 1 | -1) => {
    if (!x) return;
    if (x.item.load === 'band' || x.item.load === 'assisted') {
      const i = Math.max(0, bands.findIndex((b) => b.id === band));
      const nb = bands[Math.min(bands.length - 1, Math.max(0, i + dir))];
      setEdit({ key: xKey, weight, band: nb?.id, reps });
    } else if (loads.length) {
      const w = weight ?? loads[0];
      setEdit({ key: xKey, weight: dir > 0 ? stepUp(loads, w) : stepDown(loads, w), band, reps });
    }
  };
  const typeWeight = (n: number) => loads.length && setEdit({ key: xKey, weight: nearest(loads, n), band, reps });
  const stepReps = (dir: 1 | -1) => setEdit({ key: xKey, weight, band, reps: Math.max(0, reps + dir * (x?.item.seconds ? SECONDS_STEP : 1)) });

  const resting = rest && rest.until > now && x;
  const lastItem = lastRow && session.items.find((i) => i.key === lastRow.itemKey);
  const lastAnswered = lastRow ? (sets.find((r) => r.id === lastRow.id)?.reserve ?? undefined) : undefined;
  const answer = async (n: number) => {
    if (!lastRow) return;
    if (!resting) setAnsweredHere(true);
    const r = await answerReserve(session, sets.find((s) => s.id === lastRow.id) ?? lastRow, n);
    if (r.note) toast(r.note, 3500);
    // §5.3 the weight is found: the long rest, before the first real set.
    const item = session.items.find((i) => i.key === lastRow.itemKey);
    if (resting && rest && item && lastRow.kind === 'calibration') {
      const all = sets.map((s) => (s.id === lastRow.id ? { ...s, reserve: n } : s));
      const secs = restAfter(r.session, all, { item, idx: lastRow.idx, set: item.sets[lastRow.idx] });
      if (secs > rest.total) setRest(await restTimer.extend(secs - rest.total));
    }
  };
  // §5.7: the question belongs to the rest. After it, it only stays when my answer sets the next
  // weight and is still missing, or when there was no rest after that set.
  const setsWeight = !!lastItem && lastItem.mode !== 'normal';
  const askAfterRest = !rested || (setsWeight && (lastAnswered === undefined || answeredHere));
  const reserveQuestion = lastRow && lastItem && (
    <section className="surface space-y-3 !rounded-[32px] px-3.5 py-[18px]">
      <div className="px-1 text-center">
        <h2 className="text-[19px] leading-tight tracking-[-0.02em]">How many more could you have done?</h2>
        {(lastItem.key !== x?.item.key || setsWeight) && (
          <p className="mt-1 text-[15px] leading-snug text-balance text-soft">
            {setsWeight && lastAnswered === undefined ? 'Your answer sets the next weight. ' : ''}
            {lastItem.name}, {setText(lastItem, lastRow.weight, lastRow.reps, bandName(lastRow.band))}
          </p>
        )}
      </div>
      <ReserveChips value={lastAnswered} onChange={(n) => void answer(n)} />
    </section>
  );

  // ---- Header: back (the workout keeps going), where you are, Finish ----
  const header = (
    <>
      <GreenHeader
        onBack={() => nav.back()}
        backLabel="Back (the workout stays open)"
        title={session.name}
        sub={past ? 'logged later' : x ? `about ${minutes} min left` : sets.length ? 'all done' : undefined}
        onTitle={() => setSheet('menu')}
        titleLabel={`${session.name}: size, order and more`}
        right={x && <GreenPill onClick={() => void finish()}>Finish</GreenPill>}
      />
      <div className="flex gap-[5px]" role="img" aria-label={x ? `Exercise ${visible.findIndex((i) => i.key === x.item.key) + 1} of ${visible.length}` : 'All exercises done'}>
        {visible.map((i) => {
          const n = sets.filter((r) => r.itemKey === i.key).length;
          return (
            <i key={i.key} className="h-[7px] flex-1 overflow-hidden rounded-full bg-fill">
              <em className="block h-full rounded-full bg-accent" style={{ width: `${i.ended ? 100 : Math.min(100, (n / (i.sets.length || 1)) * 100)}%` }} />
            </i>
          );
        })}
      </div>
      <SyncLine onlyProblem className="wide:hidden" />
    </>
  );
  const menu = (item?: PlanItem) => (
    <>
      {sheet === 'add' && <AddExerciseSheet session={session} onClose={() => setSheet(null)} />}
      {sheet === 'menu' && <MenuSheet session={session} sets={sets} item={item} onClose={() => setSheet(null)} onUndo={() => void undo()} onFinish={() => void finish()} onAdd={() => setSheet('add')} />}
    </>
  );

  const side = laptop && <SessionList session={session} sets={sets} now={x && { key: x.item.key, idx: x.idx }} bandName={bandName} />;

  if (!x)
    return (
      <GreenPage
        side={side}
        header={header}
        part="end"
        footer={
          <div className="space-y-2">
            {sets.length > 0 && (
              <Button kind="quiet" className="w-full !text-soft" onClick={() => void undo()}>
                <Undo2 size={20} strokeWidth={2} aria-hidden />
                Undo last set
              </Button>
            )}
            <Button kind="fill" className="w-full" onClick={() => (sets.length ? setSheet('add') : void finish())}>
              {sets.length ? 'Add an exercise' : 'Close without logging'}
            </Button>
            <BigButton disabled={busy} onClick={() => (sets.length ? void finish() : setSheet('add'))}>
              {sets.length ? 'Finish' : 'Add an exercise'}
            </BigButton>
          </div>
        }
      >
        {reserveQuestion}
        <div className="space-y-2 pt-4">
          <h1 className="text-[38px] leading-[1.08] tracking-[-0.04em]">{sets.length ? 'That was the last set' : session.free ? 'Pick your first exercise' : 'Nothing left to do'}</h1>
          <p className="text-[17px] leading-snug text-soft">
            {sets.length
              ? `Everything is saved. Finish to see what went up${session.free ? ', or add another exercise' : ''}.`
              : session.free
                ? 'Add exercises one by one. The sets are worked out from your history, like in any workout.'
                : 'Add an exercise, or close this workout.'}
          </p>
        </div>
        {menu()}
      </GreenPage>
    );

  const item = x.item;
  const ww = weightWords(item, weight, bandName(band));
  const warm = item.sets.filter((s) => s.kind === 'warmup');
  const nInKind = item.sets.slice(0, x.idx + 1).filter((s) => (s.kind === 'warmup') === (x.set.kind === 'warmup')).length;
  const lastSame = item.last?.filter((s) => s.kind !== 'warmup')[Math.max(0, nInKind - 1)];
  const pair = visible.filter((i) => i.block === item.block);
  const partner = pair.length === 2 ? pair.find((i) => i.key !== item.key) : undefined;
  const partnerNext = partner && seq.find((y) => y.item.key === partner.key && !isDone(sets, y) && !y.item.ended);
  // Plate helper: from the plates on the bar now to this set.
  let plates: { sleeve: SleeveT; added: boolean[]; off: number[]; on: number[] } | null = null;
  if (item.load === 'barbell' && weight !== undefined) {
    const before = sleeveBefore(gym, session, sets);
    const target = sleeveFor(gym, before, x.set.sleeve, x.set.weight, weight);
    const c = changeBetween(before, target);
    plates = { ...c, sleeve: target, added: target.map((_, i) => i >= target.length - c.on.length) };
  }

  const isBar = item.load === 'barbell' || item.load === 'dumbbell';
  const warming = x.set.kind === 'warmup';
  const ofKind = item.sets.filter((s) => (warming ? s.kind === 'warmup' : s.kind === x.set.kind)).length;
  const noOfKind = item.sets.slice(0, x.idx + 1).filter((s) => s.kind === x.set.kind).length;
  const count = x.set.kind === 'calibration' ? KIND.calibration : ofKind > 1 ? `${KIND[x.set.kind]} ${noOfKind} of ${ofKind}` : x.set.kind === 'work' ? 'One set' : KIND[x.set.kind];
  const last = lastSame && !warming ? `Last time ${setText(item, lastSame.weight, lastSame.reps, bandName(lastSame.band))}` : undefined;
  const most = !item.seconds && x.set.reps > item.reps[1] ? SMALL.maxReps : item.reps[1];
  const easy = item.askFirst && !past && !sets.some((r) => r.itemKey === item.key);
  const unitReps = `${item.seconds ? `seconds${item.perSide ? ' each side' : ''}` : item.perSide ? 'each side' : 'reps'}${warming ? '' : x.set.kind === 'calibration' ? ', stop with 4 left' : `, aim ${item.reps[0]}–${most}`}`;
  const platesRow = plates && (
    <div className="flex items-center gap-4 pl-1.5">
      <Sleeve plates={plates.sleeve} added={plates.added} colors={gym.plates} />
      <PlateChangeText off={plates.off} on={plates.on} empty={!plates.sleeve.length} />
    </div>
  );

  // ---- Rest view (§5.7): the timer, the question about the set just done, and the next set ----
  if (resting) {
    const left = Math.ceil((rest.until - now) / 1000);
    return (
      <GreenPage
        side={side}
        header={header}
        part="rest"
        footer={
          <div className="space-y-3">
            <div className="px-1">
              <p className="text-[15px] text-soft">Next</p>
              <p className="text-[21px] leading-tight font-bold tracking-[-0.025em] wide:text-[26px]">{item.name}</p>
              <p className="text-[17px] font-semibold wide:text-[22px]">
                {setText(item, weight, reps, bandName(band))}
                {warming || x.set.kind === 'calibration' ? <span className="text-soft">, {KIND[x.set.kind].toLowerCase()}</span> : ''}
              </p>
            </div>
            {platesRow}
            <button onClick={() => void undo()} className="-ml-2 flex min-h-14 items-center gap-2 rounded-full px-3 text-[16px] font-semibold text-soft active:bg-fill">
              <Undo2 size={20} strokeWidth={2} aria-hidden />
              Undo last set
            </button>
          </div>
        }
      >
        <Ring left={left} total={rest.total} />
        <div className="flex gap-2">
          <Button kind="fill" className="flex-1 !text-[17px]" onClick={async () => setRest(await restTimer.extend(30))}>
            +30 s
          </Button>
          <Button kind="fill" className="flex-1 !text-[17px]" onClick={() => void skipRest()}>
            Skip rest
          </Button>
        </div>
        {reserveQuestion}
        {menu(item)}
      </GreenPage>
    );
  }

  // ---- Set view ----
  const action = (label: string, Icon: LucideIcon, on: () => void) => (
    <button onClick={on} className="flex h-15 flex-1 flex-col items-center justify-center gap-1 rounded-[24px] text-[14px] leading-tight font-semibold active:bg-fill">
      <Icon size={22} strokeWidth={2} aria-hidden />
      {label}
    </button>
  );
  const askNow = askAfterRest && reserveQuestion;
  // In a pair, or with a question on the screen, "Why this weight" waits behind the small i.
  // It's about the work sets, so it isn't there while I warm up.
  const tight = !!partner || !!askNow || !!item.askPref;
  const info = tight && !warming && (
    <button onClick={() => setWhy(why === item.key ? '' : item.key)} aria-expanded={why === item.key} aria-label="Why this weight" className="tap flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-fill active:brightness-90">
      <Info size={22} strokeWidth={2} />
    </button>
  );
  const tick = warming && warm.length > 1 && (
    <GreenPill onClick={() => void tickWarmups()}>
      <Check size={20} strokeWidth={2.4} aria-hidden />
      Tick them all
    </GreenPill>
  );
  return (
    <GreenPage
      side={side}
      header={header}
      part={xKey}
      footer={
        <>
          <div className="mb-3 flex gap-1">
            {action('Pain', Bandage, () => setSheet('pain'))}
            {action('Swap', Repeat2, () => setSheet('swap'))}
            {action('Note', NotebookPen, () => setSheet('note'))}
            {action('More', Ellipsis, () => setSheet('menu'))}
          </div>
          <BigButton disabled={busy} onClick={() => void done()} sub={setText(item, weight, reps, bandName(band))}>
            {editing ? 'Done' : 'Done as planned'}
          </BigButton>
        </>
      }
    >
      {askNow}
      {easy && <EasyRow item={item} session={session} />}
      {partner && (
        // The pair: which half is on now. It moves on by itself.
        <div className="flex rounded-[34px] bg-fill p-[5px]">
          {pair.map((i) => {
            const on = i.key === item.key;
            return (
              <div key={i.key} aria-current={on ? 'step' : undefined} className={`flex min-h-[58px] min-w-0 flex-1 flex-col items-center justify-center rounded-[29px] px-2 py-1 text-center ${on ? 'bg-pick text-on-pick' : ''}`}>
                <span className="line-clamp-2 text-[16px] leading-[1.15] font-bold tracking-[-0.015em]">
                  <Name>{i.name}</Name>
                </span>
                <span className="max-w-full truncate text-[14px] leading-snug font-semibold">
                  {on ? 'now' : partnerNext ? `then, ${setText(i, partnerNext.set.weight, partnerNext.set.reps, bandName(partnerNext.set.band))}` : 'done'}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {partner ? (
        <div className="flex min-h-12 items-center gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="text-[30px] leading-[1.1] tracking-[-0.035em]">{warming ? 'Warm-up' : count}</h1>
            {(warming || last) && <p className="text-[16px] leading-snug text-soft">{warming ? `${ofKind > 1 ? `${noOfKind} of ${ofKind}, ` : ''}keep it easy` : last}</p>}
          </div>
          {info}
          {tick}
        </div>
      ) : (
        <div className="space-y-1.5">
          <h1 className={`leading-[1.08] tracking-[-0.04em] ${item.name.length > 26 ? 'text-[30px]' : 'text-[38px]'}`}>
            <Name>{item.name}</Name>
          </h1>
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 text-[17px] leading-snug text-soft">
              {warming ? `${count}${tick ? '' : ', keep it easy'}` : `${count}.${last ? ` ${last}` : ''}`}
            </p>
            {info}
            {tick}
          </div>
        </div>
      )}
      {why === item.key && tight && !warming && <p className="text-[15px] leading-snug text-soft">{item.reason}</p>}
      {note && (
        <p className="flex gap-2 text-[16px] leading-snug font-semibold">
          <NotebookPen size={18} strokeWidth={2} className="mt-0.5 shrink-0" aria-label="Set-up" />
          <span className="min-w-0 flex-1">{note}</span>
        </p>
      )}
      <div data-kind={x.set.kind} className="flex gap-2.5">
        {item.load !== 'bodyweight' && (
          <NumberPanel
            label="weight"
            small={!!partner}
            value={isBar ? fmtKg(weight ?? 0) : (bandName(band) ?? '—')}
            unit={
              isBar ? (
                ww.unit
              ) : (
                <>
                  <BandSwatch color={bands.find((b) => b.id === band)?.color ?? '#888'} className="mr-1.5 h-3.5 w-3.5" />
                  {ww.unit}
                </>
              )
            }
            onStep={stepWeight}
            onType={isBar ? typeWeight : undefined}
          />
        )}
        <NumberPanel
          label={item.seconds ? 'seconds' : 'reps'}
          small={!!partner}
          value={String(reps)}
          unit={unitReps}
          onStep={stepReps}
          onType={(n) => setEdit({ key: xKey, weight, band, reps: Math.max(0, Math.round(n)) })}
          typeDecimal={false}
        />
      </div>
      {item.slow && !warming && <p className="px-1 text-[17px] leading-snug font-bold tracking-[-0.012em]">3 seconds down, 1 second pause</p>}
      {platesRow}
      {typeHint && x.set.kind === 'calibration' && !easy && <p className="px-1 text-[16px] leading-snug font-semibold">Too light? Tap the weight and type your own.</p>}
      {item.safety && !sets.some((r) => r.itemKey === item.key) && (
        <div className="flex min-h-13 items-center gap-2.5 rounded-[26px] bg-warn px-[18px] py-2.5 text-[16px] leading-snug font-bold text-on-warn">
          <CircleAlert size={22} strokeWidth={2.1} className="shrink-0" aria-hidden />
          <span>
            Safety bars at the right height?
            {!gym.safetyBars && <span className="block font-semibold">No safety bars in this gym: keep 2 or more in reserve on every set.</span>}
          </span>
        </div>
      )}
      {item.askPref && <PrefRow item={item} session={session} onSwap={() => setSheet('swap')} />}
      {!tight && !warming && <p className="text-[15px] leading-snug text-soft">{item.reason}</p>}

      {sheet === 'pain' && <PainSheet session={session} item={item} onClose={() => setSheet(null)} onSwap={() => setSheet('swap')} onFinish={() => void finish()} />}
      {sheet === 'swap' && <SwapSheet session={session} item={item} onClose={() => setSheet(null)} />}
      {sheet === 'note' && <NoteSheet session={session} item={item} onClose={() => setSheet(null)} />}
      {menu(item)}
    </GreenPage>
  );
}

const inRing = (box: HTMLElement) => box.parentElement!.clientWidth * 0.72;

/** The time left as a ring that empties, with the time large in it. */
function Ring({ left, total }: { left: number; total: number }) {
  const C = 2 * Math.PI * 100;
  return (
    <div className="relative mx-auto h-56 w-56 shrink-0 tall:h-[400px] tall:w-[400px]">
      <svg viewBox="0 0 224 224" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx={112} cy={112} r={100} fill="none" stroke="var(--color-hero-fill)" strokeWidth={14} />
        <circle cx={112} cy={112} r={100} fill="none" stroke="var(--color-accent)" strokeWidth={14} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - Math.max(0, Math.min(1, left / total)))} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 tall:gap-2">
        <div role="timer" aria-live="off" className="text-[66px] leading-none font-bold tracking-[-0.05em] tall:text-[128px]">
          <Fit width={inRing}>{clock(left)}</Fit>
        </div>
        <div className="text-[16px] font-semibold text-soft tall:text-[22px]">rest</div>
      </div>
    </div>
  );
}

/** Every exercise of the session with its sets: ticked with what I did, or what's planned. */
function SessionList({ session, sets, now, bandName }: { session: SessionRow; sets: SetRow[]; now?: { key: string; idx: number }; bandName: (id?: string) => string | undefined }) {
  // A long session doesn't fit: the exercise I'm at stays in sight.
  const current = useRef<HTMLLIElement>(null);
  useEffect(() => void current.current?.scrollIntoView({ block: 'nearest' }), [now?.key]);
  return (
    <>
      <h2 className="px-1 pb-2.5 text-[17px] tracking-[-0.015em]">Session</h2>
      <ol className="surface rows no-bar min-h-0 overflow-y-auto px-4 py-1">
        {visibleItems(session, sets).map((i) => {
          const mine = i.key === now?.key;
          return (
            <li key={i.key} ref={mine ? current : undefined} aria-current={mine ? 'step' : undefined} className="relative py-2.5">
              {mine && <span className="absolute inset-y-3 -left-2.5 w-[5px] rounded-full bg-accent" aria-hidden />}
              <p className="text-[16px] leading-snug font-bold tracking-[-0.012em]">
                {i.name}
                {i.skipped && <span className="font-medium text-soft">, skipped</span>}
              </p>
              {!i.skipped && (
                <ul className="mt-0.5 text-[15px] leading-[1.55]">
                  {i.sets.map((p, idx) => {
                    const did = sets.find((r) => r.itemKey === i.key && r.idx === idx);
                    if (!did && i.ended) return null;
                    const next = mine && idx === now?.idx;
                    return (
                      <li key={idx} className={`flex gap-2 ${did || next ? 'text-ink' : 'text-soft'} ${next ? 'font-bold' : ''}`}>
                        <span className="w-4 shrink-0" aria-label={did ? 'done' : next ? 'now' : 'planned'}>
                          {did ? '✓' : next ? '→' : '·'}
                        </span>
                        <span className="min-w-0 flex-1">{did ? setText(i, did.weight, did.reps, bandName(did.band)) : setText(i, p.weight, p.reps, bandName(p.band))}</span>
                        {p.kind === 'warmup' ? <span className="text-soft">warm-up</span> : did?.reserve !== undefined && <span className="text-soft">{did.reserve} left</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      <SyncLine className="mt-auto px-1 pt-4" />
    </>
  );
}

/** §5.7 "learned from my real pace": gaps between logged sets in the last sessions. */
async function paceFromHistory() {
  const recent = (await db.sessions.where('status').equals('done').reverse().sortBy('startedAt')).slice(0, 6) as unknown as SessionRow[];
  const gaps = { main: [] as number[], accessory: [] as number[] };
  for (const s of recent) {
    if (s.past) continue;
    const rows = await setsOf(s.id);
    for (let i = 1; i < rows.length; i++) {
      const item = s.items.find((it) => it.key === rows[i].itemKey);
      if (!item || rows[i].kind === 'warmup') continue;
      (item.role === 'accessory' ? gaps.accessory : gaps.main).push((rows[i].at - rows[i - 1].at) / 1000);
    }
  }
  return learnedPace(gaps);
}

