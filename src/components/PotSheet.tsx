import { useState } from 'react';
import { mealNumbers, type Entry, type SavedMeal } from '../engine/food';
import { portionOf, portionShare } from '../engine/foods';
import { cookedWhen, type CookedPot, type Keep } from '../engine/pots';
import { dayKey } from '../lib/day';
import { logFromPot, undoLog } from '../lib/food';
import { lightTap } from '../lib/haptics';
import { fmtNum } from '../lib/num';
import { finishPot, reopenPot, setLeft, type OpenPot } from '../lib/pots';
import { numbers } from './FoodSheets';
import { NumberField, Seg } from './inputs';
import { Sheet } from './Sheet';
import { toast } from './Toast';
import { Button } from './ui';

/** "694 kcal, 34 g", for buttons. */
const short = (n: { kcal?: number; protein?: number }) => [n.kcal !== undefined ? `${fmtNum(n.kcal)} kcal` : '', n.protein !== undefined ? `${Math.round(n.protein)} g` : ''].filter(Boolean).join(', ');
const pc = (share: number) => `${Math.round(share * 100)}\u00a0%`;

/** "The rest" or "40 %": what one tap logs. */
export const offerWord = (o: OpenPot) => (o.offer.rest ? 'The rest' : pc(o.offer.share));

/** One tap on an open pot: the rest of it, or my usual portion. */
export async function logOffer(o: OpenPot, meal: string, day: string, planned = false): Promise<Entry> {
  const e = await logFromPot(o.pot, o.offer.share, meal, day, planned);
  lightTap();
  toast(`${e.name} ${planned ? 'planned' : 'logged'}.`, { undo: () => undoLog(e) });
  return e;
}

/** "cooked on Sunday", seen from today also when I'm planning a later day; "to cook on Friday". */
const when = (o: OpenPot, day: string) => cookedWhen(o.pot.cooked, day < dayKey() ? day : dayKey(), o.toCook);

/** When an open pot was cooked and what's left of it, for the big card. */
export const potFacts = (o: OpenPot, day: string) => [`${when(o, day).replace(/^./, (c) => c.toUpperCase())}, ${pc(o.left)} left`, short(portionOf(mealNumbers(o.pot.items), o.left))];

/** The two lines about an open pot: its name, then when it was cooked and what's left. */
export function PotLines({ o, day }: { o: OpenPot; day: string }) {
  return (
    <span className="block">
      <span className="block text-[17px] leading-snug font-bold tracking-[-0.012em]">{o.pot.name}</span>
      <span className="block text-[15px] text-soft">
        {when(o, day)}, {pc(o.left)} left, {short(portionOf(mealNumbers(o.pot.items), o.left))}
      </span>
    </span>
  );
}

export type PotChoice = { share: number; from?: CookedPot; keep?: Keep };

/**
 * §6.3 my portion of a pot: the usual share first (one tap), or a share, servings, or pot and
 * plate weight. A new pot asks what's kept for later; a pot that's already open offers the rest.
 */
export function PotSheet({ m, open = [], day = dayKey(), plan, onClose, onLog }: {
  /** The dish, for a new pot. */
  m?: SavedMeal;
  /** Pots of it (or the one tapped) with something left. */
  open?: OpenPot[];
  day?: string;
  /** §6.2 filled in ahead. */
  plan?: boolean;
  onClose: () => void;
  onLog: (c: PotChoice) => void;
}) {
  const [from, setFrom] = useState<OpenPot | undefined>(open[0]);
  const title = from?.pot.name ?? m?.name ?? '';
  return (
    <Sheet title={title} onClose={onClose}>
      {m && open.length > 0 && (
        <Seg
          options={[...open.slice(0, 2).map((o) => ({ value: o.pot.id, label: when(o, day).replace(/^(cooked|to cook) (on )?/, 'From ') })), { value: 'new', label: 'A new pot' }]}
          value={from?.pot.id ?? 'new'}
          onChange={(v) => setFrom(open.find((o) => o.pot.id === v))}
        />
      )}
      {from ? <FromOpen key={from.pot.id} o={from} day={day} plan={plan} onLog={onLog} onClose={onClose} /> : m && <NewPot m={m} plan={plan} onLog={onLog} />}
    </Sheet>
  );
}

function NewPot({ m, plan, onLog }: { m: SavedMeal; plan?: boolean; onLog: (c: PotChoice) => void }) {
  const whole = mealNumbers(m.items);
  const usual = m.pot?.usualShare;
  const before = m.pot?.keep ?? 'none';
  const [keep, setKeep] = useState<'none' | 'rest' | 'some'>(typeof before === 'number' ? 'some' : before);
  const [some, setSome] = useState<number | undefined>(typeof before === 'number' ? Math.round(before * 100) : usual ? Math.round(Math.min(usual, 1 - usual) * 100) || undefined : undefined);
  const kept: Keep | undefined = keep === 'some' ? (some ? Math.min(1, some / 100) : undefined) : keep;
  return (
    <>
      <p className="text-[15px] text-soft">whole pot, {numbers(whole)}</p>
      <div className="space-y-2">
        <div className="label">Keep any for later?</div>
        <Seg
          options={[
            { value: 'none', label: 'No' },
            { value: 'rest', label: 'All the rest' },
            { value: 'some', label: 'Some' },
          ]}
          value={keep}
          onChange={setKeep}
        />
        {keep === 'some' && <NumberField label="Kept" unit="% of the pot" decimal={false} value={some} onChange={setSome} />}
        {keep === 'rest' && <p className="text-[15px] leading-snug text-soft">Nobody else eats from it: whatever you don’t log now is left.</p>}
      </div>
      {usual && (
        <Button big  className="w-full !justify-between" disabled={kept === undefined} onClick={() => onLog({ share: usual, keep: kept })}>
          <span className="whitespace-nowrap">Your usual {pc(usual)}</span>
          <span className="font-semibold whitespace-nowrap">{short(portionOf(whole, usual))}</span>
        </Button>
      )}
      <Amount items={m.items} usual={usual} servings={m.pot?.servings} potG={m.pot?.potG} main={!usual} plan={plan} disabled={kept === undefined} onLog={(share) => onLog({ share, keep: kept })} />
    </>
  );
}

