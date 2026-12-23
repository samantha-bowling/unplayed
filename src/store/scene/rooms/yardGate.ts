import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { boxP, canP, MARKER, part } from './garageClutter';
import type { RoomKit } from './kit';

/**
 * The way in to the garage sale: the arch is the sale itself, boxes and suitcases and old sets stacked up both sides of
 * the gate and right over it (Sam's pick, 2026-12-22, over a rose arbor). From the Rotunda the heap fills the grand
 * doorway to the top of its arch; it's the same heap from inside, at its full depth.
 */
type Kit = Pick<RoomKit, 'L' | 'add' | 'box' | 'group' | 'block' | 'SHOP_Z'>;

/** The painted board: SALE, by hand. */
function saleBoard(w: number, h: number, lines: string[]): THREE.CanvasTexture {
  return canvasTexture(Math.round(w * 110), Math.round(h * 110), (g, W, H) => {
    const r = seeded(9);
    px(g, '#ece4d0', 0, 0, W, H);
    for (let i = 0; i < W * H * 0.012; i++) px(g, r() < 0.6 ? '#ddd2b8' : '#b99a6c', Math.floor(r() * W), Math.floor(r() * H), 3 + Math.floor(r() * 12), 1);
    [0.34, 0.67].forEach((k) => px(g, '#a08a66', 0, Math.round(H * k), W, 1));
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#b3352c';
    const row = H / lines.length;
    lines.forEach((s, i) => {
      g.font = `bold ${Math.floor(Math.min(row * 0.86, (W * 1.45) / s.length))}px ${MARKER}`;
      g.fillText(s, W / 2, row * (i + 0.54));
    });
  });
}

