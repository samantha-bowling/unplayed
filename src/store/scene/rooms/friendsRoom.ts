import * as THREE from 'three';
import type { RoomKit, Slot } from './kit';

/** Waiting for friends: built into its wedge by backlog.ts's buildWhyRoom. */
export function buildFriendsRoom(kit: RoomKit) {
  const { L, WEDGE_H, add, block, box, containers, dress, glow, group, halfAt, overflow, planeGeo, room, signStyle, signTex, spinners } = kit;
  // PARTY: spinner racks that slowly turn, a booth in the back corner
  const rack = L(0x2a1e40);
  [
    [-2.2, 20.6],
    [2.2, 20.6],
    [-4.2, 21.3],
    [4.2, 21.3],
    [-2.3, 18.1],
    [2.3, 18.1],
    [-4.4, 18.3],
    [4.4, 18.3],
  ].forEach(([x, z], k) => {
    const base = group(x, 0, z, 0);
    const g = new THREE.Group();
    base.add(g);
    g.rotation.y = k * 0.7;
    spinners.push(g);
    add(new THREE.CylinderGeometry(0.42, 0.46, 0.1, 12), rack, 0, 0.05, 0, 0, base);
    box(0.14, 1.95, 0.14, rack, 0, 1.0, 0, 0, g);
    const mine: Slot[] = [];
    containers.push(mine);
    for (let row = 0; row < 5; row++)
      for (let c = 0; c < 2; c++)
        for (let face = 0; face < 4; face++) {
          const a = (face * Math.PI) / 2;
          const lx = -0.1 + c * 0.2;
          const lz = 0.18;
          mine.push({ parent: g, x: Math.cos(a) * lx + Math.sin(a) * lz, y: 0.3 + row * 0.33, z: -Math.sin(a) * lx + Math.cos(a) * lz, ry: a, moving: true });
        }
    for (let face = 0; face < 4; face++) {
      const a = (face * Math.PI) / 2;
      // a wire panel on each face, glowing edges top and bottom
      box(0.46, 1.72, 0.02, L(0x3a2a58), Math.sin(a) * 0.12, 1.07, Math.cos(a) * 0.12, a, g);
      [0.2, 1.95].forEach((y) => box(0.46, 0.025, 0.025, glow(face % 2 ? 0xff4fd8 : 0x4cc9f0), Math.sin(a) * 0.13, y, Math.cos(a) * 0.13, a, g));
    }
    block(x, z, 0.42, 0.42);
  });
  // the span's years on a crossed sign over the rack, held still while the rack turns under it
  kit.labelFn = (s, t) => {
    const sgn = signTex([t], signStyle[0], signStyle[1], 96, 22, 11);
    const m = new THREE.MeshBasicMaterial({ map: sgn, fog: false, side: THREE.DoubleSide });
    const still = s.parent.parent ?? s.parent;
    add(planeGeo(0.5, 0.12), m, 0, 2.1, 0, 0, still);
    add(planeGeo(0.5, 0.12), m, 0, 2.1, 0, Math.PI / 2, still);
  };
  // the booth, curved round a little table, in the back-left corner
  const bx = -(halfAt(18.6) - 1.3);
  for (let i = 0; i < 5; i++) {
    const a = -0.2 + i * 0.55;
    box(0.62, 0.45, 0.55, L(0xd63384), bx + Math.cos(a) * 0.95, 0.22, 18.6 + Math.sin(a) * 0.6 - 0.1, -a);
  }
  add(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 14), L(0x222228), bx, 0.72, 18.5);
  block(bx, 18.6, 1.1, 0.75);
  overflow.push([bx, 0.75, 18.5]);
  // Sam's mirror ball over the crossing, turning slowly
  const ball = add(new THREE.IcosahedronGeometry(0.28, 1), glow(0xe8e8f4), 0, WEDGE_H - 0.6, 16.1);
  spinners.push(ball);
  dress('discoball', room, [0.6, 1.05, 0.6], [0, WEDGE_H - 1.05, 16.1], 0, [ball], { uniform: true, tint: 0xffffff, onModel: (m) => spinners.push(m) });
}
