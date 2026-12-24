import { describe, expect, it } from 'vitest';
import { cookedWhen, firstOffer, goneAfter, goneForLeft, leftOf, linksForCopy, offered, type CookedPot } from './pots';

const pot = (p: Partial<CookedPot> = {}): CookedPot => ({ id: 'p1', name: 'Chili', cooked: '2026-12-20', at: 0, items: [], gone: 0, ...p });
const ate = (...shares: number[]) => shares.map((share) => ({ pots: [{ id: 'p1', share }] }));

describe('what’s left of a pot (§6.3)', () => {
  it('kept all the rest: everything I didn’t eat is left', () => {
    expect(goneAfter(0.4, 'rest')).toBe(0);
    expect(leftOf(pot(), ate(0.4))).toBeCloseTo(0.6);
  });
  it('others ate with me: only what I kept is left, not one minus my share', () => {
    const gone = goneAfter(0.4, 0.2);
    expect(gone).toBeCloseTo(0.4);
    expect(leftOf(pot({ gone }), ate(0.4))).toBeCloseTo(0.2);
  });
  it('nothing kept: nothing left', () => expect(leftOf(pot({ gone: goneAfter(0.4, 'none') }), ate(0.4))).toBe(0));
  it('more kept than there is: at most the rest', () => expect(goneAfter(0.7, 0.9)).toBe(0));
  it('each portion is taken off, also a planned one, and a deleted one comes back', () => {
    expect(leftOf(pot(), ate(0.4, 0.3))).toBeCloseTo(0.3);
    expect(leftOf(pot(), ate(0.4))).toBeCloseTo(0.6);
  });
  it('three thirds leave nothing, not 1 %', () => expect(leftOf(pot(), ate(0.33, 0.33, 0.33))).toBe(0));
  it('only its own portions count, also inside a combined entry', () => {
    expect(leftOf(pot(), [{ pots: [{ id: 'p1', share: 0.25 }, { id: 'other', share: 0.5 }] }, { pots: undefined }])).toBeCloseTo(0.75);
  });
  it('“It’s gone”: nothing left', () => expect(leftOf(pot({ done: true }), ate(0.4))).toBe(0));
  it('more eaten than there was: 0, never below', () => expect(leftOf(pot(), ate(0.8, 0.8))).toBe(0));
  it('corrected by hand, up or down: what’s left is what I said', () => {
    for (const left of [0.1, 0.5, 0.9, 1]) {
      const p = pot({ gone: 0.2 });
      expect(leftOf({ ...p, gone: goneForLeft(p, ate(0.4), left) }, ate(0.4))).toBeCloseTo(left);
    }
  });
});

describe('what’s offered first', () => {
  it('about one portion left: the rest', () => {
    expect(firstOffer(0.6, 0.4)).toEqual({ share: 0.6, rest: true });
    expect(firstOffer(0.2, 0.4)).toEqual({ share: 0.2, rest: true });
  });
  it('clearly more: my usual portion', () => expect(firstOffer(0.75, 0.25)).toEqual({ share: 0.25, rest: false }));
  it('no usual portion known: the rest', () => expect(firstOffer(0.75)).toEqual({ share: 0.75, rest: true }));
});

describe('how long it’s offered', () => {
  it('cooked on Sunday: offered until Wednesday', () => {
    expect(offered(pot(), '2026-12-20')).toBe(true);
    expect(offered(pot(), '2026-12-23')).toBe(true);
    expect(offered(pot(), '2026-12-24')).toBe(false);
  });
  it('only planned: for the days after, not for the day it’s cooked', () => {
    expect(offered(pot(), '2026-12-20', true)).toBe(false);
    expect(offered(pot(), '2026-12-21', true)).toBe(true);
    expect(cookedWhen('2026-12-20', '2026-12-18', true)).toBe('to cook on Sunday');
    expect(cookedWhen('2026-12-20', '2026-12-20', true)).toBe('to cook today');
  });
  it('not for a day before it was cooked', () => expect(offered(pot(), '2026-12-19')).toBe(false));
  it('says when, in words', () => {
    expect(cookedWhen('2026-12-20', '2026-12-20')).toBe('cooked today');
    expect(cookedWhen('2026-12-20', '2026-12-21')).toBe('cooked yesterday');
    expect(cookedWhen('2026-12-20', '2026-12-22')).toBe('cooked on Sunday');
    expect(cookedWhen('2026-12-20', '2026-12-29')).toBe('cooked 9 days ago');
  });
});

describe('“Same as yesterday” for a portion', () => {
  const p = [{ id: 'p1', share: 0.4 }];
  it('comes out of the pot if there’s enough left', () => expect(linksForCopy(p, { p1: 0.4 })).toEqual(p));
  it('is only a copy of the numbers if there isn’t', () => {
    expect(linksForCopy(p, { p1: 0.2 })).toBeUndefined();
    expect(linksForCopy(p, {})).toBeUndefined();
    expect(linksForCopy(undefined, {})).toBeUndefined();
  });
});
