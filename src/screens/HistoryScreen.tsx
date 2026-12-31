import { useState } from 'react';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { ActivitySheet } from '../components/ActivitySheet';
import { ask } from '../components/Confirm';
import { DateField, leftText, NumberField, ReserveChips, Seg } from '../components/inputs';
import { Sheet } from '../components/Sheet';
import { toast } from '../components/Toast';
import { Button, Empty, Screen, Section, Skeleton } from '../components/ui';
import { lengthText, type Activity } from '../engine/activities';
import { bandsByLevel } from '../engine/gym';
import { programme, template } from '../engine/programme';
import { CALIBRATION_MANY } from '../engine/tuning';
import type { Gym, Size } from '../engine/types';
import { activities } from '../lib/activities';
import { addDays, dayKey, weekStart } from '../lib/day';
import { db } from '../lib/db';
import { planFree, planSession, setsLine, setsOf, startSession, discardSession, type SessionRow, type SetRow } from '../lib/session';
import { activeGym, doneSessions, getSettings } from '../lib/training';

const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const dayName = (day: string) => DAY.format(new Date(`${day}T12:00`)).replace(',', '');
const SIZE_NAME: Record<Size, string> = { full: 'Full', short: 'Short', minimum: 'Minimum' };
const KIND: Record<string, string> = { warmup: 'warm-up', calibration: 'finding', heavy: 'heavy', lighter: 'lighter', work: '' };

/** §5.1: history shows honestly which size each session was. */
export function HistoryScreen({ nav }: { nav: Nav }) {
  const list = useLiveQuery(async () => {
    const done = (await doneSessions()).reverse();
    const counts = new Map<string, number>();
    for (const r of (await db.sets.toArray()) as unknown as SetRow[]) if (r.kind !== 'warmup') counts.set(r.sessionId, (counts.get(r.sessionId) ?? 0) + 1);
    return { sessions: done.map((s) => ({ s, sets: counts.get(s.id) ?? 0 })), other: await activities() };
  }, []);
  const [edit, setEdit] = useState<Activity | null>(null);
  if (!list) return <Screen title="History" onBack={nav.back}><Skeleton /></Screen>;
  const { sessions, other } = list;
  const weeks = [...new Set([...sessions.map((x) => x.s.day), ...other.map((x) => x.day)].map((d) => weekStart(d)))].sort().reverse();
  return (
    <Screen title="History" onBack={nav.back}>
      <div>
        <Button kind="fill" className="w-full" onClick={() => nav.open('logPast')}>
          Log a past session
        </Button>
      </div>
      {!weeks.length && (
        <Empty label="Nothing yet" title="Your sessions will be listed here">
          <p>Every finished session, with its size and sets. Tap one to correct a set or delete it.</p>
        </Empty>
      )}
      {weeks.map((w) => {
        const inWeek = sessions.filter((x) => weekStart(x.s.day) === w);
        const also = other.filter((x) => weekStart(x.day) === w);
        return (
          <Section key={w} label={`Week of ${dayName(w).replace(/^\w+ /, '')}`} right={inWeek.length ? `${inWeek.length} session${inWeek.length === 1 ? '' : 's'}` : undefined}>
            <div>
              {/* §5.8 other activities among the sessions, newest first; they aren't counted with them. */}
              {[...inWeek.map((x) => ({ day: x.s.day, at: x.s.startedAt, x })), ...also.map((o) => ({ day: o.day, at: o.at, o }))]
                .sort((a, b) => (a.day === b.day ? b.at - a.at : a.day < b.day ? 1 : -1))
                .map((r) => ('o' in r ? <ActivityRow key={r.o.id} a={r.o} onClick={() => setEdit(r.o)} /> : <SessionRowButton key={r.x.s.id} {...r.x} onClick={() => nav.open('session', { id: r.x.s.id })} />))}
            </div>
          </Section>
        );
      })}
      {edit && <ActivitySheet a={edit} onClose={() => setEdit(null)} />}
    </Screen>
  );
}