export function buildYardGate(kit: Kit, o: { openW: number; openH: number; archTop: (u: number) => number; archHalf: number }) {
  const { L, add, box, group, block, SHOP_Z } = kit;
  // the Rotunda's side, facing out: nothing here stands more than a hand's width off the wall
  const front = group(0, 0, SHOP_Z - 0.127, Math.PI);
  const hw = o.openW / 2;
  const arch = (u: number) => o.archTop(Math.max(-1, Math.min(1, u / o.archHalf)));
  const board = (p: THREE.Object3D, w: number, h: number, x: number, y: number, z: number, lines: string[], tilt = 0, rope = 0.5) => {
    const edge = L(0xb9a988);
    const m = box(w, h, 0.03, [edge, edge, edge, edge, L(0xffffff, { map: saleBoard(w, h, lines) }), edge], x, y, z, 0, p);
    m.rotation.z = tilt;
    [-1, 1].forEach((s) => box(0.012, rope, 0.012, L(0x8a7a58), x + s * w * 0.4, y + h / 2 + rope / 2, z - 0.01, 0, p));
  };
  const pile = (deep: number, tall: (x: number) => number, seed: number) => {
    const r = seeded(seed);
    const out: THREE.BufferGeometry[] = [];
    const CARD = [0xb58a56, 0xa87c48, 0xc09a68];
    const PLAIN = [0x2f6f78, 0x9c3b30, 0xd8cdb4, 0x6a4a2e, 0x8a5c34, 0x3c4f66, 0xc9a24a];
    const c = (a: number[]) => a[Math.floor(r() * a.length)];
    const B = (w: number, h: number, d: number, hex: number, x: number, y: number, z: number, ry = 0) => out.push(boxP(w, h, d, hex, x, y, z, ry));
    /** Something `w` wide with its foot at y; returns how tall it came out. */
    const things: Array<(x: number, y: number, w: number) => number> = [
      // a moving box, taped
      (x, y, w) => {
        const h = w * (0.6 + r() * 0.3);
        B(w, h, 0.4, c(CARD), x, y, 0, (r() - 0.5) * 0.12);
        B(0.06, h + 0.004, 0.404, 0xd6bf92, x, y, 0);
        return h;
      },
      // a suitcase on its side
      (x, y, w) => {
        const hex = c([0x6a3a28, 0x2f5a5e, 0x8a5c34]);
        B(w, 0.19, 0.36, hex, x, y, 0.02);
        B(w * 0.98, 0.015, 0.37, 0x2a221a, x, y + 0.09, 0.02);
        [-1, 1].forEach((s) => B(0.05, 0.05, 0.012, 0xc9a24a, x + s * w * 0.28, y + 0.075, 0.2));
        B(0.14, 0.03, 0.03, 0x2a221a, x, y + 0.08, 0.215);
        return 0.19;
      },
      // a stack of books
      (x, y, w) => {
        let h = 0;
        for (let i = 0; i < 5; i++) {
          const t = 0.03 + r() * 0.03;
          B(w * (0.62 + r() * 0.2), t, 0.26, c(PLAIN), x + (r() - 0.5) * 0.05, y + h, 0.04, (r() - 0.5) * 0.25);
          h += t;
        }
        return h;
      },
      // an old set, its screen dark
      (x, y, w) => {
        const h = w * 0.72;
        B(w, h, 0.36, 0x6a4a2e, x, y + 0.02, 0);
        B(w * 0.62, h * 0.74, 0.02, 0x20262a, x - w * 0.12, y + h * 0.15, 0.18);
        B(w * 0.5, h * 0.05, 0.022, 0x5a6a70, x - w * 0.14, y + h * 0.7, 0.182);
        [0.3, 0.55].forEach((k) => out.push(part(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 8), 0xd8cdb4, x + w * 0.34, y + h * k, 0.19, [Math.PI / 2, 0, 0])));
        return h + 0.02;
      },
      // a crate of records
      (x, y, w) => {
        const h = 0.3;
        [0, 0.11, 0.22].forEach((k) => B(w, 0.075, 0.38, 0xa07a48, x, y + k, 0));
        for (let i = 0; i < 9; i++) B(w / 11, 0.27, 0.3, c(PLAIN), x - w * 0.42 + (i * w) / 10.6, y + 0.05, 0, 0.03);
        return h + 0.02;
      },
      // a lampshade on its base
      (x, y, w) => {
        out.push(canP(0.09, 0.03, 0x8a5c34, x, y, 0.02), canP(0.05, 0.16, 0x2f6f78, x, y + 0.03, 0.02, 10, 0.03), canP(w * 0.42, 0.22, 0xe6d6ac, x, y + 0.18, 0.02, 14, w * 0.27));
        return 0.4;
      },
    ];
    const stack = (x: number, w: number, to: number, from = 0) => {
      let y = from;
      let k = Math.floor(r() * 6);
      while (y < to - 0.14) {
        const room = to - y;
        const kind = room < 0.24 ? 1 + (k % 2) : k % (room < 0.45 ? 3 : 6);
        k += 1 + Math.floor(r() * 2);
        y += things[kind](x + (r() - 0.5) * 0.05, y, w * (0.9 + r() * 0.12));
      }
    };
    [-1, 1].forEach((s) => {
      stack(s * (hw + 0.33), 0.6, 2.42);
      stack(s * (hw + 0.95), 0.6, 1.5 + r() * 0.4);
    });
    // a ladder laid across the two heaps, and the heap going on over it
    [-0.13, 0.13].forEach((z) => B(o.openW + 1.5, 0.08, 0.04, 0xb98a4e, 0, 2.42, z));
    for (let k = 0; k < 9; k++) B(0.04, 0.035, 0.3, 0xa07a48, -1.3 + k * 0.325, 2.445, 0);
    [-1.12, -0.62, 0.62, 1.12].forEach((x) => stack(x, 0.48, tall(Math.abs(x) + 0.2), 2.5));
    [-0.2, 0.24].forEach((x) => stack(x, 0.4, tall(0.2), 3.28));
    B(1.5, 0.05, 0.3, 0x8a5c34, 0, 3.22, 0);
    // things leaning on it: a rolled rug, a guitar
    out.push(canP(0.09, 1.7, 0x9c3b30, -hw - 0.72, 0, 0.27), canP(0.055, 1.71, 0xd8cdb4, -hw - 0.72, 0, 0.27));
    B(0.05, 0.6, 0.04, 0x5a3a22, hw + 0.7, 0.85, 0.27);
    [0.16, 0.12].forEach((q, i) => out.push(part(new THREE.CylinderGeometry(q, q, 0.08, 14), 0xb8743a, hw + 0.7, 0.3 + i * 0.24, 0.27, [Math.PI / 2, 0, 0])));
    out.push(part(new THREE.CylinderGeometry(0.05, 0.05, 0.085, 10), 0x201a14, hw + 0.7, 0.42, 0.272, [Math.PI / 2, 0, 0]));
    const g = mergeGeometries(out)!;
    g.scale(1, 1, deep);
    return g;
  };
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color(1.15, 1.08, 0.98) });
  add(pile(0.16, (x) => arch(x) - 0.06, 21), m, 0, 0, 0.045, 0, front);
  board(front, 1.3, 0.58, 0, 2.86, 0.1, ['GARAGE', 'SALE'], 0.03);
  const back = group(0, 0, SHOP_Z + 0.4, 0);
  add(pile(1, (x) => 3.75 - x * 0.45, 33), m, 0, 0, 0, 0, back);
  board(back, 1.25, 0.26, 0, 2.86, 0.3, ['BACK TO THE ROTUNDA'], -0.02, 0.3);
  [-1, 1].forEach((s) => block(s * (hw + 0.64), SHOP_Z + 0.4, 0.62, 0.24));
}
