import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';

/**
 * The garage sale's look (Sam, 2026-12-09; canvas "Under $10: Garage sale"): a sunny Saturday morning. Sky, lawn,
 * a concrete driveway, a cream garage, white pickets, and primary-coloured dot stickers on everything.
 */
export const YARD = {
  sky: '#8fd3ff',
  skyLight: '#bfe6ff',
  cloud: '#ffffff',
  cloudShade: '#dff1ff',
  lawn: '#5fb43f',
  lawnLight: '#6cc84a',
  concrete: '#c9c5bb',
  joint: '#a8a397',
  siding: '#f2e8d2',
  sidingShade: '#d8ccb0',
  fence: '#b98a52',
  fenceDark: '#8a6232',
  red: '#d62828',
  yellow: '#ffd60a',
  blue: '#1f6fd1',
  green: '#6cbf4a',
  pink: '#ff5fa2',
  orange: '#ff8a1f',
  ink: '#1d1b16',
  kraft: '#c89a62',
  kraftDark: '#a87a44',
};
export const YARD_HEX = {
  sky: 0x8fd3ff,
  lawn: 0x5fb43f,
  concrete: 0xc9c5bb,
  siding: 0xf2e8d2,
  fence: 0xb98a52,
  red: 0xd62828,
  yellow: 0xffd60a,
  blue: 0x1f6fd1,
  green: 0x6cbf4a,
  pink: 0xff5fa2,
  orange: 0xff8a1f,
  ink: 0x1d1b16,
  kraft: 0xc89a62,
  white: 0xf6f4ee,
};
/** The dot stickers' colours, in turn. */
export const STICKERS = [YARD.orange, YARD.yellow, '#7ae35a', YARD.pink, '#7cc6f0'];

/** Where things are, room-local (see rooms/underTen.ts). */
export const GARAGE = {
  /** The garage's front, its half-width, its door's half-width and height. */
  z: 23.6,
  half: 4.2,
  doorHalf: 3.3,
  doorH: 2.6,
  /** Its flat roof (the eave). */
  roofY: 3.3,
  /** The driveway's half-width. */
  drive: 2.6,
  /** The pedestal's box, on the driveway. */
  ped: [0, 20.7] as [number, number],
  /** The fence along the side walls. */
  fenceH: 1.8,
};

const wrap = (t: THREE.CanvasTexture) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** Chunky pixel clouds on sky, for the ceiling and the walls above the fence. One tile = 10 m. */
export function skyTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(64, 64, (g) => {
      px(g, YARD.sky, 0, 0, 64, 64);
      const cloud = (x: number, y: number, w: number) => {
        px(g, YARD.cloudShade, x, y + 3, w, 4);
        px(g, YARD.cloud, x + 1, y, w - 2, 5);
        px(g, YARD.cloud, x + Math.round(w * 0.2), y - 3, Math.round(w * 0.35), 4);
        px(g, YARD.cloud, x + Math.round(w * 0.5), y - 2, Math.round(w * 0.3), 3);
      };
      cloud(4, 10, 18);
      cloud(36, 26, 22);
      cloud(14, 46, 14);
      cloud(48, 52, 12);
    }),
  );
}
export const SKY_TILE: [number, number] = [10, 10];

/** The wooden privacy fence: boards with a gap between, two rails. One tile = 1.2 m wide, the fence's full height. */
export function fenceTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(24, 36, (g) => {
      px(g, YARD.fence, 0, 0, 24, 36);
      for (let x = 0; x < 24; x += 6) {
        px(g, YARD.fenceDark, x + 5, 0, 1, 36);
        px(g, '#c9995e', x + 1, 0, 1, 36);
        px(g, '#a77a44', x + 2 + ((x * 3) % 3), 6 + ((x * 7) % 20), 1, 3);
      }
      px(g, YARD.fenceDark, 0, 0, 24, 1);
    }),
  );
}
export const FENCE_TILE: [number, number] = [1.2, GARAGE.fenceH];

