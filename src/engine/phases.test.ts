import { describe, expect, it } from 'vitest';
import { activeDays, cutWeeks, endQuestion, expectedBand, expectedWords, lastSwitch, notJudged, phaseNow, phaseOn, phaseText, trainingPhaseOf, type Pause, type Phase } from './phases';
import { dayTargets } from './targets';

let t = 0;
const ph = (o: Partial<Phase> & Pick<Phase, 'type'>): Phase => ({ id: o.type + ++t, tracking: 'full', createdAt: t, ...o });
const body = { kg: 85, heightCm: 180, age: 38, sex: 'male' as const, activity: 'some' as const };

describe('§2 phases', () => {
  it('counts weeks from the start: day 1 is week 1, day 8 week 2', () => {
    const cut = ph({ type: 'cut', start: '2027-01-04', weeks: 8 });
    expect(phaseNow([cut], [], '2027-01-04')!.week).toBe(1);
    expect(phaseNow([cut], [], '2027-01-10')!.week).toBe(1);
    expect(phaseNow([cut], [], '2027-01-11')!.week).toBe(2);
    expect(phaseText(phaseNow([cut], [], '2027-01-18')!)).toBe('Cut · week 3 of 8');
  });

  it('§6.7 a pause holds the phase: it continues with the same number of weeks left', () => {
    const cut = ph({ type: 'cut', start: '2027-01-04', weeks: 8 });
    // 21 days of Cut, then a 14-day vacation.
    const pause: Pause = { id: 'p', kind: 'vacation', start: '2027-01-25', end: '2027-02-08', level: 'meals' };
    expect(phaseNow([cut], [pause], '2027-01-30')!.paused).toBeTruthy();
    expect(phaseNow([cut], [pause], '2027-01-30')!.week).toBe(4); // on hold, week 4 waits
    const back = phaseNow([cut], [pause], '2027-02-08')!;
    expect(back.paused).toBeUndefined();
    expect(back.day).toBe(22);
    expect(back.week).toBe(4);
    expect(activeDays(cut, [cut], [pause], '2027-02-08')).toBe(22);
  });

  it('an inserted Re-entry holds the Cut, then the Cut continues where it was', () => {
    const cut = ph({ type: 'cut', start: '2027-01-04', weeks: 8 });
    const re = ph({ type: 'reentry', start: '2027-02-01', end: '2027-02-15', weeks: 2, resumes: cut.id });
    const all = [cut, re];
    expect(phaseOn(all, '2027-02-05')!.id).toBe(re.id);
    const now = phaseNow(all, [], '2027-02-05')!;
    expect(now.then?.id).toBe(cut.id);
    expect(trainingPhaseOf(now)).toEqual({ type: 'reentry', week: 1, weeks: 2 });
    const after = phaseNow(all, [], '2027-02-15')!;
    expect(after.phase.id).toBe(cut.id);
    expect(after.day).toBe(29); // 28 days before the Re-entry, this is the 29th
    expect(after.week).toBe(5);
  });

  it('past the planned length: "week 9, planned 8", and the end question is asked', () => {
    const cut = ph({ type: 'cut', start: '2027-01-04', weeks: 8 });
    const plan = ph({ type: 'maintain', weeks: 2, order: 1 });
    expect(endQuestion([cut, plan], [], '2027-02-27')).toBeUndefined(); // day 55
    const q = endQuestion([cut, plan], [], '2027-02-28')!; // day 56, the last day
    expect(q.reason).toBe('end');
    expect((q.next as Phase).type).toBe('maintain');
    expect(q.breakFirst).toBe(false);
    expect(phaseText(phaseNow([cut], [], '2027-03-01')!)).toBe('Cut · week 9, planned 8');
  });

  it('suggests a maintenance break after 10 weeks of cutting, even when the plan is longer', () => {
    const cut = ph({ type: 'cut', start: '2027-01-04', weeks: 12 });
    expect(endQuestion([cut], [], '2027-03-13')).toBeUndefined(); // 9 weeks + 6 days
    const q = endQuestion([cut], [], '2027-03-14')!; // 10 weeks done
    expect(q).toMatchObject({ reason: 'long-cut', breakFirst: true, cutWeeks: 10 });
    // After a 2-week break the count starts again.
    const brk = ph({ type: 'maintain', start: '2027-03-15', end: '2027-03-29', weeks: 2, resumes: cut.id });
    expect(cutWeeks(cut, [cut, brk], [], '2027-04-04')).toBe(1);
  });

  it('"ask again later" waits', () => {
    const cut = ph({ type: 'cut', start: '2027-01-04', weeks: 8, askAfter: '2027-03-07' });
    expect(endQuestion([cut], [], '2027-03-01')).toBeUndefined();
    expect(endQuestion([cut], [], '2027-03-07')).toBeTruthy();
  });

  it('nothing is asked on a pause', () => {
    const cut = ph({ type: 'cut', start: '2027-01-04', weeks: 1 });
    const pause: Pause = { id: 'p', kind: 'ill', start: '2027-01-08', level: 'off' };
    expect(endQuestion([cut], [pause], '2027-01-12')).toBeUndefined();
  });

  it('§6.7 weigh-ins in the first 7 days after a pause are not judged', () => {
    const pause: Pause = { id: 'p', kind: 'vacation', start: '2027-01-01', end: '2027-01-15', level: 'meals' };
    expect(notJudged([pause], '2027-01-15', 7)).toBe(true);
    expect(notJudged([pause], '2027-01-21', 7)).toBe(true);
    expect(notJudged([pause], '2027-01-22', 7)).toBe(false);
  });

  it('the last switch is the latest phase change or return from a pause', () => {
    const re = ph({ type: 'reentry', start: '2027-01-01', end: '2027-01-22', weeks: 3 });
    const cut = ph({ type: 'cut', start: '2027-01-22', weeks: 8 });
    expect(lastSwitch([re, cut], [], '2027-02-10')).toBe('2027-01-22');
    const pause: Pause = { id: 'p', kind: 'ill', start: '2027-02-01', end: '2027-02-05', level: 'off' };
    expect(lastSwitch([re, cut], [pause], '2027-02-10')).toBe('2027-02-05');
  });

  it('the expected trend in words', () => {
    expect(expectedWords('cut', 80)).toBe('0.2–0.6 kg less a week');
    expect(expectedWords('maintain', 80)).toBe('within 0.2 kg a week either way');
    expect(expectedWords('reentry', 80)).toBe('roughly flat, not judged');
  });
});

