// The first weeks (§12, §13): the quick start, nothing for three weeks, then eight weeks of use, on
// the real screens at Pixel 9 size with a made-up person: the Re-entry and the first weeks of the
// Cut with its heavy sets. At least one meal a day goes through the search. Beside it runs the
// first day, all by taps (scripts/first-day.mjs).
// On every visit it checks what must always hold (scripts/lived.mjs), every evening that the diary
// has what was really eaten, and over the weeks that the weights fit what the person can lift.
// Run: npm run fourweeks. DAYS=14 runs fewer days, ONLY=weeks or first-day one of the two.
// ANSWER="Not logging" (or Ill) answers the welcome-back question differently.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { firstDay } from './first-day.mjs';
import { add, atTheLimit, BACK, live } from './lived.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}.cache/four-weeks${process.env.ANSWER ? `-${process.env.ANSWER.toLowerCase().replace(' ', '-')}` : ''}`;
const DAYS = Number(process.env.DAYS ?? 56);

/** What I type into the search, with the grams. Every breakfast, on Wednesdays the lunch instead. */
const BREAKFASTS = [
  [['haferflocken', 90], ['skyr', 250]],
  [['vollkornbrot', 120], ['gouda', 50]],
  [['müsli', 90], ['milch', 250]],
  [['brötchen', 120], ['ei', 120]],
  [['magerquark', 300], ['honig', 40]],
];
const LUNCHES = [
  [['reis gekocht', 250], ['lachs', 150]],
  [['nudeln gekocht', 300], ['tomatensauce', 150]],
  [['kartoffeln', 350], ['quark', 200]],
];
const TRAINING = ['upper-a', 'lower-a', 'upper-b', 'lower-b'];
/** The same limits as in the simulation (src/engine/simulate.test.ts). From 25 reps on Rack offers something harder. */
const EASY_IN_A_ROW = 6;
const MOST_REPS = 25;
const ALL_PLATES = 80;
/** In this week of the Cut a heavy set may have at most this many left (was week 5 and 7 until 30 December 2026). */
const HEAVY_WEEKS = 4;
const HEAVY_LEFT = 6;
/** The workout, counted from 0, I'm very sore for. */
const VERY_SORE = 5;
/** §5.4 (31 December 2026) the easy weeks: how many sets of a normal week at most, and how many must be left in every set. */
const EASY = [{ share: 0.6, left: 5 }, { share: 0.8, left: 3 }, { share: 0.95, left: 0 }];

