import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { STAIR_IN } from './moonStairs';
import { EARTH_AT, EARTH_Y, MOON_H, MOON_R } from './moonSet';
import { bobInSpace, OUT_SECONDS } from './moonBob';

/** From his middle to the top of the helmet. */
const REACH = 1.1;
const flat = (p: THREE.Vector3) => Math.hypot(p.x, p.z);
const [er, ea] = EARTH_AT;

describe('Bob in space', () => {
  it('drifts under the ceiling, over your head, clear of the stairs and the string the Earth hangs from', () => {
    for (let t = 0; t < 600; t += 0.5) {
      const p = bobInSpace(t);
      expect(p.y + REACH).toBeLessThan(MOON_H);
      expect(p.y - REACH).toBeGreaterThan(4);
      expect(flat(p) + REACH).toBeLessThan(STAIR_IN);
      expect(Math.hypot(p.x - er * Math.cos(ea), p.z - er * Math.sin(ea))).toBeGreaterThan(REACH);
      expect(flat(p)).toBeGreaterThan(REACH + 0.5);
    }
  });

  it('starts out of sight behind the Earth, inside the wall', () => {
    const p = bobInSpace(40, 0);
    expect(flat(p)).toBeGreaterThan(er + 0.6);
    expect(flat(p)).toBeLessThan(MOON_R - 0.5);
    expect(Math.abs(p.y - EARTH_Y)).toBeLessThan(0.3);
  });

  it('comes out in one smooth go and ends up where he drifts', () => {
    for (const t0 of [0, 25, 63]) {
      let last = bobInSpace(t0, 0);
      for (let s = 0.05; s <= OUT_SECONDS + 1; s += 0.05) {
        const p = bobInSpace(t0 + s, s);
        expect(p.distanceTo(last)).toBeLessThan(0.17); // under 3.4 m/s
        last = p.clone();
      }
      expect(last.distanceTo(bobInSpace(t0 + OUT_SECONDS + 1))).toBeLessThan(0.1);
    }
  });
});
