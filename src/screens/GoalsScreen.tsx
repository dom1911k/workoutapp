import { useState } from 'react';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { NumberField, Seg, Switch, TextField } from '../components/inputs';
import { toast } from '../components/Toast';
import { Box, Button, Screen, Section, Skeleton } from '../components/ui';
import { canSet, KIND_NAMES, type Conflict, type Goal, type GoalKind, type GoalRole } from '../engine/goals';
import { PHASE_NAMES, weightBand } from '../engine/phases';
import { plateLimit } from '../engine/plates';
import { SESSIONS_PER_WEEK } from '../engine/tuning';
import { dayKey } from '../lib/day';
import { newId } from '../lib/db';
import { allGoals, answerReached, checkGoal, deleteGoal, goalViews, progressWords, saveGoal, type GoalView } from '../lib/goals';
import { steer } from '../lib/phases';
import { targetsFor } from '../lib/targets';
import { activeGym } from '../lib/training';

const LIFTS = [
  { value: 'bench', label: 'Bench' },
  { value: 'squat', label: 'Squat' },
  { value: 'deadlift', label: 'Deadlift' },
  { value: 'ohp', label: 'Press' },
];
const ROLE_WORD: Record<GoalRole, string> = { push: 'Push', hold: 'Hold', parked: 'Parked' };

/** §3 goals: at most one main Push goal and two others; everything else parked, visible but quiet. */
export function GoalsScreen({ nav }: { nav: Nav }) {
  const data = useLiveQuery(async () => ({ views: await goalViews(), st: await steer() }), []);
  if (!data) return <Screen title="Goals" onBack={nav.back}><Skeleton /></Screen>;
  const { views, st } = data;
  const act = views.filter((v) => v.goal.role !== 'parked' && !v.goal.reached);
  const parked = views.filter((v) => v.goal.role === 'parked' || v.goal.reached);
  return (
    <Screen title="Goals" meta={st.label} subtitle="One main goal and two others at a time. The rest are parked: kept, but quiet." onBack={nav.back}>
      <Section label="Now" right={`${act.length} of 3`}>
        {act.length === 0 && <p className="text-[15px] text-soft">No active goals.</p>}
        <div>
          {act.map((v) => (
            <GoalRow key={v.goal.id} v={v} onClick={() => nav.open('goal', { id: v.goal.id })} />
          ))}
        </div>
        <Button kind="fill" className="w-full" onClick={() => nav.open('goal', { kind: 'new' })}>
          Add a goal
        </Button>
      </Section>
      {parked.length > 0 && (
        <Section label="Parked">
          <div>
            {parked.map((v) => (
              <GoalRow key={v.goal.id} v={v} quiet onClick={() => nav.open('goal', { id: v.goal.id })} />
            ))}
          </div>
        </Section>
      )}
    </Screen>
  );
}

function GoalRow({ v, onClick, quiet }: { v: GoalView; onClick: () => void; quiet?: boolean }) {
  const g = v.goal;
  const tag = g.reached ? 'Reached' : g.main ? 'Main, Push' : ROLE_WORD[g.role];
  return (
    <button onClick={onClick} className="block w-full border-t border-line py-3 text-left first:border-t-0 active:opacity-60">
      <span className="flex items-baseline gap-2">
        <span className={`min-w-0 flex-1 text-[18px] font-bold tracking-[-0.01em] ${quiet ? 'text-soft' : ''}`}>{v.name}</span>
        <span className="shrink-0 text-[15px] font-semibold text-soft">{tag}</span>
      </span>
      {!quiet && <span className="mt-0.5 block text-[15px] leading-snug">{progressWords(g, v.progress)}</span>}
      {!quiet && v.progress.share !== undefined && g.role === 'push' && (
        <span className="mt-2 block h-2.5 overflow-hidden rounded-full bg-fill" aria-hidden>
          <span className="block h-full rounded-full bg-bar" style={{ width: `${Math.round(v.progress.share * 100)}%` }} />
        </span>
      )}
    </button>
  );
}

