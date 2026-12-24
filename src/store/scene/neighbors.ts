import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rollGrilleTexture, storefrontPaneTexture } from '../engine/exteriorSurfaces';
import { sfx } from '../engine/sfx';
import { canvasTexture, labelTexture, px } from '../engine/textures';
import type { Phase } from '../engine/timeOfDay';
import { seeded } from '../lib/picker';

/**
 * The shops on either side: a pizza parlor (11 AM to midnight) and a pawn shop (home by dinner). Each is a shallow real room
 * behind its glass, plainer and dimmer than the store so the UNPLAYED sign stays the thing you look at. After hours a
 * grille you can see through comes down over a dark room.
 *
 * No lamps are added to the lot: every surface has its light worked out once, when it's built, and whole rooms are
 * joined into a few meshes.
 */

export type NeighborKind = 'pizza' | 'pawn';

/** The pizza parlor opens at 11 AM on the player's own clock and shuts at midnight; the pawn shop goes by daylight. */
const PIZZA_OPENS = 11;
export const isOpen = (kind: NeighborKind, phase: Phase, at: Date) => (kind === 'pizza' ? at.getHours() >= PIZZA_OPENS : phase === 'day');

/** How bright an open shop looks from the lot: always a step under the store's own glow. */
const OPEN_LIGHT: Record<Phase, number> = { night: 0.66, dusk: 0.66, dawn: 0.6, day: 0.56 };
/** ...and a dark one: only what comes in off the street. */
const SHUT_LIGHT: Record<Phase, number> = { night: 0.1, dusk: 0.17, dawn: 0.24, day: 0.3 };
const SHUT_TINT = new THREE.Color('#a8b0e0');

/** The window opening in the front wall (exterior.ts leaves the hole). */
export const SHOP_WINDOW = { x0: 7, x1: 14, y0: 0.2, y1: 2.6 };
const FACADE = 0.3;
const FLOOR = 0.19;
const TOP = 3;
const DEPTH = 4.9;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Vec = [number, number, number];

// ---- light, worked out once per corner and kept in the geometry

interface Lamp { at: Vec; color: string; power: number }
/** `lit` goes dark with the shop, `glow` is a light itself (off when shut), `late` is the one left on after closing. */
type Kind = 'lit' | 'glow' | 'late';
interface Part { geo: THREE.BufferGeometry; map: THREE.Texture | null; kind: Kind }
interface Look { rot?: Vec; map?: THREE.Texture | null; kind?: Kind }

class Shop {
  readonly group = new THREE.Group();
  private parts: Part[] = [];
  private mats = new Map<string, { m: THREE.MeshBasicMaterial; kind: Kind }>();
  constructor(private lamps: Lamp[], private late: Lamp[], private ambient: number) {}

  put(geo: THREE.BufferGeometry, color: string, at: Vec, look: Look = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(look.rot ?? [0, 0, 0]))), V(1, 1, 1)));
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3));
    this.parts.push({ geo: g, map: look.map ?? null, kind: look.kind ?? 'lit' });
  }
  box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, look: Look & { fine?: number } = {}) {
    // big flat things are cut up, so a lamp can pool on them
    const cut = (s: number) => Math.max(1, Math.round(s / (look.fine ?? 0.7)));
    this.put(new THREE.BoxGeometry(w, h, d, cut(w), cut(h), cut(d)), color, [x, y, z], look);
  }
  /** Join everything put in so far into one group standing at `at`, and light it from there. */
  flush(at: Vec = [0, 0, 0], parent: THREE.Object3D = this.group) {
    const out = new THREE.Group();
    out.position.set(...at);
    parent.add(out);
    // where it really stands, for the light: parts hang off other parts
    const w = out.getWorldPosition(V(0, 0, 0));
    const spot: Vec = [w.x, w.y, w.z];
    const piles = new Map<string, Part[]>();
    this.parts.forEach((p) => {
      const key = `${p.kind}:${p.map?.uuid ?? ''}`;
      piles.set(key, [...(piles.get(key) ?? []), p]);
    });
    this.parts = [];
    piles.forEach((pile, key) => {
      const { map, kind } = pile[0];
      const geo = mergeGeometries(pile.map((p) => p.geo))!;
      pile.forEach((p) => p.geo.dispose());
      if (kind !== 'glow') this.bake(geo, spot, kind === 'late' ? this.late : this.lamps, kind === 'late' ? 0.05 : this.ambient);
      geo.deleteAttribute('normal');
      if (!this.mats.has(key)) this.mats.set(key, { m: new THREE.MeshBasicMaterial({ map, vertexColors: true, fog: false }), kind });
      out.add(new THREE.Mesh(geo, this.mats.get(key)!.m));
    });
    return out;
  }
  private bake(geo: THREE.BufferGeometry, at: Vec, lamps: Lamp[], ambient: number) {
    const pos = geo.attributes.position;
    const nor = geo.attributes.normal;
    const col = geo.attributes.color;
    const p = V(0, 0, 0);
    const n = V(0, 0, 0);
    const to = V(0, 0, 0);
    const lampC = lamps.map((l) => new THREE.Color(l.color));
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).add(to.set(...at));
      n.fromBufferAttribute(nor, i);
      const sum = [ambient, ambient, ambient].map((a) => a * (0.8 + 0.2 * n.y + 0.12 * n.z));
      lamps.forEach((l, k) => {
        to.set(...l.at).sub(p);
        const d = to.length();
        const f = (l.power * (0.25 + 0.75 * Math.max(0, to.dot(n) / (d || 1)))) / (1 + d * d * 0.55);
        sum[0] += f * lampC[k].r;
        sum[1] += f * lampC[k].g;
        sum[2] += f * lampC[k].b;
      });
      col.setXYZ(i, col.getX(i) * sum[0], col.getY(i) * sum[1], col.getZ(i) * sum[2]);
    }
  }
  setPhase(phase: Phase, open: boolean) {
    this.mats.forEach(({ m, kind }) => {
      if (kind === 'late') m.color.setScalar(open ? 1.15 : 0.9);
      else if (open) m.color.setScalar(kind === 'glow' ? 0.62 + 0.4 * OPEN_LIGHT[phase] : OPEN_LIGHT[phase]);
      else m.color.copy(SHUT_TINT).multiplyScalar(SHUT_LIGHT[phase] * (kind === 'glow' ? 0.5 : 1));
    });
  }
}

