import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';

/**
 * The garage sale's look (Sam, 2026-12-09; canvas "Under $10: Garage sale"): a sunny Saturday morning. Sky, lawn,
 * a concrete driveway, a cream garage, white pickets, and primary-colored dot stickers on everything.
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
/** The dot stickers' colors, in turn. */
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
  ped: [0, 18.6] as [number, number],
  /** The fence along the side walls. */
  fenceH: 1.8,
};

const wrap = (t: THREE.CanvasTexture) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

/**
 * The light in the yard: early on a Saturday, the sun just over the left-hand fence (Sam's pick, 2026-12-22, over late
 * morning and golden hour).
 */
export const LOOK: {
  sky: Array<[number, string]>;
  /** Where the sun is from the middle of the yard, room-local. */
  sun: [number, number, number];
  /** What direct sun does to the ground and the leaves. */
  lit: [number, number, number];
  /** The shadows' color, and how dark they are. */
  shade: number;
  strength: number;
  /** How far the house lights go down, and what they, the ceiling light and the haze turn to. */
  dim: number;
  house: number;
  wash: number;
  haze: number;
  cloud: number;
} = {
  sky: [
    [0, '#f6dcb4'],
    [1.6, '#f3d9b8'],
    [2.8, '#cfd8d4'],
    [5, '#86b4d2'],
  ],
  sun: [0.86, 0.42, -0.3],
  lit: [1.7, 1.5, 1.12],
  shade: 0x1c2a3c,
  strength: 0.55,
  dim: 0.26,
  house: 0xffdcae,
  wash: 0xffc27a,
  haze: 0xf3d9b8,
  cloud: 0xffe9d2,
};
/** The walls' sky, bottom (y 0) to top (the ceiling at 5 m): warm and hazy down by the fences, blue overhead. */
const SKY_STOPS = LOOK.sky;
/** The ceiling's color: the top of the walls' sky, so the two meet without a line. */
export const SKY_ZENITH = new THREE.Color(LOOK.sky[3][1]).getHex();
/** Fills `g` with the sky: canvas row 0 is `top` meters up, `S` pixels a meter. */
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
 * One fair-weather cloud, the same drawing everywhere (the garden front's):
 * a flat gray-blue base, puffs piled up on it, lit white from above. Centered on (cx, base), `w` pixels wide.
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
/** The walls above the fence: just the sky (Sam: no clouds on the walls; the privacy trees stand in front). One tile = 10 m wide, the walls' full 5 m. */
export function skyTex(): THREE.CanvasTexture {
  const S = 24;
  return wrap(canvasTexture(10 * S, 5 * S, (g, W, H) => paintSky(g, W, H, S, 5)));
}
export const SKY_TILE: [number, number] = [10, 5];
/**
 * The wooden privacy fence: weathered cedar boards, no two the same brown, dog-eared at the top, grain and knots,
 * nails along two rails, damp at the foot. One tile = 1.2 m wide, the fence's full height.
 */
export function fenceTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(72, 108, (g, W, H) => {
      const r = seeded(91);
      const BOARDS = ['#a97c48', '#9d7140', '#b48650', '#94693a', '#a5794a', '#8c6741'];
      const bw = W / 8;
      for (let i = 0; i < 8; i++) {
        const x = i * bw;
        px(g, BOARDS[(i * 5) % 6], x, 0, bw, H);
        for (let k = 0; k < 26; k++) px(g, r() < 0.55 ? 'rgba(70,44,18,0.28)' : 'rgba(226,186,130,0.2)', x + 1 + Math.floor(r() * (bw - 2)), Math.floor(r() * H), 1, 6 + Math.floor(r() * 34));
        for (let k = 0; k < 2; k++) {
          const [kx, ky] = [x + 2 + Math.floor(r() * (bw - 5)), 14 + Math.floor(r() * (H - 34))];
          px(g, '#7a5228', kx - 1, ky, 4, 3);
          px(g, '#54361a', kx, ky + 1, 2, 1);
        }
        // the gap to the next board, its lit edge, its nails
        px(g, '#4a3018', x + bw - 1, 0, 1, H);
        px(g, '#c79a62', x, 0, 1, H);
        [18, 84].forEach((y) => [2, bw - 4].forEach((n) => px(g, '#5c564e', x + n, y, 1, 1)));
        // weathered gray at the top, damp and moss at the foot
        for (let k = 0; k < 16; k++) px(g, 'rgba(150,140,124,0.4)', x + Math.floor(r() * (bw - 1)), Math.floor(r() * r() * 26), 1, 3);
        for (let k = 0; k < 22; k++) px(g, k % 3 ? 'rgba(52,36,18,0.4)' : 'rgba(74,92,44,0.45)', x + Math.floor(r() * (bw - 1)), H - 1 - Math.floor(r() * r() * 20), 1, 2);
      }
      px(g, '#4a3018', 0, 0, W, 1);
    }),
  );
}
export const FENCE_TILE: [number, number] = [1.2, GARAGE.fenceH];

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
  const t = canvasTexture(128, 128, (g) => {
    g.scale(2, 2);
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
    let size = lines.length > 2 ? 11 : lines.length > 1 ? 14 : text.length > 4 ? 15 : 20;
    // the longest line stays inside the circle
    do g.font = `bold ${size}px "Comic Sans MS", "Marker Felt", sans-serif`;
    while (Math.max(...lines.map((ln) => g.measureText(ln).width)) > 52 && --size > 6);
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
 * The inside of the entry wall: the street. The road, two neighbors' houses, a telephone pole with a flyer, sky.
 * Sized w x h meters, with the gate's opening (openW x openH, centered at the bottom) left clear.
 */
/** The flyer's lettering, 4 by 6, a row of bits at a time ('>' is an arrow). */
const FLYER_LETTERS: Record<string, number[]> = {
  A: [0b0110, 0b1001, 0b1001, 0b1111, 0b1001, 0b1001],
  E: [0b1111, 0b1000, 0b1110, 0b1000, 0b1000, 0b1111],
  G: [0b0111, 0b1000, 0b1011, 0b1001, 0b1001, 0b0111],
  L: [0b1000, 0b1000, 0b1000, 0b1000, 0b1000, 0b1111],
  R: [0b1110, 0b1001, 0b1001, 0b1110, 0b1010, 0b1001],
  S: [0b0111, 0b1000, 0b0110, 0b0001, 0b0001, 0b1110],
  T: [0b1110, 0b0100, 0b0100, 0b0100, 0b0100, 0b0100],
  '>': [0b0000, 0b0010, 0b1111, 0b1111, 0b0010, 0b0000],
};
export function streetWallTex(w: number, h: number, openW: number, openH: number): THREE.CanvasTexture {
  const S = 48; // pixels per meter
  const W = Math.round(w * S);
  const H = Math.round(h * S);
  return canvasTexture(W, H, (g) => {
    const y = (m: number) => H - m * S;
    const x = (m: number) => W / 2 + m * S;
    // the same sky as the walls (no clouds on the walls)
    paintSky(g, W, H, S, h);
    // across the road, softened by the morning haze: trees, two houses in front of them with the sun on their left
    const haze = (hex: string, k = 0.3) => '#' + new THREE.Color(hex).lerp(new THREE.Color('#f0dcbc'), k).getHexString();
    const r = seeded(7);
    const speck = (cols: string[], n: number, at: () => [number, number], sz = 2) => {
      for (let i = 0; i < n; i++) {
        const [mx, my] = at();
        px(g, cols[Math.floor(r() * cols.length)], Math.round(x(mx)), Math.round(y(my)), sz + Math.floor(r() * 2), sz);
      }
    };
    const crowns: Array<[number, number, number, number]> = [];
    for (let m = -w / 2 + 0.9; m < w / 2 - 0.85; m += 0.7 + r() * 0.35) {
      // lower toward the corners, down behind the side fences, so the trees don't stop dead where the wall does
      const end = Math.min(1, (w / 2 - Math.abs(m) - 0.4) / 1.5);
      crowns.push([m, 1.3 + end * (0.25 + r() * 0.45), 0.5 + end * (0.1 + r() * 0.35), 0.45 + end * (0.1 + r() * 0.3)]);
    }
    crowns.forEach(([cx, cy, rx, ry], i) => {
      const [dk, md, lt] = i % 3 ? ['#4a6b3c', '#5e8048', '#8fa45c'] : ['#5a6a38', '#74823f', '#a8a558'];
      g.fillStyle = haze(dk, 0.42);
      g.beginPath();
      g.ellipse(x(cx), y(cy), rx * S, ry * S, 0, 0, Math.PI * 2);
      g.fill();
      px(g, haze(dk, 0.42), x(cx - rx * 0.8), y(cy), rx * 1.6 * S, (cy - 0.9) * S);
      speck([haze(md, 0.4), haze(md, 0.4), haze(dk, 0.38)], 90, () => {
        const q = r() * 6.3;
        const d = Math.sqrt(r());
        return [cx + Math.cos(q) * d * rx, cy + Math.sin(q) * d * ry];
      });
      // the side the sun's on
      speck([haze(lt, 0.36)], 40, () => {
        const q = 1.6 + r() * 1.9;
        const d = 0.6 + r() * 0.4;
        return [cx + Math.cos(q) * d * rx, cy + Math.sin(q) * d * ry];
      });
    });
    const house = (cx: number, wide: number, top: number, wall: string, roof: string, door: string) => {
      const base = 0.95;
      const x0 = cx - wide / 2;
      // clapboard, a corner board each end
      px(g, haze(wall), x(x0), y(top), wide * S, (top - base) * S);
      for (let m = base; m < top; m += 0.085) px(g, haze(wall === '#e9c3a4' ? '#c49a7c' : '#9ab39f'), x(x0), y(m), wide * S, 1);
      [x0, x0 + wide - 0.06].forEach((m) => px(g, haze('#f4ecdc'), x(m), y(top), 0.06 * S, (top - base) * S));
      // the roof: shingles, course by course, a lit ridge and a deep eave; a chimney behind it
      const pk = wide * 0.27;
      px(g, haze('#9a5a48'), x(cx + wide * 0.22), y(top + pk * 0.95), 0.2 * S, pk * 0.6 * S);
      px(g, haze('#6e4034'), x(cx + wide * 0.22) + 0.14 * S, y(top + pk * 0.95), 0.06 * S, pk * 0.6 * S);
      const rows = Math.round(pk * S);
      for (let j = 0; j <= rows; j++) {
        const half = (wide / 2 + 0.16) * (j / rows);
        const c = new THREE.Color(roof).multiplyScalar(j % 5 === 0 ? 0.68 : 1);
        px(g, haze('#' + c.getHexString()), x(cx - half), y(top + pk) + j, 2 * half * S, 1);
        if (j % 5) for (let k = 0; k < half * 5; k++) px(g, haze('#' + new THREE.Color(roof).multiplyScalar(0.8 + r() * 0.5).getHexString()), x(cx - half + r() * half * 2), y(top + pk) + j, 3, 1);
      }
      px(g, haze('#f4ecdc'), x(x0 - 0.16), y(top + 0.02), (wide + 0.32) * S, 3);
      px(g, 'rgba(60,50,60,0.28)', x(x0), y(top) + 2, wide * S, 5);
      // windows: panes with the sky in them, curtains, shutters, a sill
      [-0.34, -0.02].forEach((u) => {
        const wx = x(cx + wide * u);
        const [ww, wh] = [Math.round(0.46 * S), Math.round(0.46 * S)];
        const wy = y(top - 0.26);
        [-0.13 * S, ww + 0.02 * S].forEach((o) => px(g, haze(roof), wx + o, wy - 1, 0.11 * S, wh + 2));
        px(g, haze('#f4ecdc'), wx - 2, wy - 2, ww + 4, wh + 4);
        px(g, haze('#5f7684'), wx, wy, ww, wh);
        px(g, haze('#f2cf96', 0.1), wx, wy, ww, Math.round(wh * 0.3));
        [0, ww - 5].forEach((o) => px(g, haze('#e6dccb'), wx + o, wy, 5, wh));
        px(g, haze('#f4ecdc'), wx + ww / 2 - 1, wy, 2, wh);
        px(g, haze('#f4ecdc'), wx, wy + wh / 2 - 1, ww, 2);
        px(g, haze('#8a8070'), wx - 3, wy + wh + 2, ww + 6, 2);
      });
      // the front door, a step, a porch light still on
      const dx = x(cx + wide * 0.25);
      px(g, haze('#f4ecdc'), dx - 2, y(base + 0.74), 0.34 * S + 4, 0.74 * S);
      px(g, haze(door), dx, y(base + 0.7), 0.34 * S, 0.7 * S);
      px(g, haze('#2a2420', 0.2), dx + 0.27 * S, y(base + 0.35), 2, 2);
      px(g, '#fff0b8', dx - 9, y(base + 0.62), 4, 5);
      // bushes under the windows
      speck([haze('#3c5f30'), haze('#557a3c'), haze('#2f4c2a'), haze('#8a9c50')], 150, () => [x0 + 0.05 + r() * wide * 0.66, base + r() * r() * 0.32]);
    };
    house(-3.15, 2.4, 2.05, '#e9c3a4', '#8c4a3c', '#355a86');
    house(3, 2.6, 2.1, '#bcd2bf', '#56606a', '#9c3b30');
    // their lawns, a hedge along the far curb
    px(g, haze('#6c8a42', 0.15), 0, y(1.0), W, 0.16 * S);
    speck([haze('#7f9c4c', 0.15), haze('#5a7a38', 0.15)], 500, () => [(r() - 0.5) * w, 0.86 + r() * 0.14], 1);
    // the road, patched and dusty, its line worn; the pavement this side of it
    px(g, '#7d766c', 0, y(0.86), W, 0.38 * S);
    speck(['#8a8378', '#716a61', '#938b7e'], 900, () => [(r() - 0.5) * w, 0.5 + r() * 0.35], 1);
    for (let m = -w / 2; m < w / 2; m += 1.2) {
      px(g, '#c9a94c', x(m), y(0.69), 0.6 * S, 2);
      for (let k = 0; k < 5; k++) px(g, '#7d766c', x(m + r() * 0.6), y(0.69), 2, 2);
    }
    px(g, '#8f887b', 0, y(0.5), W, 0.06 * S);
    px(g, '#b9ae9a', 0, y(0.44), W, 0.45 * S);
    speck(['#c6bba6', '#aba08c'], 700, () => [(r() - 0.5) * w, r() * 0.42], 1);
    for (let m = -w / 2 + 0.3; m < w / 2; m += 0.95) px(g, '#8f8572', x(m), y(0.44), 1, 0.44 * S);
    // a telephone pole on the near curb with the flyer
    px(g, '#6e573c', x(-3.2), y(4.4), 0.16 * S, 4.4 * S);
    px(g, '#927551', x(-3.2), y(4.4), 2, 4.4 * S);
    for (let k = 0; k < 60; k++) px(g, 'rgba(50,34,18,0.35)', x(-3.19 + r() * 0.13), y(r() * 4.3), 1, 5 + Math.floor(r() * 12));
    px(g, '#7a5a2e', x(-3.8), y(4.1), 1.3 * S, 0.1 * S);
    // (drawn a pixel at a time: at this size a font's letters smear, and they ran off the paper)
    const flyer = { x: Math.round(x(-3.12)) - 17, y: Math.round(y(1.95)), w: 34, h: 31 };
    px(g, 'rgba(50,34,18,0.35)', flyer.x + 1, flyer.y + 1, flyer.w, flyer.h);
    px(g, '#ffffff', flyer.x, flyer.y, flyer.w, flyer.h);
    px(g, '#8a8f96', flyer.x + flyer.w / 2 - 1, flyer.y + 1, 2, 2);
    ['GARAGE', 'SALE', 'SAT>'].forEach((line, i) => {
      const x0 = flyer.x + Math.floor((flyer.w - line.length * 5 + 1) / 2);
      [...line].forEach((ch, k) =>
        FLYER_LETTERS[ch].forEach((bits, j) => {
          for (let c = 0; c < 4; c++) if (bits & (8 >> c)) px(g, YARD.red, x0 + k * 5 + c, flyer.y + 5 + i * 8 + j, 1, 1);
        }),
      );
    });
    // the privacy fence turns the corner at each end, then steps down to the pickets: a post at the step
    const fw = 0.9;
    const boards = fenceTex().image as HTMLCanvasElement;
    [-1, 1].forEach((sd) => {
      const x0 = sd < 0 ? 0 : W - fw * S;
      g.drawImage(boards, 0, 0, boards.width * (fw / FENCE_TILE[0]), boards.height, x0, y(GARAGE.fenceH), fw * S, GARAGE.fenceH * S);
      px(g, '#7a5228', sd < 0 ? x0 + fw * S - 6 : x0, y(GARAGE.fenceH + 0.08), 6, (GARAGE.fenceH + 0.08) * S);
      px(g, '#b98a54', sd < 0 ? x0 + fw * S - 6 : x0, y(GARAGE.fenceH + 0.08), 2, (GARAGE.fenceH + 0.08) * S);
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
    // over the hedge, somebody's trees, a long way off; then the hedge itself
    const r = seeded(3);
    for (let i = 0; i < W * 5; i++) {
      const x = r() * W;
      const top = 2.5 + Math.sin(x * 0.05) * 0.25 + Math.sin(x * 0.13) * 0.14;
      px(g, ['#7f9a78', '#8fa884', '#718c6e'][i % 3], Math.round(x), y(1.5 + r() * (top - 1.5)), 3, 2);
    }
    px(g, '#24471f', 0, y(1.75), W, 1.75 * S);
    for (let i = 0; i < W * 9; i++) px(g, ['#2f5a26', '#3b6b2c', '#1c3a1a', '#4f7f36'][i % 4], Math.floor(r() * W), y(r() * 1.8), 2, 2);
  });
}
