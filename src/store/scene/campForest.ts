import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';
import { CAMP, CAMPSITE, seeded } from './campArt';

/** MOCKUP ONLY: three ways the campground's forest and ground could go; `?camp=a|b|c` picks one, anything else is as it was. */
export type CampLook = 'a' | 'b' | 'c';
const asked = new URLSearchParams(window.location.search).get('camp');
export const CAMP_LOOK: CampLook | null = asked === 'a' || asked === 'b' || asked === 'c' ? asked : null;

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

/** What each look's foot-of-the-wall color is (the wainscot goes on down in it). */
export const FOOT: Record<CampLook, number> = { a: 0x12241f, b: 0x0c1710, c: 0x1b332c };
const footHex = (k: CampLook) => '#' + FOOT[k].toString(16).padStart(6, '0');

/** The forest along a wall `W` x `H` pixels at `S` pixels a meter, standing on the bottom edge. Its ends meet. */
export function paintForest(g: G, W: number, H: number, S: number, look: CampLook, seed: number) {
  const r = seeded(seed);
  px(g, CAMP.sky, 0, 0, W, H);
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
  const ridge = (hgt: number, amp: number, k: number, c: string, jag = 0) => {
    g.fillStyle = c;
    for (let x = 0; x < W; x++) {
      const u = (x / W) * Math.PI * 2;
      // peaks the same size on a short wall as a long one
      const w = (Math.max(1, Math.round(W / S / 3.1)) * u) / Math.PI;
      const j = jag ? Math.abs(w % 2 - 1) * jag * (0.7 + 0.5 * Math.sin(u * 3 + 1)) + Math.abs((w * 2 + 0.6) % 2 - 1) * jag * 0.35 : 0;
      const y = hgt + amp * (Math.sin(u * 2 * k + k) * 0.6 + Math.sin(u * 5 * k + 1.3) * 0.4) + j;
      g.fillRect(x, Math.round(H - y * S), 1, H);
    }
  };
  if (look === 'a') {
    // misty valley: five rows going off into the mist, bluer and paler with distance
    mist(g, r, W, H - 1.9 * S, 1.2 * S, 1.6 * S, '#22345a', 0.8);
    ridge(1.9, 0.45, 1, '#2a3e60');
    row(0.24, 0.4, 0.75, H - 1.45 * S, '#2b4260', '#345070', 0.22);
    px(g, '#2b4260', 0, H - 1.47 * S, W, 1.5 * S);
    mist(g, r, W, H - 1.2 * S, 0.6 * S, 0.8 * S, '#48607c', 0.75);
    row(0.42, 0.9, 1.5, H - 0.75 * S, '#223a50', '#2e4c62');
    px(g, '#223a50', 0, H - 0.77 * S, W, 0.8 * S);
    mist(g, r, W, H - 0.7 * S, 0.6 * S, 0.6 * S, '#40586e', 0.62);
    row(0.7, 1.5, 2.4, H - 0.3 * S, '#1a3038', '#26444a');
    mist(g, r, W, H - 0.2 * S, 0.7 * S, 0.3 * S, '#4a6878', 0.62);
    row(1.25, 1.9, 3.1, H, footHex('a'), '#1d3830');
  } else if (look === 'b') {
    // old growth: trunks going up out of sight, the dark between them, ferns at their feet
    px(g, '#101a2c', 0, 0, W, H);
    row(0.3, 1.4, 2.6, H - 0.4 * S, '#142334', '#1b2f40');
    mist(g, r, W, H - 0.7 * S, 1.1 * S, 0.7 * S, '#24384a', 0.6);
    const trunks = (gap: number, w0: number, w1: number, c: string, lit: string, dark: string) => {
      let x = r() * gap * S;
      while (x < W - w1 * S * 0.5) {
        const w = (w0 + r() * (w1 - w0)) * S;
        for (let y = 0; y < H; y++) {
          const flare = 1 + Math.pow(Math.max(0, y / H - 0.72) / 0.28, 2) * 0.55;
          const half = (w / 2) * flare;
          px(g, c, Math.round(x - half), y, Math.round(half * 2), 1);
          px(g, lit, Math.round(x - half), y, Math.max(1, Math.round(half * 0.28 * (0.6 + r() * 0.7))), 1);
          for (let q = -2; q <= 2; q++) if ((y * 7 + q * 13) % 23 < 15) px(g, dark, Math.round(x + (q / 2.6) * half + Math.sin(y * 0.11 + q) * 1.2), y, 1, 1);
        }
        x += gap * S * (0.6 + r() * 1.1);
      }
    };
    trunks(1.1, 0.14, 0.26, '#1a2630', '#263846', '#141e28');
    mist(g, r, W, H - 0.4 * S, 0.9 * S, 0.4 * S, '#22343e', 0.5);
    trunks(2.6, 0.5, 0.85, '#231c18', '#3a322c', '#171210');
    // the canopy closing over the top
    for (let i = 0; i < W * 1.6; i++) {
      const y = Math.pow(r(), 2.2) * 1.5 * S;
      const n = 2 + Math.floor(r() * 5);
      px(g, r() < 0.75 ? '#0c1a16' : '#142a20', Math.floor(r() * W), Math.floor(y), n, 2);
    }
    // ferns
    for (let i = 0; i < (W / S) * 2.4; i++) {
      const cx = r() * W;
      const n = 7;
      const len = (0.25 + r() * 0.3) * S;
      for (let k = 0; k < n; k++) {
        const a = Math.PI * (0.12 + (0.76 * k) / (n - 1));
        for (let t = 0; t < len; t++) px(g, k < 3 ? '#1c3a26' : '#142a1c', Math.round(cx + Math.cos(a) * t), Math.round(H - Math.sin(a) * t + (t * t) / (len * 2.4)), 1, t % 3 ? 1 : 2);
      }
    }
    px(g, footHex('b'), 0, H - 3, W, 3);
  } else {
    // open ridge: far snowy peaks, a lake with the sky in it, only a few trees close to
    mist(g, r, W, H - 1.5 * S, 1.5 * S, 0.5 * S, '#2c4470', 0.8);
    ridge(1.35, 0.3, 1, '#465a7c', 0.75);
    // snow on their tops
    const img = g.getImageData(0, 0, W, H);
    for (let x = 0; x < W; x++) {
      let y = 0;
      while (y < H && !(img.data[(y * W + x) * 4] === 0x46 && img.data[(y * W + x) * 4 + 1] === 0x5a)) y++;
      const alt = (H - y) / S;
      const n = Math.max(0, (alt - 1.45) * S * 0.6 + (r() - 0.4) * 4);
      px(g, '#b8c8e0', x, y, 1, Math.round(n));
      if (n > 3) px(g, '#8a9cbc', x, y + Math.round(n * 0.6), 1, Math.round(n * 0.4));
    }
    ridge(0.95, 0.2, 2, '#2c4260');
    row(0.18, 0.18, 0.4, H - 0.72 * S, '#223a4c', '#2c485c', 0.24);
    // the lake
    px(g, '#223a4c', 0, H - 0.75 * S, W, 0.2 * S);
    px(g, '#2c466e', 0, H - 0.56 * S, W, 0.56 * S);
    for (let i = 0; i < W * 0.5; i++) px(g, r() < 0.6 ? '#40608c' : '#6c8cb4', Math.floor(r() * W), Math.floor(H - r() * 0.54 * S), 2 + Math.floor(r() * 7), 1);
    row(3.4, 1.0, 2.6, H, '#152c2a', '#23443c', 0.18);
    for (let x = 0; x < W; x++) px(g, footHex('c'), x, H - 2 - Math.floor(r() * 4), 1, 6);
  }
}

