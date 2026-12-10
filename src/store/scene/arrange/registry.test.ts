import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createArrangeRegistry, type FloorBox } from './registry';

const setup = () => {
  const boxes: FloorBox[] = [];
  const reg = createArrangeRegistry({ addBox: (b) => boxes.push(b), removeBox: (b) => boxes.splice(boxes.indexOf(b), 1) });
  const room = new THREE.Group();
  const api = reg.roomApi({ ri: 0, roomId: 'bin', room, ang: 0, toWorld: (x, z) => [x, z], model: async () => null, z0: 12, z1: 27, height: 5, halfAt: (z) => z * 0.41 });
  // a 1 m cube standing at (2, 0, 20), with its collision box
  const group = new THREE.Group();
  room.add(group);
  const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  cube.position.set(2, 0.5, 20);
  group.add(cube);
  const box: FloorBox = { cx: 2, cz: 20, hw: 0.5, hd: 0.5, cos: 1, sin: 0 };
  boxes.push(box);
  const pr = api.register('cube', 'a cube', group, [{ box, base: { lx: 2, lz: 20, hw: 0.5, hd: 0.5, ry: 0 } }], []);
  return { reg, pr, box, group };
};

describe('arrange registry', () => {
  it('pivots a thing on the middle of its foot', () => {
    const { pr } = setup();
    expect(pr.base.c).toEqual([2, 0, 20]);
  });

  it('moves a thing and its collision box, and writes only what changed', () => {
    const { reg, pr, box, group } = setup();
    expect(reg.layoutOf(0)).toEqual({ v: 1, props: {}, added: [] });
    pr.at = { ...pr.at, p: [3, 0, 21], r: [0, Math.PI / 2, 0] };
    reg.place(pr);
    expect(box.cx).toBeCloseTo(3);
    expect(box.cz).toBeCloseTo(21);
    // the cube's middle, turned about its own pivot, lands on the new pivot
    expect(new THREE.Vector3(2, 0.5, 20).applyMatrix4(group.matrix).toArray().map((n) => +n.toFixed(3))).toEqual([3, 0.5, 21]);
    expect(Object.keys(reg.layoutOf(0).props)).toEqual(['cube']);
  });

  it('puts a room back as built before applying a layout', async () => {
    const { reg, pr, box } = setup();
    await reg.apply(0, { v: 1, props: { cube: { hidden: true } }, added: [] });
    expect(pr.hidden).toBe(true);
    expect(box.off).toBe(true);
    await reg.apply(0, { v: 1, props: {}, added: [] });
    expect(pr.hidden).toBe(false);
    expect(box.off).toBe(false);
    expect(pr.at.p).toEqual([2, 0, 20]);
  });
});
