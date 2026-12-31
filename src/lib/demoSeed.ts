import { programme, template } from '../engine/programme';
import { DEFAULT_ANCHORS, E1RM_DIVISOR } from '../engine/tuning';
import { presetGym } from '../engine/gym';
import { isSmall } from '../engine/small';
import { dayKey } from './day';
import { db, newId, setMeta } from './db';
import { addEntry, logSaved, saveFood, saveMeal, saveUsual, saveWeighIn } from './food';
import { itemFor, type Food } from '../engine/foods';
import type { Prep } from '../engine/search';
import type { SavedMeal } from '../engine/food';
import type { Felt } from '../engine/activities';
import type { Keep } from '../engine/pots';
import { saveActivity } from './activities';
import { blsByCode } from './catalog';
import { dayTargets } from '../engine/targets';
import { addDays } from './day';
import { bodyNow } from './targets';
import { answerReserve, current, finishSession, isDone, logSet, order, planSession, setsOf, startSession, type SessionRow } from './session';
import { allExercises, defaultSettings, exerciseById, saveGym, saveProfile, saveSettings, saveSetupNote } from './training';
import { allPhases, changePhase, endPause, logVerySore, planOf, startPause, startPhases } from './phases';
import { ensureGoals } from './goals';
import { targetsFor as phaseTargets } from './targets';

/**
 * Made-up data for the screenshot tool only (scripts/screens.mjs), loaded in the browser when
 * demo mode is on. Never part of what the phone runs. The sessions go through the real rules:
 * the screenshot tool moves the clock to each day and calls `session` here.
 */

export async function setup(returnDay: string) {
  await saveProfile({ id: 'me', height: 183, birthYear: 1991, sex: 'male', weight: 86.4, activity: 'some' });
  await saveGym(presetGym(), true);
  await saveSettings({ ...defaultSettings(returnDay), layoff: 'w4to8', reentryWeeks: 3 });
  await setMeta('setupDone', true);
  await setMeta('gymChecked', true);
  await setMeta('defaultsSeen', true);
  await setMeta('spreadSeen', true);
  await setMeta('anchors', DEFAULT_ANCHORS.map((a) => ({ ...a })));
  await setMeta('notifAsked', true);
  await setMeta('prefsCardDone', true);
  const rec = (exerciseId: string, weight: number, reps: number, when: string, exact = false) => db.pastRecords.put({ id: newId(), exerciseId, weight, reps, when, exact } as never);
  await rec('bench', 100, 5, 'summer 2019');
  await rec('squat', 120, 5, 'spring 2019');
  await rec('deadlift', 150, 3, 'spring 2019', true);
  await rec('ohp', 62.5, 5, 'summer 2019');
  await setMeta('recordsCardDone', true);
  const u = (anchor: string, weekend: boolean, name: string, items: [string, number, number][]) =>
    saveUsual({ id: newId(), anchor, weekend, name, items: items.map(([n, kcal, protein]) => ({ name: n, kcal, protein })) });
  await u('breakfast', false, 'Oats with skyr and berries', [
    ['Oats 80 g', 300, 10],
    ['Skyr 150 g', 95, 16],
    ['Blueberries 100 g', 57, 1],
    ['Honey 1 tsp', 30, 0],
    ['Coffee with milk', 40, 2],
  ]);
  await u('breakfast', true, 'Eggs on toast', [
    ['3 eggs', 230, 19],
    ['2 slices sourdough', 220, 8],
    ['Butter', 70, 0],
  ]);
  const m = (name: string, items: [string, number, number][], uses: Record<string, number>) =>
    saveMeal({ id: newId(), name, items: items.map(([n, kcal, protein]) => ({ name: n, kcal, protein })), uses, lastUsed: Date.now() });
  await m('Rice-cooker salmon rice', [['Salmon 150 g', 310, 31], ['Rice 90 g dry', 320, 6], ['Butter 10 g', 72, 0], ['Soy sauce', 10, 1]], { dinner: 6 });
  await m('Tofu stir-fry with rice', [['Tofu 200 g', 250, 28], ['Rice 90 g dry', 320, 6], ['Vegetables', 80, 4], ['Oil', 90, 0]], { dinner: 4 });
  await m('Korean beef and rice', [['Beef mince 150 g', 330, 30], ['Rice 90 g dry', 320, 6], ['Sauce', 60, 1]], { dinner: 3 });
  await m('Chicken wrap from the shop', [['Wrap', 520, 32]], { lunch: 5 });
  await m('Skyr with banana', [['Skyr 250 g', 160, 27], ['Banana', 100, 1]], { snack: 4 });
  // Stage 3: Re-entry from the return, the suggested plan after it, and the goals that come with it.
  await startPhases([1, 2, 3], returnDay);
  await ensureGoals(returnDay);
}

