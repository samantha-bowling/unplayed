import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { goatPath } from './campGoat';

describe("the mountain goat's way up", () => {
  const ledges = [0, 1, 2, 3, 9].map((x) => new THREE.Vector3(x, x, 0));
  it('goes ledge to ledge, never leaping further than he can', () => {
    expect(goatPath(ledges, 0, 3, 1.5)).toEqual([1, 2, 3]);
    expect(goatPath(ledges, 0, 3, 3)).toHaveLength(2);
  });
  it('stays put when he is there already, and leaps straight to a ledge with no way round', () => {
    expect(goatPath(ledges, 2, 2, 1.5)).toEqual([]);
    expect(goatPath(ledges, 0, 4, 1.5)).toEqual([4]);
  });
});
