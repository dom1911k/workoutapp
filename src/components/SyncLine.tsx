import { useState } from 'react';
import { laptop } from '../lib/mode';
import { signIn, syncNow, useSync } from '../lib/sync';
import { Button } from './ui';

export const hhmm = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const whenWords = (t: number) => (new Date(t).toDateString() === new Date().toDateString() ? `today, ${hhmm(t)}` : `${new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${hhmm(t)}`);

/**
 * §11.1 is the other device up to date? One quiet line on the laptop, always in the same place.
 * It only asks for something when Google needs a new sign-in.
 */
export function SyncLine({ className = '', onlyProblem }: { className?: string; onlyProblem?: boolean }) {
  const s = useSync();
  const [busy, setBusy] = useState(false);
  if (!laptop || !s.on || (onlyProblem && !s.problem)) return null;
  const waiting = s.unsent ? `${s.unsent} ${s.unsent === 1 ? 'change' : 'changes'} not sent yet` : '';
  const again = s.problem?.why === 'signin';
  return (
    <div className={`text-[13.5px] leading-snug text-ink-soft ${className}`} role="status">
      {again ? (
        <div className={onlyProblem ? 'flex items-center gap-4' : 'space-y-2'}>
          <p className="flex-1">
            <b className="font-medium text-ink">Not signed in.</b> {waiting ? `${waiting}, saved on this laptop.` : 'What you log is saved on this laptop until you are.'}
          </p>
          <Button
            kind={onlyProblem ? 'outline' : 'solid'}
            className={onlyProblem ? '!min-h-11 shrink-0 !px-4' : 'w-full'}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await signIn();
              setBusy(false);
            }}
          >
            Sign in
          </Button>
        </div>
      ) : s.problem ? (
        <button onClick={() => void syncNow()} className="block min-h-11 w-full text-left">
          <b className="font-medium text-ink">Not synced.</b> {s.problem.text} {waiting && `${waiting}.`}
        </button>
      ) : (
        <p className="font-mono text-[12.5px]">{waiting || (s.busy && !s.at ? 'Syncing…' : s.at ? `Synced ${hhmm(s.at)}` : '')}</p>
      )}
    </div>
  );
}

/** On the phone sync is silent. Only when it can't go on without me, one line on Today. */
export function SyncNotice({ onOpen }: { onOpen: () => void }) {
  const s = useSync();
  if (laptop || !s.on || !s.problem || ['offline', 'busy', 'damaged'].includes(s.problem.why)) return null;
  return (
    <button onClick={onOpen} className="flex min-h-12 w-full items-center gap-3 border-b border-rule py-2 text-left text-[15px] leading-snug active:bg-fill">
      <span className="min-w-0 flex-1">Laptop sync has stopped: {s.problem.text}</span>
      <span className="label text-[11px]">Open</span>
    </button>
  );
}
