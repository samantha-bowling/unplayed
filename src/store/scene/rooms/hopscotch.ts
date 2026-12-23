import * as THREE from 'three';
import { sfx } from '../../engine/sfx';

/** The six squares on the chalk drawing (garageArt.ts's chalkTex, 64 px across), by their middles. */
const SQUARES = [
  [32, 58],
  [32, 46],
  [24, 34],
  [40, 34],
  [32, 22],
  [32, 10],
];
const [W, D] = [16, 12];

/**
 * The hopscotch plays: every square you step on lights up and sounds its own note, up the scale from 1 to 6. Hop all
 * six in order (either foot first on 3 and 4) and the lot light up. `you` is where you are in the world, `size` is how
 * wide the drawing is.
 */
export function hopscotch(chalk: THREE.Object3D, size: number, you: () => [number, number]): (dt: number) => void {
  const m = size / 64;
  const lit = SQUARES.map(([x, y]) => {
    const geo = new THREE.PlaneGeometry((W - 2) * m, (D - 2) * m).rotateX(-Math.PI / 2);
    const sq = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    sq.position.set((x - 32) * m, 0.004, (y - 32) * m);
    sq.visible = false;
    chalk.add(sq);
    return sq;
  });
  const at = new THREE.Vector3();
  let on = -1;
  let hopped: number[] = [];
  return (dt) => {
    const [x, z] = you();
    at.set(x, 0, z);
    chalk.worldToLocal(at);
    const now = SQUARES.findIndex(([sx, sy]) => Math.abs(at.x / m + 32 - sx) < W / 2 && Math.abs(at.z / m + 32 - sy) < D / 2);
    if (now !== on) {
      on = now;
      if (now >= 0) {
        lit[now].material.opacity = 0.55;
        sfx.hop(now);
        // 3 and 4 are side by side: walking up the middle lands on one of them, and that will do
        const last = hopped[hopped.length - 1];
        const pair = (k: number) => k === 2 || k === 3;
        if (now === 0) hopped = [0];
        else if (last !== undefined && (now === last + 1 || (pair(now) && (pair(last) || last === 1)) || (now === 4 && pair(last)))) hopped.push(now);
        else hopped = [];
        if (now === 5 && hopped.length) {
          hopped = [];
          lit.forEach((sq) => (sq.material.opacity = 0.9));
          sfx.twinkle();
        }
      }
    }
    lit.forEach((sq, i) => {
      const rest = i === on ? 0.22 : 0;
      sq.material.opacity += (rest - sq.material.opacity) * Math.min(1, dt * 2.2);
      sq.visible = sq.material.opacity > 0.01;
    });
  };
}
