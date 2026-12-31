import { useState } from 'react';
import { useWeight } from '../components/WeighIn';
import { useLiveQuery } from '../lib/live';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import type { Nav } from '../App';
import { DateField, Seg, Stepper, TextField } from '../components/inputs';
import { Sheet } from '../components/Sheet';
import { burnWords, PacePicker } from '../components/SteerCards';
import { toast } from '../components/Toast';
import { Box, Button, KV, List, Screen, Section, Skeleton } from '../components/ui';
import { defaultTracking, defaultWeeks, expectedWords, easyLine, PHASE_FOR, PHASE_NAMES, TRACKING_NAMES, TRACKING_WORDS, type CutPace, type Pause, type Phase, type Tracking } from '../engine/phases';
import { timelineRows } from '../engine/lookback';
import { dayTargets } from '../engine/targets';
import { weeksWords } from '../engine/easy';
import { EASY_REPS, EASY_STEPS, PRESCRIPTIONS } from '../engine/tuning';
import type { PhaseType } from '../engine/types';
import { addDays, dayKey, daysBetween } from '../lib/day';
import { getMeta, newId, setMeta } from '../lib/db';
import { fmtNum, fmtWeight } from '../lib/num';
import { cancelBooked, changePhase, confirmPlan, dayName, endPause, planOf, oneMoreEasyWeek, rememberPhases, savePlan, setPace, skipEasyWeeks, startPause, steer, updatePause, updatePhase, usedToday, type PhaseChoice } from '../lib/phases';
import { burnNews } from '../lib/review';
import { bodyNow, burnAdjust, targetsFor } from '../lib/targets';

const TYPES: PhaseType[] = ['reentry', 'cut', 'maintain', 'build', 'peak'];
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const date = (d: string) => DATE.format(new Date(`${d}T12:00`));
const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const short = (d: string) => SHORT.format(new Date(`${d}T12:00`));
const weeksWord = (w?: number) => (w === undefined ? 'open' : `${w} week${w === 1 ? '' : 's'}`);

/** How the main lifts and the extras train in a phase (§5.4), in words for the before/after. */
export function trainingWords(t: PhaseType): { main: string; extras: string } {
  if (t === 'reentry') {
    const [a, b] = [EASY_STEPS[1], EASY_STEPS[3]];
    return { main: `${a.main.sets}–${b.main.sets} × ${b.main.reps[0]}–${a.main.reps[1]}, easy, then week by week more`, extras: `${a.other.sets}–${b.other.sets} × ${EASY_REPS.other[0]}–${EASY_REPS.other[1]}` };
  }
  const p = PRESCRIPTIONS[t === 'cut' ? 'maintain' : t];
  const acc = p.accessory.sets[0] === p.accessory.sets[1] ? `${p.accessory.sets[0]}` : `${p.accessory.sets[0]}–${p.accessory.sets[1]}`;
  return { main: `1 heavy set of ${p.heavy.reps[0]}–${p.heavy.reps[1]}, then ${p.lighter.sets} lighter`, extras: `${acc} × ${p.accessory.reps[0]}–${p.accessory.reps[1]}` };
}

