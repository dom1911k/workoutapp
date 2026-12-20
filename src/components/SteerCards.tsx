import type { Nav } from '../App';
import { PHASE_NAMES, type EndQuestion, type Phase } from '../engine/phases';
import type { PhaseType } from '../engine/types';
import { dayKey, addDays } from '../lib/day';
import { setMeta } from '../lib/db';
import { addEntry } from '../lib/food';
import { lightTap } from '../lib/haptics';
import { answerEnd, answerGap, dayName, endPause, updatePause, type Steer } from '../lib/phases';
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
      <p className="text-[20px] leading-snug">{gap.days} days without an entry. Were you away, ill, or just not logging?</p>
      <div className="flex gap-2">
        <Button kind={first ? 'primary' : 'solid'} className="flex-1" onClick={go('away')}>
          Away
        </Button>
        <Button kind="outline" className="flex-1" onClick={go('ill')}>
          Ill
        </Button>
        <Button kind="outline" className="flex-[1.4]" onClick={go('not-logging')}>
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
      <p className="text-[20px] leading-snug">Back home?</p>
      <div className="flex gap-2">
        <Button kind={first ? 'primary' : 'solid'} className="flex-[2]" onClick={() => void comeBack(nav)}>
          Yes, I’m back
        </Button>
        <Button kind="outline" className="flex-1" onClick={() => p && void updatePause(p.id, { until: addDays(dayKey(), 1) })}>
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
      <p className="text-[20px] leading-snug">Get well. Nothing to do here.</p>
      <Button kind={first ? 'primary' : 'outline'} className="w-full" onClick={() => void comeBack(nav)}>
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
      <Button kind={first ? 'primary' : 'solid'} className="flex-1" onClick={() => void ate(false)()}>
        Ate
      </Button>
      <Button kind="outline" className="flex-1" onClick={() => void ate(true)()}>
        Ate, with protein
      </Button>
    </div>
  );
}

const nextName = (n?: Phase | PhaseType) => (n === undefined ? undefined : typeof n === 'string' ? PHASE_NAMES[n] : PHASE_NAMES[n.type]);

/**
 * §2 at the planned end: extend, move on, or 2 weeks at maintenance first. After 10 weeks of
 * cutting it suggests the maintenance break.
 */
export function EndBody({ q, st, nav, first }: { q: EndQuestion; st: Steer; nav: Nav; first: boolean }) {
  const n = st.now!;
  const name = PHASE_NAMES[n.phase.type];
  const next = nextName(q.next);
  const go = (a: Parameters<typeof answerEnd>[0]) => () => void answerEnd(a, q).then(() => toast('Done. Changes start now, or tomorrow morning if today is under way.', 3000));
  if (q.reason === 'long-cut')
    return (
      <div className="space-y-3">
        <p className="text-[17px] leading-snug">{q.cutWeeks} weeks of cutting. Two weeks at maintenance now lets body and head catch up; then the Cut carries on where it was.</p>
        <div className="flex gap-2">
          <Button kind={first ? 'primary' : 'solid'} className="flex-[2]" onClick={go('break')}>
            Two weeks at maintenance
          </Button>
          <Button kind="outline" className="flex-1" onClick={go('keep-cutting')}>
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
      <div className="grid grid-cols-2 gap-2">
        {next ? (
          <Button kind={first && !q.breakFirst ? 'primary' : 'solid'} onClick={go('next')}>
            On to {next}
          </Button>
        ) : (
          <Button kind={first && !q.breakFirst ? 'primary' : 'solid'} onClick={() => nav.open('phase')}>
            Choose next
          </Button>
        )}
        <Button kind={first && q.breakFirst ? 'primary' : 'outline'} onClick={go('break')}>
          2 weeks maintain
        </Button>
        <Button kind="outline" onClick={go('extend')}>
          2 weeks longer
        </Button>
        <Button kind="outline" onClick={go('later')}>
          Ask me later
        </Button>
      </div>
    </div>
  );
}

/** §2 the suggested first plan, shown once as a proposal I can edit. */
export function ProposalBody({ st, nav }: { st: Steer; nav: Nav }) {
  const plan = st.phases.filter((p) => !p.start).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const words = plan.map((p) => `${PHASE_NAMES[p.type]} ${p.weeks ? `${p.weeks} weeks` : 'open'}`).join(', then ');
  return (
    <div className="space-y-3">
      <p className="text-[17px] leading-snug">After the {st.now ? PHASE_NAMES[st.now.phase.type] : 'Re-entry'}, the suggested plan: {words}. Then you choose.</p>
      <div className="flex gap-2">
        <Button kind="solid" className="flex-1" onClick={() => void setMeta('proposalSeen', true)}>
          Looks good
        </Button>
        <Button kind="outline" className="flex-1" onClick={() => (void setMeta('proposalSeen', true), nav.open('phase'))}>
          Change it
        </Button>
      </div>
    </div>
  );
}

/** §10.1 review day, from midday: the review, on top. */
export function ReviewBody({ nav, first, day }: { nav: Nav; first: boolean; day: string }) {
  return (
    <div className="space-y-3">
      <p className="text-[17px] leading-snug">About 3 minutes: how the week went, and at most one change.{day !== dayKey() ? ` From ${dayName(day)}.` : ''}</p>
      <Button kind={first ? 'primary' : 'solid'} className="w-full" onClick={() => nav.open('review')}>
        Weekly review
      </Button>
    </div>
  );
}
