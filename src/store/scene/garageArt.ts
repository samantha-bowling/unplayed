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
  /** The garage (Sam's garage-garage): its front wall, its walls' half-width, its door's half-width and height. */
  z: 21.25,
  half: 4.1,
  doorHalf: 2.58,
  doorH: 2.16,
  /** Its eaves, and its ridge. */
  roofY: 3.3,
  ridge: 4.78,
  /** The driveway's half-width. */
  drive: 2.6,
  /** The pedestal's box, on the driveway. */
  ped: [0, 19.9] as [number, number],
  /** The fence along the side walls. */
  fenceH: 1.8,
};

const wrap = (t: THREE.CanvasTexture) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** The sky, bottom (y 0) to top (the ceiling at 5 m): pale and hazy down by the fences, a deeper blue overhead. */
const SKY_STOPS: Array<[number, string]> = [
  [0, '#e2f1f7'],
  [1.8, '#cbe7f6'],
  [3.2, '#9dd1f2'],
  [5.0, '#6cb4e8'],
];
/** The ceiling's colour: the top of the walls' sky, so the two meet without a line. */
export const SKY_ZENITH = 0x6cb4e8;
/** Fills `g` with the sky: canvas row 0 is `top` metres up, `S` pixels a metre. */
function paintSky(g: CanvasRenderingContext2D, W: number, H: number, S: number, top: number) {
  const gr = g.createLinearGradient(0, 0, 0, H);
  SKY_STOPS.forEach(([m, c]) => gr.addColorStop(Math.max(0, Math.min(1, (top - m) / (H / S))), c));
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
}
/** A small seeded random, so the same cloud comes out the same every time. */
const seeded = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
};
/**
 * One fair-weather cloud, the same drawing everywhere (the painted ones low on the walls, the ones drifting overhead):
 * a flat grey-blue base, puffs piled up on it, lit white from above. Centred on (cx, base), `w` pixels wide.
 */
