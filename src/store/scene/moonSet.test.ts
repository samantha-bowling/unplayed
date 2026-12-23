import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STAIR_IN, STAIR_OUT, treadTops } from './moonStairs';
import { HOP_SECONDS, hopHeight, MOON_H, MOON_R, moonGround } from './moonSet';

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

  it('keeps every step above the ground, the last one included', () => {
    const tops = treadTops(MOON_H - 0.3);
    const turn = Math.PI * 1.35;
    tops.forEach((y, i) => {
      for (const r of [STAIR_IN, (STAIR_IN + STAIR_OUT) / 2, STAIR_OUT]) {
        // the foot is straight behind you as you face the set
        const a = Math.PI - (i / tops.length) * turn;
        expect(y - moonGround(Math.cos(a) * r, Math.sin(a) * r)).toBeGreaterThan(0.05);
        expect(y - moonGround(Math.cos(a) * r, -Math.sin(a) * r)).toBeGreaterThan(0.05);
      }
    });
  });

  it('ships its photograph of the Earth', () => {
    expect(existsSync('public/textures/earth-apollo17.jpg')).toBe(true);
  });
});
