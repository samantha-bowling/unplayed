import { describe, expect, it, vi } from 'vitest';
import { fillStep, tapWater } from './tapWater';

// no canvas in the test browser: the pictures on the water don't matter here
vi.mock('../engine/textures', async () => {
  const { Texture } = await import('three');
  return { canvasTexture: () => new Texture(), px: () => undefined };
});

const spec = { spout: [0, 1, 0] as [number, number, number], floor: 0.7, pool: { x: 0, z: 0, rx: 0.2, rz: 0.2, rise: 0.05, square: 1 } };

describe('a running tap', () => {
  it('fills to the top and no further, and empties completely', () => {
    let level = 0;
    for (let i = 0; i < 400; i++) level = fillStep(level, true, 0.05);
    expect(level).toBe(1);
    for (let i = 0; i < 100; i++) level = fillStep(level, false, 0.05);
    expect(level).toBe(0);
  });
  it('keeps going while it is on, and clears itself away once it has drained', () => {
    for (const reduce of [false, true]) {
      const w = tapWater(spec, reduce);
      w.turn(true);
      for (let i = 0; i < 40; i++) expect(w.step(0.05)).toBe(true);
      w.turn(false);
      expect(w.step(0.05)).toBe(true);
      let steps = 0;
      while (w.step(0.05) && steps < 500) steps++;
      expect(steps).toBeLessThan(100);
      expect(w.group.visible).toBe(false);
    }
  });
});
