import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { JOG, PAD_JOG, walkStep } from './walk';

const fwd = new THREE.Vector3(0, 0, -1);
const right = new THREE.Vector3(1, 0, 0);
const step = (keys: string[], stick = { x: 0, y: 0 }) => walkStep({ keys: new Set(keys), stick }, fwd, right, 0.1);

describe('walkStep', () => {
  it('walks at full speed with a key', () => {
    expect(step(['KeyW']).z).toBeCloseTo(-0.1);
  });
  it('jogs with Shift held, either side', () => {
    expect(step(['KeyW', 'ShiftLeft']).z).toBeCloseTo(-0.1 * JOG);
    expect(step(['KeyD', 'ShiftRight']).x).toBeCloseTo(0.1 * JOG);
  });
  it("Shift alone doesn't move you", () => {
    expect(step(['ShiftLeft']).length()).toBe(0);
  });
  it('the stick walks in proportion, and jogs with Shift too', () => {
    expect(step([], { x: 0, y: -0.5 }).z).toBeCloseTo(-0.05);
    expect(step(['ShiftLeft'], { x: 0, y: -1 }).z).toBeCloseTo(-0.1 * JOG);
  });
  it("the controller's jog (left stick clicked) speeds the stick up the same", () => {
    expect(step([PAD_JOG], { x: 0, y: -1 }).z).toBeCloseTo(-0.1 * JOG);
    expect(step([PAD_JOG], { x: 0.5, y: 0 }).x).toBeCloseTo(0.05 * JOG);
  });
});
