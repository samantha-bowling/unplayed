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

/** A roll-down grille you can see through: rods and the links between them. Smoothed, or it shimmers at a distance. */
export function rollGrilleTexture() {
  const t = canvasTexture(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // rods close together, links in line down the curtain (staggered, it reads as a brick wall)
    for (let x = 0; x < w; x += 32) px(g, '#6e6c80', x, 0, 4, h);
    for (let y = 0; y < h; y += 16) {
      px(g, '#a09eb0', 0, y, w, 3);
      px(g, '#5e5c6e', 0, y + 3, w, 1);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  return t;
}

/** How much the glass itself darkens what's behind it: more in daylight, when your eyes are used to the sun. */
const PANE_TINT: Record<Phase, number> = { night: 0.04, dawn: 0.16, day: 0.24, dusk: 0.08 };

/** A pane of the store's own glass, clear enough to see the room behind it: a tint, and the sky in it. */
export function storefrontPaneTexture(phase: Phase, kind: 'window' | 'door') {
  return canvasTexture(kind === 'door' ? 36 : 168, 96, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = `rgba(14,30,36,${PANE_TINT[phase]})`;
    g.fillRect(0, 0, W, H);
    glassReflection(g, W, H, phase);
  });
}

/** Sky color washing down the glass from the top, plus two glare bands; strong by day, faint at night. */
function glassReflection(g: CanvasRenderingContext2D, W: number, H: number, phase: Phase) {
  // the reflection: sky color washing down from the top, plus two glare bands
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
