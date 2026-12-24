import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';

/**
 * The big weekend's look (Sam, 2026-12-09; canvas "Big weekend: Campground and summit"): a campground at night under
 * a mountain. Navy sky and stars, dark pines, firelight orange, lantern yellow, canvas tents, weathered wood.
 */
export const CAMP = {
  sky: '#16203a',
  skyHi: '#1f2c4e',
  star: '#ffffff',
  starWarm: '#ffe9a8',
  pine: '#1f3a24',
  pineLight: '#2f5a3a',
  grass: '#2f4a2e',
  grassLight: '#3a5a36',
  dirt: '#6b5638',
  rock: '#5a6478',
  snow: '#e8eef4',
  fire: '#ff8a2a',
  lantern: '#ffd27a',
  wood: '#7a5a32',
  woodDark: '#4a3420',
  tent: '#e8742a',
  ink: '#1b2540',
  paper: '#f4efe2',
};
export const CAMP_HEX = {
  sky: 0x16203a,
  pine: 0x1f3a24,
  pineLight: 0x2f5a3a,
  grass: 0x2f4a2e,
  rock: 0x3e4658,
  rockLight: 0x535d72,
  snow: 0xe8eef4,
  fire: 0xff8a2a,
  lantern: 0xffd27a,
  wood: 0x7a5a32,
  woodDark: 0x4a3420,
  tent: 0xe8742a,
  tentBlue: 0x2e6fa8,
  tentYellow: 0xd8a840,
  ink: 0x1b2540,
  paper: 0xf4efe2,
};

/** Where things are, room-local (see rooms/bigWeekend.ts). */
export const CAMPSITE = {
  /** The campfire's ring. */
  fire: [0, 20.4] as [number, number],
  /** The pedestal: in a backpack by the fire. */
  ped: [3.1, 22.5] as [number, number],
  /** The mountain's peak height. */
  peak: 7.1,
  /** How much further back than the other rooms it goes (Sam, 2026-12-23: spread the camp out). */
  deeper: 7,
  /** Past `from` the night opens up over the camp: how high the sky is there. */
  sky: { from: 19.6, height: 7.8 },
};

const wrap = (t: THREE.CanvasTexture) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** A seeded random, so the painted forest and the sky come out the same every visit. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The ceiling: plain navy night (Sam, 2026-12-09: the stars more organic). No stars painted here: rooms/bigWeekend.ts
 * scatters them as points, every one in its own place, with a drift of faint ones for the Milky Way. (A painted haze
 * banded into hard steps under the PS1 color quantizing.)
 */
export function starsTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(16, 16, (g) => {
      px(g, CAMP.sky, 0, 0, 16, 16);
    }),
  );
}
export const STARS_TILE = 32;

/** Canvas for the tents: a soft weave. */
export function canvasWeaveTex(hex: string): THREE.CanvasTexture {
  return wrap(
    canvasTexture(16, 16, (g) => {
      px(g, hex, 0, 0, 16, 16);
      for (let i = 0; i < 16; i += 2) px(g, 'rgba(0,0,0,0.08)', i, 0, 1, 16);
      for (let i = 0; i < 16; i += 3) px(g, 'rgba(255,255,255,0.06)', 0, i, 16, 1);
    }),
  );
}

/** The trail map at the trailhead: the mountain, the gondola up it. Pins are separate meshes. */
export function trailMapTex(): THREE.CanvasTexture {
  return canvasTexture(256, 192, (g) => {
    px(g, '#efe4c4', 0, 0, 256, 192);
    g.strokeStyle = '#6b4a2a';
    g.lineWidth = 6;
    g.strokeRect(3, 3, 250, 186);
    g.fillStyle = '#6b4a2a';
    g.font = 'bold 18px serif';
    g.textAlign = 'left';
    g.fillText('CAMP MAP', 30, 26);
    g.font = '10px monospace';
    g.textAlign = 'right';
    g.fillText('YOU ARE HERE ▲', 226, 183);
    g.fillStyle = '#c8d8a8';
    g.beginPath();
    g.moveTo(16, 172);
    g.lineTo(80, 80);
    g.lineTo(128, 34);
    g.lineTo(176, 80);
    g.lineTo(240, 172);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(107,74,42,0.35)';
    g.lineWidth = 1;
    for (let r = 20; r < 160; r += 18) {
      g.beginPath();
      g.arc(128, 34, r, 0.25 * Math.PI, 0.75 * Math.PI);
      g.stroke();
    }
    // the gondola: up from camp to the summit, a car on the way
    g.strokeStyle = '#6b4a2a';
    g.beginPath();
    g.moveTo(66, 164);
    g.lineTo(126, 36);
    g.stroke();
    px(g, '#d62828', 84, 118, 12, 9);
    px(g, '#ffe2a0', 86, 120, 8, 3);
  });
}

