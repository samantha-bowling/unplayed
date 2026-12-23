import { describe, expect, it } from 'vitest';
import { doughAt, HANDS, isOpen } from './neighbors';

describe('the shops next door', () => {
  it('keep their hours: pizza late, pawn by day, both shut at dawn', () => {
    expect((['dawn', 'day', 'dusk', 'night'] as const).map((p) => [isOpen('pizza', p), isOpen('pawn', p)])).toEqual([[false, false], [true, true], [true, false], [true, false]]);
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
