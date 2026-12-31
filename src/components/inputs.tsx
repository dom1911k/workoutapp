import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, Clock, Minus, Plus } from 'lucide-react';
import { parseNum } from '../lib/num';
import { CALIBRATION_MANY, EASY_RESERVE } from '../engine/tuning';
import { Fit } from './ui';

/** The chosen pill in a row is dark (light on the green), the others only text. */
const pill = (on: boolean) => (on ? 'bg-pick text-on-pick' : 'active:bg-line');

/**
 * A row of choices in one round track, the chosen one a filled pill. 48 dp, or 56 on the workout
 * screen. An option can have a second line (`sub`), like the minutes of a session's size.
 */
export function Seg<T extends string | number>({ options, value, onChange, big, fit, label, className = '' }: {
  options: { value: T; label: ReactNode; sub?: ReactNode }[];
  value: T | undefined;
  onChange: (v: T) => void;
  big?: boolean;
  /** Never cut a label short: the row grows (and scrolls sideways) instead. */
  fit?: boolean;
  /** What it's about, for screen readers. */
  label?: string;
  className?: string;
}) {
  return (
    <div className={`flex rounded-[34px] bg-fill p-[5px] ${fit ? 'w-max min-w-full' : ''} ${className}`} role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`rounded-[29px] text-[16px] leading-[1.2] font-bold tracking-[-0.01em] ${fit ? 'flex-auto px-3.5 whitespace-nowrap' : 'min-w-0 flex-1 px-1'} ${o.sub ? 'min-h-[58px]' : big ? 'min-h-14' : 'min-h-12 in-[.on-hero]:min-h-14'} ${pill(on)}`}
          >
            {o.label}
            {o.sub && <span className="block text-[14px] font-semibold tracking-normal">{o.sub}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** A switch: on is dark with the knob at the right. The whole row it sits in should be the button. */
export const Switch = ({ on }: { on: boolean }) => (
  <span className={`flex h-8 w-[54px] shrink-0 items-center rounded-full px-1 ${on ? 'justify-end bg-pick' : 'justify-start bg-fill shadow-[inset_0_0_0_2px_var(--color-dot)]'}`} aria-hidden>
    <span className={`h-6 w-6 rounded-full ${on ? 'bg-on-pick' : 'bg-dot'}`} />
  </span>
);

/** §5.4 an answer in words: "3", "5+"; in a test set "5–9" and "10+" (§5.3). */
export const leftText = (n: number, test?: boolean) => (n >= CALIBRATION_MANY ? `${CALIBRATION_MANY}+` : n < EASY_RESERVE ? `${n}` : test ? `${EASY_RESERVE}–${CALIBRATION_MANY - 1}` : `${EASY_RESERVE}+`);

/** §5.4: "How many more could you have done?" 0–5+, in a test set up to 10+. The chosen one is filled, and named for screen readers. */
export function ReserveChips({ value, onChange, test, label = 'How many more could you have done?' }: { value: number | undefined; onChange: (n: number) => void; test?: boolean; label?: string }) {
  return (
    <div className={`flex ${test ? 'flex-wrap gap-[5px]' : 'gap-[7px]'}`} role="radiogroup" aria-label={label}>
      {[0, 1, 2, 3, 4, EASY_RESERVE, ...(test ? [CALIBRATION_MANY] : [])].map((n) => {
        const on = value === n;
        return (
          <button
            key={n}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(n)}
            className={`flex min-h-14 items-center justify-center rounded-[28px] font-bold ${test ? 'min-w-[43px] flex-[1_0_auto] px-1 text-[17px] whitespace-nowrap' : 'min-w-0 flex-1 text-[19px]'} ${on ? 'bg-pick text-on-pick' : 'bg-fill active:brightness-95'}`}
          >
            {leftText(n, test)}
          </button>
        );
      })}
    </div>
  );
}

/** A number field: comma or dot, the number keyboard, and nothing stored as 0 when it's left empty. */
export function NumberField({ value, onChange, unit, placeholder, decimal = true, label, autoFocus, stack, className = '' }: {
  value: number | undefined;
  onChange: (n: number | undefined) => void;
  unit?: string;
  placeholder?: string;
  decimal?: boolean;
  label?: string;
  autoFocus?: boolean;
  /** Label above the number instead of beside it, for two fields side by side. */
  stack?: boolean;
  className?: string;
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setText(value === undefined ? '' : String(value));
    }
  }, [value]);
  return (
    <label className={`field flex min-h-13 min-w-0 in-[.on-hero]:min-h-14 px-[18px] ${stack ? 'flex-col pt-2' : 'items-center gap-2'} ${className}`}>
      {label && <span className={`shrink-0 text-[15px] leading-tight font-semibold text-soft ${stack ? '' : 'w-28'}`}>{label}</span>}
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
      <input
        value={text}
        autoFocus={autoFocus}
        inputMode={decimal ? 'decimal' : 'numeric'}
        placeholder={placeholder}
        aria-label={label ?? unit}
        onFocus={(e) => setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300)}
        onChange={(e) => {
          setText(e.target.value);
          const n = parseNum(e.target.value);
          last.current = n;
          onChange(n);
        }}
        className="w-0 min-w-0 flex-1 bg-transparent py-1.5 text-[20px] font-bold outline-none placeholder:font-medium placeholder:text-soft"
      />
      {unit && <span className="shrink-0 text-[15px] text-soft">{unit}</span>}
      </span>
    </label>
  );
}

