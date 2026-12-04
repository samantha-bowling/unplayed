import * as THREE from 'three';
import { canvasTexture, px } from './textures';
import { seeded } from '../lib/picker';

/**
 * Painted surfaces for the store room: early-90s rental store materials, drawn small so they
 * read as PS1 textures next to SAM. Procedural stand-ins: any of them can be swapped for a
 * generated texture later (see the "Store surfaces" prompts) without touching the room code.
 */

const tiled = (t: THREE.CanvasTexture, rx: number, ry: number) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
};

/** A copy that shares the canvas but has its own repeat, for surfaces of different sizes. */
export function repeatOf(t: THREE.CanvasTexture, rx: number, ry: number) {
  const c = t.clone();
  c.needsUpdate = true;
  return tiled(c, rx, ry);
}

/** Speckle: a few shades scattered over a base, for laminate, acoustic tile and carpet pile. */
function speckle(g: CanvasRenderingContext2D, rnd: () => number, w: number, h: number, shades: string[], n: number, size = 1) {
  for (let i = 0; i < n; i++) px(g, shades[Math.floor(rnd() * shades.length)], Math.floor(rnd() * w), Math.floor(rnd() * h), size, size);
}

/** Commercial carpet, dark navy with confetti in the store colours. One tile = 1.5 m. */
export function carpetTexture(roomW: number, roomD: number) {
  const rnd = seeded(1991);
  const t = canvasTexture(48, 48, (g, w, h) => {
    px(g, '#1f2340', 0, 0, w, h);
    speckle(g, rnd, w, h, ['#262b4d', '#1a1d36', '#2a2f55'], 520);
    // confetti woven into the pile, not sprinkled on top: the store colours at about half strength
    const conf = ['#3d7aa8', '#8f4a9e', '#9a8a4e', '#2f8478', '#9a6a44'];
    for (let i = 0; i < 20; i++) {
      const x = Math.floor(rnd() * w);
      const y = Math.floor(rnd() * h);
      g.fillStyle = conf[i % conf.length];
      const kind = i % 3;
      if (kind === 0) {
        g.fillRect(x, y, 2, 1); // squiggle
        g.fillRect((x + 2) % w, y + 1, 2, 1);
      }
      else if (kind === 1) g.fillRect(x, y, 1, 3); // dash
      else g.fillRect(x, y, 2, 2); // dot
    }
  });
  return tiled(t, roomW / 1.5, roomD / 1.5);
}

/** The worn track people walk: a soft, lighter blotch laid over the carpet. */
export function wornPathTexture() {
  return canvasTexture(16, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const rnd = seeded(7);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const edge = Math.abs(x - w / 2 + 0.5) / (w / 2);
        const a = Math.max(0, 1 - edge * edge) * (0.55 + rnd() * 0.45);
        // 4x4 Bayer-ish threshold so the falloff reads as dither, not a blur
        const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(y % 4) * 4 + (x % 4)] / 16;
        if (a > bayer + 0.15) px(g, 'rgba(120,124,150,0.26)', x, y, 1, 1);
      }
  });
}

/** Plain off-white drop-ceiling tiles on a grid: 8 x 8 tiles of 0.6 m, one water stain. */
export function ceilingTexture(roomW: number, roomD: number) {
  const T = 12; // px per tile
  const N = 8;
  const rnd = seeded(1992);
  const t = canvasTexture(T * N, T * N, (g) => {
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        // plain tiles: the carpet carries the pattern, so the ceiling stays quiet
        const tone = 216 + Math.floor(rnd() * 6);
        px(g, `rgb(${tone},${tone - 4},${tone - 16})`, i * T, j * T, T, T);
      }
    // water stain on one tile
    const sx = 5 * T;
    const sy = 2 * T;
    g.fillStyle = 'rgba(150,112,60,.35)';
    g.fillRect(sx + 2, sy + 3, 7, 6);
    g.fillStyle = 'rgba(120,84,40,.45)';
    g.fillRect(sx + 3, sy + 4, 5, 1);
    g.fillRect(sx + 7, sy + 5, 1, 3);
    // the metal grid
    g.fillStyle = '#efece4';
    for (let k = 0; k < N; k++) {
      g.fillRect(k * T, 0, 1, T * N);
      g.fillRect(0, k * T, T * N, 1);
    }
  });
  return tiled(t, roomW / (0.6 * N), roomD / (0.6 * N));
}

