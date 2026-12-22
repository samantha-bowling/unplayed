import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { CAMP, seeded } from '../campArt';
import type { RoomKit } from './kit';

/**
 * The campground's way in: a log trailhead gate with a shake roof and a split-rail fence to the walls (Sam,
 * 2026-12-22), in place of the giant orange tent. backlog.ts hangs its two leaves and lays its painted front on the
 * Rotunda's side of the wall; the rest stands in the room.
 */
type G = CanvasRenderingContext2D;
/** Weathered planks, standing up. */
function paintPlanks(g: G, W: number, H: number, n: number, seed: number) {
  const r = seeded(seed);
  for (let i = 0; i < n; i++) {
    const [x, x1] = [Math.round((i * W) / n), Math.round(((i + 1) * W) / n)];
    px(g, ['#5c452c', '#664d31', '#523d27', '#6d5438'][Math.floor(r() * 4)], x, 0, x1 - x, H);
    for (let k = 0; k < 9; k++) px(g, r() < 0.6 ? 'rgba(24,14,6,0.3)' : 'rgba(210,180,130,0.12)', x + 1 + Math.floor(r() * (x1 - x - 2)), Math.floor(r() * H), 1, Math.floor(H * (0.1 + r() * 0.4)));
    px(g, '#22180e', x, 0, 1, H);
    [0.14, 0.8].forEach((y) => px(g, '#2a2a2a', Math.round((x + x1) / 2), Math.round(H * y), 1, 1));
  }
}
export function plankTex(w: number, h: number, n: number, seed = 1): THREE.CanvasTexture {
  return canvasTexture(Math.round(w * 48), Math.round(h * 48), (g, W, H) => paintPlanks(g, W, H, n, seed));
}

