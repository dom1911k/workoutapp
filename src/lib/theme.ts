import { useEffect } from 'react';
import { App as CapApp } from '@capacitor/app';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { isNative, Rack } from './native';

let dark = false;
let green = false;
/** The clock and icons at the top of the phone: light on a dark page and on the green, dark otherwise. */
const bars = () => {
  if (isNative) void SystemBars.setStyle({ style: dark || green ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined);
};

/** Before, during and after a workout the page is dark green, also in light mode. */
export function useGreenBars(on: boolean) {
  useEffect(() => {
    green = on;
    bars();
  }, [on]);
}

/**
 * Light or dark, following the phone. The browser's own signal is used when it works; on
 * the phone Android is also asked directly, whenever the app comes back to the front.
 */
export function useSystemTheme() {
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const set = (d: boolean) => {
      dark = d;
      document.documentElement.classList.toggle('dark', d);
      bars();
    };
    const check = () => {
      if (isNative) void Rack.systemDark().then((r) => set(r.dark)).catch(() => set(mq.matches));
      else set(mq.matches);
    };
    check();
    mq.addEventListener('change', check);
    const sub = CapApp.addListener('resume', check);
    return () => {
      mq.removeEventListener('change', check);
      void sub.then((s) => s.remove());
    };
  }, []);
}