async function eightWeeks(browser, url) {
  const me = await live(browser, url, out, 'eight-weeks', { quick: true });
  const { page, press, has, look, say, bad, words, visit, shot } = me;
  /** Every workout: the day, the phase that morning and every set. */
  const trained = [];
  try {
    await me.quickStart('2026-12-21', '20:00', 88, '4–8 weeks ago');
    let phase = '';
    /** The phase I chose the evening before. */
    let ended = '';
    let cutFrom = Infinity;
    for (let i = 0; i < DAYS; i++) {
      const day = add(BACK, i);
      const weekday = (new Date(`${day}T12:00Z`).getUTCDay() + 6) % 7;
      const ate = [];
      const meal = async (id, name, kcal, protein) => {
        await page.evaluate((a) => window.rackDemo.meal(...a), [day, id, name, kcal, protein]);
        ate.push({ name, kcal, protein });
      };
      let t = await visit(day, '07:40');
      if (i === 0) {
        say(t.slice(0, 200));
        await press(process.env.ANSWER ?? 'Away');
        await page.waitForTimeout(300);
        say(`after the answer: ${(await look('Today')).slice(0, 260)}`);
      }
      const now = t.split(' | ').find((x) => /week \d|paused/i.test(x)) ?? '';
      if (ended && !now.startsWith(`${ended}, week 1`)) bad(`${ended} was chosen last night, but this morning says “${now}”`);
      if (now.startsWith('Cut') && cutFrom === Infinity) cutFrom = trained.length;
      ended = '';
      if (now !== phase) say(`phase: ${(phase = now)}`);
      const cut = trained.length >= cutFrom;
      // Weigh-in: a slow loss in the Cut, with the scale's daily noise; two mornings a week forgotten.
      const kg = Math.round((88.4 - Math.max(0, i - 21) * 0.07 + [0.3, -0.4, 0.1, 0.5, -0.2, -0.5, 0.2][(i * 3) % 7]) * 10) / 10;
      if (i === 1 && (await has('Save'))) await press('Save');
      else if (weekday !== 2 && weekday !== 5) await page.evaluate(([d, k]) => window.rackDemo.weigh(d, k), [day, kg]);

      // One meal a day by search: breakfast, on Wednesdays lunch.
      const search = async (id, foods) => {
        await press('Eat');
        await page.getByRole('button', { name: new RegExp(`^(Add|Log|Plan) ${id}`) }).first().click();
        await me.inSheet('Search food');
        for (const [word, grams] of foods) ate.push(await me.findFood(word, grams));
        if (i < 2 && (await me.sheet().getByRole('button', { name: 'It varies' }).count())) await me.inSheet('It varies');
        await me.inSheet('Done');
      };
      if (weekday !== 2) await search('breakfast', BREAKFASTS[i % BREAKFASTS.length]);
      else await meal('breakfast', 'Oats with skyr', 520, 32);
      if (i < 10) say(`by search: ${ate.filter((x) => x.grams).map((x) => `${x.grams} g ${x.name}`).join(', ')}`);

      // Lunch: logged on most days, one forgotten a week.
      t = await visit(day, '12:50');
      if (await has(/review/i)) say(`review offered: ${t.slice(0, 120)}`);
      if (weekday === 2) await search('lunch', LUNCHES[Math.floor(i / 7) % LUNCHES.length]);
      else if (weekday === 3) {
        await press(/^(Something else|Add lunch)$/);
        await press('Rough guess');
        await press(/~650/);
        ate.push({ name: 'rough guess', kcal: 650, protein: NaN });
      } else if (weekday !== 5) await meal('lunch', 'Chicken wrap', cut ? 640 : 820, 42);

      // Training on Monday, Tuesday, Thursday and Friday. By hand: the first two, one very sore in the second
      // easy week, and the first two with a heavy set in the Cut.
      if ([0, 1, 3, 4].includes(weekday)) {
        const n = trained.length;
        t = await visit(day, '17:40');
        let sets;
        const sore = n === VERY_SORE;
        if (n < 2 || sore || (cut && n < cutFrom + 2)) sets = (await me.workout({ 0: { before: { 'Bench press': 'unknown' } }, 1: { easy: { 'Back squat': 50 }, sore: 'A bit' }, [VERY_SORE]: { sore: 'Very' } }[n])).sets;
        else sets = await page.evaluate((x) => window.rackDemo.train(x), TRAINING[n % 4]);
        if (sore) for (const name of new Set(sets.map((s) => s.name))) if (sets.filter((s) => s.name === name && s.kind !== 'warmup').length !== 1) bad(`${name}: more than one set on a very sore day`);
        trained.push({ day, phase, sets, by: TRAINING[n % 4], sore });
        await meal('snack', 'Skyr with banana', 260, 28);
      }

      t = await visit(day, '20:10');
      // Whatever Rack asks besides the meals: the review, the end of a phase, the plan, yesterday.
      if ((await has('Look at the week')) || (await has('Open the weekly review'))) {
        await press((await has('Look at the week')) ? 'Look at the week' : 'Open the weekly review');
        await page.waitForTimeout(300);
        const review = await look('Review');
        say(`REVIEW: ${review.slice(0, 900)}`);
        // This person gets stronger every week.
        const down = / ([^|.]*) down\./.exec(review)?.[1];
        if (down) bad(`the review says ${down} went down, for someone who gets stronger`);
        for (const no of ['Not this week', 'Keep it as it is', 'Leave it as it is']) if (await has(no)) await press(no);
        await press('Done');
        await me.loaded();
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
        // Answered: the question is gone the same evening, and Today says what's settled. Up to 3 seconds, the computer may be busy.
        await page.getByText(/ from tomorrow/).first().waitFor({ timeout: 3000 }).catch(() => {});
        const after = await look('Today');
        ended = /([A-Z][a-z-]+) from tomorrow/.exec(after)?.[1] ?? '';
        if (await has(/^The .* ends/)) bad('the end of the phase is asked again right after the answer');
        if (!ended) bad(`nothing says what starts tomorrow: ${after.slice(0, 200)}`);
        const said = await words('[role=status]');
        if (!said.startsWith(`${ended} starts tomorrow.`) || !said.includes('Undo')) bad(`the answer's message doesn't say what happens: ${said.slice(0, 200)}`);
      }
      if (weekday !== 6) await meal('dinner', 'Salmon rice', (cut ? 880 : 1120) + (i % 4) * 60, 58);
      t = await visit(day, '22:15');
      if (ended && (await has(/^The .* ends/))) bad('the end of the phase is asked again later the same evening');
      say(t.slice(0, 330));
      // The day's numbers against what was really eaten.
      await press('Eat');
      await page.waitForTimeout(120);
      const { kcal, protein, text } = await me.eaten();
      const real = ate.reduce((a, x) => a + x.kcal, 0);
      if (!(Math.abs(kcal - real) <= 3)) bad(`the diary says ${kcal} kcal, I ate ${Math.round(real)}: ${text.slice(0, 300)}`);
      const grams = ate.reduce((a, x) => a + x.protein, 0);
      if (!Number.isNaN(grams) && !(Math.abs(protein - grams) <= 2)) bad(`the diary says ${protein} g protein, I ate ${Math.round(grams)}`);
      // Once a week, every main screen.
      if (weekday === 6) {
        for (const tab of ['Train', 'Eat', 'Progress']) {
          await press(tab);
          await page.waitForTimeout(200);
          const s = await look(tab);
          const lately = /([\d.]+) a week lately/.exec(s)?.[1];
          if (lately) say(`goal: ${lately} a week lately`);
          if (tab !== 'Eat') say(`${tab}: ${s.slice(0, 500)}`);
          await shot(`week${Math.floor(i / 7) + 1}-${tab.toLowerCase()}`);
        }
      }
    }
  } catch (e) {
    bad(`stopped: ${e.message.split('\n').slice(0, 3).join(' ')}; on screen: ${(await words()).slice(0, 500)}`);
    await shot('stopped', false);
  }
  weights(me, trained);
  await me.close();
  return me;
}

