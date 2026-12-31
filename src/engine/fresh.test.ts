import { describe, expect, it } from 'vitest';
import { changedLately, freshOptions, freshTime, type SlotDone } from './fresh';
import { presetGym } from './gym';
import { LIBRARY } from './library';
import type { Phase, PhaseNow } from './phases';
import { barbellSetup, fill, PROGRAMMES, programme, type FillContext } from './programme';
import type { Gym } from './types';

const ctx = (o: Partial<FillContext> = {}): FillContext => ({ gym: presetGym(), exercises: LIBRARY, prefs: {}, sore: [], stopped: [], chosen: {}, ...o });
const none = { avoid: [], changed: () => false };
const names = (id: string, c: FillContext) => Object.fromEntries(programme(id).sessions.flatMap((t) => fill(t, c).flat().map((f) => [f.slot.key, f.exercise.id])));

describe('§5.2 fresh accessories', () => {
  it('one alternative each, never a main lift or its lighter version, nothing that’s in the programme already', () => {
    const { options } = freshOptions(programme('upper-lower'), ctx(), none);
    const now = names('upper-lower', ctx());
    expect(options.length).toBeGreaterThanOrEqual(8);
    expect(options.every((x) => !/main|light/.test(x.slot) && !x.now.main && !x.other.main)).toBe(true);
    expect(new Set(options.map((x) => x.slot)).size).toBe(options.length);
    expect(new Set(options.map((x) => x.other.id)).size).toBe(options.length);
    expect(options.filter((x) => Object.values(now).includes(x.other.id))).toEqual([]);
    for (const main of ['upper-a/main', 'lower-a/hinge', 'upper-b/hpush', 'lower-b/squat']) expect(options.find((x) => x.slot === main)).toBeUndefined();
  });

  it('switching some changes exactly those, in every programme and gym, and never makes two barbell set-ups in one superset', () => {
    const p = presetGym();
    const gyms: Gym[] = [p, { ...p, bench: 'flat' }, { ...p, bands: [] }, { ...p, pullup: false }] as Gym[];
    for (const gym of gyms)
      for (const pr of PROGRAMMES) {
        const c = ctx({ gym });
        const { options } = freshOptions(pr, c, none);
        const before = names(pr.id, c);
        for (let mask = 0; mask < 2 ** options.length; mask += options.length > 8 ? 37 : 1) {
          const chosen = Object.fromEntries(options.filter((_, i) => mask & (1 << i)).map((x) => [x.slot, x.other.id]));
          expect(names(pr.id, { ...c, chosen })).toEqual({ ...before, ...chosen });
          for (const t of pr.sessions) for (const b of fill(t, { ...c, chosen })) expect(b.filter((f) => barbellSetup(f.exercise)).length).toBeLessThan(2);
        }
      }
  });

  it('only what I like or find fine, what I like first, and nothing that loads a sore spot', () => {
    const base = freshOptions(programme('upper-lower'), ctx(), none).options;
    const curl = base.find((x) => x.slot === 'upper-b/biceps')!;
    expect(freshOptions(programme('upper-lower'), ctx({ prefs: { [curl.other.id]: 'dont' } }), none).options.find((x) => x.slot === curl.slot)?.other.id).not.toBe(curl.other.id);
    expect(freshOptions(programme('upper-lower'), ctx({ prefs: { 'band-curl': 'like' }, chosen: { 'upper-b/biceps': 'db-curl' } }), none).options.find((x) => x.slot === curl.slot)?.other.id).toBe('band-curl');
    for (const joint of ['shoulder', 'elbow', 'knee', 'lower-back'] as const) {
      const sore = freshOptions(programme('upper-lower'), ctx(), { ...none, avoid: [joint] });
      expect(sore.options.every((x) => !x.other.joints.includes(joint))).toBe(true);
      expect(freshOptions(programme('upper-lower'), ctx({ sore: [joint] }), none).options.every((x) => !x.other.joints.includes(joint))).toBe(true);
    }
  });

  it('what evens out the sets stays that way: no split squat for the leg curl (31 December 2026)', () => {
    const of = (c: FillContext) => freshOptions(programme('upper-lower'), c, none).options.find((x) => x.slot === 'lower-b/single');
    expect(of(ctx())).toBeUndefined();
    // Kept the old one: then another one for one leg.
    expect(of(ctx({ chosen: { 'lower-b/single': 'bulgarian-split-squat' } }))?.other.pattern).toBe('single-leg');
  });

  it('not one that changed in the last 6 weeks', () => {
    const at = (day: string, exerciseId: string): SlotDone => ({ day, slot: 'upper-b/biceps', exerciseId });
    const lately = (done: SlotDone[], chosen?: string) => changedLately('upper-b/biceps', 'db-curl', done, chosen, '2027-03-01');
    expect(lately([])).toBe(false);
    expect(lately([at('2027-02-10', 'db-curl')])).toBe(false); // new to me, but nothing was there before
    expect(lately([at('2027-01-05', 'hammer-curl'), at('2027-02-10', 'db-curl')])).toBe(true);
    expect(lately([at('2026-11-05', 'hammer-curl'), at('2026-12-10', 'db-curl')])).toBe(false);
    expect(lately([at('2027-02-20', 'hammer-curl')])).toBe(true); // changed since the last workout
    expect(lately([at('2026-12-10', 'db-curl')], '2027-02-01')).toBe(true); // chosen again
    expect(lately([at('2026-12-10', 'db-curl')], '2027-01-10')).toBe(false);
    const { options, without } = freshOptions(programme('upper-lower'), ctx(), { ...none, changed: (s) => s === 'upper-b/biceps' });
    expect(options.find((x) => x.slot === 'upper-b/biceps')).toBeUndefined();
    expect(without).toBeGreaterThanOrEqual(1);
  });

  it('in the first 2 weeks of a phase, not in Re-entry, on a pause or in a break inside a Cut', () => {
    const at = (type: Phase['type'], day: number, o: Partial<Phase> = {}, paused?: PhaseNow['paused']) => freshTime({ phase: { type, ...o }, day, paused } as PhaseNow);
    for (const t of ['cut', 'maintain', 'build', 'peak'] as const) expect([at(t, 1), at(t, 14), at(t, 15)]).toEqual([true, true, false]);
    expect(at('reentry', 1)).toBe(false);
    expect(at('maintain', 3, { resumes: 'cut' })).toBe(false);
    expect(at('cut', 3, {}, {} as PhaseNow['paused'])).toBe(false);
    expect(freshTime(undefined)).toBe(false);
  });
});
