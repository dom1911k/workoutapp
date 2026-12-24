import { useState, type ReactNode } from 'react';
import { AREAS, type Area } from '../engine/pain';
import { dayKey } from '../lib/day';
import { db, newId } from '../lib/db';
import type { Injury } from '../lib/training';
import { Seg, TextField } from './inputs';
import { Sheet } from './Sheet';
import { toast } from './Toast';
import { Button, Choice } from './ui';

export interface InjuryDraft {
  area?: Area;
  now: boolean;
  trigger: string;
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="space-y-2">
    <div className="label">{label}</div>
    {children}
  </div>
);

/** §4 step 4: body area, hurts now or an old injury, and what sets it off. */
export function InjuryFields({ value, onChange }: { value: InjuryDraft; onChange: (v: InjuryDraft) => void }) {
  return (
    <div className="space-y-5">
      <Row label="Where">
        <div className="grid grid-cols-2 gap-2">
          {AREAS.map((a) => (
            <Choice key={a.id} on={value.area === a.id} onClick={() => onChange({ ...value, area: a.id })}>
              {a.name}
            </Choice>
          ))}
        </div>
      </Row>
      <Row label="Is it">
        <Seg
          options={[
            { value: 1, label: 'Hurts now' },
            { value: 0, label: 'Old injury' },
          ]}
          value={value.now ? 1 : 0}
          onChange={(v) => onChange({ ...value, now: !!v })}
        />
        <p className="text-[15px] text-soft">
          {value.now ? 'Exercises that load it are left out where there’s another way, until you say it’s fine again.' : 'Where two exercises are close, the one easier on it comes first.'}
        </p>
      </Row>
      <Row label="What sets it off (optional)">
        <TextField placeholder="Pressing overhead, deep squats …" value={value.trigger} onChange={(trigger) => onChange({ ...value, trigger })} />
      </Row>
    </div>
  );
}

export const toInjury = (d: InjuryDraft): Injury => ({ id: newId(), area: d.area!, now: d.now, trigger: d.trigger.trim(), since: dayKey() });

/** "Something hurts" on the start screen and in the training settings. */
export function HurtsSheet({ onClose }: { onClose: () => void }) {
  const [d, setD] = useState<InjuryDraft>({ now: true, trigger: '' });
  return (
    <Sheet title="Something hurts" onClose={onClose}>
      <InjuryFields value={d} onChange={setD} />
      <Button
        big
        className="w-full"
        disabled={!d.area}
        onClick={async () => {
          await db.injuries.put(toInjury(d) as never);
          toast(d.now ? 'Noted. Today’s exercises spare it.' : 'Noted.');
          onClose();
        }}
      >
        Save
      </Button>
    </Sheet>
  );
}
