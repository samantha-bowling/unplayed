import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SPINE_KINDS, spineGeometry, STORE_MOOD } from './storeDetail';

describe('front store detail', () => {
  it('cuts each printed case from its own part of the picture', () => {
    for (let k = 0; k < SPINE_KINDS; k++) {
      const uv = spineGeometry(k).getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) {
        expect(uv.getX(i)).toBeGreaterThan(k / SPINE_KINDS);
        expect(uv.getX(i)).toBeLessThan((k + 1) / SPINE_KINDS);
      }
    }
  });

  it('gets darker overhead from day to dusk to night', () => {
    const { day, dusk, night } = STORE_MOOD;
    expect(day.amb[1]).toBeGreaterThan(dusk.amb[1]);
    expect(dusk.amb[1]).toBeGreaterThan(night.amb[1]);
  });
});
