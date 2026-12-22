import { useState } from 'react';
import { activityLine, activityNames, FELT, lastLike, type Activity, type Felt } from '../engine/activities';
import { ACTIVITY_MAX_MIN } from '../engine/tuning';
import { activities, deleteActivity, saveActivity } from '../lib/activities';
import { dayKey } from '../lib/day';
import { lightTap } from '../lib/haptics';
import { useLiveQuery } from '../lib/live';
import { DateField, NumberField, Seg, TextField } from './inputs';
import { Sheet } from './Sheet';
import { toast } from './Toast';
import { Button } from './ui';

/**
 * §5.8 an activity: what, how long, how hard it felt. Starts from the last one, so the same walk
 * again is one tap on Save.
 */
export function ActivitySheet({ a, onClose }: { a?: Activity; onClose: () => void }) {
  const all = useLiveQuery(() => activities(), []);
  if (!all) return null;
  return <Form a={a} all={all} onClose={onClose} />;
}

function Form({ a, all, onClose }: { a?: Activity; all: Activity[]; onClose: () => void }) {
  const today = dayKey();
  const names = activityNames(all);
  const start = a ?? lastLike(all, names[0]);
  const [name, setName] = useState(a?.name ?? names[0]);
  const [own, setOwn] = useState(!!a && !names.includes(a.name));
  const [day, setDay] = useState(a?.day ?? today);
  const [h, setH] = useState<number | undefined>(start ? Math.floor(start.mins / 60) : 1);
  const [m, setM] = useState<number | undefined>(start ? start.mins % 60 : 0);
  const [felt, setFelt] = useState<Felt | undefined>(start?.felt);
  const mins = Math.round((h ?? 0) * 60 + (m ?? 0));
  const pick = (n: string) => {
    setOwn(false);
    setName(n);
    const last = !a && lastLike(all, n);
    if (last) {
      setH(Math.floor(last.mins / 60));
      setM(last.mins % 60);
      setFelt(last.felt);
    }
  };
  const ok = name.trim() && mins > 0 && mins <= ACTIVITY_MAX_MIN && felt;
  return (
    <Sheet title={a ? a.name : 'Other activity'} onClose={onClose}>
      <div className="-mx-[18px] overflow-x-auto px-[18px]">
        <Seg
          fit
          options={[...names.map((n) => ({ value: n, label: n })), { value: '\u0000own', label: 'Other' }]}
          value={own ? '\u0000own' : name}
          onChange={(v) => (v === '\u0000own' ? (setOwn(true), setName(a && !names.includes(a.name) ? a.name : '')) : pick(v))}
        />
      </div>
      {own && <TextField label="What" placeholder="Climbing" value={name} onChange={setName} />}
      <div className="flex gap-4">
        <NumberField stack className="flex-1" label="Hours" unit="h" decimal={false} value={h} onChange={setH} />
        <NumberField stack className="flex-1" label="Minutes" unit="min" decimal={false} value={m} onChange={setM} />
      </div>
      <div className="space-y-2">
        <div className="label">How hard was it?</div>
        <Seg options={FELT} value={felt} onChange={setFelt} />
      </div>
      <DateField label="Day" value={day} max={today} onChange={setDay} />
      <p className="text-[14px] leading-snug text-ink-soft">Only noted: your calories and your next session stay as they are.</p>
      <div className="flex gap-2">
        {a && (
          <Button
            kind="outline"
            className="flex-1"
            onClick={async () => {
              await deleteActivity(a.id);
              toast('Deleted.', { undo: () => void saveActivity(a) });
              onClose();
            }}
          >
            Delete
          </Button>
        )}
        <Button
          kind="solid"
          className="flex-[2]"
          disabled={!ok}
          onClick={async () => {
            const row = await saveActivity({ ...(a ? { id: a.id, at: a.at } : {}), day, name: name.trim(), mins, felt: felt! });
            lightTap();
            toast(a ? 'Saved.' : `${activityLine(row)}.`, { undo: () => void (a ? saveActivity(a) : deleteActivity(row.id)) });
            onClose();
          }}
        >
          Save
        </Button>
      </div>
    </Sheet>
  );
}
