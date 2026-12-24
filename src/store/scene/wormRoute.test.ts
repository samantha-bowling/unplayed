import { describe, expect, it } from 'vitest';
import { WORM_BRUSH, wormRoute, wormRouteSteps } from './wormRoute';

/** A room 12 m by 8 m, with boxes in it: [x0, x1, z0, z1]. */
const room = (boxes: Array<[number, number, number, number]>) => ({
  inside: (x: number, z: number) => Math.abs(x) <= 6 && Math.abs(z) <= 4,
  blocked: (x: number, z: number, r: number) => boxes.some(([x0, x1, z0, z1]) => x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1),
});
const from: [number, number] = [-6, 0];
const to: [number, number] = [6, 0];

describe('wormRoute', () => {
  it('goes straight across an empty room, door to door', () => {
    const pts = wormRoute({ from, to, ...room([]) });
    expect(pts[0]).toEqual(from);
    expect(pts[pts.length - 1]).toEqual(to);
    expect(Math.max(...pts.map(([, z]) => Math.abs(z)))).toBeLessThan(0.2);
  });

  it('goes round the furniture, and stays clear of it', () => {
    const r = room([[-1, 1, -3, 1.5], [2.5, 3.5, -1, 4]]);
    const pts = wormRoute({ from, to, ...r });
    expect(pts.some(([x, z]) => r.blocked(x, z, WORM_BRUSH - 0.03))).toBe(false);
    expect(pts.every(([x, z]) => r.inside(x, z))).toBe(true);
  });

  it('keeps its points close together, so the body never jumps', () => {
    const pts = wormRoute({ from, to, ...room([[-1, 1, -3, 1.5]]) });
    for (let i = 1; i < pts.length; i++) expect(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])).toBeLessThan(0.15);
  });

  it('still gets there when the way is walled off', () => {
    const pts = wormRoute({ from, to, ...room([[-0.5, 0.5, -9, 9]]) });
    expect(pts[pts.length - 1]).toEqual(to);
  });

  it('comes out the same worked out a little at a time, in short steps', () => {
    const r = room([[-1, 1, -3, 1.5], [2.5, 3.5, -1, 4]]);
    let asked = 0;
    let most = 0;
    const steps = wormRouteSteps({ from, to, inside: r.inside, blocked: (...a) => (asked++, r.blocked(...a)) });
    let step = steps.next();
    while (!step.done) {
      most = Math.max(most, asked);
      asked = 0;
      step = steps.next();
    }
    expect(step.value).toEqual(wormRoute({ from, to, ...r }));
    expect(most).toBeLessThan(500);
  });
});