function HistoryRow({ day, title, detail, onClick, plain }: { day: string; title: string; detail: string; onClick: () => void; plain?: boolean }) {
  return (
    <button onClick={onClick} className="flex min-h-14 w-full items-center gap-3 border-t border-line py-2 text-left first:border-t-0 active:opacity-60">
      <span className="w-[86px] shrink-0 text-[15px] font-semibold text-soft">{dayName(day)}</span>
      <span className="min-w-0 flex-1">
        <span className={`block text-[17px] ${plain ? 'font-semibold text-soft' : 'font-bold'}`}>{title}</span>
        <span className="block text-[15px] text-soft">{detail}</span>
      </span>
    </button>
  );
}

const SessionRowButton = ({ s, sets, onClick }: { s: SessionRow; sets: number; onClick: () => void }) => (
  <HistoryRow
    day={s.day}
    title={s.name}
    detail={`${SIZE_NAME[s.size]}, ${sets} set${sets === 1 ? '' : 's'}${s.past ? ', logged later' : `, ${Math.max(1, Math.round(((s.endedAt ?? s.touchedAt) - s.startedAt) / 60000))} min`}${s.lighterWeek ? ', lighter week' : ''}`}
    onClick={onClick}
  />
);

const ActivityRow = ({ a, onClick }: { a: Activity; onClick: () => void }) => <HistoryRow plain day={a.day} title={a.name} detail={`${lengthText(a.mins)}, ${a.felt}`} onClick={onClick} />;

/** One past session: correct a set, delete a set, or delete the session (§5.7). */
export function SessionScreen({ nav, id }: { nav: Nav; id: string }) {
  const data = useLiveQuery(async () => {
    const s = (await db.sessions.get(id)) as unknown as SessionRow | undefined;
    if (!s) return null;
    const gym = ((await db.equipmentProfiles.get(s.gymId)) as unknown as Gym | undefined) ?? (await activeGym());
    return { s, sets: await setsOf(id), bands: bandsByLevel(gym) };
  }, [id]);
  const [edit, setEdit] = useState<SetRow | null>(null);
  if (data === undefined) return <Screen title="" onBack={nav.back}><Skeleton /></Screen>;
  if (data === null) return <Screen title="Deleted" onBack={nav.back}><p className="py-6 text-[17px]">This session no longer exists.</p></Screen>;
  const { s, sets, bands } = data;
  const bandName = (b?: string) => bands.find((x) => x.id === b)?.name;
  return (
    <Screen title={s.name} meta={`${dayName(s.day)}, ${SIZE_NAME[s.size]}${s.past ? ', logged later' : ''}`} onBack={nav.back}>
      {s.items.map((item) => {
        const mine = sets.filter((r) => r.itemKey === item.key);
        if (!mine.length) return null;
        return (
          <Section key={item.key} label={item.name} right={setsLine(item, mine, bandName)}>
            <div>
              {mine.map((r, n) => (
                <button key={r.id} onClick={() => setEdit(r)} className="flex min-h-14 w-full items-center gap-3 border-t border-line text-left first:border-t-0 active:opacity-60">
                  <span className="w-20 shrink-0 text-[15px] font-semibold text-soft">
                    {n + 1} {KIND[r.kind]}
                  </span>
                  <span className="flex-1 text-[16px]">
                    {setsLine(item, [{ ...r, kind: 'work' }], bandName)}
                    {r.reserve !== undefined && <span className="text-soft">, {leftText(r.reserve, r.kind === 'calibration')} left</span>}
                  </span>
                  <span className="text-[15px] font-semibold text-soft">Edit</span>
                </button>
              ))}
            </div>
          </Section>
        );
      })}
      <div>
        <Button
          kind="fill"
          className="w-full !text-danger"
          onClick={async () => {
            if (await ask({ title: `Delete ${s.name}?`, text: 'The session and its sets are deleted. Progress is worked out again without it.', action: 'Delete', danger: true })) {
              await discardSession(s);
              toast('Session deleted.');
              nav.back();
            }
          }}
        >
          Delete this session
        </Button>
      </div>
      {edit && <EditSetSheet row={edit} weighted={(() => { const it = s.items.find((i) => i.key === edit.itemKey); return it?.load === 'barbell' || it?.load === 'dumbbell'; })()} onClose={() => setEdit(null)} />}
    </Screen>
  );
}