export function forestWall(look: CampLook) {
  const t = canvasTexture(40 * 24, 5 * 24, (g, w, h) => paintForest(g, w, h, 24, look, 11));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** The way in's wall from inside: the same forest, the tent's canvas round the flap. */
export function forestEntry(look: CampLook, w: number, h: number, openW: number, openH: number) {
  const S = 24;
  return canvasTexture(Math.round(w * S), Math.round(h * S), (g, W, H) => {
    const foot = Math.round(0.95 * S);
    paintForest(g, W, H - foot, S, look, 23);
    px(g, footHex(look), 0, H - foot, W, foot);
    const x = (m: number) => W / 2 + m * S;
    const y = (m: number) => H - m * S;
    const tri = (up: number, out: number, c: string) => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(x(0), y(openH + up));
      g.lineTo(x(openW / 2 + out), y(0));
      g.lineTo(x(-openW / 2 - out), y(0));
      g.closePath();
      g.fill();
    };
    tri(0.78, 0.68, '#7a3410');
    tri(0.7, 0.6, '#c85a1a');
    g.clearRect(x(-openW / 2), y(openH), openW * S, openH * S);
  });
}

// ---- the ground: one painting of the whole floor
const Z0 = 12;
const DEEP = 15.4;
const WIDE = 23;
/** The path's middle at depth z: it wanders from the flap to the fire. */
export const pathX = (z: number) => Math.sin((z - 12.4) * 1.05) * 0.34 * Math.min(1, Math.max(0, (18 - z) / 2));
/** How far (x, z) is off the beaten ground: under 0 on it. */
export const offPath = (x: number, z: number) => {
  const [FX, FZ] = CAMPSITE.fire;
  const ring = Math.hypot((x - FX) * 0.92, z - FZ - 0.25) - 2.75;
  const path = z < FZ ? Math.abs(x - pathX(z)) - 0.62 : 9;
  // a side trail to the board and the mountain's foot
  const side = z > FZ + 2 ? Math.abs(x - Math.sin(z) * 0.3) - 0.5 : 9;
  return Math.min(ring, path, side);
};
export function groundPainting(look: CampLook): THREE.CanvasTexture {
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
  const P = {
    a: { floor: ['#1f3a30', '#28483a', '#335742', '#41664a'], dirt: ['#4a3c2c', '#5c4a34', '#6e5a40', '#80694c'], litter: ['#5a4a30', '#6a5638', '#1c332a'] },
    b: { floor: ['#2a2018', '#382b1e', '#483826', '#2c4426'], dirt: ['#3c2e20', '#4c3a28', '#5e4932', '#6e583e'], litter: ['#7a5530', '#8c6238', '#1c1610'] },
    c: { floor: ['#2c4a3c', '#3a5e48', '#4c7254', '#638a62'], dirt: ['#5c5a58', '#706c66', '#868078', '#9a948a'], litter: ['#7a9a70', '#a8b088', '#28443a'] },
  }[look] as { floor: string[]; dirt: string[]; litter: string[] };
  const [floor, dirt] = [P.floor.map(rgb), P.dirt.map(rgb)];
  const t = canvasTexture(W, H, (g) => {
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++)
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
    g.putImageData(img, 0, 0);
    // needles, twigs and leaves; pebbles on the path
    for (let i = 0; i < 5200; i++) {
      const x = r() * W;
      const y = r() * H;
      const d = offPath(x / S - WIDE / 2, Z0 + y / S);
      if (d < 0 && r() < 0.75) continue;
      const a = r() * Math.PI;
      const n = look === 'c' ? 2 : 2 + r() * 3;
      const c = P.litter[Math.floor(r() * 3)];
      for (let k = 0; k < n; k++) px(g, c, Math.round(x + Math.cos(a) * k), Math.round(y + Math.sin(a) * k), 1, 1);
    }
    for (let i = 0; i < 520; i++) {
      const mz = Z0 + r() * DEEP;
      const mx = (r() - 0.5) * 9;
      const d = offPath(mx, mz);
      if (d > 0.15) continue;
      const [x, y] = [Math.round((mx + WIDE / 2) * S), Math.round((mz - Z0) * S)];
      const s = 1 + Math.floor(r() * 3);
      px(g, mix(P.dirt[0], '#000000', 0.4), x, y + 1, s + 1, s);
      px(g, mix(P.dirt[3], '#ffffff', 0.12), x, y, s, s);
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
