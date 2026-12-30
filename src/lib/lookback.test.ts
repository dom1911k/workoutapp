import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { presetGym } from '../engine/gym';
import { SUMMARY_ASK, wordCount } from '../engine/lookback';
import { DEFAULT_ANCHORS, SUMMARY } from '../engine/tuning';
import { exportAll, importAll } from './backup';
import { addDays } from './day';
import { db, getMeta, setMeta } from './db';
import { allNotes, closeNoteCard, deleteNote, measureDue, measures, noteCardNow, noteMoment, saveBodyPhoto, saveNote, saveStory, saveWaist, storyPage, summaryNow } from './lookback';
import { changePhase, ensurePhases, startPause } from './phases';
import { tidyPhotos } from './photos';
import { defaultSettings, saveGym, saveSettings } from './training';

const START = '2027-01-04';
const MON = '2027-02-15';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await saveGym(presetGym(), true);
  await saveSettings({ ...defaultSettings(START), reentryStart: START, returnDay: START, reentryWeeks: 3 });
  await ensurePhases(START);
  await changePhase({ type: 'cut', weeks: 8 }, '2027-01-25');
});

const note = (id: string, o: object = {}) => ({ id, day: START, at: Date.parse(`${START}T12:00`), easy: 'Lunch prepped on Sunday', ...o });
const done = (day: string) => db.sessions.put({ id: day, day, startedAt: Date.parse(`${day}T18:00`), status: 'done', items: [] } as never);

describe('§9 one of my notes at the right moment', () => {
  it('after a quiet week: once, then not again for a week, and it can be closed', async () => {
    await saveNote(note('a'));
    await saveNote(note('b', { easy: '', text: '' })); // no words: never shown
    await done('2027-02-09'); // 1 session last week
    await noteMoment(MON);
    expect((await noteCardNow(MON))?.id).toBe('a');
    expect((await allNotes()).find((n) => n.id === 'a')?.shownOn).toBe(MON);
    await closeNoteCard();
    expect(await noteCardNow(MON)).toBeUndefined();
    // Every day this week: nothing new.
    for (let k = 1; k < 7; k++) await noteMoment(addDays(MON, k));
    expect(await noteCardNow(addDays(MON, 6))).toBeUndefined();
  });

  it('nothing after a normal week, or on a pause', async () => {
    await saveNote(note('a'));
    await done('2027-02-09');
    await done('2027-02-11');
    await noteMoment(MON);
    expect(await noteCardNow(MON)).toBeUndefined();
    await db.sessions.clear();
    await startPause('vacation', { until: '2027-02-20', level: 'meals' }, '2027-02-16');
    await noteMoment('2027-02-17');
    expect(await noteCardNow('2027-02-17')).toBeUndefined();
  });

  it('after a longer gap without opening the app', async () => {
    await saveNote(note('a'));
    await done('2027-02-09');
    await done('2027-02-10');
    await noteMoment('2027-02-08');
    await noteMoment('2027-02-16');
    expect((await noteCardNow('2027-02-16'))?.id).toBe('a');
    expect(await getMeta('lastOpen', null)).toBe('2027-02-16');
  });

  it('a deleted note takes its photo with it, and comes back with undo', async () => {
    await saveNote(note('a'), { data: 'AAAA' });
    const [n] = await allNotes();
    expect(await db.photos.count()).toBe(1);
    const undo = await deleteNote(n);
    expect(await db.photos.count()).toBe(0);
    await undo();
    expect((await allNotes())[0].photoId).toBe(n.photoId);
    expect(await db.photos.count()).toBe(1);
  });
});