export function drawCloud(g: CanvasRenderingContext2D, cx: number, base: number, w: number, seed: number) {
  const r = seeded(seed);
  const puffs: Array<[number, number, number]> = [];
  const n = 5 + Math.floor(r() * 3);
  for (let k = 0; k < n; k++) {
    const u = (k + 0.5) / n - 0.5;
    // bigger in the middle, smaller at the ends
    const rad = w * (0.13 + 0.12 * (1 - Math.abs(u) * 2) + r() * 0.05);
    puffs.push([cx + u * w * 0.82, base - rad * (0.55 + r() * 0.35), rad]);
  }
  const blob = (dy: number, grow: number) => {
    g.beginPath();
    puffs.forEach(([x, y, rad]) => {
      g.moveTo(x + rad + grow, y + dy);
      g.arc(x, y + dy, rad + grow, 0, Math.PI * 2);
    });
    g.fill();
  };
  g.save();
  // nothing below the flat base
  g.beginPath();
  g.rect(cx - w, base - w, w * 2, w);
  g.clip();
  g.fillStyle = '#c9dbe8';
  blob(0, 0);
  g.fillStyle = '#eef5fa';
  blob(-w * 0.03, -w * 0.01);
  g.fillStyle = '#ffffff';
  blob(-w * 0.06, -w * 0.035);
  g.restore();
}
/** The walls above the fence: the sky, and a few far-off clouds low down. One tile = 10 m wide, the walls' full 5 m. */
export function skyTex(): THREE.CanvasTexture {
  const S = 24;
  return wrap(
    canvasTexture(10 * S, 5 * S, (g, W, H) => {
      paintSky(g, W, H, S, 5);
      // low, small and far: they sit just over the fence and the shrubs, and wrap round the tile's edge
      (
        [
          [0.12, 2.45, 1.6, 3],
          [0.47, 2.75, 1.1, 8],
          [0.74, 2.35, 2.0, 13],
        ] as Array<[number, number, number, number]>
      ).forEach(([u, m, wm, seed]) => [-W, 0, W].forEach((dx) => drawCloud(g, u * W + dx, H - m * S, wm * S, seed)));
    }),
  );
}
export const SKY_TILE: [number, number] = [10, 5];
/** A cloud on its own (see-through round it), for the ones drifting overhead. */
export function cloudTex(seed: number): THREE.CanvasTexture {
  const t = canvasTexture(96, 48, (g, W, H) => drawCloud(g, W / 2, H - 4, W * 0.8, seed));
  t.magFilter = THREE.LinearFilter;
  return t;
}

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
    // the same sky as the walls, and the same clouds
    paintSky(g, W, H, S, h);
    (
      [
        [-3.4, 2.7, 1.7, 21],
        [2.6, 2.4, 1.3, 5],
      ] as Array<[number, number, number, number]>
    ).forEach(([cx, m, wm, seed]) => drawCloud(g, x(cx), y(m), wm * S, seed));
    // across the road, softened by the distance (mixed towards the sky's haze): a line of trees, two houses in front
    const haze = (hex: string, k = 0.32) => '#' + new THREE.Color(hex).lerp(new THREE.Color('#d6ecf6'), k).getHexString();
    const r = seeded(7);
    g.fillStyle = haze('#3f7f34', 0.42);
    g.beginPath();
    g.moveTo(0, y(1.0));
    for (let m = -w / 2; m <= w / 2 + 0.3; m += 0.3) g.lineTo(x(m), y(1.9 + Math.sin(m * 1.7) * 0.18 + r() * 0.22));
    g.lineTo(W, y(1.0));
    g.fill();
    const house = (cx: number, wide: number, top: number, wall: string, roof: string, door: string) => {
      const base = 0.95;
      px(g, haze(wall), x(cx - wide / 2), y(top), wide * S, (top - base) * S);
      g.fillStyle = haze(roof);
      g.beginPath();
      g.moveTo(x(cx - wide / 2 - 0.15), y(top));
      g.lineTo(x(cx), y(top + wide * 0.26));
      g.lineTo(x(cx + wide / 2 + 0.15), y(top));
      g.fill();
      px(g, haze(door), x(cx + wide * 0.2), y(base + 0.6), 0.28 * S, 0.6 * S);
      px(g, haze('#ffffff'), x(cx - wide * 0.34), y(top - 0.3), 0.55 * S, 0.4 * S);
      px(g, haze('#9fd8ff'), x(cx - wide * 0.34) + 2, y(top - 0.3) + 2, 0.55 * S - 4, 0.4 * S - 4);
    };
    house(-3.6, 2.6, 2.2, '#f6c8a8', '#a8463a', YARD.blue);
    house(3.4, 2.9, 2.25, '#b8dcc8', '#4a5a6a', YARD.red);
    // their lawns and a hedge along the far kerb, nearer so less hazy
    px(g, haze('#5fb43f', 0.2), 0, y(1.0), W, 0.1 * S);
    for (let m = -w / 2; m < w / 2; m += 0.25) px(g, haze('#3f8f2f', 0.15), x(m), y(0.98 + ((m * 7) % 3) * 0.02), 0.27 * S, 0.12 * S);
    // the road, and the pavement this side of it; the pickets stand in front
    px(g, '#7a7468', 0, y(0.86), W, 0.36 * S);
    for (let m = -w / 2; m < w / 2; m += 1.2) px(g, '#e8c84a', x(m), y(0.69), 0.6 * S, 0.04 * S);
    px(g, '#a8a397', 0, y(0.5), W, 0.06 * S);
    px(g, '#c9c5bb', 0, y(0.44), W, 0.44 * S);
    // a telephone pole on the near kerb with the flyer
    px(g, '#7a5a2e', x(-3.2), y(4.4), 0.16 * S, 4.4 * S);
    px(g, '#7a5a2e', x(-3.8), y(4.1), 1.3 * S, 0.1 * S);
    px(g, '#ffffff', x(-3.3), y(1.9), 0.36 * S, 0.46 * S);
    g.fillStyle = YARD.red;
    g.font = `bold ${Math.round(0.1 * S)}px sans-serif`;
    g.fillText('GARAGE', x(-3.28), y(1.75));
    g.fillText('SALE', x(-3.28), y(1.62));
    g.fillText('SAT →', x(-3.28), y(1.5));
    // the privacy fence turns the corner at each end, then steps down to the pickets: a post at the step
    const fw = 0.9;
    [-1, 1].forEach((sd) => {
      const x0 = sd < 0 ? 0 : W - fw * S;
      px(g, YARD.fence, x0, y(GARAGE.fenceH), fw * S, GARAGE.fenceH * S);
      for (let m = 0; m < fw; m += 0.25) {
        px(g, YARD.fenceDark, x0 + m * S + 5, y(GARAGE.fenceH), 1, GARAGE.fenceH * S);
        px(g, '#c9995e', x0 + m * S + 1, y(GARAGE.fenceH), 1, GARAGE.fenceH * S);
      }
      px(g, YARD.fenceDark, x0, y(GARAGE.fenceH), fw * S, 2);
      px(g, YARD.fenceDark, sd < 0 ? x0 + fw * S - 4 : x0, y(GARAGE.fenceH + 0.08), 4, (GARAGE.fenceH + 0.08) * S);
    });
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
    paintSky(g, W, H, S, h);
    (
      [
        [0.16, 3.4, 1.8, 2],
        [0.58, 3.0, 2.3, 11],
        [0.86, 3.6, 1.4, 17],
      ] as Array<[number, number, number, number]>
    ).forEach(([u, m, wm, seed]) => drawCloud(g, u * W, y(m), wm * S, seed));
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
