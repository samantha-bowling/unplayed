import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { boardAt, cardAt, cardRows, mirrorView, punchRow } from './hallEggs';

describe('the safety board', () => {
  it('goes to zero and always comes back to the real number', () => {
    for (const days of [1, 14, 48, 999, 2310]) {
      const real = String(days).padStart(3, '0');
      expect(boardAt(days, 0).text).toBe(real);
      expect(Number(boardAt(days, 1).text)).toBe(0);
      expect(boardAt(days, 9)).toEqual({ text: real, turning: false });
    }
  });
  it('never changes width or runs past the real number', () => {
    for (const days of [0, 7, 2310])
      for (let t = 0; t < 4; t += 0.05) {
        const { text } = boardAt(days, t);
        expect(text).toHaveLength(Math.max(3, String(days).length));
        expect(Number(text)).toBeLessThanOrEqual(Math.max(1, days));
      }
  });
  it('copes with playing today, and with never having played', () => {
    expect([0, 1, 9].map((t) => boardAt(0, t).text)).toEqual(['000', '001', '000']);
    expect([0, 1, 9].map((t) => boardAt(null, t).text)).toEqual(['---', '000', '---']);
  });
});

describe('the time card', () => {
  it('leaves the rack, is in the clock for the stamp, and goes home', () => {
    expect([cardAt(0), cardAt(0.85), cardAt(2)]).toEqual([0, 1, 0]);
  });
  it('puts today above the days you played, and fits the card', () => {
    const at = new Date(2026, 11, 23, 9, 5);
    const punches = [0, 1].map((n) => punchRow(n, at));
    expect(punches).toEqual(['IN 09:05', 'OUT09:05']);
    expect(cardRows(punches, ['NOV05', 'NOV01', 'OCT30', 'OCT02'])).toEqual(['OUT09:05', 'IN 09:05', 'NOV05', 'NOV01', 'OCT30']);
    expect(cardRows([], [])).toEqual(['-']);
  });
});

describe('the mirror', () => {
  it('fills the glass exactly, from wherever you stand', () => {
    const glass = { x: 1.75, y: 1.55, z: -8, w: 0.56, h: 0.76 };
    for (const eye of [{ x: 1.75, y: 1.6, z: -9 }, { x: 2.6, y: 1.5, z: -10.2 }]) {
      const v = mirrorView(eye, glass)!;
      const cam = new THREE.PerspectiveCamera();
      cam.position.set(...v.at);
      cam.projectionMatrix.makePerspective(v.left, v.right, v.top, v.bottom, v.near, v.near + 12);
      cam.updateMatrixWorld();
      const p = new THREE.Vector3(glass.x + glass.w / 2, glass.y - glass.h / 2, glass.z).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix);
      expect(p.x).toBeCloseTo(1);
      expect(p.y).toBeCloseTo(-1);
    }
  });
  it('shows nothing from behind', () => {
    expect(mirrorView({ x: 0, y: 1, z: 1 }, { x: 0, y: 1, z: 0, w: 1, h: 1 })).toBeNull();
  });
});
