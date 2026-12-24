import * as THREE from 'three';
import { canvasTexture, canvasTextureSteps, px } from '../engine/textures';
import { seeded } from './campArt';
import { GARAGE } from './garageArt';

/**
 * The garage sale's ground, painted as one picture (Sam, 2026-12-22, the realism pass): a real lawn, worn thin along
 * the drive and bare under the trees, and a driveway that's had cars on it for thirty years. Every pixel is a flat
 * color, never a blend: soft gradients band under the PS1 color quantizing.
 */
export const YARD_PX = 34;
const Z0 = 12;
const Z1 = 27.3;
const HALF = 11.4;
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const GRASS = ['#2f5a26', '#3b6b2c', '#477a32', '#548a3a', '#669a45', '#7da552'].map(hex);
const DIRT = ['#6b5638', '#7d6643', '#8d774f'].map(hex);
const STONE = ['#7b776e', '#87837a', '#928e84', '#9d998f'].map(hex);

/** Smooth noise, about one lump per unit. */
function noise(seed: number) {
  const r = seeded(seed);
  const v = Array.from({ length: 4096 }, () => r());
  const at = (i: number, j: number) => v[((i & 63) << 6) | (j & 63)];
  const e = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, w] = [e(x - i), e(y - j)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w;
  };
}

