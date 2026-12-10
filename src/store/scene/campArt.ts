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
  fire: [0, 18.8] as [number, number],
  /** The pedestal: in a backpack by the fire. */
  ped: [1.7, 19.9] as [number, number],
  /** The mountain: its foot (front edge at the floor), its peak height. */
  mountainFoot: 23.2,
  peak: 4.75,
};

const wrap = (t: THREE.CanvasTexture) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** Stars on a navy sky, for the ceiling. One tile = 8 m. */
export function starsTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(64, 64, (g) => {
      px(g, CAMP.sky, 0, 0, 64, 64);
      for (let i = 0; i < 70; i++) {
        const x = (i * 37 + (i % 7) * 11) % 64;
        const y = (i * 23 + (i % 5) * 13) % 64;
        px(g, i % 4 ? CAMP.star : CAMP.starWarm, x, y, 1, 1);
        if (i % 13 === 0) {
          px(g, CAMP.star, x - 1, y, 3, 1);
          px(g, CAMP.star, x, y - 1, 1, 3);
        }
      }
    }),
  );
}
export const STARS_TILE = 8;

/**
 * The walls: night sky with stars down to a ragged line of pine silhouettes. One tile = 4 m wide, the wall's whole
 * height (5 m), drawn bottom-up so it lines up with the floor.
 */
export function forestWallTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(64, 80, (g) => {
      px(g, CAMP.sky, 0, 0, 64, 80);
      px(g, CAMP.skyHi, 0, 44, 64, 36);
      for (let i = 0; i < 30; i++) px(g, i % 3 ? CAMP.star : CAMP.starWarm, (i * 29) % 64, (i * 17) % 40, 1, 1);
      // pines: triangles of different heights, two layers
      const pine = (cx: number, h: number, w: number, c: string) => {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(cx, 80 - h);
        g.lineTo(cx + w, 80);
        g.lineTo(cx - w, 80);
        g.closePath();
        g.fill();
      };
      [
        [4, 40, 7],
        [16, 52, 8],
        [27, 36, 6],
        [38, 58, 9],
        [52, 44, 7],
        [62, 50, 8],
      ].forEach(([x, h, w]) => pine(x, h, w, '#17301d'));
      [
        [10, 30, 7],
        [22, 26, 6],
        [33, 34, 7],
        [46, 28, 6],
        [58, 32, 7],
      ].forEach(([x, h, w]) => pine(x, h, w, CAMP.pine));
    }),
  );
}
export const FOREST_TILE: [number, number] = [4, 5];

/** Grass at night with pine needles, for the ground. One tile = 3 m. */
export function groundTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(48, 48, (g) => {
      px(g, CAMP.grass, 0, 0, 48, 48);
      for (let i = 0; i < 90; i++) px(g, i % 3 ? CAMP.grassLight : '#26402a', (i * 17) % 48, (i * 31) % 48, i % 4 ? 1 : 2, 1);
      for (let i = 0; i < 12; i++) px(g, '#5a4a30', (i * 13) % 48, (i * 41) % 48, 2, 1);
    }),
  );
}
export const GROUND_TILE = 3;

/** The beaten-earth clearing round the fire (transparent at its edge). */
export function clearingTex(): THREE.CanvasTexture {
  return canvasTexture(64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    const grad = g.createRadialGradient(32, 32, 6, 32, 32, 31);
    grad.addColorStop(0, '#6b5638');
    grad.addColorStop(0.75, '#5e4c32');
    grad.addColorStop(1, 'rgba(94,76,50,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 40; i++) px(g, '#7a6444', 10 + ((i * 17) % 44), 10 + ((i * 29) % 44), 1, 1);
  });
}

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

/**
 * The front from the Rotunda: the room's whole face is a giant orange tent (Sam picked A). Night sky round it,
 * guy ropes, pegs; the door (the opening) is left clear. w x h metres, the opening openW x openH at the bottom centre.
 */
