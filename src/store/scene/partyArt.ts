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
/**
 * What's behind the toys (Sam, 2026-12-22: too many colors competing): the carpet, the pipes and the party light stay
 * in one family of blues, and the balloons and streamers keep to two colors each, so the player colors belong to the
 * toys, the PCs, the cake and the gifts.
 */
export const PARTY_QUIET = {
  floor: ['#33479a', '#43409a', '#2c6690', '#5560b8'],
  pipes: [0x2c3f94, 0x3a55b0, 0x43409a, 0x2a6a96],
  light: [0x6a8cff, 0x8a7aff],
  streamers: [0x6f8ae0, 0xf0e2c0],
  balloons: [PARTY_HEX[0], PARTY_HEX[3]],
};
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
