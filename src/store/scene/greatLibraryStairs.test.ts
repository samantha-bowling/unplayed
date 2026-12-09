import { describe, expect, it } from 'vitest';
import { stairAt } from './greatLibrary';

// the front-right stair: its pole on the gallery's edge (x 4.7), the gallery floor 4.9 up
const st = { s: 1 as const, x: 4.7, z: -2.7 };
const LEN = 1.5 + (0.77 * 400 * Math.PI) / 180 + 0.75;

describe('spiral stair walking line', () => {
  it('starts on the floor clear of the stair and ends on the gallery, past the balustrade', () => {
    const foot = stairAt(st, 0);
    const top = stairAt(st, LEN);
    expect(foot.y).toBe(0);
    expect(Math.hypot(foot.x - st.x, foot.z - st.z)).toBeGreaterThan(1.32 + 0.25); // outside the stair's post
    expect(top.y).toBeCloseTo(4.9, 5);
    expect(top.x).toBeGreaterThan(4.7 + 0.16 + 0.25); // where the gallery lets you stand
    // the top tread leads straight out onto the gallery, inside the balustrade's opening
    expect(top.tx).toBeCloseTo(1, 2);
    expect(top.z).toBeGreaterThan(st.z - 0.05);
    expect(top.z).toBeLessThan(st.z + 1.32);
  });
  it('climbs steadily, with no jumps along the way', () => {
    let prev = stairAt(st, 0);
    for (let p = 0.05; p <= LEN; p += 0.05) {
      const q = stairAt(st, p);
      expect(q.y).toBeGreaterThanOrEqual(prev.y);
      expect(Math.hypot(q.x - prev.x, q.z - prev.z)).toBeLessThan(0.06);
      prev = q;
    }
  });
  it('mirrors on the left', () => {
    const r = stairAt(st, 3);
    const l = stairAt({ ...st, s: -1, x: -4.7 }, 3);
    expect(l.x).toBeCloseTo(-r.x, 6);
    expect(l.z).toBeCloseTo(r.z, 6);
    expect(l.y).toBeCloseTo(r.y, 6);
  });
});
