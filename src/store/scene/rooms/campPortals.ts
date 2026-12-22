import * as THREE from 'three';
import { seeded } from '../campArt';
import { barkTex } from './campGate';
import type { RoomKit } from './kit';

/**
 * What's round the campground's two portal doors (backlog.ts builds the doors themselves, into the side walls): the
 * outhouse, lit up and with stepping stones to its door, and the hollow stump, with moss and a ring of mushrooms.
 */
export function buildPortalSurrounds(kit: RoomKit, haloM: THREE.SpriteMaterial) {
  const { L, add, block, box, glow, group, inward, pool } = kit;
  const r = seeded(63);
  const stone = [0x5a6470, 0x6a7480, 0x485058];
  /** Beside a door on side `sd`: local z out into the room, x along the wall. */
  const beside = (sd: number) => group(sd * 6.13, 0, 14.89, inward(sd));
  const rock = (g: THREE.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, k: number) => {
    const m = add(new THREE.DodecahedronGeometry(1, 0), L(stone[k % 3], { flatShading: true }), x, y, z, r() * 6, g);
    m.scale.set(w, h, d);
    return m;
  };
  /** The static's cold light, soft-edged, on whatever it's shining out of. */
  const coldM = new THREE.SpriteMaterial({ map: haloM.map, color: 0x8fa8ff, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0.7 });
  const cold = (g: THREE.Object3D, x: number, y: number, z: number, s: number) => {
    const m = new THREE.Sprite(coldM);
    m.position.set(x, y, z);
    m.scale.setScalar(s);
    g.add(m);
  };

  {
    // the outhouse
    const g = beside(1);
    [
      [0.02, 1.86, 0.34, 0.2],
      [-0.1, 2.38, 0.27, 0.2],
      [0.12, 2.86, 0.24, 0.17],
    ].forEach(([x, z, w, d], k) => rock(g, x, 0.0, z, w, 0.035, d, k));
    // firewood stacked along its side
    const bark = L(0xffffff, { map: barkTex() });
    const end = L(0xb08a5a);
    [
      [0, 0],
      [1, 0],
      [2, 0],
      [0.5, 1],
      [1.5, 1],
      [1, 2],
    ].forEach(([i, j]) => {
      const m = add(new THREE.CylinderGeometry(0.085, 0.085, 0.72 + r() * 0.1, 8), [bark, end, end], -0.86 - i * 0.175, 0.085 + j * 0.15, 0.82 + r() * 0.05, 0, g);
      m.rotation.x = Math.PI / 2;
    });
    block(6.13 - Math.cos(Math.PI / 8) * 0.8 - Math.sin(Math.PI / 8) * 1.02, 14.89 + Math.sin(Math.PI / 8) * 0.8 - Math.cos(Math.PI / 8) * 1.02, 0.28, 0.42, inward(1));
    // a lantern on a hook by the door
    const [lx, ly, lz] = [-0.56, 1.42, 1.62];
    box(0.03, 0.03, 0.22, L(0x24262a), lx, ly + 0.2, lz - 0.08, 0, g);
    box(0.1, 0.14, 0.1, glow(0xffd27a), lx, ly, lz, 0, g);
    [1, -1].forEach((s) => box(0.13, 0.025, 0.13, L(0x24262a), lx, ly + s * 0.085, lz, 0, g));
    box(0.012, 0.1, 0.012, L(0x24262a), lx, ly + 0.14, lz, 0, g);
    const halo = new THREE.Sprite(haloM);
    halo.position.set(lx, ly, lz + 0.02);
    halo.scale.setScalar(0.85);
    g.add(halo);
    pool(4.55, 15.5, 1.3, 0xffd27a, 0.3);
    cold(g, 0, 0.85, 1.3, 1.9);
  }
  {
    // the hollow stump
    const g = beside(-1);
    const moss = [0x2f6a35, 0x3f7a3c, 0x28582f];
    [
      [-0.86, 0.3, 0.3, 0.13, 0.26],
      [0.84, 0.26, 0.26, 0.11, 0.24],
      [0.98, 0.58, 0.2, 0.07, 0.18],
      [-1.0, 0.66, 0.22, 0.08, 0.17],
      [-1.3, 0.28, 0.3, 0.16, 0.22],
    ].forEach(([x, z, w, h, d], k) => {
      const m = add(new THREE.SphereGeometry(1, 9, 6), L(moss[k % 3]), x, 0, z, r() * 6, g);
      m.scale.set(w, h * 0.7, d);
    });
    // mushrooms in a broken ring, open where the path comes in
    const cap = new THREE.SphereGeometry(1, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    const capM = [0xd8c4a0, 0xc8b08a, 0xe4d6b8].map((h) => L(h, { emissive: 0x2a2620, side: THREE.DoubleSide }));
    const stem = L(0xe8dec8, { emissive: 0x24221e });
    for (let k = 0; k < 17; k++) {
      const a = -0.35 + (k / 16) * (Math.PI + 0.7);
      if (Math.abs(a - 1.75) < 0.42) continue;
      const [x, z] = [Math.cos(a) * (1.12 + r() * 0.12), 0.45 + Math.sin(a) * (0.95 + r() * 0.12)];
      const s = 0.045 + r() * 0.05;
      add(new THREE.CylinderGeometry(s * 0.28, s * 0.36, s * 1.7, 6), stem, x, s * 0.85, z, 0, g);
      const c = add(cap, capM[k % 3], x, s * 1.6, z, r() * 6, g);
      c.scale.set(s, s * 0.75, s);
      c.rotation.z = (r() - 0.5) * 0.3;
    }
    // a few up its bark, like shelves
    [
      [-0.52, 0.43, 0.4, 0.1],
      [-0.46, 0.56, 0.4, 0.075],
      [0.5, 0.52, 0.38, 0.09],
    ].forEach(([x, y, z, s], k) => {
      const c = add(cap, capM[k % 3], x, y, z, 0, g);
      c.scale.set(s, s * 0.35, s);
    });
    rock(g, -1.22, 0.05, 0.75, 0.2, 0.15, 0.17, 0);
    rock(g, 1.3, 0.04, 0.42, 0.24, 0.17, 0.2, 1);
    cold(g, 0.03, 0.32, 0.5, 1.0);
  }
}
