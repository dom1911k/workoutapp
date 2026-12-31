import { useState } from 'react';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { HurtsSheet } from '../components/HurtsSheet';
import { NumberField, Seg } from '../components/inputs';
import { toast } from '../components/Toast';
import { Button, KV, Screen, Section, Skeleton } from '../components/ui';
import { programme, PROGRAMMES } from '../engine/programme';
import { AREAS } from '../engine/pain';
import { SIZE_MINUTES } from '../engine/tuning';
import type { Size } from '../engine/types';
import { addDays, dayKey } from '../lib/day';
import { db } from '../lib/db';
import { clearPainStop, exerciseById, getProfile, getSettings, injuries, painStops, saveProfile, saveSettings, type Profile } from '../lib/training';
import { steer } from '../lib/phases';
import { dayName } from './HistoryScreen';
import { retarget } from '../lib/targets';

/** 3 or 4 workouts pick the programme. Which day is up to me: the next workout waits its turn. */
export function WorkoutsAWeek({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <>
      <Seg options={PROGRAMMES.map((p) => ({ value: p.id, label: String(p.sessions.length), sub: p.name })).reverse()} value={value} onChange={onChange} />
      <p className="text-[15px] text-soft">{programme(value).sessions.map((x) => x.name).join(', ')}, one after the other, on whatever day you like.</p>
    </>
  );
}

const area = (a: string) => AREAS.find((x) => x.id === a)?.name ?? a;

/** Programme, usual length, phase, lighter week, and what hurts. */
export function TrainingSettingsScreen({ nav }: { nav: Nav }) {
  const data = useLiveQuery(async () => {
    const stops = await painStops();
    return {
      st: await steer(),
      s: await getSettings(),
      inj: await injuries(),
      stops: await Promise.all(stops.map(async (p) => ({ ...p, name: (await exerciseById(p.exerciseId))?.name ?? p.exerciseId }))),
    };
  }, []);
  const [hurts, setHurts] = useState(false);
  if (!data?.s) return <Screen title="Programme" onBack={nav.back}><Skeleton /></Screen>;
  const { s, st, inj, stops } = data;
  const today = dayKey();
  const save = (p: Partial<typeof s>) => saveSettings({ ...s, ...p });
  return (
    <Screen title="Programme" onBack={nav.back}>
      <Section label="How many workouts a week?">
        <WorkoutsAWeek value={s.programmeId} onChange={(programmeId) => void save({ programmeId })} />
        <p className="text-[15px] text-soft">Switching keeps all your history.</p>
      </Section>
      <Section label="Usual length">
        <Seg options={(['full', 'short', 'minimum'] as Size[]).map((v) => ({ value: v, label: `${SIZE_MINUTES[v][0]}–${SIZE_MINUTES[v][1]}` }))} value={s.size} onChange={(size) => void save({ size })} />
      </Section>
      <Section label="Phase" right={st.label}>
        <p className="text-[15px] leading-snug">The phase sets how the main lifts progress, the targets and how much you track.</p>
        <Button kind="fill" className="w-full" onClick={() => nav.open('phase')}>
          Phase and plan
        </Button>
        {st.lighterWeek ? (
          <Button kind="fill" className="w-full" onClick={() => void save({ lighterWeekFrom: undefined, lighterWeekCountFrom: today })}>
            End the lighter week
          </Button>
        ) : (
          st.training.type !== 'reentry' && (
            <Button kind="quiet" className="w-full" onClick={() => void save({ lighterWeekFrom: today, lighterWeekCountFrom: addDays(today, 7) })}>
              Start a lighter week now
            </Button>
          )
        )}
      </Section>
      <Section label="What hurts">
        {!inj.length && !stops.length && <p className="text-[15px] text-soft">Nothing noted.</p>}
        <div>
          {inj.map((i) => (
            <KV key={i.id} k={i.now ? 'Hurts now' : 'Old injury'}>
              <span className="flex items-center gap-2">
                <span className="flex-1">
                  {area(i.area)}
                  {i.trigger && <span className="text-soft">, {i.trigger}</span>}
                </span>
                <button className="-mr-1 min-h-12 shrink-0 rounded-full bg-fill px-4 text-[15px] font-bold active:brightness-95" onClick={() => void db.injuries.put({ ...i, cleared: today } as never).then(() => toast('Noted as fine again.'))}>
                  Fine now
                </button>
              </span>
            </KV>
          ))}
          {stops.map((p) => (
            <KV key={p.exerciseId} k="Stopped">
              <span className="flex items-center gap-2">
                <span className="flex-1">
                  {p.name}, after pain on {dayName(p.day)}
                </span>
                <button className="-mr-1 min-h-12 shrink-0 rounded-full bg-fill px-4 text-[15px] font-bold active:brightness-95" onClick={() => void clearPainStop(p.exerciseId)}>
                  Try again
                </button>
              </span>
            </KV>
          ))}
        </div>
        <Button kind="fill" className="w-full" onClick={() => setHurts(true)}>
          Something hurts
        </Button>
        <p className="text-[15px] text-soft">The app never diagnoses. If something keeps coming back, a doctor or physio is the right person.</p>
      </Section>
      <Button kind="quiet" className="w-full" onClick={() => nav.open('why')}>
        Why this way?
      </Button>
      {hurts && <HurtsSheet onClose={() => setHurts(false)} />}
    </Screen>
  );
}

/** §4 step 1, changeable later. */
export function MeScreen({ nav }: { nav: Nav }) {
  const stored = useLiveQuery(getProfile, []);
  const [me, setMe] = useState<Profile | null>(null);
  if (!stored) return <Screen title="You" onBack={nav.back}><Skeleton /></Screen>;
  const p = me ?? stored;
  const change = (next: Profile) => {
    setMe(next);
    void saveProfile(next).then(() => retarget());
  };
  return (
    <Screen title="You" subtitle="For the calorie estimate. A change moves today’s targets only if nothing is logged yet, otherwise tomorrow’s." onBack={nav.back}>
      <Section>
        <NumberField label="Height" unit="cm" decimal={false} value={p.height} onChange={(height) => change({ ...p, height })} />
        <NumberField label="Born in" decimal={false} value={p.birthYear} onChange={(birthYear) => change({ ...p, birthYear })} />
        <Seg
          options={[
            { value: 'male', label: 'Male' },
            { value: 'female', label: 'Female' },
          ]}
          value={p.sex}
          onChange={(sex) => change({ ...p, sex })}
        />
        <Seg
          options={[
            { value: 'low', label: 'Little' },
            { value: 'some', label: 'Some' },
            { value: 'active', label: 'Active' },
            { value: 'very', label: 'Very' },
          ]}
          value={p.activity}
          onChange={(activity) => change({ ...p, activity })}
        />
        <p className="text-[15px] text-soft">Active outside training. Your weight comes from the weigh-ins.</p>
      </Section>
    </Screen>
  );
}