/** Mown lawn: light and dark stripes, a few daisies and dandelions. One tile = 3 m. */
export function lawnTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(48, 48, (g) => {
      for (let x = 0; x < 48; x += 12) {
        px(g, YARD.lawn, x, 0, 6, 48);
        px(g, YARD.lawnLight, x + 6, 0, 6, 48);
      }
      for (let i = 0; i < 40; i++) px(g, i % 2 ? '#56a438' : '#74d052', (i * 17) % 48, (i * 29) % 48, 1, 2);
      [
        [7, 9, '#ffffff'],
        [30, 21, YARD.yellow],
        [19, 38, '#ffffff'],
        [42, 5, '#ffffff'],
        [40, 40, YARD.yellow],
      ].forEach(([x, y, c]) => {
        px(g, c as string, (x as number) - 1, y as number, 3, 1);
        px(g, c as string, x as number, (y as number) - 1, 1, 3);
        px(g, YARD.yellow, x as number, y as number, 1, 1);
      });
    }),
  );
}
export const LAWN_TILE = 3;

/** Driveway concrete: one slab per tile, its joints along two edges, a few speckles. One tile = 2.6 m. */
export function concreteTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(32, 32, (g) => {
      px(g, YARD.concrete, 0, 0, 32, 32);
      for (let i = 0; i < 50; i++) px(g, i % 3 ? '#bfbbb0' : '#d4d0c6', (i * 13) % 32, (i * 23) % 32, 1, 1);
      px(g, YARD.joint, 0, 0, 32, 1);
      px(g, YARD.joint, 0, 0, 1, 32);
    }),
  );
}
export const CONCRETE_TILE = 2.6;

/** Chalk drawings on the driveway: a hopscotch, a sun and some squiggles (transparent). */
export function chalkTex(kind: 'hopscotch' | 'sun' | 'squiggle'): THREE.CanvasTexture {
  return canvasTexture(64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    g.lineWidth = 2;
    if (kind === 'hopscotch') {
      g.strokeStyle = '#ffffff';
      [
        [24, 52],
        [24, 40],
        [16, 28],
        [32, 28],
        [24, 16],
        [24, 4],
      ].forEach(([x, y], i) => {
        g.strokeRect(x, y, 16, 12);
        g.fillStyle = ['#ffffff', '#ffe08a', '#ffb3d1', '#b3e0ff', '#ffffff', '#c8f5a8'][i];
        g.font = 'bold 9px monospace';
        g.fillText(String(i + 1), x + 5, y + 9);
      });
    } else if (kind === 'sun') {
      g.strokeStyle = '#ffe14d';
      g.beginPath();
      g.arc(32, 32, 12, 0, Math.PI * 2);
      g.stroke();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        g.beginPath();
        g.moveTo(32 + Math.cos(a) * 16, 32 + Math.sin(a) * 16);
        g.lineTo(32 + Math.cos(a) * 26, 32 + Math.sin(a) * 26);
        g.stroke();
      }
      px(g, '#ffe14d', 27, 28, 2, 2);
      px(g, '#ffe14d', 35, 28, 2, 2);
      g.beginPath();
      g.arc(32, 34, 5, 0.2, Math.PI - 0.2);
      g.stroke();
    } else {
      ['#ff9ad0', '#9fdcff', '#c8f5a8'].forEach((c, k) => {
        g.strokeStyle = c;
        g.beginPath();
        for (let x = 4; x < 60; x += 2) g.lineTo(x, 14 + k * 18 + Math.sin(x * 0.3 + k) * 5);
        g.stroke();
      });
    }
  });
}

/** An oil stain (transparent). */
export function oilTex(): THREE.CanvasTexture {
  return canvasTexture(32, 32, (g) => {
    g.clearRect(0, 0, 32, 32);
    g.fillStyle = 'rgba(60,55,48,0.5)';
    g.beginPath();
    g.ellipse(16, 16, 13, 9, 0.3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(40,36,32,0.4)';
    g.beginPath();
    g.ellipse(14, 17, 7, 5, 0.3, 0, Math.PI * 2);
    g.fill();
  });
}

/** Cream lap siding for the garage and the house. One tile = 1 m. */
export function sidingTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(16, 16, (g) => {
      px(g, YARD.siding, 0, 0, 16, 16);
      for (let y = 0; y < 16; y += 4) px(g, YARD.sidingShade, 0, y + 3, 16, 1);
    }),
  );
}

