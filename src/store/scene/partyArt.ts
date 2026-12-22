import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';

// The party room's paper goods (Sam, 2026-12-09: a kids' birthday party; 2026-12-11: a kids' party meets a LAN
// party, in the four player colors). Drawn small so they stay pixelly; the player colors everywhere so walls, floor
// and ceiling read as one room.

/** The four player colors (P1 red, P2 blue, P3 green, P4 yellow): the party room's whole palette, plus cream. */
export const PARTY = ['#e8453c', '#3b7de0', '#3fb955', '#ffc53d'];
export const PARTY_HEX = PARTY.map((c) => parseInt(c.slice(1), 16));
export const PARTY_CREAM = '#fff4dc';
/** The room's paint, lights down (Sam, 2026-12-11): navy walls, a darker wainscot, a navy ceiling. */
export const PARTY_PAINT = { wall: '#1d2547', wallHi: '#252f5a', wains: 0x141a36, ceil: 0x1a2142 };
const INK = '#1b1c22';

const wrap = (t: THREE.CanvasTexture) => {
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** The back wall: rays from the floor up in two tones of the room's paint, behind the neon. */
export function sunburstTex(): THREE.CanvasTexture {
  return canvasTexture(256, 96, (g, w, h) => {
    px(g, PARTY_PAINT.wall, 0, 0, w, h);
    const RAYS = 40;
    for (let i = 0; i < RAYS; i += 2) {
      const a0 = Math.PI + (i / RAYS) * Math.PI;
      const a1 = Math.PI + ((i + 1) / RAYS) * Math.PI;
      g.fillStyle = PARTY_PAINT.wallHi;
      g.beginPath();
      g.moveTo(w / 2, h + 4);
      g.lineTo(w / 2 + Math.cos(a0) * w, h + 4 + Math.sin(a0) * w);
      g.lineTo(w / 2 + Math.cos(a1) * w, h + 4 + Math.sin(a1) * w);
      g.closePath();
      g.fill();
    }
  });
}

/** Wrapping paper: k picks the pattern and colors (stripes, dots, zigzag, confetti). */
export function wrappingTex(k: number): THREE.CanvasTexture {
  // every other paper is cream with the color on it, so the walls of presents stay calm (Sam, 2026-12-11)
  const col = PARTY[k % PARTY.length];
  const a = k % 2 ? PARTY_CREAM : col;
  const b = PARTY[(k + 2) % PARTY.length];
  // the pattern turns over a step each time round the colors, so no two of the eight papers match
  const kind = (k + Math.floor(k / PARTY.length)) % 4;
  return canvasTexture(16, 16, (g) => {
    px(g, a, 0, 0, 16, 16);
    const on = k % 2 ? col : PARTY_CREAM;
    if (kind === 0) for (let x = 0; x < 16; x += 4) px(g, on, x, 0, 2, 16);
    else if (kind === 1) for (let i = 0; i < 16; i += 4) for (let j = (i / 4) % 2 ? 2 : 0; j < 16; j += 4) px(g, on, j, i, 2, 2);
    else if (kind === 2) for (let x = 0; x < 16; x++) px(g, b, x, 6 + (x % 4 < 2 ? x % 4 : 4 - (x % 4)), 1, 2);
    else for (let i = 0; i < 10; i++) px(g, PARTY[(i + k) % PARTY.length], (i * 7) % 16, (i * 5 + 3) % 16, 2, 1);
  });
}

/** A balloon that isn't round: a heart or a star, cut out (for the ceiling). */
export function balloonShapeTex(kind: 'heart' | 'star', hex: string): THREE.CanvasTexture {
  return canvasTexture(32, 32, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = hex;
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.beginPath();
    if (kind === 'heart') {
      g.moveTo(16, 28);
      g.bezierCurveTo(2, 18, 2, 6, 9, 5);
      g.bezierCurveTo(13, 4, 16, 8, 16, 10);
      g.bezierCurveTo(16, 8, 19, 4, 23, 5);
      g.bezierCurveTo(30, 6, 30, 18, 16, 28);
    } else
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 6 : 14;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        if (i) g.lineTo(16 + Math.cos(a) * r, 17 + Math.sin(a) * r);
        else g.moveTo(16 + Math.cos(a) * r, 17 + Math.sin(a) * r);
      }
    g.closePath();
    g.fill();
    g.stroke();
    g.globalAlpha = 0.6;
    px(g, '#ffffff', 10, 9, 3, 2);
  });
}

/**
 * A neon sign of several words, each word its own color, all one size (LET'S PARTY UP: Sam, 2026-12-11). The same
 * three strokes as the mail room's neons (a wide soft glow, the tube, a hot core) on a clear canvas, redrawn once the
 * web font has loaded. Lay it on an additive plane.
 */
export function neonWordsTex(words: Array<[string, string]>, family: string, cw: number, ch: number, weight = '700'): THREE.CanvasTexture {
  const font = (sz: number) => `${weight} ${sz}px ${family}`;
  const draw = (g: CanvasRenderingContext2D, w: number, h: number) => {
    g.clearRect(0, 0, w, h);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    let size = Math.round(h * 0.72);
    const total = () => {
      g.font = font(size);
      return words.reduce((a, [t], i) => a + g.measureText(t).width + (i ? size * 0.38 : 0), 0);
    };
    while (total() > w * 0.94 && size > 12) size -= 4;
    const k = h / 216;
    let x = (w - total()) / 2;
    g.lineJoin = 'round';
    words.forEach(([t, hex], i) => {
      if (i) x += size * 0.38;
      const c = new THREE.Color(hex);
      const tubeC = '#' + c.clone().lerp(new THREE.Color(0xffffff), 0.45).getHexString();
      const coreC = '#' + c.clone().lerp(new THREE.Color(0xffffff), 0.85).getHexString();
      const y = h / 2 + 4 * k;
      g.shadowColor = hex;
      g.shadowBlur = 30 * k;
      g.strokeStyle = hex;
      g.lineWidth = 18 * k;
      g.strokeText(t, x, y);
      g.shadowBlur = 10 * k;
      g.lineWidth = 9 * k;
      g.strokeStyle = tubeC;
      g.strokeText(t, x, y);
      g.shadowBlur = 0;
      g.lineWidth = 3.5 * k;
      g.strokeStyle = coreC;
      g.strokeText(t, x, y);
      x += g.measureText(t).width;
    });
  };
  const t = canvasTexture(cw, ch, draw);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  document.fonts
    ?.load(font(100))
    .then(() => {
      const c = t.image as HTMLCanvasElement;
      draw(c.getContext('2d')!, c.width, c.height);
      t.needsUpdate = true;
    })
    .catch(() => {});
  return t;
}
