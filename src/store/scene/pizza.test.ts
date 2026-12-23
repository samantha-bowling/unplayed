import { describe, expect, it } from 'vitest';
import { seeded } from '../lib/picker';
import { PIE_R, toppingSpots } from './pizza';

describe('topping spots', () => {
  it('keeps every topping on its own slice, and off the crust', () => {
    for (const [a0, a1, n] of [[0, 0.1, 1], [0.4, 1.3, 12], [2, 5, 40], [0, Math.PI * 2, 72]] as const) {
      const spots = toppingSpots(a0, a1, n, 0.008, seeded(3));
      expect(spots).toHaveLength(n);
      spots.forEach(([a, r]) => {
        expect(a).toBeGreaterThanOrEqual(a0);
        expect(a).toBeLessThanOrEqual(a1);
        expect(r).toBeLessThan(PIE_R - 0.02);
      });
    }
  });

  it('spreads them out', () => {
    const at = toppingSpots(0, 1.2, 12, 0.009, seeded(5)).map(([a, r]) => [Math.cos(a) * r, Math.sin(a) * r]);
    const near = at.flatMap(([x, z], i) => at.slice(i + 1).map(([u, v]) => Math.hypot(x - u, z - v)));
    expect(Math.min(...near)).toBeGreaterThan(0.012);
  });
});
