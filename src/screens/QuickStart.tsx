import { useState, type ReactNode } from 'react';
import type { Nav } from '../App';
import { GymForm } from '../components/GymForm';
import { InjuryFields, toInjury, type InjuryDraft } from '../components/HurtsSheet';
import { NumberField, Seg, TimeField, Toggles } from '../components/inputs';
import { BackButton, Button, Section } from '../components/ui';
import { presetGym } from '../engine/gym';
import { AREAS } from '../engine/pain';
import { programme } from '../engine/programme';
import { WEEKDAYS_SHORT } from '../engine/queue';
import { SIZE_MINUTES } from '../engine/tuning';
import type { Layoff } from '../engine/strength';
import type { Gym, Size } from '../engine/types';
import { db, newId, setMeta } from '../lib/db';
import { dayKey } from '../lib/day';
import { defaultSettings, reentryWeeksFor, saveGym, saveProfile, saveSettings, type Injury, type Profile } from '../lib/training';
import { startPhases } from '../lib/phases';
import { ensureGoals } from '../lib/goals';
import { DataScreen } from './DataScreen';

/** The launcher icon's drawing: a black barbell on signal orange. */
const Logo = () => (
  <svg width="88" height="88" viewBox="18 18 72 72" aria-hidden>
    <circle cx="54" cy="54" r="36" fill="var(--color-accent)" />
    <g fill="#121212">
      <rect x="26" y="52" width="56" height="4" />
      <rect x="34" y="37" width="7" height="34" />
      <rect x="43" y="42" width="5" height="24" />
      <rect x="60" y="42" width="5" height="24" />
      <rect x="67" y="37" width="7" height="34" />
    </g>
  </svg>
);

const LAYOFFS: { value: Layoff; label: string }[] = [
  { value: 'under4w', label: 'Under 4 weeks ago' },
  { value: 'w4to8', label: '4–8 weeks ago' },
  { value: 'm2to6', label: '2–6 months ago' },
  { value: 'longer', label: 'Longer ago' },
];

/** One quick start screen: back, where you are, a title, and the main button at the bottom. */
function Step({ n, title, hint, onBack, children, bottom }: { n: number; title: string; hint?: ReactNode; onBack: () => void; children: ReactNode; bottom: ReactNode }) {
  return (
    <div className="fade-in mx-auto flex min-h-dvh max-w-xl flex-col px-5 pt-safe">
      <header className="flex min-h-12 items-center gap-1">
        <BackButton onClick={onBack} />
        <span className="flex-1 text-[15px] font-semibold text-soft">Quick start, {n} of 4</span>
      </header>
      <div className="mt-1 mb-5 flex gap-1.5" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <i key={i} className={`h-1.5 flex-1 rounded-full ${i <= n ? 'bg-bar' : 'bg-fill'}`} />
        ))}
      </div>
      <h1 className="text-[30px] leading-[1.15] tracking-[-0.035em]">{title}</h1>
      {hint && <p className="mt-1.5 text-[16px] leading-snug text-soft">{hint}</p>}
      <div className="mt-4 flex-1 space-y-4">{children}</div>
      <div className="sticky bottom-0 mt-4 flex flex-col gap-2 bg-bg pt-2 pb-main">{bottom}</div>
    </div>
  );
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <Section label={label}>{children}</Section>
);

/**
 * §4: the only things asked up front, one per screen, back always works. The first workout
 * should be possible within 3 minutes of opening the app.
 */