/** The bare room: floor, ceiling and three walls. `s` is which side of the store it's on (-1 left, 1 right). */
function shell(shop: Shop, s: number, look: { floor: THREE.Texture; wall: string; low: string; rail: string; ceiling: string }) {
  const mid = s * 10.5;
  const plane = (w: number, h: number, color: string, at: Vec, rot: Vec, map: THREE.Texture | null = null) =>
    shop.put(new THREE.PlaneGeometry(w, h, Math.ceil(w / 0.5), Math.ceil(h / 0.5)), color, at, { rot, map });
  look.floor.wrapS = look.floor.wrapT = THREE.RepeatWrapping;
  look.floor.repeat.set(7 / 1.4, DEPTH / 1.4);
  plane(7, DEPTH, '#ffffff', [mid, FLOOR, -DEPTH / 2], [-Math.PI / 2, 0, 0], look.floor);
  plane(7, DEPTH, look.ceiling, [mid, TOP, -DEPTH / 2], [Math.PI / 2, 0, 0]);
  const deep = DEPTH - FACADE;
  const walls: Array<[number, Vec, number]> = [
    [7, [mid, 0, -DEPTH], 0],
    [deep, [mid - 3.5, 0, -FACADE - deep / 2], Math.PI / 2],
    [deep, [mid + 3.5, 0, -FACADE - deep / 2], -Math.PI / 2],
  ];
  walls.forEach(([w, [x, , z], ry]) => {
    const out = (d: number, y: number): Vec => [x + Math.sin(ry) * d, y, z + Math.cos(ry) * d];
    plane(w, TOP - 1.15, look.wall, out(0, (TOP + 1.15) / 2), [0, ry, 0]);
    plane(w, 1.15 - FLOOR, look.low, out(0, (1.15 + FLOOR) / 2), [0, ry, 0]);
    plane(w, 0.07, look.rail, out(0.015, 1.15), [0, ry, 0]);
  });
}

// ---- the pizza parlor

const COOK: Vec = [-11.2, FLOOR, -3.75];
export const HANDS = 1.27;
const TOSS = 1.9;
/** The good throw: how long the dough stays on the ceiling before it remembers gravity. */
const STUCK = 1.7;
const SKY_HIGH = 0.42;

/** ...and how long the cook wears it after that. */
const WORN = 1.5;
/** The top of the cook's hat, above the hands. */
const HAT = 0.66;

/**
 * Where the dough is above the cook's hands, `t` seconds into a throw. The big one hits the ceiling, stays a while,
 * and comes down on the cook.
 */
export function doughAt(t: number, big: boolean): { y: number; at: 'air' | 'ceiling' | 'hat'; done: boolean } {
  const reach = TOP - 0.05 - FLOOR - HANDS;
  if (!big) {
    const u = Math.min(1, Math.max(0, t / 0.95));
    return { y: 0.62 * 4 * u * (1 - u), at: 'air', done: t >= 0.95 };
  }
  if (t < SKY_HIGH) return { y: reach * (1 - (1 - t / SKY_HIGH) ** 2), at: 'air', done: false };
  if (t < SKY_HIGH + STUCK) return { y: reach, at: 'ceiling', done: false };
  const f = t - SKY_HIGH - STUCK;
  const y = reach - 4.9 * f * f;
  if (y > HAT) return { y, at: 'air', done: false };
  return { y: HAT, at: 'hat', done: f - Math.sqrt((reach - HAT) / 4.9) >= WORN };
}