/** A 2 x 4 fluorescent troffer: diffuser lens, two tube glows, a metal frame. */
export function trofferTexture(dim = false) {
  return canvasTexture(24, 12, (g, w, h) => {
    px(g, '#c9c6bb', 0, 0, w, h);
    px(g, dim ? '#a9aea8' : '#eef6f0', 1, 1, w - 2, h - 2);
    if (!dim) {
      px(g, '#ffffff', 2, 3, w - 4, 2);
      px(g, '#ffffff', 2, 7, w - 4, 2);
    }
    g.fillStyle = 'rgba(0,0,0,.06)';
    for (let x = 1; x < w - 1; x += 2) g.fillRect(x, 1, 1, h - 2); // prismatic lens lines
  });
}

/** Lower-wall wood panelling with vertical grooves. One tile = 0.6 m wide. */
export function wainscotTexture() {
  const rnd = seeded(1993);
  return canvasTexture(16, 24, (g, w, h) => {
    px(g, '#6a4a32', 0, 0, w, h);
    for (let i = 0; i < 40; i++) px(g, rnd() > 0.5 ? '#76543a' : '#5e412b', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 2 + Math.floor(rnd() * 5));
    px(g, '#3e2a1b', 0, 0, 1, h);
    px(g, '#3e2a1b', 8, 0, 1, h);
    px(g, '#86634a', 1, 0, 1, h);
    px(g, '#86634a', 9, 0, 1, h);
    px(g, '#2a1c12', 0, h - 2, w, 2); // scuffed kick line
  });
}

/** Painted upper wall: muted teal, rolled on unevenly. */
export function wallPaintTexture() {
  const rnd = seeded(1994);
  return canvasTexture(32, 32, (g, w, h) => {
    px(g, '#3f6663', 0, 0, w, h);
    speckle(g, rnd, w, h, ['#416865', '#3d6461'], 160);
  });
}

/** Gondola backs: warm grey pegboard. One tile = 0.5 m. */
export function pegboardTexture() {
  const rnd = seeded(1995);
  // holes at the same 10 cm spacing, half the size and softer, so they sit behind the box art
  return canvasTexture(40, 40, (g, w, h) => {
    px(g, '#8f8878', 0, 0, w, h);
    speckle(g, rnd, w, h, ['#938c7c', '#8b8474'], 60);
    for (let y = 4; y < h; y += 8) for (let x = 4; x < w; x += 8) px(g, '#6a6455', x, y, 1, 1);
  });
}

/** Shelf and end-cap laminate: grey-beige with a faint speckle. */
export function laminateTexture(base = '#a29d92') {
  const rnd = seeded(1996);
  return tiled(
    canvasTexture(16, 16, (g, w, h) => {
      px(g, base, 0, 0, w, h);
      speckle(g, rnd, w, h, ['rgba(0,0,0,.08)', 'rgba(255,255,255,.12)'], 30);
    }),
    1,
    1,
  );
}

/** Price rail on a shelf edge: grey metal with white paper tags every 0.4 m. */
export function priceRailTexture() {
  const rnd = seeded(1997);
  return canvasTexture(16, 4, (g, w, h) => {
    px(g, '#9aa0a8', 0, 0, w, h);
    px(g, '#c6cbd1', 0, 0, w, 1);
    const x = 3 + Math.floor(rnd() * 4);
    px(g, '#f2eee2', x, 1, 5, 3);
    px(g, '#ff3c38', x + 1, 2, 3, 1);
  });
}

/** Hanging aisle sign: aisle colour, thin white border, name in black. */
export function aisleSignTexture(text: string, bg: string) {
  return canvasTexture(96, 36, (g, w, h) => {
    px(g, '#f6f3ea', 0, 0, w, h);
    px(g, bg, 2, 2, w - 4, h - 4);
    g.fillStyle = 'rgba(0,0,0,.12)';
    g.fillRect(2, h - 6, w - 4, 4);
    let size = 24;
    g.font = `bold ${size}px monospace`;
    while (size > 8 && g.measureText(text).width > w - 12) {
      size -= 1;
      g.font = `bold ${size}px monospace`;
    }
    g.fillStyle = '#0b0c0b';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 1);
  });
}

/**
 * The customer-facing side of the counter: purple-grey laminate, dark kick plate, stickers.
 * `returns` adds the RETURNS slot and the members sign (the long front run).
 */
