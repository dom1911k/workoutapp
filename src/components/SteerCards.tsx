import { useState } from 'react';
import type { Nav } from '../App';
import { PHASE_NAMES, paceWords, type CutPace, type EndQuestion, type Phase } from '../engine/phases';
import type { PhaseType } from '../engine/types';
import { dayKey, addDays } from '../lib/day';
import { setMeta } from '../lib/db';
import { addEntry } from '../lib/food';
import { lightTap } from '../lib/haptics';
import { useLiveQuery } from '../lib/live';
import { fmtNum } from '../lib/num';
import { answerEnd, answerGap, dayName, endPause, setPace, updatePause, type Steer } from '../lib/phases';
import type { BurnNews } from '../lib/review';
import { bodyNow } from '../lib/targets';
import { toast } from './Toast';
import { Button } from './ui';

/** §6.7 "Were you away, ill, or just not logging?" One tap files the gap. */
export function GapBody({ gap, first }: { gap: { from: string; days: number }; first: boolean }) {
  const go = (a: 'away' | 'ill' | 'not-logging') => () => {
    lightTap();
    void answerGap(a, gap).then(() => toast(a === 'not-logging' ? 'Got it. Carry on from today.' : 'Filed as a pause. Those days don’t count.'));
  };
  return (
    <div className="space-y-3">
      <p className="text-[17px] leading-snug">Were you away, ill, or just not logging?</p>
      <div className="flex gap-2">
        <Button kind={first ? 'primary' : 'fill'} className="flex-1" onClick={go('away')}>
          Away
        </Button>
        <Button kind="fill" className="flex-1" onClick={go('ill')}>
          Ill
        </Button>
        <Button kind="fill" className="flex-[1.4]" onClick={go('not-logging')}>
          Not logging
        </Button>
      </div>
    </div>
  );
}

/** Back home or better (§6.7): ends the pause, then the welcome screen. */
async function comeBack(nav: Nav) {
  const r = await endPause();
  if (!r) return;
  await setMeta('welcomeBack', { day: dayKey(), text: r.text });
  nav.open('welcome');
}

/** §6.7 on the return date: "Back home?" rather than switching by itself. */
export function BackHomeBody({ st, nav, first }: { st: Steer; nav: Nav; first: boolean }) {
  const p = st.now?.paused;
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button kind={first ? 'primary' : 'fill'} className="flex-[2]" onClick={() => void comeBack(nav)}>
          Yes, I’m back
        </Button>
        <Button kind="fill" className="flex-1" onClick={() => p && void updatePause(p.id, { until: addDays(dayKey(), 1) })}>
          Not yet
        </Button>
      </div>
    </div>
  );
}

/** Ill: nothing is asked or offered until "I'm better". */
export function IllBody({ nav, first }: { nav: Nav; first: boolean }) {
  return (
    <div className="space-y-3">
      <Button kind={first ? 'primary' : 'fill'} className="w-full" onClick={() => void comeBack(nav)}>
        I’m better
      </Button>
    </div>
  );
}

/** Vacation, meals only: one tap per meal, "Ate" or "Ate, with protein". No calories anywhere. */
export function AteBody({ meal, name, first }: { meal: string; name: string; first: boolean }) {
  const ate = (protein: boolean) => async () => {
    lightTap();
    const e = await addEntry({ day: dayKey(), meal, kind: 'food', name: protein ? 'Ate, with protein' : 'Ate' });
    toast(`${name}: noted.`, { undo: () => void import('../lib/food').then((f) => f.deleteEntry(e.id)) });
  };
  return (
    <div className="flex gap-2">
      <Button kind={first ? 'primary' : 'fill'} className="flex-1" onClick={() => void ate(false)()}>
        Ate
      </Button>
      <Button kind="fill" className="flex-1" onClick={() => void ate(true)()}>
        Ate, with protein
      </Button>
    </div>
  );
}

const nextName = (n?: Phase | PhaseType) => (n === undefined ? undefined : typeof n === 'string' ? PHASE_NAMES[n] : PHASE_NAMES[n.type]);

/** §7 the next phase starts with what I really burn, learned in the easy weeks (0.22.1). */
export const burnWords = (b: BurnNews) => `By your food and weigh-ins you burn more like ${fmtNum(b.learned)} kcal a day than ${fmtNum(b.used)}. The next phase counts with that.`;

/**
 * §2 at the planned end: extend, move on, or 2 weeks at maintenance first. After 10 weeks of
 * cutting it suggests the maintenance break.
 */
