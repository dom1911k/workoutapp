import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  answerExample,
  chatRequest,
  compareSummary,
  costUsd,
  dayRange,
  fitLongSide,
  fits,
  gramStep,
  limitReached,
  listName,
  mealRequest,
  MEAL_SCHEMA,
  LABEL_SCHEMA,
  monthUse,
  nextMonthStart,
  pickFood,
  prepOfName,
  proposalFrom,
  readLabelAnswer,
  readMealAnswer,
  readPastedLabel,
  readPastedMeal,
  isRequestText,
  savedMealNamed,
  type AiItem,
  type Candidate,
  type CompareRow,
} from './ai';
import type { Entry } from './food';
import { prepare, search, type Searchable } from './search';

/** A model answer for "200 g cooked rice, 150 g salmon, 10 g butter, some cucumber". */
const ANSWER = {
  items: [
    { name: 'cooked rice', name_de: 'Reis', prep: 'cooked', grams: 200, amount_given: true, kcal_100g: 130, protein_100g: 2.7, carbs_100g: 28, fat_100g: 0.3 },
    { name: 'salmon', name_de: 'Lachs', prep: 'Cooked', grams: 150, amount_given: true, kcal_100g: 206, protein_100g: 22, carbs_100g: 0, fat_100g: 13 },
    { name: 'butter', name_de: 'Butter', prep: 'none', grams: 10, amount_given: true, kcal_100g: 717, protein_100g: 0.9, carbs_100g: 0.1, fat_100g: 81 },
    { name: 'cucumber', name_de: 'Gurke', prep: 'raw', grams: 80, amount_given: false, kcal_100g: 15, protein_100g: 0.7, carbs_100g: 3.6, fat_100g: 0.1 },
    { name: 'gochujang', name_de: 'Gochujang', prep: 'none', grams: 15, amount_given: true, kcal_100g: 230, protein_100g: 5, carbs_100g: 45, fat_100g: 2 },
  ],
  saved_meal: '',
};

describe('the answer is checked (§6.6 "if it is invalid, fall back")', () => {
  it('reads a good answer, and an enum in another case', () => {
    const a = readMealAnswer(ANSWER)!;
    expect(a.items).toHaveLength(5);
    expect(a.items[1].prep).toBe('cooked');
    expect(a.items[2].prep).toBeUndefined();
    expect(a.items[3].given).toBe(false);
  });
  it('drops a food with impossible numbers, keeps the rest', () => {
    const bad = { ...ANSWER, items: [...ANSWER.items, { ...ANSWER.items[0], name: 'ghost', kcal_100g: 2400 }, { ...ANSWER.items[0], name: 'nothing', grams: 0 }] };
    expect(readMealAnswer(bad)!.items.map((i) => i.name)).not.toContain('ghost');
    expect(readMealAnswer(bad)!.items).toHaveLength(5);
  });
  it('is invalid with nothing usable, or not an object at all', () => {
    expect(readMealAnswer({ items: [], saved_meal: '' })).toBeUndefined();
    expect(readMealAnswer({ items: [{ name: 'x', grams: -5 }] })).toBeUndefined();
    expect(readMealAnswer('rice')).toBeUndefined();
    expect(readMealAnswer(null)).toBeUndefined();
  });
  it('asks for a schema the API accepts: every field required, no extra fields, no number limits', () => {
    const walk = (s: Record<string, unknown>): void => {
      if (s.type === 'object') {
        expect(s.additionalProperties).toBe(false);
        expect([...(s.required as string[])].sort()).toEqual(Object.keys(s.properties as object).sort());
        for (const v of Object.values(s.properties as Record<string, Record<string, unknown>>)) walk(v);
      }
      if (s.type === 'array') walk(s.items as Record<string, unknown>);
      for (const k of ['minimum', 'maximum', 'maxItems', 'minLength', 'maxLength']) expect(s[k]).toBeUndefined();
    };
    walk(MEAL_SCHEMA as unknown as Record<string, unknown>);
    walk(LABEL_SCHEMA as unknown as Record<string, unknown>);
  });
});