/** §2 the phase: what it's for, how long, how much I track, the plan after it, and the timeline. */
export function PhaseScreen({ nav }: { nav: Nav }) {
  const today = dayKey();
  const data = useLiveQuery(async () => ({ st: await steer(today), body: await bodyNow() }), [today]);
  const w = useWeight();
  const [change, setChange] = useState<PhaseChoice | null>(null);
  const [pause, setPause] = useState(false);
  const [add, setAdd] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  if (!data || !w) return <Screen title="Phase" onBack={nav.back}><Skeleton /></Screen>;
  const { st, body } = data;
  const n = st.now;
  const ph = n?.phase;
  const plan = planOf(st.phases);
  const proposal = plan.some((p) => p.proposal);
  const rows = timelineRows(st.phases, st.pauses, w.pts, today).reverse();
  const kg = body.body?.kg;

  const movePlan = (i: number, d: number) => {
    const next = [...plan];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    void savePlan(next);
  };

  const stay = async () => {
    const undo = await rememberPhases();
    await cancelBooked();
    toast(`You stay in ${PHASE_NAMES[ph!.type]}.`, { undo });
  };

  return (
    <Screen title="Phase" meta={st.label} onBack={nav.back}>
      {ph && n && (
        <Section label="Now" right={n.paused ? 'on hold' : n.weeks ? `week ${n.week} of ${n.weeks}` : `week ${n.week}`}>
          <h2 className="text-[27px] leading-tight tracking-[-0.035em]">{PHASE_NAMES[ph.type]}</h2>
          <p className="text-[16px] leading-snug">
            {PHASE_FOR[ph.type]}. Weight: {expectedWords(ph.type, kg)}.{n.then ? ` Then week ${Math.max(1, n.week)} of your ${PHASE_NAMES[n.then.type]} carries on.` : ''}
          </p>
          {n.paused && (
            <Box className="space-y-2.5">
              <p>{n.paused.kind === 'ill' ? 'Paused while you’re ill. Nothing is asked until you’re better.' : `Paused for a vacation${n.paused.until ? ` until ${dayName(n.paused.until)}` : ''}. The ${PHASE_NAMES[ph.type]} waits with the same weeks left.`}</p>
              {n.paused.kind === 'vacation' && (
                <Seg
                  options={LEVELS}
                  value={n.paused.level}
                  onChange={(level) => void updatePause(n.paused!.id, { level })}
                />
              )}
              <Button className="w-full" onClick={() => void back(nav)}>
                {n.paused.kind === 'ill' ? 'I’m better' : 'I’m back'}
              </Button>
            </Box>
          )}
          {st.booked && !n.paused && (
            <Box className="space-y-2.5">
              <p>
                {PHASE_NAMES[st.booked.type]} starts tomorrow{st.booked.weeks ? `, for ${weeksWord(st.booked.weeks)}` : ''}.{st.booked.resumes ? ` The ${PHASE_NAMES[ph.type]} waits.` : ''}
              </p>
              <Button kind="fill" className="w-full" onClick={() => void stay()}>
                Stay in {PHASE_NAMES[ph.type]}
              </Button>
            </Box>
          )}
          {st.easy && !st.booked && (
            <Box className="space-y-2.5">
              <p>
                {st.easy.pending
                  ? `Your last workout with real weights was ${st.easy.days} days ago. The next one begins ${weeksWords(st.easy.weeks)}, so you don’t get too sore.${ph.type === 'reentry' ? '' : ` The ${PHASE_NAMES[ph.type]} waits until they’re over.`}`
                  : easyLine(st.easy)}
              </p>
              <Button kind="fill" className="w-full" onClick={() => void oneMoreEasyWeek().then((r) => r && toast(r.text, { undo: r.undo }))}>
                One more easy week
              </Button>
              <Button kind="quiet" className="w-full" onClick={() => void skipEasyWeeks().then((r) => r && toast(r.text, { undo: r.undo }))}>
                Skip the easy weeks
              </Button>
            </Box>
          )}
          <div>
            <KV k="Length" center={!ph.resumes && !st.booked}>
              {st.booked && !st.booked.resumes ? (
                'last day today'
              ) : ph.resumes ? (
                `${weeksWord(ph.weeks)}, ends by itself`
              ) : (
                <span className="flex items-center gap-2">
                  <span className="flex-1">{weeksWord(n.weeks)}{n.over ? ', past the plan' : ''}</span>
                  {ph.weeks !== undefined && (
                    <>
                      <LittleButton label="1 week shorter" onClick={() => void updatePhase(ph.id, { weeks: Math.max(n.week, ph.weeks! - 1) })}>−</LittleButton>
                      <LittleButton label="1 week longer" onClick={() => void updatePhase(ph.id, { weeks: ph.weeks! + 1 })}>+</LittleButton>
                    </>
                  )}
                </span>
              )}
            </KV>
            <KV k="Since">{ph.start ? date(ph.start) : '–'}</KV>
            <KV k="Training">{trainingWords(ph.type).main}</KV>
          </div>
          {ph.type === 'cut' && (
            <div className="space-y-1.5">
              <p className="label">How fast</p>
              <PacePicker value={ph.pace ?? 'gentle'} kg={kg} onChange={(pace) => void setPace(ph.id, pace).then((when) => toast(when === 'now' ? 'Changed.' : 'Changed. Today keeps its numbers.'))} />
            </div>
          )}
          <div className="space-y-1.5">
            <p className="label">Tracking</p>
            <Seg
              options={(['full', 'light', 'off'] as Tracking[]).map((v) => ({ value: v, label: TRACKING_NAMES[v] }))}
              value={ph.tracking}
              onChange={(tracking) => void updatePhase(ph.id, { tracking }).then(async () => toast((await usedToday()) ? 'Changed. Today keeps its numbers.' : 'Changed.'))}
            />
            <p className="text-[15px] leading-snug text-soft">
              {TRACKING_NAMES[ph.tracking]}: {TRACKING_WORDS[ph.tracking]}.{n.tracking !== ph.tracking && ph.fullUntil ? ` Full until ${dayName(addDays(ph.fullUntil, -1))}, from the weekly review.` : ''}
            </p>
          </div>
          <TextField label="Why I’m doing this" value={why ?? ph.why ?? ''} placeholder="One line, in your words" onChange={setWhy} />
          {why !== null && why !== (ph.why ?? '') && (
            <Button kind="fill" className="w-full" onClick={() => void updatePhase(ph.id, { why: why.trim() || undefined }).then(() => setWhy(null))}>
              Save the line
            </Button>
          )}
          {!n.paused && (
            <div className="flex gap-2">
              <Button kind="fill" className="flex-1" onClick={() => setChange({ type: plan[0]?.type ?? 'maintain', plannedId: plan[0]?.id })}>
                Change phase
              </Button>
              <Button kind="fill" className="flex-1" onClick={() => setPause(true)}>
                Pause
              </Button>
            </div>
          )}
        </Section>
      )}

      <Section label="Then" right={proposal ? 'suggested' : plan.length ? undefined : 'you choose'}>
        {plan.length === 0 && <p className="text-[15px] leading-snug text-soft">Nothing planned. At the end of this phase you choose what comes next.</p>}
        {plan.length > 0 && (
          <ol>
            {plan.map((p, i) => (
              <li key={p.id} className="flex min-h-14 items-center gap-1 border-t border-line first:border-t-0">
                <span className="w-6 text-[15px] text-soft">{i + 1}</span>
                <span className="min-w-0 flex-1 py-2 leading-tight">
                  <span className="block text-[17px] font-bold">{PHASE_NAMES[p.type]}</span>
                  <span className="block text-[15px] text-soft">{weeksWord(p.weeks)}</span>
                </span>
                {p.weeks !== undefined && (
                  <>
                    <LittleButton label={`${PHASE_NAMES[p.type]} 1 week shorter`} onClick={() => void savePlan(plan.map((x) => (x.id === p.id ? { ...x, weeks: Math.max(1, (x.weeks ?? 1) - 1) } : x)))}>−</LittleButton>
                    <LittleButton label={`${PHASE_NAMES[p.type]} 1 week longer`} onClick={() => void savePlan(plan.map((x) => (x.id === p.id ? { ...x, weeks: (x.weeks ?? 0) + 1 } : x)))}>+</LittleButton>
                  </>
                )}
                {i > 0 && (
                  <LittleButton label={`${PHASE_NAMES[p.type]} earlier`} onClick={() => movePlan(i, -1)}>
                    <ArrowUp size={18} strokeWidth={2} />
                  </LittleButton>
                )}
                {i < plan.length - 1 && (
                  <LittleButton label={`${PHASE_NAMES[p.type]} later`} onClick={() => movePlan(i, 1)}>
                    <ArrowDown size={18} strokeWidth={2} />
                  </LittleButton>
                )}
                <LittleButton label={`Remove ${PHASE_NAMES[p.type]}`} onClick={() => void savePlan(plan.filter((x) => x.id !== p.id))}>
                  <X size={18} strokeWidth={2} />
                </LittleButton>
              </li>
            ))}
          </ol>
        )}
        {proposal && (
          <p className="text-[15px] leading-snug text-soft">The suggested first plan. Change the weeks or the order, or keep it as it is.</p>
        )}
        <div className="flex gap-2">
          {proposal && (
            <Button kind="fill" className="flex-1" onClick={() => void confirmPlan().then(() => toast('Plan kept.'))}>
              Keep this plan
            </Button>
          )}
          <Button kind="fill" className="flex-1" onClick={() => setAdd(true)}>
            Add a phase
          </Button>
        </div>
      </Section>

      <Section label="So far">
        {!rows.length && <p className="text-[15px] text-soft">Nothing yet. Every phase stays here once it has started.</p>}
        {rows.length > 0 && (
          <ol className="ml-[5px] border-l-2 border-line">
            {rows.map((r) => (
              <li key={r.phase.id} className="relative py-1.5 pl-4">
                <span className={`absolute top-[0.8rem] -left-[7px] h-3 w-3 rounded-full ${r.running ? 'bg-bar' : 'bg-card shadow-[inset_0_0_0_2.5px_var(--color-dot)]'}`} aria-hidden />
                <p className="flex items-baseline gap-2">
                  <span className="text-[16px] font-bold">{PHASE_NAMES[r.phase.type]}</span>
                  <span className="text-[15px] text-soft">
                    {r.weeks} wk{r.running ? ', running' : ''}
                    {r.phase.resumes ? ', in between' : ''}
                  </span>
                  <span className="ml-auto shrink-0 text-[15px] text-soft">
                    {short(r.start)}
                    {r.running ? '' : ` – ${short(r.last)}`}
                  </span>
                </p>
                {r.kg && (
                  <p className="text-[15px] text-soft">
                    {fmtWeight(r.kg[0])} → {fmtWeight(r.kg[1])} kg trend
                  </p>
                )}
                {!r.running && r.phase.why && <p className="text-[15px] text-soft">{r.phase.why}</p>}
                {r.pauses.map((p) => (
                  <p key={p.id} className="text-[15px] text-soft">
                    Pause on {short(p.start)}: {p.kind === 'ill' ? 'ill' : 'away'}, {p.end ? `${daysBetween(p.start, p.end)} days` : 'now'}
                    {p.filed ? ', filed afterwards' : ''}
                  </p>
                ))}
                {!r.running && (
                  <Button kind="quiet" className="-ml-4" onClick={() => nav.open('story', { id: r.phase.id })}>
                    How it went
                  </Button>
                )}
              </li>
            ))}
          </ol>
        )}
      </Section>

      {change && <ChangeSheet choice={change} onClose={() => setChange(null)} plan={plan} />}
      {pause && <PauseSheet onClose={() => setPause(false)} />}
      {add && (
        <Sheet title="Add to the plan" onClose={() => setAdd(false)}>
          <List>
            {TYPES.filter((t) => t !== 'reentry').map((t) => (
              <button
                key={t}
                className="block min-h-16 w-full py-2.5 text-left active:opacity-60"
                onClick={() => {
                  void savePlan([...plan, { id: newId(), type: t, weeks: defaultWeeks(t), tracking: defaultTracking(t), createdAt: Date.now() }]);
                  setAdd(false);
                }}
              >
                <span className="block text-[17px] leading-snug font-bold">{PHASE_NAMES[t]}</span>
                <span className="block text-[15px] leading-snug text-soft">{PHASE_FOR[t]}, {weeksWord(defaultWeeks(t))}</span>
              </button>
            ))}
          </List>
        </Sheet>
      )}
    </Screen>
  );
}

