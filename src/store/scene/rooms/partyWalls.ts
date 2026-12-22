import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { PARTY, PARTY_PAINT } from '../partyArt';

/**
 * The party room's floor and walls (Sam, 2026-12-22: arcade carpet and a light strip): navy carpet with squiggles in
 * the player colors, running up the wall to the lights (LIGHTS_Y), and a few of its shapes painted over them.
 */
type G = CanvasRenderingContext2D;
/** One tile of the side walls, meters: floor to ceiling. */
export const PARTY_WALL_TILE: [number, number] = [3.2, 5];
/** How high the carpet stops and the strip of lights runs. */
export const LIGHTS_Y = 1;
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

/** Carpet: a dark ground with a fleck in it, `W` x `H` pixels. */
function paintGround(g: G, W: number, H: number) {
  px(g, '#1e2450', 0, 0, W, H);
  const r = seeded(3);
  for (let i = 0; i < (W * H) / 13; i++) px(g, r() < 0.5 ? 'rgba(0,0,10,0.35)' : 'rgba(90,100,190,0.16)', Math.floor(r() * W), Math.floor(r() * H), 1, 1);
}

export function partyFloorTex() {
  return tiled(
    canvasTexture(256, 256, (g, W, H) => {
      paintGround(g, W, H);
      paintCarpet(g, W, H, 8, 30, 0.8);
    }),
    3.2,
  );
}

/** The carpet at the foot of the back wall, under its sunburst. */
export function partySkirtTex(w: number) {
  const t = tiled(
    canvasTexture(Math.round(3.2 * S), LIGHTS_Y * S, (g, W, H) => {
      px(g, '#262d63', 0, 0, W, H);
      paintCarpet(g, W, H, 15, 10, 0.75);
    }),
  );
  t.repeat.set(w / 3.2, 1);
  return t;
}

export function partyWallTex() {
  const [tw, th] = PARTY_WALL_TILE;
  return tiled(
    canvasTexture(Math.round(tw * S), Math.round(th * S), (g, W, H) => {
      const y = (m: number) => Math.round(H - m * S);
      px(g, '#262d63', 0, y(LIGHTS_Y), W, H);
      paintCarpet(g, W, H, 15, 40, 0.75);
      px(g, PARTY_PAINT.wall, 0, 0, W, y(LIGHTS_Y));
      // the lights' glow up the paint
      const up = g.createLinearGradient(0, y(2.6), 0, y(LIGHTS_Y));
      up.addColorStop(0, 'rgba(90,110,255,0)');
      up.addColorStop(1, 'rgba(90,110,255,0.42)');
      g.fillStyle = up;
      g.fillRect(0, 0, W, y(LIGHTS_Y));
      g.save();
      g.beginPath();
      g.rect(0, 0, W, y(1.25));
      g.clip();
      paintCarpet(g, W, H, 27, 16, 0.42);
      g.restore();
    }),
  );
}
