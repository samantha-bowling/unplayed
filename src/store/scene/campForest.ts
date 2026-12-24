import * as THREE from 'three';
import { canvasTexture, canvasTextureSteps, px } from '../engine/textures';
import { CAMP, CAMPSITE, seeded } from './campArt';

/**
 * The campground's forest and ground (Sam, 2026-12-22: "Misty valley"): rows of firs going off into the mist on the
 * walls, bluer and paler with distance, and one painting of the whole floor, so the path and the clearing have soft,
 * overgrown edges. Dithered, never blended: a painted haze bands into hard steps under the PS1 color quantizing.
 */
type G = CanvasRenderingContext2D;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a: string, b: string, k: number) => {
  const [p, q] = [rgb(a), rgb(b)];
  return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join('');
};

/** A fir with ragged, drooping branches, its left side catching the moon. */
function fir(g: G, r: () => number, cx: number, base: number, h: number, c: string, lit: string, spread = 0.2) {
  g.fillStyle = c;
  g.fillRect(Math.round(cx - Math.max(1, h * 0.014)), Math.round(base - h * 0.2), Math.max(1, Math.round(h * 0.028)), Math.ceil(h * 0.2));
  const step = h > 60 ? 2 : 1;
  const saw = 5 + r() * 4;
  for (let y = 0; y < h * 0.9; y += step) {
    const k = y / (h * 0.9);
    // tiers: each branch droops out, then the next starts back in
    const tier = (k * saw * (1.4 - k * 0.4)) % 1;
    const half = h * spread * k * (0.55 + tier * 0.5) + 0.5;
    const l = half * (0.8 + r() * 0.35);
    const rt = half * (0.8 + r() * 0.35);
    const yy = Math.round(base - h + y);
    g.fillStyle = c;
    g.fillRect(Math.round(cx - l), yy, Math.max(1, Math.round(l + rt)), step);
    if (tier > 0.35 && r() < 0.6) {
      g.fillStyle = lit;
      g.fillRect(Math.round(cx - l), yy, Math.max(1, Math.round(l * (0.25 + r() * 0.3))), step);
    }
  }
}

/** A dithered bank of mist: thick at `y`, thinning out `up` pixels above it and `down` below. */
function mist(g: G, r: () => number, W: number, y: number, up: number, down: number, c: string, most: number) {
  g.fillStyle = c;
  const lump = Array.from({ length: 24 }, () => r());
  for (let x = 0; x < W; x++) {
    const u = (x / W) * 24;
    const i = Math.floor(u);
    const f = u - i;
    const e = f * f * (3 - 2 * f);
    const L = lump[i % 24] * (1 - e) + lump[(i + 1) % 24] * e;
    const top = up * (0.55 + L * 0.75);
    for (let yy = Math.round(y - top); yy < y + down; yy++) {
      const k = yy < y ? 1 - (y - yy) / top : 1 - (yy - y) / down;
      const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(yy & 3) * 4 + (x & 3)] / 16;
      if (k * most > bayer + 0.03) g.fillRect(x, yy, 1, 1);
    }
  }
}

/** The dark at the forest's foot (the wainscot goes on down in it). */
export const FOREST_FOOT = 0x12241f;
const FOOT = '#12241f';

