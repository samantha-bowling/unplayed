import * as THREE from 'three';
import type { RoomKit, Slot } from './kit';

/** Saving it for a big weekend: built into its wedge by backlog.ts's buildWhyRoom. */
export function buildBigWeekend(kit: RoomKit) {
  const { L, add, block, box, containers, dress, group, halfAt, labelOn, overflow, room } = kit;
  // OUTFITTER: gear stacks set at angles so the sides read as switchbacks; each stack a trail stop
  const crate = L(0x8a6a3a);
  const ropeM = L(0xc8a46a);
  [
    [-2.2, 20.5, 0.5],
    [-4.0, 21.3, -0.4],
    [2.2, 20.5, -0.5],
    [4.0, 21.3, 0.4],
    [-2.2, 17.8, 0.55],
    [-4.0, 18.6, -0.4],
    [2.2, 17.8, -0.55],
    [4.0, 18.6, 0.4],
  ].forEach(([x, z, ry]) => {
    const g = group(x, 0, z, ry);
    const mine: Slot[] = [];
    containers.push(mine);
    for (let t = 0; t < 4; t++) {
      const y = 0.3 + t * 0.42;
      box(1.4, 0.03, 0.62, L(0xb08a5a), 0, y, 0, 0, g);
      for (let c = 0; c <= 2; c++) box(0.03, 0.38, 0.6, crate, -0.7 + c * 0.7, y + 0.2, 0, 0, g);
      [-1, 1].forEach((face) => {
        box(1.4, 0.03, 0.03, ropeM, 0, y + 0.03, face * 0.31, 0, g);
        for (let c = 0; c < 6; c++) mine.push({ parent: g, x: -0.6 + c * 0.24, y: y + 0.015, z: face * 0.18, ry: face > 0 ? 0 : Math.PI });
      });
    }
    box(1.4, 0.18, 0.62, crate, 0, 0.09, 0, 0, g);
    block(x, z, 0.72, 0.33, ry);
    overflow.push([x, 1.98, z]);
  });
  // trail markers on stakes at each stack's end
  kit.labelFn = (s, t) => {
    if (!(s.parent instanceof THREE.Group)) return;
    const g = s.parent;
    box(0.05, 1.1, 0.05, L(0x6b4a2a), 0.78, 0.55, 0, 0, g);
    labelOn(g, t, 0.82, 1.15, 0, Math.PI / 2, 0.5);
    labelOn(g, t, 0.74, 1.15, 0, -Math.PI / 2, 0.5);
  };
  // a tent pitched in the back corner, a gear wall on the other side
  // Sam's canvas tent, pitched along the partition in the corner
  const tx = halfAt(17.75) - 1.12;
  const tent = add(new THREE.ConeGeometry(0.9, 1.3, 4), L(0x5a6a3a), tx, 0.65, 18.6, Math.PI / 4);
  tent.scale.set(1.2, 1, 1.0);
  dress('tent', room, [1.88, 1.15, 1.64], [tx, 0, 18.6], 0, [tent], { uniform: true });
  block(tx, 18.6, 0.95, 0.82);
  for (let i = 0; i < 6; i++) box(0.18, 0.3, 0.12, L([0x2e6fa8, 0x6b8f3a, 0xd8a840][i % 3]), -(halfAt(18.0 + i * 0.25) - 0.12), 1.4 + (i % 2) * 0.4, 18.0 + i * 0.25, -Math.PI / 8);
}
