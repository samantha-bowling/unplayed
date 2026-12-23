import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createLightPool } from './lightPool';
import { placeVisible } from './pixelRenderer';

/** What the renderer sees: point lights on some layer. */
const realLights = (scene: THREE.Scene) => {
  const out: THREE.PointLight[] = [];
  scene.traverse((o) => (o as THREE.PointLight).isPointLight && o.layers.mask && out.push(o as THREE.PointLight));
  return out;
};
const lamp = (x: number, intensity = 5, distance = 6) => {
  const l = new THREE.PointLight(0xffffff, intensity, distance);
  l.position.set(x, 2, 0);
  return l;
};

describe('the light pool', () => {
  it('keeps the same number of real lights, and puts them at the ones near you', () => {
    const scene = new THREE.Scene();
    const pool = createLightPool(scene, 3);
    for (let x = 0; x < 100; x += 10) scene.add(lamp(x));
    pool.adopt(scene);
    for (const x of [0, 50, 90]) {
      pool.update(x, 1.6, 0);
      const real = realLights(scene);
      expect(real).toHaveLength(3);
      expect(real.some((l) => l.position.x === x && l.intensity === 5)).toBe(true);
    }
    expect(pool.wanted).toBe(10);
  });

  it('leaves out a light that is off, or in a room you cannot see', () => {
    const scene = new THREE.Scene();
    const pool = createLightPool(scene, 3);
    const room = new THREE.Group();
    room.add(lamp(0));
    scene.add(room, lamp(1, 0), lamp(2));
    pool.adopt(scene);
    room.visible = false;
    pool.update(0, 1.6, 0);
    expect(pool.wanted).toBe(1);
    expect(realLights(scene).filter((l) => l.intensity > 0).map((l) => l.position.x)).toEqual([2]);
  });
});

describe('placeVisible', () => {
  it('skips what is hidden, and has it in the right place on the frame it is shown', () => {
    const scene = new THREE.Scene();
    const room = new THREE.Group();
    const closet = new THREE.Group();
    const thing = new THREE.Object3D();
    thing.position.x = 1;
    scene.add(room.add(closet.add(thing)));
    closet.visible = false;
    room.position.x = 10;
    placeVisible(scene);
    expect(room.matrixWorld.elements[12]).toBe(10);
    expect(thing.matrixWorld.elements[12]).toBe(0);
    placeVisible(scene); // (a frame where nothing moved)
    closet.visible = true;
    placeVisible(scene);
    expect(thing.matrixWorld.elements[12]).toBe(11);
  });
});