/** The whole floor, and its geometry (room-local, flat on the ground). `bare`: spots where grass gives up (x, z, radius). */
export function* yardGroundSteps(bare: Array<[number, number, number]>): Generator<void, { geo: THREE.BufferGeometry; map: THREE.CanvasTexture }> {
  const W = Math.round(2 * HALF * YARD_PX);
  const H = Math.round((Z1 - Z0) * YARD_PX);
  const map = yield* canvasTextureSteps(W, H, function* (g) {
    const img = g.createImageData(W, H);
    const r = seeded(611);
    const big = noise(1);
    const mid = noise(2);
    const fine = noise(3);
    const DR = GARAGE.drive;
    for (let j = 0; j < H; j++) {
      if (j % 24 === 23) yield;
      for (let i = 0; i < W; i++) {
        const x = i / YARD_PX - HALF;
        const z = Z0 + j / YARD_PX;
        const inGarage = z > GARAGE.z && Math.abs(x) < GARAGE.half;
        // the drive's edge wanders a little where the grass has crept over it
        const over = Math.abs(x) - DR + (fine(x * 9, z * 5) - 0.5) * 0.12 + (fine(x * 3, z * 1.4) - 0.5) * 0.12;
        let c: number[];
        if (inGarage || over < 0) {
          let v = 1.5 + (big(x * 0.9, z * 0.9) - 0.5) * 2.2 + (mid(x * 5, z * 5) - 0.5) * 1.2 + (r() - 0.5) * 1.1;
          // tire tracks, darker, down the middle of each side
          if (!inGarage) v -= Math.max(0, 1 - Math.abs(Math.abs(x + 1.1) - 0.75) / 0.2) * (0.5 + mid(z, x) * 0.6);
          if (over > -0.18 && !inGarage) v -= 0.7;
          c = STONE[Math.max(0, Math.min(3, Math.round(v)))];
        } else {
          let v = 2.3 + (big(x * 0.7, z * 0.7) - 0.5) * 3 + (mid(x * 3, z * 3) - 0.5) * 1.8 + (fine(x * 22, z * 9) - 0.5) * 2.4 + (r() - 0.5) * 1.3;
          // the mower's stripes, just about there
          v += Math.floor((x + z * 0.25) / 0.9) & 1 ? 0.3 : -0.3;
          let worn = Math.max(0, 0.5 - over / 0.5);
          bare.forEach(([bx, bz, br]) => (worn = Math.max(worn, 1.15 - Math.hypot(x - bx, z - bz) / br)));
          c = worn * 0.9 > 0.25 + fine(x * 7, z * 7) * 0.45 + r() * 0.35 ? DIRT[Math.min(2, Math.floor(r() * 3))] : GRASS[Math.max(0, Math.min(5, Math.round(v)))];
        }
        const k = (j * W + i) * 4;
        img.data[k] = c[0];
        img.data[k + 1] = c[1];
        img.data[k + 2] = c[2];
        img.data[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    yield;
    const X = (x: number) => Math.round((x + HALF) * YARD_PX);
    const Y = (z: number) => Math.round((z - Z0) * YARD_PX);
    // blades: short strokes of light and dark over the lawn
    for (let i = 0; i < 9000; i++) {
      const x = (r() * 2 - 1) * HALF;
      const z = Z0 + r() * (Z1 - Z0);
      if (Math.abs(x) < DR + 0.1 || (z > GARAGE.z - 0.05 && Math.abs(x) < GARAGE.half + 0.1)) continue;
      px(g, ['#2a5222', '#6f9f4a', '#8bb05a', '#386329'][i & 3], X(x), Y(z), 1, 2 + Math.floor(r() * 2));
    }
    // clover, dandelions and daisies: small, in patches
    for (let p = 0; p < 26; p++) {
      const cx = (r() * 2 - 1) * HALF;
      const cz = 13 + r() * 13;
      const kind = p % 3;
      for (let i = 0; i < 9; i++) {
        const x = cx + (r() - 0.5) * 1.1;
        const z = cz + (r() - 0.5) * 0.9;
        if (Math.abs(x) < DR + 0.25 || (z > GARAGE.z - 0.1 && Math.abs(x) < GARAGE.half + 0.2)) continue;
        px(g, ['#e8e6d8', '#e6c23c', '#c8ccb8'][kind], X(x), Y(z), kind === 1 ? 2 : 1, kind === 1 ? 2 : 1);
      }
    }
    // the slabs' joints, dirt and a little moss in them
    const line = (x0: number, z0: number, x1: number, z1: number, wob: number, cols: string[]) => {
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) * YARD_PX);
      let o = 0;
      for (let i = 0; i <= n; i++) {
        o += (r() - 0.5) * wob;
        const [x, z] = [x0 + ((x1 - x0) * i) / n + (z1 !== z0 ? o : 0), z0 + ((z1 - z0) * i) / n + (z1 === z0 ? o : 0)];
        px(g, cols[Math.floor(r() * cols.length)], X(x), Y(z), 1, 1);
      }
    };
    const joint = ['#57544c', '#625f56', '#4e5a3a', '#5d5a52'];
    [14.6, 16.8, 19.0, GARAGE.z].forEach((z) => [0, 1 / YARD_PX].forEach((o) => line(-DR, z + o, DR, z + o, 0, joint)));
    [0, 1 / YARD_PX].forEach((o) => line(o, Z0, o, GARAGE.z, 0, joint));
    [23.4, 25.4].forEach((z) => line(-GARAGE.half, z, GARAGE.half, z, 0, joint));
    // cracks: they wander, and fork
    const crack = ['#4e4b44', '#5a574f'];
    line(-2.5, 15.3, -0.9, 16.8, 0.05, crack);
    line(-1.6, 16.1, -1.9, 16.8, 0.05, crack);
    line(1.0, 19.0, 2.5, 20.3, 0.05, crack);
    line(1.8, 19.7, 1.5, 21.2, 0.05, crack);
    line(0.1, 13.4, 1.4, 12.5, 0.05, crack);
    // oil drips under where the car usually stands
    for (let i = 0; i < 90; i++) {
      const a = r() * 6.3;
      const d = r() * r() * 0.55;
      px(g, i % 2 ? '#57534b' : '#4a463f', X(1.5 + Math.cos(a) * d), Y(20.4 + Math.sin(a) * d * 1.4), 1 + Math.floor(r() * 3), 1 + Math.floor(r() * 2));
    }
  });
  const tan = Math.tan(Math.PI / 8);
  const s = new THREE.Shape();
  s.moveTo(-Z0 * tan, -Z0);
  s.lineTo(Z0 * tan, -Z0);
  s.lineTo(27.2 * tan, -27.2);
  s.lineTo(-27.2 * tan, -27.2);
  s.closePath();
  const geo = new THREE.ShapeGeometry(s);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + HALF) / (2 * HALF), 1 - (p.getZ(i) - Z0) / (Z1 - Z0));
  return { geo, map };
}

/** A sprig of leaves, see-through round it: what hedges, bushes and trees are covered in. Whitish, so each takes its own green. */
export function sprigTex(): THREE.CanvasTexture {
  return canvasTexture(20, 20, (g) => {
    const r = seeded(77);
    for (let i = 0; i < 17; i++) {
      const a = r() * 6.3;
      const d = 1 + r() * 7;
      const [x, y] = [10 + Math.cos(a) * d, 10 + Math.sin(a) * d];
      const c = ['#ffffff', '#cfcfcf', '#9c9c9c'][i % 3];
      px(g, c, Math.round(x) - 1, Math.round(y), 3, 1);
      px(g, c, Math.round(x), Math.round(y) - 1, 2, 3);
    }
  });
}
