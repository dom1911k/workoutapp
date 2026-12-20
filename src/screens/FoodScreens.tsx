import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { Seg, Stepper } from '../components/inputs';
import { toast } from '../components/Toast';
import { KcalProtein } from '../components/Targets';
import { Box, Button, KV, Screen, Section, Skeleton } from '../components/ui';
import { BLS_CREDIT, BLS_DOI } from '../engine/bls';
import type { DayStatus } from '../engine/food';
import { inQuiet, reminderTime } from '../engine/reminder';
import { dayTargets, restingNeed, weekAverage } from '../engine/targets';
import { ACTIVITY_FACTOR, ACTIVITY_DEFAULT, PROTEIN_PER_KG, REMINDER } from '../engine/tuning';
import { blsInfo, importBls } from '../lib/catalog';
import { addDays, dayKey, weekStart } from '../lib/day';
import { db } from '../lib/db';
import { anchors as getAnchors } from '../lib/food';
import { fmtNum } from '../lib/num';
import { OFF_CREDIT } from '../lib/off';
import { reminderSettings, setReminder } from '../lib/reminders';
import { bodyNow, burnAdjust, changeProtein, changes, foodWeek, targetsFor, type ChangeRow } from '../lib/targets';
import { steer } from '../lib/phases';
import { learnedBurn, reviewDay } from '../lib/review';
import { TRACKING_NAMES } from '../engine/phases';
import { dayName } from './HistoryScreen';