/** One finished session on the clock's current day, every set as planned, reps at the top of the range. */
export async function session(templateId: string, size: 'full' | 'short' = 'full') {
  const t = template(templateId)!;
  // A believable comeback: the real max starts near what calibration finds (about half the old
  // best) and climbs 1 % of it a session; "how many more" is answered from it, as a person would,
  // while finding the weight too.
  const k = await db.sessions.where('status').equals('done').count();
  const real = (lift: string) => ({ bench: 117, squat: 140, ohp: 73, deadlift: 165 } as Record<string, number>)[lift] * (0.52 + 0.01 * k);
  const left = (lift: string, w: number | undefined, reps: number, fallback: number, finding = false) => {
    if (!w || !real(lift)) return fallback;
    const room = Math.max(0, Math.round(E1RM_DIVISOR * (real(lift) / w - 1) - reps));
    return finding && room >= 10 ? 10 : Math.min(5, room);
  };
  const id = await startSession(await planSession(t, size));
  let s = (await db.sessions.get(id)) as unknown as SessionRow;
  for (let n = 0; n < 80; n++) {
    const sets = await setsOf(id);
    const x = current(s, sets);
    if (!x) break;
    const calib = x.set.kind === 'calibration';
    // Dumbbells and bands as planned; the barbell to the top of its range.
    const small = isSmall((await exerciseById(x.item.exerciseId))!);
    const top = x.set.kind === 'warmup' || calib || small ? x.set.reps : x.item.reps[1];
    const r = await logSet(s, x, { weight: x.set.weight, band: x.set.band, reps: top, reserve: x.set.ask || calib ? left(x.item.exerciseId, x.set.weight, top, calib ? 3 : x.item.reserve[1], calib) : undefined });
    s = r.session;
  }
  const done = await finishSession(s);
  // The clock stands still while seeding: give it a believable length, about 2 minutes a set.
  const n = (await setsOf(id)).length;
  await db.sessions.update(id, { endedAt: done.startedAt + Math.round(n * 2.1) * 60000 });
  return id;
}

type Me = (x: { name: string; kind: string; reps: number; weight?: number; band?: string; day: string; before: number; ten: boolean }) => { reps: number; room: number; left: number; max?: number };
/**
 * One finished workout by someone with a strength of their own (scripts/lived.mjs puts them in the
 * page as `rackMe`): they do what Rack asks as far as they can, and answer from what was really
 * left. Gives back every set as it was done.
 */
export async function train(templateId: string) {
  const me = (window as unknown as { rackMe: Me }).rackMe;
  const id = await startSession(await planSession(template(templateId)!, 'full'));
  let s = (await db.sessions.get(id)) as unknown as SessionRow;
  const did: (Parameters<Me>[0] & ReturnType<Me> & { planned: number; aim: [number, number] })[] = [];
  for (let n = 0; n < 80; n++) {
    const x = current(s, await setsOf(id));
    if (!x) break;
    const q = { name: x.item.name, kind: x.set.kind, reps: x.set.reps, weight: x.set.weight, band: x.set.band, day: s.day, before: did.filter((d) => d.name === x.item.name && d.kind !== 'warmup').length, ten: x.set.kind === 'calibration' || (x.item.mode === 'find' && !!x.item.finding) };
    const m = me(q);
    const r = await logSet(s, x, { weight: q.weight, band: q.band, reps: m.reps });
    const asked = !!x.set.ask || x.set.kind === 'calibration';
    s = asked ? (await answerReserve(r.session, r.row, m.left)).session : r.session;
    did.push({ ...q, ...m, planned: q.reps, aim: x.item.reps });
  }
  const done = await finishSession(s);
  await db.sessions.update(id, { endedAt: done.startedAt + Math.round(did.length * 2.1) * 60000 });
  return did;
}