describe('the request (§6.6)', () => {
  it('sends the description, the two hints and my saved meals, nothing else', () => {
    const r = mealRequest({ photo: true, plateG: 520.4, note: ' cooked in a lot of oil ', savedMeals: ['Korean beef', 'Korean beef', 'Tofu stir-fry'] });
    expect(r).toBe('Photo of my meal.\nTotal weight on the plate: 520 g.\nNote: cooked in a lot of oil\nMy saved meals: Korean beef; Tofu stir-fry.');
    expect(mealRequest({ text: '200 g rice', savedMeals: [] })).toBe('What I ate: 200 g rice\nI have no saved meals.');
  });
});

/** The real BLS names, with made-up but realistic calories for the foods this test needs. */
const KCAL: Record<string, number> = { C352000: 349, C352032: 131, T410100: 202, T410132: 212, G520100: 12, G520132: 14, Q630000: 741 };
const BLS: (Searchable & { food: Candidate['food'] })[] = gunzipSync(readFileSync(new URL('./__fixtures__/bls-names.tsv.gz', import.meta.url)))
  .toString('utf8')
  .trim()
  .split('\n')
  .map((line) => {
    const [code, de, en] = line.split('\t');
    return { id: `bls:${code}`, kind: 'bls' as const, code, names: [de, en], food: { id: `bls:${code}`, name: de, per100: { kcal: KCAL[code], protein: 2 } } };
  });
const index = prepare(BLS);
const find = (it: AiItem): Candidate[] => search(index, it.de, { limit: 6 }).map((h) => ({ food: h.item.food, prep: h.prep }));

describe('matching to the database (§6.6 "calories come from my foods or the BLS")', () => {
  const a = readMealAnswer(ANSWER)!;
  const p = proposalFrom(a, find, { photo: false, model: 'claude-sonnet-5-5', meals: [] });

  it('cooked rice gets the cooked rice, not the dry one', () => {
    expect(p.items[0]).toMatchObject({ name: 'Reis poliert, gekocht', grams: 200, foodId: 'bls:C352032', prep: 'cooked', kcal: 262 });
  });
  it('cooked salmon skips "Lachs roh" even without a raw/cooked pair', () => {
    expect(p.items[1].name).not.toBe('Lachs roh');
    expect(p.items[1].guess).toBeUndefined();
  });
  it('the diary name uses the plain names from the answer', () => {
    expect(p.name).toMatch(/^cooked rice, /);
  });
  it('butter is the butter', () => {
    expect(p.items[2]).toMatchObject({ foodId: 'bls:Q630000', grams: 10, kcal: 74 });
  });
  it('a food the database doesn\'t have keeps the AI number, marked', () => {
    expect(p.items[4]).toMatchObject({ name: 'gochujang', grams: 15, kcal: 35, guess: true });
  });
  it('"some cucumber" makes the whole list an estimate', () => {
    expect(p.items[3].name).toBe('Gurke roh');
    expect(p.estimate).toBe(true);
    const exact = proposalFrom({ ...a, items: a.items.slice(0, 2) }, find, { photo: false, model: 'x', meals: [] });
    expect(exact.estimate).toBe(false);
  });
  it('everything from a photo is an estimate', () => {
    expect(proposalFrom({ ...a, items: a.items.slice(0, 2) }, find, { photo: true, model: 'x', meals: [] }).estimate).toBe(true);
  });
  it('a match far off the AI number is wrong (raw against cooked) and is not used', () => {
    expect(fits({ kcal: 349 }, { kcal: 131 })).toBe(false);
    expect(fits({ kcal: 12 }, { kcal: 40 })).toBe(true); // within 60 kcal
    expect(fits({ kcal: 500 }, { kcal: 700 })).toBe(true); // within ×1.6
    expect(fits({}, { kcal: 100 })).toBe(false);
    const only = pickFood(a.items[0], [{ food: { id: 'r', name: 'Reis poliert, roh', per100: { kcal: 349 } } }]);
    expect(only).toBeUndefined();
  });
  it('reads raw or cooked from database names', () => {
    expect(prepOfName('Lachs roh')).toBe('raw');
    expect(prepOfName('Lachs pochiert')).toBe('cooked');
    expect(prepOfName('Kartoffeln gebraten (Pfanne)')).toBe('cooked');
    expect(prepOfName('Skyr')).toBeUndefined();
  });
  it('"This looks like your Korean beef": only an exact saved meal name counts', () => {
    const meals = [{ id: 'kb', name: 'Korean beef' }];
    expect(savedMealNamed('korean beef ', meals)).toBe('kb');
    expect(savedMealNamed('Korean beef bowl', meals)).toBeUndefined();
    expect(savedMealNamed('', meals)).toBeUndefined();
    expect(proposalFrom({ ...a, savedMeal: 'Korean Beef' }, find, { photo: true, model: 'x', meals }).savedMealId).toBe('kb');
  });
});

