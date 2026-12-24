import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { globeStand } from './greatLibrary';

describe('the library globe', () => {
  // the model's ball is where the numbers say, a meter across
  const r = 0.502;
  const c = new THREE.Vector3(0.5053, 0.9092, 0.5005);
  const at = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => [...geo.toNonIndexed().translate(c.x + x, c.y + y, c.z + z).getAttribute('position').array];
  const left = (...bits: number[][]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(bits.flat(), 3));
    return globeStand(geo, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1.1, 1.5, 1)));
  };
  const ball = at(new THREE.SphereGeometry(r, 16, 12), 0, 0, 0);
  const chip = new THREE.BoxGeometry(0.01, 0.01, 0.01);

  it("keeps the arc and the base, and none of the model's own ball", () => {
    const arc = at(chip, r * 1.06, 0, 0);
    const base = at(chip, 0, -r * 1.5, 0.2);
    const got = left(ball, arc, base);
    expect(got.stand.index!.count).toBe((arc.length + base.length) / 3);
    expect(Math.min(...got.stand.index!.array)).toBe(ball.length / 3);
    expect(got.center.distanceTo(c)).toBeLessThan(1e-6);
  });

  it("drops the ball's bumps, which would stay behind when it turns", () => {
    const bump = at(chip, 0, 0.1, r * 1.03);
    expect(left(ball, bump).stand.index!.count).toBe(0);
  });
});
