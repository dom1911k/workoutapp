import { useEffect, useState, type ReactNode } from 'react';
import { Sheet } from './Sheet';
import { Button } from './ui';

interface Question {
  title: string;
  text?: ReactNode;
  /** The action, e.g. "Restore". */
  action: string;
  /** Destructive: the action shows in the danger colour. */
  danger?: boolean;
  cancel?: string;
}

type Pending = Question & { resolve: (ok: boolean) => void };
const listeners = new Set<(p: Pending | null) => void>();
let current: Pending | null = null;

/**
 * Asks in a sheet instead of window.confirm(). Only for things that can't be undone (like
 * replacing all data with a backup). Cancel is the filled button, and closing the sheet
 * counts as Cancel.
 */
export function ask(q: Question): Promise<boolean> {
  current?.resolve(false);
  return new Promise((resolve) => {
    current = { ...q, resolve };
    listeners.forEach((l) => l(current));
  });
}

function answer(ok: boolean) {
  const p = current;
  current = null;
  listeners.forEach((l) => l(null));
  p?.resolve(ok);
}

export function ConfirmHost() {
  const [q, setQ] = useState<Pending | null>(current);
  useEffect(() => {
    listeners.add(setQ);
    return () => {
      listeners.delete(setQ);
    };
  }, []);
  if (!q) return null;
  return (
    <Sheet title={q.title} onClose={() => answer(false)}>
      {q.text && <div className="text-[16px] leading-relaxed text-soft">{q.text}</div>}
      <div className="flex gap-2">
        <Button kind="fill" className="flex-1" onClick={() => answer(false)}>
          {q.cancel ?? 'Cancel'}
        </Button>
        <Button kind={q.danger ? 'fill' : 'primary'} className={`flex-1 ${q.danger ? '!text-danger' : ''}`} onClick={() => answer(true)}>
          {q.action}
        </Button>
      </div>
    </Sheet>
  );
}