/** Pegboard, with outlines of tools hung on it (and the tools that are home). */
export function pegboardTex(): THREE.CanvasTexture {
  return canvasTexture(96, 48, (g) => {
    px(g, '#9a8466', 0, 0, 96, 48);
    for (let y = 2; y < 48; y += 4) for (let x = 2; x < 96; x += 4) px(g, '#5e4e3a', x, y, 1, 1);
    // a hammer, a saw, a wrench, a screwdriver: some home, some only outlines
    const ol = (x: number, y: number, w: number, h: number, home: boolean, c: string) => {
      if (home) px(g, c, x, y, w, h);
      else {
        g.strokeStyle = '#2a241c';
        g.lineWidth = 1;
        g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      }
    };
    ol(8, 8, 4, 22, true, '#8a5a2a');
    ol(4, 6, 12, 5, true, '#6b7a8a');
    ol(24, 10, 26, 8, false, '');
    ol(56, 8, 4, 24, true, '#d62828');
    ol(66, 8, 4, 20, false, '');
    ol(78, 12, 10, 6, true, '#6b7a8a');
    ol(80, 18, 4, 16, true, '#6b7a8a');
  });
}

/** The garage's roll-up door, rolled up: what shows of it in the header. */
export function rollupTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(16, 16, (g) => {
      px(g, '#f2efe6', 0, 0, 16, 16);
      px(g, '#c4bdae', 0, 7, 16, 2);
      px(g, '#c4bdae', 0, 15, 16, 1);
    }),
  );
}

/** A round dot sticker with a price (or anything) hand-written on it (transparent round the circle). */
const stickerCache = new Map<string, THREE.CanvasTexture>();
export function stickerTex(text: string, bg: string): THREE.CanvasTexture {
  const key = `${bg}|${text}`;
  const hit = stickerCache.get(key);
  if (hit) return hit;
  const t = canvasTexture(64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    g.fillStyle = bg;
    g.beginPath();
    g.arc(32, 32, 30, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = YARD.ink;
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = YARD.ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const words = text.split(' ');
    const lines: string[] = [];
    words.forEach((w) => {
      const last = lines[lines.length - 1];
      if (last && (last + ' ' + w).length <= 7) lines[lines.length - 1] = last + ' ' + w;
      else lines.push(w);
    });
    const size = lines.length > 2 ? 11 : lines.length > 1 ? 14 : text.length > 4 ? 15 : 20;
    g.font = `bold ${size}px "Comic Sans MS", "Marker Felt", sans-serif`;
    lines.forEach((ln, i) => g.fillText(ln, 32, 33 + (i - (lines.length - 1) / 2) * (size + 1)));
  });
  stickerCache.set(key, t);
  return t;
}

/** A hand-lettered sign: marker on white card (or on cardboard), slightly wonky. */
export function handSignTex(lines: string[], bg = '#ffffff', fg = YARD.red, w = 256, h = 112): THREE.CanvasTexture {
  return canvasTexture(w, h, (g) => {
    px(g, bg, 0, 0, w, h);
    g.strokeStyle = YARD.ink;
    g.lineWidth = 4;
    g.strokeRect(2, 2, w - 4, h - 4);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = Math.floor((h * 0.8) / lines.length);
    g.font = `bold ${size}px "Comic Sans MS", "Marker Felt", sans-serif`;
    while (size > 10 && lines.some((l) => g.measureText(l).width > w - 20)) g.font = `bold ${(size -= 2)}px "Comic Sans MS", "Marker Felt", sans-serif`;
    lines.forEach((l, i) => {
      g.save();
      g.translate(w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.05);
      g.rotate(i % 2 ? 0.03 : -0.04);
      g.fillText(l, 0, 0);
      g.restore();
    });
  });
}

/**
 * The inside of the entry wall: the street. The road, two neighbours' houses, a telephone pole with a flyer, sky.
 * Sized w x h metres, with the gate's opening (openW x openH, centred at the bottom) left clear.
 */
