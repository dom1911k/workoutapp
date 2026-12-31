// The first day, all by taps (Stage 10 D): an empty install, the quick start, breakfast from two
// foods by search, the first workout with one lift that has an old record and one that hasn't, a
// pot for two with one serving logged, and the next morning. Then the diary is compared with what
// was really eaten and lifted. Part of npm run fourweeks; alone: npm run firstday
import { add, atTheLimit, live, num } from './lived.mjs';

const DAY = '2027-01-12';
/** §5.4 (31 December 2026) the first workout after a break: at most this many sets besides the warm-up, each with at least this many left. */
const MOST_SETS = 10;
const LEFT = 5;
const sum = (xs, k) => xs.reduce((a, x) => a + x[k], 0);

export async function firstDay(browser, url, out) {
  const me = await live(browser, url, out, 'first-day');
  const { page, press, inSheet, look, say, bad, words } = me;
  try {
    // ---- 07:30, an empty install ----
    await me.quickStart(DAY, '07:30', 88, '4–8 weeks ago');
    await me.loaded();
    // It ends on Train, with the first workout.
    say(`quick start done: ${(await look('Train')).slice(0, 300)}`);

    // ---- Breakfast: two foods by search ----
    await me.minutes(12);
    await press('Today');
    await me.loaded();
    say(`Today: ${(await look('Today')).slice(0, 300)}`);
    await press('Add breakfast');
    await inSheet('Search food');
    const breakfast = [await me.findFood('haferflocken', 60, 'Hafer Flocken'), await me.findFood('skyr', 200, 'Skyr, Frischkäse < 10 % Fett i. Tr.')];
    say(`breakfast so far: ${(await words('[role=dialog]')).slice(0, 300)}`);
    await inSheet('Done');
    say(`after breakfast: ${(await look('Today')).slice(0, 300)}`);
    await me.shot('first-day-breakfast');

    // ---- 17:40, the first workout: bench press with an old record, the barbell row without one ----
    await me.visit(DAY, '17:40');
    const trained = await me.workout({ before: { 'Bench press': [90, 5] } });
    await me.shot('first-day-end');
    for (const t of atTheLimit(trained.sets)) bad(t);
    const real = trained.sets.filter((s) => s.kind !== 'warmup');
    if (real.length > MOST_SETS) bad(`${real.length} sets in the first workout, at most ${MOST_SETS}`);
    for (const s of real) {
      if (s.room < LEFT) bad(`${s.name}: ${s.weight ?? s.band ?? ''} × ${s.reps} with ${s.room} left in the first easy week, at least ${LEFT}`);
      if (s.reps < s.planned) bad(`${s.name}: too heavy on the first day, ${s.weight ?? s.band ?? ''} × ${s.reps} of ${s.planned}`);
    }
    if (!trained.end.includes('Enough for today. Next time about the same.')) bad(`the end doesn't say it's enough: ${trained.end.slice(0, 300)}`);
    // The sets to find the weight are the workout, not an extra.
    for (const [lift, most] of [['Bench press', 3], ['Barbell row', 2]]) {
      const mine = trained.sets.filter((s) => s.name === lift);
      const tests = mine.filter((s) => s.kind === 'calibration');
      const work = mine.filter((s) => s.kind !== 'calibration' && s.kind !== 'warmup');
      if (!tests.length) bad(`${lift}: no set to find the weight`);
      if (tests.length > most) bad(`${lift}: ${tests.length} sets to find the weight, at most ${most}`);
      if (tests.length + work.length > most) bad(`${lift}: ${tests.length} sets to find the weight and ${work.length} more on top, at most ${most} in all`);
    }
    if (Math.abs(trained.took - trained.says) > 12) bad(`Get ready said ${trained.says} min, it took ${trained.took}`);

    // ---- 19:20, dinner: a pot for two, one serving for me ----
    await me.visit(DAY, '19:20');
    await press('Eat');
    await page.waitForTimeout(200);
    await press(/^My meals/);
    await press('Build a new meal');
    await page.getByLabel('Name').fill('Spaghetti bolognese');
    const pot = [];
    for (const [word, grams] of [['rinderhack', 500], ['spaghetti', 250], ['passierte tomaten', 500], ['olivenöl', 20]]) {
      await press('Search');
      pot.push(await me.findFood(word, grams));
      await page.waitForFunction(() => !document.querySelector('[role=dialog]'));
    }
    await page.getByRole('radio', { name: 'A pot I share' }).click();
    if ((await page.getByLabel('Servings').inputValue()) !== '2') await page.getByLabel('Servings').fill('2');
    await me.shot('first-day-pot');
    await press('Save');
    await page.waitForTimeout(200);
    say(`the pot: ${(await words('[role=dialog]')).slice(0, 400)}`);
    // No lunch today, so Rack would take it for lunch: the sheet says so, and I choose.
    await inSheet('Dinner', 'radio');
    await inSheet(/^Log 1 of 2/);
    await page.waitForTimeout(200);
    const dinner = [{ name: 'Spaghetti bolognese', kcal: sum(pot, 'kcal') / 2, protein: sum(pot, 'protein') / 2 }];
    say(`cooked: ${pot.map((x) => `${x.grams} g ${x.name}`).join(', ')}, ${Math.round(sum(pot, 'kcal'))} kcal in all`);

    // ---- The next morning ----
    const t = await me.visit(add(DAY, 1), '07:20');
    say(`the next morning: ${t.slice(0, 500)}`);
    await me.shot('first-day-next-morning');
    await compare(me, [{ meal: 'Breakfast', at: '07:43', foods: breakfast }, { meal: 'Dinner', at: '19:24', foods: dinner }], trained.sets);
  } catch (e) {
    bad(`stopped: ${e.message.split('\n').slice(0, 3).join(' ')}; on screen: ${(await words()).slice(0, 500)}`);
    await me.shot('first-day-stopped');
  }
  await me.close();
  return me;
}

/** The diary against what was really eaten and lifted: Eat on the day before, and the workout in the history. */
async function compare(me, meals, sets) {
  const { page, press, say, bad } = me;
  await press('Eat');
  await press('Day before');
  await page.waitForTimeout(250);
  const { text, kcal, protein } = await me.eaten();
  await me.shot('first-day-diary');
  say(`the diary: ${text.slice(0, 700)}`);
  const all = meals.flatMap((m) => m.foods);
  if (!(Math.abs(kcal - sum(all, 'kcal')) <= 2)) bad(`the diary says ${kcal} kcal, I ate ${Math.round(sum(all, 'kcal'))}`);
  if (!(Math.abs(protein - sum(all, 'protein')) <= 1.5)) bad(`the diary says ${protein} g protein, I ate ${Math.round(sum(all, 'protein'))}`);
  for (const m of meals) {
    // "Breakfast, 07:42 | 337 kcal, 29 g" for several foods, "… | Dinner at 19:20 | 1,156 kcal" for one.
    const row = new RegExp(`${m.meal}(?:,| at) (\\d\\d:\\d\\d) \\| ([\\d,]+) kcal`).exec(text);
    if (!row) bad(`the diary has no ${m.meal.toLowerCase()} on the first day: ${text.slice(0, 400)}`);
    else if (Math.abs(num(row[2]) - sum(m.foods, 'kcal')) > 2) bad(`${m.meal}: the diary says ${row[2]} kcal, I ate ${Math.round(sum(m.foods, 'kcal'))}`);
    else if (row[1] !== m.at) bad(`${m.meal}: the diary says ${row[1]}, it was ${m.at}`);
  }
  await me.sameSets(sets);
}
