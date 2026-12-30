import { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface T {
  text: string;
  ms: number;
  id: number;
  undo?: () => void | Promise<void>;
  more?: More;
}
/** A second button: "Add more" after a scanned pack. */
interface More {
  label: string;
  on: () => void;
}
type Listener = (t: T | null) => void;
const listeners = new Set<Listener>();
let next = 1;

/** How long a toast with Undo stays. */
export const UNDO_TOAST_MS = 5000;

/**
 * A quiet line at the bottom of the screen that fades out. With `undo`, it carries an Undo
 * button for five seconds instead of asking "are you sure?" first.
 */
export function toast(text: string, o: number | { ms?: number; undo?: () => void | Promise<void>; more?: More } = 2000) {
  const opts = typeof o === 'number' ? { ms: o } : o;
  const t: T = { text, ms: opts.ms ?? (opts.undo ? UNDO_TOAST_MS : 2000), id: next++, undo: opts.undo, more: opts.more };
  listeners.forEach((l) => l(t));
}

export function Toasts() {
  const [t, setT] = useState<T | null>(null);
  const [fading, setFading] = useState(false);
  useEffect(() => {
    const l: Listener = (x) => {
      setFading(false);
      setT(x);
    };
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  useEffect(() => {
    if (!t) return;
    const fade = setTimeout(() => setFading(true), Math.max(0, t.ms - 400));
    const done = setTimeout(() => setT((cur) => (cur?.id === t.id ? null : cur)), t.ms);
    return () => {
      clearTimeout(fade);
      clearTimeout(done);
    };
  }, [t]);
  const bar = useRef<HTMLDivElement>(null);
  // Over an open sheet, at the top; if the sheet reaches up there, below its title and X, not on them.
  useLayoutEffect(() => {
    if (!t) return;
    const sized = new ResizeObserver(() => place());
    const place = () => {
      const el = bar.current;
      const sheet = [...document.querySelectorAll<HTMLElement>('[aria-modal=true]')].pop();
      const head = sheet?.firstElementChild as HTMLElement | null | undefined;
      if (!el) return;
      el.style.top = '';
      if (!sheet || !head) return;
      sized.observe(sheet);
      if (el.offsetTop + el.offsetHeight > sheet.offsetTop - 4) el.style.top = `${sheet.offsetTop + head.offsetHeight}px`;
    };
    // Sheets are drawn at the end of the page: this hears them open and close.
    const opened = new MutationObserver(place);
    opened.observe(document.body, { childList: true });
    addEventListener('resize', place);
    place();
    return () => {
      opened.disconnect();
      sized.disconnect();
      removeEventListener('resize', place);
    };
  }, [t]);
  if (!t) return null;
  const button = (label: string, on: () => void | Promise<void>) => (
    <button
      onClick={() => {
        setT(null);
        void on();
      }}
      className={`min-h-12 shrink-0 rounded-full font-bold text-accent active:bg-on-hero/10 ${t.more ? 'px-3' : 'px-4'}`}
    >
      {label}
    </button>
  );
  return (
    <div
      ref={bar}
      role="status"
      className={`note rise shadow-float fixed inset-x-5 left-[calc(var(--side)+20px)] z-50 mx-auto flex min-h-13 max-w-[536px] items-center rounded-[26px] bg-note pl-[18px] text-[16px] leading-snug font-semibold text-on-hero transition-opacity duration-300 ${
        t.undo ? 'py-1 pr-1.5' : 'pointer-events-none py-3 pr-[18px]'
      } ${fading ? 'opacity-0' : 'opacity-100'}`}
    >
      <span className="mr-2 min-w-0 flex-1">{t.text}</span>
      {t.undo && button('Undo', t.undo)}
      {t.more && button(t.more.label, t.more.on)}
    </div>
  );
}