/** One goal: set it, change its role, or park it. The conflict check comes before it's active. */
export function GoalScreen({ nav, id, kind: k }: { nav: Nav; id?: string; kind?: string }) {
  const data = useLiveQuery(async () => ({ goals: await allGoals(), st: await steer(), t: await targetsFor(), views: await goalViews(), gym: await activeGym() }), []);
  const [draft, setDraft] = useState<Goal | null>(null);
  const [warn, setWarn] = useState<Conflict[] | null>(null);
  const [value, setValue] = useState<number | undefined>(undefined);
  if (!data) return <Screen title="Goal" onBack={nav.back}><Skeleton /></Screen>;
  const { goals, st, t, views, gym } = data;
  const existing = id ? goals.find((g) => g.id === id) : undefined;
  const phaseType = st.now?.phase.type ?? 'maintain';
  const fresh = (kind: GoalKind): Goal => {
    const band = weightBand(phaseType);
    return {
      id: newId(),
      kind,
      role: 'push',
      since: dayKey(),
      phaseId: st.now?.phase.id,
      createdAt: Date.now(),
      ...(kind === 'lift' ? { exerciseId: 'bench', weight: undefined, reps: 5 } : {}),
      ...(kind === 'weight' ? { rate: band ? [band[0], band[1]] : [-0.25, 0.25] } : {}),
      ...(kind === 'sessions' ? { target: SESSIONS_PER_WEEK } : {}),
      ...(kind === 'protein' ? { target: t?.protein ?? 150 } : {}),
      ...(kind === 'regular' ? { target: 0.8 } : {}),
      ...(kind === 'waist' ? { unit: 'cm' } : {}),
      ...(kind === 'custom' ? { name: '', unit: '', higher: true } : {}),
    };
  };
  const g = draft ?? existing ?? (k && k !== 'new' ? fresh(k as GoalKind) : undefined);
  const set = (p: Partial<Goal>) => (setDraft({ ...(g as Goal), ...p }), setWarn(null));
  const view = existing ? views.find((v) => v.goal.id === existing.id) : undefined;

  if (!g)
    return (
      <Screen title="New goal" onBack={nav.back}>
        <Section label="What kind">
          <div>
            {(Object.keys(KIND_NAMES) as GoalKind[]).map((kind) => (
              <button key={kind} onClick={() => setDraft(fresh(kind))} className="flex min-h-14 w-full items-center border-t border-line text-left text-[18px] first:border-t-0 active:opacity-60">
                {KIND_NAMES[kind]}
              </button>
            ))}
          </div>
        </Section>
      </Screen>
    );

  const ready = g.kind === 'lift' ? !!g.exerciseId && !!g.weight : g.kind === 'custom' ? !!g.name?.trim() && g.target !== undefined : g.kind === 'weight' ? !!g.rate || g.targetKg !== undefined : g.target !== undefined;

  const save = async (overrule = false) => {
    const room = canSet(goals, g.id, g.role, g.main);
    if (!room.ok) return toast(room.why, 4000);
    if (!overrule && g.role !== 'parked') {
      const c = await checkGoal(g);
      if (c.length) return setWarn(c);
    }
    await saveGoal(existing?.preset ? { ...g, edited: true } : g);
    toast(existing ? 'Saved.' : 'Goal set.');
    nav.back();
  };

  return (
    <Screen title={existing ? 'Goal' : KIND_NAMES[g.kind]} meta={g.phaseId && st.now?.phase.id === g.phaseId ? `with your ${PHASE_NAMES[phaseType]}` : undefined} onBack={nav.back}>
      {view && (
        <Section label="Where it is">
          <p className="text-[17px] leading-snug">{progressWords(g, view.progress)}</p>
        </Section>
      )}
      <Section label="The goal">
        {g.kind === 'lift' && (
          <>
            <Seg options={LIFTS} value={g.exerciseId ?? 'bench'} onChange={(exerciseId) => set({ exerciseId })} />
            <div className="flex gap-2">
              <NumberField stack className="flex-1" label="Weight" unit="kg" value={g.weight} onChange={(weight) => set({ weight })} />
              <NumberField stack className="flex-1" label="Reps" decimal={false} value={g.reps} placeholder="max" onChange={(reps) => set({ reps })} />
            </div>
            <p className="text-[15px] text-soft">Without reps it’s an estimated max.</p>
            {!!g.weight && plateLimit(gym, g.weight, g.reps) && <p className="text-[16px] leading-snug font-semibold">{plateLimit(gym, g.weight, g.reps)}</p>}
          </>
        )}
        {g.kind === 'weight' && (
          <>
            <div className="flex gap-2">
              <NumberField stack className="flex-1" label="Pace from" unit="% a wk" value={g.rate?.[0]} onChange={(a) => set({ rate: [a ?? 0, g.rate?.[1] ?? 0] })} />
              <NumberField stack className="flex-1" label="to" unit="% a wk" value={g.rate?.[1]} onChange={(b) => set({ rate: [g.rate?.[0] ?? 0, b ?? 0] })} />
            </div>
            <NumberField label="Reach" unit="kg, optional" value={g.targetKg} onChange={(targetKg) => set({ targetKg })} />
          </>
        )}
        {g.kind === 'sessions' && <NumberField label="Sessions" unit="a week" decimal={false} value={g.target} onChange={(target) => set({ target })} />}
        {g.kind === 'protein' && <NumberField label="Protein" unit="g a day" decimal={false} value={g.target} onChange={(target) => set({ target })} />}
        {g.kind === 'waist' && <NumberField label="Waist" unit="cm" value={g.target} onChange={(target) => set({ target })} />}
        {g.kind === 'regular' && <NumberField label="Good days" unit="% of days" decimal={false} value={g.target !== undefined ? Math.round(g.target * 100) : undefined} onChange={(n) => set({ target: n === undefined ? undefined : n / 100 })} />}
        {g.kind === 'custom' && (
          <>
            <TextField label="Name" value={g.name ?? ''} placeholder="e.g. Pull-ups in a row" onChange={(name) => set({ name })} />
            <div className="flex gap-2">
              <NumberField stack className="flex-1" label="Goal" value={g.target} onChange={(target) => set({ target })} />
              <label className="field flex min-h-13 min-w-0 flex-1 flex-col px-[18px] pt-2">
                <span className="text-[15px] leading-tight font-semibold text-soft">Unit</span>
                <input value={g.unit ?? ''} onChange={(e) => set({ unit: e.target.value })} className="w-full min-w-0 bg-transparent py-1.5 text-[20px] font-bold outline-none" />
              </label>
            </div>
            <Seg
              options={[
                { value: 'up', label: 'Higher is better' },
                { value: 'down', label: 'Lower is better' },
              ]}
              value={g.higher === false ? 'down' : 'up'}
              onChange={(v) => set({ higher: v === 'up' })}
            />
            {existing && (
              <div className="flex items-end gap-2">
                <NumberField stack className="flex-1" label="Today’s number" value={value} onChange={setValue} />
                <Button
                  kind="fill"
                  disabled={value === undefined}
                  onClick={async () => {
                    await saveGoal({ ...existing, values: [...(existing.values ?? []).filter((x) => x.day !== dayKey()), { day: dayKey(), value: value! }] });
                    setValue(undefined);
                    toast('Noted.');
                  }}
                >
                  Add
                </Button>
              </div>
            )}
          </>
        )}
      </Section>
      <Section label="Role">
        <Seg options={(['push', 'hold', 'parked'] as GoalRole[]).map((r) => ({ value: r, label: ROLE_WORD[r] }))} value={g.role} onChange={(role) => set({ role, main: role === 'push' ? g.main : false })} />
        <p className="text-[15px] leading-snug text-soft">{g.role === 'push' ? 'Working to improve it.' : g.role === 'hold' ? 'It just mustn’t get worse.' : 'Kept, but quiet.'}</p>
        {g.role === 'push' && (
          <button role="switch" aria-checked={!!g.main} onClick={() => set({ main: !g.main })} className="flex min-h-12 w-full items-center gap-3 text-left active:opacity-60">
            <span className="flex-1 text-[16px] font-semibold">My main goal</span>
            <Switch on={!!g.main} />
          </button>
        )}
      </Section>
      {warn && (
        <>
          <Box warn className="space-y-2.5">
            {warn.map((c) => (
              <p key={c.text}>{c.text}</p>
            ))}
            <div className="flex gap-2">
              {warn.find((c) => c.suggest) && (
                <Button kind="fill" className="flex-1" onClick={() => (set({ role: warn.find((c) => c.suggest)!.suggest!.role, main: false }), setWarn(null))}>
                  Make it Hold
                </Button>
              )}
              <Button kind="fill" className="flex-1" onClick={() => void save(true)}>
                Keep it anyway
              </Button>
            </div>
          </Box>
        </>
      )}
      <div className="space-y-2">
        <Button big className="w-full" disabled={!ready || !!warn} onClick={() => void save()}>
          {existing ? 'Save' : 'Set this goal'}
        </Button>
        {existing && (
          <Button kind="quiet" className="w-full" onClick={() => void deleteGoal(existing.id).then(() => (toast('Goal deleted.'), nav.back()))}>
            Delete
          </Button>
        )}
      </div>
    </Screen>
  );
}

/** §3 "When a goal is reached: one calm card with three choices: hold it, set the next one, or park it." */
export function ReachedBody({ v, first }: { v: GoalView; first: boolean }) {
  return (
    <div className="space-y-3">
      <p className="text-[17px] leading-snug">{v.name}.</p>
      <div className="flex gap-2">
        <Button kind={first ? 'primary' : 'fill'} className="flex-1" onClick={() => void answerReached(v, 'next')}>
          Next one
        </Button>
        <Button kind="fill" className="flex-1" onClick={() => void answerReached(v, 'hold')}>
          Hold it
        </Button>
        <Button kind="fill" className="flex-1" onClick={() => void answerReached(v, 'park')}>
          Park
        </Button>
      </div>
    </div>
  );
}
