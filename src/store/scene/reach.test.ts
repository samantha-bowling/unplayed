import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { areaShown, inReach, type RoomPlan } from './reach';

// two rooms side by side: room 0 straight out along +z, room 1 an eighth of a turn round from it
const A = [0, Math.PI / 4];
const local = (ri: number, x: number, z: number): [number, number] => [x * Math.cos(A[ri]) - z * Math.sin(A[ri]), x * Math.sin(A[ri]) + z * Math.cos(A[ri])];
const world = (ri: number, x: number, z: number): [number, number] => [x * Math.cos(A[ri]) + z * Math.sin(A[ri]), -x * Math.sin(A[ri]) + z * Math.cos(A[ri])];
const plan = (open: boolean): RoomPlan => ({
  roomOf: (x, z) => A.findIndex((_, ri) => { const [u, v] = local(ri, x, z); return v > 12 && Math.abs(u) < v * Math.tan(Math.PI / 8); }),
  local,
  // only the front walls matter here
  wallBetween: (ax, az, bx, bz) =>
    A.some((_, ri) => {
      const [ux, uz] = local(ri, ax, az);
      const [vx, vz] = local(ri, bx, bz);
      if (uz < 12.15 === vz < 12.15) return false;
      const x = ux + ((vx - ux) * (12.15 - uz)) / (vz - uz);
      return Math.abs(x) < 5 && (Math.abs(x) > 1.6 || !open);
    }),
  front: 12.15,
  doorHalf: 1.6,
});
const ask = (from: [number, number], to: [number, number], open = false, owner = -1) => inReach(...from, ...to, owner, plan(open));

describe('what can be clicked from where', () => {
  it('works anywhere inside the room you are in, right up to its walls', () => {
    expect(ask(world(0, 0, 17), world(0, 6.6, 16.5))).toBe(true);
    expect(ask(world(0, 0, 17), world(0, 0, 24))).toBe(true);
  });
  it("never reaches into the room next door, even at things on the shared wall's other side", () => {
    expect(ask(world(0, 6, 17), world(1, -6.6, 16.8))).toBe(false);
    expect(ask(world(1, -6, 17), world(0, 6.6, 16.8))).toBe(false);
  });
  it('goes by whose room a thing was built in where it stands in the wall itself, like a side door', () => {
    const inWall = world(0, 6.66, 16);
    expect(ask(world(0, 4, 16), inWall, false, 0)).toBe(true);
    expect(ask(world(1, -4, 16), inWall, false, 0)).toBe(false);
  });
  it("doesn't reach into a room from outside it, door open or not", () => {
    expect(ask(world(0, 0, 10), world(0, 0.5, 16), true)).toBe(false);
    expect(ask(world(0, 3, 11), world(0, 3.4, 12.6), true)).toBe(false);
  });
  it('still opens and closes the door from both sides', () => {
    expect(ask(world(0, 0, 10), world(0, 0.5, 12.1))).toBe(true);
    expect(ask(world(0, 0, 14), world(0, 0.5, 12.4))).toBe(true);
    expect(ask(world(0, 0, 10), world(0, 1.5, 13.4), true)).toBe(true);
  });
});

describe('what is there to be clicked at all', () => {
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  const toy = new THREE.Group();
  const part = new THREE.Mesh();
  scene.add(room.add(toy.add(part)));
  it("isn't anything in a room that isn't being drawn (it hasn't been put in its place yet)", () => {
    room.visible = false;
    expect(areaShown(part, scene)).toBe(false);
    room.visible = true;
    expect(areaShown(part, scene)).toBe(true);
  });
  it('still counts a hidden click box in a room that is', () => {
    part.visible = false;
    expect(areaShown(part, scene)).toBe(true);
  });
});
