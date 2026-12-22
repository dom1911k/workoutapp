import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { presetGym } from '../engine/gym';
import { SUMMARY_ASK, wordCount } from '../engine/lookback';
import { SUMMARY } from '../engine/tuning';
import { exportAll, importAll } from './backup';
import { addDays } from './day';
import { db, getMeta, setMeta } from './db';
import { allNotes, closeNoteCard, deleteNote, measureDue, measures, noteCardNow, noteMoment, saveBodyPhoto, saveNote, saveWaist, summaryNow } from './lookback';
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
    expect(t).toContain('Phase: Cut · week 5 of 8');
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
