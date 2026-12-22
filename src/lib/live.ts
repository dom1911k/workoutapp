import Dexie from 'dexie';
import { useObservable } from 'dexie-react-hooks';

/**
 * What a screen shows from the database, kept up to date: it runs again after every write.
 *
 * Dexie's own live query only watches the tables a query reads while it still knows which query
 * is reading. After a few nested awaits it can lose track, and from then on the reads aren't
 * watched: the screen stayed stale after a change (found in Stage 3: Today's phase line after
 * filing a gap). With one user and little data, running what's on screen again after each write
 * is cheap and always right. Same loading (undefined) and error behaviour as before.
 */
export function useLiveQuery<T>(querier: () => Promise<T> | T, deps?: unknown[]): T | undefined;
export function useLiveQuery<T, D>(querier: () => Promise<T> | T, deps: unknown[], defaultResult: D): T | D;
export function useLiveQuery(querier: () => unknown, deps: unknown[] = [], defaultResult?: unknown) {
  return useObservable(() => everyWrite(querier), deps, defaultResult);
}

/** At most this many runs a second caused by writes; more means a query writes itself. */
const MAX_RUNS_PER_SECOND = 30;

export function everyWrite<T>(querier: () => Promise<T> | T) {
  return {
    subscribe(next: (v: T) => void, error?: (e: unknown) => void) {
      let alive = true;
      let run = 0;
      let queued = false;
      let windowStart = -Infinity;
      let runs = 0;
      const go = () => {
        const n = ++run;
        Promise.resolve()
          .then(querier)
          .then(
            (v) => alive && n === run && next(v),
            (e) => alive && n === run && error?.(e),
          );
      };
      // Several writes in a row (one tap can save a few things) run the query once.
      const changed = () => {
        if (queued || !alive) return;
        // Not Date.now(): with the phone's clock set back, the second would last for hours.
        const now = performance.now();
        if (now - windowStart > 1000) (windowStart = now), (runs = 0);
        if (++runs > MAX_RUNS_PER_SECOND) {
          if (runs === MAX_RUNS_PER_SECOND + 1) console.error('A screen keeps writing while it reads; not running it again this second.');
          return;
        }
        queued = true;
        setTimeout(() => {
          queued = false;
          if (alive) go();
        }, 0);
      };
      Dexie.on('storagemutated', changed);
      go();
      return {
        unsubscribe() {
          alive = false;
          Dexie.on('storagemutated').unsubscribe(changed);
        },
      };
    },
  };
}
