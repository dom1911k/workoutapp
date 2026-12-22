import { useState } from 'react';
import type { Nav } from '../App';
import { ask } from '../components/Confirm';
import { whenWords } from '../components/SyncLine';
import { Box, Button, KV, Screen, Section } from '../components/ui';
import { laptop } from '../lib/mode';
import { clearLaptop, signIn, switchOff, switchOn, syncNow, useSync } from '../lib/sync';
import type { Other } from '../lib/syncRound';
import { RESTORE_KEEPS_PHOTOS_DAYS } from '../engine/tuning';

export const SITE = 'dom1911k.github.io/workoutapp';

const SENT = 'Training, food, weight, measurements, goals and settings, and the food database once.';
const NOT_SENT = 'Photos, the AI key, and backups. They stay on this phone.';

/** Only for a device that joins with its own data, e.g. a new phone after the quick start. */
const replaceHere = (others: Other[]) =>
  ask({
    title: 'Use what’s in Drive?',
    text: `Your Drive already has Rack data, last sent ${whenWords(Math.max(...others.map((o) => o.at)))}. It replaces what’s on this phone now. That’s saved first as a before-restore file in your backup folder: restore it within ${RESTORE_KEEPS_PHOTOS_DAYS} days to go back, photos included.`,
    action: 'Use Drive’s',
    danger: true,
  });

/** §11.1 Settings → Laptop: what sync does, what's sent, and switching it on or off. */
export function SyncScreen({ nav }: { nav: Nav }) {
  const s = useSync();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setMsg(null);
    try {
      await work();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const problem = msg ?? s.problem?.text;
  const here = laptop ? 'laptop' : 'phone';

  return (
    <Screen title={laptop ? 'Sync' : 'Laptop'} meta="Google Drive" onBack={nav.back} subtitle={s.on ? undefined : 'Train and log food on the big screen too. The phone and the laptop share your data through your own Google Drive.'}>
      {problem && (
        <Section>
          <Box warn>
            <p role="alert">{problem}</p>
          </Box>
          {s.on && s.problem?.why === 'signin' && (
            <Button className="w-full" disabled={busy} onClick={() => void run(signIn)}>
              Allow again
            </Button>
          )}
        </Section>
      )}
      {s.on ? (
        <Section label="In step" right={s.busy ? 'syncing…' : undefined}>
          <div>
            <KV k="Last sync">{s.at ? whenWords(s.at) : 'not yet'}</KV>
            <KV k="To send">{s.unsent ? `${s.unsent} ${s.unsent === 1 ? 'change' : 'changes'}` : 'nothing'}</KV>
            {s.others.map((o) => (
              <KV key={o.device} k={o.kind === 'phone' ? 'Phone' : 'Laptop'}>
                last sent something {whenWords(o.at)}
              </KV>
            ))}
            {!s.others.length && <KV k={laptop ? 'Phone' : 'Laptop'}>not connected yet{laptop ? '' : `. Open ${SITE} in Chrome there and sign in with the same Google account`}</KV>}
          </div>
          <Button kind="outline" className="w-full" disabled={busy || s.busy} onClick={() => void run(syncNow)}>
            Sync now
          </Button>
          <p className="text-[15px] leading-snug text-ink-soft">
            It also runs by itself while Rack is open.{!laptop && ' Reminders and the widget hear about the laptop when Rack is opened here.'}
          </p>
        </Section>
      ) : (
        <Section label="How it works">
          <div>
            <KV k="Where">A folder named Rack in your Google Drive. Rack sees only the files it made there, nothing else in your Drive.</KV>
            <KV k="Sent">{SENT}</KV>
            <KV k="Not sent">{NOT_SENT}</KV>
            <KV k="Who">The files aren’t locked with a password, so Google could read them, like everything in Drive.</KV>
            <KV k="On the laptop">Open {SITE} in Chrome and sign in with the same account. A copy of your data stays in that Chrome until you remove it there.</KV>
          </div>
          <Button className="w-full" disabled={busy} onClick={() => void run(() => switchOn(replaceHere))}>
            {busy ? 'Connecting…' : 'Connect Google Drive'}
          </Button>
        </Section>
      )}
      {s.on && !laptop && (
        <Section label="What’s sent">
          <div>
            <KV k="Sent">{SENT}</KV>
            <KV k="Not sent">{NOT_SENT}</KV>
          </div>
          <Button kind="quiet" className="w-full" onClick={() => void switchOff()}>
            Stop syncing
          </Button>
          <p className="text-[14px] leading-snug text-ink-soft">Your data stays on the {here}. The files in Drive stay too: delete the Rack folder there if you don’t want them.</p>
        </Section>
      )}
      {s.on && laptop && (
        <Section label="This laptop">
          <p className="text-[15px] leading-snug text-ink-soft">Your data is kept in this browser, so Rack opens at once and nothing is lost without internet. Photos stay on the phone.</p>
          <Button
            kind="outline"
            className="w-full"
            onClick={async () => {
              const ok = await ask({
                title: 'Remove Rack from this laptop?',
                text: s.unsent ? `${s.unsent} changes made here aren’t in Drive yet and would be lost. Sync first to keep them.` : 'Your data and the sign-in are removed from this browser. The phone and Drive keep everything.',
                action: 'Remove',
                danger: true,
              });
              if (ok) await clearLaptop();
            }}
          >
            Remove my data from this laptop
          </Button>
        </Section>
      )}
    </Screen>
  );
}