/** Stage 10: never lifted before and no old records, as on the first day. */
export async function bare(returnDay: string) {
  await setup(returnDay);
  await db.pastRecords.clear();
}
/** Stage 10: nothing of mine to eat yet, or only a pot cooked for two. */
export async function noMeals(pot?: { name: string; servings?: number }) {
  await Promise.all([db.usualMeals.clear(), db.meals.clear()]);
  if (pot) await saveMeal({ id: newId(), name: pot.name, items: [{ name: 'Beef mince', grams: 500, kcal: 1150, protein: 95 }, { name: 'Spaghetti', grams: 250, kcal: 890, protein: 31 }, { name: 'Tomatoes and oil', grams: 800, kcal: 430 }], uses: {}, pot: { ...(pot.servings ? { servings: pot.servings } : {}) } });
}
/** A gym saved before 0.16, with the preset's 24 kg dumbbells. */
export async function oldGym() {
  await saveGym({ ...presetGym(), dumbbells: { kind: 'adjustable', min: 2, max: 24, step: 2 } }, true);
  await setMeta('gymChecked', false);
  await setMeta('defaultsSeen', false);
}
/** A workout with these numbers (weight, reps, how many more) for some exercises, up to its last set; that one is left for the screen (or none, or from the last set of this exercise). */
export async function almost(templateId: string, lifts: Record<string, [number, number, number]>, all: boolean | string = false) {
  let s = await planSession(template(templateId)!, 'full');
  await startSession(s);
  for (let n = 0; n < 80; n++) {
    const sets = await setsOf(s.id);
    const open = order(s, sets).filter((x) => !isDone(sets, x));
    if (open.length <= (all === true ? 0 : 1)) break;
    if (open[0].item.exerciseId === all && open[0].set.kind !== 'calibration' && open.filter((x) => x.item === open[0].item).length === 1) break;
    const mine = lifts[open[0].item.exerciseId];
    const warm = open[0].set.kind === 'warmup';
    const r = await logSet(s, open[0], { weight: mine && !warm ? mine[0] : open[0].set.weight, band: open[0].set.band, reps: mine && !warm ? mine[1] : open[0].set.reps });
    s = open[0].set.ask ? (await answerReserve(r.session, r.row, mine?.[2] ?? 2)).session : r.session;
  }
  if (all === true) await finishSession(s);
  return s.id;
}

export async function food(day: string, o: { breakfast?: boolean; lunch?: 'wrap' | 'rough' | 'skipped'; dinner?: boolean; snack?: boolean } = {}) {
  const usual = ((await db.usualMeals.toArray()) as unknown as { anchor: string; weekend: boolean; name: string; items: { name: string; kcal: number; protein: number }[]; id: string }[]).find((u) => u.anchor === 'breakfast' && !u.weekend)!;
  const at = (h: number) => new Date(`${day}T${String(h).padStart(2, '0')}:10`).getTime();
  if (o.breakfast !== false) await addEntry({ day, meal: 'breakfast', at: at(8), kind: 'food', name: usual.name, items: usual.items, kcal: 522, protein: 29, source: 'usual', mealId: usual.id });
  if (o.lunch === 'wrap') await addEntry({ day, meal: 'lunch', at: at(13), kind: 'food', name: 'Chicken wrap from the shop', kcal: 620, protein: 34, source: 'saved' });
  if (o.lunch === 'rough') await addEntry({ day, meal: 'lunch', at: at(13), kind: 'food', name: 'Normal plate, medium protein', kcal: 650, protein: 30, estimate: true, source: 'rough' });
  if (o.lunch === 'skipped') await addEntry({ day, meal: 'lunch', at: at(13), kind: 'skipped' });
  if (o.snack) await addEntry({ day, meal: 'snack', at: at(16), kind: 'food', name: 'Skyr with banana', kcal: 260, protein: 28, source: 'saved' });
  if (o.dinner) await addEntry({ day, meal: 'dinner', at: at(19), kind: 'food', name: 'Rice-cooker salmon rice', kcal: 890, protein: 44, source: 'saved' });
}