/** The forest along a wall `W` x `H` pixels at `S` pixels a meter, standing on the bottom edge. Its ends meet. */
function paintForest(g: G, W: number, H: number, S: number, seed: number, peak = false) {
  const r = seeded(seed);
  px(g, CAMP.sky, 0, 0, W, H);
  if (peak) {
    const q = seeded(29);
    for (let i = 0; i < 150; i++) px(g, q() < 0.7 ? CAMP.star : CAMP.starWarm, Math.floor(q() * W), Math.floor(q() * H * 0.6), 1, 1);
    // (its shoulders uneven, snow down the moon's side)
    for (let x = 0; x < W; x++) {
      const m = Math.abs(x - W / 2) / S;
      const top = 3.62 - m * 0.62 + Math.sin(m * 7 + (x > W / 2 ? 1 : 0)) * 0.05 * Math.min(1, m * 3) - (x > W / 2 ? 0 : 0.03);
      if (top <= 0) continue;
      px(g, x < W / 2 ? '#46536c' : '#36415a', x, Math.round(H - top * S), 1, H);
      const snow = 0.34 - m * 0.35 + Math.sin(m * 23) * 0.07;
      if (snow > 0) px(g, x < W / 2 ? CAMP.snow : '#a8b4c8', x, Math.round(H - top * S), 1, Math.round(snow * S));
    }
  }
  /** A row of trees, bunched and gapped, drawn twice over the seam. */
  const row = (gap: number, h0: number, h1: number, base: number, c: string, lit: string, spread = 0.2) => {
    let x = 0;
    while (x < W) {
      const h = (h0 + Math.pow(r(), 1.6) * (h1 - h0)) * S;
      const s = Math.floor(r() * 1e9);
      const w = spread * (0.85 + r() * 0.35);
      [x, x - W, x + W].forEach((cx) => {
        if (cx > -h && cx < W + h) fir(g, seeded(s), cx, base, h, c, lit, w);
      });
      x += gap * S * (0.45 + r() * r() * 2.2);
    }
  };
  const ridge = (hgt: number, amp: number, c: string) => {
    g.fillStyle = c;
    for (let x = 0; x < W; x++) {
      const u = (x / W) * Math.PI * 2;
      const y = hgt + amp * (Math.sin(u * 2 + 1) * 0.6 + Math.sin(u * 5 + 1.3) * 0.4);
      g.fillRect(x, Math.round(H - y * S), 1, H);
    }
  };
  // five rows going off into the mist, bluer and paler with distance
  mist(g, r, W, H - 1.9 * S, 1.2 * S, 1.6 * S, '#22345a', 0.8);
  ridge(1.9, 0.45, '#2a3e60');
  row(0.24, 0.4, 0.75, H - 1.45 * S, '#2b4260', '#345070', 0.22);
  px(g, '#2b4260', 0, H - 1.47 * S, W, 1.5 * S);
  mist(g, r, W, H - 1.2 * S, 0.6 * S, 0.8 * S, '#48607c', 0.75);
  row(0.42, 0.9, 1.5, H - 0.75 * S, '#223a50', '#2e4c62');
  px(g, '#223a50', 0, H - 0.77 * S, W, 0.8 * S);
  mist(g, r, W, H - 0.7 * S, 0.6 * S, 0.6 * S, '#40586e', 0.62);
  row(0.7, 1.5, 2.4, H - 0.3 * S, '#1a3038', '#26444a');
  mist(g, r, W, H - 0.2 * S, 0.7 * S, 0.3 * S, '#4a6878', 0.62);
  row(1.25, 1.9, 2.95, H, FOOT, '#1d3830');
  // brush along the foot, so the mist never stops at a straight line
  const lumps = Array.from({ length: 5 }, () => r() * 6.28);
  for (let x = 0; x < W; x++) {
    const u = (x / W) * Math.PI * 2 * Math.max(1, Math.round(W / S / 10));
    const up = 0.24 + Math.sin(u * 3 + lumps[0]) * 0.08 + Math.sin(u * 8 + lumps[1]) * 0.07 + Math.sin(u * 19 + lumps[2]) * 0.05;
    px(g, FOOT, x, H - Math.round((up + r() * 0.07) * S), 1, H);
  }
}

