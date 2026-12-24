import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { PARTY, PARTY_CREAM, PARTY_HEX } from '../partyArt';
import type { RoomKit } from './kit';
import { glowTex } from './partyCake';
import { glossy, solids } from './solid';

type Kit = Pick<RoomKit, 'L' | 'add' | 'box'>;
type Spot = { back: number; front: number };

const light = (face: THREE.Object3D, hex: number, x: number, y: number, z: number, s: number, opacity = 0.6) => {
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: hex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity }));
  m.position.set(x, y, z);
  m.scale.setScalar(s);
  face.add(m);
};

/** A patchwork quilt: squares of plain and patterned cloth, stitched. */
const quiltTex = (seed: number) =>
  canvasTexture(128, 128, (g) => {
    const r = seeded(seed);
    const cols = [PARTY[0], PARTY_CREAM, PARTY[1], PARTY[3]];
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) {
        const c = (x + y * 2 + (r() < 0.25 ? 1 : 0)) % 4;
        px(g, cols[c], x * 32, y * 32, 32, 32);
        const on = c === 1 ? PARTY[(x + y) % 2 ? 1 : 0] : PARTY_CREAM;
        const kind = Math.floor(r() * 4);
        if (kind === 0) for (let i = 0; i < 9; i++) px(g, on, x * 32 + 5 + (i % 3) * 9, y * 32 + 5 + Math.floor(i / 3) * 9, 4, 4);
        else if (kind === 1) for (let i = 0; i < 4; i++) px(g, on, x * 32, y * 32 + 3 + i * 8, 32, 3);
        else if (kind === 2) for (let i = 0; i < 16; i += 2) px(g, on, x * 32 + 8 + (i % 4) * 4, y * 32 + 8 + Math.floor(i / 4) * 4, 4, 4);
        // the seams, and a stitch inside each
        g.fillStyle = 'rgba(0,0,0,0.28)';
        g.fillRect(x * 32, y * 32, 32, 1);
        g.fillRect(x * 32, y * 32, 1, 32);
      }
  });

/** A sheet of cloth from a function of (u, v), 0 to 1 each. */
const cloth = (nu: number, nv: number, at: (u: number, v: number) => [number, number, number], su = 1, sv = 1) => {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    p.setXYZ(i, ...at(u, v));
    uv.setXY(i, u * su, v * sv);
  }
  g.computeVertexNormals();
  return g;
};

/**
 * The party room's way to the garage sale's playhouse (Sam, 2026-12-23: not another bounce house): the blanket fort
 * somebody built for the sleepover. A quilt over a clothesline, a second one behind it, pillows round the door, fairy
 * lights along the front, and the static glowing inside like a monitor left on.
 */
