import { describe, expect, it } from 'vitest';
import { heaviestDumbbell, presetGym } from './gym';
import { LIBRARY, libraryExercise } from './library';
import { phaseRow } from './prescribe';
import { candidates, fill, harderOptions, PROGRAMMES, programme, spreadChanges, swapOptions, template, type FillContext } from './programme';
import type { SessionTemplate, TrainingPhase } from './types';

/** The science check (§5.1, §5.2, 31 December 2026): sets spread more evenly, without more of them. */

const ctx = (o: Partial<FillContext> = {}): FillContext => ({ gym: presetGym(), exercises: LIBRARY, prefs: {}, sore: [], stopped: [], chosen: {}, ...o });
const e = (id: string) => libraryExercise(id)!;
const slotOf = (key: string) => PROGRAMMES[0].sessions.flatMap((t) => t.blocks.flatMap((b) => b.slots)).find((s) => s.key === key)!;
const sets = (phase: TrainingPhase, role: Parameters<typeof phaseRow>[1], x: Parameters<typeof phaseRow>[2]) => {
  const r = phaseRow(phase, role, x);
  return r.sets + (r.lighter?.sets ?? 0);
};
/** Sets per muscle in a week; an exercise that only helps a muscle counts as half. */
function perMuscle(sessions: SessionTemplate[], phase: TrainingPhase, c = ctx()) {
  const n: Record<string, number> = {};
  for (const t of sessions)
    for (const f of fill(t, c).flat()) {
      const k = sets(phase, f.slot.role, f.exercise);
      for (const m of f.exercise.muscles) n[m] = (n[m] ?? 0) + k;
      for (const m of f.exercise.secondary) n[m] = (n[m] ?? 0) + k / 2;
    }
  return n;
}
const OLD: Record<string, string> = { 'upper-a/vpush': 'seated-db-press', 'upper-b/rear': 'band-pull-apart', 'lower-b/single': 'bulgarian-split-squat' };

describe('sets per muscle and week, with my gear', () => {
  it('every big muscle gets 9 to 15, in a Cut and in Maintain', () => {
    expect(heaviestDumbbell(presetGym())).toBe(12);
    for (const type of ['cut', 'maintain'] as const) {
      const n = perMuscle(PROGRAMMES[0].sessions, { type });
      for (const m of ['chest', 'hamstrings', 'lats', 'upper back', 'thighs', 'glutes', 'biceps', 'triceps']) {
        expect(n[m], `${type} ${m}`).toBeGreaterThanOrEqual(9);
        expect(n[m], `${type} ${m}`).toBeLessThanOrEqual(15);
      }
      expect(n).toMatchObject({ chest: 9, hamstrings: 9, thighs: 10.5, glutes: 13.5, 'upper back': 13.5, lats: 9, triceps: 9, biceps: 9 });
    }
  });
  it('before: chest and hamstrings 6, glutes and upper back 16.5', () => {
    expect(perMuscle(PROGRAMMES[0].sessions, { type: 'maintain' }, ctx({ chosen: OLD }))).toMatchObject({ chest: 6, hamstrings: 6, thighs: 13.5, glutes: 16.5, 'upper back': 16.5 });
  });
  it('no more sets in any workout', () => {
    for (const phase of [{ type: 'cut' }, { type: 'maintain' }, { type: 'reentry', step: 1 }] as TrainingPhase[])
      for (const t of PROGRAMMES[0].sessions) {
        const n = (c: FillContext) => fill(t, c).flat().reduce((a, f) => a + sets(phase, f.slot.role, f.exercise), 0);
        expect(n(ctx()), t.name).toBe(n(ctx({ chosen: OLD })));
      }
  });
  it('the easy weeks use the new exercises, with one set each in step 1', () => {
    for (const id of ['push-up', 'lateral-raise', 'band-leg-curl']) expect(sets({ type: 'reentry', step: 1 }, id === 'push-up' ? 'light' : 'accessory', e(id)), id).toBe(1);
  });
});

describe('the three changes', () => {
  it('are told with what was there before, and my own choices win and aren’t on the list', () => {
    const list = (c: FillContext, p = 'upper-lower') => spreadChanges(programme(p), c).map((x) => [x.session, x.was.id, x.now.id]);
    expect(list(ctx())).toEqual([
      ['Upper A', 'seated-db-press', 'push-up'],
      ['Upper B', 'band-pull-apart', 'lateral-raise'],
      ['Lower B', 'bulgarian-split-squat', 'band-leg-curl'],
    ]);
    const mine = ctx({ chosen: { 'upper-a/vpush': 'standing-db-press', 'lower-b/single': 'db-hip-thrust' } });
    expect(fill(template('upper-a')!, mine).flat().map((f) => f.exercise.id)).toContain('standing-db-press');
    expect(fill(template('lower-b')!, mine).flat().map((f) => f.exercise.id)).toContain('db-hip-thrust');
    expect(list(mine).map((x) => x[0])).toEqual(['Upper B']);
    expect(list(ctx(), 'full-body')).toEqual([]);
  });
  it('"Keep the old one" keeps exactly that one', () => {
    for (const x of spreadChanges(PROGRAMMES[0], ctx())) {
      const c = ctx({ chosen: { [x.slot]: x.was.id } });
      expect(fill(template(x.slot.split('/')[0])!, c).flat().find((f) => f.slot.key === x.slot)!.exercise.id).toBe(x.was.id);
      expect(spreadChanges(PROGRAMMES[0], c).map((y) => y.slot)).not.toContain(x.slot);
    }
  });
});

describe('the new exercises', () => {
  it('every one says how deep, except holds and carries', () => {
    expect(LIBRARY.filter((x) => !x.depth).map((x) => x.id).filter((id) => !e(id).seconds && e(id).pattern !== 'carry')).toEqual([]);
  });
  it('push-ups get harder in this order: feet up, a band, and never the barbell; the easier one has raised hands', () => {
    const s = slotOf('upper-a/vpush');
    expect(harderOptions(s, e('push-up'), ctx(), ['bench', 'barbell-row']).map((x) => x.id)).toEqual(['feet-up-push-up', 'band-push-up']);
    expect(harderOptions(s, e('push-up'), ctx({ gym: { ...presetGym(), bands: [] } }), ['bench']).map((x) => x.id)).toEqual(['feet-up-push-up']);
    expect(harderOptions(s, e('raised-push-up'), ctx(), ['bench']).map((x) => x.id)).toEqual(['push-up']);
    expect(candidates(s, ctx()).map((x) => x.id)).toContain(e('push-up').easier);
  });
  it('a leg curl that gets easy never becomes a hip thrust', () => {
    expect(harderOptions(slotOf('lower-b/single'), e('band-leg-curl'), ctx(), ['deadlift'])).toEqual([]);
  });
  it('a calf raise is offered for the core exercise on Lower B, and is never there by itself', () => {
    const s = slotOf('lower-b/core');
    expect(swapOptions(s, 'pallof-press', ctx()).map((x) => x.id)).toContain('calf-raise');
    for (const gym of [presetGym(), { ...presetGym(), bands: [] }, { ...presetGym(), dumbbells: { kind: 'adjustable' as const, min: 2, max: 24, step: 2 } }])
      for (const p of PROGRAMMES) for (const t of p.sessions) expect(fill(t, ctx({ gym })).flat().map((f) => f.exercise.id)).not.toContain('calf-raise');
  });
});