/**
 * A time of day, always shown as 24-hour "18:30" whatever the phone's language. The phone's own
 * time picker sits invisibly on top, so a tap opens it.
 */
export function TimeField({ value, onChange, label, stack, className = '' }: {
  value: string | undefined;
  onChange: (hhmm: string) => void;
  label?: string;
  stack?: boolean;
  className?: string;
}) {
  return (
    <label className={`field relative flex min-h-13 min-w-0 px-[18px] ${stack ? 'flex-col pt-2' : 'items-center gap-2'} ${className}`}>
      {label && <span className={`shrink-0 text-[15px] leading-tight font-semibold text-soft ${stack ? '' : 'w-28'}`}>{label}</span>}
      <span className="flex flex-1 items-center gap-2 py-1.5">
        <span className={`flex-1 text-[20px] font-bold ${value ? '' : 'text-soft'}`}>{value || '--:--'}</span>
        <Clock size={20} strokeWidth={1.75} className="shrink-0 text-soft" aria-hidden />
      </span>
      <input
        type="time"
        value={value ?? ''}
        aria-label={label ?? 'Time'}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker?.();
          } catch {
            /* Some browsers only open it themselves. */
          }
        }}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </label>
  );
}

/** Repeats while held: slow at first, then faster (§5.7 "holding them down goes faster"). */
function useHold(fn: () => void) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const f = useRef(fn);
  f.current = fn;
  const stop = () => {
    if (t.current) clearTimeout(t.current);
    t.current = null;
  };
  useEffect(() => stop, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      f.current();
      let n = 0;
      const tick = () => {
        f.current();
        n++;
        t.current = setTimeout(tick, n > 8 ? 50 : 110);
      };
      t.current = setTimeout(tick, 420);
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
}

/** The two round buttons that step a number; holding one goes faster. */
function useSteps(onStep: (dir: 1 | -1) => void) {
  return { minus: useHold(() => onStep(-1)), plus: useHold(() => onStep(1)) };
}