describe('foreign labels (§6.6)', () => {
  it('reads a converted Japanese label and checks it like any other', () => {
    const l = readLabelAnswer({ readable: true, name: 'Curry roux', unit: 'g', kcal: 512, protein: 6.2, carbs: 45, fat: 34, pack_g: 230, basis: 'per serving of 20 g, converted', note: '' })!;
    expect(l).toMatchObject({ name: 'Curry roux', unit: 'g', per100: { kcal: 512, protein: 6.2 }, packG: 230, notes: ['per serving of 20 g, converted.'] });
    expect(l.doubts).toEqual([]);
  });
  it('flags values that don\'t add up', () => {
    const l = readLabelAnswer({ readable: true, name: 'x', unit: 'g', kcal: 100, protein: 20, carbs: 30, fat: 10, pack_g: 0, basis: 'per 100 g', note: '' })!;
    expect(l.doubts.length).toBeGreaterThan(0);
    expect(l.packG).toBeUndefined();
  });
  it('an unreadable label is no reading', () => {
    expect(readLabelAnswer({ readable: false, name: '', unit: 'g', kcal: 0, protein: 0, carbs: 0, fat: 0, pack_g: 0, basis: '', note: '' })).toBeUndefined();
  });
});

describe('grams with − and + (§6.6)', () => {
  it('steps by 5, 10 or 25 g and lands on round numbers', () => {
    expect(gramStep(95, 1)).toBe(100);
    expect(gramStep(100, 1)).toBe(110);
    expect(gramStep(103, 1)).toBe(110);
    expect(gramStep(300, 1)).toBe(325);
    expect(gramStep(100, -1)).toBe(95);
    expect(gramStep(110, -1)).toBe(100);
    expect(gramStep(325, -1)).toBe(300);
    expect(gramStep(7, -1)).toBe(5);
    expect(gramStep(3, -1)).toBe(3);
  });
});

describe('cost and the monthly limit (§6.6)', () => {
  it('prices Sonnet and Haiku per million tokens', () => {
    // A photo request: about 1,200 image tokens + 1,000 text, 600 out.
    expect(costUsd('claude-sonnet-5-5', { input_tokens: 2200, output_tokens: 600 })).toBeCloseTo(0.0104, 4);
    expect(costUsd('claude-haiku-5-5', { input_tokens: 2200, output_tokens: 600 })).toBeCloseTo(0.00052, 5);
  });
  it('counts every attempt when the server fell back', () => {
    const u = { input_tokens: 2000, output_tokens: 500, iterations: [{ type: 'message', input_tokens: 2000, output_tokens: 0 }, { type: 'fallback_message', input_tokens: 2000, output_tokens: 500 }] };
    expect(costUsd('claude-sonnet-5-5', u)).toBeCloseTo((4000 * 2 + 500 * 10) / 1e6, 6);
  });
  it('adds up this month only, and pauses at the limit', () => {
    const rows = [{ month: '2026-12', usd: 1.2 }, { month: '2026-12', usd: 0.8 }, { month: '2026-11', usd: 5 }];
    expect(monthUse(rows, '2026-12')).toEqual({ requests: 2, usd: 2 });
    expect(limitReached(2, 2)).toBe(true);
    expect(limitReached(1.99, 2)).toBe(false);
    expect(nextMonthStart('2026-12-21')).toBe('2027-01-01');
    expect(nextMonthStart('2027-01-31')).toBe('2027-02-01');
  });
});

