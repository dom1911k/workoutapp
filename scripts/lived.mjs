// Using Rack the way a person would, on the real screens at Pixel 9 size, for scripts/four-weeks.mjs
// and scripts/first-day.mjs: what must hold on every screen, a food by search, a whole workout by
// taps. The person is made up, but their strength is real to them: how many reps they manage and how
// many more they had left comes from what they can lift, not from what the app planned.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
/** The food table itself, to check the diary against: German name → kcal and protein per 100 g. */
export const table = new Map(JSON.parse(readFileSync(`${root}src/data/bls-4.0.json`, 'utf8')).map((r) => [r[1], { kcal: r[3], protein: r[4] }]));
export const add = (d, n) => new Date(new Date(`${d}T12:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export const num = (t) => Number(String(t).replaceAll(',', ''));

/**
 * What they can lift once on the day they come back, in kg (per hand where there are two). For
 * bands and the help of one: what each band feels like. For bodyweight: how many reps.
 */
export const LIFTS = {
  'Bench press': { max: 70 }, 'Paused bench press': { max: 66 }, 'Close-grip bench press': { max: 63 },
  'Overhead press': { max: 45 }, 'Back squat': { max: 90 }, 'Front squat': { max: 70 }, 'Paused squat': { max: 82 },
  Deadlift: { max: 115 }, 'Romanian deadlift': { max: 92 }, 'Barbell row': { max: 65 },
  'Seated dumbbell shoulder press': { max: 20.5 }, 'Standing dumbbell press': { max: 19.5 }, 'Dumbbell bench press': { max: 27 },
  'Dumbbell curl': { max: 15 }, 'Hammer curl': { max: 16 }, 'Barbell curl': { max: 34 },
  'Overhead dumbbell extension': { max: 16.5 }, 'One-arm overhead extension': { max: 10 }, 'Dumbbell skull crusher': { max: 13 },
  'Bent-over dumbbell reverse fly': { max: 7 }, 'Dumbbell lateral raise': { max: 9 },
  'Dumbbell split squat': { max: 24 }, 'Rear-foot-elevated split squat': { max: 21 }, 'Dumbbell reverse lunge': { max: 24 }, 'Dumbbell step-up': { max: 24 },
  'Dumbbell hip thrust': { max: 45 }, 'Barbell hip thrust': { max: 120 }, 'Goblet squat': { max: 45 }, 'One-arm dumbbell row': { max: 34 },
  'Band pull-apart': { max: 14, bands: { green: 6, red: 9, black: 13 } }, 'Band face pull': { max: 22, bands: { green: 9, red: 14, black: 20 } },
  'Band row': { max: 34, bands: { green: 12, red: 20, black: 30 } }, 'Band lat pulldown': { max: 34, bands: { green: 12, red: 20, black: 30 } },
  'Band curl': { max: 20, bands: { green: 8, red: 13, black: 18 } }, 'Band triceps pushdown': { max: 22, bands: { green: 9, red: 14, black: 20 } },
  'Band leg curl': { max: 26, bands: { green: 9, red: 14, black: 20 } }, 'Push-up with a band': { max: 26, bands: { green: 16, red: 20, black: 25 } }, 'One-leg calf raise': { max: 40 },
  'Pallof press': { max: 22, bands: { green: 8, red: 13, black: 19 } },
  // More help from the thicker band, so the thin one is the hard one.
  'Band-assisted pull-up': { max: 80, bands: { black: 58, red: 67, green: 75 } },
  'Dead bug': { reps: 13 }, 'Push-up': { reps: 15 }, 'Push-up, hands on the bench': { reps: 25 }, 'Push-up, feet on the bench': { reps: 11 }, 'Hanging knee raise': { reps: 12 }, Plank: { reps: 50, seconds: true }, 'Side plank': { reps: 32, seconds: true }, 'Pull-up': { reps: 3 }, 'Chin-up': { reps: 4 }, 'Inverted row': { reps: 9 },
};
/** The day their training starts again: from there they get stronger, quicker at first. */
export const BACK = '2027-01-12';

/** Runs in the page: how many of the planned reps they manage, how many more they really had in them, and what they'd answer (0–5, where 10+ can be answered also 10). */
function manage(lifts, back, x) {
  const l = lifts[x.name];
  if (!l) throw new Error(`the made-up person has no strength for “${x.name}”`);
  const days = Math.max(0, (Date.parse(x.day) - Date.parse(back)) / 86_400_000);
  const stronger = 1 + 0.015 * Math.min(6, days / 7) + 0.008 * Math.max(0, days / 7 - 6);
  // Good days and bad ones, at most 2 % either way, and every set done takes a little away from the next.
  const form = 1 + 0.02 * Math.sin(days * 1.7);
  const load = l.bands ? l.bands[x.band] : x.weight;
  const can = Math.max(1, Math.floor((l.max ? 30 * ((l.max * stronger * form) / load - 1) : l.reps * (2 * stronger - 1) * form) * (1 - 0.05 * x.before)));
  const reps = x.kind === 'warmup' ? x.reps : Math.max(1, Math.min(x.reps, can));
  return { reps, room: can - reps, left: x.ten && can - reps >= 10 ? 10 : Math.max(0, Math.min(5, can - reps)), max: l.max && l.max * stronger };
}
/** The answer as the button says it: a set to find the weight has "5–9" and "10+", every other one "5+". */
const inWords = (s, ten = s.ten) => ({ 5: ten ? '5–9' : '5+', 10: '10+' })[s.left] ?? String(s.left);
/** §5.3: a set to find the weight must never be a failed one, nor one with nothing left. */
export const atTheLimit = (sets) => sets.filter((s) => s.kind === 'calibration' && (s.reps < s.planned || s.room <= 0)).map((s) => `${s.name}: a set to find the weight ended at the limit, ${s.weight} kg × ${s.reps} of ${s.planned} with ${s.room} left`);

/** One phone with an empty Rack on it. `quick`: sheets don't slide in (the phone's own "remove animations"). */
export async function live(browser, url, out, name, { quick = false } = {}) {
  mkdirSync(out, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, timezoneId: 'Europe/Berlin', locale: 'en-GB', reducedMotion: quick ? 'reduce' : 'no-preference' });
  ctx.setDefaultTimeout(5000);
  await ctx.addInitScript(() => localStorage.setItem('rack.demo', '1'));
  await ctx.addInitScript(`window.rackMe = (${manage}).bind(null, ${JSON.stringify(LIFTS)}, '${BACK}')`);
  const page = await ctx.newPage();
  const diary = [];
  const wrong = [];
  let day = '';
  /** The clock, in ms. It stands still between steps and is moved by hand. */
  let clock = 0;
  const time = () => new Date(clock).toLocaleTimeString('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
  const at = async (ms) => {
    clock = ms;
    await page.clock.setFixedTime(new Date(ms));
  };
  const say = (t) => diary.push(`${day} ${time()}  ${t}`);
  const bad = (t) => (wrong.push(`${name}, ${day} ${time()}  ${t}`), say(`WRONG: ${t}`));
  page.on('pageerror', (e) => bad(`error: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && bad(`error: ${m.text().slice(0, 200)}`));

  const button = (n) => page.getByRole('button', { name: n, exact: typeof n === 'string' }).first();
  const has = async (n) => (await page.getByRole('button', { name: n, exact: typeof n === 'string' }).count()) > 0;
  const press = async (n) => {
    await button(n).click();
    await page.waitForTimeout(60);
  };
  const sheet = () => page.locator('[role=dialog]').last();
  const inSheet = async (n, role = 'button') => {
    await sheet().getByRole(role, { name: n }).first().click();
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
  const loaded = async () => {
    await page.waitForFunction(() => document.querySelector('main')?.innerText.trim() && !document.querySelector('.skeleton'));
    await page.waitForTimeout(60);
  };
  /** Open Rack on this day at this time. */
  async function visit(d, t) {
    day = d;
    await at(Date.parse(`${d}T${t}:00+01:00`));
    await page.goto(url);
    // Loaded: something is there and the grey placeholders are gone. A day that's done has no card.
    await loaded();
    return look('Today');
  }
  const minutes = (n) => at(clock + n * 60_000);
  const shot = (n, fullPage = true) => page.screenshot({ path: `${out}/${n}.png`, fullPage });

  /** The empty install: quick start as on my phone, every step by hand. `last`: when I last trained regularly. */
  async function quickStart(d, t, weight, last = '4–8 weeks ago') {
    day = d;
    await at(Date.parse(`${d}T${t}:00+01:00`));
    await page.goto(url);
    await page.waitForFunction(() => window.rackDemo);
    await press('Start fresh');
    await page.getByLabel('Height').fill('183');
    await page.getByLabel('Born in').fill('1991');
    await page.getByLabel('Weight now').fill(String(weight));
    for (const r of ['Male', 'Some']) await page.getByRole('radio', { name: r, exact: true }).click();
    for (const b of ['Next', 'Next']) await press(b);
    await page.getByRole('radio', { name: last, exact: true }).click();
    if (last === '4–8 weeks ago' && !(await words('body')).includes('3 easy weeks, then the Cut.')) bad(`“${last}” doesn't say what follows`);
    for (const b of ['Next', 'No, all fine']) await press(b);
  }

  /**
   * A food by search in the open sheet: type a word, take the first hit, type the grams. Gives back
   * what I really ate, from the food table and not from the screen, and checks what the screen says.
   */
  async function findFood(word, grams, meant) {
    await page.getByLabel('Search foods').fill(word);
    const row = sheet().getByRole('button').filter({ hasText: 'per 100 g' }).first();
    const lines = (await row.innerText()).split('\n');
    const german = lines.find((l) => table.has(l)) ?? lines.find((l) => table.has(l.replace(/\s*(raw\/dry|cooked)$/, '')));
    const food = german && table.get(german);
    if (!food) throw new Error(`“${word}”: the first hit isn't in the food table (${lines.join(' / ')})`);
    if (meant && german !== meant) bad(`“${word}” finds “${german}” first, not “${meant}”`);
    await row.click();
    await page.getByLabel('Amount').fill(String(grams));
    // Foods come one after the other, also when the clock stands still between them.
    await minutes(1);
    const ate = { name: german, grams, kcal: (food.kcal * grams) / 100, protein: (food.protein * grams) / 100 };
    const go = sheet().getByRole('button', { name: /^(Log|Add), [\d,]+ kcal/ });
    const says = num(/([\d,]+) kcal/.exec(await go.innerText())[1]);
    if (Math.abs(says - ate.kcal) > 1) bad(`${grams} g of ${german}: the button says ${says} kcal, the table ${ate.kcal.toFixed(1)}`);
    await go.click();
    await page.waitForTimeout(60);
    return ate;
  }

  /** What's on the workout screen right now. */
  const setScreen = () =>
    page.evaluate(() => {
      const seen = (e) => e && e.getClientRects().length > 0;
      const b = (t) => [...document.querySelectorAll('button')].find((x) => seen(x) && x.innerText.trim().startsWith(t));
      const kind = document.querySelector('[data-kind]');
      const value = (l) => kind?.querySelector(`button[aria-label^="${l}:"]`)?.innerText.trim();
      const question = document.querySelector('[role=radiogroup][aria-label^="How many more"]');
      const h1 = document.querySelector('h1')?.innerText ?? '';
      return {
        rest: b('Skip rest') ? (document.querySelector('[role=timer]')?.innerText ?? '0:00') : undefined,
        ask: !!question,
        // In the sets to find a weight, 10+ is an answer too.
        ten: !!question && question.innerText.includes('10+'),
        // Without my answer the last set counts as what the plan aimed for, and that's already chosen.
        chosen: question?.querySelector('[aria-checked=true]')?.innerText.trim(),
        kind: kind?.dataset.kind,
        // In a pair the names stand side by side and the heading counts the sets.
        name: document.querySelector('[aria-current=step] span')?.innerText ?? h1,
        count: document.querySelector('[aria-current=step]') ? h1 : (document.querySelector('h1')?.parentElement?.innerText.split('\n')[1] ?? ''),
        weight: value('weight'),
        reps: value('reps') ?? value('seconds'),
        aim: kind && Number(/, aim (\d+)/.exec(kind.innerText)?.[1] ?? 0),
        left: Number(/about (\d+) min left/.exec(document.body.innerText)?.[1] ?? NaN),
        end: h1 === 'That was the last set',
        done: seen(b('Done')),
      };
    });
  const sig = (s) => JSON.stringify([s.rest !== undefined, s.kind, s.name, s.count, s.weight, s.reps, s.end]);

  /**
   * A whole workout by tapping: warm-up sets, finding a weight, "how many more?" and every rest.
   * `before`: what to answer to "What could you lift before?", by lift: [kg, reps], 'unknown', or
   * nothing for a lift that's left open. `easy`: kg for "What would you manage for 8, easily?".
   * `sore`: "A bit" or "Very", where an easy week asks. Gives back every set as it was really done.
   */
  async function workout({ before = {}, easy = {}, sore } = {}) {
    await press(/^Get ready/);
    await page.waitForSelector('text=Feeling ok today');
    for (const [lift, was] of Object.entries(before)) {
      const box = page.locator('section', { hasText: 'What could you lift before?' }).locator('div.space-y-1\\.5').filter({ hasText: lift });
      if (!(await box.count())) bad(`Get ready doesn't ask what ${lift} was before`);
      else if (was === 'unknown') await box.getByRole('button', { name: 'I don’t know' }).click();
      else {
        await box.getByLabel('Weight').fill(String(was[0]));
        await box.getByLabel('Reps').fill(String(was[1]));
      }
      await page.waitForTimeout(60);
    }
    if (sore) {
      await page.getByRole('radiogroup', { name: /sore\?$/ }).getByRole('radio', { name: sore, exact: true }).click();
      await page.waitForTimeout(250);
    }
    const ready = (await look('Start')).replace(/ \| /g, ' ');
    if (sore && !ready.includes(sore === 'Very' ? 'See a doctor today' : 'nothing goes up today')) bad(`Get ready doesn't say what “${sore}” sore means`);
    const says = Number(/Full (\d+) min/.exec(ready)?.[1] ?? NaN);
    const from = clock;
    await press(sore === 'Very' ? /^Lighter today/ : /^Start /);
    await page.waitForSelector('[data-kind]');
    const sets = [];
    let last;
    let taps = 0;
    let s = await setScreen();
    const start = s.left;
    // An old record typed in on that screen saves sets to find the weight.
    if (start > says + 1 || start < says - (Object.values(before).some(Array.isArray) ? 8 : 1)) bad(`Get ready says ${says} min, the workout ${start} min a moment later`);
    const changed = async () => {
      const was = sig(s);
      for (let k = 0; k < 100; k++) {
        await page.waitForTimeout(20);
        s = await setScreen();
        if (sig(s) === was) continue;
        // The next set shows a moment before the rest does: only once it stays.
        for (let now = ''; now !== sig(s); ) {
          now = sig(s);
          await page.waitForTimeout(50);
          s = await setScreen();
        }
        return;
      }
      throw new Error(`the workout didn't move on from ${was}`);
    };
    for (; taps < 200; taps++) {
      if (s.ask && last && last.left === undefined) {
        // The answer is about the set just done.
        last.ten = s.ten;
        last.left = s.ten && last.room >= 10 ? 10 : last.really;
        const say = inWords(last);
        if (s.chosen === say) continue;
        await page.getByRole('radiogroup', { name: /^How many more/ }).getByRole('radio', { name: say, exact: true }).click();
        await page.waitForFunction((n) => document.querySelector('[role=radiogroup][aria-label^="How many more"] [aria-checked=true]')?.innerText.trim() === n, say);
        await page.waitForTimeout(40);
        s = await setScreen();
        continue;
      }
      if (s.end) break;
      if (s.rest !== undefined) {
        const [m, sec] = s.rest.split(':').map(Number);
        await at(clock + (m * 60 + sec) * 1000 - 1000);
        await button('Skip rest').click();
        await changed();
        continue;
      }
      if (await page.getByText('What would you manage for 8, easily?').count()) {
        const kg = easy[s.name];
        const box = page.locator('section', { hasText: 'What would you manage for 8, easily?' });
        if (kg === undefined) await box.getByRole('button', { name: 'I don’t know' }).click();
        else {
          await box.getByLabel(/^kg/).fill(String(kg));
          await box.getByRole('button', { name: 'Start there' }).click();
        }
        await page.waitForTimeout(150);
        s = await setScreen();
      }
      const weight = Number(s.weight);
      const x = { name: s.name, kind: s.kind, reps: Number(s.reps), day, before: sets.filter((q) => q.name === s.name && q.kind !== 'warmup').length, ...(Number.isNaN(weight) ? { band: s.weight?.toLowerCase() } : { weight }) };
      const me = await page.evaluate((q) => window.rackMe(q), x);
      if (me.reps !== x.reps) {
        await page.locator('[data-kind]').getByRole('button', { name: /^(reps|seconds):/ }).click();
        const field = page.locator('[data-kind]').getByRole('textbox', { name: /^(reps|seconds)$/ });
        await field.fill(String(me.reps));
        await field.press('Enter');
        await page.waitForTimeout(40);
      }
      if (sets.length % 6 === 0) await look('Workout');
      last = { ...x, aim: [s.aim], planned: x.reps, reps: me.reps, really: me.left, room: me.room, max: me.max };
      sets.push(last);
      // Getting into place, then about 3.5 seconds a rep.
      await at(clock + 25_000 + me.reps * 3500);
      s = await setScreen();
      await button(/^Done/).click();
      await changed();
    }
    if (taps === 200) bad('the workout never ends');
    const took = Math.round((clock - from) / 60_000);
    await press('Finish');
    await page.waitForTimeout(300);
    const end = await look('End');
    say(`workout by hand, ${taps} steps, ${took} min (Get ready said ${says}): ${end.slice(0, 400)}`);
    for (const n of new Set(sets.map((q) => q.name))) say(`   ${n}: ${sets.filter((q) => q.name === n).map((q) => `${q.kind === 'warmup' ? 'warm-up ' : q.kind === 'calibration' ? 'finding ' : ''}${q.weight ?? q.band ?? ''}${q.weight ?? q.band ? ' × ' : ''}${q.reps}${q.reps < q.planned ? ` of ${q.planned}` : ''}${q.left === undefined ? '' : ` (${inWords(q)} left)`}`).join(', ')}`);
    return { sets, took, says, end };
  }

  /** The day shown on Eat: its totals. */
  async function eaten() {
    const t = await words();
    const [, kcal] = /Calories \| (?:~)?([\d,]+)/.exec(t) ?? [];
    const [, protein] = /Protein \| (?:~)?([\d,]+) g/.exec(t) ?? [];
    return { text: t, kcal: num(kcal ?? NaN), protein: num(protein ?? NaN) };
  }

  /** Every set of the workout on this day, as the history shows it, by exercise. */
  async function history(nth = 0) {
    await press('Train');
    await press('History');
    await page.waitForTimeout(200);
    await page.locator('main button', { hasText: /, \d+ sets?/ }).nth(nth).click();
    await page.waitForSelector('text=Delete this session');
    const shown = await page.evaluate(() => {
      const by = {};
      for (const b of document.querySelectorAll('main button')) {
        const parts = b.innerText.replace(/\s+/g, ' ').trim();
        if (!/ Edit$/.test(parts)) continue;
        const name = b.closest('section').querySelector('h2, h3, .label').innerText.split('\n')[0];
        (by[name] ??= []).push(parts.replace(/^\d+ /, '').replace(/ Edit$/, ''));
      }
      return by;
    });
    return shown;
  }
  /** A set as the history should show it. */
  const written = (s) => {
    const kind = { warmup: 'warm-up ', calibration: 'finding ', heavy: 'heavy ', lighter: 'lighter ' }[s.kind] ?? '';
    const load = s.weight ?? s.band;
    return `${kind}${load === undefined ? '' : `${load} × `}${s.reps}${LIFTS[s.name].seconds ? ' s' : ''}${s.left === undefined ? '' : `, ${inWords(s, s.kind === 'calibration')} left`}`;
  };
  /** The history against every set that was really done. */
  async function sameSets(sets) {
    const shown = await history();
    const names = [...new Set(sets.map((s) => s.name))];
    let wrongOnes = 0;
    for (const n of names) {
      const mine = sets.filter((s) => s.name === n).map(written).join(' | ');
      const app = (shown[n] ?? []).join(' | ');
      if (mine !== app) (wrongOnes++, bad(`${n}: I did ${mine}; the history says ${app || 'nothing'}`));
    }
    const more = Object.keys(shown).filter((n) => !names.includes(n));
    if (more.length) bad(`the history has ${more.join(', ')}, which I didn't do`);
    if (!wrongOnes) say(`the history shows all ${sets.length} sets as I did them`);
  }

  return {
    page, name, diary, wrong, say, bad, button, has, press, sheet, inSheet, words, look, loaded, visit, minutes, shot, quickStart, findFood, workout, eaten, sameSets,
    get day() {
      return day;
    },
    async close() {
      writeFileSync(`${out}/${name}.txt`, diary.join('\n'));
      await ctx.close();
    },
  };
}