/** Bark, wrapped round a log. */
export const barkTex = () => {
  const t = canvasTexture(32, 64, (g, W, H) => {
    const r = seeded(12);
    px(g, '#4a3524', 0, 0, W, H);
    for (let i = 0; i < 150; i++) px(g, ['#33241a', '#5c4430', '#6b523a', '#2a1c12'][Math.floor(r() * 4)], Math.floor(r() * W), Math.floor(r() * H), 1 + Math.floor(r() * 2), 3 + Math.floor(r() * 9));
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** A log in a picture, from (x0, y0) to (x1, y1), `d` thick, all in pixels: round by its shading, lit from above. */
function paintLog(g: G, r: () => number, x0: number, y0: number, x1: number, y1: number, d: number) {
  const len = Math.round(Math.hypot(x1 - x0, y1 - y0));
  const w = Math.round(d);
  g.save();
  g.translate(x0, y0);
  g.rotate(Math.atan2(y1 - y0, x1 - x0));
  ['#5e4630', '#6a5036', '#573f2b', '#483423', '#38271a', '#261a11'].forEach((c, i) => px(g, c, 0, Math.round(-w / 2 + (i * w) / 6), len, Math.ceil(w / 6)));
  for (let k = 0; k < (len * w) / 34; k++) {
    const at = Math.floor(r() * len);
    px(g, r() < 0.65 ? 'rgba(24,14,6,0.4)' : 'rgba(205,170,120,0.16)', at, Math.floor(-w / 2 + r() * w), Math.min(len - at, 3 + Math.floor(r() * 12)), 1);
  }
  g.restore();
}

/** Its front, over the painted forest on the Rotunda's side: one scene from the path to the top of the arch, the gate
 * standing in the wood and the mountain rising behind its roof (Sam: no separate picture over the door). */
export function paintGateFront(g: G, W: number, H: number, S: number, openW: number, openH: number) {
  const x = (m: number) => Math.round(W / 2 + m * S);
  const y = (m: number) => Math.round(H - m * S);
  const r = seeded(6);
  const half = openW / 2;
  const log = (x0: number, y0: number, x1: number, y1: number, d: number) => paintLog(g, r, x(x0), y(y0), x(x1), y(y1), d * S);
  // the fence, off into the trees either side
  [-1, 1].forEach((sd) => {
    [0.5, 0.92].forEach((h) => log(sd * (half + 0.1), h, sd * 5, h + 0.03, 0.1));
    [1.95, 2.95, 3.95].forEach((k) => log(sd * k, 1.15, sd * k, 0, 0.15));
  });
  // over the doorway: three logs laid one on another, up to the beam
  [2.4, 2.6, 2.8].forEach((h) => log(-half - 0.1, h, half + 0.1, h, 0.21));
  // the posts, the beam across them, the king post and the rafters
  [-1, 1].forEach((sd) => log(sd * (half + 0.16), 3.0, sd * (half + 0.16), 0, 0.32));
  log(-1.6, 3.0, 1.6, 3.0, 0.24);
  // the gable's boards, then the roof's edge over them
  const roof = (m: number) => 3.86 - Math.abs(m) * 0.42;
  for (let m = -1.5; m < 1.5; m += 0.17) {
    const top = Math.min(roof(m), roof(m + 0.17));
    if (top < 3.14) continue;
    px(g, ['#4a3623', '#533d28', '#43301f'][Math.floor(r() * 3)], x(m), y(top), Math.ceil(0.17 * S), y(3.12) - y(top));
    px(g, '#22180e', x(m), y(top), 1, y(3.12) - y(top));
  }
  log(0, 3.8, 0, 3.12, 0.16);
  [-1, 1].forEach((sd) => {
    // shakes, seen along their ends: two courses, each one a little out of true
    for (let c = 0; c < 2; c++)
      for (let m = 0; m < 1.78; m += 0.13) {
        const h = roof(m) + 0.1 - c * 0.08;
        px(g, ['#6b5236', '#5c452c', '#775c3e', '#523d27'][Math.floor(r() * 4)], x(sd * m) - (sd < 0 ? Math.ceil(0.13 * S) : 0), y(h + r() * 0.03), Math.ceil(0.13 * S), Math.round(0.1 * S));
        px(g, '#22180e', x(sd * m), y(h), 1, Math.round(0.1 * S));
      }
    for (let m = 0; m < 1.78; m += 1 / S) px(g, '#1c130b', x(sd * m), y(roof(m) - 0.07), 1, 2);
    // stones round the posts' feet
    for (let k = 0; k < 9; k++) {
      const [sx, sy, q] = [half + 0.02 + r() * 0.36, 0.06 + (k < 5 ? 0 : 0.17), 0.09 + r() * 0.05];
      g.fillStyle = ['#5a6470', '#6a7480', '#485058'][k % 3];
      g.beginPath();
      g.ellipse(x(sd * sx), y(sy + 0.03), q * S, q * 0.75 * S, 0, 0, Math.PI * 2);
      g.fill();
      px(g, 'rgba(220,230,240,0.25)', x(sd * sx - q * 0.4), y(sy + 0.03 + q * 0.5), q * 0.8 * S, 1);
    }
  });
  px(g, CAMP.grass, 0, y(0.05), W, 0.05 * S + 1);
}

/** The door's leaf on side `sd`, hung at its own edge and reaching to the middle. */
export function gateLeaf(sd: -1 | 1, w: number, h: number): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ map: plankTex(w, h, 4, 30 + sd) });
  const m = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, h - 0.06, 0.05), wood);
  m.position.set((-sd * w) / 2, h / 2, 0);
  g.add(m);
  const rail = new THREE.MeshLambertMaterial({ color: 0x4a3622 });
  [-1, 1].forEach((f) => {
    [0.35, h - 0.4].forEach((y) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 0.13, 0.04), rail);
      b.position.set((-sd * w) / 2, y, f * 0.045);
      g.add(b);
    });
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.11, Math.hypot(w - 0.1, h - 0.95), 0.035), rail);
    d.position.set((-sd * w) / 2, h / 2 - 0.02, f * 0.043);
    d.rotation.z = -sd * Math.atan2(w - 0.1, h - 0.95);
    g.add(d);
    const pull = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.013, 5, 12), new THREE.MeshLambertMaterial({ color: 0x25282c }));
    pull.position.set(-sd * (w - 0.12), 1.05, f * 0.075);
    g.add(pull);
  });
  return g;
}

