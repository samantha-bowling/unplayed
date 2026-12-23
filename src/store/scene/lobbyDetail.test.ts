import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { swim } from './lobbyDetail';

describe('the Lobby fish', () => {
  it('never swim backward or sideways, and get where they are going', () => {
    const f = { at: new THREE.Vector3(0.09, 1, 0.6), yaw: 0 };
    // straight behind it, then across, then back
    [[0.05, -0.6], [-0.13, 0.3], [0.13, 0.32], [0, -0.1]].forEach(([x, z]) => {
      const goal = new THREE.Vector3(x, 1.1, z);
      let left = 9;
      for (let i = 0; i < 60 * 30 && left > 0.05; i++) {
        const was = f.at.clone();
        left = swim(f, goal, 0.2, 1 / 60);
        const ahead = (f.at.x - was.x) * Math.sin(f.yaw) + (f.at.z - was.z) * Math.cos(f.yaw);
        const across = (f.at.x - was.x) * Math.cos(f.yaw) - (f.at.z - was.z) * Math.sin(f.yaw);
        expect(ahead).toBeGreaterThanOrEqual(0);
        expect(Math.abs(across)).toBeLessThan(1e-9);
        // inside the glass
        expect(Math.abs(f.at.x)).toBeLessThan(0.18);
        expect(Math.abs(f.at.z)).toBeLessThan(0.7);
      }
      expect(left).toBeLessThan(0.05);
    });
  });
});