export function buildFortPortal({ L, add, box }: Kit, face: THREE.Object3D, stat: THREE.Material): Spot {
  const D = 1.0;
  const BACK = 0.5;
  const TOP = 1.42;
  const HALF = 0.95;
  const { round, cyl, add: put } = solids(face);
  const quilt = quiltTex(4);
  quilt.wrapS = quilt.wrapT = THREE.RepeatWrapping;
  const quiltM = new THREE.MeshLambertMaterial({ map: quilt, side: THREE.DoubleSide, emissive: 0x16141a });
  const sheetM = L(0x3b62b8, { side: THREE.DoubleSide, emissive: 0x060a18 });
  // a broom handle each side of the doorway, leaning together at the top, and the line over them
  const wood = L(0xb98a54);
  const ridge = (z: number) => TOP - Math.sin((z / D) * Math.PI) * 0.06;
  [-1, 1].forEach((s) => (cyl(0.02, 0.02, TOP + 0.3, wood, s * 0.41, 0.8, D + 0.03).rotation.z = s * 0.56));
  // the roof: over the line and down to the floor each side, in folds, its hem ruffled on the carpet
  [-1, 1].forEach((s) => {
    const fold = (u: number, v: number, amp: number) => Math.sin(u * 21 + s * 2) * amp * v + Math.sin(u * 9 + 1) * amp * 0.8 * v;
    const sideSheet = (m: THREE.Material, off: number, z0: number, z1: number, drop: number) =>
      add(
        cloth(26, 14, (u, v) => {
          const k = (1 - v) * drop;
          const z = z0 + u * (z1 - z0);
          const sag = Math.sin(k * Math.PI) * 0.1;
          return [s * (off + k * HALF - sag + fold(u, k, 0.028)), Math.max(0.012, ridge(z) * (1 - k) + off - sag * 0.35 + fold(u, k, 0.01)), z];
        }, (z1 - z0) / 0.9, 1.5 * drop),
        m, 0, 0, 0, 0, face,
      );
    sideSheet(sheetM, 0.0, 0.02, D - 0.02, 1);
    // the quilt over it, not quite straight: further down one side than the other
    sideSheet(quiltM, 0.022, 0.12, D + 0.05, s > 0 ? 0.9 : 0.66);
  });
  // the front: each half hung from the line and pulled aside, so the doorway's an arch between them
  const HW = 0.31;
  const HH = 0.92;
  [-1, 1].forEach((s) => {
    add(
      cloth(12, 16, (u, v) => {
        const y = v * (TOP - 0.03);
        const outer = HALF * (1 - y / TOP);
        // the inner edge: gathered to the side low down, meeting the middle at the top
        const open = y < HH ? HW * Math.sqrt(Math.max(0, 1 - Math.pow(y / HH, 3.2))) : 0;
        const x = Math.min(outer, open) + (outer - Math.min(outer, open)) * u;
        return [s * x, y + 0.012, D - 0.02 + Math.sin(u * 15 + y * 2) * 0.022 * (1 - v * 0.6)];
      }, 0.7, 1.35),
      quiltM, 0, 0, 0, 0, face,
    );
  });
  // inside: dark, and the static at the back
  const glowIn = new THREE.Shape([new THREE.Vector2(-0.62, 0), new THREE.Vector2(0.62, 0), new THREE.Vector2(0.22, 1.02), new THREE.Vector2(-0.22, 1.02)]);
  const pane = new THREE.ShapeGeometry(glowIn);
  const puv = pane.attributes.uv;
  for (let i = 0; i < puv.count; i++) puv.setXY(i, (puv.getX(i) + 0.62) / 1.24, puv.getY(i) / 1.02);
  add(pane, stat, 0, 0, BACK, 0, face);
  light(face, 0x8fa8ff, 0, 0.45, D - 0.08, 1.3);
  // fairy lights along the front edges, warm, every third in the room's colors
  const bulbs = [0xffe2a0, 0xffe2a0, PARTY_HEX[0], 0xffe2a0, 0xffe2a0, PARTY_HEX[1]];
  const wire: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const k = i / 8 - 1;
    const y = TOP * (1 - Math.abs(k) * 0.8) + 0.03 - Math.abs(Math.sin(k * Math.PI * 4)) * 0.045;
    const p = new THREE.Vector3(k * 0.8 * HALF, y, D + 0.06);
    wire.push(p);
    put(new THREE.SphereGeometry(0.02, 6, 5), new THREE.MeshBasicMaterial({ color: bulbs[i % 6], fog: false }), p.x, p.y - 0.022, p.z);
    if (i % 2 === 0) light(face, bulbs[i % 6], p.x, p.y - 0.02, p.z + 0.01, 0.2, 0.55);
  }
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wire), 50, 0.005, 4), L(0x1c2a1c), 0, 0, 0, 0, face);
  // pillows: fat ones, heaped each side of the door
  const pillow = (hex: number, x: number, y: number, z: number, w: number, tilt: number, turn: number) => {
    const g = new THREE.BoxGeometry(w, 0.2, w * 0.72, 8, 3, 8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = (p.getX(i) / w) * 2;
      const b = (p.getZ(i) / (w * 0.72)) * 2;
      p.setY(i, p.getY(i) * (0.16 + 0.84 * Math.sqrt(Math.max(0, (1 - a * a) * (1 - b * b)))));
      p.setX(i, p.getX(i) * (1 - 0.1 * (1 - b * b)));
      p.setZ(i, p.getZ(i) * (1 - 0.1 * (1 - a * a)));
    }
    g.computeVertexNormals();
    const m = add(g, L(hex, { emissive: new THREE.Color(hex).multiplyScalar(0.08) }), x, y, z, 0, face);
    m.rotation.set(tilt, turn, 0);
  };
  pillow(PARTY_HEX[3], -0.72, 0.09, D + 0.1, 0.5, 0, 0.3);
  pillow(PARTY_HEX[0], -0.7, 0.25, D + 0.06, 0.44, 0.12, -0.2);
  pillow(0xfff4dc, 0.74, 0.09, D + 0.08, 0.5, 0, -0.35);
  pillow(PARTY_HEX[1], 0.62, 0.24, D + 0.04, 0.4, 0.5, 0.2);
  // a cardboard sign hung from the ridge, a keyboard left on the floor with its cord running in
  const sign = canvasTexture(80, 44, (g) => {
    px(g, '#c49a62', 0, 0, 80, 44);
    px(g, '#a87f4c', 0, 40, 80, 4);
    g.fillStyle = '#2a1a12';
    g.textAlign = 'center';
    g.font = 'bold 17px monospace';
    g.fillText('FORT', 40, 20);
    g.font = 'bold 11px monospace';
    g.fillText('PLAYERS ONLY', 40, 34);
  });
  const board = box(0.42, 0.23, 0.012, L(0xffffff, { map: sign }), 0.02, 1.13, D + 0.075, 0, face);
  board.rotation.z = -0.07;
  const keys = canvasTexture(64, 24, (g) => {
    px(g, '#3a3e4a', 0, 0, 64, 24);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 15; c++) px(g, '#e8e4d8', 2 + c * 4, 2 + r * 4, 3, 3);
    // W A S D, worn in the party's colors, and the space bar
    ([[2, 1, 0], [1, 2, 1], [2, 2, 1], [3, 2, 1]] as const).forEach(([c, r, k]) => px(g, k ? '#ff5fa8' : '#ffd23f', 2 + c * 4, 2 + r * 4, 3, 3));
    px(g, '#e8e4d8', 18, 18, 27, 3);
  });
  const board2 = round(0.3, 0.025, 0.115, 0.01, glossy(0x3a3e4a, { glow: 0.15 }), 0.3, 0.02, D + 0.34);
  board2.rotation.y = 0.35;
  const caps = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.1), L(0xffffff, { map: keys }));
  caps.rotation.x = -Math.PI / 2;
  caps.position.y = 0.0135;
  board2.add(caps);
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.28, 0.02, D + 0.29), new THREE.Vector3(0.05, 0.012, D + 0.38), new THREE.Vector3(0.12, 0.012, D + 0.1), new THREE.Vector3(0.02, 0.012, BACK + 0.05)]), 20, 0.007, 5), L(0x16181e), 0, 0, 0, 0, face);
  return { back: BACK, front: D };
}