/** What stands before the door in the room. */
export function buildGate(kit: RoomKit, haloM: THREE.SpriteMaterial, pine: (x: number, z: number, h: number, kind: number, ry: number) => void) {
  const { L, SHOP_Z, add, block, box, glow, group, halfAt, pool } = kit;
  const Z = SHOP_Z + 0.13;
  const bark = barkTex();
  const barkM = L(0xffffff, { map: bark });
  const endM = L(0xb08a5a);
  const at = group(0, 0, Z, 0);
  const V = THREE.Vector3;
  /** A log (or pole) from a to b. */
  const log = (a: [number, number, number], b: [number, number, number], r: number, m: THREE.Material | THREE.Material[] = [barkM, endM, endM], taper = 0.85) => {
    const [p, q] = [new V(...a), new V(...b)];
    const o = add(new THREE.CylinderGeometry(r * taper, r, p.distanceTo(q), 9), m, 0, 0, 0, 0, at);
    o.position.copy(p).lerp(q, 0.5);
    o.quaternion.setFromUnitVectors(new V(0, 1, 0), q.sub(p).normalize());
    return o;
  };
  const rope = (a: [number, number, number], b: [number, number, number]) => log(a, b, 0.011, L(0xd8c79a), 1);
  const lantern = (x: number, y: number, z: number) => {
    box(0.15, 0.2, 0.15, glow(0xffd27a), x, y, z, 0, at);
    [-1, 1].forEach((i) => [-1, 1].forEach((j) => box(0.02, 0.22, 0.02, L(0x24262a), x + i * 0.08, y, z + j * 0.08, 0, at)));
    box(0.2, 0.03, 0.2, L(0x24262a), x, y + 0.12, z, 0, at);
    box(0.2, 0.03, 0.2, L(0x24262a), x, y - 0.12, z, 0, at);
    const s = new THREE.Sprite(haloM);
    s.scale.setScalar(1.3);
    s.position.set(x, y, z);
    at.add(s);
  };
  const sign = (w: number, h: number, x: number, y: number, z: number) => {
    const t = canvasTexture(Math.round(w * 128), Math.round(h * 128), (g, W, H) => {
      g.save();
      g.translate(0, H);
      g.rotate(-Math.PI / 2);
      paintPlanks(g, H, W, 2, 5);
      g.restore();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `bold ${Math.round(H * 0.5)}px monospace`;
      g.fillStyle = '#1c120a';
      g.fillText('BACK TO THE ROTUNDA', W / 2 + 1, H / 2 + 2);
      g.fillStyle = '#f0e2b8';
      g.fillText('BACK TO THE ROTUNDA', W / 2, H / 2 + 1);
    });
    const side = L(0x4a3622);
    return box(w, h, 0.05, [side, side, side, side, L(0xffffff, { map: t, emissive: 0x2a2010 }), side], x, y, z, 0, at);
  };
  // two log posts on stones, a crossbeam and a shake roof like the trail map's, and a split-rail fence to the walls
  const F = 0.42;
  const stone = [0x5a6470, 0x6a7480, 0x485058];
  const r = seeded(41);
  [-1, 1].forEach((sd) => {
    log([sd * 1.02, 0, F], [sd * 1.02, 2.95, F], 0.17);
    block(sd * 1.02, Z + F, 0.24, 0.24);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.28;
      const s = add(new THREE.DodecahedronGeometry(0.16 + r() * 0.06, 0), L(stone[i % 3], { flatShading: true }), sd * 1.02 + Math.cos(a) * 0.25, 0.08 + (i % 2) * 0.17, F + Math.sin(a) * 0.25, r() * 6, at);
      s.scale.y = 0.75;
    }
    // a brace under the beam
    log([sd * 1.02, 2.25, F], [sd * 0.5, 2.78, F], 0.06);
    // the fence
    const end = halfAt(SHOP_Z + 0.5) - 0.15;
    for (let k = 1; k <= 3; k++) {
      const x = 1.02 + ((end - 1.02) * k) / 3;
      log([sd * x, 0, F], [sd * x, 1.08, F], 0.085);
      [0.45, 0.85].forEach((y) => log([sd * (x - (end - 1.02) / 3 - 0.08), y + r() * 0.08, F + 0.02], [sd * (x + 0.08), y + r() * 0.08, F - 0.02], 0.055));
    }
    block(sd * ((1.02 + end) / 2), Z + F, (end - 1.02) / 2, 0.08);
    const roof = box(1.72, 0.07, 1.0, L(0xffffff, { map: plankTex(1.7, 1, 9, 50) }), sd * 0.78, 3.3, F, 0, at);
    roof.rotation.z = -sd * 0.36;
  });
  log([-1.55, 2.92, F], [1.55, 2.92, F], 0.13, undefined, 1);
  log([0, 2.95, F], [0, 3.55, F], 0.09);
  sign(1.62, 0.24, 0, 2.55, F + 0.24);
  [-0.7, 0.7].forEach((x) => rope([x, 2.66, F + 0.24], [x, 2.95, F + 0.12]));
  lantern(1.02 + 0.42, 2.42, F);
  rope([1.44, 2.54, F], [1.44, 2.82, F]);
  pool(0.4, Z + 1, 1.8, 0xffd27a, 0.4);
  // the wood comes up to the wall either side, so it isn't bare
  pine(-4.15, 13.35, 3.9, 1, 0.7);
  pine(3.0, 13.25, 3.5, 2, 2.1);
  pine(4.35, 13.9, 4.4, 0, 1.2);
}
