import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { dealGlobe } from './greatLibrary';

describe('the library globe', () => {
  it("deals every triangle to the ball or to its stand, and none of the stand's to the ball", () => {
    // a ball where the model's is, and something out at the arc's distance
    const r = 0.502;
    const c = new THREE.Vector3(0.5053, 0.9092, 0.5005);
    const ball = new THREE.SphereGeometry(r, 16, 12).toNonIndexed().translate(c.x, c.y, c.z).getAttribute('position').array;
    const stand = new THREE.BoxGeometry(0.1, 0.1, 0.1).toNonIndexed().translate(c.x + r * 1.15, c.y, c.z).getAttribute('position').array;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...ball, ...stand], 3));
    const got = dealGlobe(geo, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1.1, 1.5, 1)));
    expect(got.ball.index!.count).toBe(ball.length / 3);
    expect(got.rest.index!.count).toBe(stand.length / 3);
    expect(got.center.distanceTo(c)).toBeLessThan(1e-6);
  });
});
