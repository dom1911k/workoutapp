import { useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Button, Section } from './ui';
import { autoCheck, checkForUpdate, currentVersion, installUpdate, isSkipped, lastChecked, skipVersion, updatesSupported, type UpdateInfo } from '../lib/update';
import { demo } from '../lib/demo';

/** For the screenshot tool only: what an offered update looks like. */
const DEMO_UPDATE: UpdateInfo = { version: '0.2.0', current: '0.1.0', notes: '', apkUrl: '', size: 6_100_000, pageUrl: '' };

const hhmm = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayAndTime = (t: number) =>
  new Date(t).toDateString() === new Date().toDateString()
    ? `today ${hhmm(t)}`
    : `${new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} ${hhmm(t)}`;

/** Download and install one available update. */
function UpdateBody({ u, onClose, go, kind = 'primary' }: { u: UpdateInfo; onClose: () => void; go?: boolean; kind?: 'primary' | 'fill' }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const busy = progress !== null && progress < 1;

  const start = async () => {
    setMsg(null);
    setProgress(0);
    try {
      const r = await installUpdate(u, setProgress);
      if (r === 'needs-permission') {
        setProgress(null);
        setMsg('Switch on “Allow from this source” for Rack, come back, and tap Update again.');
      } else {
        setMsg('Tap “Update” in the Android window. Everything you logged is kept.');
      }
    } catch (e) {
      setProgress(null);
      setMsg(`${(e as Error).message}. Check the internet connection and try again.`);
    }
  };

  // Opened with "Update": it's already on its way.
  useEffect(() => {
    if (go) void start();
  }, []);

  return (
    <div className="space-y-3">
      <p className="text-[16px] leading-snug">
        Version <b>{u.version}</b> is ready (you have {u.current}), {(u.size / 1e6).toFixed(1)} MB.
      </p>
      {progress !== null && (
        <div className="h-2 overflow-hidden rounded-full bg-fill" role="progressbar" aria-valuenow={Math.round(progress * 100)}>
          <div className="h-full rounded-full bg-bar transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      )}
      {msg && <p className="text-[15px] leading-snug text-ink">{msg}</p>}
      <div className="flex gap-2">
        <Button kind={kind} className="flex-1" onClick={() => void start()} disabled={busy}>
          {busy ? `${Math.round((progress ?? 0) * 100)}%` : 'Update'}
        </Button>
        <Button kind="fill" className="flex-1" onClick={onClose}>
          Later
        </Button>
      </div>
    </div>
  );
}

/**
 * App updates: the version you have, when Rack last looked for a new one, and a button to look now.
 * A new version found here (or by the automatic check on Today) downloads and installs from
 * inside the app; Android only asks you to confirm.
 */
export function UpdateCard({ go }: { go?: boolean }) {
  const [version, setVersion] = useState('');
  const [state, setState] = useState<'idle' | 'checking' | 'none' | 'error'>('idle');
  const [update, setUpdate] = useState<UpdateInfo | null>(demo ? DEMO_UPDATE : null);
  const [checkedAt, setCheckedAt] = useState(lastChecked);

  useEffect(() => {
    void currentVersion().then(setVersion);
    if (go && !update) void check();
  }, []);

  const check = async () => {
    setState('checking');
    try {
      const u = await checkForUpdate();
      setUpdate(u);
      setState(u ? 'idle' : 'none');
      setCheckedAt(lastChecked());
    } catch {
      setState('error');
    }
  };

  return (
    <Section label="Your version" right={demo ? 'v0.1.0' : version === 'web' ? 'browser preview' : version && `v${version}`}>
      <p className="text-[15px] leading-relaxed text-soft">
        Rack looks for a new version each time you open it, and installs it from here. Everything you logged is kept.
        {checkedAt && !demo && ` Last looked ${dayAndTime(checkedAt)}.`}
      </p>
      {!update && (
        <Button kind="fill" className="w-full" onClick={() => void check()} disabled={!updatesSupported() || state === 'checking'}>
          {state === 'checking' ? 'Checking…' : 'Check for an update'}
        </Button>
      )}
      {!updatesSupported() && !demo && <p className="text-[15px] text-soft">Only works on the phone, not in this browser preview.</p>}
      {state === 'none' && <p className="text-[15px] text-soft">This is the newest version.</p>}
      {state === 'error' && <p className="text-[15px] text-soft">Couldn’t reach GitHub. Check the internet connection and try again.</p>}
      {update && <UpdateBody u={update} go={go && !demo} onClose={() => setUpdate(null)} />}
    </Section>
  );
}

/** Settings, on top: only while a new version is waiting. Update starts it on the updates page. */
export function UpdateBar({ onUpdate }: { onUpdate: () => void }) {
  const [version, setVersion] = useState(demo ? DEMO_UPDATE.version : '');
  useEffect(() => {
    if (updatesSupported()) void checkForUpdate().then((u) => u && !isSkipped(u.version) && setVersion(u.version), () => {});
  }, []);
  if (!version) return null;
  return (
    <div className="on-hero flex items-center gap-2.5 rounded-[31px] p-[7px] pl-5">
      <span className="flex-1 text-[16px] font-bold">Version {version} is ready</span>
      <Button className="!min-h-12 shrink-0 !px-6 !text-[16px]" onClick={onUpdate}>
        Update
      </Button>
    </div>
  );
}

/** One thin line on Today when the automatic check finds a new version (on open and on return). */
export function UpdateNotice() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [open, setOpen] = useState<null | 'more' | 'go'>(null);

  useEffect(() => {
    const check = () => void autoCheck().then((u) => u && setUpdate(u));
    check();
    const sub = CapApp.addListener('resume', check);
    return () => {
      void sub.then((s) => s.remove());
    };
  }, []);

  if (!update) return null;
  if (!open)
    return (
      <div className="surface flex min-h-14 items-center gap-2 pr-1 pl-[18px]">
        <button onClick={() => setOpen('more')} className="min-h-12 min-w-0 flex-1 text-left text-[16px] leading-snug font-semibold active:opacity-60">
          Version {update.version} is ready
        </button>
        <Button kind="fill" className="!min-h-12 shrink-0" onClick={() => setOpen('go')}>
          Update
        </Button>
      </div>
    );
  return (
    <Section label="New version">
      <UpdateBody u={update} go={open === 'go'} kind="fill" onClose={() => setUpdate(null)} />
      <Button
        kind="quiet"
        className="w-full"
        onClick={() => {
          skipVersion(update.version);
          setUpdate(null);
        }}
      >
        Skip this version
      </Button>
    </Section>
  );
}
