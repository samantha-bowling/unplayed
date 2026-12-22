import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { PARTY } from '../partyArt';
import type { RoomKit } from './kit';

/** The party room's rented and borrowed things (Sam, 2026-12-22: realism where it makes sense): folding chairs, kids'
 * stacking chairs, and everybody's beige PC. Each is built standing on its parent's floor, facing +z. */
type Kit = Pick<RoomKit, 'L' | 'add' | 'box'>;

const rod = ({ add }: Kit, g: THREE.Object3D, m: THREE.Material, pts: Array<[number, number, number]>, r = 0.013, seg = 16) =>
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.12), seg, r, 6), m, 0, 0, 0, 0, g);

/** A panel `w` x `h` with rounded corners, `d` thick. */
const slab = (w: number, h: number, d: number, r: number) => {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -d / 2);
  return g;
};

/** A steel folding chair, painted `hex`: a bent-tube frame, the crossing back legs, a pressed seat and back. */
export function foldingChair(kit: Kit, g: THREE.Object3D, hex: number) {
  const { L, add, box } = kit;
  const paint = L(hex);
  const steel = L(0x9aa2ae);
  [-1, 1].forEach((s) => {
    rod(kit, g, steel, [[s * 0.2, 0, 0.26], [s * 0.2, 0.44, 0.02], [s * 0.2, 0.86, -0.21]]);
    rod(kit, g, steel, [[s * 0.17, 0, -0.26], [s * 0.17, 0.42, 0.14]]);
    add(new THREE.CylinderGeometry(0.018, 0.02, 0.04, 6), L(0x22242a), s * 0.2, 0.02, 0.255, 0, g);
    add(new THREE.CylinderGeometry(0.018, 0.02, 0.04, 6), L(0x22242a), s * 0.17, 0.02, -0.255, 0, g);
  });
  rod(kit, g, steel, [[-0.2, 0.86, -0.21], [-0.14, 0.9, -0.23], [0.14, 0.9, -0.23], [0.2, 0.86, -0.21]]);
  box(0.34, 0.02, 0.02, steel, 0, 0.16, -0.12, 0, g);
  const seat = add(slab(0.4, 0.38, 0.018, 0.07), paint, 0, 0.45, 0.0, 0, g);
  seat.rotation.x = -Math.PI / 2 + 0.05;
  const back = add(slab(0.39, 0.2, 0.016, 0.05), paint, 0, 0.75, -0.16, 0, g);
  back.rotation.x = -0.45;
}