export function counterFrontTexture(lengthM: number, returns: boolean) {
  const W = Math.round(lengthM * 48);
  const H = 50;
  const rnd = seeded(returns ? 1998 : 1999);
  return canvasTexture(W, H, (g) => {
    px(g, '#4a3d5e', 0, 0, W, H);
    for (let x = 0; x < W; x += 3) px(g, rnd() > 0.5 ? '#4f4264' : '#45395a', x, 0, 1, H); // laminate grain
    px(g, '#7a6a92', 0, 0, W, 2); // top edge trim
    px(g, '#221b2c', 0, H - 7, W, 7); // kick plate
    for (let i = 0; i < 8; i++) px(g, '#3a3046', Math.floor(rnd() * W), H - 7 + Math.floor(rnd() * 6), 3 + Math.floor(rnd() * 6), 1); // scuffs
    // stickers along the kick plate and low on the panel
    const stickers = ['#ffd866', '#5ac8fa', '#ef5dff', '#2ed3b7', '#ff9f43', '#f6f3ea'];
    for (let i = 0; i < (returns ? 6 : 4); i++) {
      const x = 6 + Math.floor(rnd() * (W - 16));
      const y = 26 + Math.floor(rnd() * 12);
      px(g, stickers[i % stickers.length], x, y, 6 + Math.floor(rnd() * 4), 4 + Math.floor(rnd() * 3));
      px(g, '#0b0c0b', x + 1, y + 1, 2, 1);
    }
    if (returns) {
      const sx = Math.round(W * 0.62);
      px(g, '#120f18', sx, 12, 30, 5); // the slot
      px(g, '#8a8794', sx, 11, 30, 1);
      g.fillStyle = '#ff3c38';
      g.font = 'bold 7px monospace';
      g.fillText('RETURNS', sx + 1, 26);
      // taped cardboard sign
      const cx = Math.round(W * 0.18);
      px(g, '#c9a46a', cx, 8, 34, 16);
      px(g, 'rgba(255,255,255,.55)', cx + 13, 6, 8, 3);
      g.fillStyle = '#2a1c12';
      g.font = 'bold 5px monospace';
      g.fillText('MEMBERS', cx + 4, 15);
      g.fillText('ONLY', cx + 10, 21);
    }
  });
}

/** Counter top: the mint laminate, slightly worn. */
export function counterTopTexture() {
  const rnd = seeded(2000);
  return tiled(
    canvasTexture(16, 16, (g, w, h) => {
      px(g, '#94e3b0', 0, 0, w, h);
      speckle(g, rnd, w, h, ['#a3f0bf', '#86d2a1'], 34);
    }),
    1,
    4,
  );
}

/** A fitted tablecloth skirt: soft vertical folds, darker hem. */
export function tableSkirtTexture(base: string, fold: string) {
  return canvasTexture(32, 16, (g, w, h) => {
    px(g, base, 0, 0, w, h);
    for (let x = 1; x < w; x += 5) px(g, fold, x, 1, 1, h - 3);
    px(g, fold, 0, h - 2, w, 2);
    px(g, 'rgba(255,255,255,.18)', 0, 0, w, 1);
  });
}

/** A hand-lettered cardboard sign: marker text, a strip of tape on top. */
export function cardboardSignTexture(lines: string[], w = 128, h = 40, ink = '#2a1c12') {
  const rnd = seeded(lines.join('').length * 13);
  return canvasTexture(w, h, (g) => {
    px(g, '#c9a46a', 0, 0, w, h);
    speckle(g, rnd, w, h, ['#bf9a60', '#d2ae76'], 90);
    px(g, '#a8844e', 0, h - 2, w, 2);
    px(g, 'rgba(255,255,255,.55)', w / 2 - 9, 0, 18, 4);
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const size = Math.floor((h - 8) / lines.length) - 1;
    g.font = `bold ${size}px monospace`;
    lines.forEach((l, i) => g.fillText(l, w / 2, 6 + (i + 0.5) * ((h - 8) / lines.length)));
  });
}

/** Bargain bin front: red-painted plywood with a stencilled message. */
export function bargainBinTexture() {
  const rnd = seeded(2001);
  return canvasTexture(64, 36, (g, w, h) => {
    px(g, '#c8342b', 0, 0, w, h);
    for (let y = 0; y < h; y += 2) px(g, rnd() > 0.5 ? '#bd2f27' : '#d23a30', 0, y, w, 1); // brush strokes
    px(g, '#8f241e', 0, h - 4, w, 4);
    px(g, '#e4574c', 0, 0, w, 2);
    g.fillStyle = '#f6f3ea';
    g.textAlign = 'center';
    g.font = 'bold 9px monospace';
    g.fillText('EVERYTHING', w / 2, 14);
    g.fillText('MUST GO', w / 2, 25);
    for (let i = 0; i < 10; i++) px(g, '#c8342b', Math.floor(rnd() * w), 7 + Math.floor(rnd() * 20), 1, 1); // stencil gaps
  });
}

