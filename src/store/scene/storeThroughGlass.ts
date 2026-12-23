import * as THREE from 'three';
import { storefrontPaneTexture } from '../engine/exteriorSurfaces';
import { neonWordTexture } from '../engine/neon';
import {
  aisleSignTexture,
  carpetTexture,
  ceilingTexture,
  counterFrontTexture,
  counterTopTexture,
  laminateTexture,
  trofferTexture,
  wainscotTexture,
  wallPaintTexture,
} from '../engine/surfaces';
import { canvasTexture, px } from '../engine/textures';
import type { Phase } from '../engine/timeOfDay';
import { seeded } from '../lib/picker';
import { createClerk, type ClerkController } from './clerkRig';
import { SPINE_KINDS, SPINE_LIFT, spineGeometry, spineTexture } from './storeDetail';

/**
 * The store as you see it from the parking lot: a small real room behind the glass instead of a painting on it, so
 * the shelves slide past each other as you walk up. Laid out like the sales floor (aisles left and center, SAM's
 * counter on the right), but only as much of it as shows through two windows and a door.
 *
 * It carries its own light (unlit materials, dimmed or raised with the hour), so it costs the lot no extra lamps.
 */

/** How bright the room looks from outside: the darker it is out there, the more it glows. */
const GLOW: Record<Phase, number> = { night: 1, dusk: 0.92, dawn: 0.74, day: 0.58 };

const FLOOR = 0.19;
const HALF_W = 6.2;
const TOP = 3.05;
const DEPTH = 10;
/** How thick the storefront's own wall is (exterior.ts). */
const FACADE = 0.3;
/** Each aisle fixture: where it stands, its sign and the colors of its stock. */
const FIXTURES = [
  { x: -4.1, name: 'ACTION', bg: '#ff6b5a', stock: ['#d8342f', '#ff9f43', '#8a2030', '#f6f3ea', '#3a3a48'] },
  { x: -1.5, name: 'RPG', bg: '#c890ff', stock: ['#8f4ac8', '#ef5dff', '#4a3a9a', '#ffd866', '#2a6f9a'] },
  { x: 1.1, name: 'PUZZLE', bg: '#5ae0c4', stock: ['#2ed3b7', '#5ac8fa', '#a3f7bf', '#ffd866', '#1d6f8a'] },
];
const FIX_FRONT = -3.3;
const FIX_LEN = 5;
const SHELF_Y = [0.36, 0.72, 1.08, 1.44];

/** A shelf end from across the lot: white slatwall with four ledges of cases facing out, like the ones inside. */
const endFace = (f: (typeof FIXTURES)[number]) =>
  canvasTexture(48, 100, (g, w, h) => {
    const rnd = seeded(f.name.length * 31);
    px(g, '#e6e2d6', 0, 0, w, h);
    for (let y = 5; y < h - 8; y += 6) px(g, '#a8a498', 3, y, w - 6, 1);
    px(g, f.bg, 0, 0, 1, h);
    px(g, f.bg, w - 1, 0, 1, h);
    px(g, f.bg, 6, 4, w - 12, 8);
    px(g, '#f6f3ea', 7, 6, w - 14, 4);
    px(g, '#1b1c22', 14, 7, w - 28, 2);
    for (let r = 0; r < 4; r++) {
      const y = 18 + r * 18;
      for (let q = 0; q < 4; q++) {
        px(g, f.stock[Math.floor(rnd() * f.stock.length)], 5 + q * 10, y, 8, 12);
        px(g, f.stock[Math.floor(rnd() * f.stock.length)], 6 + q * 10, y + 2 + Math.floor(rnd() * 3), 6, 4);
        px(g, '#f6f3ea', 6 + q * 10, y + 9, 6, 1);
      }
      px(g, f.bg, 3, y + 12, w - 6, 2);
    }
    px(g, f.bg, 0, h - 7, w, 7);
  });

export interface StoreThroughGlass {
  setPhase(phase: Phase): void;
  /** 0 shut .. 1 swung in; `left` is that leaf alone, nosed open by somebody shorter. */
  setDoors(open: number, left?: number): void;
  update(dt: number, t: number): void;
  /** Bring SAM in behind the counter (once her model has downloaded). */
  staff(): void;
  dispose(): void;
}