function buildPizza(reduce: boolean) {
  const lampXs = [-9.95, -12.7];
  const shop = new Shop(
    [
      ...lampXs.map((x) => ({ at: [x, 1.85, -1.35] as Vec, color: '#ffc27a', power: 1.5 })),
      { at: [-11, 2.7, -3], color: '#ffe2b4', power: 1.5 },
      { at: [-12.75, 1.35, -3.8], color: '#ff8a3a', power: 1.2 },
    ],
    [],
    0.24,
  );
  const floor = canvasTexture(32, 32, (g) => {
    for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) px(g, (x + y) % 2 ? '#8e2a26' : '#e6d9bd', x * 8, y * 8, 8, 8);
  });
  shell(shop, -1, { floor, wall: '#e8d2a0', low: '#7c2822', rail: '#4a2a1a', ceiling: '#cdbb98' });

  // the oven: a brick front with an arched mouth, the fire far back in it
  const brick = canvasTexture(68, 92, (g, w, h) => {
    px(g, '#6e4a3c', 0, 0, w, h);
    const rnd = seeded(7);
    for (let y = 0, r = 0; y < h; y += 5, r++)
      for (let x = r % 2 ? -5 : 0; x < w; x += 10) px(g, ['#a4513a', '#b05c42', '#944634', '#a95a48'][Math.floor(rnd() * 4)], x, y, 9, 4);
    const arch = (r: number, c: string) => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(w / 2, 50, r, Math.PI, 0);
      g.lineTo(w / 2 + r, 62);
      g.lineTo(w / 2 - r, 62);
      g.fill();
    };
    arch(26, '#d8b894');
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI + (i / 10) * Math.PI;
      g.strokeStyle = '#8a6a50';
      g.beginPath();
      g.moveTo(w / 2 + Math.cos(a) * 20, 50 + Math.sin(a) * 20);
      g.lineTo(w / 2 + Math.cos(a) * 26, 50 + Math.sin(a) * 26);
      g.stroke();
    }
    arch(20, '#1a0c08');
    px(g, '#c8b8a0', 4, 62, w - 8, 4);
  });
  const OVEN = { x: -12.75, z: -4.35 };
  shop.box(1.7, TOP - FLOOR, 1, '#9c5642', OVEN.x, (TOP + FLOOR) / 2, OVEN.z - 0.06);
  shop.put(new THREE.PlaneGeometry(1.7, 2.3, 4, 6), '#ffffff', [OVEN.x, FLOOR + 1.15, OVEN.z + 0.45], { map: brick });
  const fire = canvasTexture(80, 24, (g) => {
    for (let f = 0; f < 4; f++) {
      const ox = f * 20;
      const rnd = seeded(60 + f);
      px(g, '#2a0e06', ox, 0, 20, 24);
      const glow = g.createRadialGradient(ox + 10, 19, 1, ox + 10, 19, 13);
      glow.addColorStop(0, '#ff9a3c');
      glow.addColorStop(1, 'rgba(90,24,8,0)');
      g.save();
      g.beginPath();
      g.rect(ox, 0, 20, 24);
      g.clip();
      g.fillStyle = glow;
      g.fillRect(ox, 0, 20, 24);
      for (let i = 0; i < 6; i++) {
        const fx = ox + 3 + i * 2.6;
        const fh = 5 + rnd() * 8;
        px(g, '#ff7a24', fx, 21 - fh, 3, fh);
        px(g, '#ffd25a', fx + 1, 21 - fh * 0.6, 1.4, fh * 0.6);
      }
      px(g, '#3a1c10', ox + 2, 20, 16, 3);
      g.restore();
    }
  });
  fire.repeat.set(1 / 4, 1);
  const mouth = new THREE.Shape();
  mouth.absarc(0, 0, 0.46, 0, Math.PI, false);
  mouth.lineTo(-0.46, -0.27);
  mouth.lineTo(0.46, -0.27);
  const mouthGeo = new THREE.ShapeGeometry(mouth, 10);
  const mp = mouthGeo.attributes.position;
  const mu = mouthGeo.attributes.uv;
  for (let i = 0; i < mp.count; i++) mu.setXY(i, (mp.getX(i) + 0.46) / 0.92, (mp.getY(i) + 0.27) / 0.73);
  shop.put(mouthGeo, '#ffffff', [OVEN.x, FLOOR + 1.05, OVEN.z + 0.46], { map: fire, kind: 'glow' });
  // the long wooden peel leaning beside it
  shop.box(0.05, 1.75, 0.03, '#b98a52', -13.74, FLOOR + 0.95, -4.62, { rot: [-0.13, 0, 0.03] });
  shop.box(0.34, 0.42, 0.025, '#c99a60', -13.78, FLOOR + 1.98, -4.76, { rot: [-0.13, 0, 0.03] });

  // the menu board over the counter, prices too small to argue with
  const menu = canvasTexture(120, 38, (g, w, h) => {
    px(g, '#2a1a14', 0, 0, w, h);
    px(g, '#f3e3bc', 2, 2, w - 4, h - 4);
    px(g, '#b8322a', 2, 2, w - 4, 8);
    g.fillStyle = '#fff4d8';
    g.font = 'bold 7px monospace';
    g.fillText('PIZZA  SLICES  SODA', 20, 8);
    const rnd = seeded(12);
    for (let c = 0; c < 3; c++)
      for (let r = 0; r < 5; r++) {
        px(g, '#5a3a2a', 7 + c * 38, 13 + r * 5, 14 + Math.floor(rnd() * 9), 2);
        px(g, '#b8322a', 33 + c * 38, 13 + r * 5, 5, 2);
      }
  });
  shop.put(new THREE.PlaneGeometry(2.1, 0.62), '#f0e4d0', [-10.6, 2.46, -DEPTH + 0.06], { map: menu, kind: 'glow' });

  // the counter: red front, steel top, a stack of boxes and a glass case of slices
  shop.box(3.1, 0.92, 0.6, '#e6d8b8', -10.6, FLOOR + 0.46, -3.1);
  for (const y of [0.8, 0.68, 0.08]) shop.box(3.12, y > 0.7 ? 0.1 : 0.03, 0.62, '#a8302c', -10.6, FLOOR + y, -3.1);
  shop.box(3.2, 0.05, 0.7, '#c9ccc8', -10.6, FLOOR + 0.945, -3.1);
  for (let i = 0; i < 6; i++) shop.box(0.44, 0.045, 0.44, i % 2 ? '#d2b184' : '#c6a274', -9.42 + (i % 3) * 0.012, FLOOR + 1 + i * 0.05, -3.1, { rot: [0, (i % 3) * 0.05 - 0.04, 0] });
  // three pies under the lamp, each with a slice gone
  for (let i = 0; i < 2; i++) {
    const x = -11.65 + i * 0.44 - 0.1;
    shop.put(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 14), '#8a8d8a', [x, FLOOR + 1.0, -3.0]);
    shop.put(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 14, 1, false, i, Math.PI * 1.72), '#d8a050', [x, FLOOR + 1.02, -3.0]);
    shop.put(new THREE.CylinderGeometry(0.16, 0.16, 0.034, 14, 1, false, i, Math.PI * 1.72), '#e8b83c', [x, FLOOR + 1.022, -3.0]);
    for (let k = 0; k < 5; k++) shop.put(new THREE.CylinderGeometry(0.025, 0.025, 0.012, 6), '#b8322a', [x + Math.sin(i + 0.4 + k * 1.05) * 0.1, FLOOR + 1.045, -3 + Math.cos(i + 0.4 + k * 1.05) * 0.1]);
  }

  // booths by the window: red benches, checkered cloths, a shaker and cups, and a stained-glass lamp over each
  const cloth = canvasTexture(16, 16, (g) => {
    px(g, '#f4ecdc', 0, 0, 16, 16);
    for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) if (x % 2 && y % 2) px(g, '#b8322a', x * 2, y * 2, 2, 2);
      else if (x % 2 || y % 2) px(g, '#dc8a80', x * 2, y * 2, 2, 2);
  });
  lampXs.forEach((x) => {
    const z = -1.35;
    shop.box(0.82, 0.03, 1.05, '#ffffff', x, FLOOR + 0.75, z, { map: cloth });
    shop.box(0.84, 0.14, 0.012, '#ffffff', x, FLOOR + 0.69, z + 0.53, { map: cloth });
    shop.box(0.09, 0.74, 0.09, '#4a4a50', x, FLOOR + 0.37, z);
    for (const d of [-1, 1]) {
      shop.box(0.44, 0.44, 1.1, '#a8302c', x + d * 0.78, FLOOR + 0.22, z);
      shop.box(0.14, 1.02, 1.1, '#b8362f', x + d * 1.03, FLOOR + 0.51, z);
      shop.box(0.17, 0.05, 1.12, '#5a3420', x + d * 1.03, FLOOR + 1.04, z);
    }
    shop.put(new THREE.CylinderGeometry(0.035, 0.045, 0.12, 8), '#e8e4d8', [x + 0.12, FLOOR + 0.83, z + 0.1]);
    shop.put(new THREE.CylinderGeometry(0.037, 0.037, 0.03, 8), '#8a8d8a', [x + 0.12, FLOOR + 0.9, z + 0.1]);
    for (const d of [-1, 1]) shop.put(new THREE.CylinderGeometry(0.045, 0.034, 0.13, 8), '#d43a30', [x + d * 0.24, FLOOR + 0.83, z - 0.15 * d]);
    shop.box(0.015, TOP - 2.28, 0.015, '#3a2a20', x, (TOP + 2.28) / 2, z);
    shop.put(new THREE.CylinderGeometry(0.07, 0.3, 0.24, 12, 1, true), '#ffffff', [x, 2.16, z], { map: shadeGlass(), kind: 'glow' });
    shop.put(new THREE.SphereGeometry(0.07, 8, 6), '#ffe6b0', [x, 2.05, z], { kind: 'glow' });
  });

  // against the far wall: an arcade cabinet nobody's beaten, and a gumball machine
  const face = canvasTexture(34, 26, (g) => {
    px(g, '#0c1024', 0, 0, 34, 26);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) px(g, ['#ff6b5a', '#ffd866', '#5ac8fa'][j], 5 + i * 7, 4 + j * 4, 4, 2);
    px(g, '#a3f7bf', 15, 21, 5, 2);
    px(g, '#ffffff', 17, 16, 1, 3);
  });
  const CAB: Vec = [-13.58, FLOOR, -2.75];
  shop.box(0.8, 1.05, 0.62, '#26405e', CAB[0], FLOOR + 0.52, CAB[2]);
  shop.box(0.5, 0.75, 0.62, '#26405e', CAB[0] - 0.15, FLOOR + 1.4, CAB[2]);
  shop.box(0.72, 0.2, 0.64, '#d8a83c', CAB[0] - 0.04, FLOOR + 1.84, CAB[2]);
  shop.put(new THREE.PlaneGeometry(0.52, 0.44), '#ffffff', [CAB[0] + 0.115, FLOOR + 1.42, CAB[2]], { map: face, kind: 'glow', rot: [0, Math.PI / 2, 0] });
  shop.put(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 6), '#1b1c22', [CAB[0] + 0.27, FLOOR + 1.1, CAB[2] + 0.12]);
  shop.put(new THREE.SphereGeometry(0.035, 8, 6), '#d43a30', [CAB[0] + 0.27, FLOOR + 1.17, CAB[2] + 0.12]);
  shop.flush();

  // the cook, in rounded pieces: a barrel of a man in a white jacket, sleeves rolled, apron tied over the front
  const JACKET = '#f0ece2';
  const SKIN = '#cf9068';
  const HAIR = '#2e1d16';
  const FLAT = 0.8; // how deep he is for how wide
  const blob = (color: string, at: Vec, size: Vec, rot?: Vec) => shop.put(new THREE.SphereGeometry(1, 18, 13).scale(...size), color, at, { rot });
  const turned = (color: string, line: Array<[number, number]>, from = 0, sweep = Math.PI * 2) => {
    const curve = new THREE.SplineCurve(line.map(([rad, y]) => new THREE.Vector2(rad, y))).getPoints(26);
    shop.put(new THREE.LatheGeometry(curve, 26, from, sweep).scale(1, 1, FLAT), color, [0, 0, 0]);
  };
  const BODY: Array<[number, number]> = [[0.17, 0.5], [0.215, 0.8], [0.25, 1], [0.246, 1.14], [0.222, 1.28], [0.218, 1.37], [0.185, 1.455], [0.095, 1.52], [0.06, 1.55]];
  turned(JACKET, BODY);
  turned('#38425a', [[0.12, 0], [0.13, 0.25], [0.165, 0.52]]);
  // the apron follows him round the front: a bib, a waistband, and the ties at the neck
  turned('#b8322a', [[0.19, 0.5], [0.224, 0.8], [0.257, 1], [0.254, 1.14], [0.231, 1.27]], -0.85, 1.7);
  turned('#8e241f', [[0.262, 0.985], [0.264, 1.005], [0.263, 1.03]], -Math.PI, Math.PI * 2);
  for (const d of [-1, 1]) {
    shop.put(new THREE.CapsuleGeometry(0.011, 0.24, 3, 8), '#b8322a', [d * 0.118, 1.38, 0.128], { rot: [-0.5, 0, d * 0.3] });
    for (const y of [1.33, 1.41]) blob('#8a8d8a', [d * 0.035, y, 0.17 - (y - 1.33) * 0.35], [0.009, 0.009, 0.006]);
  }
  blob('#b8322a', [0, 1.535, 0.012], [0.083, 0.036, 0.078], [0.12, 0, 0]); // neckerchief, and its knot
  blob('#a02a24', [0, 1.505, 0.09], [0.026, 0.022, 0.018]);
  const cook = shop.flush(COOK, shop.group);

  // his head, on its own neck so it can follow the dough
  shop.put(new THREE.CylinderGeometry(0.056, 0.064, 0.12, 14), SKIN, [0, 0.01, 0]);
  blob(SKIN, [0, 0.165, 0.005], [0.122, 0.142, 0.13]);
  blob(SKIN, [0, 0.105, 0.022], [0.108, 0.088, 0.108]); // jowls
  blob('#dc9c78', [0, 0.148, 0.142], [0.027, 0.025, 0.03]); // nose
  for (const d of [-1, 1]) {
    blob(SKIN, [d * 0.121, 0.158, -0.005], [0.02, 0.034, 0.026]);
    blob('#d98a6c', [d * 0.068, 0.128, 0.1], [0.034, 0.028, 0.02]); // cheeks
    blob('#f6f3ea', [d * 0.045, 0.19, 0.116], [0.021, 0.024, 0.014]);
    blob('#1c120e', [d * 0.043, 0.189, 0.128], [0.0115, 0.015, 0.006]);
    shop.put(new THREE.CapsuleGeometry(0.0085, 0.036, 3, 8), HAIR, [d * 0.047, 0.227, 0.121], { rot: [0, 0, Math.PI / 2 - d * 0.18] });
    // half a mustache each, thick in the middle and turned up at the ends
    blob(HAIR, [d * 0.03, 0.113, 0.13], [0.036, 0.018, 0.02], [0, d * 0.35, -d * 0.2]);
    blob(HAIR, [d * 0.066, 0.117, 0.113], [0.02, 0.01, 0.012], [0, d * 0.7, d * 0.55]);
    blob(HAIR, [d * 0.108, 0.198, -0.012], [0.02, 0.055, 0.05]); // sideburns
  }
  blob('#8a3a34', [0, 0.083, 0.118], [0.026, 0.009, 0.012]);
  blob(HAIR, [0, 0.185, -0.035], [0.123, 0.105, 0.108]);
  // the hat: a band, and the puff on top of it, pleated
  shop.put(new THREE.CylinderGeometry(0.128, 0.126, 0.075, 24, 1, true), '#f6f3ea', [0, 0.272, -0.004]);
  shop.put(new THREE.CylinderGeometry(0.129, 0.129, 0.014, 24, 1, true), '#cfc8b8', [0, 0.24, -0.004]);
  blob('#f6f3ea', [0, 0.35, -0.006], [0.158, 0.066, 0.154]);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    blob(i % 2 ? '#f6f3ea' : '#e9e4d8', [Math.sin(a) * 0.105, 0.342, Math.cos(a) * 0.105 - 0.006], [0.062, 0.056, 0.062]);
  }
  const head = shop.flush([0, 1.54, 0], cook);

  const arms = [-1, 1].map((d) => {
    blob(JACKET, [0, -0.005, 0], [0.066, 0.062, 0.064]); // shoulder
    shop.put(new THREE.CapsuleGeometry(0.058, 0.18, 5, 14), JACKET, [0, -0.125, 0]);
    blob(JACKET, [0, -0.25, 0], [0.057, 0.057, 0.057]);
    const upper = shop.flush([d * 0.196, 1.4, 0], cook);
    shop.put(new THREE.CapsuleGeometry(0.056, 0.03, 4, 14), JACKET, [0, -0.03, 0]);
    shop.put(new THREE.TorusGeometry(0.047, 0.016, 8, 16).rotateX(Math.PI / 2), '#ddd6c6', [0, -0.085, 0]); // rolled cuff
    shop.put(new THREE.CylinderGeometry(0.047, 0.032, 0.2, 14), SKIN, [0, -0.17, 0]);
    // an open hand: palm, four fingers together in a slight curl, a thumb out to the side
    blob(SKIN, [0, -0.295, 0], [0.042, 0.045, 0.022]);
    for (let f = 0; f < 4; f++) shop.put(new THREE.CapsuleGeometry(0.0105, 0.042 - Math.abs(f - 1.4) * 0.006, 3, 8), SKIN, [(f - 1.5) * 0.021, -0.348 + Math.abs(f - 1.4) * 0.004, 0.006], { rot: [-0.2, 0, (f - 1.5) * 0.07] });
    shop.put(new THREE.CapsuleGeometry(0.0125, 0.032, 3, 8), SKIN, [-d * 0.05, -0.29, 0.008], { rot: [0, 0, -d * 0.7] });
    const fore = shop.flush([0, -0.25, 0], upper);
    return { upper, fore, d };
  });
  shop.put(new THREE.SphereGeometry(1, 26, 12), '#f2deb4', [0, 0, 0]);
  const dough = shop.flush([0, HANDS, 0.3], cook);

  let t = 0;
  let big = false;
  let busy = false;
  let wait = 0.4;
  let landed = 1;
  let frame = 0;
  const pose = (y: number, lift: number, spin: number, at: 'air' | 'ceiling' | 'hat' = 'air') => {
    // hands up under the dough, dropping away after the throw (and out to the sides when it lands on you)
    const shrug = at === 'hat' ? 1 : 0;
    arms.forEach(({ upper, fore, d }) => {
      upper.rotation.set(-0.55 - lift * 0.75 + shrug * 0.45, 0, d * (0.12 + lift * 0.1 + shrug * 0.4));
      fore.rotation.set(-1.15 + lift * 0.2, 0, d * (shrug * 0.9 - 0.22));
    });
    const air = Math.min(1, y / 0.35);
    head.rotation.x = at === 'hat' ? 0.06 : 0.12 - 0.5 * Math.min(1, y / 0.7); // eyes on the dough
    const over = big ? Math.min(1, y / 0.9) : 0; // the big one drifts back over the cook's head
    if (at === 'hat') {
      dough.scale.set(0.2, 0.13, 0.2);
      dough.position.set(0, HANDS + HAT, 0.01);
    } else {
      const wide = at === 'ceiling' ? 0.26 : 0.17 + 0.07 * air + 0.03 * landed;
      dough.scale.set(wide, at === 'ceiling' ? 0.03 : 0.045 - 0.02 * air, wide);
      dough.position.set(0, HANDS + 0.05 + y, 0.41 * (1 - over));
    }
    dough.rotation.set(at === 'air' ? Math.sin(spin) * 0.16 * air : 0, spin, 0);
  };
  pose(0, 0, 0);
  return {
    shop,
    /** Throws one much too hard. False if there's already dough on the ceiling. */
    show() {
      if (busy && big) return false;
      big = busy = true;
      t = 0;
      sfx.whoosh();
      return true;
    },
    update(dt: number, now: number, open: boolean) {
      cook.visible = open;
      if (!open) return;
      if (!reduce) {
        frame = Math.floor(now * 7) % 4;
        fire.offset.x = frame / 4;
      }
      landed = Math.max(0, landed - dt * 3);
      if (!busy) {
        wait -= dt;
        if (wait > 0 || reduce) return pose(0, wait > 0 && wait < 0.25 && !reduce ? -0.4 : 0, reduce ? 0 : now * 0.9);
        busy = true;
        t = 0;
      }
      const was = doughAt(t, big);
      t += dt;
      const is = doughAt(t, big);
      if (is.at === 'ceiling' && was.at !== 'ceiling') sfx.splat();
      if (is.at === 'hat' && was.at !== 'hat') sfx.plop();
      const steady = is.at !== 'air';
      pose(is.y, steady ? 0 : Math.min(1, is.y * 2.2), steady ? 0.4 : t * 9, is.at);
      if (!is.done) return;
      busy = false;
      landed = 1;
      wait = big ? 1 : TOSS - 0.95;
      big = false;
    },
    quiet() {
      busy = big = false;
      wait = 0.4;
    },
  };
}