/** The weights over the weeks: every exercise, workout by workout, with what was really left. */
function weights({ say, bad }, trained) {
  const by = new Map();
  for (const w of trained) for (const n of new Set(w.sets.map((s) => s.name))) {
    const key = `${n}, ${w.by}`;
    const mine = w.sets.filter((s) => s.name === n && s.kind !== 'warmup');
    by.set(key, [...(by.get(key) ?? []), `${mine.map((s) => `${s.kind === 'calibration' ? '?' : ''}${s.weight ?? s.band ?? ''}×${s.reps}${s.reps < s.planned ? `/${s.planned}` : ''}`).join(' ')} (${mine.at(-1).room})`]);
  }
  for (const [k, v] of by) say(`${k}: ${v.join('  ·  ')}`);
  for (const w of trained) for (const t of atTheLimit(w.sets)) bad(`${w.day}, ${t}`);

  // The easy weeks: a slow start, no week with more sets than the next one, and never close to the limit.
  const real = (w) => w.sets.filter((s) => s.kind !== 'warmup');
  const weekly = [];
  for (const w of trained) {
    const k = Math.floor((Date.parse(w.day) - Date.parse(BACK)) / (7 * 86_400_000));
    weekly[k] = (weekly[k] ?? 0) + real(w).length;
    const easy = w.phase.startsWith('Re-entry') && EASY[k];
    for (const s of easy ? real(w) : []) if (s.room < easy.left) bad(`${w.day}, ${s.name}: ${s.weight ?? s.band ?? ''} × ${s.reps} with ${s.room} left in easy week ${k + 1}, at least ${easy.left}`);
  }
  say(`sets a week: ${weekly.join(', ')}`);
  const normal = weekly[5];
  if (normal) for (const [k, e] of EASY.entries()) if (weekly[k] > normal * e.share + 0.5) bad(`easy week ${k + 1} has ${weekly[k]} sets, a normal week ${normal}`);

  // Do the weights fit this person? Every exercise by itself, whichever workout it came up in.
  const byName = new Map();
  for (const w of trained) for (const n of new Set(w.sets.map((s) => s.name))) {
    const mine = w.sets.filter((s) => s.name === n && s.kind !== 'warmup' && s.kind !== 'calibration');
    // The easy weeks are easy on purpose.
    if (mine.length && !w.phase.startsWith('Re-entry')) byName.set(n, [...(byName.get(n) ?? []), { day: w.day, cut: w.phase.startsWith('Cut'), mine }]);
  }
  let short = 0;
  let all = 0;
  for (const [n, sessions] of byName) {
    let easy = 0;
    let before;
    for (const x of sessions) {
      const last = x.mine.at(-1);
      all++;
      if (last.kind !== 'lighter' && last.reps < last.aim[0]) short++;
      // 5 or more left again and again, and nothing harder came: no more weight, band or reps.
      const harder = !before || last.weight > before.weight || last.band !== before.band || last.planned > before.planned;
      easy = last.room >= 5 && last.reps < MOST_REPS && last.weight !== ALL_PLATES && !harder ? easy + 1 : 0;
      before = last;
      if (easy === EASY_IN_A_ROW) bad(`${n}: 5 or more left ${easy} times in a row by ${x.day}, and nothing harder came`);
    }
    // The heavy set closes in on 1–3 left, a step a week: in the fourth week of the Cut it has to be near.
    const heavy = sessions.filter((x) => x.cut && x.mine.some((s) => s.kind === 'heavy')).at(HEAVY_WEEKS - 1);
    const top = heavy?.mine.find((s) => s.kind === 'heavy');
    if (top && top.weight < ALL_PLATES && top.room > HEAVY_LEFT) bad(`${n}: the heavy set ${top.weight} kg × ${top.reps} still has ${top.room} more in it in week ${HEAVY_WEEKS} of the Cut`);
  }
  say(`below the range: ${short} of ${all}`);
  if (short > all * 0.12) bad(`${short} of ${all} exercises ended below the range`);
}

await build({ root, logLevel: 'error', build: { outDir: `${out}/site`, emptyOutDir: true } });
const server = await preview({ root, logLevel: 'error', build: { outDir: `${out}/site` }, preview: { port: 5240, strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const began = Date.now();
const only = process.env.ONLY;
const lives = await Promise.all([only !== 'first-day' && eightWeeks(browser, url), only !== 'weeks' && firstDay(browser, url, out)]);
const wrong = lives.flatMap((l) => (l ? l.wrong : []));
console.log(wrong.length ? [...new Set(wrong)].join('\n') : 'Nothing wrong found.');
console.log(`${Math.round((Date.now() - began) / 1000)} s, day by day in ${out}/eight-weeks.txt and first-day.txt`);
await browser.close();
await server.close?.();
process.exitCode = wrong.length ? 1 : 0;
