import { isNative, Rack, type TimerState } from './native';

/**
 * §5.7 the rest timer. On the phone Android runs it (screen off, app in the background). On the
 * laptop the browser's sound clock does: the chime is handed over when the rest starts, so it
 * comes on time even while another tab or program is in front. It needs the page open and the
 * laptop awake.
 */

export interface Rest {
  until: number;
  total: number;
}

const fromPhone = (t: TimerState): Rest | null => (t.running ? { until: t.endAt, total: Math.round((t.endAt - t.startedAt) / 1000) } : null);

// ---- The laptop's ----

let rest: Rest | null = null;
let audio: AudioContext | undefined;
let chime: OscillatorNode[] = [];
let over: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<(r: Rest | null) => void>();

/** The phone's chime (scripts/make-chime.mjs), twice: seconds after the end, and pitch. */
const NOTES = [
  [0, 880],
  [0.22, 1318.5],
  [1.5, 880],
  [1.72, 1318.5],
] as const;

function setChime(inSeconds: number) {
  for (const o of chime) {
    o.onended = null;
    o.stop();
    o.disconnect();
  }
  chime = [];
  if (inSeconds <= 0) return;
  audio ??= new AudioContext();
  void audio.resume();
  const at = audio.currentTime + inSeconds;
  for (const [after, hz] of NOTES) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = 'triangle';
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, at + after);
    g.gain.linearRampToValueAtTime(0.5, at + after + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, at + after + 0.9);
    o.connect(g).connect(audio.destination);
    o.start(at + after);
    o.stop(at + after + 0.95);
    chime.push(o);
  }
}

function setRest(r: Rest | null, silent = false) {
  rest = r;
  clearTimeout(over);
  const ms = r ? r.until - Date.now() : 0;
  if (r) over = setTimeout(() => setRest(null, true), ms);
  // When it's over by itself, the notes are playing: leave them.
  if (!silent) setChime(ms / 1000);
  // An open sound output can keep a laptop from going to sleep: closed again after the chime.
  if (!r) setTimeout(() => !rest && void audio?.suspend(), 3000);
  listeners.forEach((l) => l(rest));
  return rest;
}

// ---- Both ----

export const restTimer = {
  now: async () => (isNative ? fromPhone(await Rack.timer()) : rest),
  start: async (seconds: number, text: string) => (isNative ? fromPhone(await Rack.startTimer({ seconds, title: 'Rest', text })) : setRest({ until: Date.now() + seconds * 1000, total: seconds })),
  extend: async (seconds: number) => (isNative ? fromPhone(await Rack.extendTimer({ seconds })) : setRest(rest && { until: rest.until + seconds * 1000, total: rest.total + seconds })),
  skip: async () => {
    if (isNative) await Rack.skipTimer();
    else setRest(null);
  },
  /** Started, +30 s, skipped or over. Returns the cleanup. */
  listen(cb: (r: Rest | null) => void): () => void {
    if (!isNative) return listeners.add(cb), () => void listeners.delete(cb);
    const sub = Rack.addListener('timer', (t) => cb(fromPhone(t)));
    return () => void sub.then((h) => h.remove());
  },
};

/** §5.7 the screen stays on while a workout is open. Returns the cleanup. */
export function keepScreenOn(): () => void {
  if (isNative) {
    void Rack.keepAwake({ on: true }).catch(() => undefined);
    return () => void Rack.keepAwake({ on: false }).catch(() => undefined);
  }
  let lock: WakeLockSentinel | undefined;
  let stopped = false;
  // The browser lets go of it whenever the tab is hidden: ask again when it's back.
  const get = () => {
    if (document.visibilityState !== 'visible') return;
    void navigator.wakeLock?.request('screen').then(
      (l) => (stopped ? void l.release() : (lock = l)),
      () => undefined, // saving power: the screen may go dark
    );
  };
  get();
  document.addEventListener('visibilitychange', get);
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', get);
    void lock?.release();
  };
}