describe('§7 waist and progress photos', () => {
  it('one waist a day, photos replaced on the same day, and kept by the photo tidy-up', async () => {
    await saveWaist(MON, 95);
    await saveWaist(MON, 94.5);
    expect((await measures('waist')).map((m) => m.cm)).toEqual([94.5]);
    await saveBodyPhoto('front', MON, { data: 'AAAA' });
    await saveBodyPhoto('front', MON, { data: 'BBBB' });
    await saveBodyPhoto('side', MON, { data: 'CCCC' });
    await saveNote(note('a'), { data: 'DDDD' });
    expect(await db.photos.count()).toBe(3);
    await tidyPhotos(Date.now() + 3_600_000, MON);
    expect(await db.photos.count()).toBe(3);
    const due = await measureDue(addDays(MON, 14));
    expect(due).toEqual({ waist: 0, photos: 14, started: true });
  });
});

describe('§11 progress photos survive a restore and going back to the copy made before it', () => {
  const HOUR = 3_600_000;
  it('photos not in backups: the file has none, so the ones on the phone wait for 30 days', async () => {
    const older = await exportAll(db);
    await saveBodyPhoto('front', MON, { data: 'AAAA' });
    const beforeRestore = await exportAll(db);
    await importAll(db, older);
    await tidyPhotos(Date.now() + HOUR, MON); // the next start
    await importAll(db, beforeRestore);
    await tidyPhotos(Date.now() + HOUR, MON);
    const [front] = await measures('front');
    expect(await db.photos.get(front.photoId!)).toMatchObject({ data: 'AAAA' });
  });

  it('a file with photos adds its own and leaves the newer ones', async () => {
    await saveBodyPhoto('front', START, { data: 'OLD' });
    await setMeta('backupPhotos', true);
    const older = await exportAll(db);
    await setMeta('backupPhotos', false);
    await saveBodyPhoto('front', MON, { data: 'NEW' });
    const beforeRestore = await exportAll(db);
    await importAll(db, older);
    await importAll(db, beforeRestore);
    const fronts = await measures('front');
    expect(await Promise.all(fronts.map(async (m) => ((await db.photos.get(m.photoId!)) as { data?: string } | undefined)?.data))).toEqual(['OLD', 'NEW']);
  });

  it('after the 30 days, photos nothing points to are cleared as usual', async () => {
    const empty = await exportAll(db);
    await saveBodyPhoto('front', MON, { data: 'AAAA' });
    await importAll(db, empty);
    await tidyPhotos(Date.now() + 29 * 24 * HOUR, MON);
    expect(await db.photos.count()).toBe(1);
    await tidyPhotos(Date.now() + 31 * 24 * HOUR, MON);
    expect(await db.photos.count()).toBe(0);
  });
});

describe('§11 the summary for Claude', () => {
  it('question first, then the 4 weeks, well under the limit', async () => {
    for (let k = 0; k < 28; k += 2) await db.weighIns.put({ id: `w${k}`, day: addDays('2027-01-25', k), kg: 86 - k * 0.05 } as never);
    await done('2027-02-02');
    await saveWaist('2027-01-30', 95);
    await saveWaist('2027-02-13', 94);
    await db.reviews.put({ id: 'r', week: '2027-02-08', day: '2027-02-14', at: 1, suggestion: { rule: 10, text: 'Keep going, nothing to change.', reason: 'Regular and on trend.' }, answer: 'seen' } as never);
    const t = await summaryNow('2027-02-22');
    expect(t.split('\n')[0]).toBe(SUMMARY_ASK(4));
    expect(t).toContain('25 Jan to 21 Feb 2027');
    expect(t).toContain('Phase: Cut, week 5 of 8');
    expect(t).toContain('Week of 1 Feb: 1 session');
    expect(t).toContain('Week of 15 Feb: ');
    // A Monday alone isn't a week yet.
    expect(t).not.toContain('Week of 22 Feb');
    expect(t).toMatch(/Weight: trend 8\d(\.\d)? → 8\d(\.\d)? kg/);
    expect(t).toContain('Waist: 95 cm on 30 Jan → 94 cm on 13 Feb.');
    expect(t).toContain('14 Feb: Keep going, nothing to change. (seen) Why: Regular and on trend.');
    expect(wordCount(t)).toBeLessThan(SUMMARY.maxWords);
  });

  it('this week so far comes in from its 3rd day', async () => {
    const t = await summaryNow('2027-02-17');
    expect(t).toContain('Week of 15 Feb (so far, 3 days)');
    expect(t).toContain('18 Jan to 17 Feb 2027');
    expect(t.split('\n')[0]).toBe(SUMMARY_ASK(4));
  });

  it('this week on a pause that goes on past today counts only the days so far', async () => {
    await startPause('vacation', { until: '2027-02-28', level: 'meals' }, '2027-02-16');
    expect(await summaryNow('2027-02-18')).toContain('Week of 15 Feb (so far, 4 days): 0 sessions, 3 days paused, 0 of 1 days complete');
  });
});

