import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { OnGreen } from './Sheet';

/**
 * Before, during and after a workout: the whole screen is dark green, in light mode too (§10.6).
 * The way back stays at the top and the main button at the bottom, always in the same place.
 * Only the part between them scrolls when it gets tight. On the laptop `side` stands next to it.
 */
export function GreenPage({ header, children, footer, side, part }: {
  header?: ReactNode;
  children: ReactNode;
  footer: ReactNode;
  side?: ReactNode;
  /** What the middle shows. When it changes, the middle starts at the top again. */
  part?: string;
}) {
  return (
    <OnGreen.Provider value={true}>
      <div className="on-hero h-dvh">
        <div className={`mx-auto h-full max-w-xl ${side ? 'wide:grid wide:max-w-[1160px] wide:grid-cols-[minmax(0,1fr)_340px] wide:gap-8 wide:px-6' : 'wide:max-w-2xl'}`}>
          <div className="flex h-full min-h-0 flex-col">
            <header className="shrink-0 space-y-3 px-5 pt-safe">{header}</header>
            <div key={part} className="fade-end min-h-0 flex-1 overflow-y-auto px-5" data-scroll>
              <div className="flex min-h-full flex-col gap-3.5 pt-4 pb-5">{children}</div>
            </div>
            <footer data-fixed className="pb-main shrink-0 px-5">
              {footer}
            </footer>
          </div>
          {side && <aside className="hidden min-h-0 flex-col py-6 wide:flex">{side}</aside>}
        </div>
      </div>
    </OnGreen.Provider>
  );
}

/** Back, the name with a second line, and at most one round button at the right. */
export function GreenHeader({ onBack, backLabel = 'Back', title, sub, onTitle, titleLabel, right }: {
  onBack: () => void;
  backLabel?: string;
  title: ReactNode;
  sub?: ReactNode;
  onTitle?: () => void;
  titleLabel?: string;
  right?: ReactNode;
}) {
  const text = (
    <>
      <span className="block truncate text-[17px] leading-tight font-bold tracking-[-0.012em]">{title}</span>
      {sub && <span className="block truncate text-[15px] leading-snug text-soft">{sub}</span>}
    </>
  );
  return (
    <div className="flex min-h-12 items-center gap-1.5">
      <button onClick={onBack} aria-label={backLabel} className="tap -ml-3 flex h-12 w-12 shrink-0 items-center justify-center rounded-full active:bg-fill">
        <ChevronLeft size={24} strokeWidth={2.2} />
      </button>
      {onTitle ? (
        <button onClick={onTitle} aria-label={titleLabel} className="tap min-h-12 min-w-0 flex-1 text-left">
          {text}
        </button>
      ) : (
        <div className="min-w-0 flex-1">{text}</div>
      )}
      {right}
    </div>
  );
}

/** A small round button on the green: 48 high to look at, 56 to touch. */
export function GreenPill({ children, onClick, className = '' }: { children: ReactNode; onClick: () => void; className?: string }) {
  return (
    <button onClick={onClick} className={`tap flex h-12 shrink-0 items-center justify-center gap-2 rounded-[24px] bg-fill px-[18px] text-[16px] font-bold tracking-[-0.01em] active:brightness-90 ${className}`}>
      {children}
    </button>
  );
}

/** The one big button at the bottom: 84 high. */
export function BigButton({ children, sub, onClick, disabled }: { children: ReactNode; sub?: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="flex min-h-21 w-full flex-col items-center justify-center rounded-[42px] bg-accent px-6 py-2 text-on-accent active:brightness-95 low:min-h-17">
      <span className="text-[23px] leading-tight font-extrabold tracking-[-0.02em]">{children}</span>
      {sub && <span className="max-w-full truncate text-[16px] leading-snug font-semibold">{sub}</span>}
    </button>
  );
}