export function streetWallTex(w: number, h: number, openW: number, openH: number): THREE.CanvasTexture {
  const S = 24; // pixels per metre
  const W = Math.round(w * S);
  const H = Math.round(h * S);
  return canvasTexture(W, H, (g) => {
    const y = (m: number) => H - m * S;
    const x = (m: number) => W / 2 + m * S;
    px(g, YARD.sky, 0, 0, W, H);
    // clouds
    [
      [-7, 4.2, 3],
      [3, 4.5, 4],
      [8, 3.9, 2.5],
    ].forEach(([cx, cy, cw]) => {
      px(g, YARD.cloud, x(cx), y(cy), cw * S, 0.4 * S);
      px(g, YARD.cloud, x(cx + cw * 0.2), y(cy + 0.3), cw * 0.4 * S, 0.35 * S);
      px(g, YARD.cloudShade, x(cx), y(cy - 0.12), cw * S, 0.12 * S);
    });
    // across the road: two houses with lawns and a tree
    const house = (cx: number, wide: number, wall: string, roof: string, door: string) => {
      const top = 2.9;
      px(g, wall, x(cx - wide / 2), y(top), wide * S, (top - 1.2) * S);
      g.fillStyle = roof;
      g.beginPath();
      g.moveTo(x(cx - wide / 2 - 0.2), y(top));
      g.lineTo(x(cx), y(top + 1.0));
      g.lineTo(x(cx + wide / 2 + 0.2), y(top));
      g.fill();
      px(g, door, x(cx + wide * 0.18), y(2.1), 0.4 * S, 0.9 * S);
      px(g, '#ffffff', x(cx - wide * 0.32), y(2.4), 0.7 * S, 0.5 * S);
      px(g, '#9fd8ff', x(cx - wide * 0.32) + 2, y(2.4) + 2, 0.7 * S - 4, 0.5 * S - 4);
    };
    px(g, '#4fa63a', 0, y(1.3), W, 0.1 * S);
    house(-6.5, 3.4, '#f6c8a8', '#a8463a', YARD.blue);
    house(5.5, 3.8, '#b8dcc8', '#4a5a6a', YARD.red);
    g.fillStyle = '#3f8f2f';
    g.beginPath();
    g.arc(x(0.8), y(2.9), 0.9 * S, 0, Math.PI * 2);
    g.fill();
    px(g, '#6b4a2a', x(0.7), y(2.2), 0.2 * S, 1.0 * S);
    // the road and its centre line, the kerb
    px(g, '#6b6458', 0, y(1.2), W, 0.5 * S);
    for (let m = -w / 2; m < w / 2; m += 1.2) px(g, YARD.yellow, x(m), y(0.97), 0.6 * S, 0.05 * S);
    px(g, '#a8a397', 0, y(0.7), W, 0.08 * S);
    // a telephone pole with a flyer
    px(g, '#7a5a2e', x(-3.2), y(4.6), 0.16 * S, 4.6 * S);
    px(g, '#7a5a2e', x(-3.8), y(4.3), 1.3 * S, 0.1 * S);
    px(g, '#ffffff', x(-3.3), y(1.9), 0.36 * S, 0.46 * S);
    g.fillStyle = YARD.red;
    g.font = `bold ${Math.round(0.1 * S)}px sans-serif`;
    g.fillText('GARAGE', x(-3.28), y(1.75));
    g.fillText('SALE', x(-3.28), y(1.62));
    g.fillText('SAT →', x(-3.28), y(1.5));
    // the gate's opening: clear (the gate and its arbor are built in front)
    g.clearRect(x(-openW / 2), y(openH), openW * S, openH * S);
  });
}

/** The price tag's readout: what a game's string tag says when you pick it up. */
export interface PriceTag {
  title: string;
  price: string;
  members: string;
  most: string;
  shelf: string;
  note: string;
}

