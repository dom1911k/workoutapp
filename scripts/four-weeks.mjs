// The way I'll really start (§13): quick start on 21 December, nothing for four weeks, back on
// Monday 18 January, then four weeks of use, on the real screens at Pixel 9 size with made-up data.
// On every visit it checks what must always hold: one big card on Today and at most 6 rows under it,
// one apricot button, no meal time anywhere, no broken numbers, nothing wider than the screen, no errors. Run: npm run fourweeks
// ANSWER="Not logging" (or Ill) answers the welcome-back question differently.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}.cache/four-weeks${process.env.ANSWER ? `-${process.env.ANSWER.toLowerCase().replace(' ', '-')}` : ''}`;
mkdirSync(out, { recursive: true });
await build({ root, logLevel: 'error', build: { outDir: `${out}/site`, emptyOutDir: true } });
const server = await preview({ root, logLevel: 'error', build: { outDir: `${out}/site` }, preview: { port: 5240, strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, timezoneId: 'Europe/Berlin', locale: 'en-GB' });
ctx.setDefaultTimeout(5000);
await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
const page = await ctx.newPage();

const began = Date.now();
const diary = [];
const wrong = [];
let day = '2026-12-21';
let time = '20:00';
const say = (t) => diary.push(`${day} ${time}  ${t}`);
const bad = (t) => (wrong.push(`${day} ${time}  ${t}`), say(`WRONG: ${t}`));
page.on('pageerror', (e) => bad(`error: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && bad(`error: ${m.text().slice(0, 200)}`));

const add = (d, n) => new Date(new Date(`${d}T12:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first();
const has = async (name) => (await page.getByRole('button', { name, exact: typeof name === 'string' }).count()) > 0;
const press = async (name) => {
  await button(name).click();
  await page.waitForTimeout(60);
};
const words = (sel = 'main') => page.evaluate((s) => (document.querySelector(s) ?? document.body).innerText.replace(/\n+/g, ' | '), sel);

/** What must hold on every screen. */
async function look(where) {
  const f = await page.evaluate(() => {
    const seen = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const probe = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'color:var(--color-accent)' }));
    const rgb = getComputedStyle(probe).color;
    probe.remove();
    const main = document.querySelector('main') ?? document.body;
    return {
      text: main.innerText,
      heroes: main.querySelectorAll('section.on-hero').length,
      // The rows of "Also today".
      rows: [...main.querySelectorAll('section')].find((s) => s.innerText.startsWith('Also today'))?.querySelectorAll('.rows > div').length ?? 0,
      apricot: [...main.querySelectorAll('button')].filter((b) => seen(b) && getComputedStyle(b).backgroundColor === rgb).map((b) => b.innerText.replace(/\s+/g, ' ')),
      wide: document.documentElement.scrollWidth - innerWidth,
    };
  });
  const broken = f.text.match(/.{0,30}(\bNaN\b|undefined|Infinity|\bnull\b|\[object).{0,30}/);
  if (broken) bad(`${where}: “${broken[0]}”`);
  if (!f.text.trim()) bad(`${where}: empty`);
  if (f.wide > 0) bad(`${where}: ${f.wide} px wider than the screen`);
  if (f.apricot.length > 1) bad(`${where}: ${f.apricot.length} apricot buttons (${f.apricot.join(', ')})`);
  if (where === 'Today' && (f.heroes !== 1 || f.rows > 6)) bad(`Today: ${f.heroes} big cards, ${f.rows} rows`);
  if (/around \d\d:\d\d|Planned \d\d:\d\d|at 16:30/.test(f.text)) bad(`${where}: a meal or workout time (${f.text.slice(0, 200)})`);
  return f.text.replace(/\n+/g, ' | ');
}
async function visit(t) {
  time = t;
  await page.clock.setFixedTime(new Date(`${day}T${t}:00+01:00`));
  await page.goto(url);
  // Loaded: something is there and the grey placeholders are gone. A day that's done has no card.
  await page.waitForFunction(() => document.querySelector('main')?.innerText.trim() && !document.querySelector('.skeleton'));
  await page.waitForTimeout(60);
  return look('Today');
}

/** A whole workout by tapping, as planned. */
async function workout() {
  await press(/^Get ready/);
  await page.waitForSelector('text=Feeling ok today');
  await look('Start');
  await press(/^Start /);
  await page.waitForSelector('[data-kind]');
  let taps = 0;
  for (; taps < 150; taps++) {
    if (await has('Skip rest')) {
      await press('Skip rest');
      continue;
    }
    const done = button(/^Done/);
    if (!(await done.count())) break;
    // Finding the weight: plenty left on a light bar, 3 on a heavier one, as a person would say.
    const now = await words();
    const kg = Number(/Done as planned \| ([\d.]+) kg/.exec(now)?.[1] ?? 0);
    const left = page.getByRole('radio', { name: /finding the weight/i.test(now) && kg < 40 ? '5+' : '3', exact: true });
    if (await left.count()) await left.first().click();
    if (taps % 8 === 0) await look('Workout');
    await done.click();
    await page.waitForTimeout(70);
  }
  if (taps === 150) return bad('the workout never ends');
  await press('Finish');
  await page.waitForTimeout(300);
  say(`workout by hand, ${taps} taps: ${(await look('End')).slice(0, 260)}`);
}

try {
  // Monday 21 December: the quick start, as on my phone.
  await page.clock.setFixedTime(new Date(`${day}T20:00:00+01:00`));
  await page.goto(url);
  await page.waitForFunction(() => window.rackDemo);
  await press('Start fresh');
  await page.getByLabel('Height').fill('183');
  await page.getByLabel('Born in').fill('1991');
  await page.getByLabel('Weight now').fill('88');
  for (const r of ['Male', 'Some']) await page.getByRole('radio', { name: r, exact: true }).click();
  for (const b of ['Next', 'Next', 'Next', 'No, all fine']) await press(b);

  // Four weeks later.
  const back = '2027-01-18';
  let sessions = 0;
  let phase = '';
  /** The phase I chose the evening before. */
  let ended = '';
  for (let i = 0; i < Number(process.env.DAYS ?? 28); i++) {
    day = add(back, i);
    const weekday = i % 7;
    let t = await visit('07:40');
    if (i === 0) {
      say(t.slice(0, 200));
      await press(process.env.ANSWER ?? 'Away');
      await page.waitForTimeout(300);
      say(`after the answer: ${(await look('Today')).slice(0, 260)}`);
    }
    const now = t.split(' | ').find((x) => /week \d|paused/i.test(x)) ?? '';
    if (ended && !now.startsWith(`${ended}, week 1`)) bad(`${ended} was chosen last night, but this morning says “${now}”`);
    ended = '';
    if (now !== phase) say(`phase: ${(phase = now)}`);
    // Weigh-in: a slow loss, with the scale's daily noise; two mornings a week forgotten.
    const kg = Math.round((88.4 - Math.max(0, i - 21) * 0.07 + [0.3, -0.4, 0.1, 0.5, -0.2, -0.5, 0.2][(i * 3) % 7]) * 10) / 10;
    if (i === 1 && (await has('Save'))) await press('Save');
    else if (weekday !== 2 && weekday !== 5) await page.evaluate(([d, k]) => window.rackDemo.weigh(d, k), [day, kg]);
    await page.evaluate(([d, k]) => window.rackDemo.meal(d, 'breakfast', 'Oats with skyr', 540 + (k % 3) * 30, 30), [day, i]);

    // Lunch: logged on most days, one forgotten a week.
    t = await visit('12:50');
    if (await has(/review/i)) say(`review offered: ${t.slice(0, 120)}`);
    if (weekday === 3) await press(/^(Something else|Add lunch)$/).then(() => press('Rough guess')).then(() => press(/~650/));
    else if (weekday !== 5) await page.evaluate((d) => window.rackDemo.meal(d, 'lunch', 'Chicken wrap', 680, 38), day);

    // Training on Monday, Tuesday, Thursday and Friday. The first two and one in the Cut by hand.
    if ([0, 1, 3, 4].includes(weekday)) {
      t = await visit('17:40');
      if (i === 0 || i === 1 || i === 21) await workout();
      else {
        const id = ['upper-a', 'lower-a', 'upper-b', 'lower-b'][sessions % 4];
        await page.evaluate((x) => window.rackDemo.session(x), id);
      }
      sessions++;
    }

    t = await visit('20:10');
    // Whatever Rack asks besides the meals: the review, the end of a phase, the plan, yesterday.
    if ((await has('Look at the week')) || (await has('Open the weekly review'))) {
      await press((await has('Look at the week')) ? 'Look at the week' : 'Open the weekly review');
      await page.waitForTimeout(300);
      say(`REVIEW: ${(await look('Review')).slice(0, 900)}`);
      for (const no of ['Not this week', 'Keep it as it is', 'Leave it as it is']) if (await has(no)) await press(no);
      await press('Done');
      await page.waitForTimeout(250);
      await look('Today');
    }
    if (await has(/^Your plan/)) {
      await press(/^Your plan/);
      await page.waitForTimeout(150);
      await press('Looks good');
    }
    if (await has(/^The .* ends/)) {
      await press(/^The .* ends/);
      await page.waitForTimeout(150);
      say(`END OF PHASE: ${(await look('Today')).slice(0, 420)}`);
      await press(/^On to /);
      await page.waitForTimeout(250);
      // Answered: the question is gone the same evening, and Today says what's settled.
      const after = await look('Today');
      ended = /([A-Z][a-z-]+) from tomorrow/.exec(after)?.[1] ?? '';
      if (await has(/^The .* ends/)) bad('the end of the phase is asked again right after the answer');
      if (!ended) bad(`nothing says what starts tomorrow: ${after.slice(0, 200)}`);
      const said = await words('[role=status]');
      if (!said.startsWith(`${ended} starts tomorrow.`) || !said.includes('Undo')) bad(`the answer's message doesn't say what happens: ${said.slice(0, 200)}`);
    }
    if (weekday !== 6) await page.evaluate(([d, k]) => window.rackDemo.meal(d, 'dinner', 'Salmon rice', 900 + (k % 4) * 60, 48), [day, i]);
    t = await visit('22:15');
    if (ended && (await has(/^The .* ends/))) bad('the end of the phase is asked again later the same evening');
    say(t.slice(0, 330));
    // Once a week, every main screen.
    if (weekday === 6) {
      for (const tab of ['Train', 'Eat', 'Progress']) {
        await press(tab);
        await page.waitForTimeout(200);
        const s = await look(tab);
        // Every workout done since the first one: a vacation before it mustn't pull the average down.
        const lately = /([\d.]+) a week lately/.exec(s)?.[1];
        if (lately) say(`goal: ${lately} a week lately`);
        if (lately && lately !== '4') bad(`${tab}: “${lately} a week lately” with 4 of 4 every week`);
        if (tab !== 'Eat') say(`${tab}: ${s.slice(0, 500)}`);
        await page.screenshot({ path: `${out}/week${(i + 1) / 7}-${tab.toLowerCase()}.png`, fullPage: true });
      }
    }
  }
} catch (e) {
  bad(`stopped: ${e.message.split('\n').slice(0, 3).join(' ')} — on screen: ${(await words()).slice(0, 500)}`);
  await page.screenshot({ path: `${out}/stopped.png` });
}
writeFileSync(`${out}/diary.txt`, diary.join('\n'));
console.log(wrong.length ? [...new Set(wrong)].join('\n') : 'Nothing wrong found.');
console.log(`${Math.round((Date.now() - began) / 1000)} s, day by day in ${out}/diary.txt`);
await browser.close();
await server.close?.();
process.exitCode = wrong.length ? 1 : 0;