const STATUS_WORD: Record<DayStatus, string> = { complete: '✓ complete', partial: 'partial', open: 'open', 'not-tracked': 'not tracked' };
const shortDate = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** §6.2 weekly totals: each day of the week, and the average of the complete days. */
export function FoodWeekScreen({ nav }: { nav: Nav }) {
  const today = dayKey();
  const [monday, setMonday] = useState(weekStart(today));
  const data = useLiveQuery(async () => {
    const anchors = await getAnchors();
    return foodWeek(monday, anchors, today);
  }, [monday]);
  const isThisWeek = monday === weekStart(today);
  const weekNav = (
    <div className="flex items-center justify-between border-b border-rule py-1">
      <button aria-label="Week before" onClick={() => setMonday(addDays(monday, -7))} className="-ml-3 flex h-12 w-12 items-center justify-center active:bg-fill">
        <ChevronLeft size={22} strokeWidth={1.6} />
      </button>
      <span className="label font-medium">{isThisWeek ? 'This week' : `${shortDate(monday)} – ${shortDate(addDays(monday, 6))}`}</span>
      <button aria-label="Next week" disabled={isThisWeek} onClick={() => setMonday(addDays(monday, 7))} className="-mr-3 flex h-12 w-12 items-center justify-center active:bg-fill disabled:opacity-25">
        <ChevronRight size={22} strokeWidth={1.6} />
      </button>
    </div>
  );
  if (!data) return <Screen title="Week" meta="Food" onBack={nav.back}>{weekNav}<Skeleton /></Screen>;
  const avg = weekAverage(data);
  const top = Math.max(...data.map((d) => Math.max(d.kcal, d.target ?? 0)), 1) * 1.05;
  return (
    <Screen title="Week" meta="Food" onBack={nav.back}>
      {weekNav}
      <Section label="Average" right={avg ? `${avg.n} complete ${avg.n === 1 ? 'day' : 'days'}` : undefined}>
        {avg ? (
          <>
            <KcalProtein kcal={avg.kcal} protein={avg.protein} />
            <p className="text-[15px] leading-snug text-ink-soft">
              {avg.target !== undefined ? `Target about ${fmtNum(avg.target)} kcal and ${avg.proteinTarget} g protein. ` : ''}Only complete days count.
            </p>
          </>
        ) : (
          <p className="text-[17px] leading-snug">Not enough logged to say anything about calories this week. That’s fine.</p>
        )}
      </Section>
      <Section label="Days">
        <div>
          {data.length === 0 && <p className="text-[15px] text-ink-soft">Nothing yet.</p>}
          {data.map((d) => (
            <div key={d.day} className="space-y-1.5 border-t border-rule py-2.5 first:border-t-0">
              <div className="flex items-baseline gap-3">
                <span className="w-24 shrink-0 text-[16px] font-medium">{d.day === today ? 'Today' : dayName(d.day).split(' ')[0]}</span>
                <span className="min-w-0 flex-1 font-mono text-[14px]">{d.status === 'not-tracked' ? '–' : `${fmtNum(Math.round(d.kcal))} kcal · ${Math.round(d.protein)} g`}</span>
                <span className="label shrink-0 text-[10.5px] text-ink-soft">{d.day === today && d.status !== 'complete' ? 'today' : STATUS_WORD[d.status]}</span>
              </div>
              {d.status !== 'not-tracked' && (
                <div className="relative h-2 border border-ink" aria-hidden>
                  <div className={`absolute inset-y-0 left-0 ${d.complete ? 'bg-ink' : 'hatch'}`} style={{ width: `${Math.min(100, (d.kcal / top) * 100)}%` }} />
                  {d.target !== undefined && <div className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `${(d.target / top) * 100}%` }} />}
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="text-[13.5px] leading-snug text-ink-soft">Solid bar: complete day. Hatched: not complete, left out of the average. The tick is that day’s target.</p>
      </Section>
    </Screen>
  );
}

/**
 * §6.4 the food database. It can only be downloaded by hand, so it's imported here from the
 * file, once. Credits for both sources live here too.
 */
export function FoodDataScreen({ nav }: { nav: Nav }) {
  const info = useLiveQuery(async () => ({
    bls: await blsInfo(),
    scanned: await db.foods.where('source').equals('off').count(),
    mine: await db.foods.where('source').equals('mine').count(),
  }), []);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!info) return <Screen title="Food data" onBack={nav.back}><Skeleton /></Screen>;
  const pick = () => {
    setError(null);
    input.current?.click();
  };
  const run = async (f: File) => {
    setBusy(0);
    try {
      const n = await importBls(f, setBusy);
      toast(`${fmtNum(n)} foods imported. Search works offline now.`, 3000);
    } catch (e) {
      setError((e as Error).message || 'Couldn’t read that file. Pick BLS_4_0_Daten_2025_DE.xlsx from the download.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <Screen title="Food data" subtitle="Search works offline from the German food database (BLS). Packs you scan come from Open Food Facts." onBack={nav.back}>
      <input
        ref={input}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void run(f);
        }}
      />
      {error && (
        <Section>
          <Box warn>
            <p role="alert">{error}</p>
          </Box>
        </Section>
      )}
      {busy !== null && (
        <Section label="Reading the file">
          <p className="font-mono text-[17px]" aria-live="polite">
            {busy ? `${fmtNum(busy)} foods so far…` : 'Opening…'}
          </p>
          <p className="text-[14px] text-ink-soft">Takes a little while. Keep Rack open.</p>
        </Section>
      )}
      {info.bls ? (
        <Section n="01" label="Food database" right="on this phone">
          <div>
            <KV k="Foods">{fmtNum(info.bls.count)}</KV>
            <KV k="Imported">{new Date(info.bls.importedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</KV>
            {info.bls.fileName && <KV k="File">{info.bls.fileName}</KV>}
          </div>
          <p className="text-[14px] leading-snug text-ink-soft">Not part of backups. On a new phone, import the file again.</p>
          <Button kind="outline" className="w-full" disabled={busy !== null} onClick={pick}>
            Import again
          </Button>
        </Section>
      ) : (
        <Section n="01" label="Get the food database" right="once">
          <ol className="list-decimal space-y-2 pl-5 text-[16px] leading-snug">
            <li>
              Open the{' '}
              <a href={BLS_DOI} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-4">
                download page
              </a>{' '}
              in any browser, on the phone or a computer. It checks you’re a person first.
            </li>
            <li>
              Download <b className="font-mono text-[14px]">BLS_4_0_Daten_2025_DE.xlsx</b>. From a computer, put it on the phone (Google Drive or a cable).
            </li>
            <li>Pick it here. Rack keeps the few columns it needs.</li>
          </ol>
          <Button kind="solid" className="w-full" disabled={busy !== null} onClick={pick}>
            Choose the file
          </Button>
        </Section>
      )}
      <Section n="02" label="Your foods">
        <div>
          <KV k="Scanned">{info.scanned === 1 ? '1 pack' : `${info.scanned} packs`}, kept on the phone</KV>
          <KV k="Your own">{info.mine === 1 ? '1 food' : `${info.mine} foods`}</KV>
        </div>
      </Section>
      <Section n="03" label="Sources">
        <p className="text-[14px] leading-relaxed text-ink-soft">
          {BLS_CREDIT}{' '}
          <a href={BLS_DOI} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            {BLS_DOI.replace('https://', '')}
          </a>
        </p>
        <p className="text-[14px] leading-relaxed text-ink-soft">{OFF_CREDIT}</p>
      </Section>
    </Screen>
  );
}

const ACTIVE_WORD: Record<string, string> = { low: 'little', some: 'some', active: 'active', very: 'very active' };

/**
 * §6.5 targets. The phase sets them (§2); the weekly review moves them (§8). By hand: protein per
 * kg. A change starts tomorrow morning, or now if nothing is logged today.
 */
export function EatingScreen({ nav }: { nav: Nav }) {
  const data = useLiveQuery(async () => {
    const st = await steer();
    return { st, body: await bodyNow(), t: await targetsFor(), adjust: await burnAdjust(), learned: await learnedBurn(), log: await changes(8), reviewDay: await reviewDay() };
  }, []);
  const [perKg, setPerKg] = useState<number | null>(null);
  if (!data) return <Screen title="Targets" onBack={nav.back}><Skeleton /></Screen>;
  const { st, body, t, adjust, learned, log } = data;
  if (!body.body)
    return (
      <Screen title="Targets" onBack={nav.back}>
        <Section>
          <p className="text-[17px] leading-snug">For calorie and protein targets I need your {body.missing.join(', ')}.</p>
          <Button kind="solid" className="w-full" onClick={() => nav.open('me')}>
            Fill in
          </Button>
        </Section>
      </Screen>
    );
  const b = body.body;
  const ph = st.now?.phase;
  const type = ph?.type ?? 'maintain';
  const defaultKg = type === 'cut' ? PROTEIN_PER_KG.cut : PROTEIN_PER_KG.other;
  const saved = ph?.proteinPerKg ?? defaultKg;
  const pk = perKg ?? saved;
  const changed = Math.abs(pk - saved) > 0.01;
  const factor = ACTIVITY_FACTOR[b.activity ?? ACTIVITY_DEFAULT];
  const preview = t ? dayTargets(b, type, { proteinPerKg: pk, kcalAdjust: ph?.kcalAdjust, burnAdjust: adjust, tracking: t.tracking }) : undefined;
  return (
    <Screen title="Targets" subtitle="A first guess from a formula. Your weigh-ins and complete days correct it, through the weekly review." onBack={nav.back}>
      <Section n="01" label="Set by your phase" right={st.label}>
        {st.now?.paused ? (
          <p className="text-[16px] leading-snug">Paused: no targets until you’re back.</p>
        ) : (
          <p className="text-[16px] leading-snug">{PHASE_EATS[type]}</p>
        )}
        <Button kind="outline" className="w-full" onClick={() => nav.open('phase')}>
          Phase and plan
        </Button>
      </Section>
      <Section n="02" label="What you burn in a day">
        <div>
          <KV k="At rest">{fmtNum(Math.round(restingNeed(b) / 10) * 10)} kcal</KV>
          <KV k="Formula">
            about {fmtNum(Math.round((restingNeed(b) * factor) / 10) * 10)} kcal <span className="text-ink-soft">(× {factor}, {ACTIVE_WORD[b.activity ?? ACTIVITY_DEFAULT]} outside training)</span>
          </KV>
          {adjust !== 0 && <KV k="Review">{adjust > 0 ? '+' : '−'}{fmtNum(Math.abs(adjust))} kcal, from your own numbers</KV>}
          {learned?.value !== undefined && <KV k="Learned">about {fmtNum(learned.value)} kcal</KV>}
          <KV k="From">
            {b.kg.toFixed(1)} kg, {b.heightCm} cm, {b.age} years
          </KV>
        </div>
        <p className="text-[14px] leading-snug text-ink-soft">Training is already in this. No calories are added back for workouts.</p>
      </Section>
      {preview && (
        <Section n="03" label="Each day" right={t?.tracking === 'full' ? undefined : `${TRACKING_NAMES[t!.tracking!]} tracking`}>
          <KcalProtein kcal={preview.kcal} protein={preview.protein} />
          <div>
            <KV k="On target">
              {fmtNum(preview.low)}–{fmtNum(preview.high)} kcal
            </KV>
            <KV k="Fat">at least {preview.fat} g</KV>
            <KV k="Carbs">about {preview.carbs} g, the rest</KV>
          </div>
          {t?.tracking === 'light' && <p className="text-[14px] leading-snug text-ink-soft">Light tracking: only meals and protein are shown during the day.</p>}
          {t?.tracking === 'off' && <p className="text-[14px] leading-snug text-ink-soft">Tracking is off in this phase: only weigh-ins.</p>}
          {preview.floorLimited && <Box>Held at the limit: a Cut never goes lower than this for you. It just takes longer.</Box>}
        </Section>
      )}
      <Section n="04" label="Protein" right="a minimum, more is fine">
        <Stepper
          size="md"
          label="protein per kg"
          value={pk.toFixed(1)}
          unit="g per kg of bodyweight"
          onStep={(d) => setPerKg(Math.min(PROTEIN_PER_KG.max, Math.max(PROTEIN_PER_KG.min, Math.round((pk + d * 0.1) * 10) / 10)))}
          onType={(n) => setPerKg(Math.min(PROTEIN_PER_KG.max, Math.max(PROTEIN_PER_KG.min, Math.round(n * 10) / 10)))}
        />
        <Button
          kind={changed ? 'primary' : 'outline'}
          className="w-full"
          disabled={!changed || !ph}
          onClick={async () => {
            const when = await changeProtein(Math.abs(pk - defaultKg) > 0.01 ? pk : undefined, 'by hand');
            setPerKg(null);
            toast(when === 'now' ? 'Saved. Starts now.' : 'Saved. Starts tomorrow morning, today keeps its targets.', 3000);
          }}
        >
          {changed ? 'Save protein' : 'No changes'}
        </Button>
      </Section>
      <Section n="05" label="Changes">
        <p className="text-[15px] leading-snug">The weekly review on {WEEKDAY[data.reviewDay]} can move calories by up to 150 kcal, once a week. A change by hand starts the next morning.</p>
        {log.length > 0 && (
          <ul className="space-y-1">
            {log.map((c) => (
              <li key={c.id} className="flex gap-3 text-[15px] leading-snug">
                <span className="w-16 shrink-0 font-mono text-[13px] text-ink-soft">{shortDate(c.day ?? dayKey(c.at))}</span>
                <span>{changeWords(c)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </Screen>
  );
}

const WEEKDAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const PHASE_EATS: Record<string, string> = {
  reentry: 'Re-entry: eat what you burn. Weight isn’t judged yet.',
  cut: 'Cut: lose about 0.5 % of your weight a week. Never more than 20 % under what you burn, never under what your body needs at rest.',
  maintain: 'Maintain: eat what you burn and keep your weight.',
  build: 'Build: about 5 % more than you burn, for slow, steady gains.',
  peak: 'Peak: eat what you burn, so the heavy sessions have fuel.',
};

/** One line per change: what moved, and why. */
function changeWords(c: ChangeRow): string {
  const why = c.why ? ` (${c.why})` : '';
  if (c.kind === 'protein') return `Protein ${c.to === undefined ? 'back to the default' : `${c.to} g per kg`}${why}.`;
  if (c.kind === 'kcal' || c.kind === 'burn') return `Calories ${Number(c.to) > 0 ? '+' : '−'}${Math.abs(Number(c.to))} kcal${why}.`;
  if (c.kind === 'phase') return `Phase: ${String(c.to)}${why}.`;
  if (c.kind === 'eating') return `Eating: ${String((c.to as { mode?: string })?.mode ?? '')}${why}.`;
  return `${c.kind}: ${String(c.to ?? '')}${why}.`;
}

/** §6.1 reminders: off unless switched on, one per meal, with the rules in plain words. */
export function RemindersScreen({ nav }: { nav: Nav }) {
  const data = useLiveQuery(async () => ({ anchors: await getAnchors(), s: await reminderSettings() }), []);
  const [busy, setBusy] = useState(false);
  if (!data) return <Screen title="Reminders" onBack={nav.back}><Skeleton /></Screen>;
  const sorted = [...data.anchors].sort((a, b) => (a.time < b.time ? -1 : 1));
  return (
    <Screen
      title="Reminders"
      subtitle={`Quiet, ${REMINDER.afterMin} minutes after a meal’s time, only if it isn’t logged yet. Never repeated, at most ${REMINDER.maxPerDay} a day, none from ${REMINDER.quietFrom} to ${REMINDER.quietTo}.`}
      onBack={nav.back}
    >
      {sorted.map((a) => {
        const on = data.s.meals.includes(a.id);
        const at = reminderTime(a.time);
        const quiet = inQuiet(at);
        return (
          <Section key={a.id} label={a.name} right={`${a.time} → ${at}`}>
            <Seg
              options={[
                { value: 0, label: 'Off' },
                { value: 1, label: 'On' },
              ]}
              value={on ? 1 : 0}
              onChange={async (v) => {
                if (busy || !!v === on) return;
                setBusy(true);
                const ok = await setReminder(a.id, !!v);
                setBusy(false);
                if (!ok) toast('Notifications are off for Rack. Allow them in Android settings, then try again.', 5000);
              }}
            />
            {on && quiet && <p className="text-[14px] leading-snug text-ink-soft">{at} falls in the quiet hours, so this one never rings. Move the meal time to change that.</p>}
          </Section>
        );
      })}
      <p className="pt-3 text-[14px] leading-snug text-ink-soft">
        The notification has the answer built in: “Ate my usual” (if the meal has a usual one), “Skipped” and “Open”. The first two work without opening Rack.
      </p>
    </Screen>
  );
}