describe('photos are shrunk to 1120 px on the long side (§6.6)', () => {
  it('keeps the shape, never enlarges', () => {
    expect(fitLongSide(4032, 3024, 1120)).toEqual({ w: 1120, h: 840 });
    expect(fitLongSide(3024, 4032, 1120)).toEqual({ w: 840, h: 1120 });
    expect(fitLongSide(800, 600, 1120)).toEqual({ w: 800, h: 600 });
  });
});

describe('vacation with camera: a day as a range (§6.7)', () => {
  const e = (x: Partial<Entry>): Entry => ({ id: Math.random().toString(), day: '2027-03-02', meal: 'lunch', at: 0, kind: 'food', ...x });
  it('estimates ±25 %, exact as they are, "Ate" and photos to fill in counted apart', () => {
    const r = dayRange([e({ kcal: 800, protein: 40, estimate: true }), e({ kcal: 200, protein: 20 }), e({ name: 'Ate' }), e({ fill: { state: 'waiting' } })])!;
    expect(r).toEqual({ kcal: [800, 1200], protein: [50, 70], without: 1, with: 2 });
  });
  it('no range without numbers', () => {
    expect(dayRange([e({ name: 'Ate' })])).toBeUndefined();
  });
});

describe('the comparison test (§6.6)', () => {
  const row = (kcal: number, s: number, h: number): CompareRow => ({ id: String(Math.random()), at: 0, name: 'm', kcal, est: { 'claude-sonnet-5-5': { kcal: s, grams: 0 }, 'claude-haiku-5-5': { kcal: h, grams: 0 } } });
  it('says which was closer and gives no verdict before 10 meals', () => {
    const s = compareSummary([row(600, 540, 450), row(800, 820, 790), row(500, 500, 500)]);
    expect(s.done).toBe(3);
    expect(s.closer).toEqual({ 'claude-sonnet-5-5': 1, 'claude-haiku-5-5': 1 });
    expect(s.avg['claude-sonnet-5-5']).toBeCloseTo(4.2, 1);
    expect(s.verdict).toBeUndefined();
  });
  it('after 10: Haiku is as good within 5 points, else Sonnet is better', () => {
    const close = Array.from({ length: 10 }, () => row(600, 570, 555)); // 5 % and 7.5 %
    expect(compareSummary(close).verdict).toBe('haiku-as-good');
    const far = Array.from({ length: 10 }, () => row(600, 570, 480)); // 5 % and 20 %
    expect(compareSummary(far).verdict).toBe('sonnet-better');
  });
  it('a meal only one model answered does not count', () => {
    const one: CompareRow = { id: 'x', at: 0, name: 'm', kcal: 600, est: { 'claude-sonnet-5-5': { kcal: 600, grams: 0 } } };
    expect(compareSummary([one]).done).toBe(0);
  });
});

describe('a name for the list', () => {
  it('takes the first word of each food, at most three, then a count', () => {
    expect(listName([{ name: 'Reis, poliert, gekocht' }, { name: 'Lachs (Atlantik) roh' }])).toBe('Reis, Lachs');
    expect(listName([{ name: 'Reis' }, { name: 'Lachs' }, { name: 'Butter' }, { name: 'Gurke' }, { name: 'Reis, roh' }])).toBe('Reis, Lachs, Butter +1');
    expect(listName([])).toBe('Meal');
  });
});

