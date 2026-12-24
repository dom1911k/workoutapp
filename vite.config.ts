import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** The app icon (android/…/ic_launcher_foreground.xml), so Rack is easy to find among the tabs. */
const ICON =
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='18 18 72 72'><path fill='#ff5c1f' d='M18 18h72v72H18z'/><path fill='#111' d='M26 52h56v4H26zM34 37h7v34h-7zM43 42h5v24h-5zM60 42h5v24h-5zM67 37h7v34h-7z'/></svg>";

/** §11.1 the website may only talk to these addresses: itself, Google's sign-in and Drive, Open Food Facts. */
const ALLOWED = [
  "default-src 'none'",
  "script-src 'self' https://accounts.google.com/gsi/",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/",
  "font-src 'self' data:",
  "img-src 'self' data: blob:",
  "connect-src 'self' https://www.googleapis.com https://accounts.google.com https://world.openfoodfacts.org https://search.openfoodfacts.org",
  'frame-src https://accounts.google.com',
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const website: Plugin = {
  name: 'rack-website',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: ALLOWED }, injectTo: 'head-prepend' },
    { tag: 'meta', attrs: { name: 'robots', content: 'noindex' }, injectTo: 'head' },
    { tag: 'link', attrs: { rel: 'icon', href: `data:image/svg+xml,${encodeURIComponent(ICON)}` }, injectTo: 'head' },
  ],
  // src/sw.js, so the website opens without internet: it's told which files belong to this version.
  generateBundle(_options, bundle) {
    const files = Object.keys(bundle).filter((f) => f.startsWith('assets/')).sort();
    const main = Object.values(bundle).find((f) => f.type === 'chunk' && f.isEntry)!.fileName;
    const source = readFileSync(new URL('src/sw.js', import.meta.url), 'utf8')
      .replace('__FILES__', JSON.stringify(files.map((f) => `./${f}`)))
      .replace('__MAIN__', main)
      .replace('__BUILD__', createHash('sha256').update(files.join()).digest('hex').slice(0, 10));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
};

// `vite build` makes the phone app's files, `vite build --mode web` the website's.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === 'web' ? [website] : [])],
  // Relative asset paths so the bundle works from Capacitor's local server and from a folder of a website.
  base: './',
  build: { target: 'es2022', outDir: mode === 'web' ? 'dist-web' : 'dist' },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
}));