function LittleButton({ children, onClick, label }: { children: React.ReactNode; onClick: () => void; label: string }) {
  return (
    <button aria-label={label} onClick={onClick} className="flex h-12 w-11 shrink-0 items-center justify-center rounded-full text-[22px] font-bold active:bg-fill">
      {children}
    </button>
  );
}

/** Back home or better (§6.7): the welcome screen says what happens next. */
async function back(nav: Nav) {
  const r = await endPause();
  if (!r) return;
  await setMeta('welcomeBack', { day: dayKey(), text: r.text });
  nav.open('welcome');
}

/**
 * §2 changing phase: a before/after of what changes (calories, protein, sets, rep ranges), asked
 * once. Starts today if nothing of today is logged yet, otherwise tomorrow morning.
 */
function ChangeSheet({ choice, onClose, plan }: { choice: PhaseChoice; onClose: () => void; plan: Phase[] }) {
  const [type, setType] = useState<PhaseType>(choice.type);
  const [weeks, setWeeks] = useState<number | undefined>(plan.find((p) => p.id === choice.plannedId)?.weeks ?? defaultWeeks(choice.type));
  const [why, setWhy] = useState('');
  const [pace, setPicked] = useState<CutPace>('gentle');
  const data = useLiveQuery(async () => ({ st: await steer(), body: await bodyNow(), now: await targetsFor(), adjust: await burnAdjust(), news: await burnNews(), used: await usedToday() }), []);
  if (!data) return null;
  const { st, body, now, used } = data;
  // §7 learned in the easy weeks: the next phase starts with it.
  const news = type === 'reentry' ? undefined : data.news;
  const adjust = data.adjust + (news ? news.learned - news.used : 0);
  const cur = st.now?.phase;
  const planned = plan.find((p) => p.type === type && p.id === choice.plannedId) ?? (plan[0]?.type === type ? plan[0] : undefined);
  const next = body.body ? dayTargets(body.body, type, { burnAdjust: adjust, pace, tracking: defaultTracking(type) }) : undefined;
  const a = cur ? trainingWords(cur.type) : undefined;
  const b = trainingWords(type);
  const rows: [string, string | undefined, string][] = [
    ['Calories', now ? `${fmtNum(now.kcal)} kcal` : undefined, next ? `${fmtNum(next.kcal)} kcal` : '–'],
    ['Protein', now ? `${now.protein} g` : undefined, next ? `${next.protein} g` : '–'],
    ['Main lifts', a?.main, b.main],
    ['Extras', a?.extras, b.extras],
    ['Tracking', cur ? TRACKING_NAMES[cur.tracking] : undefined, TRACKING_NAMES[defaultTracking(type)]],
  ];
  return (
    <Sheet title="Change phase" onClose={onClose}>
      <Seg options={TYPES.map((t) => ({ value: t, label: PHASE_NAMES[t] }))} value={type} onChange={(t) => (setType(t), setWeeks(plan.find((p) => p.type === t)?.weeks ?? defaultWeeks(t)))} fit />
      <p className="text-[15px] leading-snug">{PHASE_FOR[type]}. Weight: {expectedWords(type, body.body?.kg)}.</p>
      {weeks !== undefined ? (
        <Stepper label="weeks" value={String(weeks)} unit={weeks === 1 ? 'week' : 'weeks'} typeDecimal={false} onStep={(d) => setWeeks(Math.max(1, Math.min(26, weeks + d)))} onType={(n) => setWeeks(Math.max(1, Math.min(26, Math.round(n))))} />
      ) : (
        <p className="text-[15px] text-soft">Open: it runs until you change it.</p>
      )}
      {type === 'cut' && <PacePicker value={pace} kg={body.body?.kg} onChange={setPicked} />}
      <div className="surface px-[18px] py-2.5">
      <table className="w-full text-[15px] leading-snug">
        <thead>
          <tr className="text-left text-soft">
            <th className="w-24 pb-1 font-bold" />
            <th className="pb-1 font-bold">Now</th>
            <th className="pb-1 font-bold">{PHASE_NAMES[type]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, x, y]) => (
            <tr key={k} className="border-t border-line align-top">
              <td className="py-2 pr-2 text-[15px] font-semibold text-soft">{k}</td>
              <td className="py-2 pr-2 text-soft">{x ?? '–'}</td>
              <td className={`py-2 ${x !== y ? 'font-semibold' : ''}`}>{y}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {news && <p className="text-[15px] leading-snug">{burnWords(news)}</p>}
      <TextField label="Why I’m doing this" value={why} placeholder="Optional, one line" onChange={setWhy} />
      <p className="text-[15px] leading-snug text-soft">Nothing is lost: the {cur ? PHASE_NAMES[cur.type] : 'old phase'} stays in the list below. {used ? 'Starts tomorrow morning; today keeps its numbers.' : 'Starts today.'}</p>
      <Button
        big
        className="w-full"
        disabled={cur?.type === type && !planned}
        onClick={async () => {
          const undo = await rememberPhases();
          const from = await changePhase({ type, weeks, why: why.trim() || undefined, pace: type === 'cut' ? pace : undefined, plannedId: planned?.id }, dayKey());
          toast(`${PHASE_NAMES[type]} starts ${from === dayKey() ? 'today' : 'tomorrow'}.`, { undo });
          onClose();
        }}
      >
        Change to {PHASE_NAMES[type]}
      </Button>
    </Sheet>
  );
}