describe('Ask in the Claude app (Part B)', () => {
  it('the request ends with the fixed format as an example, and the example passes the same checks', () => {
    const text = chatRequest('meal', mealRequest({ text: '200 g rice', savedMeals: ['Korean beef'] }));
    expect(text).toContain('What I ate: 200 g rice');
    expect(text).toContain('My saved meals: Korean beef.');
    expect(text.trimEnd().endsWith('```')).toBe(true);
    expect(text).toMatch(/one JSON block only/);
    expect(text).not.toMatch(/"type":|additionalProperties/);
    const meal = JSON.parse(answerExample('meal'));
    expect(readMealAnswer(meal)?.items).toHaveLength(2);
    // Exactly the schema's fields, so the example can't drift from it.
    expect(Object.keys(meal).sort()).toEqual(Object.keys(MEAL_SCHEMA.properties).sort());
    expect(Object.keys(meal.items[0]).sort()).toEqual(Object.keys(MEAL_SCHEMA.properties.items.items.properties).sort());
    const label = JSON.parse(answerExample('label'));
    expect(readLabelAnswer(label)?.per100.kcal).toBe(382);
    expect(Object.keys(label).sort()).toEqual(Object.keys(LABEL_SCHEMA.properties).sort());
    expect(chatRequest('label', 'The nutrition label is on the photo.')).toMatch(/^Read the nutrition table/);
  });

  const item = '{"name": "cooked rice", "name_de": "Reis", "prep": "cooked", "grams": 210, "amount_given": false, "kcal_100g": 130, "protein_100g": 2.7, "carbs_100g": 28, "fat_100g": 0.3}';
  const answer = `{"items": [${item}], "saved_meal": ""}`;

  it('finds the answer however it was copied', () => {
    const ways = [
      answer,
      'Here is the estimate:\n\n```json\n' + answer + '\n```\n\nLet me know if the portion looks off.',
      '```\n' + answer + '\n```',
      'Sure! ' + answer + ' Hope that helps.',
      answer.replace(/"/g, (_, i: number) => (i % 2 ? '\u201C' : '\u201D')),
      answer.replace('0.3}', '0.3,}'),
      '\u200B' + answer.replace(/ /g, '\u00A0'),
    ];
    for (const w of ways) expect(readPastedMeal(w)?.items[0], w).toMatchObject({ name: 'cooked rice', grams: 210, prep: 'cooked' });
  });

  it('skips a block that isn\'t the answer and takes the one that is', () => {
    const text = 'For reference, {"note": "not this"} and then:\n```json\n' + answer + '\n```';
    expect(readPastedMeal(text)?.items).toHaveLength(1);
  });

  it('nothing usable: undefined, so the app says so and offers the rough guess', () => {
    for (const w of ['', 'I can\'t see a meal in this photo.', '{"items": []}', '{"items": [{"name": "rice", "grams": -5}]}', '[1, 2]', '{not json}'])
      expect(readPastedMeal(w), w).toBeUndefined();
  });

  it('the request pasted back by mistake is recognised, not read as an answer', () => {
    const request = chatRequest('meal', mealRequest({ text: 'rice', savedMeals: [] }));
    expect(isRequestText(request)).toBe(true);
    expect(isRequestText(answer)).toBe(false);
    expect(isRequestText('Here you go:\n```json\n' + answer + '\n```')).toBe(false);
  });

  it('reads a pasted label answer, and an unreadable one is undefined', () => {
    const label = '```json\n{"readable": true, "name": "Senbei", "unit": "g", "kcal": 380, "protein": 7, "carbs": 84, "fat": 2, "pack_g": 0, "basis": "per 100 g", "note": ""}\n```';
    expect(readPastedLabel(label)?.per100).toEqual({ kcal: 380, protein: 7, carbs: 84, fat: 2 });
    expect(readPastedLabel(label.replace('true', 'false'))).toBeUndefined();
    expect(readPastedLabel(answer)).toBeUndefined();
  });
});