export function EndBody({ q, st, nav, first, burn }: { q: EndQuestion; st: Steer; nav: Nav; first: boolean; burn?: BurnNews }) {
  const n = st.now!;
  const name = PHASE_NAMES[n.phase.type];
  const next = nextName(q.next);
  const go = (a: Parameters<typeof answerEnd>[0]) => () => void answerEnd(a, q).then((r) => r && toast(r.text, { undo: r.undo }));
  if (q.reason === 'long-cut')
    return (
      <div className="space-y-3">
        <p className="text-[17px] leading-snug">{q.cutWeeks} weeks of cutting. Two weeks at maintenance now lets body and head catch up; then the Cut carries on where it was.</p>
        <div className="flex gap-2">
          <Button kind={first ? 'primary' : 'fill'} className="flex-[2]" onClick={go('break')}>
            Two weeks at maintenance
          </Button>
          <Button kind="fill" className="flex-1" onClick={go('keep-cutting')}>
            Keep cutting
          </Button>
        </div>
      </div>
    );
  return (
    <div className="space-y-3">
      <p className="text-[17px] leading-snug">
        {n.over ? `The ${name} is past its planned ${n.weeks} weeks.` : `The ${name} ends with this week.`} {q.breakFirst ? 'After this long a Cut, two weeks at maintenance first is the gentle way.' : next ? `Next in the plan: ${next}.` : 'Nothing is planned after it.'}
      </p>
      {burn && <p className="text-[17px] leading-snug">{burnWords(burn)}</p>}
      <div className="grid grid-cols-2 gap-2">
        {next ? (
          <Button kind={first && !q.breakFirst ? 'primary' : 'fill'} onClick={go('next')}>
            On to {next}
          </Button>
        ) : (
          <Button kind={first && !q.breakFirst ? 'primary' : 'fill'} onClick={() => nav.open('phase')}>
            Choose next
          </Button>
        )}
        <Button kind={first && q.breakFirst ? 'primary' : 'fill'} onClick={go('break')}>
          2 weeks maintain
        </Button>
        <Button kind="fill" onClick={go('extend')}>
          {n.phase.type === 'reentry' ? 'One more easy week' : '2 weeks longer'}
        </Button>
        <Button kind="fill" onClick={go('later')}>
          Ask me later
        </Button>
      </div>
      <Button kind="quiet" className="w-full" onClick={() => nav.open('story', { id: n.phase.id })}>
        How it went
      </Button>
    </div>
  );
}

/** §6.5 "Gentle, about 0.3 kg a week, better for muscle" or "Faster, about 0.4 kg a week", at my weight. */
export function PacePicker({ value, kg, onChange }: { value: CutPace; kg?: number; onChange: (p: CutPace) => void }) {
  const options: [CutPace, string, string][] = [
    ['gentle', 'Gentle', `${paceWords('gentle', kg)}, better for muscle`],
    ['faster', 'Faster', paceWords('faster', kg)],
  ];
  return (
    <div className="space-y-2" role="radiogroup" aria-label="How fast should the Cut go?">
      {options.map(([id, name, words]) => (
        <button key={id} role="radio" aria-checked={value === id} onClick={() => onChange(id)} className={`block min-h-[62px] w-full rounded-[24px] px-[18px] py-2.5 text-left leading-snug ${value === id ? 'bg-pick text-on-pick' : 'bg-fill active:brightness-95'}`}>
          <span className="block text-[17px] font-bold tracking-[-0.012em]">{name}</span>
          <span className="block text-[15px] font-medium">{words}</span>
        </button>
      ))}
    </div>
  );
}

/** §6.5 when a Cut starts: how fast? Gentle is picked, and it counts as long as nothing else is chosen. */
export function PaceBody({ phase, first }: { phase: Phase; first: boolean }) {
  const [pace, pick] = useState<CutPace>('gentle');
  const kg = useLiveQuery(async () => (await bodyNow()).body?.kg, []);
  return (
    <div className="space-y-3">
      <p className="text-[17px] leading-snug">How fast should it go?</p>
      <PacePicker value={pace} kg={kg} onChange={pick} />
      <Button kind={first ? 'primary' : 'fill'} className="w-full" onClick={() => void setPace(phase.id, pace).then((when) => toast(`${pace === 'gentle' ? 'Gentle' : 'Faster'}, ${paceWords(pace, kg)}.${when === 'tomorrow' ? ' The calories change tomorrow.' : ''}`))}>
        Cut like this
      </Button>
    </div>
  );
}

/** §2 the suggested first plan, shown once as a proposal I can edit. */
export function ProposalBody({ st, nav, first }: { st: Steer; nav: Nav; first: boolean }) {
  const plan = st.phases.filter((p) => !p.start).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const words = plan.map((p) => `${PHASE_NAMES[p.type]} ${p.weeks ? `${p.weeks} weeks` : 'open'}`).join(', then ');
  return (
    <div className="space-y-3">
      <p className="text-[17px] leading-snug">After the {st.now ? PHASE_NAMES[st.now.phase.type] : 'Re-entry'}, the suggested plan: {words}. Then you choose.</p>
      <div className="flex gap-2">
        <Button kind={first ? 'primary' : 'fill'} className="flex-1" onClick={() => void setMeta('proposalSeen', true)}>
          Looks good
        </Button>
        <Button kind="fill" className="flex-1" onClick={() => (void setMeta('proposalSeen', true), nav.open('phase'))}>
          Change it
        </Button>
      </div>
    </div>
  );
}

/** §10.1 what the weekly review is, under its name on the big card. */
export const reviewWords = (day: string) => `About 3 minutes: how the week went, and at most one change.${day !== dayKey() ? ` From ${dayName(day)}.` : ''}`;
