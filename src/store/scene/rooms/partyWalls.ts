import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { PARTY, PARTY_PAINT } from '../partyArt';

/** MOCKUP: which look (a: arcade, b: rented gym, c: play place). */
export const LOOK = new URLSearchParams(location.search).get('pw') ?? 'a';
type G = CanvasRenderingContext2D;
/** One tile of the side walls, meters: floor to ceiling. */
export const PARTY_WALL_TILE: [number, number] = [LOOK === 'c' ? 4.8 : 3.2, 5];
const S = 48;

const tiled = (t: THREE.CanvasTexture, m?: number) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (m) t.repeat.set(1 / m, 1 / m);
  return t;
};

/** The arcade carpet's shapes: squiggles, zigzags, rings, triangles and confetti, wrapping over the tile's edges. */
function paintCarpet(g: G, W: number, H: number, seed: number, n: number, dim: number) {
  const r = seeded(seed);
  const wrap = (x: number, y: number, draw: () => void) =>
    [-W, 0, W].forEach((dx) =>
      [-H, 0, H].forEach((dy) => {
        g.save();
        g.translate(x + dx, y + dy);
        draw();
        g.restore();
      }),
    );
  g.globalAlpha = dim;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let i = 0; i < n; i++) {
    // on a jittered grid, so none land on each other
    const cols = Math.round(Math.sqrt((n * W) / H));
    const rows = Math.ceil(n / cols);
    const x = (((i % cols) + 0.25 + r() * 0.5) * W) / cols;
    const y = ((Math.floor(i / cols) + 0.25 + r() * 0.5) * H) / rows;
    const a = r() * Math.PI * 2;
    const k = 0.7 + r() * 0.5;
    const col = PARTY[(i * 3 + Math.floor(r() * 2)) % 4];
    const kind = i % 5;
    wrap(x, y, () => {
      g.rotate(a);
      g.scale(k, k);
      g.strokeStyle = g.fillStyle = col;
      g.lineWidth = 3;
      g.beginPath();
      if (kind === 0) for (let u = -16; u <= 16; u += 2) g.lineTo(u, Math.sin(u * 0.4) * 5);
      else if (kind === 1) [-14, -7, 0, 7, 14].forEach((u, j) => g.lineTo(u, j % 2 ? 6 : -6));
      else if (kind === 2) g.arc(0, 0, 7, 0, Math.PI * 2);
      else if (kind === 3) {
        g.moveTo(0, -8);
        g.lineTo(8, 6);
        g.lineTo(-8, 6);
        g.closePath();
      } else g.arc(0, 0, 10, 0.3, Math.PI * 1.1);
      g.stroke();
    });
  }
  for (let i = 0; i < n * 5; i++) {
    const [x, y] = [Math.floor(r() * W), Math.floor(r() * H)];
    px(g, PARTY[i % 4], x, y, 2, 2);
  }
  g.globalAlpha = 1;
}

export function partyFloorTex() {
  if (LOOK === 'a')
    return tiled(
      canvasTexture(256, 256, (g, W, H) => {
        px(g, '#1e2450', 0, 0, W, H);
        const r = seeded(3);
        for (let i = 0; i < 5000; i++) px(g, r() < 0.5 ? 'rgba(0,0,10,0.35)' : 'rgba(90,100,190,0.16)', Math.floor(r() * W), Math.floor(r() * H), 1, 1);
        paintCarpet(g, W, H, 8, 30, 0.8);
      }),
      3.2,
    );
  if (LOOK === 'b')
    return tiled(
      canvasTexture(384, 384, (g, W, H) => {
        // a gym's maple strips, a few of the court's lines
        const r = seeded(5);
        for (let y = 0; y < H; y += 6)
          for (let x = -Math.floor(r() * 90); x < W; ) {
            const l = 50 + Math.floor(r() * 80);
            px(g, ['#a87a48', '#b38552', '#9c6f40', '#ba8c5a'][Math.floor(r() * 4)], x, y, l, 6);
            px(g, 'rgba(50,28,10,0.5)', x, y, 1, 6);
            px(g, 'rgba(50,28,10,0.28)', x, y + 5, l, 1);
            x += l;
          }
        px(g, 'rgba(40,86,170,0.85)', 0, 190, W, 9);
        px(g, 'rgba(190,48,44,0.85)', 250, 0, 9, H);
      }),
      6.4,
    );
  return tiled(
    canvasTexture(256, 256, (g, W) => {
      // foam tiles that lock together, a meter each
      const cols = ['#2a3f7c', '#34509a', '#2a3f7c', '#34509a', '#34509a', '#2a3f7c', '#d9a02c', '#2a3f7c', '#2a3f7c', '#34509a', '#2a3f7c', '#34509a', '#b83a34', '#2a3f7c', '#34509a', '#2f8a48'];
      const T = W / 4;
      const r = seeded(2);
      for (let k = 0; k < 16; k++) px(g, cols[k], (k % 4) * T, Math.floor(k / 4) * T, T, T);
      for (let i = 0; i < 3500; i++) px(g, r() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.08)', Math.floor(r() * W), Math.floor(r() * W), 1, 1);
      for (let i = 0; i < 4; i++)
        for (let q = 0; q < W; q += 16) {
          const o = (q / 16) % 2 ? 4 : -4;
          [0, 1].forEach((v) => {
            const e = (i * T + W) % W;
            if (v) {
              px(g, 'rgba(8,10,26,0.75)', e + o, q, 1, 16);
              px(g, 'rgba(8,10,26,0.75)', e - 4, q, 9, 1);
            } else {
              px(g, 'rgba(8,10,26,0.75)', q, e + o, 16, 1);
              px(g, 'rgba(8,10,26,0.75)', q, e - 4, 1, 9);
            }
          });
        }
    }),
    4,
  );
}

