// Is the Done button always at the same place, and always on the screen? Plays every session of both
// programmes set by set (warm-ups, heavy sets, supersets, bodyweight, bands, a set-up note, the
// safety question, "how many more" on the set screen) and measures it at several screen heights,
// with the Pixel's status and gesture bars, and with Android's font size at 1.3, 1.5 and 2.
// Run: npm run donecheck. Made-up data only. SHOTS="Pixel" also keeps a picture of every state in .cache/look.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { largeFont } from './large-font.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const server = await createServer({ root, logLevel: 'error', server: { port: 5299, strictPort: false } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();

/** Width, height, status bar, gesture bar, font size. */
const SCREENS = [
  { name: '412 × 915', w: 412, h: 915, top: 0, bottom: 0, font: 1 },
  { name: 'Pixel 9 with its bars', w: 412, h: 915, top: 52, bottom: 24, font: 1 },
  { name: 'low, 840 with bars', w: 412, h: 840, top: 52, bottom: 24, font: 1 },
  { name: 'narrow, 360 × 740', w: 360, h: 740, top: 24, bottom: 24, font: 1 },
  { name: 'font 1.3', w: 412, h: 915, top: 52, bottom: 24, font: 1.3 },
  { name: 'font 1.5', w: 412, h: 915, top: 52, bottom: 24, font: 1.5 },
  { name: 'font 2', w: 412, h: 915, top: 52, bottom: 24, font: 2 },
];

const seen = new Map(SCREENS.map((s) => [s.name, { places: new Set(), hidden: [], scroll: new Set(), wide: new Set(), small: new Set(), cut: new Set() }]));
let states = 0;
const endless = [];

