import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import type { RoomKit } from './kit';

type Kit = Pick<RoomKit, 'L' | 'add' | 'box'>;

/** Boards somebody's kid painted: brush marks, bare wood where it's rubbed off, nail heads. `n` boards lying down. */
function paintedBoards(w: number, h: number, n: number, seed: number, paint: string[]): THREE.CanvasTexture {
  return canvasTexture(Math.round(w * 90), Math.round(h * 90), (g, W, H) => {
    const r = seeded(seed);
    for (let i = 0; i < n; i++) {
      const y = Math.round((i * H) / n);
      const bh = Math.round(((i + 1) * H) / n) - y;
      px(g, paint[i % paint.length], 0, y, W, bh);
      for (let k = 0; k < W * 0.7; k++) px(g, r() < 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(110,70,10,0.14)', Math.floor(r() * W), y + Math.floor(r() * bh), 4 + Math.floor(r() * 16), 1);
      for (let k = 0; k < 7; k++) px(g, r() < 0.6 ? '#a9814c' : '#8d6a3c', Math.floor(r() * W), r() < 0.7 ? y + bh - 2 : y + Math.floor(r() * bh), 3 + Math.floor(r() * 9), 1 + Math.floor(r() * 2));
      px(g, '#6e4f1c', 0, y, W, 1);
      [4, W - 6].forEach((x) => px(g, '#5a5248', x, y + Math.floor(bh / 2), 2, 2));
    }
  });
}

/** The lemonade stand itself (Sam's review: "real planks"): boards, a counter, two poles and a sagging awning. */
export function lemonadeStand({ L, add, box }: Kit, g: THREE.Object3D) {
  const YELLOW = ['#e3b52e', '#dcab27', '#e8bd3a'];
  const wood = L(0xa87c48);
  const board = L(0xffffff, { map: paintedBoards(1, 0.78, 5, 3, YELLOW) });
  const side = L(0xffffff, { map: paintedBoards(0.5, 0.78, 5, 8, YELLOW) });
  box(1.0, 0.76, 0.48, [side, side, wood, wood, board, board], 0, 0.41, 0, 0, g);
  // corner posts, and a counter that's one wide plank and one that nearly matches
  [-0.48, 0.48].forEach((x) => [-0.23, 0.23].forEach((z) => box(0.06, 0.8, 0.06, wood, x, 0.4, z, 0, g)));
  box(1.12, 0.035, 0.32, L(0xffffff, { map: paintedBoards(1.12, 0.32, 1, 14, ['#d8cdb2']) }), 0, 0.82, 0.13, 0, g);
  box(1.09, 0.035, 0.26, L(0xffffff, { map: paintedBoards(1.12, 0.26, 1, 15, ['#cfc2a2']) }), 0.01, 0.818, -0.165, 0, g);
  [-0.5, 0.5].forEach((x, i) => {
    box(0.045, 1.02, 0.045, wood, x, 1.3, -0.2, 0, g);
    box(0.045, 0.84, 0.045, wood, x, 1.22, 0.24, 0, g).rotation.z = (i - 0.5) * 0.02;
  });
  // the awning: a striped sheet, sagging between its poles, a scalloped edge hanging down the front
  const stripes = (scallop: boolean) =>
    canvasTexture(96, 24, (c, W, H) => {
      c.clearRect(0, 0, W, H);
      const r = seeded(2);
      for (let x = 0; x < W; x++) {
        const k = x % 12;
        const len = scallop ? Math.round(H * (0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - ((k - 5.5) / 6) ** 2)))) : H;
        px(c, Math.floor(x / 12) % 2 ? '#e58ba6' : '#f1e9da', x, 0, 1, len);
      }
      for (let i = 0; i < 50; i++) px(c, 'rgba(120,90,60,0.12)', Math.floor(r() * W), Math.floor(r() * H * 0.45), 3, 1);
    });
  const sheet = new THREE.PlaneGeometry(1.2, 0.62, 12, 4);
  const p = sheet.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y] = [p.getX(i), p.getY(i)];
    p.setZ(i, -0.05 * (1 - (x / 0.6) ** 2) * (1 - (y / 0.31) ** 2) - 0.012 * Math.abs(Math.sin(x * 9)));
  }
  sheet.computeVertexNormals();
  const top = add(sheet, L(0xffffff, { map: stripes(false), side: THREE.DoubleSide }), 0, 1.73, 0.03, 0, g);
  top.rotation.x = -Math.PI / 2 + 0.3;
  add(new THREE.PlaneGeometry(1.2, 0.13), new THREE.MeshLambertMaterial({ map: stripes(true), alphaTest: 0.5, side: THREE.DoubleSide }), 0, 1.575, 0.327, 0, g);
  // a bowl of lemons, two that got away, and the money jar
  add(new THREE.CylinderGeometry(0.12, 0.07, 0.08, 14, 1, true), L(0x4f7f86, { side: THREE.DoubleSide }), 0.38, 0.876, -0.08, 0, g);
  const lemon = new THREE.SphereGeometry(0.036, 8, 6);
  (
    [
      [0.34, 0.9, -0.1],
      [0.41, 0.9, -0.12],
      [0.38, 0.905, -0.04],
      [0.375, 0.945, -0.085],
      [0.2, 0.868, -0.1],
      [0.13, 0.868, -0.16],
    ] as Array<[number, number, number]>
  ).forEach(([x, y, z], i) => {
    const m = add(lemon, L(i % 2 ? 0xf2cf2e : 0xe8c024), x, y, z, 0, g);
    m.scale.x = 1.3;
    m.rotation.set(i, i * 2, i * 0.7);
  });
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.13, 12), new THREE.MeshLambertMaterial({ color: 0xcfe0e0, transparent: true, opacity: 0.45 }), 0.45, 0.905, 0.17, 0, g);
  add(new THREE.CylinderGeometry(0.044, 0.044, 0.045, 12), L(0xb9853a), 0.45, 0.864, 0.17, 0, g);
}