/** 200 g of skyr on these days, as a snack. */
export async function skyr(...days: string[]) {
  const food = (await blsByCode('M710100'))!;
  for (const day of days) await addEntry({ day, meal: 'snack', at: new Date(`${day}T16:20`).getTime(), kind: 'food', ...itemFor(food, 200), source: 'food' });
  await saveFood({ ...food, lastG: 200, uses: days.length, lastUsed: new Date(`${days.at(-1)}T16:20`).getTime() });
}

export const weigh = (day: string, kg: number) => saveWeighIn(day, kg);
/** One meal, logged now (scripts/four-weeks.mjs). */
export const meal = (day: string, id: string, name: string, kcal: number, protein: number) => addEntry({ day, meal: id, at: Date.now(), kind: 'food', name, kcal, protein, source: 'saved' });
export const today = () => dayKey();
export const queue = (id = 'upper-lower') => programme(id).sessions.map((s) => s.id);
export async function openSession(templateId: string) {
  return startSession(await planSession(template(templateId)!, 'full'));
}
/** §5.4 no easy weeks: straight into the Cut, as for someone who never stopped. */
export async function noEasyWeeks(day: string) {
  await saveSettings({ ...defaultSettings(day), layoff: 'under10d', reentryWeeks: 0 });
  await db.phases.clear();
  await startPhases([], day);
}
/** The three exercises that changed on 31 December 2026 weren't told yet. */
export const spread = () => setMeta('spreadSeen', false);
/** "Very" sore before this workout, today. */
export const verySore = (templateId: string) => logVerySore(templateId);
/** The main lift of a workout with the same weight every week, for so many weeks up to this day. That workout is next again. */
export async function stoodStill(templateId: string, day: string, weeks: number) {
  const s = await planSession(template(templateId)!, 'full');
  const item = s.items[0];
  const all = queue();
  const before = all[(all.indexOf(templateId) + all.length - 1) % all.length];
  for (let i = weeks; i > 0; i--) {
    const d = addDays(day, -7 * i);
    const at = new Date(`${d}T18:00:00`).getTime();
    await db.sessions.put({ ...s, id: `still-${i}`, templateId: before, day: d, startedAt: at, touchedAt: at, endedAt: at + 3_000_000, status: 'done', phase: 'Maintain', easy: undefined } as never);
    await db.sets.put({ id: `still-set-${i}`, sessionId: `still-${i}`, day: d, at, itemKey: item.key, exerciseId: item.exerciseId, role: 'heavy', idx: 0, kind: 'heavy', weight: 60, reps: 5, reserve: 2, planned: { reps: 5 } } as never);
  }
}
/** The same set-up note on every exercise, or none (scripts/done-check.mjs). */
export async function notes(text: string) {
  for (const e of await allExercises()) await saveSetupNote(e.id, text);
}

// ---- Stage 2: scanned packs, targets ----

/** A few scanned packs, my own kimchi, a pot I share, Cut, and each day's targets. */
export async function eatSetup(from: string, to: string) {
  await setMeta('eating', { mode: 'cut' });
  const foods: Food[] = [
    { id: 'off:4000417025005', source: 'off', barcode: '4000417025005', name: 'Chicken teriyaki wrap', per100: { kcal: 248, protein: 13.6, carbs: 28, fat: 8.4 }, packG: 250, lastG: 250, uses: 5, lastUsed: Date.parse(`${to}T12:10:00Z`) },
    { id: 'off:4061458009912', source: 'off', barcode: '4061458009912', name: 'High protein pudding chocolate', per100: { kcal: 78, protein: 10, carbs: 5.4, fat: 1.5 }, packG: 200, lastG: 200, uses: 2, favourite: true },
    { id: 'mine:kimchi', source: 'mine', name: 'Kimchi', per100: { kcal: 25, protein: 1.6, carbs: 3.2, fat: 0.5 }, uses: 3 },
  ];
  for (const f of foods) await saveFood(f);
  // The tofu stir-fry is a pot for three, built from weighed ingredients.
  const meals = (await db.meals.toArray()) as unknown as SavedMeal[];
  const tofu = meals.find((m) => m.name.startsWith('Tofu'));
  const part = async (code: string, grams: number, prep?: Prep) => itemFor((await blsByCode(code))!, grams, prep);
  if (tofu)
    await saveMeal({
      ...tofu,
      items: [await part('H861000', 400), await part('C352000', 250, 'raw'), await part('G312100', 300, 'raw'), await part('G543100', 150), await part('R143000', 30), await part('Q180000', 20)],
      pot: { servings: 3, usualShare: 0.4 },
    });
  await targetsFor(from, to);
}

