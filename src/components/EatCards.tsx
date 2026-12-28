import { useState } from 'react';
import { useLiveQuery } from '../lib/live';
import { fmtNum } from '../lib/num';
import { isSnack, type Anchor } from '../engine/food';
import { snackKcal } from '../engine/targets';
import { dayKey } from '../lib/day';
import { useDayTargets } from './Targets';
import { addSnack, saveAnchors } from '../lib/food';
import { answerSuggestion, reminderSuggestion, setReminder } from '../lib/reminders';
import { answerTooLittle, tooLittleNow } from '../lib/targets';
import { openFromAnywhere } from '../lib/navBus';
import { toast } from './Toast';
import { Button, Section } from './ui';

/**
 * §6.5 eating too little is a real alert: a plain card with a button that switches the snack on.
 * "You've been around 500 kcal under for 3 days. A snack of about 260 kcal would help."
 */
export const useTooLittle = (anchors: Anchor[] | undefined) => useLiveQuery(async () => (anchors ? ((await tooLittleNow(anchors)) ?? null) : undefined), [anchors]);

export function LowCard({ anchors }: { anchors: Anchor[] }) {
  const low = useTooLittle(anchors);
  if (!low) return null;
  return (
    <Section label="Eating too little">
      <LowBody anchors={anchors} low={low} />
    </Section>
  );
}

/** The card's text and buttons, for Today's big card and the Eat screen. */
export function LowBody({ anchors, low, first = false }: { anchors: Anchor[]; low: { under: number; days: number }; first?: boolean }) {
  const on = anchors.some(isSnack);
  // Honest about how far a snack goes: a tenth of the day, compared with the gap.
  const tg = useDayTargets(dayKey());
  const snack = tg?.t ? snackKcal(tg.t, anchors) : undefined;
  const fixes = snack === undefined || low.under <= snack * 1.5;
  return (
    <div className="space-y-3">
      <p className="text-[17px] leading-snug">
        You’ve been around {fmtNum(low.under)} kcal under for {low.days} days.{' '}
        {on
          ? 'A bigger snack, or a little more at each meal, would help.'
          : `A snack${snack ? ` of about ${snack} kcal` : ''} would ${fixes ? 'help' : 'help, and a bit more at each meal would do the rest'}.`}
      </p>
      <div className="flex gap-2">
        {on ? (
          <Button kind={first ? 'primary' : 'fill'} className="flex-[2]" onClick={() => (void answerTooLittle(), openFromAnywhere({ page: 'yourDay' }))}>
            Your day
          </Button>
        ) : (
          <Button
            kind={first ? 'primary' : 'fill'}
            className="flex-[2]"
            onClick={async () => {
              await addSnack();
              await answerTooLittle();
              toast('A snack is offered from now on. Your day has the switch.', { undo: () => saveAnchors(anchors) });
            }}
          >
            Offer me a snack
          </Button>
        )}
        <Button kind="fill" className="flex-1" onClick={() => void answerTooLittle()}>
          Not now
        </Button>
      </div>
    </div>
  );
}

/** §6.1 "Suggest switching on one or two during the first week (the meals I tend to miss)." */
export function ReminderCard({ anchors }: { anchors: Anchor[] }) {
  const meals = useLiveQuery(() => reminderSuggestion(anchors), [anchors]);
  const [busy, setBusy] = useState(false);
  if (!meals?.length) return null;
  const names = meals.map((m) => m.name.toLowerCase()).join(' and ');
  return (
    <Section label="Reminders">
      <p className="text-[17px] leading-snug">
        {names[0].toUpperCase() + names.slice(1)} went unlogged a few times this week. A quiet reminder 45 minutes after {meals.length > 1 ? 'them' : 'it'}, only if it isn’t logged, with “Ate my usual” and “Skipped” right in it?
      </p>
      <div className="flex gap-2">
        <Button
          kind="fill"
          className="flex-[2]"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            let ok = true;
            for (const m of meals) ok = (await setReminder(m.id, true)) && ok;
            await answerSuggestion();
            toast(ok ? 'Reminders on. Change them under Settings, Reminders.' : 'Notifications are off for Rack. Allow them in Android settings, then switch reminders on under Settings.', ok ? 2500 : 5000);
          }}
        >
          Remind me
        </Button>
        <Button kind="fill" className="flex-1" onClick={() => void answerSuggestion()}>
          No thanks
        </Button>
      </div>
    </Section>
  );
}