/** A kids' molded stacking chair: one curved shell on four splayed steel legs. */
export function kidsChair(kit: Kit, g: THREE.Object3D, hex: number) {
  const { L, add } = kit;
  const shell = L(hex, { side: THREE.DoubleSide });
  const prof: Array<[number, number]> = [[0.17, 0.315], [0.15, 0.335], [0.05, 0.325], [-0.08, 0.325], [-0.14, 0.35], [-0.17, 0.42], [-0.185, 0.55], [-0.2, 0.7]];
  const pos: number[] = [];
  const N = 8;
  const at = (i: number, j: number): [number, number, number] => {
    const [z, y] = prof[i];
    const u = (j / N) * 2 - 1;
    const w = 0.17 * (i === prof.length - 1 ? 0.8 : i === 0 ? 0.88 : 1);
    return [u * w, y + (i < 5 ? u * u * 0.025 : -(i === prof.length - 1 ? u * u * 0.03 : 0)), z + (i >= 5 ? u * u * 0.04 : 0)];
  };
  for (let i = 0; i < prof.length - 1; i++)
    for (let j = 0; j < N; j++) {
      const [a, b, c, d] = [at(i, j), at(i, j + 1), at(i + 1, j), at(i + 1, j + 1)];
      pos.push(...a, ...b, ...c, ...b, ...d, ...c);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  add(geo, shell, 0, 0, 0, 0, g);
  const steel = L(0xb4bac4);
  [-1, 1].forEach((s) => rod(kit, g, steel, [[s * 0.17, 0, 0.17], [s * 0.13, 0.31, 0.1], [s * 0.13, 0.31, -0.1], [s * 0.17, 0, -0.19]], 0.011));
}

const BEIGE = '#d9d0b4';
const beigeNoise = (g: CanvasRenderingContext2D, W: number, H: number, seed: number) => {
  const r = seeded(seed);
  px(g, BEIGE, 0, 0, W, H);
  for (let i = 0; i < (W * H) / 14; i++) px(g, r() < 0.5 ? 'rgba(120,105,60,0.13)' : 'rgba(255,250,230,0.2)', Math.floor(r() * W), Math.floor(r() * H), 1 + Math.floor(r() * 2), 1);
};
/** Made-up stickers, tropes only: a smiley, a bolt, a star, a checkered flag strip. */
const sticker = (g: CanvasRenderingContext2D, k: number, x: number, y: number, s: number, tilt: number) => {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.fillStyle = '#ffffff';
  if (k === 0) {
    g.beginPath();
    g.arc(0, 0, s, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = PARTY[3];
    g.beginPath();
    g.arc(0, 0, s * 0.82, 0, Math.PI * 2);
    g.fill();
    px(g, '#1b1c22', -s * 0.35, -s * 0.35, s * 0.2, s * 0.35);
    px(g, '#1b1c22', s * 0.15, -s * 0.35, s * 0.2, s * 0.35);
    px(g, '#1b1c22', -s * 0.4, s * 0.25, s * 0.8, s * 0.15);
  } else if (k === 1) {
    px(g, '#1b1c22', -s, -s * 0.8, s * 2, s * 1.6);
    g.fillStyle = PARTY[3];
    g.beginPath();
    [[0.2, -0.7], [-0.5, 0.15], [-0.05, 0.15], [-0.2, 0.7], [0.5, -0.15], [0.05, -0.15]].forEach(([a, b]) => g.lineTo(a * s, b * s));
    g.fill();
  } else if (k === 2) {
    g.fillStyle = PARTY[0];
    g.beginPath();
    for (let i = 0; i < 10; i++) g.lineTo(Math.sin((i / 5) * Math.PI) * s * (i % 2 ? 0.45 : 1), -Math.cos((i / 5) * Math.PI) * s * (i % 2 ? 0.45 : 1));
    g.fill();
  } else for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) px(g, (i + j) % 2 ? '#1b1c22' : '#ffffff', (i - 3) * s * 0.4, (j - 1) * s * 0.4, s * 0.4 + 1, s * 0.4 + 1);
  g.restore();
};

/** A CRT monitor on its tilting foot: a deep bezel round the glass (the screen's own mesh goes at z 0.176), the tube's
 * hump tapering back behind it, vents over the top, ports, a label and stickers on the back. `k` picks its stickers. */
export function crt(kit: Kit, g: THREE.Object3D, k: number, screen: THREE.Material) {
  const { L, add, box } = kit;
  const skin = L(0xffffff, { map: canvasTexture(64, 48, (c, W, H) => beigeNoise(c, W, H, k + 3)) });
  const dark = L(0xa89e80);
  // foot
  add(new THREE.CylinderGeometry(0.13, 0.15, 0.025, 16), skin, 0, 0.013, 0, 0, g);
  add(new THREE.CylinderGeometry(0.07, 0.1, 0.035, 12), dark, 0, 0.04, 0, 0, g);
  // the front half: a frame round the glass, its lip sloping in to it
  const [w, h, y] = [0.46, 0.39, 0.25];
  box(w, h, 0.17, skin, 0, y, 0.075, 0, g);
  [-1, 1].forEach((s) => {
    box(0.045, h, 0.025, skin, s * (w / 2 - 0.0225), y, 0.17, 0, g);
    box(w, s < 0 ? 0.075 : 0.045, 0.025, skin, 0, y + s * (h / 2 - (s < 0 ? 0.0375 : 0.0225)), 0.17, 0, g);
  });
  add(new THREE.PlaneGeometry(w - 0.09, h - 0.12), screen, 0, y + 0.015, 0.166, 0, g);
  // power light, button, two dials
  box(0.03, 0.018, 0.012, dark, 0.17, y - 0.16, 0.185, 0, g);
  box(0.01, 0.008, 0.006, L(0x5aff7a, { emissive: 0x38c050 }), 0.13, y - 0.16, 0.184, 0, g);
  [-0.17, -0.14].forEach((x) => (add(new THREE.CylinderGeometry(0.009, 0.009, 0.01, 8), dark, x, y - 0.16, 0.185, 0, g).rotation.x = Math.PI / 2));
  // the back: a four-sided hump, narrowing
  const hump = new THREE.CylinderGeometry(0.17, 0.305, 0.24, 4, 1, false, Math.PI / 4);
  const back = canvasTexture(128, 64, (c, W, H) => {
    beigeNoise(c, W, H, k + 9);
    // each side of it gets a quarter of the picture; vents near the wide end
    for (let q = 0; q < 4; q++) for (let i = 0; i < 9; i++) px(c, '#4a4434', q * 32 + 6 + i * 2.4, 30, 1, 22);
  });
  const hm = add(hump, L(0xffffff, { map: back }), 0, y, -0.13, 0, g);
  hm.rotation.x = -Math.PI / 2;
  hm.scale.set(1, 1, 0.86);
  const plate = canvasTexture(64, 56, (c, W, H) => {
    beigeNoise(c, W, H, k + 14);
    px(c, '#e8e6dc', 6, 6, 26, 15);
    for (let i = 0; i < 5; i++) px(c, '#6a6a6a', 8, 8 + i * 2.5, 12 + ((i * 7 + k) % 10), 1);
    px(c, '#22242a', 40, 40, 14, 9);
    px(c, '#2f5fc0', 8, 41, 18, 7);
    for (let i = 0; i < 6; i++) px(c, '#101218', 10 + i * 2.5, 43, 1, 1);
    sticker(c, k % 4, 47, 17, 9, 0.2 - k * 0.15);
  });
  box(0.25, 0.21, 0.02, [skin, skin, skin, skin, skin, L(0xffffff, { map: plate })], 0, y, -0.255, 0, g);
  // one more sticker on its side
  const st = canvasTexture(24, 24, (c) => {
    c.clearRect(0, 0, 24, 24);
    sticker(c, (k + 2) % 4, 12, 12, 9, 0.3);
  });
  const sm = add(new THREE.PlaneGeometry(0.11, 0.11), L(0xffffff, { map: st, transparent: true, alphaTest: 0.5 }), w / 2 + 0.002, y + 0.07, 0.08, Math.PI / 2, g);
  void sm;
}

/** A keyboard with its keys, and a ball mouse on a mat, its cord off to the back. */
export function keysAndMouse(kit: Kit, g: THREE.Object3D, z: number, hex: number) {
  const { L, add, box } = kit;
  const keys = canvasTexture(80, 28, (c, W, H) => {
    px(c, '#c9c0a2', 0, 0, W, H);
    for (let j = 0; j < 5; j++)
      for (let x = 3; x < W - 3; ) {
        const wide = j === 4 && x > 18 && x < 24;
        const kw = wide ? 26 : (x * 3 + j * 5) % 11 === 0 ? 6 : 3;
        px(c, j === 0 || x > 62 ? '#aaa186' : '#efe8d0', x, 3 + j * 5, kw, 4);
        x += kw + 1;
      }
  });
  const m = L(0xd9d0b4);
  const b = box(0.42, 0.022, 0.15, [m, m, L(0xffffff, { map: keys }), m, m, m], 0, 0.016, z, 0, g);
  b.rotation.x = 0.07;
  add(slab(0.2, 0.18, 0.002, 0.02), L(hex), 0.34, 0.004, z, 0, g).rotation.x = -Math.PI / 2;
  const mouse = add(new THREE.SphereGeometry(0.05, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), m, 0.34, 0.006, z + 0.01, 0, g);
  mouse.scale.set(0.62, 0.6, 1);
  box(0.001, 0.006, 0.03, L(0x6a634e), 0.34, 0.035, z - 0.02, 0, g);
  rod(kit, g, m, [[0.34, 0.015, z - 0.04], [0.36, 0.008, z - 0.14], [0.27, 0.008, z - 0.24]], 0.004, 10);
}

/** Its tower: drives, a floppy, vents, buttons on the front (+z); ports and a fan behind. */
export function pcTower(kit: Kit, g: THREE.Object3D, k: number) {
  const { L, box } = kit;
  const T = 100;
  const front = canvasTexture(0.2 * T * 2, 0.44 * T * 2, (c, W, H) => {
    beigeNoise(c, W, H, k + 21);
    const edge = (x: number, y: number, w: number, h: number) => {
      px(c, '#8d8468', x, y, w, h);
      px(c, '#e8e0c6', x + 1, y + 1, w - 2, h - 2);
    };
    edge(4, 5, W - 8, 11);
    px(c, '#3a3a3a', W - 12, 12, 5, 2);
    edge(4, 18, W - 8, 11);
    edge(9, 32, W - 14, 7);
    px(c, '#1b1c22', 12, 35, W - 22, 1);
    c.fillStyle = '#b0a688';
    c.beginPath();
    c.arc(W / 2, 50, 4, 0, 7);
    c.fill();
    px(c, '#5aff7a', W / 2 - 9, 58, 3, 2);
    px(c, '#ffb02e', W / 2 + 6, 58, 3, 2);
    for (let i = 0; i < 7; i++) px(c, '#7a7258', 7, 66 + i * 3, W - 14, 1);
  });
  const back = canvasTexture(40, 88, (c, W, H) => {
    beigeNoise(c, W, H, k + 31);
    px(c, '#1b1c22', 5, 5, 14, 12);
    px(c, '#6a634e', 22, 5, 12, 12);
    for (let i = 0; i < 4; i++) px(c, ['#8a4ab0', '#3a9a5a', '#2f5fc0', '#c04a8a'][i], 5 + i * 8, 24, 6, 5);
    for (let i = 0; i < 6; i++) {
      px(c, '#8d8468', 5, 38 + i * 7, 30, 5);
      px(c, i % 2 ? '#a89e80' : '#b8bcc4', 6, 39 + i * 7, 28, 3);
    }
  });
  const side = canvasTexture(84, 88, (c, W, H) => {
    beigeNoise(c, W, H, k + 41);
    sticker(c, k % 4, 26, 30, 11, -0.25);
    sticker(c, (k + 1) % 4, 54, 52, 10, 0.3);
    if (k % 2) sticker(c, (k + 2) % 4, 30, 66, 8, 0.1);
  });
  const sm = L(0xffffff, { map: side });
  const top = L(0xd9d0b4);
  box(0.2, 0.44, 0.42, [sm, sm, top, top, L(0xffffff, { map: front }), L(0xffffff, { map: back })], 0, 0.23, 0, 0, g);
  [-1, 1].forEach((s) => box(0.03, 0.015, 0.4, L(0x3a3a3a), s * 0.08, 0.008, 0, 0, g));
}

/** A paper tablecloth hanging to a scalloped, pinked edge: one side of it, `w` along and `h` down, in the room's colors. */
export const clothTex = (w: number, h: number, hex: string) =>
  canvasTexture(Math.round(w * 80), Math.round(h * 80), (g, W, H) => {
    g.clearRect(0, 0, W, H);
    const n = Math.round(W / 16);
    g.fillStyle = hex;
    g.fillRect(0, 0, W, H - 8);
    for (let i = 0; i < n; i++) {
      g.beginPath();
      g.arc(((i + 0.5) * W) / n, H - 9, W / n / 2, 0, Math.PI * 2);
      g.fill();
    }
    // creases from the packet, dots along the hem, folds of shade
    for (let x = 0; x < W; x += 44) {
      px(g, 'rgba(255,255,255,0.18)', x, 0, 1, H - 12);
      px(g, 'rgba(0,0,0,0.12)', x + 1, 0, 6, H - 12);
    }
    for (let i = 0; i < n; i++) px(g, PARTY[(i % 3) + (i % 3 ? 1 : 0)], ((i + 0.5) * W) / n - 2, H - 15, 4, 4);
  });