export function buildStoreThroughGlass(scene: THREE.Scene, trim: THREE.Material, chrome: THREE.Material): StoreThroughGlass {
  const room = new THREE.Group();
  scene.add(room);
  const lit: Array<{ m: THREE.MeshBasicMaterial; k: number }> = [];
  /** Lit by the room itself; `k` is how much of the ceiling light this surface catches. */
  const mat = (map: THREE.Texture | null, k = 1, extra: THREE.MeshBasicMaterialParameters = {}) => {
    const m = new THREE.MeshBasicMaterial({ map, fog: false, ...extra });
    lit.push({ m, k });
    return m;
  };
  const put = <M extends THREE.Material | THREE.Material[]>(geo: THREE.BufferGeometry, m: M, x: number, y: number, z: number, ry = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.y = ry;
    room.add(o);
    return o;
  };
  const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x: number, y: number, z: number) => put(new THREE.BoxGeometry(w, h, d), m, x, y, z);

  // the shell: carpet, drop ceiling with its lights, teal walls over wood paneling with the pink stripe between
  put(new THREE.PlaneGeometry(HALF_W * 2, DEPTH), mat(carpetTexture(HALF_W * 2, DEPTH), 0.95), 0, FLOOR, -DEPTH / 2).rotation.x = -Math.PI / 2;
  put(new THREE.PlaneGeometry(HALF_W * 2, DEPTH), mat(ceilingTexture(HALF_W * 2, DEPTH), 0.72), 0, TOP, -DEPTH / 2).rotation.x = Math.PI / 2;
  const tube = mat(trofferTexture(), 1.25);
  for (const x of [-4.8, -1.6, 1.6, 4.8]) for (const z of [-1.8, -4.4, -7]) put(new THREE.PlaneGeometry(1.2, 0.6), tube, x, TOP - 0.012, z).rotation.x = Math.PI / 2;
  const side = (len: number, k: number, x: number, z: number, ry: number) => {
    const paint = wallPaintTexture();
    const wood = wainscotTexture();
    [paint, wood].forEach((t) => (t.wrapS = t.wrapT = THREE.RepeatWrapping));
    paint.repeat.set(len / 1.2, 1.6);
    wood.repeat.set(len / 0.6, 1);
    const at = (h: number, y: number, m: THREE.MeshBasicMaterial, out: number) => put(new THREE.PlaneGeometry(len, h), m, x + Math.sin(ry) * out, y, z + Math.cos(ry) * out, ry);
    at(TOP - 1.05, (TOP + 1.05) / 2, mat(paint, k), 0);
    at(1.05 - FLOOR, (1.05 + FLOOR) / 2, mat(wood, k), 0);
    at(0.07, 1.07, mat(null, k * 0.8, { color: 0xef5dff }), 0.012).material.userData.base = 0xef5dff;
  };
  side(HALF_W * 2, 0.95, 0, -DEPTH, 0);
  // the side walls start behind the facade: the ends of its window openings are at this same x
  const deep = DEPTH - FACADE;
  side(deep, 0.75, -HALF_W, -FACADE - deep / 2, Math.PI / 2);
  side(deep, 0.75, HALF_W, -FACADE - deep / 2, -Math.PI / 2);

  // three aisle fixtures end-on to the street, each with its slatwall end like the real ones
  const laminate = mat(laminateTexture('#b4ad9c'), 0.8);
  const back = mat(laminateTexture('#6a6472'), 0.62);
  const casing = mat(laminateTexture('#c4baa2'), 0.72);
  const upright = mat(laminateTexture('#dcd8cb'), 0.8);
  const step = 0.072;
  const n = Math.floor((FIX_LEN - 0.1) / step);
  const rnd = seeded(1994);
  const slots: Array<{ kind: number; at: THREE.Matrix4; color: THREE.Color }> = [];
  const dummy = new THREE.Object3D();
  FIXTURES.forEach((f) => {
    const mid = FIX_FRONT - FIX_LEN / 2;
    box(0.1, 1.6, FIX_LEN, back, f.x, FLOOR + 0.8, mid);
    box(0.84, 0.16, FIX_LEN, casing, f.x, FLOOR + 0.08, mid);
    SHELF_Y.forEach((y) => box(0.72, 0.025, FIX_LEN, laminate, f.x, FLOOR + y - 0.15, mid));
    box(0.95, 2, 0.12, [upright, upright, upright, upright, mat(endFace(f), 0.98), upright], f.x, FLOOR + 1, FIX_FRONT + 0.06);
    for (const s of [-1, 1])
      for (const y of SHELF_Y)
        for (let i = 0; i < n; i++) {
          if (rnd() < 0.06) continue; // a gap where something is rented out
          dummy.position.set(f.x + s * 0.24, FLOOR + y - 0.018, FIX_FRONT - 0.09 - i * step);
          dummy.rotation.y = s > 0 ? 0 : Math.PI;
          dummy.scale.set(1, 0.94 + rnd() * 0.1, 1.65);
          dummy.updateMatrix();
          slots.push({ kind: Math.floor(rnd() * SPINE_KINDS), at: dummy.matrix.clone(), color: new THREE.Color(f.stock[Math.floor(rnd() * f.stock.length)]).multiplyScalar(SPINE_LIFT * (0.72 + y * 0.18)) });
        }
    const sign = mat(aisleSignTexture(f.name, f.bg), 0.95);
    put(new THREE.PlaneGeometry(1, 0.36), sign, f.x, 2.6, FIX_FRONT + 0.02);
  });
  const print = mat(spineTexture());
  for (let k = 0; k < SPINE_KINDS; k++) {
    const mine = slots.filter((s) => s.kind === k);
    const games = new THREE.InstancedMesh(spineGeometry(k), print, mine.length);
    mine.forEach((s, i) => {
      games.setMatrixAt(i, s.at);
      games.setColorAt(i, s.color);
    });
    room.add(games);
  }

  // SAM's counter, side-on to the door, with the monitor she isn't looking at
  const COUNTER = { x: 4.35, z: -2.5, len: 3 };
  const top = mat(counterTopTexture(), 0.95);
  box(COUNTER.len, 0.95, 0.6, [casing, casing, casing, casing, mat(counterFrontTexture(COUNTER.len, false), 0.85), casing], COUNTER.x, FLOOR + 0.475, COUNTER.z);
  box(COUNTER.len + 0.1, 0.05, 0.7, top, COUNTER.x, FLOOR + 0.97, COUNTER.z);
  const crt = (x: number, y: number, z: number, ry: number, glass: THREE.Material) => {
    const o = new THREE.Group();
    o.position.set(x, y, z);
    o.rotation.y = ry;
    const part = (w: number, h: number, d: number, m: THREE.Material, py: number, pz: number) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      p.position.set(0, py, pz);
      o.add(p);
    };
    part(0.5, 0.42, 0.12, casing, 0.27, 0.16);
    part(0.38, 0.32, 0.3, casing, 0.26, -0.04);
    part(0.3, 0.06, 0.26, casing, 0.03, 0.02);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.29), glass);
    s.position.set(0, 0.28, 0.222);
    o.add(s);
    room.add(o);
  };
  crt(3.35, FLOOR + 1, COUNTER.z - 0.05, 0.5, mat(canvasTexture(24, 18, (g) => {
    px(g, '#0c2018', 0, 0, 24, 18);
    for (let y = 2; y < 16; y += 2) px(g, '#5ae08a', 2, y, 6 + ((y * 7) % 13), 1);
  }), 1.2));
  // her neon, on the wall behind
  const neon = put(new THREE.PlaneGeometry(2.6, 0.65), new THREE.MeshBasicMaterial({ map: neonWordTexture('UNPLAYED', { color: 'rgba(239,93,255,0.95)', core: '#ffe2ff', width: 7 }, { w: 512, h: 128 }), transparent: true, depthWrite: false, fog: false }), 4, 2.2, -DEPTH + 0.05);
  neon.renderOrder = 1;

  // the window display: a carpeted step, a demo machine running a game nobody is playing, three big boxes
  const stepTop = mat(null, 0.9, { color: 0x5a2f6a });
  stepTop.userData.base = 0x5a2f6a;
  box(4.3, 0.3, 0.6, stepTop, -3.9, FLOOR + 0.15, -0.72);
  const demo = canvasTexture(32, 24, (g) => {
    px(g, '#141038', 0, 0, 32, 24);
    for (let i = 0; i < 14; i++) px(g, i % 3 ? '#8a90c8' : '#ffffff', (i * 11) % 32, (i * 7) % 24, 1, 1);
    px(g, '#5ac8fa', 14, 17, 4, 3);
    px(g, '#a3f7bf', 15, 15, 2, 2);
    ['#ff3c38', '#ffd866', '#ef5dff'].forEach((c, i) => px(g, c, 5 + i * 8, 5 + (i % 2) * 3, 4, 3));
  });
  demo.wrapS = demo.wrapT = THREE.RepeatWrapping;
  crt(-3.3, FLOOR + 0.3, -0.75, 0.12, mat(demo, 1.25));
  ([[-5.15, '#d8342f'], [-4.75, '#ffd866'], [-2.5, '#2ed3b7']] as const).forEach(([x, c], i) => {
    const face = canvasTexture(20, 26, (g) => {
      px(g, c, 0, 0, 20, 26);
      px(g, '#f6f3ea', 2, 2, 16, 4);
      px(g, '#1b1c22', 3, 8, 14, 13);
      px(g, i % 2 ? '#ef5dff' : '#5ac8fa', 6 + i, 11, 6, 7);
    });
    const edge = mat(null, 0.7, { color: c });
    edge.userData.base = c;
    box(0.3, 0.38, 0.09, [edge, edge, edge, edge, mat(face, 1), edge], x, FLOOR + 0.49, -0.72).rotation.set(-0.12, i % 2 ? -0.2 : 0.15, 0);
  });

  // the glass itself: thin, tinted, with the sky in it
  const texs = new Map<string, THREE.Texture>();
  const pane = (kind: 'window' | 'door') => {
    const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    m.userData.seeThrough = true;
    return {
      m,
      paint(phase: Phase) {
        const key = `${phase}:${kind}`;
        if (!texs.has(key)) texs.set(key, storefrontPaneTexture(phase, kind));
        m.map = texs.get(key)!;
        m.needsUpdate = true;
      },
    };
  };
  const winGlass = pane('window');
  const doorGlass = pane('door');
  for (const x of [-3.9, 3.9]) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.4), winGlass.m);
    g.position.set(x, 1.5, 0.02);
    g.renderOrder = 2;
    scene.add(g);
  }

  // two glass doors on their closers, a rail across each at hand height; they swing in ahead of you
  const leaves = [-1, 1].map((s) => {
    const leaf = new THREE.Group();
    leaf.position.set(s * 0.92, 0, 0);
    const part = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z = 0) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      p.position.set(-s * x, y, z);
      leaf.add(p);
    };
    part(0.07, 2.44, 0.05, trim, 0.035, 1.41);
    part(0.07, 2.44, 0.05, trim, 0.875, 1.41);
    part(0.77, 0.1, 0.05, trim, 0.455, 2.58);
    part(0.77, 0.2, 0.05, trim, 0.455, 0.29);
    part(0.05, 0.42, 0.05, chrome, 0.8, 1.22, 0.08);
    part(0.03, 0.03, 0.06, chrome, 0.8, 1.38, 0.05);
    part(0.03, 0.03, 0.06, chrome, 0.8, 1.06, 0.05);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(0.77, 2.14), doorGlass.m);
    g.position.set(-s * 0.455, 1.46, 0);
    g.renderOrder = 2;
    leaf.add(g);
    scene.add(leaf);
    return { leaf, s };
  });

  let sam: ClerkController | null = null;
  return {
    setPhase(phase) {
      const k0 = GLOW[phase];
      lit.forEach(({ m, k }) => m.color.set(m.userData.base ?? 0xffffff).multiplyScalar(k0 * k));
      winGlass.paint(phase);
      doorGlass.paint(phase);
    },
    setDoors(open, left = 0) {
      leaves.forEach(({ leaf, s }) => (leaf.rotation.y = -s * (s < 0 ? Math.max(open, left) : open) * 1.45));
    },
    staff() {
      if (sam) return;
      sam = createClerk();
      sam.holder.position.set(4.75, FLOOR, COUNTER.z - 0.75);
      sam.holder.rotation.y = -0.45;
      room.add(sam.holder);
    },
    update(dt, t) {
      demo.offset.y = Math.floor(t * 6) / 24;
      sam?.update(dt, t);
    },
    dispose() {
      sam?.dispose();
      texs.forEach((x) => x.dispose());
    },
  };
}