/** A manila string tag, hand-written: title, price, and everyone's numbers. */
export function drawPriceTag(g: CanvasRenderingContext2D, w: number, h: number, p: PriceTag) {
  const u = w / 100;
  g.clearRect(0, 0, w, h);
  // the tag: a notched rectangle with a reinforced hole
  g.fillStyle = '#fff2c8';
  g.beginPath();
  g.moveTo(14 * u, 2 * u);
  g.lineTo(w - 3 * u, 2 * u);
  g.lineTo(w - 3 * u, h - 3 * u);
  g.lineTo(14 * u, h - 3 * u);
  g.lineTo(3 * u, h / 2);
  g.closePath();
  g.fill();
  g.strokeStyle = YARD.ink;
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = '#e8c870';
  g.beginPath();
  g.arc(11 * u, h / 2, 4 * u, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fdf6e3';
  g.beginPath();
  g.arc(11 * u, h / 2, 2 * u, 0, Math.PI * 2);
  g.fill();
  const hand = (s: number, bold = true) => `${bold ? 'bold ' : ''}${s * u}px "Comic Sans MS", "Marker Felt", sans-serif`;
  const L = 22 * u;
  const R = w - 7 * u;
  // the title, wrapped, in red marker
  g.fillStyle = YARD.red;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.font = hand(7);
  const lines: string[] = [''];
  p.title.split(/\s+/).forEach((wd) => {
    const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${wd}` : wd;
    if (g.measureText(t).width > R - L && lines[lines.length - 1]) lines.push(wd);
    else lines[lines.length - 1] = t;
  });
  let y = 14 * u;
  lines.slice(0, 2).forEach((ln) => {
    g.fillText(ln, L, y);
    y += 8 * u;
  });
  // the price, in a dot sticker
  g.fillStyle = YARD.orange;
  g.beginPath();
  g.arc(R - 9 * u, y + 3 * u, 9 * u, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = YARD.ink;
  g.stroke();
  g.fillStyle = YARD.ink;
  g.textAlign = 'center';
  g.font = hand(4.6);
  g.fillText(p.price, R - 9 * u, y + 4.6 * u);
  g.textAlign = 'left';
  g.font = hand(3.4, false);
  g.fillText('list price', L, y + 4 * u);
  y += 17 * u;
  g.fillStyle = YARD.ink;
  g.fillRect(L, y - 5 * u, R - L, 0.6 * u);
  const row = (k: string, v: string) => {
    g.font = hand(3.4, false);
    g.fillStyle = '#5a5448';
    g.fillText(k, L, y);
    y += 5.6 * u;
    g.font = hand(5);
    g.fillStyle = YARD.ink;
    g.fillText(v, L, y);
    y += 8 * u;
  };
  row('Other members who own it', p.members);
  row('Did most of them play it?', p.most);
  row('On the Great Library shelves', p.shelf);
  // the note, wrapped
  g.font = hand(3.6, false);
  g.fillStyle = '#5a5448';
  const words = p.note.split(' ');
  let ln = '';
  words.forEach((wd) => {
    const t = ln ? `${ln} ${wd}` : wd;
    if (g.measureText(t).width > R - L) {
      g.fillText(ln, L, y);
      y += 5 * u;
      ln = wd;
    } else ln = t;
  });
  if (ln) g.fillText(ln, L, y);
}

/** The front from the Rotunda: sky over a clipped hedge with roses in it (the real pickets stand in front). */
export function gardenFrontTex(w: number, h: number): THREE.CanvasTexture {
  const S = 24;
  const W = Math.round(w * S);
  const H = Math.round(h * S);
  return canvasTexture(W, H, (g) => {
    const y = (m: number) => H - m * S;
    px(g, YARD.sky, 0, 0, W, H);
    [
      [0.1, 4.3, 2.6],
      [0.55, 3.6, 3.2],
      [0.82, 4.5, 1.8],
    ].forEach(([u, cy, cw]) => {
      px(g, YARD.cloud, u * W, y(cy), cw * S, 0.4 * S);
      px(g, YARD.cloud, u * W + cw * 0.2 * S, y(cy + 0.3), cw * 0.4 * S, 0.35 * S);
      px(g, YARD.cloudShade, u * W, y(cy - 0.12), cw * S, 0.12 * S);
    });
    // the hedge: a clipped green band with a bumpy top, roses dotted in it
    px(g, '#3f8f2f', 0, y(1.7), W, 1.7 * S);
    for (let x = 0; x < W; x += 10) px(g, '#4fa63a', x, y(1.78 + ((x * 7) % 5) * 0.02), 8, 4);
    for (let i = 0; i < W / 9; i++) px(g, i % 3 ? '#56a438' : '#2f7a22', (i * 37) % W, y(0.2 + ((i * 13) % 14) * 0.1), 2, 2);
    for (let i = 0; i < W / 40; i++) {
      const rx = (i * 53) % W;
      const ry = y(0.9 + ((i * 7) % 7) * 0.1);
      px(g, i % 2 ? YARD.pink : YARD.red, rx, ry, 4, 4);
      px(g, '#ffd6e6', rx + 1, ry + 1, 1, 1);
    }
  });
}
