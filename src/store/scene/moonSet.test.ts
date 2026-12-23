import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HOP_SECONDS, hopHeight, MOON_R, moonGround } from './moonSet';

describe('the moon set', () => {
  it('hops high and slow, and comes back down', () => {
    expect(HOP_SECONDS).toBeGreaterThan(2);
    expect(hopHeight(HOP_SECONDS / 2)).toBeGreaterThan(1.2);
    expect(hopHeight(0)).toBe(0);
    expect(hopHeight(HOP_SECONDS + 0.1)).toBe(0);
  });

  it('is level where the stairs come down, and nowhere too steep to walk', () => {
    expect(Math.abs(moonGround(-(MOON_R - 1.6), 0))).toBeLessThan(0.02);
    for (let a = -7; a <= 7; a += 0.1) {
      for (let r = -7; r <= 7; r += 0.1) {
        expect(Math.abs(moonGround(a + 0.05, r) - moonGround(a, r))).toBeLessThan(0.08);
      }
    }
  });

  it('ships its photograph of the Earth', () => {
    expect(existsSync('public/textures/earth-apollo17.jpg')).toBe(true);
  });
});
