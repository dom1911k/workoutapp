import { useEffect, useState } from 'react';
import { useLiveQuery } from '../lib/live';
import type { Nav } from '../App';
import { Seg, TextField } from '../components/inputs';
import { toast } from '../components/Toast';
import { onceMore } from '../components/TrainCards';
import { Button, Choice, KV, Screen, Section, Skeleton } from '../components/ui';
import { SIZE_MINUTES } from '../engine/tuning';
import { dayKey } from '../lib/day';
import { answerReview, buildReview, reviewDay, reviews, setReviewDay, skipReview, type Answer, type ReviewNow, type ReviewRow } from '../lib/review';

const SMALLER: Record<string, string> = {
  short: `Short sessions, ${SIZE_MINUTES.short[0]}–${SIZE_MINUTES.short[1]} min`,
  minimum: `Minimum sessions, ${SIZE_MINUTES.minimum[0]}–${SIZE_MINUTES.minimum[1]} min`,
  'three-day': 'The 3-day programme',
};
const kcalWord = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)} kcal`;

/**
 * §8 the weekly review: about 3 minutes, four short cards. One suggestion from the first rule
 * that applies; accept, adjust or decline, with the reason shown. Then one optional sentence.
 */
export function ReviewScreen({ nav }: { nav: Nav }) {
  const [r, setR] = useState<ReviewNow | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [helped, setHelped] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void buildReview(dayKey()).then((x) => setR(x ?? null));
  }, []);
  if (!r) return <Screen title="Weekly review" onBack={nav.back}><Skeleton /></Screen>;
  const s = r.suggestion;
  const picked = (a: Answer) => answer && JSON.stringify(answer) === JSON.stringify(a);
  const choice = (a: Answer, label: string) => (
    <Choice key={label} on={!!picked(a)} className="!min-h-13 w-full !px-[18px] text-left" onClick={() => setAnswer(a)}>
      {label}
    </Choice>
  );

  let options: React.ReactNode = null;
  if (!s.change) options = null;
  else if (s.kind === 'pain')
    options = (
      <>
        {choice({ kind: 'accept' }, 'Lighter for 2 weeks')}
        {choice({ kind: 'accept', choice: 'swap' }, 'Swap it for 2 weeks')}
        {choice({ kind: 'decline' }, 'Leave it as it is')}
      </>
    );
  else if (s.kind === 'smaller')
    options = (
      <>
        {s.smaller!.map((x) => choice({ kind: 'accept', choice: x }, SMALLER[x]))}
        {choice({ kind: 'decline' }, 'Keep it as it is')}
      </>
    );
  else if ((s.kind === 'kcal' || s.kind === 'burn') && s.kcal)
    options = (
      <>
        {choice({ kind: 'accept' }, `Yes, ${kcalWord(s.kcal)}`)}
        {Math.abs(s.kcal) > 50 && choice({ kind: 'accept', kcal: Math.sign(s.kcal) * 50 }, `Smaller step: ${kcalWord(Math.sign(s.kcal) * 50)}`)}
        {choice({ kind: 'decline' }, 'Not this week')}
      </>
    );
  else
    options = (
      <>
        {choice({ kind: 'accept' }, 'Yes')}
        {choice({ kind: 'decline' }, 'Not this week')}
      </>
    );

  const done = async () => {
    setBusy(true);
    await answerReview(r, s.change ? answer! : { kind: 'seen' }, helped);
    toast(answer?.kind === 'accept' ? 'Done. Changes start tomorrow morning, or now if nothing is logged today.' : 'Done. See you next week.', 3500);
    nav.back();
  };

  return (
    <Screen title="Weekly review" meta={`Week from ${new Date(`${r.first}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')}`} onBack={nav.back}>
      <Section label="Training">
        <p className="text-[17px] leading-snug">{r.cards.training}</p>
        {r.easy && (
          <Button kind="fill" className="w-full" onClick={onceMore}>
            One more easy week
          </Button>
        )}
      </Section>
      <Section label="Food">
        <p className="text-[17px] leading-snug">{r.cards.food}</p>
      </Section>
      <Section label="Weight">
        <p className="text-[17px] leading-snug">{r.cards.weight}</p>
        {r.burnNote && <p className="text-[15px] leading-snug text-soft">{r.burnNote}</p>}
      </Section>
      <Section label={s.change ? 'One suggestion' : 'This week'}>
        <p className="text-[20px] leading-snug font-bold tracking-[-0.02em]">{s.text}</p>
        <p className="text-[15px] leading-snug text-soft">{s.reason}</p>
        {options && <div className="space-y-2">{options}</div>}
      </Section>
      <Section label="What helped this week?" right="optional">
        <TextField value={helped} onChange={setHelped} placeholder="One sentence, for later" multiline />
      </Section>
      {!!r.plates?.length && (
        <Section label="Your plates">
          {r.plates.map((p) => (
            <p key={p.id} className="text-[17px] leading-snug">
              {p.text}
            </p>
          ))}
        </Section>
      )}
      {r.backupDays !== undefined && (
        <Section>
          <p className="text-[16px] leading-snug">Your last copy outside this phone is {r.backupDays} days old. A backup that only lives on the phone is lost with the phone.</p>
          <Button kind="fill" className="w-full" onClick={() => nav.open('data')}>
            Send a backup
          </Button>
        </Section>
      )}
      <div className="space-y-2">
        <Button big className="w-full" disabled={busy || (s.change && !answer)} onClick={() => void done()}>
          {s.change && !answer ? 'Choose above' : 'Done'}
        </Button>
        <Button kind="quiet" className="w-full" onClick={() => void skipReview().then(() => nav.back())}>
          Not now
        </Button>
      </div>
    </Screen>
  );
}

const WEEKDAYS: { value: number; label: string }[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, value) => ({ value, label }));
const ANSWER_WORDS: Record<NonNullable<ReviewRow['answer']>, string> = { accepted: 'accepted', adjusted: 'adjusted', declined: 'not this week', seen: 'seen' };
const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

/** §8 the review's day (Sunday unless I choose another), and the log of past reviews. */
export function ReviewSettingsScreen({ nav }: { nav: Nav }) {
  const data = useLiveQuery(async () => ({ day: await reviewDay(), rows: await reviews() }), []);
  if (!data) return <Screen title="Weekly review" onBack={nav.back}><Skeleton /></Screen>;
  return (
    <Screen title="Weekly review" subtitle="Once a week, about 3 minutes. Big changes only happen here." onBack={nav.back}>
      <Section label="Day">
        <Seg options={WEEKDAYS} value={data.day} onChange={(d) => void setReviewDay(d)} />
        <p className="text-[15px] leading-snug text-soft">It comes up on Today that day once a meal is logged, and the next day if you miss it.</p>
      </Section>
      <Section label="Before" right={data.rows.length ? `${data.rows.length}` : undefined}>
        {!data.rows.length && <p className="text-[15px] text-soft">Nothing yet. Every review stays here, with the numbers behind it.</p>}
        <div>
          {data.rows.map((r) => (
            <KV key={r.id} k={SHORT.format(new Date(`${r.week}T12:00`))}>
              {r.suggestion.text}
              <span className="text-soft">, {r.answer ? ANSWER_WORDS[r.answer] : 'open'}{r.choice ? `: ${r.choice}` : ''}</span>
            </KV>
          ))}
        </div>
      </Section>
    </Screen>
  );
}
