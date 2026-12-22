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
 * The colors the room itself keeps to (Sam, 2026-12-22: too many of them competing): red, blue and yellow, on the
 * carpet, pipes, lights, balls, balloons, streamers and gifts. Green is only player three's, at the LAN table.
 */
export const PARTY_TRIO = [PARTY[0], PARTY[1], PARTY[3]];
export const PARTY_TRIO_HEX = [PARTY_HEX[0], PARTY_HEX[1], PARTY_HEX[3]];
const INK = '#1b1c22';

const wrap = (t: THREE.CanvasTexture) => {
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** The back wall: rays from the floor up in two tones of the room's paint, behind the neon, from `u` of the way along it. */
export function sunburstTex(u = 0.5): THREE.CanvasTexture {
  return canvasTexture(256, 96, (g, w, h) => {
    px(g, PARTY_PAINT.wall, 0, 0, w, h);
    const RAYS = 40;
    for (let i = 0; i < RAYS; i += 2) {
      const a0 = Math.PI + (i / RAYS) * Math.PI;
      const a1 = Math.PI + ((i + 1) / RAYS) * Math.PI;
      g.fillStyle = PARTY_PAINT.wallHi;
      g.beginPath();
      g.moveTo(w * u, h + 4);
      g.lineTo(w * u + Math.cos(a0) * w, h + 4 + Math.sin(a0) * w);
      g.lineTo(w * u + Math.cos(a1) * w, h + 4 + Math.sin(a1) * w);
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
  /** Where each letter starts and ends, 0 to 1 along the sign. */
  let letters: Array<[number, number]> = [];
  const draw = (g: CanvasRenderingContext2D, w: number, h: number) => {
    letters = [];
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
      for (let n = 0; n < t.length; n++) letters.push([(x + g.measureText(t.slice(0, n)).width) / w, (x + g.measureText(t.slice(0, n + 1)).width) / w]);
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
  t.userData.letters = letters;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  document.fonts
    ?.load(font(100))
    .then(() => {
      const c = t.image as HTMLCanvasElement;
      draw(c.getContext('2d')!, c.width, c.height);
      t.userData.letters = letters;
      t.needsUpdate = true;
    })
    .catch(() => {});
  return t;
}