/** One tile of the painted forest, in meters. */
export const FOREST_TILE: [number, number] = [40, 5];
/** Where the painted trees stop: stars go above this on the walls. */
export const TREELINE = 4;
/** The walls: one long strip that never repeats in the room, its foot on the top of the wainscot (0.95 m up). */
export function forestWallTex(): THREE.CanvasTexture {
  const S = 24;
  const t = canvasTexture(FOREST_TILE[0] * S, FOREST_TILE[1] * S, (g, w, h) => paintForest(g, w, h, S, 11));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** The wall you came in by, either face: the same forest, `over` painted on it, the doorway cut out.
 * `peak`: with stars, and the room's mountain standing behind the trees. */
export function forestEntryTex(w: number, h: number, openW: number, openH: number, over?: (g: G, W: number, H: number, S: number) => void, peak = false): THREE.CanvasTexture {
  const S = 24;
  return canvasTexture(Math.round(w * S), Math.round(h * S), (g, W, H) => {
    const foot = Math.round(0.95 * S);
    paintForest(g, W, H - foot, S, 23, peak);
    px(g, FOOT, 0, H - foot, W, foot);
    over?.(g, W, H, S);
    g.clearRect(W / 2 - (openW / 2) * S, H - openH * S, openW * S, openH * S);
  });
}

// ---- the ground: one painting of the whole floor
const Z0 = 12;
const DEEP = 22.4;
const WIDE = 28.6;
/** The path's middle at depth z: it wanders from the gate to the fire. */
export const pathX = (z: number) => Math.sin((z - 12.4) * 1.05) * 0.34 * Math.min(1, Math.max(0, (CAMPSITE.fire[1] - 0.8 - z) / 2));
/** Two footpaths off the clearing, to the outhouse's door and the hollow stump. */
const TRAILS: Array<Array<[number, number]>> = [
  [[1.9, 18.6], [3.3, 16.8], [4.9, 15.4]],
  [[-1.9, 18.6], [-3.1, 16.7], [-4.4, 15.75], [-5.5, 15.15]],
];
const offTrail = (x: number, z: number) =>
  Math.min(
    ...TRAILS.flatMap((t) =>
      t.slice(1).map(([bx, bz], i) => {
        const [ax, az] = t[i];
        const k = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
        return Math.hypot(x - ax - (bx - ax) * k, z - az - (bz - az) * k);
      }),
    ),
  );
/** How far (x, z) is off the beaten ground: under 0 on it. */
export const offPath = (x: number, z: number) => {
  const [FX, FZ] = CAMPSITE.fire;
  const ring = Math.hypot((x - FX) * 0.92, z - FZ - 0.25) - 2.75;
  const path = z < FZ ? Math.abs(x - pathX(z)) - 0.62 : 9;
  // the trail goes on past the board to the lookout at the mountain's foot
  const side = z > FZ + 2 && z < 31.4 ? Math.abs(x + 2.2 * Math.exp(-(((z - 26.2) / 2.1) ** 2)) - Math.sin(z) * 0.3) - 0.5 : 9;
  return Math.min(ring, path, side, offTrail(x, z) - 0.34);
};
export function* groundTexSteps(): Generator<void, THREE.CanvasTexture> {
  const S = 30;
  const W = WIDE * S;
  const H = Math.round(DEEP * S);
  const r = seeded(77);
  const grid = Array.from({ length: 64 * 64 }, () => r());
  const noise = (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [a, b] = [x - i, y - j].map((k) => k * k * (3 - 2 * k));
    const at = (p: number, q: number) => grid[((q & 63) << 6) | (p & 63)];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
  const FLOOR = ['#1f3a30', '#28483a', '#335742', '#41664a'];
  const DIRT = ['#4a3c2c', '#5c4a34', '#6e5a40', '#80694c'];
  const LITTER = ['#5a4a30', '#6a5638', '#1c332a'];
  const [floor, dirt] = [FLOOR.map(rgb), DIRT.map(rgb)];
  const t = yield* canvasTextureSteps(W, H, function* (g) {
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      if (y % 24 === 23) yield;
      for (let x = 0; x < W; x++) {
        const mx = x / S - WIDE / 2;
        const mz = Z0 + y / S;
        const big = noise(mx * 0.7 + 20, mz * 0.7);
        const small = noise(mx * 3.1 + 9, mz * 3.1 + 4);
        const grit = r();
        // ragged edges, grass creeping in
        const off = offPath(mx, mz) + (small - 0.5) * 0.55 + (big - 0.5) * 0.5;
        const onDirt = off < 0 || (off < 0.35 && grit > 0.35 + off * 1.9);
        const pal = onDirt ? dirt : floor;
        let v = (big * 0.5 + small * 0.4 + grit * 0.3) * 3.3;
        if (onDirt) v += Math.min(0.5, -off * 0.5) - 0.2;
        const c = pal[Math.max(0, Math.min(3, Math.floor(v)))];
        const i = (y * W + x) * 4;
        img.data.set([c[0], c[1], c[2], 255], i);
      }
    }
    yield;
    g.putImageData(img, 0, 0);
    // needles, twigs and leaves; pebbles on the path
    for (let i = 0; i < 5200; i++) {
      const x = r() * W;
      const y = r() * H;
      const d = offPath(x / S - WIDE / 2, Z0 + y / S);
      if (d < 0 && r() < 0.75) continue;
      const a = r() * Math.PI;
      const n = 2 + r() * 3;
      const c = LITTER[Math.floor(r() * 3)];
      for (let k = 0; k < n; k++) px(g, c, Math.round(x + Math.cos(a) * k), Math.round(y + Math.sin(a) * k), 1, 1);
    }
    for (let i = 0; i < 520; i++) {
      const mz = Z0 + r() * DEEP;
      const mx = (r() - 0.5) * 11;
      const d = offPath(mx, mz);
      if (d > 0.15) continue;
      const [x, y] = [Math.round((mx + WIDE / 2) * S), Math.round((mz - Z0) * S)];
      const s = 1 + Math.floor(r() * 3);
      px(g, mix(DIRT[0], '#000000', 0.4), x, y + 1, s + 1, s);
      px(g, mix(DIRT[3], '#ffffff', 0.12), x, y, s, s);
    }
    // soot and trodden earth round the fire
    const [fx, fy] = [(CAMPSITE.fire[0] + WIDE / 2) * S, (CAMPSITE.fire[1] - Z0) * S];
    for (let i = 0; i < 2200; i++) {
      const d = Math.pow(r(), 0.7) * 1.45 * S;
      const a = r() * 6.283;
      if (r() < 1 - d / (1.5 * S)) px(g, r() < 0.8 ? '#2a221c' : '#4a4440', Math.round(fx + Math.cos(a) * d), Math.round(fy + Math.sin(a) * d), 2, 1);
    }
  });
  t.repeat.set(1 / WIDE, 1 / DEEP);
  t.offset.set(0.5, (Z0 + DEEP) / DEEP);
  return t;
}