export function tentFrontTex(w: number, h: number, openW: number, openH: number): THREE.CanvasTexture {
  const S = 24;
  const W = Math.round(w * S);
  const H = Math.round(h * S);
  return canvasTexture(W, H, (g) => {
    const y = (m: number) => H - m * S;
    const x = (m: number) => W / 2 + m * S;
    px(g, CAMP.sky, 0, 0, W, H);
    for (let i = 0; i < W / 4; i++) px(g, i % 3 ? CAMP.star : CAMP.starWarm, (i * 37) % W, (i * 23) % Math.round(H * 0.7), 1, 1);
    // the tent: a big triangle, its seams, a darker panel each side of the door
    g.fillStyle = CAMP.tent;
    g.beginPath();
    g.moveTo(x(0), y(h - 0.15));
    g.lineTo(x(w / 2 - 0.2), y(0));
    g.lineTo(x(-w / 2 + 0.2), y(0));
    g.closePath();
    g.fill();
    g.strokeStyle = '#b8541a';
    g.lineWidth = 3;
    [-0.5, 0.5].forEach((k) => {
      g.beginPath();
      g.moveTo(x(0), y(h - 0.15));
      g.lineTo(x(k * (w / 2 - 0.2)), y(0));
      g.stroke();
    });
    g.fillStyle = '#c85a1a';
    g.beginPath();
    g.moveTo(x(0), y(h - 0.6));
    g.lineTo(x(openW / 2 + 0.5), y(0));
    g.lineTo(x(-openW / 2 - 0.5), y(0));
    g.closePath();
    g.fill();
    // guy ropes out to pegs, and the ground
    g.strokeStyle = '#d8c79a';
    g.lineWidth = 2;
    [-1, 1].forEach((sd) => {
      g.beginPath();
      g.moveTo(x(sd * (w / 4)), y(h / 2));
      g.lineTo(x(sd * (w / 2 - 0.1)), y(0.1));
      g.stroke();
    });
    px(g, CAMP.grass, 0, y(0.15), W, 0.15 * S);
    // the zip up the middle, and the door's opening clear
    for (let m = openH; m < h - 0.7; m += 0.12) px(g, '#d8c79a', x(-0.02), y(m), 2, 2);
    g.clearRect(x(-openW / 2), y(openH), openW * S, openH * S);
  });
}

/** Inside the entry wall: the forest at night, pines close up, stars; the tent's flap (the way out) left clear. */
export function forestEntryTex(w: number, h: number, openW: number, openH: number): THREE.CanvasTexture {
  const S = 24;
  const W = Math.round(w * S);
  const H = Math.round(h * S);
  return canvasTexture(W, H, (g) => {
    const y = (m: number) => H - m * S;
    const x = (m: number) => W / 2 + m * S;
    px(g, CAMP.sky, 0, 0, W, H);
    for (let i = 0; i < W / 3; i++) px(g, i % 3 ? CAMP.star : CAMP.starWarm, (i * 41) % W, (i * 19) % Math.round(H * 0.6), 1, 1);
    // the moon
    g.fillStyle = '#fff6d8';
    g.beginPath();
    g.arc(x(w * 0.32), y(h - 0.9), 0.45 * S, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = CAMP.sky;
    g.beginPath();
    g.arc(x(w * 0.32 + 0.16), y(h - 0.82), 0.4 * S, 0, Math.PI * 2);
    g.fill();
    const pine = (cx: number, top: number, half: number, c: string) => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(x(cx), y(top));
      g.lineTo(x(cx + half), y(0));
      g.lineTo(x(cx - half), y(0));
      g.closePath();
      g.fill();
    };
    for (let m = -w / 2; m < w / 2; m += 0.9) pine(m, 2.6 + ((Math.abs(m * 7) % 5) * 0.35), 0.7, '#17301d');
    for (let m = -w / 2 + 0.45; m < w / 2; m += 1.3) pine(m, 1.8 + ((Math.abs(m * 5) % 4) * 0.3), 0.6, CAMP.pine);
    // the tent's inside round the flap: orange canvas, so you see where you came in
    g.fillStyle = '#c85a1a';
    g.beginPath();
    g.moveTo(x(0), y(openH + 0.7));
    g.lineTo(x(openW / 2 + 0.6), y(0));
    g.lineTo(x(-openW / 2 - 0.6), y(0));
    g.closePath();
    g.fill();
    g.clearRect(x(-openW / 2), y(openH), openW * S, openH * S);
  });
}

/** The trail map at the trailhead: the mountain, its switchbacks, the summit flag. Pins are separate meshes. */
export function trailMapTex(): THREE.CanvasTexture {
  return canvasTexture(256, 192, (g) => {
    px(g, '#efe4c4', 0, 0, 256, 192);
    g.strokeStyle = '#6b4a2a';
    g.lineWidth = 6;
    g.strokeRect(3, 3, 250, 186);
    g.fillStyle = '#6b4a2a';
    g.font = 'bold 18px serif';
    g.textAlign = 'left';
    g.fillText('TRAIL MAP', 14, 26);
    g.font = '10px monospace';
    g.textAlign = 'right';
    g.fillText('YOU ARE HERE ▲', 244, 180);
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
    px(g, '#1b2540', 127, 22, 2, 14);
    px(g, '#d62828', 129, 22, 8, 6);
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
