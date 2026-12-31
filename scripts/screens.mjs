// Screenshots at Pixel 9 size (412 × 915), light and dark, with made-up data: every screen of the
// app. Written to .cache/screens/ (never committed). Run: npm run screens
// FONT=1.3 takes them with Android's large system font (into .cache/screens-1.3).
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { largeFont } from './large-font.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = fileURLToPath(new URL('..', import.meta.url));
const FONT = Number(process.env.FONT ?? 1);
const out = `${root}.cache/screens${FONT === 1 ? '' : `-${FONT}`}`;
mkdirSync(out, { recursive: true });

const server = await createServer({ root, logLevel: 'error', server: { port: 5199, strictPort: false } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
// A button that isn't there shows after 12 s, not 30.
const newContext = browser.newContext.bind(browser);
browser.newContext = async (o) => {
  const c = await newContext(o);
  c.setDefaultTimeout(12_000);
  return c;
};
const scale = Number(process.env.SCALE ?? 2);
/** ONLY=4 or ONLY=B takes just those screens (faster while working on them); ONLY=taps only counts taps. */
const ONLY = process.env.ONLY;
/** SCHEME=light takes only the light ones, in half the time. */
const SCHEMES = process.env.SCHEME ? [process.env.SCHEME] : ['light', 'dark'];

/** Pixel 9 in Germany: the clock and the time zone are set per screenshot, so Today shows a fixed time of day. */
const CTX = { viewport: { width: 412, height: 915 }, deviceScaleFactor: scale, timezoneId: 'Europe/Berlin', locale: 'en-GB' };
const at = (day, time) => new Date(`${day}T${time}:00+01:00`);

// Part B: what Claude's answer looks like when copied from the Claude app (text around a ```json block).
const fence = (o) => `Here’s my estimate. Portions are judged from the plate.\n\n\`\`\`json\n${JSON.stringify(o, null, 2)}\n\`\`\`\n\nCheck the rice: big portions are easy to underestimate.`;
const item = (name, name_de, prep, grams, given, k, p, c, f) => ({ name, name_de, prep, grams, amount_given: given, kcal_100g: k, protein_100g: p, carbs_100g: c, fat_100g: f });
const CLAUDE_DESCRIBED = fence({ items: [item('cooked rice', 'Reis', 'cooked', 200, true, 130, 2.7, 28, 0.3), item('salmon fillet', 'Lachs', 'cooked', 150, true, 206, 22, 0, 13), item('cucumber', 'Gurke', 'raw', 80, false, 12, 0.6, 1.8, 0.2)], saved_meal: '' });
const CLAUDE_PHOTO = fence({ items: [item('beef bulgogi', 'Rindfleisch', 'cooked', 160, false, 215, 24, 6, 10), item('cooked rice', 'Reis', 'cooked', 220, false, 130, 2.7, 28, 0.3), item('kimchi', 'Kimchi', 'none', 60, false, 23, 1.6, 3.2, 0.5), item('sesame oil', 'Sesamöl', 'none', 8, false, 884, 0, 0, 100)], saved_meal: 'Korean beef and rice' });
const CLAUDE_LABEL = fence({ readable: true, name: 'Rice crackers, soy sauce', unit: 'g', kcal: 382, protein: 6.8, carbs: 84.1, fat: 1.9, pack_g: 120, basis: 'per pack of 120 g, converted', note: 'The pack weight is from the front of the pack.' });
const order = [];

/** Screens with more than one apricot button: the look allows one, the next thing to do (§10.6). */
const loud = new Map();
async function check(page, name) {
  if (FONT !== 1) await largeFont(page, FONT);
  const { apricot, wide } = await page.evaluate(() => {
    const top = [...document.querySelectorAll('[role=dialog]')].pop() ?? document.body;
    const seen = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const probe = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'color:var(--color-accent)' }));
    const rgb = getComputedStyle(probe).color;
    probe.remove();
    return {
      apricot: [...top.querySelectorAll('button')].filter((b) => seen(b) && getComputedStyle(b).backgroundColor === rgb).map((b) => b.innerText.replace(/\s+/g, ' ')),
      wide: document.documentElement.scrollWidth - innerWidth,
    };
  });
  if (apricot.length > 1) loud.set(name, `${apricot.length} apricot buttons: ${apricot.join(' / ')}`);
  if (wide > 0) loud.set(`${name} (width)`, `${wide} px wider than the screen`);
}
async function shots(page, name, scheme, max = 4) {
  // Not while it's still loading.
  await page.waitForFunction(() => !document.querySelector('.skeleton'));
  await page.waitForTimeout(450);
  await check(page, name);
  // Long screens: one shot per screenful, as you'd see them while scrolling.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const n = Math.min(max, 1 + Math.max(0, Math.ceil((height - 915) / 760)));
  for (let i = 0; i < n; i++) {
    await page.evaluate((y) => window.scrollTo(0, y), i * 760);
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${out}/app-${name}${n > 1 ? `-${i + 1}` : ''}-${scheme}.png` });
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  if (!order.includes(name)) order.push(name);
}
/** The + of the tab bar (on the laptop: "Add" in the menu), then Food: the sheet for this time of day. */
const addFood = async (page) => {
  await page.getByRole('navigation').getByRole('button', { name: /^Add( something)?$/ }).click();
  await page.getByRole('button', { name: 'Food', exact: true }).click();
  await page.waitForTimeout(300);
};
const tap = async (page, name, role = 'button') => {
  await page.getByRole(role, { name, exact: false }).first().click();
  await page.waitForTimeout(300);
};

/** The same inside the open sheet: the screen behind it can have a button of that name too. */
const inSheet = async (page, name, role = 'button') => {
  await page.locator('[role=dialog]').last().getByRole(role, { name }).first().click();
  await page.waitForTimeout(300);
};
/** One-time row that isn't part of any action (the suggested plan after the Re-entry): opened and answered. */
const planOk = async (page) => {
  await page.waitForTimeout(300);
  const row = page.getByRole('button', { name: /^Your plan/ });
  if (!(await row.count())) return;
  await row.first().click();
  await page.waitForTimeout(300);
  await tap(page, 'Looks good');
  await page.evaluate(() => window.scrollTo(0, 0));
};

// Made-up history: back after a long break on Wed 2 December, Re-entry of 3 weeks, today is Thu 17 December.
const DAYS = [
  ['2026-12-02', 'upper-a'], ['2026-12-03', 'lower-a'], ['2026-12-05', 'upper-b'], ['2026-12-07', 'lower-b'],
  ['2026-12-08', 'upper-a'], ['2026-12-10', 'lower-a'], ['2026-12-11', 'upper-b'], ['2026-12-14', 'lower-b'],
  ['2026-12-15', 'upper-a'], ['2026-12-16', 'lower-a'],
];
const WEIGHTS = [['2026-12-02', 86.4], ['2026-12-03', 86.9], ['2026-12-04', 86.1], ['2026-12-05', 86.3], ['2026-12-07', 85.8], ['2026-12-08', 86.2], ['2026-12-09', 85.9], ['2026-12-10', 85.6], ['2026-12-11', 86.0], ['2026-12-12', 85.4], ['2026-12-14', 85.7], ['2026-12-15', 85.3], ['2026-12-16', 85.5]];

async function seed(page) {
  await page.clock.setFixedTime(at('2026-12-02', '07:30'));
  await page.goto(url);
  await page.waitForFunction(() => window.rackDemo);
  await page.evaluate(() => window.rackDemo.setup('2026-12-02'));
  for (const [d, kg] of WEIGHTS) await page.evaluate(([d, kg]) => window.rackDemo.weigh(d, kg), [d, kg]);
  for (let i = 2; i <= 16; i++) {
    const d = `2026-12-${String(i).padStart(2, '0')}`;
    const opts = { lunch: ['wrap', 'rough', 'wrap', 'skipped'][i % 4], snack: i % 3 === 0, dinner: d !== '2026-12-16' };
    await page.evaluate(([d, o]) => window.rackDemo.food(d, o), [d, opts]);
  }
  for (const [d, t] of DAYS) {
    await page.clock.setFixedTime(at(d, '18:40'));
    await page.evaluate((t) => window.rackDemo.session(t), t);
  }
  // Stage 2: food database, scanned packs, a pot, Cut, and each day's targets.
  await page.evaluate(() => window.rackDemo.eatSetup('2026-12-02', '2026-12-16'));
}

/** Stage 5: 11 weeks since the return, for looking back. */
async function seed5(page) {
  await page.clock.setFixedTime(at('2026-10-05', '07:30'));
  await page.goto(url);
  await page.waitForFunction(() => window.rackDemo);
  await page.evaluate(() => window.rackDemo.setup('2026-10-05'));
  const day = (d) => new Date(Date.UTC(2026, 9, 5 + d)).toISOString().slice(0, 10);
  const away = (d) => d >= '2026-11-23' && d < '2026-11-30';
  // Weight: down about 0.35 kg a week from the Cut on, with a day-to-day wobble.
  for (let k = 0; k < 77; k++) {
    const d = day(k);
    if (away(d) || k % 7 === 5) continue;
    const kg = 88.6 - Math.max(0, k - 21) * 0.055 - Math.min(k, 21) * 0.01 + [0.3, -0.2, 0.1, -0.3, 0.4, -0.1][k % 6];
    await page.evaluate(([d, kg]) => window.rackDemo.weigh(d, kg), [d, Math.round(kg * 10) / 10]);
  }
  await page.evaluate(() => window.rackDemo.cut('2026-10-26'));
  const queue = await page.evaluate(() => window.rackDemo.queue());
  let q = 0;
  for (let k = 0; k < 77; k++) {
    const d = day(k);
    const wd = k % 7; // 0 = Monday
    if (away(d)) continue;
    // Mon, Tue, Thu, Fri; the week of 14 Dec only Tuesday.
    if (d >= '2026-12-14' ? d !== '2026-12-15' : ![0, 1, 3, 4].includes(wd)) continue;
    await page.clock.setFixedTime(at(d, '18:40'));
    await page.evaluate((t) => window.rackDemo.session(t), queue[q++ % queue.length]);
  }
  for (let k = 49; k < 77; k++) {
    const d = day(k);
    if (away(d)) continue;
    await page.evaluate(([d, o]) => window.rackDemo.food(d, o), [d, { lunch: ['wrap', 'rough', 'wrap', 'skipped'][k % 4], snack: k % 3 === 0, dinner: true }]);
  }
  await page.clock.setFixedTime(at('2026-11-23', '08:00'));
  await page.evaluate(() => window.rackDemo.vacation('2026-11-23', '2026-11-30'));
  await page.clock.setFixedTime(at('2026-11-30', '08:00'));
  await page.evaluate(() => window.rackDemo.back('2026-11-30'));
  await page.evaluate(() => window.rackDemo.eatSetup('2026-10-05', '2026-12-20'));
  await page.evaluate(() => window.rackDemo.lookBack());
}

/** Closes every open sheet. */
const closeSheets = async (page) => {
  for (let i = 0; i < 4 && (await page.getByRole('button', { name: 'Close' }).count()); i++) {
    await page.getByRole('button', { name: 'Close' }).last().click();
    await page.waitForTimeout(250);
  }
};

try {
  await Promise.all(
    (ONLY && ONLY !== '1' ? [] : SCHEMES).map(async (scheme) => {
      // Quick start, on a fresh phone.
      {
        const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
        await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
        const page = await ctx.newPage();
        page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
      page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
        await page.clock.setFixedTime(at('2026-12-02', '07:30'));
        await page.goto(url);
        await page.waitForSelector('h1');
        await shots(page, 'quick-start-welcome', scheme);
        await tap(page, 'Start fresh');
        await shots(page, 'quick-start-you', scheme, 1);
        await tap(page, 'Next');
        await shots(page, 'quick-start-gym', scheme);
        await tap(page, 'Next');
        await shots(page, 'quick-start-training', scheme, 2);
        await tap(page, 'Next');
        await tap(page, 'Yes');
        await page.getByRole('button', { name: 'Shoulder' }).click();
        await shots(page, 'quick-start-pain', scheme, 2);
        await ctx.close();
      }

      // Three days well under: the too-little card. And Food data before the database is imported.
      {
        const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
        await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
        const page = await ctx.newPage();
        page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
      page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
        await page.clock.setFixedTime(at('2026-12-13', '07:30'));
        await page.goto(url);
        await page.waitForFunction(() => window.rackDemo);
        await page.evaluate(() => window.rackDemo.setup('2026-12-02'));
        for (const [d, kg] of WEIGHTS) await page.evaluate(([d, kg]) => window.rackDemo.weigh(d, kg), [d, kg]);
        for (const d of ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16']) await page.evaluate((d) => window.rackDemo.food(d, { lunch: 'skipped', dinner: true }), d);
        await page.evaluate(() => window.rackDemo.eatSetup('2026-12-13', '2026-12-16'));
        await page.clock.setFixedTime(at('2026-12-17', '12:10'));
        await page.goto(url);
        await page.waitForSelector('main h1');
        await shots(page, 'today-too-little', scheme, 1);
        // The same day, late: the snack in the card, the open workout as a row, the rest in one line.
        await page.evaluate(() => window.rackDemo.food('2026-12-17', { lunch: 'skipped', dinner: true }));
        await page.clock.setFixedTime(at('2026-12-17', '22:15'));
        await page.goto(url);
        await page.waitForSelector('main h1');
        await shots(page, 'today-done-low', scheme, 1);
        await tap(page, /later/i);
        await shots(page, 'today-done-low-open', scheme, 1);
        // The same evening with a food I eat anyway: it's named in the sentence on Eat and on the snack button.
        await page.evaluate(() => window.rackDemo.skyr('2026-12-13', '2026-12-15'));
        await page.goto(url);
        await page.waitForSelector('main h1');
        await shots(page, 'today-top-up', scheme, 1);
        await tap(page, /^Eat$/);
        await shots(page, 'eat-top-up', scheme, 1);
        await page.getByRole('button', { name: /^Log 200 g skyr/ }).click();
        await page.getByText('200 g skyr logged.').waitFor();
        await shots(page, 'eat-top-up-logged', scheme, 1);
        await ctx.close();
      }

      const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
      await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
      const page = await ctx.newPage();
      page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
      await seed(page);

      // Thursday morning: yesterday's dinner is missing, weigh-in, usual breakfast.
      await page.clock.setFixedTime(at('2026-12-17', '07:40'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await shots(page, 'today-morning', scheme, 2);
      // Stage 3: the suggested plan after the Re-entry is shown once; "Looks good" puts it away.
      await planOk(page);
      await page.getByRole('button', { name: 'More weight' }).click();
      await page.getByRole('button', { name: 'Less weight' }).click();
      await page.getByRole('button', { name: 'Less weight' }).click();
      await page.getByRole('button', { name: 'Save', exact: true }).first().click();
      await page.waitForTimeout(300);
      await tap(page, 'Ate it');
      if (await page.getByRole('button', { name: 'Skipped', exact: true }).count()) await tap(page, 'Skipped');
      await page.waitForTimeout(4500);

      // Lunchtime: lunch with its target and a scan button; tonight's dinner planned at noon.
      await page.clock.setFixedTime(at('2026-12-17', '12:40'));
      await page.evaluate(() => window.rackDemo.plan('2026-12-17', 'dinner', 'Korean beef and rice'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await shots(page, 'today-midday', scheme, 1);
      await tap(page, /^Eat$/);
      await shots(page, 'eat-midday', scheme, 2);
      // Search: rice raw and cooked, side by side.
      await addFood(page);
      await tap(page, 'Search food');
      await page.getByPlaceholder('Reis, Skyr').fill('Reis');
      await shots(page, 'eat-search', scheme, 1);
      await page.getByRole('button', { name: /Reis poliert, roh/ }).first().click();
      await page.waitForTimeout(300);
      await page.locator('[role=dialog] input').last().fill('90');
      await shots(page, 'eat-amount', scheme, 1);
      await closeSheets(page);
      // A pack scanned before: last time's amount first.
      await addFood(page);
      await inSheet(page, 'Scan a pack');
      await shots(page, 'eat-scan', scheme, 1);
      await closeSheets(page);
      // A barcode Open Food Facts doesn't know: read the label next.
      await page.route(/openfoodfacts\.org/, (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ status: 'failure', result: { id: 'product_not_found' } }) }));
      await page.evaluate(() => (window.rackDemoScan = '4006381333931'));
      await addFood(page);
      await inSheet(page, 'Scan a pack');
      await shots(page, 'eat-label', scheme, 1);
      await closeSheets(page);
      await page.evaluate(() => delete window.rackDemoScan);
      // A pot for three: the usual share first.
      await addFood(page);
      await page.getByRole('button', { name: /^Log Tofu stir-fry/ }).first().click();
      await shots(page, 'eat-pot', scheme, 1);
      await closeSheets(page);

      // Late afternoon, before training: the session first, a snack hint, then the next meal.
      await page.clock.setFixedTime(at('2026-12-17', '13:05'));
      await page.evaluate(() => window.rackDemo.food('2026-12-17', { breakfast: false, lunch: 'wrap' }));
      await page.clock.setFixedTime(at('2026-12-17', '17:35'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await shots(page, 'today-before-training', scheme, 2);
      await tap(page, /^Train$/);
      await shots(page, 'train', scheme, 3);
      await tap(page, 'Get ready');
      await shots(page, 'start', scheme, 2);
      await tap(page, 'Change');
      await shots(page, 'start-check-in', scheme, 1);
      await tap(page, 'Start Upper B');
      await shots(page, 'workout-warm-up', scheme, 1);
      // Warm-ups, then the first work set.
      for (let i = 0; i < 8 && (await page.locator('[data-kind=warmup]').count()); i++) {
        await page.getByRole('button', { name: /^Done/ }).click();
        await page.waitForTimeout(250);
      }
      await page.clock.setFixedTime(at('2026-12-17', '17:48'));
      await shots(page, 'workout-set', scheme, 1);
      // Through the sets until the rest that asks "How many more could you have done?".
      for (let i = 0; i < 12; i++) {
        if (await page.getByRole('button', { name: 'Skip rest' }).count()) {
          if (await page.getByRole('radiogroup', { name: 'How many more could you have done?' }).count()) break;
          await tap(page, 'Skip rest');
        } else await page.getByRole('button', { name: /^Done/ }).click();
        await page.waitForTimeout(250);
      }
      await shots(page, 'workout-rest', scheme, 1);
      await tap(page, '4', 'radio');
      // Jump the clock between sets, never during a rest: an overdue rest ends by itself.
      if (await page.getByRole('button', { name: 'Skip rest' }).count()) await tap(page, 'Skip rest');
      await page.clock.setFixedTime(at('2026-12-17', '18:14'));
      // On to the superset.
      for (let i = 0; i < 30; i++) {
        if ((await page.locator('[aria-current=step]').count()) && (await page.locator('[data-kind=work]').count())) break;
        if (await page.getByRole('button', { name: 'Skip rest' }).count()) await tap(page, 'Skip rest');
        else await page.getByRole('button', { name: /^Done/ }).click();
        await page.waitForTimeout(200);
      }
      await shots(page, 'workout-superset', scheme, 1);
      await tap(page, 'Pain');
      await shots(page, 'workout-pain', scheme, 1);
      await closeSheets(page);
      await tap(page, 'More');
      await shots(page, 'workout-more', scheme, 1);
      await closeSheets(page);
      await tap(page, 'Finish');
      await shots(page, 'end', scheme, 2);
      await tap(page, 'Back to today');

      // Evening: dinner and the day so far.
      await page.clock.setFixedTime(at('2026-12-17', '19:50'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await shots(page, 'today-evening', scheme, 1);
      await tap(page, /^Eat$/);
      await shots(page, 'eat', scheme, 2);
      await addFood(page);
      await shots(page, 'eat-add-my-meals', scheme, 1);
      await tap(page, 'Rough guess');
      await shots(page, 'eat-add-rough-guess', scheme, 1);
      await page.getByRole('button', { name: /~650/ }).nth(1).click();
      await page.waitForTimeout(300);
      await page.getByRole('button', { name: 'Normal plate, medium protein' }).first().click();
      await shots(page, 'eat-entry', scheme, 1);
      await closeSheets(page);
      await tap(page, 'Add something');
      await shots(page, 'plus', scheme, 1);
      await tap(page, 'Hike or bike');
      await shots(page, 'plus-hike', scheme, 1);
      await closeSheets(page);

      // Late, everything logged.
      await page.clock.setFixedTime(at('2026-12-17', '21:40'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await shots(page, 'today-late', scheme, 2);
      await ctx.close();
    }),
  );

  // The other pages, the review and the phases, from the end of the same day on.
  await Promise.all(
    (ONLY && ONLY !== '2' ? [] : SCHEMES).map(async (scheme) => {
      const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
      await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
      const page = await ctx.newPage();
      page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
      await seed(page);
      await page.evaluate(async () => (await window.rackDemo.weigh('2026-12-17', 85.4), await window.rackDemo.food('2026-12-17', { lunch: 'wrap', dinner: true })));
      await page.clock.setFixedTime(at('2026-12-17', '18:40'));
      await page.evaluate(() => window.rackDemo.session('upper-b'));
      await page.clock.setFixedTime(at('2026-12-17', '21:40'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await planOk(page);

      for (const [name, steps, max] of [
        ['progress', [/^Progress$/], 2],
        ['progress-lift', [/^Progress$/, /^Bench press/], 2],
        ['progress-range', [/^Progress$/, /^This phase/], 1],
        ['progress-more', [/^Progress$/, /^More/], 3],
        ['weight', [/^Progress$/, /^More/, /^Weigh-ins/], 2],
        ['history', [/^Train$/, /^History/], 2],
        ['session', [/^Train$/, /^History/, /Lower A/], 2],
        ['exercises', [/^Train$/, /^Exercises/], 1],
        ['exercise', [/^Train$/, /^Exercises/, /^Bench press$/], 2],
        ['records', [/^Settings$/, /^Earlier records/], 1],
        ['record-sheet', [/^Settings$/, /^Earlier records/, /^120 × 5/], 1],
        ['log-past', [/^Train$/, /^History/, /^Log a past session/], 1],
        ['training-settings', [/^Train$/, /^Programme/], 2],
        ['settings', [/^Settings$/], 2],
        ['updates', [/^Settings$/, /^App updates/], 1],
        ['gym', [/^Settings$/, /^Gyms/, /^Home/], 3],
        ['your-day', [/^Settings$/, /^Your day/], 2],
        ['your-day-meal', [/^Settings$/, /^Your day/, /^Lunch/], 1],
        ['my-meals', [/^Settings$/, /^My meals/], 2],
        ['meal', [/^Settings$/, /^My meals/, /^Oats with skyr/], 1],
        ['food-week', [/^Eat$/, /^This week/], 2],
        ['targets', [/^Settings$/, /^Targets/], 3],
        ['food-data', [/^Settings$/, /^Food data/], 2],
        ['meal-pot', [/^Settings$/, /^My meals/, /^Tofu stir-fry/], 2],
        ['meal-template', [/^Settings$/, /^My meals/, /^Kimchi tuna rice/], 2],
      ]) {
        await page.goto(url);
        await page.waitForSelector('main h1');
        for (const label of steps) await tap(page, label);
        await shots(page, name, scheme, max);
      }

      // Filling in a template: type the grams, the numbers follow.
      await page.getByRole('button', { name: /^Rice/ }).first().click();
      await page.locator('[role=dialog] input').first().fill('180');
      await shots(page, 'meal-item', scheme, 1);
      await closeSheets(page);

      // Saturday lunchtime: a rest day.
      await page.clock.setFixedTime(at('2026-12-19', '12:40'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await shots(page, 'today-rest-day', scheme, 1);

      // ---- Stage 3 ----
      // Sunday, breakfast logged: the weekly review on top, then the review itself.
      await page.clock.setFixedTime(at('2026-12-20', '12:30'));
      await page.evaluate(() => window.rackDemo.food('2026-12-20', { dinner: false }));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await shots(page, 'today-review', scheme, 1);
      await tap(page, 'Look at the week');
      await page.waitForTimeout(700);
      await shots(page, 'review', scheme, 4);

      for (const [name, steps, max] of [
        ['phase', [/^Settings$/, /^Phase/], 3],
        ['goals', [/^Settings$/, /^Goals/], 2],
        ['review-settings', [/^Settings$/, /^Weekly review/], 1],
        ['targets-phase', [/^Settings$/, /^Targets/], 3],
      ]) {
        await page.goto(url);
        await page.waitForSelector('main h1');
        for (const label of steps) await tap(page, label);
        await shots(page, name, scheme, max);
      }
      // One goal, from the Goals page that's open.
      await page.goto(url);
      await page.waitForSelector('main h1');
      await tap(page, /^Settings$/);
      await tap(page, /^Goals/);
      await page.locator('main button').filter({ hasText: /Main, Push/ }).first().click();
      await page.waitForTimeout(300);
      await shots(page, 'goal', scheme, 2);
      // Changing phase, and a pause, from the Phase page.
      await page.goto(url);
      await page.waitForSelector('main h1');
      await tap(page, /^Settings$/);
      await tap(page, /^Phase/);
      await tap(page, 'Change phase');
      await shots(page, 'phase-change', scheme, 1);
      await closeSheets(page);
      await tap(page, /^Pause$/);
      await shots(page, 'phase-pause', scheme, 1);
      await closeSheets(page);

      // Tuesday: the Re-entry ends with this week. On to the Cut.
      await page.clock.setFixedTime(at('2026-12-22', '07:40'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await tap(page, /^The Re-entry ends/);
      await shots(page, 'today-phase-end', scheme, 1);
      // Breakfast is in, so the Cut starts tomorrow: Today and the Phase page say so.
      await page.evaluate(() => window.rackDemo.meal('2026-12-22', 'breakfast', 'Oats with skyr', 520, 29));
      await tap(page, /^On to/);
      await page.waitForTimeout(400);
      await shots(page, 'today-phase-booked', scheme, 1);
      await page.waitForTimeout(5200);
      await tap(page, /^Settings$/);
      await tap(page, /^Phase/);
      await shots(page, 'phase-booked', scheme, 1);

      // Away from Wednesday to the 30th: Today on a pause, then back home.
      await page.evaluate(() => window.rackDemo.vacation('2026-12-23', '2026-12-30'));
      await page.clock.setFixedTime(at('2026-12-26', '12:40'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await shots(page, 'today-paused', scheme, 1);
      await page.clock.setFixedTime(at('2026-12-30', '08:10'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await shots(page, 'today-back-home', scheme, 1);
      await tap(page, /I’m back/);
      await page.waitForTimeout(400);
      await shots(page, 'welcome', scheme, 1);
      await ctx.close();
    }),
  );

  // Stage 3: a Cut from the start, with its expected band on the weight chart; then 6 days of nothing.
  await Promise.all(
    (ONLY && ONLY !== '3' ? [] : SCHEMES).map(async (scheme) => {
      const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
      await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
      const page = await ctx.newPage();
      page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
      await page.clock.setFixedTime(at('2026-12-02', '07:30'));
      await page.goto(url);
      await page.waitForFunction(() => window.rackDemo);
      await page.evaluate(() => window.rackDemo.setup('2026-12-02'));
      await page.evaluate(() => window.rackDemo.cut('2026-12-02'));
      for (const [d, kg] of WEIGHTS) await page.evaluate(([d, kg]) => window.rackDemo.weigh(d, kg), [d, kg]);
      for (let i = 2; i <= 16; i++) await page.evaluate((d) => window.rackDemo.food(d, { lunch: 'wrap', dinner: true }), `2026-12-${String(i).padStart(2, '0')}`);
      await page.clock.setFixedTime(at('2026-12-17', '09:00'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await tap(page, /^Progress$/);
      await shots(page, 'progress-cut', scheme, 1);
      await page.clock.setFixedTime(at('2026-12-23', '09:00'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await shots(page, 'today-gap', scheme, 1);
      await tap(page, /^Away$/);
      await page.waitForTimeout(400);
      await shots(page, 'today-after-gap', scheme, 1);
      await ctx.close();
    }),
  );

  // ---- Stage 4: the AI helper (demo answers, no network) ----
  await Promise.all(
    (ONLY && ONLY !== '4' ? [] : SCHEMES).map(async (scheme) => {
      const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
      await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
      const page = await ctx.newPage();
      page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
      await seed(page);
      await page.evaluate(() => window.rackDemo.weighed('2026-12-16'));
      await page.clock.setFixedTime(at('2026-12-17', '12:40'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await planOk(page);
      // The + sheet with a key: Describe and Photo next to Scan and Search.
      await tap(page, /^Eat$/);
      await addFood(page);
      await shots(page, 'ai-add', scheme, 1);
      await tap(page, /^Describe$/);
      await page.locator('[role=dialog] textarea').fill('200 g cooked rice, 150 g salmon, 10 g butter, some cucumber');
      await shots(page, 'ai-describe', scheme, 1);
      await tap(page, /Make the list/);
      await page.waitForTimeout(900);
      await shots(page, 'ai-describe-list', scheme, 1);
      await page.locator('[role=dialog]').evaluate((d) => d.scrollTo(0, d.scrollHeight));
      await page.screenshot({ path: `${out}/app-ai-describe-list-2-${scheme}.png` });
      await tap(page, /^Log it$/);
      await page.waitForTimeout(400);
      // Photo first: the photo, the two hints, the estimate.
      await addFood(page);
      await tap(page, /Change the meal$/);
      await inSheet(page, 'Dinner', 'radio');
      await page.locator('[role=dialog]').getByRole('radio', { name: 'Eaten', exact: true }).click();
      await tap(page, /^Photo$/);
      await page.waitForTimeout(500);
      await shots(page, 'ai-photo', scheme, 1);
      await tap(page, /^Estimate$/);
      await page.waitForTimeout(1200);
      await shots(page, 'ai-photo-list', scheme, 1);
      await closeSheets(page);
      await shots(page, 'ai-eat', scheme, 2);
      await tap(page, /^Today$/);
      await shots(page, 'ai-today', scheme, 1);
      // Settings → AI helper, after these requests; the comparison test.
      await tap(page, /^Settings$/);
      await tap(page, /^AI helper/);
      await shots(page, 'ai-settings', scheme, 2);
      await tap(page, /^Comparison test/);
      await shots(page, 'ai-compare', scheme, 1);
      await page.locator('main button').filter({ hasText: /Salmon rice, weighed/ }).first().click();
      await page.waitForTimeout(1500);
      await shots(page, 'ai-compare-done', scheme, 1);
      // A label the phone can't read: the AI reads the photo.
      await page.route(/openfoodfacts\.org/, (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ status: 'failure', result: { id: 'product_not_found' } }) }));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await page.evaluate(() => (window.rackDemoScan = '4006381333931'));
      await tap(page, /^Eat$/);
      await addFood(page);
      await inSheet(page, 'Scan a pack');
      await page.waitForTimeout(500);
      await tap(page, /^Read the label$/);
      await page.waitForTimeout(900);
      await shots(page, 'ai-label', scheme, 1);
      await closeSheets(page);
      // Without a key: no AI buttons; the settings page says how to add one.
      await page.evaluate(() => localStorage.setItem('rack.demoKey', '0'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await tap(page, /^Settings$/);
      await tap(page, /^AI helper/);
      await shots(page, 'ai-settings-no-key', scheme, 1);
      await page.evaluate(() => localStorage.setItem('rack.demoKey', '1'));
      // Vacation with camera: a photo per meal, the day as a range.
      await page.evaluate(() => window.rackDemo.vacation('2026-12-23', '2026-12-30', 'camera'));
      await page.clock.setFixedTime(at('2026-12-26', '13:20'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await shots(page, 'ai-today-camera', scheme, 1);
      await tap(page, /^Photo$/);
      await page.waitForTimeout(400);
      await tap(page, /^Estimate$/);
      await page.waitForTimeout(1200);
      await tap(page, /^Log it$/);
      await page.waitForTimeout(400);
      await page.clock.setFixedTime(at('2026-12-26', '19:40'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await tap(page, /^Photo$/);
      await page.waitForTimeout(400);
      await tap(page, /^Estimate$/);
      await page.waitForTimeout(1200);
      await tap(page, /^Log it$/);
      await page.waitForTimeout(4500);
      await shots(page, 'ai-today-range', scheme, 1);
      await ctx.close();
    }),
  );

  // ---- Part B: Ask in the Claude app, without a key (the answer is pasted back) ----
  await Promise.all(
    (ONLY && ONLY !== 'B' ? [] : SCHEMES).map(async (scheme) => {
      const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
      await ctx.addInitScript(() => (localStorage.setItem('rack.demo', '1'), localStorage.setItem('rack.demoKey', '0')));
      const page = await ctx.newPage();
      page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
      await seed(page);
      await page.evaluate(() => window.rackDemo.weighed('2026-12-16'));
      await page.clock.setFixedTime(at('2026-12-17', '19:40'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await planOk(page);
      const clip = (text) => page.evaluate((t) => (window.rackDemoClip = t), text);
      // Describe it, no key: "Ask in the Claude app" is the one way.
      await tap(page, /^Eat$/);
      await addFood(page);
      await shots(page, 'claude-add', scheme, 1);
      await tap(page, /^Describe$/);
      await page.locator('[role=dialog] textarea').fill('200 g cooked rice, 150 g salmon, some cucumber');
      await shots(page, 'claude-describe', scheme, 1);
      await tap(page, /^Ask in the Claude app$/);
      await shots(page, 'claude-wait', scheme, 1);
      // The request pasted back by mistake, then something that isn't the answer, then the answer.
      await clip(await page.evaluate(() => window.rackDemoSent?.text ?? ''));
      await tap(page, /^Paste Claude’s answer$/);
      await shots(page, 'claude-still-request', scheme, 1);
      await clip('Sorry, I can’t see a photo in this chat.');
      await tap(page, /^Paste Claude’s answer$/);
      await shots(page, 'claude-not-answer', scheme, 1);
      await clip(CLAUDE_DESCRIBED);
      await tap(page, /^Paste Claude’s answer$/);
      await page.waitForTimeout(500);
      await shots(page, 'claude-describe-list', scheme, 1);
      await tap(page, /^Log it$/);
      await page.waitForTimeout(4500);
      // A meal photo: the hints, then Claude.
      await addFood(page);
      await tap(page, /^Photo$/);
      await page.waitForTimeout(500);
      await shots(page, 'claude-photo', scheme, 1);
      await tap(page, /^Ask in the Claude app$/);
      await clip(CLAUDE_PHOTO);
      await tap(page, /^Paste Claude’s answer$/);
      await page.waitForTimeout(500);
      await shots(page, 'claude-photo-list', scheme, 1);
      await closeSheets(page);
      // A photo sent to Claude and left: Today shows it waiting.
      await addFood(page);
      await tap(page, /Change the meal$/);
      await inSheet(page, 'Between', 'radio');
      await tap(page, /^Photo$/);
      await page.waitForTimeout(400);
      await tap(page, /^Ask in the Claude app$/);
      await closeSheets(page);
      await tap(page, /^Today$/);
      await shots(page, 'claude-today-waiting', scheme, 2);
      // A label the phone can't read: Claude reads the photo.
      await page.route(/openfoodfacts\.org/, (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ status: 'failure', result: { id: 'product_not_found' } }) }));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await page.evaluate(() => (window.rackDemoScan = '4006381333931'));
      await tap(page, /^Eat$/);
      await addFood(page);
      await inSheet(page, 'Scan a pack');
      await page.waitForTimeout(500);
      await tap(page, /^Read the label$/);
      await page.waitForTimeout(600);
      await shots(page, 'claude-label', scheme, 1);
      await tap(page, /^Ask in the Claude app$/);
      await clip(CLAUDE_LABEL);
      await tap(page, /^Paste Claude’s answer$/);
      await page.waitForTimeout(400);
      await shots(page, 'claude-label-form', scheme, 1);
      await closeSheets(page);
      // Settings → AI helper: the Claude app first, the key optional.
      await tap(page, /^Today$/);
      await tap(page, /^Settings$/);
      await tap(page, /^AI helper/);
      await shots(page, 'claude-settings', scheme, 2);
      await ctx.close();
    }),
  );

  // ---- Stage 5: looking back, after 11 weeks: return 5 Oct, Cut from 26 Oct, a week away, a quiet week ----
  await Promise.all(
    (ONLY && ONLY !== '5' ? [] : SCHEMES).map(async (scheme) => {
      const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
      await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
      const page = await ctx.newPage();
      page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
      await seed5(page);
      console.log(`Stage 5 (${scheme}): made-up data ready`);
      await page.clock.setFixedTime(at('2026-12-21', '09:10'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await page.waitForTimeout(600);
      // A quiet week before: one of my notes on Today.
      await shots(page, 'look-today-note', scheme, 3);
      await tap(page, /^Progress$/);
      await shots(page, 'look-progress', scheme, 2);
      await tap(page, /^Phases$/);
      await shots(page, 'look-phase', scheme, 3);
      await page.goto(url);
      await page.waitForSelector('main h1');
      await tap(page, /^Progress$/);
      await tap(page, /^More/);
      await shots(page, 'look-more', scheme, 3);
      // The summary for Claude, copied.
      await tap(page, /^Copy summary for Claude$/);
      await page.waitForTimeout(400);
      if (scheme === 'light') writeFileSync(`${out}/summary.txt`, await page.evaluate(() => window.rackDemoCopied ?? ''));
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(200);
      await page.screenshot({ path: `${out}/app-look-summary-${scheme}.png` });
      if (!order.includes('look-summary')) order.push('look-summary');
      await page.goto(url);
      await page.waitForSelector('main h1');
      await tap(page, /^Train$/);
      await tap(page, /^Best times$/);
      await shots(page, 'look-best', scheme, 4);
      await page.getByRole('button', { name: 'Edit' }).first().click();
      await page.waitForTimeout(300);
      await shots(page, 'look-note-sheet', scheme, 1);
      await closeSheets(page);
      await page.goBack?.();
      await page.goto(url);
      await page.waitForSelector('main h1');
      await tap(page, /^Progress$/);
      await tap(page, /^More/);
      await tap(page, /^All measurements$/);
      await shots(page, 'look-measurements', scheme, 3);
      await tap(page, /^Add photos$/);
      await shots(page, 'look-photos-sheet', scheme, 1);
      await closeSheets(page);
      await tap(page, /^Add waist$/);
      await shots(page, 'look-waist-sheet', scheme, 1);
      await closeSheets(page);
      // Settings → Data: photos in backups.
      await page.goto(url);
      await page.waitForSelector('main h1');
      await page.getByRole('button', { name: 'Settings' }).first().click();
      await page.waitForTimeout(300);
      await tap(page, /^Backup$/);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${out}/app-look-data-${scheme}.png` });
      if (!order.includes('look-data')) order.push('look-data');
      // §2 "How it went": the Re-entry with little logged, then the Cut, saved with a sentence.
      await page.goto(url);
      await page.waitForSelector('main h1');
      await tap(page, /^Progress$/);
      await tap(page, /^Phases$/);
      await page.getByRole('button', { name: 'How it went' }).last().click();
      await shots(page, 'story-reentry', scheme, 2);
      await page.evaluate(() => window.rackDemo.maintain());
      await page.clock.setFixedTime(at('2026-12-22', '09:10'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await tap(page, /^Progress$/);
      await tap(page, /^Phases$/);
      await shots(page, 'story-timeline', scheme, 3);
      await tap(page, /^How it went$/);
      await page.locator('main textarea').fill('Lunch prepped on Sunday, and training right after work.');
      await shots(page, 'story', scheme, 3);
      await tap(page, /^Save to My best times$/);
      await tap(page, /^Saved\. Open/);
      await page.getByText('What worked then').scrollIntoViewIfNeeded();
      await shots(page, 'story-best', scheme, 5);
      await page.evaluate(async () => {
        const { db, setMeta } = await import('/src/lib/db.ts');
        const n = (await db.notesThatWorked.toArray()).find((x) => x.from === 'phase');
        await setMeta('noteCard', { id: n.id, day: '2026-12-22' });
      });
      await page.goto(url);
      await page.waitForSelector('main h1');
      await shots(page, 'story-today', scheme, 3);
      // §5.2 the second day of Maintain: the card on Train, and the list with two switched.
      await tap(page, /^Train$/);
      await shots(page, 'train-fresh', scheme, 2);
      await tap(page, /^Show me$/);
      await page.getByRole('switch').first().click();
      await page.getByRole('switch').nth(3).click();
      await shots(page, 'fresh', scheme, 3);
      await tap(page, /^Swap 2$/);
      await page.getByText('2 new exercises from your next workout.').waitFor();
      await shots(page, 'train-fresh-done', scheme, 1);
      await page.goto(url);
      await page.waitForSelector('main h1');
      await tap(page, /^Settings$/);
      await tap(page, /^Backup$/);
      // §11.2 the clean start: what goes and what stays, then the first Today after it.
      await tap(page, /^Clean start…$/);
      await shots(page, 'clean-ask', scheme, 1);
      await tap(page, '4–8 weeks ago', 'radio');
      await page.getByRole('radio', { name: 'Go too' }).click();
      await shots(page, 'clean-ask-photos', scheme, 1);
      await tap(page, /^Back up, then start$/);
      await page.getByText(/before-clean-start/).waitFor();
      await shots(page, 'clean-done', scheme, 1);
      await tap(page, /^To Today$/);
      await shots(page, 'clean-today', scheme, 2);
      await ctx.close();
    }),
  );

  // ---- Stage 6: leftovers, shopping list, other activities (both colour schemes at once) ----
  await Promise.all(
    (ONLY && ONLY !== '6' ? [] : SCHEMES).map(async (scheme) => {
      const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
      await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
      const page = await ctx.newPage();
      page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
      await page.clock.setFixedTime(at('2026-12-08', '07:30'));
      await page.goto(url);
      await page.waitForFunction(() => window.rackDemo);
      await page.evaluate(() => window.rackDemo.setup('2026-12-08'));
      await page.evaluate(async (w) => {
        for (const [d, kg] of w) await window.rackDemo.weigh(d, kg);
        for (let i = 8; i <= 21; i++) await window.rackDemo.food(`2026-12-${String(i).padStart(2, '0')}`, { lunch: 'wrap', dinner: i !== 20 });
        await window.rackDemo.eatSetup('2026-12-08', '2026-12-22');
        await window.rackDemo.cookedPot('2026-12-20', 'dinner', 'Tofu', 0.4, 'rest');
        await window.rackDemo.activity('2026-12-13', 'Hike', 200, 'hard');
        await window.rackDemo.activity('2026-12-19', 'Swim', 45, 'medium');
      }, [...WEIGHTS.filter(([d]) => d >= '2026-12-08'), ['2026-12-21', 85.1]]);
      for (const [d, t] of [['2026-12-08', 'upper-a'], ['2026-12-10', 'lower-a']]) {
        await page.clock.setFixedTime(at(d, '18:40'));
        await page.evaluate((t) => window.rackDemo.session(t), t);
      }
      const go = async (day, time) => {
        await page.clock.setFixedTime(at(day, time));
        await page.goto(url);
        await page.waitForSelector('main h1');
        await page.waitForTimeout(500);
      };
      await go('2026-12-22', '12:40');
      await shots(page, 'left-today', scheme, 2);
      await tap(page, /^Eat$/);
      await page.getByRole('button', { name: /^Tofu/ }).first().click();
      await shots(page, 'left-sheet', scheme, 1);
      await closeSheets(page);
      await shots(page, 'left-eat', scheme, 3);
      await addFood(page);
      await shots(page, 'left-add', scheme, 1);
      await page.locator('[role=dialog] button').filter({ hasText: /% of the pot/ }).first().click();
      await shots(page, 'left-again', scheme, 1);
      await tap(page, /^A new pot$/, 'radio');
      await tap(page, /^Some$/, 'radio');
      await shots(page, 'left-new-pot', scheme, 1);
      await closeSheets(page);
      await tap(page, /^Shopping list/);
      await tap(page, /^Change$/);
      await page.getByRole('button', { name: /^Tofu.*one more$/ }).click();
      await page.getByRole('button', { name: /^Korean.*one more$/ }).click();
      await shots(page, 'shop-choose', scheme, 1);
      await tap(page, /^Show the list$/);
      for (const n of [0, 3]) await page.getByRole('checkbox').nth(n).click();
      await shots(page, 'shop-list', scheme, 2);
      await go('2026-12-22', '18:10');
      await tap(page, /^Train$/);
      await shots(page, 'other-train', scheme, 3);
      await tap(page, /^Hike or bike$/);
      await shots(page, 'other-sheet', scheme, 1);
      await tap(page, /^Save$/);
      await tap(page, /^History/);
      await shots(page, 'other-history', scheme, 2);
      await go('2026-12-22', '18:10');
      await shots(page, 'other-today', scheme, 2);
      await ctx.close();
    }),
  );

  // ---- 0.9: planning the next days, and my own lines on the shopping list (phone and laptop at once) ----
  await Promise.all(
    (ONLY && ONLY !== '9' ? [] : SCHEMES.flatMap((x) => [[x, ''], [x, 'lap-']])).map(async ([scheme, lap]) => {
      const ctx = await browser.newContext({ ...CTX, ...(lap ? { viewport: { width: 1440, height: 900 } } : {}), colorScheme: scheme });
      await ctx.addInitScript((lap) => (localStorage.setItem('rack.demo', '1'), lap && localStorage.setItem('rack.demo.laptop', '1')), lap);
      const page = await ctx.newPage();
      page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
      const shot = async (name, n) => {
        if (!lap) return shots(page, `plan-${name}`, scheme, n);
        await page.waitForTimeout(450);
        await page.screenshot({ path: `${out}/app-lap-plan-${name}-${scheme}.png` });
      };
      await page.clock.setFixedTime(at('2026-12-08', '07:30'));
      await page.goto(url);
      await page.waitForFunction(() => window.rackDemo);
      await page.evaluate(() => window.rackDemo.setup('2026-12-08'));
      await page.evaluate(async (w) => {
        for (const [d, kg] of w) await window.rackDemo.weigh(d, kg);
        await window.rackDemo.eatSetup('2026-12-08', '2026-12-22');
      }, WEIGHTS.filter(([d]) => d >= '2026-12-08'));
      await page.clock.setFixedTime(at('2026-12-22', '12:40'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      const next = () => page.getByRole('button', { name: 'Next day' }).click();
      const dish = async (name) => {
        await tap(page, 'Plan dinner');
        await page.locator('[role=dialog] button').filter({ hasText: name }).last().click();
      };
      await tap(page, /^Eat$/);
      await next();
      await next();
      await shot('empty', 2);
      await tap(page, 'Plan dinner');
      await shot('add', 1);
      await page.locator('[role=dialog] button').filter({ hasText: /^Tofu/ }).last().click();
      await tap(page, /^All the rest$/, 'radio');
      await shot('pot', 1);
      await page.locator('[role=dialog] button').filter({ hasText: /^Your usual|^Plan \d/ }).first().click();
      await page.waitForTimeout(5200);
      await shot('day', 2);
      await page.getByRole('button', { name: /Tofu.*planned/ }).click();
      await shot('entry', 1);
      await closeSheets(page);
      await next();
      await dish(/to cook on/i);
      if (await page.locator('[role=dialog]').count()) await page.locator('[role=dialog] button').filter({ hasText: /^The rest/ }).first().click();
      await page.waitForTimeout(5200);
      await shot('rest', 2);
      await tap(page, /^Shopping list/);
      for (const own of ['Coffee', 'Kitchen roll']) {
        await page.getByPlaceholder(/^Coffee/).fill(own);
        await page.keyboard.press('Enter');
        await page.waitForTimeout(150);
      }
      for (const n of [0, 2]) await page.getByRole('checkbox').nth(n).click();
      await shot('shop', 2);
      await tap(page, /^Change$/);
      await shot('choose', 1);
      await ctx.close();
    }),
  );

  // ---- Stage 7: the laptop (1440 × 900, light and dark at once), and sync on the phone ----
  await Promise.all(
    (ONLY && ONLY !== '7' ? [] : SCHEMES).map(async (scheme) => {
      const ctx = await browser.newContext({ ...CTX, viewport: { width: 1440, height: 900 }, colorScheme: scheme });
      await ctx.addInitScript(() => (localStorage.setItem('rack.demo', '1'), localStorage.setItem('rack.demo.laptop', '1')));
      const page = await ctx.newPage();
      page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
      const lap = async (name) => {
        await page.waitForTimeout(450);
        await page.screenshot({ path: `${out}/app-lap-${name}-${scheme}.png` });
      };
      const synced = (o = {}) => page.evaluate(([o]) => window.rackDemo.showSync({ on: true, busy: false, unsent: 0, at: Date.now() - 20_000, others: [{ kind: 'phone', device: 'a', at: Date.now() - 3_600_000 }], ...o }), [o]);
      const go = async (day, time) => {
        await page.clock.setFixedTime(at(day, time));
        await page.goto(url);
        await page.waitForSelector('main h1');
        await page.waitForFunction(() => window.rackDemo);
        await page.waitForTimeout(400);
        await synced();
      };
      await seed(page);
      await go('2026-12-17', '18:05');
      await lap('today');
      for (const t of ['Train', 'Eat', 'Progress']) {
        await tap(page, new RegExp(`^${t}$`));
        await lap(t.toLowerCase());
      }
      await tap(page, /^Eat$/);
      await addFood(page);
      await lap('add');
      await tap(page, 'Search food');
      await page.getByPlaceholder('Reis, Skyr').fill('Reis');
      await lap('search');
      await closeSheets(page);
      await addFood(page);
      await tap(page, /^Describe$/);
      await lap('describe');
      await closeSheets(page);
      await tap(page, /^Settings$/);
      await lap('settings');
      await page.evaluate(() => window.scrollTo(0, 9999));
      await lap('settings-2');
      await tap(page, /^Sync/);
      await lap('sync');
      const id = await page.evaluate(() => window.rackDemo.openSession('upper-b'));
      await go('2026-12-17', '18:12');
      await lap('workout');
      for (let i = 0; i < 9 && (await page.getByRole('button', { name: /^Done/ }).count()); i++) {
        const skip = page.getByRole('button', { name: 'Skip rest' });
        if (await skip.count()) {
          if (i === 7) break;
          await skip.click();
          await page.waitForTimeout(200);
        }
        await page.getByRole('button', { name: /^Done/ }).click();
        await page.waitForTimeout(350);
      }
      await synced({ problem: { why: 'signin', text: '' }, unsent: 3 });
      await lap('rest');
      if (await page.getByRole('button', { name: 'Skip rest' }).count()) await tap(page, 'Skip rest');
      await lap('set');
      // A work laptop's low screen, with Chrome's bars taken off.
      await page.setViewportSize({ width: 1366, height: 630 });
      await lap('low');
      // Half the screen, next to another window.
      await page.setViewportSize({ width: 720, height: 860 });
      await lap('half');
      void id;
      await ctx.close();

      // The phone's side of it.
      const phone = await browser.newContext({ ...CTX, colorScheme: scheme });
      await phone.addInitScript(() => localStorage.setItem('rack.demo', '1'));
      const p2 = await phone.newPage();
      await p2.clock.setFixedTime(at('2026-12-17', '18:05'));
      await p2.goto(url);
      await p2.waitForFunction(() => window.rackDemo);
      await p2.evaluate(() => window.rackDemo.setup('2026-12-02'));
      await tap(p2, 'Settings');
      await shots(p2, 'sync-settings', scheme, 2);
      await tap(p2, /^Laptop/);
      await shots(p2, 'sync-off', scheme, 2);
      await p2.evaluate(() => window.rackDemo.showSync({ on: true, busy: false, unsent: 0, at: Date.now() - 20_000, others: [{ kind: 'laptop', device: 'a', at: Date.now() - 7_200_000 }] }));
      await shots(p2, 'sync-on', scheme, 2);
      await phone.close();
    }),
  );

  // ---- Stage 10 A: light dumbbells, the first weights, every plate on the bar ----
  await Promise.all(
    (ONLY && ONLY !== '10' ? [] : SCHEMES).map(async (scheme) => {
      const fresh = async (day, time, how) => {
        const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
        await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
        const page = await ctx.newPage();
        page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
        await page.clock.setFixedTime(at(day, time));
        await page.goto(url);
        await page.waitForFunction(() => window.rackDemo);
        await page.evaluate(how, day);
        await page.goto(url);
        await page.waitForSelector('main h1');
        return page;
      };
      const gym = async () => {
      // My gym from before, then what light dumbbells change.
      const page = await fresh('2027-01-12', '17:30', async (d) => (await window.rackDemo.bare(d), await window.rackDemo.oldGym()));
      await tap(page, /^Train$/);
      await shots(page, 'light-gym', scheme, 1);
      await tap(page, '12 kg each');
      await page.waitForTimeout(4500);
      await shots(page, 'light-changed', scheme, 1);
      await tap(page, 'Fine with me');
      // Get ready asks what I could lift before; skipped, the first set asks one thing.
      await tap(page, 'Get ready');
      await shots(page, 'first-before', scheme, 2);
      await tap(page, /^Start Upper A/);
      await shots(page, 'first-easy', scheme, 1);
      await page.getByRole('button', { name: 'I don’t know' }).click();
      await page.waitForTimeout(300);
      await shots(page, 'first-type', scheme, 1);
      await page.getByRole('button', { name: /^Done/ }).click();
      await page.waitForTimeout(400);
      await tap(page, '10+', 'radio');
      await shots(page, 'first-rest', scheme, 1);
      await page.context().close();
      };

      const curls = async () => {
      // Curls with 12 kg for 25: the offer on the end screen, then slower next time, and what's too light last.
      const page = await fresh('2027-02-16', '18:30', async (d) => (await window.rackDemo.setup(d), await window.rackDemo.noEasyWeeks(d), await window.rackDemo.almost('upper-b', { 'db-curl': [12, 25, 3] })));
      await page.getByRole('button', { name: /^Done/ }).click();
      await page.waitForTimeout(400);
      await tap(page, /^Finish$/);
      await shots(page, 'light-offer', scheme, 2);
      await tap(page, 'Slower: 3 seconds down');
      await page.waitForTimeout(4500);
      await page.clock.setFixedTime(at('2027-02-20', '18:30'));
      await page.evaluate(() => window.rackDemo.openSession('upper-b'));
      await page.goto(url);
      await page.waitForSelector('main h1');
      await tap(page, 'More');
      await page.locator('[role=dialog]').last().getByRole('button', { name: 'Dumbbell curl' }).click();
      await page.waitForTimeout(400);
      await shots(page, 'light-slow', scheme, 1);
      await tap(page, /^Swap$/);
      await shots(page, 'light-swap', scheme, 1);
      await closeSheets(page);
      await tap(page, 'More');
      await page.locator('[role=dialog]').last().getByRole('button', { name: 'Band row' }).click();
      await page.waitForTimeout(400);
      await tap(page, /^Swap$/);
      await shots(page, 'light-last', scheme, 1);
      await page.context().close();
      };

      const plates = async () => {
      // 75 kg on the squat: the weekly review says it before the plates run out; a goal above them says so too.
      const page = await fresh('2027-02-21', '12:30', async (d) => {
        await window.rackDemo.setup('2027-01-12');
        await window.rackDemo.noEasyWeeks('2027-01-12');
        await window.rackDemo.weigh(d, 85);
        await window.rackDemo.food(d, { dinner: false });
        await window.rackDemo.almost('lower-a', { squat: [75, 6, 2] }, true);
      });
      await planOk(page);
      await tap(page, /^(Open the weekly review|Look at the week)$/);
      await page.waitForTimeout(700);
      await shots(page, 'plates-review', scheme, 3);
      await page.goto(url);
      await tap(page, /^Settings$/);
      await tap(page, /^Goals/);
      await tap(page, 'Add a goal');
      await tap(page, /^Reach a lift/);
      await page.getByRole('radio', { name: 'Squat' }).click();
      await page.getByLabel('Weight').first().fill('90');
      await shots(page, 'plates-goal', scheme, 1);
      await page.context().close();
      };
      await Promise.all([gym(), curls(), plates()]);
    }),
  );

  // ---- Stage 10 B: a meal of several foods, my usual one from it, and a pot with servings ----
  await Promise.all(
    (ONLY && ONLY !== '11' ? [] : SCHEMES).map(async (scheme) => {
      const fresh = async (day, time, pot) => {
        const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
        await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
        const page = await ctx.newPage();
        page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
        await page.clock.setFixedTime(at(day, time));
        await page.goto(url);
        await page.waitForFunction(() => window.rackDemo);
        await page.evaluate(async ([d, p]) => (await window.rackDemo.setup(d), await window.rackDemo.weigh(d, 85), await window.rackDemo.noMeals(p), await window.rackDemo.eatSetup(d, d)), [day, pot]);
        await page.goto(url);
        await page.waitForSelector('main h1');
        return page;
      };
      const bySearch = async (page, word, grams) => {
        await page.getByLabel('Search foods').fill(word);
        await page.waitForTimeout(400);
        await page.locator('[role=dialog] .surface button').filter({ hasText: 'per 100 g' }).first().click();
        await page.waitForTimeout(300);
        await page.getByLabel('Amount').fill(String(grams));
        await page.locator('[role=dialog]').getByRole('button', { name: /^Log/ }).click();
        await page.waitForTimeout(400);
      };
      const several = async () => {
        const page = await fresh('2027-01-12', '07:42');
        await tap(page, 'Add breakfast');
        await inSheet(page, 'Search food');
        await bySearch(page, 'haferflocken', 60);
        await shots(page, 'meal-one', scheme, 1);
        // With the phone's keyboard open.
        await page.setViewportSize({ width: 412, height: 560 });
        await shots(page, 'meal-keyboard', scheme, 1);
        await page.setViewportSize(CTX.viewport);
        await page.getByLabel('Search foods').fill('skyr');
        await page.waitForTimeout(400);
        await shots(page, 'meal-typing', scheme, 1);
        await bySearch(page, 'skyr', 200);
        await shots(page, 'meal-offer', scheme, 1);
        await inSheet(page, 'Done');
        await tap(page, /^Eat$/);
        await shots(page, 'meal-diary', scheme, 2);
        await tap(page, 'Set it up');
        await shots(page, 'meal-builder', scheme, 1);
        await page.evaluate(() => localStorage.removeItem('rack.mealDraft:new:breakfast:'));
        await page.clock.setFixedTime(at('2027-01-12', '08:10'));
        await page.goto(url);
        await page.waitForSelector('main h1');
        await page.locator('button[aria-expanded]').filter({ hasText: /breakfast/ }).click();
        await shots(page, 'meal-today', scheme, 1);
        await tap(page, /^(Oat flakes|Skyr)/);
        await shots(page, 'meal-sheet', scheme, 1);
        await inSheet(page, 'Add to it');
        await inSheet(page, 'Search food');
        await bySearch(page, 'banane', 120);
        await inSheet(page, 'Make this your usual breakfast');
        await shots(page, 'meal-made', scheme, 1);
        // Lunch: a scanned pack closes the sheet, and "Add more" opens the search for the same meal.
        await page.clock.setFixedTime(at('2027-01-12', '12:40'));
        await page.goto(url);
        await page.waitForSelector('main h1');
        await tap(page, 'Scan a pack');
        await page.waitForTimeout(500);
        await inSheet(page, /^(Whole pack|Last time)/);
        await shots(page, 'meal-scan', scheme, 1);
        await tap(page, 'Add more');
        await shots(page, 'meal-more', scheme, 1);
        // Ten minutes later + still means lunch.
        await page.clock.setFixedTime(at('2027-01-12', '12:50'));
        await page.goto(url);
        await page.waitForSelector('main h1');
        await addFood(page);
        await shots(page, 'meal-plus', scheme, 1);
        await page.context().close();
      };
      const pot = async () => {
        const page = await fresh('2027-01-12', '19:10', { name: 'Spaghetti bolognese', servings: 2 });
        await page.evaluate(async (d) => (await window.rackDemo.meal(d, 'breakfast', 'Oats with skyr', 540, 30), await window.rackDemo.food(d, { breakfast: false, lunch: 'wrap' })), '2027-01-12');
        await tap(page, /^Eat$/);
        await page.getByRole('button', { name: /^Add dinner$/ }).first().click();
        await page.waitForTimeout(400);
        await shots(page, 'pot-list', scheme, 1);
        await inSheet(page, /^Log Spaghetti/);
        await shots(page, 'pot-new', scheme, 1);
        await page.getByRole('button', { name: 'Less: Servings I ate' }).click();
        await page.waitForTimeout(200);
        await shots(page, 'pot-half', scheme, 1);
        await page.getByRole('button', { name: 'More: Servings I ate' }).click();
        await inSheet(page, 'All the rest', 'radio');
        await inSheet(page, /^Log 1 of 2/);
        await shots(page, 'pot-logged', scheme, 1);
        await page.context().close();
      };
      // Stage 10 D: a pot I've just built, with lunch still open. The sheet asks which meal it was for.
      const built = async () => {
        const page = await fresh('2027-01-12', '19:20');
        await tap(page, /^Eat$/);
        await tap(page, /^My meals/);
        await tap(page, 'Build a new meal');
        await page.getByLabel('Name').fill('Spaghetti bolognese');
        for (const [word, grams] of [['rinderhack', 500], ['spaghetti', 250], ['passierte tomaten', 500]]) {
          await tap(page, 'Search');
          await page.getByLabel('Search foods').fill(word);
          await page.locator('[role=dialog] button').filter({ hasText: 'per 100 g' }).first().click();
          await page.getByLabel('Amount').fill(String(grams));
          await page.locator('[role=dialog]').getByRole('button', { name: /^(Log|Add), / }).click();
          await page.waitForTimeout(300);
        }
        await tap(page, 'A pot I share', 'radio');
        await tap(page, 'Save');
        await page.waitForTimeout(300);
        await inSheet(page, 'Dinner', 'radio');
        await shots(page, 'pot-built', scheme, 1);
        await page.context().close();
      };
      await Promise.all([several(), pot(), built()]);
    }),
  );

  // ---- Stage 10 C: honest time, how a new exercise felt, My meals, the message bar on a tall sheet ----
  await Promise.all(
    (ONLY && ONLY !== '12' ? [] : SCHEMES).map(async (scheme) => {
      const day = '2027-01-12';
      const fresh = async (time, how) => {
        const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
        await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
        const page = await ctx.newPage();
        page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
        await page.clock.setFixedTime(at(day, time));
        await page.goto(url);
        await page.waitForFunction(() => window.rackDemo);
        await page.evaluate(how, day);
        await page.goto(url);
        await page.waitForSelector('main h1');
        return page;
      };
      const min = async (page) => Number((await page.locator('body').innerText()).match(/about (\d+) min/)?.[1]);
      const time = async () => {
        const page = await fresh('18:00', async (d) => (await window.rackDemo.setup(d), await window.rackDemo.weigh(d, 85), await window.rackDemo.food(d, { lunch: 'wrap' })));
        await shots(page, 'time-today', scheme, 1);
        const said = [await min(page)];
        await tap(page, /^Train$/);
        await shots(page, 'time-train', scheme, 1);
        said.push(await min(page));
        await tap(page, 'Get ready');
        await shots(page, 'time-ready', scheme, 2);
        await page.getByRole('button', { name: /^Start Upper A/ }).click();
        await page.waitForTimeout(600);
        await shots(page, 'time-workout', scheme, 1);
        said.push(await min(page));
        await tap(page, /: size, order and more$/);
        await shots(page, 'time-sizes', scheme, 1);
        if (said.some((m) => !m || m !== said[0])) throw new Error(`Today, Train and the workout don't agree: ${said.join(', ')} minutes`);
        await page.context().close();
      };
      const feel = async (left, name) => {
        const page = await fresh('18:40', left === 1 ? async (d) => (await window.rackDemo.setup(d), await window.rackDemo.almost('lower-a', {}, 1)) : async (d) => (await window.rackDemo.setup(d), await window.rackDemo.almost('lower-a', {}, 'squat')));
        // An open workout comes up by itself. In a pair the other one may be done already, so only that one is asked about.
        if ((await page.getByText(/how do you feel about it\?/i).count()) !== (left === 1 ? 1 : 0)) throw new Error('The feeling question isn’t there exactly after a last set.');
        await page.getByRole('button', { name: /^Done as planned/ }).click();
        await page.waitForTimeout(500);
        await shots(page, name, scheme, 1);
        if (left !== 1) {
          await page.getByRole('radio', { name: '4', exact: true }).click();
          await page.waitForTimeout(300);
          await shots(page, `${name}-said`, scheme, 1);
          await page.getByRole('button', { name: 'Don’t want to' }).click();
          await page.waitForTimeout(400);
          await shots(page, `${name}-dont`, scheme, 1);
          await page.getByRole('button', { name: 'Skip rest' }).click();
          await page.waitForTimeout(400);
          if (await page.getByText(/how do you feel about it\?/i).count()) throw new Error('The feeling question is still there after the answer.');
        }
        await page.context().close();
      };
      const meals = async () => {
        const page = await fresh('12:40', async (d) => (await window.rackDemo.setup(d), await window.rackDemo.weigh(d, 85)));
        await tap(page, /^Eat$/);
        await tap(page, /^My meals$/);
        await shots(page, 'mine-some', scheme, 2);
        await tap(page, /^Set a usual meal/);
        await shots(page, 'mine-which', scheme, 1);
        await closeSheets(page);
        await page.evaluate(() => window.rackDemo.noMeals());
        await page.waitForTimeout(400);
        await shots(page, 'mine-none', scheme, 1);
        await page.context().close();
      };
      const bar = async () => {
        const page = await fresh('12:40', async (d) => (await window.rackDemo.setup(d), await window.rackDemo.weigh(d, 85), await window.rackDemo.food(d)));
        await addFood(page);
        await inSheet(page, 'Rough guess');
        await inSheet(page, /650/);
        await addFood(page);
        // With the phone's keyboard open the sheet reaches up to the edge.
        await page.setViewportSize({ width: 412, height: 440 });
        await inSheet(page, 'Describe');
        await shots(page, 'bar-tall', scheme, 1);
        const clear = await page.evaluate(() => {
          const box = (e) => e.getBoundingClientRect();
          const note = box(document.querySelector('.note'));
          const sheet = [...document.querySelectorAll('[aria-modal=true]')].pop();
          return [sheet.querySelector('h2'), sheet.querySelector('[aria-label=Close]')].every((e) => box(e).bottom <= note.top || box(e).top >= note.bottom);
        });
        if (!clear) throw new Error('The message bar covers the title or the X.');
        await page.context().close();
      };
      await time();
      await Promise.all([feel(1, 'feel-end'), feel(2, 'feel-rest'), meals(), bar()]);
    }),
  );

  // ---- The easy start after a break: the easy weeks, sore, the clean start's question ----
  await Promise.all(
    (ONLY && ONLY !== '13' ? [] : SCHEMES).map(async (scheme) => {
      const fresh = async (day, time, how, arg = day) => {
        const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
        await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
        const page = await ctx.newPage();
        page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
        await page.clock.setFixedTime(at(day, time));
        await page.goto(url);
        await page.waitForFunction(() => window.rackDemo);
        if (how) {
          await page.evaluate(how, arg);
          await page.goto(url);
          await page.waitForSelector('main h1');
        }
        return page;
      };
      const train = async (page, days) => {
        for (const [d, t] of days) {
          await page.clock.setFixedTime(at(d, '18:40'));
          await page.evaluate((t) => window.rackDemo.session(t), t);
        }
      };
      const open = async (page, day, time) => {
        await page.clock.setFixedTime(at(day, time));
        await page.goto(url);
        await page.waitForSelector('main h1');
        await page.waitForTimeout(300);
      };
      const WEEK1 = [['2027-01-12', 'upper-a'], ['2027-01-13', 'lower-a'], ['2027-01-15', 'upper-b'], ['2027-01-16', 'lower-b']];

      const quick = async () => {
        // The quick start asks when I last trained, and says what follows.
        const page = await fresh('2027-01-12', '07:30');
        for (const b of ['Start fresh', 'Next', 'Next']) await tap(page, b);
        await tap(page, '4–8 weeks ago', 'radio');
        await shots(page, 'easy-quick', scheme, 1);
        await page.context().close();
      };
      const first = async () => {
        // The first workout back, 5 weeks after the last one.
        const page = await fresh('2027-01-12', '17:30', (d) => window.rackDemo.setup(d));
        await tap(page, /^Train$/);
        await shots(page, 'easy-train', scheme, 1);
        await tap(page, 'Get ready');
        await shots(page, 'easy-ready', scheme, 2);
        await tap(page, 'A bit', 'radio');
        await shots(page, 'easy-bit', scheme, 1);
        await tap(page, 'Very', 'radio');
        await shots(page, 'easy-very', scheme, 1);
        await page.getByRole('radio', { name: 'No', exact: true }).click();
        await page.waitForTimeout(300);
        await tap(page, /^Start Upper A/);
        await shots(page, 'easy-set', scheme, 1);
        for (let k = 0; k < 40 && !(await page.getByRole('radiogroup', { name: /^How many more/ }).count()); k++) {
          if (await page.getByRole('button', { name: 'Skip rest' }).count()) await page.getByRole('button', { name: 'Skip rest' }).click();
          else await page.getByRole('button', { name: /^Done/ }).click();
          await page.waitForTimeout(350);
        }
        await shots(page, 'easy-answer', scheme, 1);
        await page.context().close();
        const end = await fresh('2027-01-12', '18:00', async (d) => (await window.rackDemo.setup(d), await window.rackDemo.almost('upper-a', {})));
        await end.getByRole('button', { name: /^Done/ }).click();
        await end.waitForTimeout(400);
        await tap(end, /^Finish$/);
        await shots(end, 'easy-end', scheme, 2);
        await end.context().close();
      };
      const weeks = async () => {
        // The phase page, very sore twice, and the review after the first easy week.
        const page = await fresh('2027-01-12', '07:30', (d) => window.rackDemo.setup(d));
        await train(page, WEEK1);
        await page.evaluate(async () => (await window.rackDemo.weigh('2027-01-17', 85), await window.rackDemo.food('2027-01-17', { dinner: false })));
        await open(page, '2027-01-17', '12:30');
        await planOk(page);
        await tap(page, /^(Open the weekly review|Look at the week)$/);
        await page.waitForTimeout(700);
        await shots(page, 'easy-review', scheme, 2);
        await open(page, '2027-01-18', '17:30');
        await tap(page, /^Progress$/);
        await tap(page, /^Phases$/);
        await shots(page, 'easy-phase', scheme, 2);
        await train(page, [['2027-01-19', 'upper-a']]);
        for (const day of ['2027-01-20', '2027-01-21']) {
          await open(page, day, '17:30');
          await tap(page, /^Train$/);
          await tap(page, 'Get ready');
          await tap(page, 'Very', 'radio');
          await shots(page, 'easy-legs', scheme, 1);
          await tap(page, 'Not today');
        }
        await open(page, '2027-01-22', '17:30');
        await tap(page, /^Train$/);
        await shots(page, 'easy-again', scheme, 1);
        await page.context().close();
      };
      const cut = async () => {
        // In the Cut: sore is under Change. After 12 days off, one easy week; the Cut waits.
        const page = await fresh('2027-01-12', '07:30', async (d) => (await window.rackDemo.setup(d), await window.rackDemo.cut(d)));
        await train(page, WEEK1);
        await open(page, '2027-01-18', '17:30');
        await tap(page, /^Train$/);
        await tap(page, 'Get ready');
        await tap(page, /^Change$/);
        await tap(page, 'Very', 'radio');
        await page.getByRole('button', { name: 'Not today' }).scrollIntoViewIfNeeded();
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${out}/app-sore-very-${scheme}.png` });
        order.push('sore-very');
        await open(page, '2027-01-28', '17:30');
        await tap(page, /^Train$/);
        await shots(page, 'easy-later', scheme, 1);
        await tap(page, 'Get ready');
        await shots(page, 'easy-later-ready', scheme, 2);
        await page.context().close();
      };
      await Promise.all([quick(), first(), weeks(), cut()]);
    }),
  );
  // ---- 31 December 2026, the science check: three new exercises, a gentler Cut, why this way ----
  await Promise.all(
    (ONLY && ONLY !== '14' ? [] : SCHEMES).map(async (scheme) => {
      const fresh = async (day, time, how, arg = day) => {
        const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
        await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
        const page = await ctx.newPage();
        page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
        await page.clock.setFixedTime(at(day, time));
        await page.goto(url);
        await page.waitForFunction(() => window.rackDemo);
        await page.evaluate(how, arg);
        await page.goto(url);
        await page.waitForSelector('main h1');
        return page;
      };
      const changes = async () => {
        const page = await fresh('2027-03-02', '17:30', async (d) => (await window.rackDemo.setup(d), await window.rackDemo.noEasyWeeks(d), await window.rackDemo.maintain(), await window.rackDemo.spread()));
        await tap(page, /^Train$/);
        await shots(page, 'spread-train', scheme, 2);
        await tap(page, /^Programme$/);
        await page.getByRole('button', { name: 'Why this way?' }).scrollIntoViewIfNeeded();
        await page.waitForTimeout(200);
        await page.screenshot({ path: `${out}/app-why-line-${scheme}.png` });
        order.push('why-line');
        await tap(page, 'Why this way?');
        await shots(page, 'why', scheme, 5);
        await page.goto(url);
        await page.waitForSelector('main h1');
        await tap(page, /^Train$/);
        await tap(page, /^Exercises$/);
        await page.getByRole('button', { name: /^Band leg curl/ }).first().click();
        await page.waitForTimeout(400);
        await shots(page, 'depth', scheme, 1);
        await page.context().close();
      };
      const pushups = async (name, set) => {
        const page = await fresh('2027-03-02', '18:00', async ([d, set]) => (await window.rackDemo.setup(d), await window.rackDemo.noEasyWeeks(d), await window.rackDemo.almost('upper-a', { 'push-up': set })), ['2027-03-02', set]);
        await page.getByRole('button', { name: /^Done/ }).click();
        await page.waitForTimeout(400);
        await tap(page, /^Finish$/);
        await shots(page, name, scheme, 1);
        await page.context().close();
      };
      const cut = async () => {
        const page = await fresh('2027-03-02', '12:30', async (d) => (await window.rackDemo.setup(d), await window.rackDemo.noEasyWeeks(d), await window.rackDemo.maintain()));
        await tap(page, /^Progress$/);
        await tap(page, /^Phases$/);
        await tap(page, 'Change phase');
        await tap(page, 'Cut', 'radio');
        await shots(page, 'cut-change', scheme, 1);
        await page.evaluate(async (d) => await window.rackDemo.cut(d, true), '2027-03-02');
        await page.goto(url);
        await page.waitForSelector('main h1');
        await page.waitForTimeout(400);
        await shots(page, 'cut-row', scheme, 1);
        await page.getByRole('button', { name: /^Your Cut starts/ }).first().click();
        await page.waitForTimeout(400);
        await shots(page, 'cut-ask', scheme, 1);
        await tap(page, 'Cut like this');
        await tap(page, /^Progress$/);
        await tap(page, /^Phases$/);
        await shots(page, 'cut-phase', scheme, 2);
        await page.context().close();
      };
      const offers = async () => {
        const page = await fresh('2027-03-02', '17:30', async (d) => {
          await window.rackDemo.setup('2027-01-05');
          await window.rackDemo.noEasyWeeks('2027-01-05');
          await window.rackDemo.maintain();
          await window.rackDemo.stoodStill('upper-a', d, 7);
        });
        await tap(page, /^Train$/);
        await shots(page, 'second-heavy', scheme, 1);
        await page.context().close();
        const sore = await fresh('2027-03-02', '17:30', async (d) => {
          await window.rackDemo.setup(d);
          await window.rackDemo.noEasyWeeks(d);
          await window.rackDemo.maintain();
        });
        for (const [day, t] of [['2027-03-02', 'upper-a'], ['2027-03-03', 'lower-a']]) {
          await sore.clock.setFixedTime(at(day, '18:40'));
          await sore.evaluate((t) => window.rackDemo.verySore(t), t);
          await sore.evaluate((t) => window.rackDemo.session(t), t);
        }
        await sore.clock.setFixedTime(at('2027-03-05', '17:30'));
        await sore.goto(url);
        await sore.waitForSelector('main h1');
        await tap(sore, /^Train$/);
        await shots(sore, 'lighter-offer', scheme, 1);
        await sore.context().close();
      };
      await Promise.all([changes(), pushups('pushup-hard', [7, 7, 1]), pushups('pushup-easy', [25, 25, 2]), cut(), offers()]);
    }),
  );
  // ---- §10.3 tap budgets, counted with made-up data → docs/taps.md ----
  // ---- 0.22.1: what I really burn, learned before the Cut starts (three easy weeks from Tuesday 12 January) ----
  await Promise.all(
    (ONLY && ONLY !== '15' ? [] : SCHEMES).map(async (scheme) => {
      /** Trained, eaten and weighed up to a day; `weigh` says on which days there's a weigh-in. */
      const lived = async (to, weigh, cut = false) => {
        const ctx = await browser.newContext({ ...CTX, colorScheme: scheme });
        await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
        const page = await ctx.newPage();
        page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
        await page.clock.setFixedTime(at('2027-01-12', '07:30'));
        await page.goto(url);
        await page.waitForFunction(() => window.rackDemo);
        await page.evaluate(async (cut) => {
          await window.rackDemo.setup('2027-01-12');
          if (cut) await window.rackDemo.noEasyWeeks('2027-01-12'), await window.rackDemo.cut('2027-01-12');
        }, cut);
        const plan = ['upper-a', 'lower-a', null, 'upper-b', 'lower-b', null, null];
        for (let k = 0; ; k++) {
          const day = new Date(Date.UTC(2027, 0, 12 + k)).toISOString().slice(0, 10);
          if (day > to) break;
          await page.clock.setFixedTime(at(day, '18:40'));
          if (day < to && plan[k % 7]) await page.evaluate((t) => window.rackDemo.session(t), plan[k % 7]);
          if (weigh(k)) await page.evaluate(([d, kg]) => window.rackDemo.weigh(d, kg), [day, Math.round((85 + (cut ? -0.04 : 0.03) * k + 0.3 * Math.sin(k * 2.4)) * 10) / 10]);
          await page.evaluate(([d, last]) => window.rackDemo.food(d, last ? {} : { lunch: 'wrap', snack: true, dinner: true }), [day, day === to]);
        }
        await page.clock.setFixedTime(at(to, '12:40'));
        await page.goto(url);
        await page.waitForSelector('main h1');
        await page.waitForTimeout(400);
        return page;
      };
      const end = async () => {
        const page = await lived('2027-02-01', (k) => k % 7 !== 5);
        await page.getByText('Also today').waitFor();
        const more = page.getByRole('button', { name: /^\d+ more$/ });
        if (await more.count()) await more.first().click();
        await page.getByRole('button', { name: /^The Re-entry ends/ }).first().click();
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(400);
        await shots(page, 'burn-end', scheme, 1);
        await tap(page, /^Progress$/);
        await tap(page, /^Phases$/);
        await tap(page, 'Change phase');
        await shots(page, 'burn-change', scheme, 1);
        await page.context().close();
      };
      const review = async (name, weigh, cut) => {
        const page = await lived('2027-01-31', weigh, cut);
        await planOk(page);
        await tap(page, /^(Open the weekly review|Look at the week)$/);
        await page.waitForTimeout(700);
        await shots(page, name, scheme, 2);
        await page.context().close();
      };
      await Promise.all([end(), review('burn-short', (k) => k < 7 || k % 3 === 1), review('burn-cut', (k) => k < 7 || k % 3 === 1, true)]);
    }),
  );
  if (!ONLY || ONLY === 'taps') await countTaps();

  const ctx = await browser.newContext({ viewport: { width: 1000, height: 1100 }, deviceScaleFactor: scale });
  const page = await ctx.newPage();

  // One overview sheet of the app per colour scheme, easier to look at than single files.
  const { readdirSync } = await import('node:fs');
  for (const scheme of ['light', 'dark']) {
    const files = readdirSync(out).filter((f) => f.startsWith('app-') && f.endsWith(`-${scheme}.png`) && order.includes(f.slice(4).replace(/(-\d)?-(light|dark)\.png$/, '')));
    files.sort((a, b) => order.indexOf(a.slice(4).replace(/(-\d)?-(light|dark)\.png$/, '')) - order.indexOf(b.slice(4).replace(/(-\d)?-(light|dark)\.png$/, '')) || a.localeCompare(b));
    await page.setViewportSize({ width: 6 * 412 + 7 * 24, height: 915 + 2 * 24 });
    await page.setContent(`<body style="margin:0;padding:24px;background:${scheme === 'dark' ? '#050a08' : '#cfd6ce'};display:flex;flex-wrap:wrap;gap:24px">${files
      .map((f) => `<img src="data:image/png;base64,${readFileSync(`${out}/${f}`).toString('base64')}" style="width:412px;height:915px;border-radius:12px">`)
      .join('')}</body>`);
    await page.screenshot({ path: `${out}/overview-app-${scheme}.png`, fullPage: true });
  }
  await ctx.close();
} finally {
  await browser.close();
  await server.close();
}

/**
 * §10.3: each everyday action done in the app the way I'd do it, counting every tap from the
 * moment the app is open, and checking in the database that it really happened. Typing and the
 * camera itself aren't taps. Written to docs/taps.md with the budget next to each number.
 */
async function countTaps() {
  const ctx = await browser.newContext({ ...CTX, deviceScaleFactor: 1, colorScheme: 'light' });
  await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && console.log(`console error: ${m.text()}`));
  await seed(page);
  const day = '2026-12-17';
  const rows = [];
  let steps = [];
  const press = async (name, role = 'button') => {
    const el = page.getByRole(role, { name, exact: typeof name === 'string' }).first();
    // What the button says (its first line), or its label for icon buttons.
    const text = ((await el.getAttribute('aria-label')) || (await el.evaluate((b) => (b.firstElementChild?.tagName === 'SPAN' ? b.firstElementChild.textContent : b.textContent) ?? ''))).replace(/\s+/g, ' ').trim();
    await el.click();
    steps.push(text.replace(/(pot, )?\d[\d,]* kcal.*$/, '').trim() || String(name).replace(/[/^$]/g, ''));
    await page.waitForTimeout(350);
  };
  const open = async (time) => {
    await page.clock.setFixedTime(at(day, time));
    await page.goto(url);
    await page.waitForSelector('main h1');
    // One-time cards that aren't part of any action (the plan after Re-entry).
    await planOk(page);
    await page.waitForTimeout(300);
    steps = [];
  };
  const counts = () => page.evaluate((d) => window.rackDemo.counts(d), day);
  const done = async (action, budget, check, note = '') => {
    const ok = await check();
    rows.push({ action, budget, taps: steps.length, steps: [...steps], ok, note });
    console.log(`taps: ${action}: ${steps.length} (budget ${budget})${ok ? '' : ' — DID NOT HAPPEN'}`);
    steps = [];
  };

  // Morning: weigh-in (one nudge down) and the usual breakfast.
  await open('07:40');
  let before = await counts();
  await press('Less weight');
  await press('Save');
  await done('Weigh-in', 3, async () => (await counts()).weighIns > before.weighIns, 'pre-filled with the last one, nudged once');
  before = await counts();
  await press('Ate it');
  await done('Usual breakfast', 1, async () => (await counts()).food > before.food);

  // Lunch: a saved meal.
  await open('12:40');
  before = await counts();
  await press('Something else');
  await press(/^Log Korean beef and rice/);
  steps[steps.length - 1] = 'Korean beef and rice';
  await done('Saved meal', 3, async () => (await counts()).food > before.food);

  // A scanned pack I've had before: last time's amount logs it.
  await page.evaluate((d) => window.rackDemo.clearMeal(d, 'lunch'), day);
  await open('12:45');
  before = await counts();
  await press('Scan a pack');
  await press(/^Last time/);
  await done('Scanned pack I’ve had before', '3 + scan', async () => (await counts()).food > before.food, 'the scan itself isn’t counted');

  // The same meal goes on by search: + still means lunch, and after the first food the search is ready again.
  await open('12:50');
  before = await counts();
  const bySearch = async (word, grams) => {
    await page.getByLabel('Search foods').fill(word);
    await page.waitForTimeout(500);
    await page.locator('[role=dialog] .surface button').filter({ hasText: 'per 100 g' }).first().click();
    steps.push(word);
    await page.waitForTimeout(300);
    await page.getByLabel('Amount').fill(String(grams));
    await press(/^Log/);
  };
  await press('Add something');
  steps[steps.length - 1] = '+';
  await press('Food');
  await press('Search food');
  await bySearch('Banane', 120);
  await done('A food by search', '–', async () => (await counts()).food === before.food + 1, 'plus typing the word and the grams');
  await bySearch('Skyr', 200);
  await press('Done');
  await done('A second food by search', 3, async () => (await counts()).food === before.food + 2 && !(await page.locator('[role=dialog]').count()), 'plus typing; with Done');

  // Before training: start today's workout, then one set as planned.
  await open('17:35');
  before = await counts();
  await press('Get ready for Upper B');
  await press(/^Start Upper B$/);
  await done('Start today’s workout', 2, async () => (await counts()).active > before.active);
  steps = [];
  before = await counts();
  await press(/^Done/);
  await done('Set done as planned', 1, async () => (await counts()).sets > before.sets, 'counted from the workout screen');
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Back to today' }).click();

  // Evening: a rough guess for dinner.
  await open('19:50');
  before = await counts();
  await press('Something else');
  await press('Rough guess');
  await press(/~650/);
  await done('Rough guess', 4, async () => (await counts()).food > before.food);

  // The AI helper (no budget in §10.3; the real numbers for the record). Demo answers, no network.
  await open('20:30');
  before = await counts();
  await press('Add something');
  steps[steps.length - 1] = '+';
  await press('Food');
  await press(/^Describe$/);
  await page.locator('[role=dialog] textarea').fill('200 g rice, 150 g salmon, some cucumber');
  await press(/^Make the list$/);
  await page.waitForTimeout(800);
  await press(/^Log it$/);
  await done('Describe it (AI helper)', '–', async () => (await counts()).food > before.food, 'plus typing the description');

  // Part B: the same without a key, through the Claude app. The answer is put on the clipboard as
  // if copied in Claude; sending in Claude and switching back aren't taps in Rack.
  await page.evaluate(() => localStorage.setItem('rack.demoKey', '0'));
  await open('20:40');
  await page.evaluate((t) => (window.rackDemoClip = t), CLAUDE_PHOTO);
  await press('Add something');
  steps[steps.length - 1] = '+';
  await press('Food');
  await press(/^Photo$/);
  steps = [];
  await press(/^Ask in the Claude app$/);
  await press(/^Paste Claude’s answer$/);
  await page.getByRole('button', { name: 'Log it' }).waitFor().catch(() => undefined); // the food database loads first
  await done('Photo of a meal, in the Claude app', '6 + sending in Claude', async () => (await page.getByRole('button', { name: 'Log it' }).count()) > 0, 'from the photo taken to the list on screen (before it: + → Food → Photo)');
  await open('20:50');
  await page.evaluate((t) => (window.rackDemoClip = t), CLAUDE_DESCRIBED);
  before = await counts();
  await press('Add something');
  steps[steps.length - 1] = '+';
  await press('Food');
  await press(/^Describe$/);
  await page.locator('[role=dialog] textarea').fill('200 g rice, 150 g salmon, some cucumber');
  await press(/^Ask in the Claude app$/);
  await press(/^Paste Claude’s answer$/);
  await press(/^Log it$/);
  await done('Describe it, in the Claude app', '–', async () => (await counts()).food > before.food, 'plus typing, and sending in Claude');

  // Stage 5 (no budgets in §10.3; the real numbers for the record).
  await open('21:00');
  before = await counts();
  await press('Progress');
  await press(/^More/);
  await press('Add waist');
  await page.locator('[role=dialog] input').first().fill('92.5');
  await press(/^Save$/);
  await done('Waist', '–', async () => (await counts()).measures > before.measures, 'plus typing the number');
  await open('21:02');
  before = await counts();
  await press('Progress');
  await press(/^More/);
  await press('Add photos');
  await press(/^Front$/);
  await press(/^Side$/);
  await press(/^Done$/);
  await done('Progress photos, front and side', '–', async () => (await counts()).measures >= before.measures + 2, 'the camera itself isn’t counted');
  await open('21:04');
  await page.evaluate(() => (window.rackDemoCopied = undefined));
  await press('Progress');
  await press(/^More/);
  await press(/Copy summary for Claude/);
  await done('Copy summary for Claude', '–', async () => !!(await page.evaluate(() => window.rackDemoCopied)), 'then paste it in Claude');
  await open('21:06');
  before = await counts();
  await press('Train');
  await press('Best times');
  await press(/^Add a note$/);
  await page.locator('[role=dialog] textarea').first().fill('Trained before work, ate at 12 and 19.');
  await press(/^Save$/);
  await done('A note on what worked', '–', async () => (await counts()).notes > before.notes, 'plus typing');

  // Stage 6 (no budgets in §10.3 either): a pot cooked the day before, the shopping list, a swim.
  await page.evaluate(async () => {
    await window.rackDemo.cookedPot('2026-12-16', 'dinner', 'Tofu', 0.4, 'rest');
    await window.rackDemo.activity('2026-12-13', 'Swim', 45, 'medium');
  });
  await page.evaluate((d) => window.rackDemo.clearMeal(d, 'dinner'), day);
  await open('19:40');
  before = await counts();
  // After a long gap the card says so, and the rest is its first offer.
  await press(/^Ate (.*, )?the rest$/);
  await done('The rest of yesterday’s pot', '–', async () => (await counts()).food > before.food);
  await open('21:10');
  await press('Eat');
  await press(/^Shopping list/);
  await done('Shopping list from the usual meals', '–', async () => (await page.getByRole('checkbox').count()) > 0);
  // 0.9: a dinner for tomorrow, chosen on the laptop or the phone, and nothing there can be "eaten" yet.
  await open('21:11');
  await press('Eat');
  await press(/^Next day$/);
  steps[steps.length - 1] = '›';
  if (await page.getByRole('button', { name: /ate it|skip/i }).count()) throw new Error('A day ahead offers "Ate it" or "Skipped".');
  await press('Plan dinner');
  steps[steps.length - 1] = 'Dinner';
  await page.locator('[role=dialog] button').filter({ hasText: /^Korean/ }).first().click();
  steps.push('Korean beef');
  await page.waitForTimeout(300);
  await done('Tomorrow’s dinner planned', '–', async () => (await page.getByText(/^Dinner, planned/).count()) > 0, 'a dish cooked as a pot: 1 more');
  await open('21:12');
  before = await counts();
  await press('Train');
  await press(/^Hike or bike$/);
  await press(/^Save$/);
  await done('Another swim like last time', '–', async () => (await counts()).activities > before.activities, 'the last one is filled in');
  await ctx.close();

  const md = [
    '# Tap budgets (§10.3), counted',
    '',
    'Made by `npm run taps` (also part of `npm run screens`) with made-up data in the browser at Pixel 9 size. Each action is done the way I’d do it, counting every tap from the moment the app is open, and the database is checked afterwards to make sure it really happened. Typing and the camera itself aren’t taps. For the Claude app, sending in Claude and switching back aren’t counted either (the budget says so).',
    '',
    '| Action | Budget | Counted | Within? | Taps | Note |',
    '|---|---|---|---|---|---|',
    ...rows.map((r) => {
      const within = !r.ok ? 'not done' : typeof r.budget === 'number' ? (r.taps <= r.budget ? 'yes' : '**OVER**') : r.budget === '–' ? '–' : r.taps <= Number(String(r.budget).split(' ')[0]) ? 'yes' : '**OVER**';
      return `| ${r.action} | ${r.budget} | ${r.taps} | ${within} | ${r.steps.join(' → ')} | ${r.note} |`;
    }),
    '',
  ].join('\n');
  const { writeFileSync } = await import('node:fs');
  writeFileSync(`${root}docs/taps.md`, md);
  console.log(`Tap counts in ${root}docs/taps.md`);
}
for (const [name, what] of loud) console.log(`LOOK AT ${name}: ${what}`);
console.log(`Screenshots in ${out}`);