/** Each day's copy of its targets from that day's phase, as if the app had been open on each of them. */
export async function targetsFor(from: string, to: string) {
  const { body } = await bodyNow();
  if (!body) return;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const t = (await phaseTargets(d)) ?? dayTargets(body, 'maintain');
    await db.days.put({ day: d, targets: t } as never);
  }
}

/** Tonight's dinner, planned at noon (§6.2). */
export async function plan(day: string, meal: string, name: string) {
  const m = ((await db.meals.toArray()) as unknown as SavedMeal[]).find((x) => x.name === name)!;
  return logSaved(m, meal, day, { planned: true });
}

// ---- Stage 3: phases and pauses ----

/** The running phase ends today and Maintain begins. */
export const maintain = () => changePhase({ type: 'maintain', weeks: 4 }, dayKey());
/** Start the planned Cut on this day (the Re-entry ends there). `ask`: how fast wasn't asked yet. */
export async function cut(day: string, ask = false) {
  const next = planOf(await allPhases()).find((p) => p.type === 'cut');
  await setMeta('proposalSeen', true);
  return changePhase({ type: 'cut', plannedId: next?.id, why: 'Feel lighter on long hikes.', pace: ask ? undefined : 'gentle' }, day);
}

export const vacation = (from: string, until: string, level: 'meals' | 'camera' = 'meals') => startPause('vacation', { until, level }, from);
/** Back from the pause on this day. */
export const back = (day: string) => endPause(day);

/** Stage 4: a weighed dinner (each part with its grams), for the comparison test. */
export async function weighed(day: string, meal = 'dinner') {
  const items = [
    { name: 'Lachs, Atlantik, roh', grams: 160, kcal: 323, protein: 32.3 },
    { name: 'Reis, poliert, gekocht', grams: 220, kcal: 286, protein: 5.9 },
    { name: 'Butter', grams: 10, kcal: 74, protein: 0.1 },
  ];
  return addEntry({ day, meal, at: new Date(`${day}T19:05`).getTime(), kind: 'food', name: 'Salmon rice, weighed', items, kcal: 683, protein: 38.3, source: 'food' });
}

/** For the tap counts (scripts/screens.mjs): what's stored for a day, to check an action really happened. */
export async function counts(day: string) {
  const food = (await db.foodLog.where('day').equals(day).toArray()) as unknown as { meal: string; name?: string; planned?: boolean }[];
  return {
    food: food.filter((e) => !e.planned).length,
    meals: food.map((e) => `${e.meal}: ${e.name ?? ''}`),
    weighIns: await db.weighIns.where('day').equals(day).count(),
    sets: await db.sets.where('day').equals(day).count(),
    active: await db.sessions.where('status').equals('active').count(),
    measures: await db.measurements.where('day').equals(day).count(),
    notes: await db.notesThatWorked.count(),
    pots: await db.pots.count(),
    activities: await db.activities.count(),
  };
}

// ---- Stage 6 ----

/** The first portion of a pot, with the rest or a part of it kept. */
export async function cookedPot(day: string, meal: string, name: string, share: number, keep: Keep) {
  const m = ((await db.meals.toArray()) as unknown as SavedMeal[]).find((x) => x.name.startsWith(name))!;
  return logSaved(m, meal, day, { share, keep });
}
/** Takes a meal out of the diary again, so a script can log it another way. */
export const clearMeal = (day: string, meal: string) => db.foodLog.where('day').equals(day).filter((e) => (e as unknown as { meal: string }).meal === meal).delete();
export const activity = (day: string, name: string, mins: number, felt: Felt) => saveActivity({ day, at: Date.parse(`${day}T15:00:00Z`), name, mins, felt });

