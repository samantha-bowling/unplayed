import * as THREE from 'three';
import { canvasTexture, px } from './textures';
import { seeded } from '../lib/picker';
import type { Phase } from './timeOfDay';

/**
 * Painted surfaces for the strip-mall exterior: stucco, tile, concrete, asphalt, roll-down gates and
 * the store seen through its own glass. Drawn small so they sit with the PS1 look inside.
 */

const tiled = (t: THREE.CanvasTexture, rx: number, ry: number) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
};

const shade = (hexStr: string, k: number) => {
  const n = parseInt(hexStr.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

/** Sand-finish stucco with rain streaks running down from the roofline. One tile = 2 x 2 m. */
export function stuccoTexture(base = '#77738a', rx = 1, ry = 1) {
  const rnd = seeded(77);
  return tiled(
    canvasTexture(64, 64, (g, w, h) => {
      px(g, base, 0, 0, w, h);
      for (let i = 0; i < 700; i++) px(g, shade(base, 0.86 + rnd() * 0.24), Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
      // drips: thin, darker at the top, fading out
      for (let i = 0; i < 7; i++) {
        const x = Math.floor(rnd() * w);
        const len = 10 + Math.floor(rnd() * 30);
        for (let y = 0; y < len; y++) if (rnd() > 0.25) px(g, shade(base, 0.8 + (y / len) * 0.18), x, y, 1, 1);
      }
    }),
    rx,
    ry,
  );
}

/** Square 90s bulkhead tile under the windows: teal with a maroon pinstripe. One tile = 1 m wide. */
export function bulkheadTileTexture(rx = 1) {
  const rnd = seeded(31);
  return tiled(
    canvasTexture(32, 12, (g, w, h) => {
      px(g, '#3a3644', 0, 0, w, h);
      for (let x = 0; x < w; x += 4)
        for (let y = 1; y < h - 1; y += 4) px(g, rnd() > 0.08 ? (rnd() > 0.5 ? '#2a8f86' : '#267f78') : '#1e6460', x, y, 3, 3);
      px(g, '#7a2638', 0, 0, w, 1);
      px(g, '#7a2638', 0, h - 1, w, 1);
    }),
    rx,
    1,
  );
}

/** Sidewalk concrete: 1.5 m slabs with joints, gum spots and a stain or two. One tile = one slab. */
export function concreteTexture(rx = 1, ry = 1) {
  const rnd = seeded(5);
  return tiled(
    canvasTexture(32, 32, (g, w, h) => {
      px(g, '#6c6a74', 0, 0, w, h);
      for (let i = 0; i < 260; i++) px(g, rnd() > 0.5 ? '#74727c' : '#62606a', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
      for (let i = 0; i < 5; i++) px(g, '#3e3c46', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1); // gum
      px(g, '#5e5c68', 4 + Math.floor(rnd() * 16), 6 + Math.floor(rnd() * 16), 6, 4); // a stain
      px(g, '#4a4852', 0, 0, w, 1); // joints
      px(g, '#4a4852', 0, 0, 1, h);
    }),
    rx,
    ry,
  );
}

/** Parking-lot asphalt: aggregate speckle, tar-sealed cracks, oil spots. One tile = 4 x 4 m. */
export function asphaltTexture(rx = 1, ry = 1) {
  const rnd = seeded(13);
  return tiled(
    canvasTexture(64, 64, (g, w, h) => {
      px(g, '#3a3842', 0, 0, w, h);
      for (let i = 0; i < 900; i++) px(g, ['#34323c', '#403e48', '#46444e', '#2e2c36'][Math.floor(rnd() * 4)], Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
      // a crack, sealed with tar
      let x = Math.floor(rnd() * w);
      for (let y = 0; y < h; y++) {
        x = (x + (rnd() > 0.6 ? 1 : rnd() > 0.5 ? -1 : 0) + w) % w;
        px(g, '#24222a', x, y, 2, 1);
      }
      for (let i = 0; i < 3; i++) {
        const ox = Math.floor(rnd() * (w - 10));
        const oy = Math.floor(rnd() * (h - 8));
        px(g, '#2a2830', ox, oy, 8, 5);
        px(g, '#26242c', ox + 2, oy + 1, 5, 3);
      }
    }),
    rx,
    ry,
  );
}

/** A roll-down security gate: horizontal slats, dented, with a padlock bar at the bottom. */
export function securityGateTexture() {
  const rnd = seeded(19);
  return canvasTexture(64, 32, (g, w, h) => {
    px(g, '#4a4856', 0, 0, w, h);
    for (let y = 0; y < h; y += 2) px(g, y % 4 ? '#3c3a48' : '#56546a', 0, y, w, 1);
    for (let i = 0; i < 40; i++) px(g, '#33313e', Math.floor(rnd() * w), Math.floor(rnd() * h), 2, 1);
    px(g, '#2a2834', 0, h - 3, w, 3);
    px(g, '#8a8894', w / 2 - 2, h - 3, 4, 2);
  });
}

/**
 * The store from the lot: its own interior through the glass (shelves, troffers, the teal wall),
 * under a reflection of the sky that's strong by day and nearly gone at night, when the inside glows.
 * kind: 'shelves' (left window), 'counter' (right window: the counter and SAM's neon), 'door' (the aisle).
 */
export function storefrontGlassTexture(phase: Phase, kind: 'shelves' | 'counter' | 'door') {
  const rnd = seeded(kind === 'shelves' ? 3 : kind === 'counter' ? 4 : 5);
  const night = phase === 'night';
  const lit = night ? 1 : phase === 'dusk' ? 0.9 : phase === 'dawn' ? 0.78 : 0.62;
  const W = kind === 'door' ? 72 : 168;
  const H = 96;
  return canvasTexture(W, H, (g) => {
    const c = (hexStr: string, k = 1) => shade(hexStr, lit * k);
    // ceiling grid and troffers
    px(g, c('#a29d8c'), 0, 0, W, 20);
    for (let x = 0; x < W; x += 12) px(g, c('#8c8778'), x, 0, 1, 20);
    px(g, c('#8c8778'), 0, 10, W, 1);
    for (let x = 6; x < W; x += 30) px(g, night ? '#f4f8ff' : c('#e8ecf0'), x, 4, 16, 4);
    // back wall, wainscot, carpet
    px(g, c('#2b5e5a'), 0, 20, W, 30);
    px(g, c('#c04ac4'), 0, 50, W, 2);
    px(g, c('#5a3e2a'), 0, 52, W, 12);
    for (let x = 0; x < W; x += 5) px(g, c('#4a3222'), x, 52, 1, 12);
    px(g, c('#22203a'), 0, 64, W, H - 64);
    for (let i = 0; i < W * 0.6; i++) px(g, c(['#ef5dff', '#2ed3b7', '#ffd866', '#5ac8fa'][Math.floor(rnd() * 4)], 0.55), Math.floor(rnd() * W), 64 + Math.floor(rnd() * (H - 64)), 1, 1);
    if (kind === 'counter') {
      // SAM's neon on the far wall is just a pink glow from out here; then the counter in front
      g.globalAlpha = night ? 0.5 : 0.3;
      px(g, '#ef5dff', W * 0.46, 28, W * 0.34, 6);
      g.globalAlpha = 1;
      px(g, c('#8a7a5a'), W * 0.3, 56, W * 0.66, 18);
      px(g, c('#9ab8a8'), W * 0.3, 54, W * 0.66, 3);
      px(g, c('#2a6f9a'), W * 0.6, 42, 8, 12); // SAM: a vest, a teal bob
      px(g, c('#2ed3b7'), W * 0.6 + 1, 38, 6, 5);
      px(g, c('#f6f3ea'), W * 0.6 + 2, 44, 4, 4);
      // staff picks endcap near the glass
      px(g, c('#4a4656'), 6, 40, 30, 40);
      px(g, '#ef5dff', 6, 38, 30, 4);
      for (let i = 0; i < 3; i++) px(g, ['#ff3c38', '#5ac8fa', '#ffd866'][i], 9 + i * 9, 48, 7, 10);
    } else {
      // gondola ends receding: grey caps with stripes of boxes on the sides
      const rows = kind === 'door' ? [W * 0.5] : [W * 0.18, W * 0.5, W * 0.82];
      rows.forEach((cx, r) => {
        const near = kind === 'door' ? 1.4 : 1;
        for (let k = 3; k >= 0; k--) {
          const s = (1 - k * 0.18) * near;
          const gw = 22 * s;
          const gh = 46 * s;
          const x = cx - gw / 2 + (kind === 'door' ? 0 : (r - 1) * k * 3);
          const y = 64 - gh + k * 3;
          px(g, c('#4a4656', 1 - k * 0.12), x, y, gw, gh);
          for (let sh = 0; sh < 5; sh++)
            for (let b = 0; b < Math.floor(gw / 4); b++)
              if (rnd() > 0.15) px(g, c(['#ef5dff', '#5ac8fa', '#ff3c38', '#ffd866', '#2ed3b7', '#ff9f43'][Math.floor(rnd() * 6)], 0.85 - k * 0.12), x + 1 + b * 4, y + 3 + sh * (gh / 5), 3, gh / 5 - 2);
        }
      });
    }
    glassReflection(g, W, H, phase);
  });
}

/** Sky colour washing down the glass from the top, plus two glare bands; strong by day, faint at night. */
function glassReflection(g: CanvasRenderingContext2D, W: number, H: number, phase: Phase) {
  // the reflection: sky colour washing down from the top, plus two glare bands
  const sky = { night: '#1a1730', dawn: '#d8b4c0', day: '#a8d8f0', dusk: '#8a5070' }[phase];
  const strength = { night: 0.12, dawn: 0.38, day: 0.55, dusk: 0.3 }[phase];
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, sky);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = strength;
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  g.globalAlpha = strength * 0.7;
  g.fillStyle = '#ffffff';
  [0.2, 0.62].forEach((f, i) => {
    g.beginPath();
    const x0 = W * f;
    const bw = i ? 10 : 18;
    g.moveTo(x0, 0);
    g.lineTo(x0 + bw, 0);
    g.lineTo(x0 + bw - H * 0.5, H);
    g.lineTo(x0 - H * 0.5, H);
    g.closePath();
    g.fill();
  });
  g.globalAlpha = 1;
}

/**
 * The neighbours, open for business (day; the laundromat from dawn): a coin laundry with its rows of
 * washers and dryers, or a pawn shop with guitars on the wall and a glass counter. Same glass treatment.
 */
export function neighbourGlassTexture(phase: Phase, kind: 'laundry' | 'pawn') {
  const rnd = seeded(kind === 'laundry' ? 41 : 43);
  const W = 192;
  const H = 66;
  return canvasTexture(W, H, (g) => {
    if (kind === 'laundry') {
      px(g, '#c8ccc4', 0, 0, W, 12); // ceiling
      for (let x = 10; x < W; x += 36) px(g, '#f4f8ff', x, 3, 18, 3);
      px(g, '#d8dcd2', 0, 12, W, 30); // tiled back wall
      for (let x = 0; x < W; x += 6) px(g, '#c8ccc2', x, 12, 1, 30);
      // dryers stacked along the back, washers in front
      for (let x = 4; x < W - 12; x += 15) {
        px(g, '#eceee8', x, 14, 13, 13);
        px(g, '#3a4048', x + 3, 17, 7, 7);
        px(g, '#7ab0c8', x + 4, 18, 5, 5);
      }
      px(g, '#9a968c', 0, 42, W, H - 42); // floor
      for (let x = 2; x < W - 14; x += 17) {
        px(g, '#f4f4f0', x, 34, 15, 18);
        px(g, '#2a3038', x + 4, 39, 8, 8);
        px(g, rnd() > 0.5 ? '#5ac8fa' : '#9ad0e0', x + 5, 40, 6, 6);
        px(g, '#c8c8c0', x, 34, 15, 2);
      }
      px(g, '#ff9f43', W - 20, 20, 14, 30); // soap vending machine
      px(g, '#f6f3ea', W - 18, 23, 10, 6);
      px(g, '#d86a2a', 30, 55, 6, 8); // orange plastic chairs
      px(g, '#d86a2a', 40, 55, 6, 8);
    } else {
      px(g, '#3a2a2a', 0, 0, W, 10);
      for (let x = 14; x < W; x += 44) px(g, '#f4ecd8', x, 3, 16, 3);
      px(g, '#5a2430', 0, 10, W, 34); // maroon back wall
      // guitars on hooks
      for (let x = 8; x < W * 0.55; x += 14) {
        const c = ['#c87a3a', '#2a2a2a', '#b8263a', '#e8d8b0'][Math.floor(rnd() * 4)];
        px(g, '#1b1c22', x + 3, 12, 2, 14);
        px(g, c, x, 25, 8, 10);
        px(g, c, x + 1, 22, 6, 4);
      }
      // stacked TVs and a 'WE BUY GOLD' card
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
        px(g, '#2a2a30', W * 0.62 + c * 14, 16 + r * 12, 12, 10);
        px(g, rnd() > 0.5 ? '#6a8aa0' : '#3a4a58', W * 0.62 + c * 14 + 2, 18 + r * 12, 8, 6);
      }
      px(g, '#ffd866', W * 0.86, 14, 22, 12);
      g.fillStyle = '#5a1420';
      g.font = 'bold 5px monospace';
      g.fillText('WE BUY', W * 0.86 + 2, 19);
      g.fillText('GOLD', W * 0.86 + 4, 25);
      px(g, '#4a3a34', 0, 44, W, H - 44); // floor
      // the glass counter, gold glinting inside
      px(g, '#9ab8c0', 10, 40, W - 20, 14);
      px(g, '#6a8890', 10, 40, W - 20, 2);
      for (let i = 0; i < 40; i++) px(g, rnd() > 0.4 ? '#ffd866' : '#f6f3ea', 12 + Math.floor(rnd() * (W - 24)), 44 + Math.floor(rnd() * 8), 1, 1);
    }
    glassReflection(g, W, H, phase);
  });
}