function FromOpen({ o, day, plan, onLog, onClose }: { o: OpenPot; day: string; plan?: boolean; onLog: (c: PotChoice) => void; onClose: () => void }) {
  const { pot, left, usual, offer } = o;
  const whole = mealNumbers(pot.items);
  const [fix, setFix] = useState(false);
  const [pct, setPct] = useState<number | undefined>(undefined);
  // My usual portion is a second button only when it isn't the rest anyway.
  const both = usual !== undefined && usual < left - 0.02;
  const rest = (
    <Button big kind={offer.rest ? 'primary' : 'fill'} className="w-full !justify-between" onClick={() => onLog({ share: left, from: pot })}>
      <span className="whitespace-nowrap">The rest, {pc(left)}</span>
      <span className="font-semibold whitespace-nowrap">{short(portionOf(whole, left))}</span>
    </Button>
  );
  const mine = both && (
    <Button big kind={offer.rest ? 'fill' : 'primary'} className="w-full !justify-between" onClick={() => onLog({ share: usual, from: pot })}>
      <span className="whitespace-nowrap">Your usual {pc(usual)}</span>
      <span className="font-semibold whitespace-nowrap">{short(portionOf(whole, usual))}</span>
    </Button>
  );
  return (
    <>
      <p className="text-[15px] text-soft">
        {when(o, day)}, {pc(left)} left
      </p>
      <div className="space-y-2">
        {offer.rest ? rest : mine}
        {offer.rest ? mine : rest}
      </div>
      <Amount items={pot.items} potG={pot.potG} max={left} plan={plan} onLog={(share) => onLog({ share, from: pot })} />
      {o.toCook ? null : fix ? (
        <div className="space-y-2">
          <NumberField label="Left now" unit="% of the pot" decimal={false} autoFocus value={pct} onChange={setPct} />
          <Button
            kind="fill"
            className="w-full"
            disabled={pct === undefined || pct > 100}
            onClick={async () => {
              await setLeft(pot, pct! / 100);
              toast(`${pot.name}: ${pct} % left.`, { undo: () => void reopenPot(pot) });
              onClose();
            }}
          >
            Save what’s left
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button kind="fill" onClick={() => setFix(true)}>
            Not {pc(left)}?
          </Button>
          <Button
            kind="fill"
            onClick={async () => {
              await finishPot(pot.id);
              toast(`${pot.name}: nothing left.`, { undo: () => void reopenPot(pot) });
              onClose();
            }}
          >
            It’s gone
          </Button>
        </div>
      )}
    </>
  );
}

/** Any other amount: a share of the pot, one of so many servings, or what the plate weighs. */
function Amount({ items, usual, servings: s0, potG: g0, max, main, plan, disabled, onLog }: {
  items: SavedMeal['items'];
  usual?: number;
  servings?: number;
  potG?: number;
  /** What's left, for a pot that's already open. */
  max?: number;
  main?: boolean;
  plan?: boolean;
  disabled?: boolean;
  onLog: (share: number) => void;
}) {
  const whole = mealNumbers(items);
  const [kind, setKind] = useState<'share' | 'servings' | 'plate'>('share');
  const [pct, setPct] = useState<number | undefined>(usual ? Math.round(usual * 100) : undefined);
  const [servings, setServings] = useState<number | undefined>(s0);
  const [potG, setPotG] = useState<number | undefined>(g0);
  const [plateG, setPlateG] = useState<number | undefined>(undefined);
  const share =
    kind === 'share' ? (pct ? portionShare({ kind: 'share', share: pct / 100 }) : undefined) : kind === 'servings' ? (servings ? portionShare({ kind: 'servings', servings }) : undefined) : potG && plateG ? portionShare({ kind: 'plate', potG, plateG }) : undefined;
  return (
    <div className="space-y-4">
      <Seg
        options={[
          { value: 'share', label: 'Share' },
          { value: 'servings', label: 'Servings' },
          { value: 'plate', label: 'Weigh plate' },
        ]}
        value={kind}
        onChange={setKind}
      />
      {kind === 'share' && <NumberField label="My share" unit="% of the pot" decimal={false} value={pct} onChange={setPct} />}
      {kind === 'servings' && <NumberField label="Servings" unit="in the pot" decimal={false} value={servings} onChange={setServings} />}
      {kind === 'plate' && (
        <div className="space-y-2">
          <NumberField label="Whole pot" unit="g" decimal={false} value={potG} onChange={setPotG} />
          <NumberField label="My plate" unit="g" decimal={false} value={plateG} onChange={setPlateG} />
        </div>
      )}
      {share !== undefined && max !== undefined && share > max + 0.005 && <p className="text-[15px] leading-snug text-soft">More than the {pc(max)} Rack thinks is left. That’s fine: the pot is empty then.</p>}
      <Button kind={main ? 'primary' : 'fill'} className="w-full" disabled={!share || disabled} onClick={() => share && onLog(share)}>
        {plan ? 'Plan' : 'Log'} {share ? `${pc(share)}, ${short(portionOf(whole, share))}` : ''}
      </Button>
    </div>
  );
}