const inBox = (box: HTMLElement) => box.clientWidth;
/** A number that can also be typed: tap it. Never cut off, also with a large system font. */
function TapNumber({ value, label, onType, decimal, className }: { value: string; label: string; onType?: (n: number) => void; decimal: boolean; className: string }) {
  const [typing, setTyping] = useState(false);
  if (typing && onType)
    return (
      <input
        autoFocus
        inputMode={decimal ? 'decimal' : 'numeric'}
        defaultValue={value}
        aria-label={label}
        onBlur={(e) => {
          const n = parseNum(e.target.value);
          if (n !== undefined) onType(n);
          setTyping(false);
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        className={`w-full min-w-0 rounded-[24px] bg-fill text-center font-bold outline-none ${className}`}
      />
    );
  return (
    <button onClick={() => onType && setTyping(true)} aria-label={`${label}: ${value}. Tap to type`} className={`flex max-w-full min-w-16 justify-center overflow-hidden font-bold ${className}`}>
      <Fit width={inBox}>{value}</Fit>
    </button>
  );
}

const ROUND = 'flex shrink-0 touch-none select-none items-center justify-center rounded-full bg-fill active:brightness-90';

/** A number with − and + on either side. The buttons step (holding goes faster); tapping the number lets you type it. */
export function Stepper({ value, unit, below, onStep, onType, label, typeDecimal = true }: {
  value: string;
  /** Next to the number, e.g. "kg". */
  unit?: ReactNode;
  /** A quiet line under it. */
  below?: ReactNode;
  onStep: (dir: 1 | -1) => void;
  onType?: (n: number) => void;
  label: string;
  typeDecimal?: boolean;
}) {
  const { minus, plus } = useSteps(onStep);
  return (
    <div className="flex items-center justify-between gap-2">
      <button aria-label={`Less ${label}`} {...minus} className={`${ROUND} h-15 w-15`}>
        <Minus size={26} strokeWidth={2.2} />
      </button>
      <div className="flex min-w-0 flex-1 flex-col items-center">
        <span className="flex max-w-full items-baseline justify-center gap-1.5">
          <TapNumber value={value} label={label} onType={onType} decimal={typeDecimal} className="text-[56px] leading-none tracking-[-0.05em]" />
          {unit && <span className="text-[17px] font-semibold text-soft">{unit}</span>}
        </span>
        {below && <span className="mt-1 text-center text-[15px] text-soft">{below}</span>}
      </div>
      <button aria-label={`More ${label}`} {...plus} className={`${ROUND} h-15 w-15`}>
        <Plus size={26} strokeWidth={2.2} />
      </button>
    </div>
  );
}

/** A small count in a field: "Servings I ate, 1 of 2" with − and +. */
export function CountField({ label, value, text, min, max, step = 1, onChange }: { label: string; value: number; text: string; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  const button = (Icon: typeof Minus, word: string, to: number) => (
    <button aria-label={`${word}: ${label}`} disabled={to < min || to > max} onClick={() => onChange(to)} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-bg active:brightness-90 disabled:opacity-35">
      <Icon size={22} strokeWidth={2.2} />
    </button>
  );
  return (
    <div className="field flex min-h-15 items-center gap-2 pr-1.5 pl-[18px]">
      <span className="min-w-0 flex-1 text-[15px] leading-tight font-semibold text-soft">{label}</span>
      {button(Minus, 'Less', value - step)}
      <span role="status" className="min-w-16 text-center text-[20px] font-bold whitespace-nowrap">
        {text}
      </span>
      {button(Plus, 'More', value + step)}
    </div>
  );
}

/**
 * The workout's number: a panel with a very large number and − and + under it, 64 dp. Two of them
 * stand next to each other. A long value (a band's name, 112.5) gets a smaller size, never cut off.
 */
export function NumberPanel({ value, unit, onStep, onType, label, typeDecimal = true, small }: {
  value: string;
  unit: ReactNode;
  onStep: (dir: 1 | -1) => void;
  onType?: (n: number) => void;
  label: string;
  typeDecimal?: boolean;
  /** Both numbers a step smaller, when the screen also has to show a superset or a question. */
  small?: boolean;
}) {
  const { minus, plus } = useSteps(onStep);
  const size =
    value.length > 6
      ? 'text-[32px] leading-[68px] tracking-[-0.04em]'
      : value.length > 4
        ? 'text-[58px] leading-[68px]'
        : value.length > 3 || small
          ? 'text-[72px] leading-[68px]'
          : 'text-[84px] leading-[80px]';
  return (
    <div className="surface flex min-w-0 flex-1 flex-col items-center justify-end gap-3 !rounded-[34px] px-2.5 pt-5 pb-3.5 tall:gap-4 tall:py-8">
      <TapNumber value={value} label={label} onType={onType} decimal={typeDecimal} className={`${size} tracking-[-0.06em] tall:text-[112px] tall:leading-[108px]`} />
      <div className="text-center text-[16px] leading-tight font-semibold text-soft">{unit}</div>
      <div className="flex gap-2.5">
        <button aria-label={`Less ${label}`} {...minus} className={`${ROUND} h-16 w-16`}>
          <Minus size={28} strokeWidth={2.2} />
        </button>
        <button aria-label={`More ${label}`} {...plus} className={`${ROUND} h-16 w-16`}>
          <Plus size={28} strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}

/** A text field. Its label is a small line inside, above the text. */
export function TextField({ value, onChange, placeholder, label, multiline }: { value: string; onChange: (s: string) => void; placeholder?: string; label?: string; multiline?: boolean }) {
  const cls = `w-full min-w-0 bg-transparent text-[17px] font-semibold outline-none placeholder:font-medium placeholder:text-soft ${label ? 'pt-0.5 pb-2.5' : 'min-h-13 py-2.5'}`;
  return (
    <label className="field flex flex-col px-[18px]">
      {label && <span className="pt-2.5 text-[15px] leading-tight font-semibold text-soft">{label}</span>}
      {multiline ? (
        <textarea value={value} rows={3} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={`${cls} resize-none`} />
      ) : (
        <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={cls} />
      )}
    </label>
  );
}

const DATE = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** A day, shown as "Thu 17 Dec 2026" whatever the phone's language; the phone's date picker opens on a tap. */
export function DateField({ value, onChange, min, max, label }: { value: string; onChange: (day: string) => void; min?: string; max?: string; label?: string }) {
  return (
    <label className="field relative flex min-h-13 min-w-0 items-center gap-2 px-[18px]">
      {label && <span className="w-24 shrink-0 text-[15px] font-semibold text-soft">{label}</span>}
      <span className="flex-1 py-1.5 text-[18px] font-bold">{DATE.format(new Date(`${value}T12:00`)).replace(',', '')}</span>
      <CalendarDays size={20} strokeWidth={1.75} className="shrink-0 text-soft" aria-hidden />
      <input
        type="date"
        value={value}
        min={min}
        max={max}
        aria-label={label ?? 'Day'}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker?.();
          } catch {
            /* Some browsers only open it themselves. */
          }
        }}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </label>
  );
}
