import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';
import { seeded } from './campArt';

/**
 * What the laundromat's painted with (Sam, 2026-12-22: late night, neon in rainy windows): worn vinyl squares, white
 * tile to shoulder height with deep teal over it, office ceiling tiles, and the street outside at 2 AM.
 */
type G = CanvasRenderingContext2D;
type Rnd = () => number;
const pick = (r: Rnd, a: string[]) => a[Math.floor(r() * a.length)];
const int = (r: Rnd, n: number) => Math.floor(r() * n);

const painted = (w: number, h: number, seed: number, draw: (g: G, W: number, H: number, r: Rnd) => void) => {
  const r = seeded(seed);
  const t = canvasTexture(w, h, (g, W, H) => draw(g, W, H, r));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** Vinyl squares, 40 cm across, a brick red one here and there; scuffed where people stand. */
export function laundryFloorTex() {
  const t = painted(256, 256, 3, (g, W, H, r) => {
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        px(g, i % 4 === 1 && j % 4 === 2 ? '#b4574e' : pick(r, ['#6f8a86', '#66807d', '#78938e']), i * 32, j * 32, 32, 32);
        px(g, 'rgba(0,0,0,0.16)', i * 32, j * 32, 32, 1);
        px(g, 'rgba(0,0,0,0.16)', i * 32, j * 32, 1, 32);
      }
    for (let i = 0; i < 1500; i++) px(g, pick(r, ['#8fa8a2', '#506663', '#a8bcb4']), int(r, W), int(r, H), 1 + int(r, 2), 1);
    for (let i = 0; i < 26; i++) px(g, 'rgba(30,26,24,0.14)', int(r, W), int(r, H), 6 + int(r, 16), 1);
  });
  t.repeat.set(1 / 3.2, 1 / 3.2);
  return t;
}

/** One tile of the walls, meters: floor to ceiling. */
export const LAUNDRY_WALL_TILE: [number, number] = [4.8, 5];
export function laundryWallTex() {
  return painted(240, 250, 9, (g, W, H, r) => {
    px(g, '#2f5a5c', 0, 0, W, H);
    for (let i = 0; i < 900; i++) px(g, pick(r, ['#2b5456', '#346164', '#295052']), int(r, W), int(r, H), 4, 1);
    // square white tile to 2.04 m, a red one along the top of it, a dark cove along the floor
    const top = H - 102;
    px(g, '#8f9c92', 0, top, W, 102);
    for (let j = 0; j < 9; j++)
      for (let i = 0; i < W / 12; i++) {
        const [x, y] = [i * 12, top + j * 12];
        px(g, pick(r, ['#cfd8cc', '#c6d0c4', '#d6ded2']), x, y, 11, 11);
        px(g, 'rgba(255,255,255,0.22)', x, y, 11, 1);
        if (r() < 0.05) px(g, 'rgba(90,70,40,0.25)', x + 2, y + 9, 7, 2);
      }
    px(g, '#b4574e', 0, top - 5, W, 5);
    px(g, '#8c3f38', 0, top, W, 1);
    px(g, '#3a4a4a', 0, H - 6, W, 6);
  });
}

/** Mineral ceiling tiles in a metal grid, one with an old leak in it. */
export function laundryCeilTex() {
  const t = painted(256, 256, 5, (g, W, H, r) => {
    px(g, '#5a6468', 0, 0, W, H);
    for (let i = 0; i < 2000; i++) px(g, pick(r, ['#525c60', '#646e72', '#4a5458']), int(r, W), int(r, H), 2, 1);
    for (const [q, o] of [[22, 0.08], [15, 0.08]]) {
      g.fillStyle = `rgba(120,84,40,${o})`;
      g.beginPath();
      g.ellipse(158, 98, q, q * 0.7, 0.4, 0, Math.PI * 2);
      g.fill();
    }
    for (let k = 0; k < 4; k++) {
      px(g, '#3a4246', k * 64, 0, 2, H);
      px(g, '#3a4246', 0, k * 64, W, 2);
    }
  });
  t.repeat.set(1 / 4.8, 1 / 4.8);
  return t;
}

/** Across the road at 2 AM: a few windows still lit, traffic and signs out of focus, and what they leave on the wet road. */
export function nightStreetTex(seed: number) {
  return painted(256, 128, seed, (g, W, H, r) => {
    const s = g.createLinearGradient(0, 0, 0, H);
    s.addColorStop(0, '#0b1226');
    s.addColorStop(0.7, '#1c2340');
    s.addColorStop(1, '#0c0f1c');
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; ) {
      const w = 22 + int(r, 34);
      const h = 34 + int(r, 56);
      px(g, pick(r, ['#0e1426', '#121a30', '#161a2a']), x, H - 18 - h, w, h);
      for (let j = 0; j < h / 9 - 1; j++) for (let i = 0; i < w / 7 - 1; i++) if (r() < 0.22) px(g, pick(r, ['#ffd48a', '#f0b060', '#9fc8e8']), x + 3 + i * 7, H - 14 - h + j * 9, 3, 4);
      x += w;
    }
    px(g, '#0a0d18', 0, H - 18, W, 18);
    for (let i = 0; i < 20; i++) {
      const [x, y, c] = [r() * W, H - 24 - r() * 40, pick(r, ['255,80,110', '90,200,255', '255,190,90', '120,255,190'])];
      const q = 3 + r() * 6;
      g.fillStyle = `rgba(${c},0.38)`;
      g.beginPath();
      g.arc(x, y, q, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = `rgba(${c},0.16)`;
      g.fillRect(x - q / 2, H - 18, q, 16);
    }
    // drops sitting on the glass
    for (let i = 0; i < 90; i++) px(g, 'rgba(190,215,255,0.4)', int(r, W), int(r, H), 1, 1 + int(r, 2));
  });
}

/** Rain running down the outside of the glass, see-through between the streaks. */
export function rainTex() {
  return painted(128, 128, 21, (g, W, H, r) => {
    g.clearRect(0, 0, W, H);
    for (let i = 0; i < 46; i++) {
      const [x, y, l] = [int(r, W), int(r, H), 5 + int(r, 14)];
      for (let k = 0; k < l; k++) px(g, `rgba(190,215,255,${(0.08 + 0.4 * (k / l)).toFixed(2)})`, x, (y + k) % H, 1, 1);
    }
  });
}

/** Somebody's wash through a porthole, seen end on. */
export function loadTex(seed: number, colors: string[]) {
  return painted(48, 48, seed, (g, W, H, r) => {
    px(g, '#1b2a34', 0, 0, W, H);
    for (let i = 0; i < 18; i++) {
      g.fillStyle = colors[i % colors.length];
      g.beginPath();
      const [a, d] = [r() * Math.PI * 1.3, 6 + r() * 14];
      g.ellipse(24 + Math.cos(a) * d, 24 + Math.sin(a) * d, 4 + r() * 6, 3 + r() * 4, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** The glass itself: nothing but where it catches the lights. */
export function glassTex() {
  return canvasTexture(32, 32, (g) => {
    g.fillStyle = 'rgba(150,215,240,0.12)';
    g.fillRect(0, 0, 32, 32);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath();
    g.ellipse(11, 8, 6, 2.2, -0.6, 0, Math.PI * 2);
    g.fill();
  });
}

/** A machine's little display: how long you gave the game in it. */
export function minutesTex(text: string) {
  return canvasTexture(48, 16, (g, W, H) => {
    px(g, '#0a1214', 0, 0, W, H);
    g.fillStyle = '#7affd8';
    g.font = 'bold 12px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, W / 2, H / 2 + 1);
  });
}