/** The summit sign's readout: what a game's signpost says. */
export interface SummitSign {
  title: string;
  lines: [string, string];
  shelf: string;
  note: string;
}

/** A carved signpost: a post with three boards, the title on the top one pointing up the trail. */
export function drawSummitSign(g: CanvasRenderingContext2D, w: number, h: number, p: SummitSign) {
  const u = w / 100;
  px(g, CAMP.sky, 0, 0, w, h);
  for (let i = 0; i < 40; i++) px(g, i % 3 ? CAMP.star : CAMP.starWarm, (i * 37) % w, (i * 23) % (h * 0.5), 1, 1);
  px(g, '#2f4a2e', 0, h - 12 * u, w, 12 * u);
  px(g, '#6b4a2a', 46 * u, 10 * u, 8 * u, h - 14 * u);
  const board = (y: number, bh: number, right: boolean, fill: string, text: string[], size: number) => {
    g.fillStyle = fill;
    g.beginPath();
    if (right) {
      g.moveTo(6 * u, y);
      g.lineTo(86 * u, y);
      g.lineTo(95 * u, y + bh / 2);
      g.lineTo(86 * u, y + bh);
      g.lineTo(6 * u, y + bh);
    } else {
      g.moveTo(14 * u, y);
      g.lineTo(94 * u, y);
      g.lineTo(94 * u, y + bh);
      g.lineTo(14 * u, y + bh);
      g.lineTo(5 * u, y + bh / 2);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = '#2a1a0e';
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = '#fff6e8';
    g.font = `bold ${size * u}px Georgia, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    text.forEach((t, i) => g.fillText(t, 50 * u, y + bh / 2 + (i - (text.length - 1) / 2) * size * 1.15 * u));
  };
  // wrap a line into at most two rows
  const two = (s: string, size: number) => {
    g.font = `bold ${size * u}px Georgia, serif`;
    if (g.measureText(s).width < 78 * u) return [s];
    const words = s.split(' ');
    let a = '';
    let i = 0;
    for (; i < words.length; i++) {
      const t = a ? `${a} ${words[i]}` : words[i];
      if (g.measureText(t).width > 78 * u) break;
      a = t;
    }
    return [a, words.slice(i).join(' ')];
  };
  board(12 * u, 20 * u, true, '#a8763e', two(p.title.toUpperCase(), 6), 6);
  board(37 * u, 18 * u, false, '#8a5a2a', two(p.lines[0], 4.6), 4.6);
  board(60 * u, 18 * u, true, '#a8763e', two(p.lines[1], 4.6), 4.6);
  g.fillStyle = '#e8e0cc';
  g.font = `${3.2 * u}px sans-serif`;
  g.textAlign = 'center';
  g.fillText(p.shelf, 50 * u, 84 * u);
  g.font = `${3 * u}px sans-serif`;
  g.fillStyle = '#c8c4b8';
  const words = p.note.split(' ');
  let ln = '';
  let yy = 90 * u;
  words.forEach((wd) => {
    const t = ln ? `${ln} ${wd}` : wd;
    if (g.measureText(t).width > 88 * u) {
      g.fillText(ln, 50 * u, yy);
      yy += 4 * u;
      ln = wd;
    } else ln = t;
  });
  if (ln) g.fillText(ln, 50 * u, yy);
}