describe('§2 how a phase went', () => {
  const cut = async () => ((await db.phases.toArray()) as unknown as { id: string; type: string; start?: string }[]).find((p) => p.type === 'cut' && p.start)!.id;
  const eat = (day: string, kcal?: number) =>
    db.foodLog.bulkPut(['breakfast', 'lunch', 'dinner'].map((meal, k) => ({ id: `${day}${meal}`, day, meal, at: Date.parse(`${day}T12:00`) + k, kind: 'food', kcal, protein: 50 })) as never[]);
  beforeEach(async () => {
    await setMeta('anchors', DEFAULT_ANCHORS);
    for (let k = 0; k < 28; k++) {
      const day = addDays('2027-01-25', k);
      await db.weighIns.put({ id: day, day, at: k, kg: 86 - k * 0.05 } as never);
      // The fourth day of each week without calories: not a complete day.
      await eat(day, k % 7 === 3 ? undefined : 700);
      if (k % 2 === 0) await done(day);
    }
    await db.reviews.bulkPut([{ id: 'r1', week: '2027-01-25', day: '2027-01-31', at: 1, helped: 'Lunch prepped on Sunday' }, { id: 'r2', week: '2027-01-04', day: '2027-01-10', at: 0, helped: 'An early night' }] as never[]);
    await changePhase({ type: 'maintain', weeks: 4 }, '2027-02-22');
  });

  it('shows the numbers and my review sentences, and saves one entry however often I tap', async () => {
    const id = await cut();
    const p = (await storyPage(id, '2027-02-23'))!;
    expect(p).toMatchObject({ running: false, story: { type: 'cut', start: '2027-01-25', last: '2027-02-21', weeks: 4, perWeek: 3.5, kcal: 2100, protein: 150, days: 24 }, sentences: [{ text: 'Lunch prepped on Sunday' }] });
    expect(p.story.kg![0]).toBeGreaterThan(p.story.kg![1]);
    await saveStory(id, p.story, 'Fixed lunches');
    const undo = await saveStory(id, p.story, ' Fixed lunches, early dinners ');
    const notes = await allNotes();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ from: 'phase', text: 'Fixed lunches, early dinners', when: '25 Jan to 21 Feb 2027', story: { kcal: 2100 } });
    // A copy: what I change later in the diary doesn't change it.
    await db.foodLog.clear();
    expect((await storyPage(id, '2027-02-23'))!.saved!.story!.kcal).toBe(2100);
    await undo();
    expect((await allNotes())[0].text).toBe('Fixed lunches');
  });

  it('at the right moment only with a sentence of mine', async () => {
    const id = await cut();
    const { story } = (await storyPage(id, '2027-02-23'))!;
    await db.sessions.clear();
    await saveStory(id, story, '');
    await noteMoment('2027-03-08');
    expect(await noteCardNow('2027-03-08')).toBeUndefined();
    await saveStory(id, story, 'Fixed lunches');
    await noteMoment('2027-03-15');
    expect(await noteCardNow('2027-03-15')).toMatchObject({ text: 'Fixed lunches', story: { type: 'cut' } });
  });
});