function EditSetSheet({ row, weighted, onClose }: { row: SetRow; weighted: boolean; onClose: () => void }) {
  const [weight, setWeight] = useState(row.weight);
  const [reps, setReps] = useState<number | undefined>(row.reps);
  const [reserve, setReserve] = useState(row.reserve);
  return (
    <Sheet title="Correct this set" onClose={onClose}>
      {weighted && <NumberField label="Weight" unit="kg" value={weight} onChange={setWeight} />}
      <NumberField label="Reps" decimal={false} value={reps} onChange={setReps} />
      <ReserveChips value={reserve} onChange={setReserve} test={row.kind === 'calibration' || row.reserve === CALIBRATION_MANY} />
      <div className="flex gap-2">
        <Button
          kind="fill"
          className="flex-1"
          onClick={async () => {
            await db.sets.delete(row.id);
            toast('Set deleted.', { undo: () => void db.sets.put(row as never) });
            onClose();
          }}
        >
          Delete set
        </Button>
        <Button
          className="flex-1"
          disabled={!reps || (weighted && !weight)}
          onClick={async () => {
            await db.sets.put({ ...row, weight: weighted ? weight : row.weight, reps: reps!, reserve } as never);
            onClose();
          }}
        >
          Save
        </Button>
      </div>
    </Sheet>
  );
}

/** §5.7 "I can log past sessions": pick the day and the session, then tick the sets off. */
export function LogPastScreen({ nav }: { nav: Nav }) {
  const settings = useLiveQuery(getSettings, []);
  const today = dayKey();
  const [day, setDay] = useState(addDays(today, -1));
  const [t, setT] = useState<string | null>(null);
  const [size, setSize] = useState<Size>('full');
  if (!settings) return <Screen title="Log a past session" onBack={nav.back}><Skeleton /></Screen>;
  const p = programme(settings.programmeId);
  const go = async () => {
    const tpl = t ? template(t) : undefined;
    const plan = tpl ? await planSession(tpl, size) : await planFree();
    const at = new Date(`${day}T12:00`).getTime();
    const id = await startSession({ ...plan, day, size, startedAt: at, touchedAt: at, past: true });
    nav.replace('workout', { id });
  };
  return (
    <Screen title="Log a past session" subtitle="For a session you did without the app. It counts like any other." onBack={nav.back}>
      <Section label="Day">
        <DateField value={day} max={today} onChange={setDay} />
      </Section>
      <Section label="Session">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Session">
          {[...p.sessions.map((x) => ({ id: x.id as string | null, name: x.name })), { id: null, name: 'Free session' }].map((x) => (
            <button key={x.name} role="radio" aria-checked={t === x.id} onClick={() => setT(x.id)} className={`min-h-13 rounded-[28px] px-3 text-[16px] leading-tight font-bold ${x.id === null ? 'col-span-2' : ''} ${t === x.id ? 'bg-pick text-on-pick' : 'bg-fill active:brightness-95'}`}>
              {x.name}
            </button>
          ))}
        </div>
        {t && (
          <Seg
            options={(['full', 'short', 'minimum'] as Size[]).map((v) => ({ value: v, label: SIZE_NAME[v] }))}
            value={size}
            onChange={setSize}
          />
        )}
      </Section>
      <div>
        <Button big className="w-full" onClick={() => void go()}>
          Log the sets
        </Button>
      </div>
    </Screen>
  );
}
