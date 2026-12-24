import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { cutModel } from './cutModel';
import { doorSwing, fileAway, FRIDGE_OPEN, toastAt } from './breakCounter';

const area = (g: THREE.BufferGeometry) => {
  const p = g.getAttribute('position');
  const v = [0, 1, 2].map(() => new THREE.Vector3());
  let sum = 0;
  for (let i = 0; i < p.count; i += 3) {
    v.forEach((c, k) => c.fromBufferAttribute(p, i + k));
    sum += v[1].sub(v[0]).cross(v[2].sub(v[0])).length() / 2;
  }
  return sum;
};

describe('cutting a door off a one-piece model', () => {
  const box = new THREE.BoxGeometry(1, 1, 1);
  it('loses nothing, and each piece stays on its own side', () => {
    const { part, rest } = cutModel(box, new THREE.Matrix4(), [{ axis: 2, at: 0.3, more: true }, { axis: 1, at: 0.1, more: false }], [{ axis: 0, at: 9, more: true }]);
    expect(area(part) + area(rest)).toBeCloseTo(6);
    part.computeBoundingBox();
    expect(part.boundingBox!.min.z).toBeCloseTo(0.3);
    expect(part.boundingBox!.max.y).toBeCloseTo(0.1);
  });
  it('measures the cut after the model is moved, and drops what it is told to', () => {
    const { part, rest } = cutModel(box, new THREE.Matrix4().makeTranslation(5, 0, 0), [{ axis: 0, at: 5, more: true }], [{ axis: 0, at: 5, more: false }]);
    expect(area(part)).toBeCloseTo(3);
    expect(rest.getAttribute('position').count).toBe(0);
  });
});

describe('the toaster', () => {
  it('throws the toast clear of the slot, then stands it half out', () => {
    expect(toastAt(0)).toBeCloseTo(0.04);
    expect(Math.max(...[0.2, 0.3, 0.4, 0.5].map(toastAt))).toBeGreaterThan(0.3);
    expect(toastAt(5)).toBeCloseTo(0.15);
  });
});

describe('the fridge', () => {
  it('files every game exactly once, whatever it starts with', () => {
    const titles = ['Half-Life', 'Éclair', 'inside', 'Portal', 'Quake', 'zzz', '20XX', '東方', '  Abzu', ''];
    const files = fileAway(titles);
    expect(files.map((f) => f.count)).toEqual([5, 2, 3]);
    expect(files.reduce((n, f) => n + f.count, 0)).toBe(titles.length);
  });
  it('swings wide in an empty room, and stops short of anyone in the way', () => {
    const hinge = { x: 5, z: -4.4 };
    expect(doorSwing(hinge, null)).toBe(FRIDGE_OPEN);
    expect(doorSwing(hinge, [3, -2])).toBe(FRIDGE_OPEN);
    const close = doorSwing(hinge, [4.4, -3.8]);
    expect(close).toBeLessThan(Math.PI / 4);
    expect(close).toBeGreaterThanOrEqual(0.45);
  });
});
