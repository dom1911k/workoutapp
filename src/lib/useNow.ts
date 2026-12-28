import { useEffect, useState } from 'react';

/** The time, for what changes while a screen stays open: every half minute, and when Rack comes back to the front. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => void (document.visibilityState === 'visible' && setNow(Date.now()));
    const t = setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}