const LEVELS: { value: Pause['level']; label: string }[] = [
  { value: 'meals', label: 'Meals only' },
  { value: 'camera', label: 'With camera' },
  { value: 'off', label: 'Off' },
];
const LEVEL_TEXT: Record<Pause['level'], string> = {
  meals: 'One tap per meal, “Ate” or “Ate, with protein”. No calories anywhere.',
  camera: 'A photo per meal. With the AI helper, rough calories and protein as a range for the day. No target, no judgement.',
  off: 'Nothing at all.',
};

/** §6.7 Pause: Vacation with a return date, or Ill with an open end. */
export function PauseSheet({ onClose }: { onClose: () => void }) {
  const today = dayKey();
  const [kind, setKind] = useState<'vacation' | 'ill'>('vacation');
  const [until, setUntil] = useState(addDays(today, 7));
  const [level, setLevel] = useState<Pause['level']>('meals');
  return (
    <Sheet title="Pause" onClose={onClose}>
      <Seg
        options={[
          { value: 'vacation', label: 'Vacation' },
          { value: 'ill', label: 'Ill' },
        ]}
        value={kind}
        onChange={setKind}
        big
      />
      {kind === 'vacation' ? (
        <>
          <DateField label="Back on" value={until} min={addDays(today, 1)} onChange={setUntil} />
          <div className="space-y-1.5">
            <Seg options={LEVELS} value={level} onChange={setLevel} />
            <p className="text-[15px] leading-snug text-soft">{LEVEL_TEXT[level]}</p>
          </div>
          <p className="text-[15px] leading-snug">No weigh-ins, no review, no notes about meals. Short sessions with bands or bodyweight fill the dots if you feel like it. On {dayName(until)} I’ll ask “Back home?”.</p>
        </>
      ) : (
        <p className="text-[15px] leading-snug">Nothing is asked or offered until you tap “I’m better”. The first session back is a Short one.</p>
      )}
      <Button
        big
        className="w-full"
        onClick={async () => {
          await startPause(kind, { until: kind === 'vacation' ? until : undefined, level });
          toast(kind === 'ill' ? 'Paused. Get well.' : 'Paused. Enjoy it.');
          onClose();
        }}
      >
        Pause {kind === 'ill' ? 'while ill' : `until ${dayName(until)}`}
      </Button>
    </Sheet>
  );
}

/** §6.7 "Then one calm screen: Welcome back. Week 4 of your Cut continues." */
export function WelcomeScreen({ nav }: { nav: Nav }) {
  const w = useLiveQuery(() => getMeta<{ day: string; text: string } | null>('welcomeBack', null), []);
  if (w === undefined) return null;
  return (
    <Screen title="Welcome back" onBack={nav.back}>
      <Section>
        <p className="text-[23px] leading-[1.34] font-semibold tracking-[-0.028em]">{w?.text ?? 'Your plan carries on.'}</p>
        <p className="text-[15px] leading-snug text-soft">Weigh-ins from the first 7 days are shown but not judged: travel adds water.</p>
        <Button big className="w-full" onClick={() => nav.tab('today')}>
          To Today
        </Button>
      </Section>
    </Screen>
  );
}
