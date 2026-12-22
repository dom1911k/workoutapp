import { useEffect, useState } from 'react';
import { Box, Button, KV, Screen, Section } from '../components/ui';
import { loadGoogle, WEB_CLIENT_ID } from '../lib/googleAccess';
import { NothingInDrive, switchOn } from '../lib/sync';

/** §11.1 the website before it knows me. Nothing of mine is on it: the data comes from my Drive. */
export function SignInScreen({ onReady }: { onReady: () => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'empty'>('idle');
  const [msg, setMsg] = useState<string | null>(null);
  // Loaded ahead of the click, so the browser lets Google's window open.
  useEffect(() => void (WEB_CLIENT_ID && loadGoogle().catch((e: Error) => setMsg(e.message))), []);
  const go = async () => {
    setState('busy');
    setMsg(null);
    try {
      await switchOn(async () => true);
      onReady();
    } catch (e) {
      setState(e instanceof NothingInDrive ? 'empty' : 'idle');
      if (!(e instanceof NothingInDrive)) setMsg((e as Error).message);
    }
  };
  return (
    <Screen title="Rack" meta="Training, food, weight" subtitle="On your laptop, with the data from your phone.">
      {msg && (
        <Section>
          <Box warn>
            <p role="alert">{msg}</p>
          </Box>
        </Section>
      )}
      {state === 'empty' && (
        <Section>
          <Box warn>
            <p role="alert">There’s nothing from your phone in this Drive yet. On the phone, open Rack → Settings → Laptop and connect the same Google account. Then try again here.</p>
          </Box>
        </Section>
      )}
      {WEB_CLIENT_ID ? (
        <Section label="Sign in">
          <Button big className="w-full" disabled={state === 'busy'} onClick={() => void go()}>
            {state === 'busy' ? 'Getting your data…' : state === 'empty' ? 'Try again' : 'Sign in with Google'}
          </Button>
          <div>
            <KV k="Access">Only a folder named Rack in your own Drive. Rack never sees your password or your other files.</KV>
            <KV k="Kept here">A copy of your training, food and weight, in this browser. You can remove it any time under Settings → Sync.</KV>
            <KV k="Not here">Photos and the AI key. They stay on your phone.</KV>
          </div>
        </Section>
      ) : (
        <Section label="Almost there">
          <p className="text-[16px] leading-relaxed text-ink-soft">This page opens on your laptop, so your network lets it through. It isn’t connected to your Google Drive yet: that’s the next step.</p>
        </Section>
      )}
    </Screen>
  );
}