export function partyWallTex() {
  const [tw, th] = PARTY_WALL_TILE;
  return tiled(
    canvasTexture(Math.round(tw * S), Math.round(th * S), (g, W, H) => {
      const y = (m: number) => Math.round(H - m * S);
      const r = seeded(7);
      px(g, PARTY_PAINT.wall, 0, 0, W, H);
      if (LOOK === 'a') {
        // the carpet runs up the wall to a strip of lights; over it big party shapes under black light
        px(g, '#262d63', 0, y(1), W, H);
        paintCarpet(g, W, H, 15, 40, 0.75);
        px(g, PARTY_PAINT.wall, 0, 0, W, y(1));
        const up = g.createLinearGradient(0, y(2.6), 0, y(1));
        up.addColorStop(0, 'rgba(90,110,255,0)');
        up.addColorStop(1, 'rgba(90,110,255,0.42)');
        g.fillStyle = up;
        g.fillRect(0, 0, W, y(1));
        g.save();
        g.beginPath();
        g.rect(0, 0, W, y(1.25));
        g.clip();
        paintCarpet(g, W, H, 27, 16, 0.42);
        g.restore();
      } else if (LOOK === 'b') {
        // painted cinder block: a gloss-blue band to shoulder height, a red line, pale over it
        const BH = 0.2 * S;
        for (let j = 0; j * BH < H; j++)
          for (let i = -1; i < 8; i++) {
            const x = Math.round(i * 0.4 * S + (j % 2 ? 0.2 * S : 0));
            const yy = Math.round(H - (j + 1) * BH);
            const low = (j + 1) * 0.2 <= 1.61;
            const k = ((i + 8) % 8) * 7 + j * 13;
            px(g, low ? ['#2c4f9c', '#2a4a94', '#3055a6'][k % 3] : ['#8f9abb', '#8893b5', '#96a1c1'][k % 3], x, yy, Math.ceil(0.4 * S), Math.ceil(BH));
            px(g, low ? 'rgba(10,20,60,0.5)' : 'rgba(50,58,90,0.45)', x, yy, 1, Math.ceil(BH));
            px(g, low ? 'rgba(10,20,60,0.5)' : 'rgba(50,58,90,0.45)', x, yy, Math.ceil(0.4 * S), 1);
            px(g, 'rgba(255,255,255,0.14)', x + 1, yy + 1, Math.ceil(0.4 * S) - 1, 1);
          }
        for (let i = 0; i < 2500; i++) px(g, r() < 0.5 ? 'rgba(0,0,20,0.14)' : 'rgba(255,255,255,0.1)', Math.floor(r() * W), Math.floor(r() * H), 1, 1);
        px(g, '#c8423a', 0, y(1.68), W, 5);
      } else {
        // vinyl pads in the player colors to head height, navy with clouds of balloons painted over them
        const PW = W / 4;
        for (let i = 0; i < 4; i++) {
          const x = Math.round(i * PW);
          const c = new THREE.Color(PARTY[i]);
          const tone = (k: number) => '#' + c.clone().multiplyScalar(k).getHexString();
          for (let q = 0; q < 10; q++) px(g, tone(0.62 + Math.sin(((q + 0.5) / 10) * Math.PI) * 0.4), x + Math.round((q * PW) / 10), y(1.7), Math.ceil(PW / 10), H);
          px(g, 'rgba(0,0,0,0.5)', x, y(1.7), 2, H);
          px(g, 'rgba(255,255,255,0.35)', x + 12, y(1.62), 3, Math.round(1.35 * S));
          px(g, 'rgba(0,0,0,0.3)', x, y(1.7), PW, 3);
          px(g, 'rgba(0,0,0,0.3)', x, y(0.1), PW, 5);
          px(g, 'rgba(0,0,0,0.25)', x, y(0.9), PW, 2);
          px(g, 'rgba(255,255,255,0.18)', x, y(0.9) + 2, PW, 1);
        }
        for (let i = 0; i < 9; i++) {
          const [bx, by, br] = [((i + 0.3 + r() * 0.4) * W) / 9, y(2.4 + r() * 2.1), 9 + r() * 9];
          g.globalAlpha = 0.6;
          g.fillStyle = PARTY[i % 4];
          g.beginPath();
          g.ellipse(bx, by, br, br * 1.18, 0, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = '#7a84b0';
          g.beginPath();
          g.moveTo(bx, by + br * 1.2);
          g.quadraticCurveTo(bx + 5, by + br * 1.9, bx - 2, by + br * 2.8);
          g.stroke();
          g.globalAlpha = 1;
        }
      }
    }),
  );
}