try {
  await Promise.all(
    [['upper-a', 'full-c'], ['lower-a', 'lower-b'], ['upper-b', 'full-a', 'full-b']].map(async (names) => {
      const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, timezoneId: 'Europe/Berlin', locale: 'en-GB' });
      await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      page.on('pageerror', (e) => console.log(`error: ${e.message}`));
      await page.clock.setFixedTime(new Date('2026-12-02T18:00:00+01:00'));
      await page.goto(url);
      await page.waitForFunction(() => window.rackDemo);
      await page.evaluate(() => window.rackDemo.setup('2026-12-02'));
      // Twice: finding the weights on the first round, planned weights with "last time" on the second.
      for (let round = 0; round < 2; round++)
        for (const [n, t] of names.entries()) {
          await page.clock.setFixedTime(new Date(`2026-12-${String(3 + round * 8 + n * 2).padStart(2, '0')}T18:00:00+01:00`));
          await page.goto(url);
          await page.waitForFunction(() => window.rackDemo);
          await page.evaluate((t) => window.rackDemo.openSession(t), t);
          await page.evaluate((on) => window.rackDemo.notes(on ? 'Rack pin 7, safety bars on hole 4, bench on the third line.' : ''), round === 1);
          await page.goto(url);
          let over = false;
          for (let i = 0; i < 90; i++) {
            const done = page.getByRole('button', { name: /^Done/ });
            const skip = page.getByRole('button', { name: 'Skip rest' });
            await done.or(skip).or(page.getByText('That was the last set')).first().waitFor({ timeout: 8000 });
            const resting = await skip.count();
            if (!resting && !(await done.count())) {
              over = true;
              break;
            }
            states++;
            const kind = resting ? 'rest' : await page.locator('[data-kind]').first().getAttribute('data-kind');
            const pair = (await page.locator('[aria-current=step]').count()) > 0;
            const what = `${t} ${round + 1}, ${(await page.evaluate(() => document.querySelector('h1')?.textContent ?? 'rest'))} (${kind}${pair ? ', superset' : ''}${(await page.getByText('How many more').count()) ? ', question' : ''})`;
            for (const s of SCREENS) {
              await page.setViewportSize({ width: s.w, height: s.h });
              await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: s.top, bottom: s.bottom } });
              await largeFont(page, s.font);
              const m = await page.evaluate(
                async ({ resting, font }) => {
                  // Text that shrinks to fit does so a frame later.
                  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
                  const b = [...document.querySelectorAll('button')].find((x) => (resting ? x.textContent.trim() === 'Skip rest' : x.textContent.startsWith('Done')));
                  const r = b.getBoundingClientRect();
                  const at = document.elementFromPoint(r.left + r.width / 2, Math.min(innerHeight - 2, r.top + r.height / 2));
                  const box = document.querySelector('[data-scroll]');
                  const small = font > 1 ? [] : [...document.querySelectorAll('button')].filter((x) => {
                    const q = x.getBoundingClientRect();
                    const tap = x.classList.contains('tap') ? 8 : 0;
                    return q.width && (q.height + tap < 55.5 || q.width + tap < 42.5);
                  });
                  return {
                    top: Math.round(r.top),
                    bottom: Math.round(innerHeight - r.bottom),
                    height: Math.round(r.height),
                    shown: r.top >= 0 && r.bottom <= innerHeight && (at === b || b.contains(at)),
                    scroll: box ? box.scrollHeight - box.clientHeight : 0,
                    wide: document.documentElement.scrollWidth - innerWidth,
                    cut: [...document.querySelectorAll('button[aria-label$="Tap to type"]')].filter((x) => x.firstElementChild.getBoundingClientRect().width > x.clientWidth + 1).map((x) => x.textContent),
                    small: small.map((x) => `${x.getAttribute('aria-label') ?? x.textContent} ${Math.round(x.getBoundingClientRect().width)}×${Math.round(x.getBoundingClientRect().height)}`),
                  };
                },
                { resting: !!resting, font: s.font },
              );
              const r = seen.get(s.name);
              if (process.env.SHOTS && s.name.startsWith(process.env.SHOTS)) await page.screenshot({ path: `${root}.cache/look/${String(states).padStart(3, '0')} ${what.replace(/[^\w ,()-]/g, '')}.png` });
              if (!resting) r.places.add(`${m.bottom} px above the edge, ${m.height} px high`);
              if (!m.shown && !resting) r.hidden.push(what);
              if (m.scroll > 1) r.scroll.add(`${what}: ${Math.round(m.scroll)} px`);
              if (m.wide > 0) r.wide.add(`${what}: ${m.wide} px`);
              for (const x of m.small) r.small.add(x);
              for (const x of m.cut) r.cut.add(x);
            }
            await page.setViewportSize({ width: 412, height: 915 });
            await largeFont(page, 1);
            if (resting) await skip.click();
            else await done.click();
            await page.waitForTimeout(380);
          }
          if (!over) endless.push(`${t} ${round + 1}`);
          await page.getByRole('button', { name: 'Finish' }).last().click();
          await page.waitForTimeout(300);
        }
      await ctx.close();
    }),
  );
} finally {
  await browser.close();
  await server.close();
}

let bad = endless.length;
if (bad) console.log(`NEVER ENDS: ${endless.join(', ')}`);
console.log(`${states} states`);
for (const [name, r] of seen) {
  console.log(`\n${name}`);
  console.log(`  Done: ${[...r.places].join(' | ')}`);
  if (r.places.size > 1 || r.hidden.length) bad++;
  if (r.hidden.length) console.log(`  HIDDEN in ${r.hidden.length}: ${r.hidden.slice(0, 4).join('; ')}`);
  if (r.wide.size) (bad++, console.log(`  WIDER than the screen: ${[...r.wide].slice(0, 4).join('; ')}`));
  if (r.cut.size) (bad++, console.log(`  CUT OFF: ${[...r.cut].join('; ')}`));
  if (r.small.size) (bad++, console.log(`  UNDER 56 dp: ${[...r.small].join('; ')}`));
  console.log(`  the part above scrolls in ${r.scroll.size}${r.scroll.size ? `: ${[...r.scroll].sort((a, b) => parseInt(b.split(': ').at(-1)) - parseInt(a.split(': ').at(-1))).slice(0, process.env.ALL ? 99 : 6).join('; ')}` : ''}`);
}
if (bad) process.exitCode = 1;
