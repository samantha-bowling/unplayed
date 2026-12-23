import { describe, expect, it } from 'vitest';
import { flight } from './lotLife';

describe('birds startled off the wire', () => {
  it('leave from their own spot and come back to it', () => {
    for (let seed = 0; seed < 5; seed++)
      for (const u of [0, 1]) flight(u, seed).forEach((v) => expect(Math.abs(v)).toBeLessThan(1e-9));
  });
  it('go up and away over the roof, never down through it', () => {
    for (let seed = 0; seed < 5; seed++)
      for (let u = 0.05; u < 1; u += 0.05) {
        const [, y, z] = flight(u, seed);
        expect(y).toBeGreaterThan(0);
        expect(z).toBeLessThan(0);
      }
  });
});