export function QuickStart({ nav }: { nav: Nav }) {
  const [step, setStep] = useState(0);
  const [me, setMe] = useState<Profile>({ id: 'me' });
  const [gym, setGym] = useState<Gym>(presetGym());
  const [layoff, setLayoff] = useState<Layoff>('longer');
  const [days, setDays] = useState<number[]>([0, 1, 3, 4]);
  const [time, setTime] = useState('18:30');
  const [size, setSize] = useState<Size>('full');
  const [hurts, setHurts] = useState<null | boolean>(null);
  const [injury, setInjury] = useState<InjuryDraft>({ now: true, trigger: '' });
  const [injuries, setInjuries] = useState<Injury[]>([]);

  const finish = async (list: Injury[]) => {
    const today = dayKey();
    const s = {
      ...defaultSettings(today),
      layoff,
      days: [...days].sort(),
      time,
      size,
      programmeId: days.length && days.length <= 3 ? 'full-body' : 'upper-lower',
      reentryWeeks: reentryWeeksFor(layoff),
    };
    await db.transaction('rw', [db.profile, db.equipmentProfiles, db.meta, db.injuries, db.weighIns, db.phases], async () => {
      await saveProfile(me);
      await saveGym(gym, true);
      await saveSettings(s);
      await startPhases(s.reentryWeeks, today);
      for (const i of list) await db.injuries.put(i as never);
      if (me.weight) await db.weighIns.put({ id: newId(), day: today, at: Date.now(), kg: me.weight } as never);
      await setMeta('setupDone', true);
    });
    await ensureGoals(today);
    nav.tab('train');
  };

  if (step === -1) return <DataScreen nav={{ ...nav, back: () => setStep(0) }} />;

  if (step === 0)
    return (
      <div className="fade-in mx-auto flex min-h-dvh max-w-xl flex-col px-5 pt-safe">
        <div className="flex flex-1 flex-col justify-center gap-3">
          <Logo />
          <h1 className="mt-2.5 text-[84px] leading-none tracking-[-0.06em]">Rack</h1>
          <p className="text-[23px] leading-[1.34] font-semibold tracking-[-0.028em] text-pretty text-soft">Training, food and weight, steered by the phase you’re in.</p>
          <p className="text-[16px] text-soft">Everything stays on this phone.</p>
        </div>
        <div className="flex flex-col gap-2.5 pb-main">
          <div className="text-center text-[15px] font-semibold text-soft">About 3 minutes to your first workout</div>
          <Button big className="w-full" onClick={() => setStep(1)}>
            Start fresh
          </Button>
          <Button kind="fill" className="w-full" onClick={() => setStep(-1)}>
            Restore from a backup
          </Button>
        </div>
      </div>
    );

  if (step === 1)
    return (
      <Step n={1} title="You" hint="For the calorie estimate later. Skip anything you’d rather fill in later." onBack={() => setStep(0)} bottom={<Button big className="w-full" onClick={() => setStep(2)}>Next</Button>}>
        <div className="surface space-y-2 p-4">
          <NumberField label="Height" unit="cm" decimal={false} value={me.height} onChange={(height) => setMe({ ...me, height })} />
          <NumberField label="Born in" decimal={false} placeholder="1990" value={me.birthYear} onChange={(birthYear) => setMe({ ...me, birthYear })} />
          <NumberField label="Weight now" unit="kg" value={me.weight} onChange={(weight) => setMe({ ...me, weight })} />
        </div>
        <Row label="Sex (the calorie formula needs it)">
          <Seg
            options={[
              { value: 'male', label: 'Male' },
              { value: 'female', label: 'Female' },
            ]}
            value={me.sex}
            onChange={(sex) => setMe({ ...me, sex })}
          />
        </Row>
        <Row label="Active outside training">
          <Seg
            options={[
              { value: 'low', label: 'Little' },
              { value: 'some', label: 'Some' },
              { value: 'active', label: 'Active' },
              { value: 'very', label: 'Very' },
            ]}
            value={me.activity}
            onChange={(activity) => setMe({ ...me, activity })}
          />
          <p className="text-[15px] text-soft">Little: desk and car. Some: walks most days. Active: on your feet a lot. Very: physical work.</p>
        </Row>
      </Step>
    );

  if (step === 2)
    return (
      <Step
        n={2}
        title="Your gym"
        hint="Set up for your home gym. Change only what’s different."
        onBack={() => setStep(1)}
        bottom={
          <>
            <Button big className="w-full" onClick={() => setStep(3)}>
              Next
            </Button>
            <Button kind="quiet" className="w-full" onClick={() => setStep(3)}>
              Finish the details later
            </Button>
          </>
        }
      >
        <GymForm gym={gym} onChange={setGym} />
      </Step>
    );

  if (step === 3)
    return (
      <Step n={3} title="Training" onBack={() => setStep(2)} bottom={<Button big className="w-full" onClick={() => setStep(4)}>Next</Button>}>
        <Row label="When did you last train regularly?">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="When did you last train regularly?">
            {LAYOFFS.map((l) => (
              <button
                key={l.value}
                role="radio"
                aria-checked={layoff === l.value}
                onClick={() => setLayoff(l.value)}
                className={`min-h-13 rounded-[28px] px-3 py-1 text-[16px] leading-tight font-bold ${layoff === l.value ? 'bg-pick text-on-pick' : 'bg-fill active:brightness-95'}`}
              >
                {l.label}
              </button>
            ))}
          </div>
          <p className="text-[15px] text-soft">
            You start with {reentryWeeksFor(layoff) === 1 ? '1 easier week' : `${reentryWeeksFor(layoff)} easier weeks`} (Re-entry), finding today’s weights from scratch. They count from your first workout. Then a suggested plan: Cut 8 weeks, Maintain 2. You can change it any time.
          </p>
        </Row>
        <Row label="Days you’d like to train">
          <Toggles options={WEEKDAYS_SHORT.map((label, value) => ({ value, label: label.slice(0, 2) }))} value={days} onChange={setDays} />
          <p className="text-[15px] text-soft">
            A soft plan, not a calendar. {days.length && days.length <= 3 ? 'With 3 days or fewer: 3× full body.' : '4 days: upper / lower.'}{' '}
            {programme(days.length && days.length <= 3 ? 'full-body' : 'upper-lower').sessions.map((s) => s.name).join(', ')}.
          </p>
        </Row>
        <Row label="Roughly what time">
          <TimeField value={time} onChange={setTime} />
        </Row>
        <Row label="Usual session length">
          <Seg
            options={(['full', 'short', 'minimum'] as Size[]).map((v) => ({ value: v, label: `${SIZE_MINUTES[v][0]}–${SIZE_MINUTES[v][1]} min` }))}
            value={size}
            onChange={setSize}
          />
        </Row>
      </Step>
    );

  // Step 4: pain. "No" is one tap.
  return (
    <Step
      n={4}
      title="Anything hurt?"
      hint="Does anything hurt right now, or is there an old injury to respect?"
      onBack={() => (hurts ? setHurts(null) : setStep(3))}
      bottom={
        hurts ? (
          <>
            <Button
              big
              className="w-full"
              disabled={!injury.area && !injuries.length}
              onClick={() =>
                void finish(injury.area ? [...injuries, toInjury(injury)] : injuries)
              }
            >
              Done
            </Button>
            <Button
              kind="quiet"
              className="w-full"
              disabled={!injury.area}
              onClick={() => {
                setInjuries([...injuries, toInjury(injury)]);
                setInjury({ now: true, trigger: '' });
              }}
            >
              Add another
            </Button>
          </>
        ) : (
          <>
            <Button big className="w-full" onClick={() => void finish([])}>
              No, all fine
            </Button>
            <Button kind="fill" className="w-full" onClick={() => setHurts(true)}>
              Yes
            </Button>
          </>
        )
      }
    >
      {hurts && (
        <>
          {injuries.length > 0 && <p className="mb-2 text-[15px] text-soft">Added: {injuries.map((i) => AREAS.find((a) => a.id === i.area)?.name).join(', ')}.</p>}
          <div className="surface space-y-4 px-[18px] py-4">
            <InjuryFields value={injury} onChange={setInjury} />
          </div>
        </>
      )}
    </Step>
  );
}
