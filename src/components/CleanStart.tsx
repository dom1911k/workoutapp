import { useState } from 'react';
import type { Nav } from '../App';
import { RESTORE_KEEPS_PHOTOS_DAYS } from '../engine/tuning';
import { backupBeforeCleanStart } from '../lib/autoBackup';
import { cleanPreview, startClean, type CleanPreview } from '../lib/cleanStart';
import { dayKey } from '../lib/day';
import { demo } from '../lib/demo';
import { useLiveQuery } from '../lib/live';
import { laptop } from '../lib/mode';
import { isNative } from '../lib/native';
import type { Layoff } from '../engine/easy';
import { Seg } from './inputs';
import { LayoffChoice } from './Layoff';
import { Sheet } from './Sheet';
import { andList } from './Targets';
import { Box, Button, Section } from './ui';

/** Not on the laptop: there's no folder there to be sure the backup exists. */
const here = isNative || (demo && !laptop);

/** §11.2 at the very bottom of Backup: what I entered while testing goes, what I set up stays. */
export function CleanStart({ nav }: { nav: Nav }) {
  const p = useLiveQuery(cleanPreview, []);
  const [open, setOpen] = useState(false);
  if (!p) return null;
  return (
    <Section label="Clean start">
      <p className="text-[16px] leading-relaxed text-soft">
        Removes what you entered so far, your diary, workouts and weigh-ins, and keeps everything you set up. A backup is written first.
        {!here && ' Do it on the phone. This laptop follows at its next sync.'}
      </p>
      {here && (
        <Button kind="fill" className="w-full" onClick={() => setOpen(true)}>
          Clean start…
        </Button>
      )}
      {open && <CleanSheet p={p} nav={nav} onClose={() => setOpen(false)} />}
    </Section>
  );
}

function CleanSheet({ p: now, nav, onClose }: { p: CleanPreview; nav: Nav; onClose: () => void }) {
  // The counts as they were when I opened it: afterwards there's nothing left to count.
  const [p] = useState(now);
  const [measures, setMeasures] = useState(false);
  // Asked again, not taken over from the first setup (31 December 2026).
  const [layoff, setLayoff] = useState<Layoff>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [file, setFile] = useState('');

  const go = async () => {
    if (!layoff) return;
    setBusy(true);
    setProblem('');
    try {
      setFile(await startClean(demo ? async () => `before-clean-start-${dayKey()}-0740.json` : backupBeforeCleanStart, { layoff, measures }));
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (file)
    return (
      <Sheet title="A clean start" onClose={() => nav.tab('today')}>
        <div className="space-y-3 text-[16px] leading-relaxed text-soft">
          <p>
            Today is day 1. Your backup is <b className="font-bold break-words text-ink">{file}</b>, in Documents/Rack/Backups.
          </p>
          <p>To go back, tap it under Restore on this page. Within {RESTORE_KEEPS_PHOTOS_DAYS} days your photos come back too.</p>
        </div>
        <Button className="w-full" onClick={() => nav.tab('today')}>
          To Today
        </Button>
      </Sheet>
    );

  return (
    <Sheet title="Make a clean start?" onClose={onClose}>
      <div className="space-y-3 text-[16px] leading-relaxed">
        <div>
          <h3 className="text-[16px]">Goes</h3>
          <p className="text-soft">
            {p.goes.length ? `${andList(p.goes)}. Also` : 'Nothing is logged yet, so only'} check-ins and pain notes, what Rack learned about what you burn, and your phases with the goals they brought.
          </p>
        </div>
        <div>
          <h3 className="text-[16px]">Stays</h3>
          <p className="text-soft">
            Your gym, exercises and programme, your foods, meals and order of the day, the shopping list, earlier records, injuries, your own notes, goals you made or changed, and the AI helper with its costs.
          </p>
        </div>
        <div>
          <h3 className="text-[16px]">Then</h3>
          <p className="text-soft">
            The suggested plan again, from today. The first workout is the first of your programme, and “since your return” counts from today.
          </p>
        </div>
        <div className="space-y-2">
          <h3 className="text-[16px]">When did you last train regularly?</h3>
          <LayoffChoice value={layoff} onChange={setLayoff} />
        </div>
        {p.measures > 0 && (
          <div className="space-y-2">
            <h3 className="text-[16px]">Waist and progress photos ({p.measures})</h3>
            <Seg
              options={[
                { value: 0, label: 'Stay' },
                { value: 1, label: 'Go too' },
              ]}
              value={measures ? 1 : 0}
              onChange={(v) => setMeasures(v === 1)}
            />
            {measures && !p.photosSaved && <p className="text-soft">Photos aren’t in your backups. Rack keeps these for {RESTORE_KEEPS_PHOTOS_DAYS} more days in case you go back.</p>}
          </div>
        )}
      </div>
      {(problem || p.open) && (
        <Box warn>
          <p role="alert">{problem || 'A workout is still open. Finish it first.'}</p>
        </Box>
      )}
      <div className="flex gap-2">
        <Button kind="fill" className="flex-1" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button kind="fill" className="flex-1 !text-danger" onClick={() => void go()} disabled={busy || p.open || !layoff}>
          {busy ? 'Backing up…' : layoff ? 'Back up, then start' : 'Choose above'}
        </Button>
      </div>
    </Sheet>
  );
}