// ---- Stage 5: looking back ----

/** A plain figure on a wall, for progress photos in screenshots: no person, just shapes. */
function figure(waist: number, side: boolean): string {
  const c = document.createElement('canvas');
  c.width = 450;
  c.height = 600;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b9ae9c';
  g.fillRect(0, 0, 450, 600);
  g.fillStyle = '#a39785';
  g.fillRect(0, 470, 450, 130);
  g.fillStyle = '#4a3f36';
  const w = side ? waist * 0.62 : waist;
  g.beginPath();
  g.ellipse(225, 95, side ? 34 : 38, 46, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(225 - (side ? 58 : 105), 165);
  g.lineTo(225 + (side ? 58 : 105), 165);
  g.lineTo(225 + w, 330);
  g.lineTo(225 + w * 0.92, 420);
  g.lineTo(225 - w * 0.92, 420);
  g.lineTo(225 - w, 330);
  g.closePath();
  g.fill();
  g.fillRect(225 - w * 0.85, 420, w * 0.8, 180);
  g.fillRect(225 + w * 0.05, 420, w * 0.8, 180);
  return c.toDataURL('image/jpeg', 0.8).split(',')[1];
}

/** Notes from when it went well, waist every 2 weeks, photos once a month, and past reviews. */
export async function lookBack() {
  const { saveNote, saveWaist, saveBodyPhoto } = await import('./lookback');
  await saveNote({
    id: newId(),
    day: '2026-10-06',
    at: Date.parse('2026-10-06T21:00:00Z'),
    when: 'Spring 2019',
    week: 'Four sessions, Monday, Tuesday, Thursday, Friday. Long walk on Sundays.',
    trained: 'Straight after work, 18:00. Bag packed the night before.',
    ate: 'Same breakfast every day, lunch from the canteen, rice and fish at 19:30.',
    easy: 'Training with Jonas on Tuesdays. The gym on the way home.',
    ended: 'The move in June. New commute, and I never found a new routine.',
  });
  await saveNote({ id: newId(), day: '2026-11-15', at: Date.parse('2026-11-15T20:00:00Z'), from: 'review', text: 'Cooking rice and salmon for three days on Sunday.' });
  for (const [day, cm] of [['2026-10-05', 97.5], ['2026-10-19', 96.5], ['2026-11-02', 95.5], ['2026-11-16', 95], ['2026-11-30', 94], ['2026-12-14', 93.5]] as const) await saveWaist(day, cm);
  for (const [day, w] of [['2026-10-05', 120], ['2026-11-02', 114], ['2026-12-01', 109]] as const) {
    await saveBodyPhoto('front', day, { data: figure(w, false), width: 450, height: 600 });
    await saveBodyPhoto('side', day, { data: figure(w, true), width: 450, height: 600 });
  }
  const review = (week: string, day: string, text: string, reason: string, answer: string, choice?: string, helped?: string) =>
    db.reviews.put({ id: newId(), week, day, at: Date.parse(`${day}T19:00:00Z`), cards: {}, numbers: { weeks: [] }, suggestion: { rule: 0, kind: 'none', text, reason }, answer, choice, helped } as never);
  await review('2026-11-09', '2026-11-15', 'Keep going, nothing to change.', 'Regular meals, trend inside the band, lifts rising.', 'seen', undefined, 'Cooking rice and salmon for three days on Sunday.');
  await review('2026-11-23', '2026-11-29', 'Keep going, nothing to change.', 'On vacation most of the week: nothing to judge.', 'seen');
  await review('2026-11-30', '2026-12-06', 'Keep going, nothing to change.', 'Regular meals, trend inside the band, lifts rising.', 'seen');
  await review('2026-12-07', '2026-12-13', '100 kcal less a day from tomorrow.', 'The trend has been flat for 3 weeks while food was logged well.', 'adjusted', '-50');
  await review('2026-12-14', '2026-12-20', 'Keep going, nothing to change.', 'One quiet week with 1 session: nothing changes for a single week.', 'seen');
}
