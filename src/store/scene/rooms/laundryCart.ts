import * as THREE from 'three';
import { seeded } from '../campArt';
import type { RoomKit } from './kit';

/**
 * What the laundromat's game comes out of (Sam, 2026-12-22: not a pedestal): one of the laundry carts, heaped with
 * warm wash. It rattles on its casters while a load's in, then the heap bursts open and the game's in the middle.
 */
const CART: [number, number, number] = [1.0, 0.86, 0.78];
const CLOTH = [0xe9e4d6, 0x5f8fb8, 0xc9584a, 0xe9e4d6, 0x86a9c4, 0xd9b44a];

/** A lump of wash: a ball pushed about till it's cloth, flat underneath. */
export const lumpGeo = (r: () => number, size: number) => {
  const geo = new THREE.IcosahedronGeometry(size, 1);
  const p = geo.attributes.position as THREE.BufferAttribute;
  // the same corner is stored once for each face, so it's pushed by where it is and not by its turn
  const a = r() * 6;
  const b = r() * 6;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i) / size, p.getY(i) / size, p.getZ(i) / size];
    const k = 1 + Math.sin(x * 5 + a) * 0.14 + Math.sin(z * 6 + b) * 0.14 + Math.sin(y * 7 + a) * 0.08;
    p.setXYZ(i, x * size * k, Math.max(-0.4, y) * size * k * 0.7, z * size * k);
  }
  geo.computeVertexNormals();
  return geo;
};

export function buildLaundryCart(kit: RoomKit, washing: () => number) {
  const { L, add, box, dress, group, room, roomTicks } = kit;
  const r = seeded(411);
  const g = group(0, 0, 0, 0);
  room.remove(g);
  const body = new THREE.Group();
  g.add(body);
  const [w, h, d] = CART;
  dress('laundrycart', body, CART, [0, 0, 0], 0, [box(w, h, d, L(0x9aa0a8), 0, h / 2, 0, 0, body)], { uniform: true });
  // the wash: a bed of it that stays put, and a ring on top that gets thrown aside
  const cloth = CLOTH.map((c) => L(c));
  [-0.24, 0, 0.24].forEach((x, k) => add(lumpGeo(r, 0.2), cloth[k], x, h - 0.14, (k % 2) * 0.12 - 0.06, r() * 6, body));
  const ring = Array.from({ length: 7 }, (_, k) => {
    const a = (k / 7) * Math.PI * 2;
    const m = add(lumpGeo(r, 0.13 + r() * 0.04), cloth[k % cloth.length], 0, 0, 0, r() * 6, body);
    return { m, a, turn: (r() - 0.5) * 1.6 };
  });
  // a sleeve over the side
  const sleeve = box(0.13, 0.34, 0.03, cloth[1], -0.2, h - 0.1, d / 2 - 0.02, 0, body);
  sleeve.rotation.set(-0.12, 0, 0.1);
  let out = false;
  let open = 0;
  let vel = 0;
  const lay = () =>
    ring.forEach(({ m, a, turn }) => {
      const far = 0.13 + open * 0.17;
      m.position.set(Math.cos(a) * far * 1.25, h + 0.03 - open * 0.05, Math.sin(a) * far * 0.9);
      m.rotation.z = open * turn * 0.5;
    });
  lay();
  roomTicks.push({
    room,
    tick: (dt, t) => {
      const s = Math.min(dt, 0.05);
      const k = washing();
      body.position.x = Math.sin(t * 9) * 0.02 * k;
      body.rotation.z = Math.sin(t * 31) * 0.008 * k;
      vel += ((out ? 1 : 0) - open) * 80 * s - vel * 8 * s;
      if (Math.abs(vel) < 0.001 && Math.abs((out ? 1 : 0) - open) < 0.001) return;
      open += vel * s;
      lay();
    },
  });
  return {
    group: g,
    /** Where the game sits before it's out, and the front of the cart for its tag. */
    from: 0.62,
    badge: [0.2, 0.52, d / 2 + 0.03] as [number, number, number],
    follow: (_y: number, isOut: boolean) => {
      out = isOut;
    },
  };
}