describe('§6.5 targets by phase', () => {
  const maint = dayTargets(body, 'maintain');
  it('Re-entry and Maintain eat what you burn; Build +5 %; Peak what you burn', () => {
    expect(dayTargets(body, 'reentry').kcal).toBe(maint.kcal);
    expect(dayTargets(body, 'build').kcal).toBe(Math.round((maint.burn * 1.05) / 10) * 10);
    expect(dayTargets(body, 'peak').kcal).toBe(maint.kcal);
  });
  it('protein: 2.0 g/kg in a Cut, 1.8 otherwise', () => {
    expect(dayTargets(body, 'cut').protein).toBe(170);
    expect(dayTargets(body, 'build').protein).toBe(153);
  });
  it('review adjustments move the target, never below the floor', () => {
    expect(dayTargets(body, 'cut', { kcalAdjust: 100 }).kcal).toBe(dayTargets(body, 'cut').kcal + 100);
    const low = dayTargets(body, 'cut', { kcalAdjust: -2000 });
    expect(low.kcal).toBe(low.floor);
    expect(low.floorLimited).toBe(true);
    // What you burn, learned: shifts everything, the floor too.
    const learned = dayTargets(body, 'maintain', { burnAdjust: 200 });
    expect(learned.burn).toBe(maint.burn + 200);
    expect(learned.floor).toBeGreaterThan(maint.floor);
  });
});

describe('§7 the expected band behind the trend', () => {
  const trend = [
    { day: '2027-01-01', trend: 90 },
    { day: '2027-01-04', trend: 89.8 },
    { day: '2027-01-20', trend: 88.9 },
  ];
  it('opens from the trend on the first day by the band a week', () => {
    const b = expectedBand('cut', '2027-01-04', trend, '2027-02-01')!;
    expect(b[0]).toEqual({ day: '2027-01-04', lo: 89.8, hi: 89.8 });
    // 4 weeks of −0.75 to −0.25 % a week.
    expect(b[1].day).toBe('2027-02-01');
    expect(b[1].lo).toBeCloseTo(89.8 * (1 - 0.03), 5);
    expect(b[1].hi).toBeCloseTo(89.8 * (1 - 0.01), 5);
  });
  it('starts at the first weigh-in when the phase began before any', () => {
    const b = expectedBand('maintain', '2026-12-20', trend, '2027-01-29')!;
    expect(b[0]).toEqual({ day: '2027-01-01', lo: 90, hi: 90 });
    expect(b[1].lo).toBeLessThan(90);
    expect(b[1].hi).toBeGreaterThan(90);
  });
  it('has none for Re-entry or without a trend', () => {
    expect(expectedBand('reentry', '2027-01-04', trend, '2027-02-01')).toBeUndefined();
    expect(expectedBand('cut', '2027-01-04', [], '2027-02-01')).toBeUndefined();
  });
});