/** Leaded glass: red, cream and green panes. */
let shadeTex: THREE.CanvasTexture | null = null;
function shadeGlass() {
  return (shadeTex ??= canvasTexture(48, 12, (g, w, h) => {
    for (let x = 0; x < w; x += 6) {
      px(g, '#c23a2a', x, 0, 6, h);
      px(g, '#f2c878', x, 6, 6, 4);
      px(g, '#3a1c14', x, 0, 1, h);
    }
    px(g, '#3a1c14', 0, 5, w, 1);
    px(g, '#3a7a4a', 0, 10, w, 2);
  }));
}

// ---- the pawn shop

const FISH: Vec = [10.85, 2.06, -DEPTH + 0.05];
const SONG = 3.1;

function guitar(shop: Shop, color: string, plate: string, electric: boolean) {
  const s = new THREE.Shape();
  s.moveTo(0, -0.25);
  s.bezierCurveTo(0.23, -0.26, 0.23, -0.02, 0.12, 0.02);
  s.bezierCurveTo(0.1, 0.06, 0.17, 0.1, 0.13, electric ? 0.24 : 0.19);
  s.bezierCurveTo(0.08, 0.2, 0.05, 0.18, 0, 0.17);
  s.bezierCurveTo(-0.05, 0.18, -0.08, electric ? 0.24 : 0.22, -0.13, 0.19);
  s.bezierCurveTo(-0.17, 0.1, -0.1, 0.06, -0.12, 0.02);
  s.bezierCurveTo(-0.23, -0.02, -0.23, -0.26, 0, -0.25);
  // hung by the neck: the hook is at the origin
  const y = -0.78;
  shop.put(new THREE.ExtrudeGeometry(s, { depth: electric ? 0.05 : 0.09, bevelEnabled: false, curveSegments: 5 }), color, [0, y, 0]);
  const front = electric ? 0.052 : 0.092;
  shop.put(new THREE.CircleGeometry(0.052, 10), plate, [0, y + 0.04, front + 0.002]);
  shop.box(0.1, 0.025, 0.014, '#241a16', 0, y - 0.12, front + 0.007);
  shop.box(0.045, 0.62, 0.03, '#5a3422', 0, y + 0.42, front);
  shop.box(0.075, 0.17, 0.03, electric ? color : '#5a3422', 0, y + 0.8, front);
}

