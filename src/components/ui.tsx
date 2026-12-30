import { Fragment, useCallback, type ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';

/**
 * A page: the title with what belongs to it (the way back, the day, round buttons), then cards
 * and white lists on the calm page colour.
 */
export function Screen({ title, meta, subtitle, onBack, right, children }: {
  title: string;
  /** The second line under the title, e.g. the date or the phase. */
  meta?: ReactNode;
  subtitle?: ReactNode;
  onBack?: () => void;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className="fade-in mx-auto max-w-xl px-5 pt-safe wide:max-w-2xl wide:pt-6 wide:!pb-16"
      style={{ paddingBottom: 'calc(var(--tabs) + 32px + env(safe-area-inset-bottom))' }}
    >
      <header>
        <div className="flex min-h-12 items-center gap-2">
          {onBack && <BackButton onClick={onBack} />}
          <div className="min-w-0 flex-1">
            <h1 className="text-[30px] leading-[1.15] tracking-[-0.035em]">{title}</h1>
            {meta && <div className="text-[15px] leading-snug font-semibold text-soft">{meta}</div>}
          </div>
          {right}
        </div>
        {subtitle && <p className="mt-1.5 text-[16px] leading-snug text-soft">{subtitle}</p>}
      </header>
      <div className="mt-4 space-y-4">{children}</div>
    </div>
  );
}

export const BackButton = ({ onClick, label = 'Back' }: { onClick: () => void; label?: string }) => (
  <button onClick={onClick} aria-label={label} className="-ml-3 flex h-12 w-12 shrink-0 items-center justify-center rounded-full active:bg-fill">
    <ChevronLeft size={24} strokeWidth={2.2} />
  </button>
);

/** A round button with only an icon: 48 dp. */
export function RoundButton({ icon: Icon, label, onClick, className = '', disabled }: { icon: LucideIcon; label: string; onClick?: () => void; className?: string; disabled?: boolean }) {
  return (
    <button onClick={onClick} aria-label={label} disabled={disabled} className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-fill text-ink active:brightness-95 disabled:opacity-35 ${className}`}>
      <Icon size={22} strokeWidth={2} />
    </button>
  );
}

/** The heading over a card or list, with an optional short value at the end of the line. */
export function Heading({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-1">
      <h2 className="min-w-0 text-[17px] tracking-[-0.015em]">{children}</h2>
      {right && <span className="shrink-0 text-right text-[15px] text-soft">{right}</span>}
    </div>
  );
}

/** A part of a page: its heading, then a white card. `bare` leaves out the card (tiles, loose buttons). */
export function Section({ label, right, children, className = '', bare }: {
  label?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  className?: string;
  bare?: boolean;
}) {
  return (
    <section className="space-y-2.5">
      {label && <Heading right={right}>{label}</Heading>}
      <div className={`${bare ? '' : 'surface px-[18px] py-4'} space-y-3 ${className}`}>{children}</div>
    </section>
  );
}

/** One line that never leaves its shape: with a large system font it's drawn smaller, to fit `width` px. */
export function Fit({ width, children }: { width: (box: HTMLElement) => number; children: ReactNode }) {
  const ref = useCallback(
    (el: HTMLSpanElement | null) => {
      if (!el) return;
      const o = new ResizeObserver(() => {
        const k = width(el.parentElement!) / el.offsetWidth;
        el.style.transform = k < 1 ? `scale(${k})` : '';
      });
      o.observe(el);
      o.observe(el.parentElement!);
      return () => o.disconnect();
    },
    [width],
  );
  return (
    <span ref={ref} className="inline-block whitespace-nowrap">
      {children}
    </span>
  );
}

/** A name as text, with "stir-fry" and "pull-up" kept on one line. */
export function Name({ children }: { children: string }) {
  return children.split(' ').map((w, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      {w.includes('-') ? <span className="whitespace-nowrap">{w}</span> : w}
    </Fragment>
  ));
}

/** The big green card: what to do now. One per screen, with the one apricot button on it. */
export function Hero({ title, sub, art, children, className = '' }: { title?: ReactNode; sub?: ReactNode; art?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <section className={`on-hero rise space-y-[18px] rounded-[34px] px-5 pt-6 pb-5 ${className}`}>
      {(title || art) && (
        <div className={`flex items-center gap-3 ${art ? 'min-h-[104px]' : ''}`}>
          <div className="min-w-0 flex-1 space-y-[7px]">
            {title && <h2 className="text-[27px] leading-[1.17] tracking-[-0.035em]">{typeof title === 'string' ? <Name>{title}</Name> : title}</h2>}
            {sub && <div className="text-[16px] leading-snug text-soft">{sub}</div>}
          </div>
          {art}
        </div>
      )}
      {children}
    </section>
  );
}

/** A white list; its rows are separated by hairlines. `round`: its rows start and end with a round spot. */
export function List({ children, className = '', round }: { children: ReactNode; className?: string; round?: boolean }) {
  return <div className={`surface rows overflow-hidden ${round ? 'pr-3 pl-3.5' : 'px-4'} ${className}`}>{children}</div>;
}

/** The round spot with an icon in front of a row. */
export const Spot = ({ icon: Icon }: { icon: LucideIcon }) => (
  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-fill" aria-hidden>
    <Icon size={22} strokeWidth={2} />
  </span>
);

/** "60 %" and "1 of 2" stay together at the end of a line. */
const glue = (x: ReactNode) => (typeof x === 'string' ? x.replace(/(\d) %/g, '$1\u00a0%').replace(/([\d½]) of (\d)/g, '$1\u00a0of\u00a0$2') : x);

/**
 * A row of a list with a round button at its end: the row itself is the first choice, the button
 * the quick one. Without an `on` of its own the round spot is part of the row.
 */
export function ItemRow({ icon, title, detail, value, onClick, label, action }: {
  icon?: LucideIcon;
  title: ReactNode;
  detail?: ReactNode;
  /** At the end of the row: "620 kcal". */
  value?: ReactNode;
  onClick: () => void;
  /** For screen readers, where the title alone doesn't say what a tap does. */
  label?: string;
  action?: { icon: LucideIcon; label?: string; on?: () => void };
}) {
  const Act = action?.icon;
  return (
    <div className="flex items-center gap-2">
      <button onClick={onClick} aria-label={label} className="flex min-h-[66px] min-w-0 flex-1 items-center gap-3 py-2 text-left active:opacity-60">
        {icon && <Spot icon={icon} />}
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] leading-[1.3] font-bold tracking-[-0.012em]">{glue(title)}</span>
          {detail && <span className="block text-[15px] leading-[1.3] text-soft">{glue(detail)}</span>}
        </span>
        {value && <span className="max-w-[40%] shrink-0 text-right text-[15px] leading-snug font-semibold text-soft">{value}</span>}
        {Act && !action.on && (
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-fill" aria-hidden>
            <Act size={22} strokeWidth={2} />
          </span>
        )}
      </button>
      {action?.on && <RoundButton icon={action.icon} label={action.label ?? ''} onClick={action.on} />}
    </div>
  );
}

/** Several things under one heading in a list: the heading as a row, and the parts below it without lines between them. */
export function GroupRow({ parts, ...head }: { icon: LucideIcon; title: string; value: string; label: string; onClick: () => void; parts: { key: string; title: string; value: string; onClick: () => void }[] }) {
  return (
    <div className="pb-1.5">
      <ItemRow {...head} />
      {parts.map((p) => (
        <button key={p.key} onClick={p.onClick} className="flex min-h-12 w-full items-center gap-3 py-1 pl-14 text-left text-[16px] leading-snug active:opacity-60">
          <span className="min-w-0 flex-1">{glue(p.title)}</span>
          <span className="shrink-0 text-[15px] font-semibold text-soft">{p.value}</span>
        </button>
      ))}
    </div>
  );
}

/** The quiet buttons at the bottom of the big card: Change, Later, Skip. */
export function QuietRow({ items }: { items: (readonly [label: string, on: () => void] | false | undefined)[] }) {
  const some = items.filter((x) => !!x);
  if (!some.length) return null;
  return (
    <div className="-mt-1.5 -mb-2 flex gap-1">
      {some.map(([label, on]) => (
        <Button key={label} kind="quiet" className="!min-h-12 flex-1 !px-2" onClick={on}>
          {label}
        </Button>
      ))}
    </div>
  );
}

/** A filled box inside a card: a question, a hint, raw text. `warn` for things to look at. */
export function Box({ children, warn, className = '' }: { children: ReactNode; warn?: boolean; className?: string }) {
  return (
    <div className={`rounded-[24px] px-[18px] py-3.5 text-[15px] leading-relaxed ${warn ? 'bg-warn font-semibold text-on-warn' : 'bg-fill'}`}>
      <div className={`in-box ${className}`}>{children}</div>
    </div>
  );
}

/** A line of facts: what it is on the left, the value on the right of it. */
export function KV({ k, children, center }: { k: ReactNode; children: ReactNode; center?: boolean }) {
  return (
    <div className={`flex gap-3 border-t border-line py-2.5 text-[16px] leading-snug first:border-t-0 ${center ? 'items-center' : ''}`}>
      <span className="w-24 shrink-0 text-[15px] text-soft">{k}</span>
      <span className="min-w-0 flex-1 wrap-anywhere">{children}</span>
    </div>
  );
}

type Kind = 'primary' | 'fill' | 'quiet';

/**
 * Fully round buttons. Primary is apricot, 60 dp, and only for the one next thing on a screen or
 * sheet. Every other one is `fill`, and `quiet` is only text.
 */
export function Button({ children, onClick, kind = 'primary', big, disabled, pressed, className = '' }: {
  children: ReactNode;
  onClick?: () => void;
  kind?: Kind;
  big?: boolean;
  disabled?: boolean;
  /** For a button that stays on or off. */
  pressed?: boolean;
  className?: string;
}) {
  const styles = {
    primary: 'bg-accent text-on-accent active:brightness-95',
    fill: 'bg-fill text-ink active:brightness-95',
    quiet: 'font-semibold text-ink active:bg-fill',
  }[kind];
  const size = big || kind === 'primary' ? 'min-h-15 px-6 text-[18px]' : kind === 'quiet' ? 'min-h-12 px-4 text-[16px] in-[.on-hero]:min-h-14' : 'min-h-13 px-[18px] text-[16px] in-[.on-hero]:min-h-14';
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className={`inline-flex items-center justify-center gap-2 rounded-[30px] py-1.5 text-center leading-tight font-bold tracking-[-0.01em] disabled:opacity-35 ${size} ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

/** A tick in a round spot: filled with a check mark when it's on. */
export const Tick = ({ on, className = 'h-7 w-7' }: { on: boolean; className?: string }) => (
  <span className={`flex shrink-0 items-center justify-center rounded-full ${on ? 'bg-pick text-on-pick' : 'bg-fill shadow-[inset_0_0_0_2px_var(--color-dot)]'} ${className}`} aria-hidden>
    {on && <Check size={16} strokeWidth={3} />}
  </span>
);

/** One of several answers, as a pill: dark when chosen. */
export function Choice({ on, onClick, children, className = '' }: { on: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button aria-pressed={on} onClick={onClick} className={`min-h-12 rounded-[28px] px-4 py-1 text-[16px] leading-tight font-semibold in-[.on-hero]:min-h-14 ${on ? 'bg-pick text-on-pick' : 'bg-fill active:brightness-95'} ${className}`}>
      {children}
    </button>
  );
}

/** A row of a list that opens a page. */
export function RowButton({ title, detail, onClick }: { title: string; detail?: ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex min-h-16 w-full items-center gap-3 py-2.5 text-left active:opacity-60">
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] leading-snug font-bold tracking-[-0.012em]">{title}</span>
        {detail && <span className="block text-[15px] leading-snug text-soft">{detail}</span>}
      </span>
      <ChevronRight size={20} strokeWidth={2} className="shrink-0 text-soft" />
    </button>
  );
}

/** A tile that opens a page: an icon and a name, two next to each other. */
export function Tile({ icon: Icon, children, onClick }: { icon: LucideIcon; children: ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex min-h-14 items-center gap-[11px] rounded-[28px] bg-card px-4 text-left text-[16px] leading-tight font-bold tracking-[-0.012em] active:brightness-95">
      <Icon size={21} strokeWidth={2} className="shrink-0" aria-hidden />
      {children}
    </button>
  );
}

/**
 * What a screen shows before there's anything in it: what will appear here, and the first
 * step if there is one. Never an empty chart.
 */
export function Empty({ label, title, children, action }: { label: string; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Section label={label}>
      <h2 className="text-[23px] leading-tight">{title}</h2>
      <div className="space-y-2 text-[16px] leading-relaxed text-soft">{children}</div>
      {action}
    </Section>
  );
}

/** While the database loads: quiet blocks instead of a blank page or a spinner. */
export function Skeleton({ blocks = ['h-28', 'h-20', 'h-36'] }: { blocks?: string[] }) {
  return (
    <div aria-hidden className="space-y-4">
      {blocks.map((h, i) => (
        <div key={i} className={`skeleton rounded-[30px] bg-fill ${h}`} />
      ))}
    </div>
  );
}
