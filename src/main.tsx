import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { demo } from './lib/demo';
import { laptop, website } from './lib/mode';
import { readSync } from './lib/sync';
import { useSystemTheme } from './lib/theme';
import { SignInScreen } from './screens/SignInScreen';

// The screenshot tool's made-up data (scripts/screens.mjs). Never loaded on the phone.
if (demo) void Promise.all([import('./lib/demoSeed'), import('./lib/sync')]).then(([m, s]) => Object.assign(window, { rackDemo: { ...m, showSync: s.showSync } }));
if (laptop) document.documentElement.classList.add('laptop');
// §11.1 the website opens without internet too (src/sw.js). If the browser doesn't want to, it needs the internet as before.
if (website && import.meta.env.MODE === 'web') void navigator.serviceWorker?.register('./sw.js').catch(() => undefined);

/** §11.1 the website shows nothing, and Rack writes nothing, until the phone's data is here. */
function Website() {
  const [ready, setReady] = useState<boolean>();
  useSystemTheme();
  useEffect(() => void readSync().then(setReady), []);
  if (ready === undefined) return null;
  return ready ? <App /> : <SignInScreen onReady={() => setReady(true)} />;
}

createRoot(document.getElementById('root')!).render(<StrictMode>{website ? <Website /> : <App />}</StrictMode>);