/** A plastic lawn flamingo: a blow-molded body with folded wings, an S of a neck, wire legs. Faces +x. */
export function flamingo({ L, add, box }: Kit, g: THREE.Object3D) {
  const pink = L(0xe8658a);
  const deep = L(0xc9476e);
  const V = (x: number, y: number) => new THREE.Vector3(x, y, 0);
  [-0.035, 0.035].forEach((z) => box(0.009, 0.58, 0.009, L(0x55524c), 0, 0.29, z, 0, g));
  // the body: fat at the breast, drawn out to a tail
  const body = new THREE.SphereGeometry(0.15, 14, 10);
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = Math.max(0, -p.getX(i) / 0.15);
    p.setXYZ(i, p.getX(i) * (1.25 + k * 0.75), p.getY(i) * (0.95 - k * 0.45) + k * 0.05, p.getZ(i) * (0.72 - k * 0.35));
  }
  body.computeVertexNormals();
  add(body, pink, 0, 0.66, 0, 0, g);
  [-1, 1].forEach((s) => {
    const wing = add(new THREE.SphereGeometry(0.12, 10, 6), deep, -0.07, 0.68, s * 0.075, 0, g);
    wing.scale.set(1.5, 0.62, 0.42);
    wing.rotation.z = -0.18;
  });
  const neck = new THREE.CatmullRomCurve3([V(0.12, 0.68), V(0.2, 0.76), V(0.17, 0.88), V(0.1, 0.97), V(0.13, 1.07), V(0.21, 1.08)]);
  add(new THREE.TubeGeometry(neck, 18, 0.028, 8), pink, 0, 0, 0, 0, g);
  add(new THREE.SphereGeometry(0.046, 10, 8), pink, 0.22, 1.08, 0, 0, g).scale.x = 1.2;
  const beak = new THREE.CatmullRomCurve3([V(0.25, 1.08), V(0.31, 1.07), V(0.335, 1.02)]);
  add(new THREE.TubeGeometry(beak, 6, 0.019, 6), L(0xe8d8a8), 0, 0, 0, 0, g);
  add(new THREE.ConeGeometry(0.02, 0.05, 6), L(0x22201e), 0.337, 1.0, 0, 0, g).rotation.z = Math.PI + 0.15;
  [-1, 1].forEach((s) => add(new THREE.SphereGeometry(0.009, 5, 4), L(0x22201e), 0.235, 1.095, s * 0.04, 0, g));
}
