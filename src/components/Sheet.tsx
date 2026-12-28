import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Name, RoundButton } from './ui';

/** Open sheets, newest last, so Android back can close the top one (see App). */
const open: (() => void)[] = [];
export const closeTopSheet = (): boolean => {
  const close = open[open.length - 1];
  if (!close) return false;
  close();
  return true;
};

/** Lets Android back close an overlay while it's open. */
export function useBackClose(onClose: () => void, active = true) {
  useEffect(() => {
    if (!active) return;
    open.push(onClose);
    return () => {
      const i = open.lastIndexOf(onClose);
      if (i >= 0) open.splice(i, 1);
    };
  }, [onClose, active]);
}

/** True inside a workout: its sheets stay on the green too, also in light mode. */
export const OnGreen = createContext(false);

/**
 * A sheet from the bottom over the screen. Tapping outside or Android back closes it. It's drawn
 * at the end of the page, so the card it was opened from has no say in its place or colours.
 */
export function Sheet({ title, name, onClose, children, footer }: {
  title: ReactNode;
  /** The title for screen readers, when it's more than text. */
  name?: string;
  onClose: () => void;
  children: ReactNode;
  /** Stays at the bottom, near the thumb, while the rest scrolls. */
  footer?: ReactNode;
}) {
  useBackClose(onClose);
  const green = useContext(OnGreen);
  return createPortal(
    <div className="fade-in fixed inset-0 z-40 flex items-end bg-scrim/55 wide:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={name ?? (typeof title === 'string' ? title : undefined)}
        className={`${green ? 'on-hero' : 'bg-bg text-ink'} rise mx-auto flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[34px] wide:rounded-[34px]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-5 pt-[18px] pb-3">
          <h2 className="min-w-0 flex-1 text-[26px] leading-tight tracking-[-0.035em]">{typeof title === 'string' ? <Name>{title}</Name> : title}</h2>
          <RoundButton icon={X} label="Close" onClick={onClose} />
        </div>
        <div className={`min-h-0 space-y-4 overflow-y-auto px-5 ${footer ? 'pb-3' : 'pb-main'}`}>{children}</div>
        {footer && <div className="pb-main px-4 pt-2">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
