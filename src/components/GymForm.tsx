import { useState } from 'react';
import { Minus, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Band, BandLevel, Dumbbells, Gym, PlatePair } from '../engine/types';
import { fmtKg } from '../lib/num';
import { NumberField, Seg, TextField } from './inputs';
import { Sheet } from './Sheet';
import { Button, List } from './ui';

/** Colours a plate or band can take: the usual competition colours, plus grey and white. */
export const SWATCHES = ['#f2c200', '#2b9a52', '#d9312b', '#2a62d4', '#1d1d1c', '#8a8a84', '#f4f4f1', '#7a3fb8', '#e87a1e'];

const Q = ({ label, children, col }: { label: string; children: React.ReactNode; col?: boolean }) => (
  <div className={`flex gap-2 py-3 ${col ? 'flex-col' : 'items-center justify-between'}`}>
    <span className="label">{label}</span>
    {children}
  </div>
);

const yesNo = [
  { value: 1, label: 'Yes' },
  { value: 0, label: 'No' },
];

/**
 * §4 step 2: my gym. Everything is preset to my home gym, so I only correct what's different.
 * Plates are counted in pairs; each plate has the colour the plate drawing uses.
 */
export function GymForm({ gym, onChange }: { gym: Gym; onChange: (g: Gym) => void }) {
  const [edit, setEdit] = useState<null | 'bar' | 'plate' | 'dumbbells' | { band: number }>(null);
  const set = (p: Partial<Gym>) => onChange({ ...gym, ...p });
  // A plate at 0 pairs stays in the list, so it can come back with one tap.
  const setPlate = (i: number, p: Partial<PlatePair>) => set({ plates: gym.plates.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const nextColor = (c: string) => SWATCHES[(SWATCHES.indexOf(c) + 1) % SWATCHES.length];

  const db = gym.dumbbells;
  const dbText = db.kind === 'adjustable' ? `Adjustable, ${fmtKg(db.min)}–${fmtKg(db.max)} kg` : db.kind === 'fixed' ? `Pairs of ${db.weights.map(fmtKg).join(', ')} kg` : 'None';

  return (
    <List className="!px-[18px]">
      <Q label="Cage, safety bars">
        <Seg className="w-36" options={yesNo} value={gym.safetyBars ? 1 : 0} onChange={(v) => set({ safetyBars: !!v })} />
      </Q>
      <Q label="Pull-up bar">
        <Seg className="w-36" options={yesNo} value={gym.pullupBar ? 1 : 0} onChange={(v) => set({ pullupBar: !!v })} />
      </Q>
      <Q label="Bench" col>
        <Seg
          options={[
            { value: 'none', label: 'None' },
            { value: 'flat', label: 'Flat' },
            { value: 'adjustable', label: 'Adjustable' },
          ]}
          value={gym.bench}
          onChange={(v) => set({ bench: v })}
        />
      </Q>
      <Q label="Barbell">
        <button onClick={() => setEdit('bar')} className="flex min-h-12 items-center gap-2 text-[16px] active:opacity-60">
          <b>{gym.barbell ? `${fmtKg(gym.bar)} kg` : 'None'}</b>
          <Pencil size={18} strokeWidth={2} />
        </button>
      </Q>
      {gym.barbell && (
        <Q label="Plates" col>
          <p className="-mt-2 text-[15px] text-soft">One plate’s weight in kg, and how many pairs you have.</p>
          <div className="rows">
            {gym.plates.map((p, i) => (
              <div key={i} className="flex min-h-14 items-center gap-3">
                <button
                  aria-label={`Colour of the ${fmtKg(p.kg)} kg plate`}
                  onClick={() => setPlate(i, { color: nextColor(p.color) })}
                  className="-ml-3 flex h-12 w-12 shrink-0 items-center justify-center rounded-full active:bg-fill"
                >
                  <i className="w-3 rounded-[4px] shadow-[inset_0_0_0_1px_rgb(128_128_120/0.45)]" style={{ background: p.color, height: Math.max(14, Math.min(36, p.kg * 2.4)) }} />
                </button>
                <b className="flex-1 text-[17px]">{fmtKg(p.kg)} kg</b>
                <span className="flex items-center gap-1.5">
                  <button aria-label={`One pair fewer of ${fmtKg(p.kg)} kg`} onClick={() => setPlate(i, { pairs: Math.max(0, p.pairs - 1) })} className="flex h-12 w-12 items-center justify-center rounded-full bg-fill active:brightness-95">
                    <Minus size={18} strokeWidth={2} />
                  </button>
                  <u className="min-w-6 text-center text-[17px] font-bold no-underline">{p.pairs}</u>
                  <button aria-label={`One pair more of ${fmtKg(p.kg)} kg`} onClick={() => setPlate(i, { pairs: p.pairs + 1 })} className="flex h-12 w-12 items-center justify-center rounded-full bg-fill active:brightness-95">
                    <Plus size={18} strokeWidth={2} />
                  </button>
                </span>
              </div>
            ))}
          </div>
          <Button kind="fill" className="w-full" onClick={() => setEdit('plate')}>
            <Plus size={20} strokeWidth={2.2} aria-hidden /> Other plate
          </Button>
          <p className="text-[15px] text-soft">Tap a colour to change it. The plate drawing on the workout screen uses it.</p>
        </Q>
      )}
      <Q label="Dumbbells">
        <button onClick={() => setEdit('dumbbells')} className="flex min-h-12 items-center gap-2 text-right text-[16px] active:opacity-60">
          {dbText}
          <Pencil size={18} strokeWidth={2} className="shrink-0" />
        </button>
      </Q>
      <Q label="Bands" col>
        <div className="rows">
        {gym.bands.map((b, i) => (
          <button key={b.id} onClick={() => setEdit({ band: i })} className="flex min-h-14 w-full items-center gap-3 text-left text-[16px] active:opacity-60">
            <i className="h-7 w-3 rounded-[6px] shadow-[inset_0_0_0_1px_rgb(128_128_120/0.45)]" style={{ background: b.color }} />
            <span className="flex-1 font-bold">{b.name}</span>
            <span className="text-[15px] text-soft">{b.level}</span>
            <Pencil size={18} strokeWidth={2} />
          </button>
        ))}
        </div>
        <Button
          kind="fill"
          onClick={() => {
            const b: Band = { id: `band-${Date.now().toString(36)}`, name: 'New band', color: SWATCHES[5], level: 'medium' };
            set({ bands: [...gym.bands, b] });
            setEdit({ band: gym.bands.length });
          }}
          className="w-full"
        >
          <Plus size={20} strokeWidth={2.2} aria-hidden /> Band
        </Button>
      </Q>

      {edit === 'bar' && <BarSheet gym={gym} onDone={(p) => (set(p), setEdit(null))} onClose={() => setEdit(null)} />}
      {edit === 'plate' && <PlateSheet onDone={(kg) => (set({ plates: [...gym.plates, { kg, pairs: 1, color: SWATCHES[5] }].sort((a, b) => b.kg - a.kg) }), setEdit(null))} onClose={() => setEdit(null)} />}
      {edit === 'dumbbells' && <DumbbellSheet value={gym.dumbbells} onDone={(d) => (set({ dumbbells: d }), setEdit(null))} onClose={() => setEdit(null)} />}
      {edit && typeof edit === 'object' && gym.bands[edit.band] && (
        <BandSheet
          band={gym.bands[edit.band]}
          onDone={(b) => (set({ bands: gym.bands.map((x, i) => (i === edit.band ? b : x)) }), setEdit(null))}
          onRemove={() => (set({ bands: gym.bands.filter((_, i) => i !== edit.band) }), setEdit(null))}
          onClose={() => setEdit(null)}
        />
      )}
    </List>
  );
}

function BarSheet({ gym, onDone, onClose }: { gym: Gym; onDone: (p: Partial<Gym>) => void; onClose: () => void }) {
  const [has, setHas] = useState(gym.barbell);
  const [bar, setBar] = useState<number | undefined>(gym.bar || 12.5);
  return (
    <Sheet title="Barbell" onClose={onClose}>
      <Seg options={yesNo} value={has ? 1 : 0} onChange={(v) => setHas(!!v)} />
      {has && <NumberField label="Weight" unit="kg" value={bar} onChange={setBar} autoFocus />}
      <Button className="w-full" disabled={has && !bar} onClick={() => onDone({ barbell: has, bar: has ? bar! : gym.bar })}>
        Done
      </Button>
    </Sheet>
  );
}

function PlateSheet({ onDone, onClose }: { onDone: (kg: number) => void; onClose: () => void }) {
  const [kg, setKg] = useState<number | undefined>();
  return (
    <Sheet title="Other plate" onClose={onClose}>
      <NumberField label="Plate" unit="kg" value={kg} onChange={setKg} autoFocus />
      <Button className="w-full" disabled={!kg || kg <= 0} onClick={() => onDone(kg!)}>
        Add one pair
      </Button>
    </Sheet>
  );
}

function DumbbellSheet({ value, onDone, onClose }: { value: Dumbbells; onDone: (d: Dumbbells) => void; onClose: () => void }) {
  const [kind, setKind] = useState(value.kind);
  const [min, setMin] = useState<number | undefined>(value.kind === 'adjustable' ? value.min : 2);
  const [max, setMax] = useState<number | undefined>(value.kind === 'adjustable' ? value.max : 24);
  const [step, setStep] = useState<number | undefined>(value.kind === 'adjustable' ? value.step : 2);
  const [list, setList] = useState(value.kind === 'fixed' ? value.weights.map(fmtKg).join(', ') : '');
  // "5 7.5 10" or "5, 7,5, 10": spaces, semicolons or a comma with a space separate; a comma inside a number is a decimal.
  const weights = list
    .split(/[\s;]+|,\s+/)
    .map((t) => Number(t.replace(/,$/, '').replace(',', '.')))
    .filter((n) => n > 0);
  const ok = kind === 'none' || (kind === 'adjustable' ? !!min && !!max && !!step && max >= min : weights.length > 0);
  return (
    <Sheet title="Dumbbells" onClose={onClose}>
      <Seg
        options={[
          { value: 'adjustable', label: 'Adjustable' },
          { value: 'fixed', label: 'Fixed pairs' },
          { value: 'none', label: 'None' },
        ]}
        value={kind}
        onChange={setKind}
      />
      {kind === 'adjustable' && (
        <>
          <NumberField label="Lightest" unit="kg" value={min} onChange={setMin} />
          <NumberField label="Heaviest" unit="kg" value={max} onChange={setMax} />
          <NumberField label="Step" unit="kg" value={step} onChange={setStep} />
        </>
      )}
      {kind === 'fixed' && <TextField label="Pairs you have, in kg" placeholder="5 7.5 10 12.5" value={list} onChange={setList} />}
      <Button
        className="w-full"
        disabled={!ok}
        onClick={() => onDone(kind === 'none' ? { kind } : kind === 'adjustable' ? { kind, min: min!, max: max!, step: step! } : { kind, weights })}
      >
        Done
      </Button>
    </Sheet>
  );
}

function BandSheet({ band, onDone, onRemove, onClose }: { band: Band; onDone: (b: Band) => void; onRemove: () => void; onClose: () => void }) {
  const [b, setB] = useState(band);
  return (
    <Sheet title="Band" onClose={onClose}>
      <TextField label="Name" value={b.name} onChange={(name) => setB({ ...b, name })} />
      <div className="space-y-2">
        <span className="label">How heavy</span>
        <Seg<BandLevel>
          options={[
            { value: 'light', label: 'Light' },
            { value: 'medium', label: 'Medium' },
            { value: 'heavy', label: 'Heavy' },
          ]}
          value={b.level}
          onChange={(level) => setB({ ...b, level })}
        />
      </div>
      <div className="space-y-2">
        <span className="label">Colour</span>
        <div className="flex flex-wrap gap-1.5">
          {SWATCHES.map((c) => (
            <button key={c} aria-label={`Colour ${c}`} aria-pressed={b.color === c} onClick={() => setB({ ...b, color: c })} className={`flex h-12 w-12 items-center justify-center rounded-full ${b.color === c ? 'shadow-[inset_0_0_0_2.5px_var(--color-ink)]' : ''}`}>
              <i className="h-8 w-8 rounded-full shadow-[inset_0_0_0_1px_rgb(128_128_120/0.45)]" style={{ background: c }} />
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <Button kind="fill" onClick={onRemove}>
          <Trash2 size={18} strokeWidth={2.2} /> Remove
        </Button>
        <Button className="flex-1" disabled={!b.name.trim()} onClick={() => onDone({ ...b, name: b.name.trim() })}>
          Done
        </Button>
      </div>
    </Sheet>
  );
}

