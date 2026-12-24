import { describe, expect, it } from 'vitest';
import { doughAt, HANDS, isOpen } from './neighbors';

describe('the shops next door', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 23, h, m);
  it('pizza is 11 AM to midnight on the clock, whatever the street looks like', () => {
    const open = (h: number, m = 0) => (['dawn', 'day', 'dusk', 'night'] as const).map((p) => isOpen('pizza', p, at(h, m)));
    for (const [h, m] of [[11, 0], [17, 30], [23, 59]]) expect(open(h, m)).toEqual([true, true, true, true]);
    for (const [h, m] of [[0, 0], [3, 0], [10, 59]]) expect(open(h, m)).toEqual([false, false, false, false]);
  });
  it('the pawn shop keeps to daylight', () => {
    expect((['dawn', 'day', 'dusk', 'night'] as const).map((p) => isOpen('pawn', p, at(12)))).toEqual([false, true, false, false]);
  });
  it('an ordinary toss leaves the hands and comes back to them', () => {
    expect(doughAt(0, false).y).toBe(0);
    expect(doughAt(0.475, false).y).toBeGreaterThan(0.5);
    expect(doughAt(0.95, false)).toMatchObject({ done: true });
    expect(doughAt(0.95, false).y).toBeCloseTo(0);
  });
  it('the big one sticks, drops on the cook and ends, never through the ceiling', () => {
    const seen: string[] = [];
    let t = 0;
    for (; t < 10 && !doughAt(t, true).done; t += 0.02) {
      const { y, at } = doughAt(t, true);
      expect(y).toBeLessThan(3 - 0.19 - HANDS);
      if (seen[seen.length - 1] !== at) seen.push(at);
    }
    expect(seen).toEqual(['air', 'ceiling', 'air', 'hat']);
    expect(t).toBeLessThan(6);
  });
});
