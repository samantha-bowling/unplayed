import * as THREE from 'three';
import type { RoomKit, Slot } from './kit';

/** Under $10: built into its wedge by backlog.ts's buildWhyRoom. */
export function buildUnderTen(kit: RoomKit) {
  const { L, add, block, box, containers, dress, glow, group, halfAt, overflow, planeGeo, sharedFlagGeo, signTex } = kit;
  // GARAGE SALE: folding tables in loose rows, boxes marked ALL $5, a clothes rail of games in sleeves
  const tables: Array<[number, number, number]> = [
    [-2.4, 20.6, 0.08],
    [2.4, 20.6, -0.08],
    [-2.5, 18.0, -0.1],
    [2.5, 18.0, 0.1],
    [-4.7, 18.5, 0.25],
    [4.7, 18.5, -0.25],
  ];
  tables.forEach(([x, z, ry]) => {
    const g = group(x, 0, z, ry);
    const stand = [box(1.6, 0.04, 0.72, L(0xe8e2d0), 0, 0.74, 0, 0, g)];
    [-0.7, 0.7].forEach((dx) => stand.push(box(0.04, 0.74, 0.62, L(0x8a8478), dx, 0.37, 0, 0, g)));
    dress('foldingtable', g, [1.6, 0.76, 0.72], [0, 0, 0], 0, stand);
    block(x, z, 0.82, 0.38, ry);
    const mine: Slot[] = [];
    for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) mine.push({ parent: g, x: -0.62 + c * 0.25, y: 0.76, z: -0.16 + r * 0.32, ry: 0, flat: true });
    containers.push(mine);
  });
  // a hand-lettered card folded on the table's aisle end, facing both ways down the room
  kit.labelFn = (s, t) => {
    const card = new THREE.MeshBasicMaterial({ map: signTex([t], '#efe3c0', '#c0392b', 96, 28, 13), fog: false, side: THREE.DoubleSide });
    const end = s.parent.position.x < 0 ? 0.62 : -0.62;
    [-1, 1].forEach((sz) => {
      const m = add(planeGeo(0.34, 0.12), card, end, 0.83, sz * 0.025, sz > 0 ? 0 : Math.PI, s.parent);
      m.rotation.x = sz * -0.22;
    });
  };
  // cardboard boxes on the floor: ALL $5
  [
    [-4.6, 20.3],
    [4.6, 20.3],
    [-1.6, 18.9],
    [1.6, 18.9],
  ].forEach(([x, z], k) => {
    box(0.6, 0.36, 0.45, L(0xc89a62), x, 0.18, z, k * 0.3);
    add(planeGeo(0.36, 0.14), new THREE.MeshBasicMaterial({ map: signTex(['ALL $5'], '#c89a62', '#1b1b1b', 64, 24, 12), fog: false }), x, 0.24, z - 0.23, Math.PI + k * 0.3);
    block(x, z, 0.32, 0.25, k * 0.3);
    overflow.push([x, 0.2, z]);
  });
  // a clothes rail along the wall, games hanging in sleeves
  const rz = 17.9;
  const rx = halfAt(rz) - 0.5;
  const rail = group(-rx, 0, rz, -Math.PI / 8);
  box(0.03, 0.03, 1.6, L(0x9a9ea2), 0, 1.55, 0, 0, rail);
  [-0.78, 0.78].forEach((dz) => box(0.03, 1.55, 0.03, L(0x9a9ea2), 0, 0.78, dz, 0, rail));
  const railSlots: Slot[] = [];
  for (let c = 0; c < 7; c++) railSlots.push({ parent: rail, x: 0.03, y: 1.2, z: -0.66 + c * 0.22, ry: Math.PI / 2 });
  containers.push(railSlots);
  block(-rx, rz, 0.15, 0.8, -Math.PI / 8);
  for (let i = 0; i < 9; i++) {
    const fl = add(sharedFlagGeo, glow(i % 2 ? 0xe02020 : 0xffe14d), -3.2 + i * 0.8, 4.4, 15.6);
    fl.rotation.x = Math.PI;
  }
}
