import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { milesComesOut, milesGoesIn } from './lotLife';
import { bendLeg, cycles, gait, type Step } from './miles';

describe("Miles's walk", () => {
  it('keeps a planted paw exactly where he put it', () => {
    const at = (walked: number) => walked + gait(cycles(walked))[0];
    for (let d = 0.01; cycles(d) < 0.63; d += 0.01) {
      expect(at(d)).toBeCloseTo(at(0), 6);
      expect(gait(cycles(d))[1]).toBe(0);
    }
  });
  it('never has fewer than two paws down', () => {
    for (let u = 0; u < 1; u += 0.01) expect([0, 0.25, 0.5, 0.75].filter((f) => gait(u + f)[1] === 0).length).toBeGreaterThanOrEqual(2);
  });
  it('bends legs without stretching them, even toward something out of reach', () => {
    const hip = new THREE.Vector3(0.05, 0.22, 0);
    for (const far of [0.05, 0.15, 0.6]) {
      const foot = new THREE.Vector3(0.05, 0.22 - far, 0.04);
      const knee = new THREE.Vector3();
      bendLeg(hip, foot, 0.1, 0.11, -1, knee);
      expect(knee.distanceTo(hip)).toBeCloseTo(0.1, 5);
      expect(knee.distanceTo(foot)).toBeCloseTo(0.11, 5);
    }
  });
});

describe('his rounds at the storefront', () => {
  const BOX: [number, number, number] = [-5.13, 1.2, 2.5];
  const noop = () => {};
  /** The wall, less the doorway; the window step; the doors' other leaf. */
  const solid = (x: number, z: number) => (z < 0.05 && z > -0.35 && (x < -0.9 || x > 0)) || (x > -6.05 && x < -1.75 && z < -0.4 && z > -1.05) || (z < -3.2);
  const walked = (from: [number, number], steps: Step[]) => {
    const pts: Array<[number, number]> = [];
    let [x, z] = from;
    steps.forEach((s) => {
      const to = 'go' in s ? s.go : 'hop' in s ? ([s.hop[0], s.hop[2]] as [number, number]) : null;
      if (!to) return;
      if ('go' in s) for (let k = 0; k <= 1; k += 0.01) pts.push([x + (to[0] - x) * k, z + (to[1] - z) * k]);
      [x, z] = to;
    });
    return { pts, end: [x, z] };
  };
  it('go through the doorway and round the window display, not through the wall', () => {
    const into = walked([BOX[0], BOX[2]], milesGoesIn(BOX, noop, noop));
    const out = walked(into.end as [number, number], milesComesOut(BOX, noop, noop));
    [...into.pts, ...out.pts].forEach(([x, z]) => expect(solid(x, z), `${x.toFixed(2)}, ${z.toFixed(2)}`).toBe(false));
    expect(out.end).toEqual([BOX[0], BOX[2]]);
  });
});