function buildPawn(reduce: boolean) {
  const shop = new Shop(
    [
      { at: [9.4, 2.75, -1.7], color: '#f4ecd8', power: 2.3 },
      { at: [12.2, 2.75, -1.9], color: '#f4ecd8', power: 2.3 },
      { at: [11.2, 1.2, -2.4], color: '#fff2c0', power: 0.7 },
      { at: [12, 2.6, -3.7], color: '#ffe6c0', power: 2.4 },
    ],
    [{ at: [FISH[0], FISH[1] + 0.48, FISH[2] + 0.42], color: '#ffd9a0', power: 1.5 }],
    0.34,
  );
  const floor = canvasTexture(24, 24, (g, w, h) => {
    px(g, '#6a5648', 0, 0, w, h);
    const rnd = seeded(5);
    for (let i = 0; i < 90; i++) px(g, rnd() > 0.5 ? '#5e4a3e' : '#766254', Math.floor(rnd() * w), Math.floor(rnd() * h), 2, 1);
  });
  shell(shop, 1, { floor, wall: '#84374a', low: '#5e4432', rail: '#c89a4a', ceiling: '#a89c8c' });
  for (const x of [9.4, 12.2]) shop.box(1.2, 0.05, 0.3, '#fbf4e2', x, TOP - 0.03, -1.8, { kind: 'glow' });

  // the counter: a lit glass case of gold, watches and one tooth
  const gold = canvasTexture(150, 30, (g, w, h) => {
    px(g, '#3a1a26', 0, 0, w, h);
    const rnd = seeded(43);
    for (let i = 0; i < 9; i++) {
      const x = 5 + i * 16;
      px(g, '#7a3448', x, 9, 12, 17);
      if (i % 3 === 0) {
        g.strokeStyle = '#ffd866';
        g.beginPath();
        g.arc(x + 6, 14, 4, 0.1, Math.PI - 0.1);
        g.stroke();
        px(g, '#fff2b8', x + 5, 18, 2, 2);
      } else if (i % 3 === 1) for (let k = 0; k < 6; k++) px(g, rnd() > 0.35 ? '#ffd866' : '#f6f3ea', x + 1 + (k % 3) * 4, 12 + Math.floor(k / 3) * 6, 2, 2);
      else {
        px(g, '#c89a3a', x + 5, 10, 3, 14);
        px(g, '#ffd866', x + 3, 14, 7, 6);
        px(g, '#f6f3ea', x + 5, 15, 3, 3);
      }
    }
    px(g, '#e8ddc0', 0, 2, w, 2);
  });
  shop.box(3.9, 0.5, 0.55, '#5a3a28', 11.3, FLOOR + 0.25, -2.75);
  shop.put(new THREE.PlaneGeometry(3.8, 0.42), '#ffffff', [11.3, FLOOR + 0.71, -2.47], { map: gold, kind: 'glow' });
  shop.box(3.9, 0.44, 0.5, '#4a2a30', 11.3, FLOOR + 0.71, -2.76);
  shop.box(3.94, 0.03, 0.6, '#b8c4c4', 11.3, FLOOR + 0.945, -2.75);
  for (const x of [9.35, 11.3, 13.25]) shop.box(0.03, 0.44, 0.03, '#c89a4a', x, FLOOR + 0.71, -2.46);
  // an old register and a hand bell
  shop.box(0.42, 0.24, 0.36, '#7a4a2a', 12.4, FLOOR + 1.08, -2.78);
  shop.box(0.36, 0.2, 0.16, '#8a5a34', 12.4, FLOOR + 1.28, -2.88);
  shop.box(0.3, 0.1, 0.02, '#e8ddc0', 12.4, FLOOR + 1.3, -2.79);
  shop.box(0.36, 0.05, 0.14, '#c8b898', 12.4, FLOOR + 1.2, -2.66, { rot: [0.5, 0, 0] });

  // things people swore they'd come back for: a drum kit and an amp in the window, televisions along the far wall
  const drum = (r: number, w: number, color: string, at: Vec, rot: Vec) => {
    shop.put(new THREE.CylinderGeometry(r, r, w, 14, 1, true), color, at, { rot });
    for (const d of [-1, 1]) {
      const off = V(0, (d * w) / 2, 0).applyEuler(new THREE.Euler(...rot));
      const flat = new THREE.CircleGeometry(r * 0.97, 14).rotateX(d > 0 ? -Math.PI / 2 : Math.PI / 2);
      shop.put(flat, '#efe8d8', [at[0] + off.x, at[1] + off.y, at[2] + off.z], { rot });
      shop.put(new THREE.TorusGeometry(r, 0.014, 4, 16).rotateX(Math.PI / 2), '#b8b4ac', [at[0] + off.x, at[1] + off.y, at[2] + off.z], { rot });
    }
  };
  const KIT: Vec = [9.75, FLOOR, -1.25];
  drum(0.29, 0.34, '#1f6a6a', [KIT[0], FLOOR + 0.3, KIT[2]], [Math.PI / 2, 0, 0.12]);
  drum(0.15, 0.17, '#1f6a6a', [KIT[0] - 0.16, FLOOR + 0.74, KIT[2]], [0.3, 0, 0.1]);
  drum(0.15, 0.17, '#1f6a6a', [KIT[0] + 0.2, FLOOR + 0.74, KIT[2]], [0.3, 0, -0.1]);
  drum(0.19, 0.12, '#c8c4bc', [KIT[0] + 0.55, FLOOR + 0.55, KIT[2] + 0.05], [0.1, 0, 0]);
  shop.box(0.02, 0.5, 0.02, '#8a8d8a', KIT[0] + 0.55, FLOOR + 0.25, KIT[2] + 0.05);
  shop.box(0.02, 1.12, 0.02, '#8a8d8a', KIT[0] - 0.5, FLOOR + 0.56, KIT[2] - 0.1);
  shop.put(new THREE.CylinderGeometry(0.03, 0.24, 0.035, 14), '#d8a83c', [KIT[0] - 0.5, FLOOR + 1.12, KIT[2] - 0.1], { rot: [0.22, 0, -0.12] });
  const grille = canvasTexture(28, 24, (g, w, h) => {
    px(g, '#26221f', 0, 0, w, h);
    px(g, '#b8a888', 1, 1, w - 2, 4);
    for (let i = 0; i < 5; i++) px(g, '#26221f', 4 + i * 4, 2, 2, 2);
    for (let y = 6; y < h - 1; y++) for (let x = 1 + (y % 2); x < w - 1; x += 2) px(g, '#5e5244', x, y, 1, 1);
  });
  shop.box(0.72, 0.62, 0.32, '#26221f', 11.55, FLOOR + 0.31, -1.2, { rot: [0, -0.2, 0] });
  shop.put(new THREE.PlaneGeometry(0.7, 0.6), '#ffffff', [11.55 - Math.sin(0.2) * 0.163, FLOOR + 0.31, -1.2 + Math.cos(0.2) * 0.163], { map: grille, rot: [0, -0.2, 0] });

  const screen = canvasTexture(20, 15, (g, w, h) => {
    px(g, '#24303a', 0, 0, w, h);
    px(g, '#4a6070', 2, 2, 7, 4);
  });
  for (const y of [0.55, 1.12, 1.69]) shop.box(0.5, 0.04, 2.4, '#6a4a34', 13.72, FLOOR + y, -3.2);
  for (const z of [-2.02, -4.38]) shop.box(0.5, 1.75, 0.05, '#5a3e2c', 13.72, FLOOR + 0.87, z);
  [[0.55, -2.4], [0.55, -3.05], [0.55, -3.8], [1.12, -2.5], [1.12, -3.25], [1.12, -3.95]].forEach(([y, z], i) => {
    const w = 0.44 + (i % 3) * 0.05;
    shop.box(0.4, 0.42, w, i % 2 ? '#3a3632' : '#7a5a3a', 13.68, FLOOR + y + 0.23, z);
    shop.put(new THREE.PlaneGeometry(w * 0.7, 0.3), '#ffffff', [13.475, FLOOR + y + 0.24, z + 0.04], { map: screen, rot: [0, -Math.PI / 2, 0] });
  });
  // top shelf: a trophy, a bowling ball, a globe
  shop.put(new THREE.CylinderGeometry(0.09, 0.03, 0.18, 8), '#e0b040', [13.68, FLOOR + 1.93, -2.4]);
  shop.box(0.12, 0.1, 0.12, '#3a2a20', 13.68, FLOOR + 1.76, -2.4);
  shop.put(new THREE.SphereGeometry(0.12, 10, 8), '#3a4a9a', [13.68, FLOOR + 1.83, -3]);
  shop.put(new THREE.SphereGeometry(0.14, 10, 8), '#4a90a8', [13.68, FLOOR + 1.92, -3.7]);

  // the wall of guitars hangs from this rail; the fish has the spot beside it
  shop.box(2.2, 0.05, 0.05, '#c89a4a', 12.68, 2.64, -DEPTH + 0.06);
  // the picture light over the fish, the one thing left on at night
  shop.box(0.03, 0.03, 0.26, '#c89a4a', FISH[0], FISH[1] + 0.46, FISH[2] + 0.1);
  shop.put(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 8), '#d8aa5a', [FISH[0], FISH[1] + 0.46, FISH[2] + 0.24], { rot: [0, 0, Math.PI / 2] });
  shop.box(0.3, 0.012, 0.03, '#fff0c8', FISH[0], FISH[1] + 0.426, FISH[2] + 0.25, { kind: 'late' });
  shop.flush();

  const guitars = ([['#c07a38', '#1c1410', false], ['#b8263a', '#f0e8d8', true], ['#d8c8a0', '#3a2418', false], ['#26686a', '#f0e8d8', true]] as const).map(([c, p, e], i) => {
    guitar(shop, c, p, e);
    const g = shop.flush([11.9 + i * 0.52, 2.62, -DEPTH + 0.06]);
    g.scale.setScalar(1.18);
    return g;
  });

  // the singing fish: a board, a body, and a head and tail that have opinions
  const late: Look = { kind: 'late' };
  const board = new THREE.CylinderGeometry(0.5, 0.5, 0.035, 20).rotateX(Math.PI / 2).scale(0.92, 0.42, 1);
  shop.put(board, '#7a4a28', [0, 0, 0.02], late);
  shop.put(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 20).rotateX(Math.PI / 2).scale(0.84, 0.35, 1), '#8e5a32', [0, 0, 0.035], late);
  shop.box(0.2, 0.045, 0.01, '#e0b858', 0, -0.135, 0.05, late);
  shop.put(new THREE.SphereGeometry(1, 12, 8).scale(0.2, 0.09, 0.06), '#6f8a4a', [0, 0.01, 0.1], late);
  shop.put(new THREE.SphereGeometry(1, 12, 8).scale(0.18, 0.055, 0.058), '#d8cc98', [0, -0.03, 0.105], late);
  shop.put(new THREE.ConeGeometry(0.07, 0.1, 3).scale(1, 1, 0.25), '#4e6a38', [-0.01, 0.11, 0.1], late);
  const fish = shop.flush(FISH);
  fish.scale.setScalar(1.45); // it knows it's the star
  const wallGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 1.6),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(48, 36, (g, w, h) => {
        g.scale(1, h / w);
        const r = g.createRadialGradient(w / 2, w * 0.36, 2, w / 2, w / 2, w / 2);
        r.addColorStop(0, 'rgba(255,190,110,0.42)');
        r.addColorStop(0.45, 'rgba(255,176,96,0.14)');
        r.addColorStop(0.75, 'rgba(255,170,90,0.04)');
        r.addColorStop(1, 'rgba(255,196,120,0)');
        g.fillStyle = r;
        g.fillRect(0, 0, w, w);
      }),
      transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    }),
  );
  wallGlow.position.set(FISH[0], FISH[1] + 0.02, FISH[2] - 0.03);
  shop.group.add(wallGlow);
  // the head turns out from the wall on its own hinge; the jaw hangs off it
  shop.put(new THREE.SphereGeometry(1, 12, 8).scale(0.13, 0.082, 0.06), '#6f8a4a', [-0.07, 0.012, 0], late);
  for (const d of [-1, 1]) {
    shop.put(new THREE.SphereGeometry(0.022, 8, 6), '#f6f3ea', [-0.115, 0.05, d * 0.045], late);
    shop.put(new THREE.SphereGeometry(0.012, 6, 5), '#141014', [-0.131, 0.052, d * 0.053], late);
  }
  shop.put(new THREE.SphereGeometry(1, 10, 6).scale(0.05, 0.03, 0.045), '#5a1c22', [-0.135, -0.03, 0], late); // the back of its mouth
  const head = shop.flush([-0.15, 0.01, 0.1], fish);
  shop.put(new THREE.SphereGeometry(1, 10, 6).scale(0.075, 0.02, 0.045), '#d8cc98', [-0.06, -0.01, 0], late);
  const jaw = shop.flush([-0.08, -0.045, 0.01], head);
  shop.put(new THREE.ConeGeometry(0.1, 0.17, 3).rotateZ(Math.PI / 2).scale(1, 1, 0.22), '#4e6a38', [0.08, 0, 0], late);
  shop.put(new THREE.SphereGeometry(1, 8, 6).scale(0.08, 0.045, 0.035), '#6f8a4a', [0.01, 0, 0], late);
  const tail = shop.flush([0.18, 0.01, 0.1], fish);

  let strum = 9;
  let song = SONG;
  return {
    shop,
    show(open: boolean) {
      if (open) {
        if (strum < 1.2) return false;
        strum = 0;
        sfx.strum();
      } else {
        if (song < SONG) return false;
        song = -0.55; // the rattle first, then it can't help itself
        sfx.fishSong(0.55);
      }
      return true;
    },
    update(dt: number, _now: number, open: boolean) {
      wallGlow.visible = !open;
      if (strum < 4) {
        strum += dt;
        guitars.forEach((g, i) => {
          const t = strum - i * 0.11;
          g.rotation.z = t < 0 || reduce ? 0 : Math.sin(t * 9) * 0.13 * Math.exp(-t * 1.3);
        });
      }
      if (song < SONG) {
        song += dt;
        const on = Math.min(1, Math.max(0, song * 6)) * Math.min(1, Math.max(0, (SONG - song) * 4));
        const beat = Math.max(0, song);
        head.rotation.y = on * (reduce ? 0.5 : 0.95 + 0.12 * Math.sin(beat * 13));
        jaw.rotation.z = on * (0.12 + 0.3 * Math.abs(Math.sin(beat * 10.5)));
        tail.rotation.y = -on * (reduce ? 0.2 : 0.55 * Math.max(0, Math.sin(beat * 21)));
      }
    },
    quiet() {
      strum = 9;
      guitars.forEach((g) => (g.rotation.z = 0));
      song = SONG;
      head.rotation.y = jaw.rotation.z = tail.rotation.y = 0;
    },
  };
}

