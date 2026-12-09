import * as THREE from 'three';
import type { RoomKit, Slot } from './kit';

/** Waiting for the right mood: built into its wedge by backlog.ts's buildWhyRoom. */
export function buildMoodRoom(kit: RoomKit) {
  const { APOTHEM_OUT, L, block, box, containers, dress, group, labelOn, overflow } = kit;
  // READING ROOM: curved shelves that follow the Rotunda; each curve is a span
  const oak = L(0x6a4a2a);
  const shelfM = L(0xcfc4b0);
  // Sam's bookcase, two back to back in each unit; the shelf heights are the model's own
  const BW = 1.0;
  const BH = 2.0;
  const TIERS = [0.065, 0.19, 0.315, 0.44, 0.565, 0.69].map((t) => t * BH);
  [17.75, 18.95, 20.15].forEach((r) => {
    const aMin = Math.asin(1.25 / r);
    const aMax = Math.PI / 8 - Math.asin(0.6 / r);
    const step = (BW + 0.06) / r;
    [-1, 1].forEach((sd) => {
      for (let a = aMin + step / 2; a < aMax; a += step) {
        const ang2 = sd * a;
        const x = Math.sin(ang2) * r;
        const z = Math.cos(ang2) * r;
        const g = group(x, 0, z, ang2);
        const stand: THREE.Object3D[] = [box(BW, BH, 0.04, oak, 0, BH / 2, 0, 0, g)];
        [-1, 1].forEach((sx) => stand.push(box(0.05, BH, 0.44, oak, (sx * (BW - 0.05)) / 2, BH / 2, 0, 0, g)));
        const mine: Slot[] = [];
        containers.push(mine);
        TIERS.forEach((y) => {
          stand.push(box(BW - 0.1, 0.025, 0.44, shelfM, 0, y - 0.0125, 0, 0, g));
          [-1, 1].forEach((face) => {
            for (let c = 0; c < 4; c++) mine.push({ parent: g, x: -0.27 + c * 0.18, y: y + 0.005, z: face * 0.13, ry: face > 0 ? 0 : Math.PI });
          });
        });
        [-1, 1].forEach((face) => dress('bookcase', g, [BW, BH, 0.22], [0, 0, face * 0.11], face > 0 ? 0 : Math.PI, face > 0 ? stand : []));
        block(x, z, BW / 2 + 0.02, 0.23, ang2);
      }
    });
  });
  kit.labelFn = (s, t) => labelOn(s.parent, t, 0, BH + 0.1, s.z > 0 ? 0.22 : -0.22, s.z > 0 ? 0 : Math.PI, 0.55);
  // a card catalogue against the back wall, a rolling ladder on the back curve
  box(0.9, 1.3, 0.5, L(0x8a6238), -4.6, 0.65, APOTHEM_OUT - 0.32);
  block(-4.6, APOTHEM_OUT - 0.32, 0.46, 0.26);
  const lad = box(0.45, 2.3, 0.05, L(0x9a7a4a), 2.6, 1.15, 18.5, 0.15);
  lad.rotation.x = -0.18;
  overflow.push([-4.6, 1.32, APOTHEM_OUT - 0.32]);
}