/** Arcade cabinet side art: dark laminate with a bold stripe in the cabinet colour. */
export function arcadeSideTexture(color: string) {
  return canvasTexture(28, 64, (g, w, h) => {
    px(g, '#1b1c22', 0, 0, w, h);
    g.fillStyle = color;
    for (let y = 0; y < h; y++) g.fillRect(Math.floor(4 + y * 0.25), y, 6, 1); // diagonal stripe
    g.fillStyle = '#f6f3ea';
    for (let y = 0; y < h; y += 2) g.fillRect(Math.floor(12 + y * 0.25), y, 1, 1);
    px(g, '#0b0c0b', 0, h - 6, w, 6); // kick
    px(g, '#3a3f4a', 0, 0, 1, h);
    px(g, '#3a3f4a', w - 1, 0, 1, h);
  });
}

/** A lit arcade marquee with an invented title. */
export function marqueeTexture(title: string, color: string) {
  return canvasTexture(80, 22, (g, w, h) => {
    px(g, '#120f18', 0, 0, w, h);
    px(g, color, 1, 1, w - 2, 2);
    px(g, color, 1, h - 3, w - 2, 2);
    let size = 12;
    g.font = `bold ${size}px monospace`;
    while (size > 6 && g.measureText(title).width > w - 6) {
      size -= 1;
      g.font = `bold ${size}px monospace`;
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#f6f3ea';
    g.fillText(title, w / 2 + 1, h / 2 + 1);
    g.fillStyle = color;
    g.fillText(title, w / 2, h / 2);
  });
}

/**
 * The parking lot seen through the front windows and door from inside: sky by time of day, the
 * strip mall across the lot, a street lamp, painted stripes. One wide backdrop behind the glass.
 */
export function outsideViewTexture(phase: 'dawn' | 'day' | 'dusk' | 'night') {
  const sky = { dawn: ['#9fb4e0', '#d8b4c0'], day: ['#7ec8f0', '#a8d8f0'], dusk: ['#4a2f62', '#8a5070'], night: ['#0d0b1e', '#1a1730'] }[phase];
  const dark = phase === 'night' || phase === 'dusk';
  const rnd = seeded(2002);
  return canvasTexture(256, 64, (g, w, h) => {
    px(g, sky[0], 0, 0, w, 24);
    px(g, sky[1], 0, 24, w, 10);
    if (phase === 'night') for (let i = 0; i < 40; i++) px(g, '#d8dcff', Math.floor(rnd() * w), Math.floor(rnd() * 22), 1, 1);
    // the strip mall across the lot: low blocks, a few lit windows and one sign
    for (let x = 0; x < w; ) {
      const bw = 18 + Math.floor(rnd() * 26);
      const bh = 6 + Math.floor(rnd() * 6);
      px(g, dark ? '#16131f' : '#6d6a7a', x, 34 - bh, bw - 1, bh);
      if (dark && rnd() > 0.4) px(g, rnd() > 0.5 ? '#ffd866' : '#9fc8d8', x + 3, 34 - bh + 2, bw - 8, 2);
      x += bw;
    }
    px(g, dark ? '#ff3c38' : '#c84ac8', 150, 25, 22, 3); // somebody's sign
    // the lot: asphalt, stripes, curb
    px(g, dark ? '#24222c' : '#403e48', 0, 34, w, h - 34);
    for (let x = 6; x < w; x += 22) px(g, dark ? '#4a4858' : '#d8d6e0', x, 40, 1, 12);
    px(g, dark ? '#4a4858' : '#6a6878', 0, h - 6, w, 6);
    // a street lamp and its pool of light
    px(g, '#3b3848', 196, 16, 1, 40);
    px(g, '#3b3848', 196, 16, 8, 1);
    if (dark) {
      g.fillStyle = 'rgba(255,179,90,0.28)';
      g.beginPath();
      g.ellipse(203, 52, 20, 6, 0, 0, Math.PI * 2);
      g.fill();
      px(g, '#ffb35a', 202, 17, 3, 2);
    } else px(g, '#6a604c', 202, 17, 3, 2);
    // a parked hatchback
    px(g, dark ? '#20304a' : '#2c4a8a', 60, 44, 20, 6);
    px(g, dark ? '#2a3a56' : '#3c5a9a', 64, 40, 11, 4);
    px(g, '#0b0b0b', 62, 50, 4, 2);
    px(g, '#0b0b0b', 74, 50, 4, 2);
  });
}