// ---- the fronts

const SIGN = {
  pizza: { name: 'PIZZA', bg: '#efe0bc', fg: '#a82a22' },
  pawn: { name: 'PAWN', bg: '#d8b04a', fg: '#4a1420' },
};
/** The signs' own boxes: lit after dark while open, plain painted plastic in daylight. */
const SIGN_LIGHT: Record<Phase, number> = { night: 0.66, dusk: 0.7, dawn: 0.6, day: 0.86 };

export interface Neighbors {
  setPhase(phase: Phase): void;
  /** Opens or shuts whoever's hours have come round since the last look. */
  checkHours(): void;
  hit(ray: THREE.Raycaster): NeighborKind | null;
  /** Something happens: open, they put on a show; shut, you rattle the gate. */
  poke(who: NeighborKind): void;
  update(dt: number, t: number): void;
  dispose(): void;
}

export function buildNeighbors(scene: THREE.Scene, trim: THREE.Material, reduce: boolean): Neighbors {
  let phase: Phase = 'night';
  shadeTex = null;
  const panes = new Map<Phase, THREE.Texture>();
  const build = (kind: NeighborKind, s: number) => {
    const room = kind === 'pizza' ? buildPizza(reduce) : buildPawn(reduce);
    scene.add(room.shop.group);
    const mid = s * 10.5;
    const paneM = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
    paneM.userData.seeThrough = true;
    const add = <M extends THREE.Material>(geo: THREE.BufferGeometry, m: M, x: number, y: number, z: number, parent: THREE.Object3D = scene) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      parent.add(o);
      return o;
    };
    const bar = (w: number, h: number, x: number, y: number, d = 0.07) => add(new THREE.BoxGeometry(w, h, d), trim, x, y, -0.06);
    // aluminum framing: a glass door at the store's end, then two big panes
    const { x0, x1, y0, y1 } = SHOP_WINDOW;
    const H = y1 - y0;
    const midY = (y0 + y1) / 2;
    for (const x of [x0 + 0.04, x0 + 1.16, 11.1, x1 - 0.04]) bar(0.08, H, s * x, midY);
    bar(x1 - x0, 0.08, mid, y1 - 0.04);
    bar(x1 - x0, 0.08, mid, y0 + 0.04);
    bar(1.04, 0.2, s * (x0 + 0.6), y0 + 0.18, 0.06);
    bar(0.9, 0.05, s * (x0 + 0.6), 1.12, 0.12);
    const glass = add(new THREE.PlaneGeometry(x1 - x0, H), paneM, mid, midY, -0.05);
    glass.renderOrder = 2;
    // the grille comes down in front of it all, off the drum over the window
    const drum = add(new THREE.BoxGeometry(7.2, 0.24, 0.3), trim, mid, y1 + 0.12, 0.1);
    drum.castShadow = false;
    const mesh = rollGrilleTexture();
    mesh.repeat.set((x1 - x0) / 0.5, H / 0.5);
    const gate = new THREE.Group();
    const gateM = new THREE.MeshLambertMaterial({ map: mesh, transparent: true, depthWrite: false });
    gateM.userData.seeThrough = true;
    const curtain = add(new THREE.PlaneGeometry(x1 - x0, H), gateM, 0, 0, 0, gate);
    curtain.renderOrder = 3;
    add(new THREE.BoxGeometry(x1 - x0, 0.09, 0.06), trim, 0, -H / 2 + 0.045, 0, gate);
    gate.position.set(mid, midY, 0.03);
    scene.add(gate);
    // the sign, and the card on the door
    const { name, bg, fg } = SIGN[kind];
    const signM = new THREE.MeshBasicMaterial({ map: labelTexture(name, 26, bg, fg) });
    // (over the door rather than the middle: that end is the one you can see from your parking spot)
    add(new THREE.BoxGeometry(2.76, 0.92, 0.1), trim, s * 8.9, 3.6, 0.03);
    add(new THREE.PlaneGeometry(2.6, 0.76), signM, s * 8.9, 3.6, 0.085);
    const card = (text: string, back: string, ink: string) => {
      const o = add(new THREE.PlaneGeometry(0.62, 0.24), new THREE.MeshBasicMaterial({ map: labelTexture(text, 20, back, ink) }), s * (x0 + 0.6), 1.44, -0.03);
      return o;
    };
    const open = card('OPEN', '#f2ead6', '#b8322a');
    const shut = card('CLOSED', '#c8bca8', '#4a2a2a');
    let rattle = 9;
    let on = false;
    return {
      kind, glass,
      checkHours() {
        if (isOpen(kind, phase, new Date()) !== on) this.setPhase();
      },
      setPhase() {
        on = isOpen(kind, phase, new Date());
        paneM.map = panes.get(phase)!;
        paneM.opacity = on ? 0.7 : phase === 'night' ? 0.25 : 0.55; // a dark room shows every reflection
        paneM.needsUpdate = true;
        room.quiet();
        room.shop.setPhase(phase, on);
        gate.visible = shut.visible = !on;
        open.visible = on;
        signM.color.setScalar(on ? SIGN_LIGHT[phase] : phase === 'night' ? 0.13 : 0.32);
        const k = phase === 'night' ? 0.45 : 0.9;
        open.material.color.setScalar(k);
        shut.material.color.setScalar(phase === 'night' ? 0.3 : 0.6);
      },
      poke() {
        if (!on) {
          rattle = 0;
          sfx.rattle();
        }
        if (on || kind === 'pawn') room.show(on);
      },
      update(dt: number, t: number) {
        room.update(dt, t, on);
        if (rattle > 2) return;
        rattle += dt;
        const k = reduce ? 0 : Math.exp(-rattle * 5);
        gate.position.z = 0.045 + Math.sin(rattle * 52) * 0.02 * k;
        gate.position.y = midY + Math.abs(Math.sin(rattle * 31)) * 0.022 * k;
      },
    };
  };
  const shops = [build('pizza', -1), build('pawn', 1)];
  return {
    setPhase(p) {
      phase = p;
      if (!panes.has(p)) panes.set(p, storefrontPaneTexture(p, 'window'));
      shops.forEach((x) => x.setPhase());
    },
    checkHours: () => shops.forEach((x) => x.checkHours()),
    hit: (ray) => shops.find((x) => ray.intersectObject(x.glass, false).length)?.kind ?? null,
    poke: (who) => shops.find((x) => x.kind === who)?.poke(),
    update: (dt, t) => shops.forEach((x) => x.update(dt, t)),
    dispose: () => panes.forEach((x) => x.dispose()),
  };
}
