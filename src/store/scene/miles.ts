import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../engine/textures';
import { seeded } from '../lib/picker';

/**
 * Miles, the store cat. He's a real one: seventeen pounds, long-haired and gray, white down the nose, with a white bib, four white
 * paws, green eyes and far too much tail. He sits on the returns box, lets himself in and out by the front door,
 * and goes over on his side when you make a fuss of him.
 *
 * He's built from furry pieces posed by a handful of numbers (where his hips, chest, head and paws are), so he can
 * ease from any pose into any other, with his legs worked out from where his paws are planted. Faces +z; meters.
 */

// ---- his colors
const GRAY = 0x7d7674;
const DARK = 0x4c4648;
const TAUPE = 0xb3a9a5;
const BUFF = 0xd6bca4;
const WHITE = 0xf6f2ec;

// ---- poses

/** Everything that says how he's holding himself. Angles in radians; +pitch is nose down, except the tail's, which is up. */
const POSE_KEYS = [
  'hipY', 'hipZ', 'hipPitch', 'chestY', 'chestZ', 'chestPitch', 'headY', 'headZ', 'headPitch',
  // front paws: how far apart, up and forward, and how much further one reaches than the other; then the back ones
  'foreX', 'foreY', 'foreZ', 'foreReach', 'hindX', 'hindY', 'hindZ', 'hock',
  // over on his side, about his own long axis
  'roll',
  // how far his back end spreads when there's weight on it
  'spread',
  // the tail: its root's lift and swing, a second bend, then so much more at every joint
  'tailUp', 'tailSide', 'tailBend', 'tailCurl', 'tailWrap',
] as const;
type PoseKey = (typeof POSE_KEYS)[number];
type Pose = Record<PoseKey, number>;
export type PoseName = 'stand' | 'sit' | 'lie' | 'flop' | 'leap';

const STAND: Pose = {
  hipY: 0.262, hipZ: -0.165, hipPitch: 0, chestY: 0.268, chestZ: 0.13, chestPitch: 0, headY: 0.385, headZ: 0.275, headPitch: 0.05,
  foreX: 0.06, foreY: 0, foreZ: 0.15, foreReach: 0, hindX: 0.078, hindY: 0, hindZ: -0.18, hock: 1.1,
  roll: 0, spread: 1, tailUp: 0.75, tailSide: 0, tailBend: 0.35, tailCurl: 0.02, tailWrap: 0,
};
const POSES: Record<PoseName, Pose> = {
  stand: STAND,
  // a pear: everything settles to the bottom, with two small paws out in front of it
  sit: {
    ...STAND, hipY: 0.13, hipZ: -0.05, hipPitch: -0.2, chestY: 0.27, chestZ: 0.01, chestPitch: -1.2, headY: 0.4, headZ: 0.055, headPitch: 0,
    foreX: 0.038, foreZ: 0.15, hindX: 0.118, hindZ: 0.105, hock: 0.1, spread: 1.45, tailUp: -0.75, tailBend: 0.75, tailSide: 0.5, tailWrap: 0.33, tailCurl: 0,
  },
  lie: {
    ...STAND, hipY: 0.125, hipZ: -0.16, chestY: 0.135, chestZ: 0.09, chestPitch: -0.2, headY: 0.285, headZ: 0.185, headPitch: -0.04,
    foreX: 0.07, foreZ: 0.27, foreReach: 0.055, hindX: 0.15, hindZ: -0.02, hock: 0.1, spread: 1.25, tailUp: -0.6, tailBend: 0.6, tailSide: 0.6, tailCurl: 0, tailWrap: 0.28,
  },
  flop: {
    ...STAND, hipY: 0.14, chestY: 0.14, chestZ: 0.13, headY: 0.15, headZ: 0.32, headPitch: 0.95,
    foreX: 0.06, foreY: -0.085, foreZ: 0.09, foreReach: 0.05, hindX: 0.07, hindY: -0.08, hindZ: -0.18, hock: 1.0,
    roll: 2.1, spread: 1.18, tailUp: 0.1, tailSide: 0.75, tailBend: 0, tailCurl: -0.06, tailWrap: -0.13,
  },
  leap: { ...STAND, hipY: 0.24, chestY: 0.28, headY: 0.385, headZ: 0.3, foreZ: 0.27, foreY: 0.08, hindZ: -0.32, hindY: 0.04, hock: 0.5, tailUp: 0.2, tailBend: 0.1 },
};
/** All of him, a size up from the numbers above. */
const SIZE = 1.15;

// ---- the walk: each paw is planted for most of the cycle, sliding back under him, then swings through
const STRIDE = 0.27;
const PLANTED = 0.64;
/** Back left, front left, back right, front right: how a cat goes. */
const FOOTFALL = { hindL: 0, foreL: 0.25, hindR: 0.5, foreR: 0.75 };

/** Where a paw is at `u` (0..1) round the walk: how far ahead of its resting place, and how high. */
export function gait(u: number): [ahead: number, up: number] {
  const k = u - Math.floor(u);
  if (k < PLANTED) return [STRIDE * (0.5 - k / PLANTED), 0];
  const s = (k - PLANTED) / (1 - PLANTED);
  return [STRIDE * (-0.5 + s * s * (3 - 2 * s)), Math.sin(Math.PI * s) * 0.045];
}
/** How much of the cycle a distance covers, so a planted paw stays exactly where it was put. */
export const cycles = (distance: number) => (distance * PLANTED) / STRIDE;

/** The knee (or elbow) of a two-part leg from `a` to `b`, bent toward ±z; `b` is pulled in if it's out of reach. */
export function bendLeg(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, toward: 1 | -1, knee: THREE.Vector3) {
  const u = b.clone().sub(a);
  const far = u.length();
  u.divideScalar(far || 1);
  const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, far));
  b.copy(a).addScaledVector(u, d);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const out = new THREE.Vector3(0, 0, toward).addScaledVector(u, -u.z * toward);
  if (out.lengthSq() < 1e-8) out.set(0, 1, 0);
  knee.copy(a).addScaledVector(u, along).addScaledVector(out.normalize(), Math.sqrt(Math.max(0, l1 * l1 - along * along)));
}

// ---- fur

const rnd = seeded(77);
const tmpColor = new THREE.Color();
type Paint = (n: THREE.Vector3, p: THREE.Vector3) => number;

const paintGeo = (geo: THREE.BufferGeometry, paint: Paint) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const c = new Float32Array(p.count * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    tmpColor.set(paint(b.fromBufferAttribute(n, i), a.fromBufferAttribute(p, i))).toArray(c, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
};

/** A lock of hair: a flat three-sided spike from `at` along `dir`, lit like the fur it grows out of (`n`). */
const lock = (at: THREE.Vector3, dir: THREE.Vector3, n: THREE.Vector3, len: number, wide: number, root: number, tip: number) => {
  const across = new THREE.Vector3().crossVectors(dir, n).normalize().multiplyScalar(wide / 2);
  const out = n.clone().multiplyScalar(wide * 0.35);
  const end = at.clone().addScaledVector(dir, len);
  const l = at.clone().add(across);
  const r = at.clone().sub(across);
  const top = at.clone().add(out);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([l, end, top, top, end, r, r, end, l].flatMap((v) => v.toArray()), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 9 }, () => n.toArray()).flat(), 3));
  const a = new THREE.Color(root).toArray();
  const b = new THREE.Color(tip).toArray();
  g.setAttribute('color', new THREE.Float32BufferAttribute([a, b, a, a, b, a, a, b, a].flat(), 3));
  return g;
};

interface Coat {
  /** Half sizes of the egg underneath. */
  r: [number, number, number];
  paint: Paint;
  locks: number;
  len: number;
  wide?: number;
  /** Which way the hair falls, before it's laid against the body. */
  fall: (n: THREE.Vector3) => THREE.Vector3;
  /** Skip hair where it would get in the way. */
  bare?: (n: THREE.Vector3) => boolean;
}
/** An egg covered in locks of hair. */
const furry = ({ r, paint, locks, len, wide = 0.017, fall, bare }: Coat) => {
  const egg = new THREE.SphereGeometry(1, 14, 10).scale(...r);
  egg.computeVertexNormals();
  const parts = [paintGeo(egg, paint)];
  for (let i = 0; i < locks; i++) {
    // evenly scattered over the egg, with a bit of a mess
    const y = 1 - (2 * (i + 0.5)) / locks;
    const a = i * 2.39996 + rnd() * 0.5;
    const s = Math.sqrt(1 - y * y);
    const n = new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s);
    if (bare?.(n)) continue;
    const at = n.clone().multiply(new THREE.Vector3(...r)).multiplyScalar(0.95);
    const nn = n.clone().divide(new THREE.Vector3(...r)).normalize();
    const dir = fall(n);
    // combed over the body, never into it
    dir.addScaledVector(nn, 0.3 - Math.min(0, dir.dot(nn))).add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.35)).normalize();
    const c = paint(nn, at);
    const root = tmpColor.set(c).multiplyScalar(0.8 + rnd() * 0.12).getHex();
    const tip = tmpColor.set(c).lerp(new THREE.Color(WHITE), rnd() * 0.3).getHex();
    parts.push(lock(at, dir, nn, len * (0.7 + rnd() * 0.6), wide, root, tip));
  }
  return mergeGeometries(parts)!;
};

const mix = (a: number, b: number, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), Math.min(1, Math.max(0, k))).getHex();

/** Dark along the spine, taupe down the flanks with faint stripes, cream underneath. */
const coatPaint =
  (stripe: number): Paint =>
  (n, p) => {
    const flank = mix(GRAY, TAUPE, (0.55 - n.y) * 1.3);
    const c = n.y > 0.72 ? mix(GRAY, DARK, (n.y - 0.6) * 2.4) : n.y < -0.55 ? mix(TAUPE, 0xc9bcb3, (-n.y - 0.4) * 1.6) : flank;
    return Math.sin(p.z * stripe + n.y * 2.5) > 0.7 && n.y > -0.3 ? mix(c, DARK, 0.32) : c;
  };

/** His face, straight on: 64 px square over the front of his head. */
const faceTexture = () =>
  canvasTexture(64, 64, (g, w, h) => {
    const hex = (c: number) => '#' + new THREE.Color(c).getHexString();
    px(g, hex(GRAY), 0, 0, w, h);
    // cheeks go cream toward the ruff
    for (let y = 34; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const out = Math.abs(x - 31.5) / 32;
        const k = (y - 34) / 26 + out * 0.45 - 0.25 + (rnd() - 0.5) * 0.3;
        if (k > 0) px(g, hex(mix(GRAY, BUFF, k)), x, y, 1, 1);
      }
    // the tabby M on a dark forehead
    for (let x = 12; x < 52; x++) {
      const bar = Math.abs(x - 31.5);
      const len = 20 - bar * 0.35 + ((x * 7) % 5);
      px(g, hex(Math.floor(bar / 2.6) % 2 ? DARK : 0x5d5553), x, 0, 1, len);
    }
    px(g, hex(DARK), 8, 24, 5, 2);
    px(g, hex(DARK), 51, 24, 5, 2);
    px(g, hex(DARK), 5, 36, 9, 2);
    px(g, hex(DARK), 50, 36, 9, 2);
    // dark either side of the nose, pale rings round the eyes
    for (const s of [-1, 1]) {
      const cx = 31.5 + s * 13.5;
      g.fillStyle = hex(0x544c4b);
      g.beginPath();
      g.ellipse(31.5 + s * 9, 38, 5, 8, 0, 0, 7);
      g.fill();
      g.fillStyle = '#dcc7b4';
      g.beginPath();
      g.ellipse(cx, 28.5, 8.6, 7, s * 0.12, 0, 7);
      g.fill();
    }
    // the blaze: a point between the eyes, widening down his nose
    for (let y = 17; y < 42; y++) {
      const half = y < 25 ? (y - 16) * 0.22 : 2.2 + (y - 25) * 0.05;
      px(g, hex(WHITE), Math.round(32 - half), y, Math.max(1, Math.round(half * 2)), 1);
    }
    g.fillStyle = hex(0xe9e0d8);
    g.beginPath();
    g.ellipse(32, 54, 12, 10, 0, 0, 7);
    g.fill();
  });

const HEAD = { x: 0.07, y: 0.061, z: 0.062 };

/** The front half of his head wears the painted face, the back of it plain fur. */
const headGeo = () => {
  const g = new THREE.SphereGeometry(1, 20, 14).scale(HEAD.x, HEAD.y, HEAD.z);
  g.computeVertexNormals();
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / HEAD.x;
    const y = p.getY(i) / HEAD.y;
    // behind the ears, only the color at the edge of the painting
    const k = p.getZ(i) < 0.002 ? 0.49 / Math.max(0.05, Math.hypot(x, y)) : 0.49;
    uv.setXY(i, 0.5 + x * k, 0.5 + y * k);
  }
  return g;
};

// ---- the cat himself

export function buildMiles() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const fur = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const basic = (color: number) => new THREE.MeshBasicMaterial({ color });
  const lam = (color: number) => new THREE.MeshLambertMaterial({ color });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    to.add(o);
    return o;
  };
  const back = (n: THREE.Vector3) => new THREE.Vector3(n.x * 0.2, -0.45, -1);

  const hips = add(furry({ r: [0.146, 0.134, 0.142], paint: coatPaint(62), locks: 520, len: 0.07, fall: back }), fur, body);
  const middle = add(furry({ r: [0.146, 0.138, 0.16], paint: (n, p) => (n.y < -0.55 && n.z > 0.05 && Math.abs(n.x) < 0.38 ? 0xeee6de : coatPaint(58)(n, p)), locks: 540, len: 0.078, fall: back }), fur, body);
  const chest = add(
    furry({ r: [0.112, 0.114, 0.115], paint: (n, p) => (Math.abs(n.x) < 0.45 && n.y < 0.5 && (n.z > 0.45 || n.y < -0.3) ? WHITE : coatPaint(75)(n, p)), locks: 360, len: 0.07, fall: back }),
    fur,
    body,
  );
  // the ruff: a white bib, cream either side of it, gray round the back
  const bib: Paint = (n) => {
    const a = Math.abs(Math.atan2(n.x, n.z));
    return a < 0.55 ? WHITE : a < 1.05 ? mix(0xe6d3c0, BUFF, (a - 0.55) * 2.4) : a < 1.7 ? mix(BUFF, TAUPE, (a - 1.05) * 1.6) : GRAY;
  };
  const neck = add(
    furry({ r: [0.08, 0.078, 0.078], paint: bib, locks: 380, len: 0.105, wide: 0.018, fall: (n) => new THREE.Vector3(n.x * 0.75, -1, n.z * 0.75), bare: (n) => n.y > 0.75 }),
    fur,
    body,
  );
  // his collar's down in there somewhere: you mostly see the tag
  const tag = add(new THREE.CylinderGeometry(0.0125, 0.0125, 0.004, 10).rotateX(Math.PI / 2), lam(0xe8c62a), neck, 0.012, 0.004, 0.098);
  tag.rotation.x = -0.25;
  add(new THREE.CylinderGeometry(0.006, 0.006, 0.005, 6).rotateX(Math.PI / 2), lam(0x2a2420), tag);

  // ---- head
  const head = new THREE.Group();
  head.rotation.order = 'YXZ';
  head.scale.setScalar(1.14);
  body.add(head);
  const face = faceTexture();
  const faceM = new THREE.MeshLambertMaterial({ map: face });
  add(headGeo(), faceM, head);
  add(paintGeo(new THREE.SphereGeometry(1, 12, 12, Math.PI, Math.PI).scale(HEAD.x * 1.006, HEAD.y * 1.006, HEAD.z * 1.006), (_, q) => (q.y > 0.03 ? 0x5d5553 : GRAY)), fur, head);
  // cheek fluff, and the soft bits of the muzzle
  add(
    furry({
      r: [0.071, 0.052, 0.045], paint: (n) => (n.y > 0.15 ? GRAY : mix(TAUPE, BUFF, -n.y * 1.8)), locks: 170, len: 0.044, wide: 0.013,
      fall: (n) => new THREE.Vector3(Math.sign(n.x) * 0.8, -0.8, -0.25), bare: (n) => Math.abs(n.x) < 0.5 || n.y > 0.35 || n.z > 0.72,
    }),
    fur, head, 0, -0.008, -0.008,
  );
  const pale: Paint = (n) => (n.y > 0.5 ? 0xe2d8cf : 0xefe8e0);
  add(
    mergeGeometries([
      paintGeo(new THREE.SphereGeometry(1, 9, 7).scale(0.02, 0.0145, 0.018).translate(-0.0125, 0, 0), pale),
      paintGeo(new THREE.SphereGeometry(1, 9, 7).scale(0.02, 0.0145, 0.018).translate(0.0125, 0, 0), pale),
      paintGeo(new THREE.SphereGeometry(1, 8, 6).scale(0.017, 0.013, 0.015).translate(0, -0.016, -0.004), () => WHITE),
    ])!,
    fur, head, 0, -0.027, 0.055,
  );
  // nose and the line of his mouth, turned down: he has notes
  add(new THREE.ConeGeometry(0.0092, 0.011, 3).rotateX(Math.PI).scale(1.15, 1, 0.8), lam(0x9a5a50), head, 0, -0.0145, 0.0725);
  const mouthM = basic(0x4a3430);
  add(new THREE.BoxGeometry(0.0016, 0.01, 0.002), mouthM, head, 0, -0.025, 0.0725);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.013, 0.0016, 0.002), mouthM, head, s * 0.0066, -0.0325, 0.0705).rotation.set(0, s * 0.35, -s * 0.38);
  const whiskerGeo = new THREE.BufferGeometry();
  whiskerGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [-1, 1].flatMap((s) => [0.3, 0.12, -0.06, -0.25, -0.45].flatMap((up, i) => {
        const y = -0.024 - i * 0.002;
        return [s * 0.02, y + 0.0011, 0.066, s * 0.02, y - 0.0011, 0.066, s * (0.105 - i * 0.004), y + up * 0.08, 0.045 - i * 0.003];
      })),
      3,
    ),
  );
  add(whiskerGeo, new THREE.MeshBasicMaterial({ color: 0xf2eee8, side: THREE.DoubleSide }), head);

  const green = lam(0xa9b84e);
  green.emissive.set(0x3c4418);
  const rim = basic(0x2a2220);
  const pupilM = basic(0x0e0c10);
  const glint = basic(0xffffff);
  const pupils: THREE.Object3D[] = [];
  const eyes = [-1, 1].map((s) => {
    const e = new THREE.Group();
    e.position.set(s * 0.0288, 0.0065, 0.0535);
    e.rotation.set(-0.06, s * 0.42, s * 0.1);
    head.add(e);
    add(new THREE.SphereGeometry(1, 12, 8).scale(0.0158, 0.0135, 0.005), rim, e);
    add(new THREE.SphereGeometry(1, 12, 8).scale(0.0138, 0.0117, 0.0075), green, e);
    pupils.push(add(new THREE.SphereGeometry(1, 10, 8).scale(0.0062, 0.0098, 0.002), pupilM, e, 0, 0, 0.0068));
    add(new THREE.BoxGeometry(0.0034, 0.0034, 0.001), glint, e, 0.0035, 0.0045, 0.0092);
    return e;
  });
  const ears = [-1, 1].map((s) => {
    const ear = new THREE.Group();
    ear.position.set(s * 0.043, 0.042, -0.008);
    ear.rotation.set(-0.12, s * 0.3, -s * 0.34);
    head.add(ear);
    const shell = new THREE.CylinderGeometry(0.009, 0.036, 0.066, 9, 3).scale(1, 1, 0.42).translate(0, 0.03, 0);
    const inside = new THREE.CylinderGeometry(0.006, 0.027, 0.054, 9, 1).scale(1, 1, 0.42).translate(0, 0.029, 0.0064);
    const parts = [paintGeo(shell, (_, p) => (p.y > 0.045 ? DARK : GRAY)), paintGeo(inside, (_, p) => (p.y > 0.04 ? 0xa88478 : 0xc79c8c))];
    // pale wisps out of the inside corner
    for (let i = 0; i < 7; i++) {
      const n = new THREE.Vector3(0, 0, 1);
      parts.push(lock(new THREE.Vector3(-s * (0.02 - i * 0.004), 0.008 + i * 0.002, 0.012), new THREE.Vector3(s * (0.15 + i * 0.12), 0.9, 0.12).normalize(), n, 0.024 + (i % 3) * 0.007, 0.006, 0xe8dcd2, WHITE));
    }
    add(mergeGeometries(parts)!, fur, ear);
    return ear;
  });

  // ---- legs: fluffy thigh, barred shin, white paw (and white knee socks behind)
  const barred: Paint = (n, p) => (Math.sin(p.y * 210) > 0.25 && n.z > -0.7 ? DARK : n.x * n.x > 0.6 ? mix(GRAY, BUFF, 0.35) : GRAY);
  const down = () => new THREE.Vector3(0, -1, -0.2);
  /** A limb hanging down from its joint, thick at the top. */
  const limb = (len: number, r0: number, r1: number, paint: Paint) => paintGeo(new THREE.CylinderGeometry(r0, r1, len + 0.012, 9).translate(0, -len / 2, 0), paint);
  const pawGeo = mergeGeometries([
    paintGeo(new THREE.SphereGeometry(1, 10, 7).scale(0.026, 0.019, 0.033).translate(0, 0.019, 0.01), () => WHITE),
    ...[-1, 0, 1].map((i) => paintGeo(new THREE.SphereGeometry(1, 6, 5).scale(0.0095, 0.011, 0.011).translate(i * 0.0145, 0.013, 0.036 - Math.abs(i) * 0.004), () => WHITE)),
  ])!.scale(1.2, 1.1, 1.15);
  const FORE = { l1: 0.12, l2: 0.125 };
  const HIND = { l1: 0.115, l2: 0.115, sock: 0.085 };
  const thighGeo = furry({ r: [0.062, 0.085, 0.078], paint: coatPaint(90), locks: 110, len: 0.05, fall: down }).translate(0, -0.045, 0);
  const shoulderGeo = furry({ r: [0.044, 0.07, 0.05], paint: coatPaint(90), locks: 70, len: 0.04, fall: down }).translate(0, -0.05, 0);
  const shinGeo = limb(HIND.l2, 0.042, 0.026, barred);
  const armGeo = mergeGeometries([limb(FORE.l2, 0.034, 0.026, barred), paintGeo(new THREE.CylinderGeometry(0.0275, 0.0285, 0.026, 9).translate(0, -FORE.l2 + 0.008, 0), () => WHITE)])!;
  const sockGeo = limb(HIND.sock, 0.026, 0.027, () => WHITE);
  const legs = (['foreL', 'foreR', 'hindL', 'hindR'] as const).map((name) => {
    const front = name.startsWith('fore');
    return {
      name,
      front,
      s: name.endsWith('L') ? 1 : -1,
      upper: add(front ? shoulderGeo : thighGeo, fur, body),
      lower: add(front ? armGeo : shinGeo, fur, body),
      sock: front ? null : add(sockGeo, fur, body),
      paw: add(pawGeo, fur, body),
    };
  });

  // ---- the tail, thick as a feather duster
  const TAIL = 8;
  const tail: THREE.Group[] = [];
  let hang: THREE.Object3D = body;
  for (let i = 0; i < TAIL; i++) {
    const j = new THREE.Group();
    j.rotation.order = 'YXZ';
    if (i) j.position.z = -0.046;
    hang.add(j);
    const fat = 0.02 + Math.sin(((i + 1.2) / (TAIL + 1)) * Math.PI) * 0.018;
    const c = i % 3 === 1 ? mix(GRAY, DARK, 0.5) : i > 5 ? DARK : GRAY;
    add(
      furry({ r: [fat, fat, 0.036], paint: (n) => (n.y < -0.3 ? mix(c, TAUPE, 0.6) : c), locks: 95, len: i > 5 ? 0.085 : 0.072, wide: 0.014, fall: (n) => new THREE.Vector3(n.x * 0.55, n.y * 0.55, -1) }).translate(0, 0, -0.023),
      fur,
      j,
    );
    tail.push(j);
    hang = j;
  }

  // a soft patch of shade, so he's on the ground and not over it
  const shadeM = new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    map: canvasTexture(32, 32, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let r = 15; r > 3; r -= 2) {
        g.fillStyle = 'rgba(8,6,16,.09)';
        g.beginPath();
        g.arc(16, 16, r, 0, 7);
        g.fill();
      }
    }),
  });
  shadeM.userData.seeThrough = true;
  const shade = add(new THREE.PlaneGeometry(0.46, 0.68).rotateX(-Math.PI / 2), shadeM, group, 0, 0.006, 0);

  // ---- putting him in a pose
  const DOWN = new THREE.Vector3(0, -1, 0);
  const joint = new THREE.Vector3();
  const foot = new THREE.Vector3();
  const knee = new THREE.Vector3();
  const seg = new THREE.Vector3();
  const aim = (o: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) => {
    o.position.copy(from);
    o.quaternion.setFromUnitVectors(DOWN, seg.subVectors(to, from).normalize());
  };
  /** `step` is where he is in his walk and `going` how much of it to show; `sway` swings the tail. */
  const hold = (p: Pose, step: number, going: number, sway: (i: number) => number, breath: number) => {
    const bob = going * Math.sin(step * Math.PI * 4) * 0.004;
    const pivot = 0.14 * Math.min(1, p.roll);
    // over on his side he turns about his own middle
    body.rotation.z = p.roll;
    body.position.set(Math.sin(p.roll) * pivot, pivot - Math.cos(p.roll) * pivot, 0);
    hips.position.set(0, p.hipY + bob, p.hipZ);
    hips.rotation.x = p.hipPitch;
    hips.scale.set(p.spread, 1, 1 + (p.spread - 1) * 0.5);
    chest.position.set(0, p.chestY - bob, p.chestZ);
    chest.rotation.x = p.chestPitch;
    middle.position.lerpVectors(hips.position, chest.position, 0.5);
    middle.rotation.x = -Math.atan2(chest.position.y - hips.position.y, chest.position.z - hips.position.z);
    middle.scale.set(1 + (p.spread - 1) * 0.7 + breath, 1 + (p.spread - 1) * 0.25 + breath, 1);
    head.position.set(0, p.headY + bob * 0.5, p.headZ);
    neck.position.lerpVectors(chest.position, head.position, 0.56);
    neck.rotation.x = Math.atan2(head.position.z - chest.position.z, head.position.y - chest.position.y) * 0.7;
    legs.forEach(({ name, front, s, upper, lower, sock, paw }) => {
      const [ahead, up] = gait(step + FOOTFALL[name]);
      if (front) {
        joint.set(s * 0.066, -0.03, 0.03).applyAxisAngle(X, p.chestPitch * 0.4).add(chest.position);
        foot.set(s * p.foreX, p.foreY + 0.028 + up * going, p.foreZ + s * p.foreReach + ahead * going);
        bendLeg(joint, foot, FORE.l1, FORE.l2, -1, knee);
        aim(upper, joint, knee);
        aim(lower, knee, foot);
        paw.position.copy(foot).y -= 0.028;
      } else {
        joint.set(s * 0.084 * (1 + (p.spread - 1) * 0.7), -0.01, -0.02).applyAxisAngle(X, p.hipPitch * 0.5).add(hips.position);
        const lift = p.hock + (up / 0.045) * going * 0.25;
        const z = p.hindZ + ahead * going;
        foot.set(s * p.hindX, p.hindY + 0.022 + up * going + Math.sin(lift) * HIND.sock, z - Math.cos(lift) * HIND.sock);
        bendLeg(joint, foot, HIND.l1, HIND.l2, 1, knee);
        aim(upper, joint, knee);
        aim(lower, knee, foot);
        seg.set(0, -Math.sin(lift), Math.cos(lift));
        paw.position.copy(foot).addScaledVector(seg, HIND.sock).y -= 0.022;
        sock!.position.copy(foot);
        sock!.quaternion.setFromUnitVectors(DOWN, seg);
      }
      // paws lie flat on the ground, but point along the leg when he's on his side
      paw.rotation.x = Math.min(1, Math.abs(p.roll)) * 0.5 + (up / 0.045) * going * 0.5;
    });
    tail[0].position.set(0, 0.03, -0.12).applyAxisAngle(X, p.hipPitch).add(hips.position);
    tail.forEach((j, i) => {
      j.rotation.x = i === 0 ? p.tailUp : i === 1 ? p.tailBend : p.tailCurl;
      j.rotation.y = (i === 0 ? p.tailSide : p.tailWrap) + sway(i);
    });
  };
  /** One front paw (`s`: which) off the ground and out at you: 0 where it stands, 1 at the end of a swipe. After `hold`. */
  const swipe = (p: Pose, s: number, k: number) => {
    const leg = legs.find((l) => l.front && l.s === s);
    if (!leg || k <= 0) return;
    joint.set(s * 0.066, -0.03, 0.03).applyAxisAngle(X, p.chestPitch * 0.4).add(chest.position);
    // up past his chin, then down and across
    foot.set(s * (p.foreX + 0.035 * Math.sin(k * Math.PI)), p.foreY + 0.028 + 0.27 * Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.62), p.foreZ + 0.13 * k);
    bendLeg(joint, foot, FORE.l1, FORE.l2, -1, knee);
    aim(leg.upper, joint, knee);
    aim(leg.lower, knee, foot);
    leg.paw.position.copy(foot).addScaledVector(seg, 0.018); // out past the end of his arm
    leg.paw.rotation.x = -1.15 * Math.min(1, k * 2);
  };
  /** Extra light on him, for a room lit brighter than the lamps that reach him (1 = none); warm, against the blue of the lot. */
  const lift = (k: number) => [fur, faceM].forEach((m) => m.color.setRGB(k, 1 + (k - 1) * 0.9, 1 + (k - 1) * 0.62));
  return { group, head, eyes, ears, pupils, shade, hold, swipe, lift };
}
const X = new THREE.Vector3(1, 0, 0);

// ---- what he does

export type Step =
  | { go: [x: number, z: number] }
  | { hop: [x: number, y: number, z: number] }
  | { rest: 'sit' | 'lie'; secs: number; face?: number }
  | { then: () => void };

const PACE = 0.62; // m/s: in no hurry
const TURN = 5;
const FUSS = 5.2; // how long he'll put up with being adored, s
/** Pets before he's had enough, and how many seconds it takes him to forgive one of them. */
export const TOO_MUCH = 4.6;
const FORGIVES = 15;
/** A telling-off: he sits up and squares off, three swipes, and a moment to think about what you did. */
const TELL = { secs: 3.1, first: 0.62, every: 0.4, swipes: 3 };
/** Then he won't be touched for a bit, s. */
const HUFF = 9;
/** What came of petting him: he liked it, he's putting up with more of it, he's had enough (look out), or he's not having it. */
export type Petted = 'purr' | 'more' | 'enough' | 'no';
const ease = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export type Miles = ReturnType<typeof createMiles>;

/** Miles, and a list of things he means to do next. `slope` is how far what's under him tips up toward +z (radians). */
export function createMiles(reduce: boolean, slope: (at: THREE.Vector3) => number = () => 0, onSwipe: () => void = () => undefined) {
  const cat = buildMiles();
  cat.group.scale.setScalar(SIZE);
  const at = cat.group.position;
  const pose = { ...POSES.sit };
  let want: PoseName = 'sit';
  let steps: Step[] = [];
  let yaw = 0;
  let faceTo = 0;
  let step = 0;
  let going = 0;
  let ground = 0;
  let hop: { from: THREE.Vector3; to: THREE.Vector3; t: number; secs: number } | null = null;
  let rested = 0;
  let fuss = -1;
  /** How overstimulated he is (pets, less what he's forgiven), how far into telling you off, and how long he's still cross. */
  let nerves = 0;
  let tell = -1;
  let swiped = 0;
  let huff = 0;
  let blinkAt = 2;
  let blink = 1;
  let wide = 1;
  let lookYaw = 0;
  let lookPitch = 0;
  let glance = 0;
  let nextGlance = 1;
  let earT = 3;
  let cross = 0;
  let tailT = 0;
  const viewer = new THREE.Vector3();

  const settle = () => {
    Object.assign(pose, POSES[want]);
    cat.group.rotation.y = yaw;
  };
  const next = () => {
    steps.shift();
    rested = 0;
  };
  return {
    group: cat.group,
    at,
    lift: cat.lift,
    /** Nothing left to do. */
    get idle() {
      return !steps.length && !hop;
    },
    /** Staying put (sitting, lying or being adored). */
    get resting() {
      return !hop && (fuss >= 0 || tell >= 0 || !steps.length || 'rest' in steps[0]);
    },
    /** Put him somewhere, already settled. `floor` is the height he counts as the ground there. */
    place(x: number, y: number, z: number, facing: number, how: 'sit' | 'lie', floor = 0) {
      at.set(x, y, z);
      yaw = faceTo = facing;
      want = how;
      ground = floor;
      steps = [];
      hop = null;
      settle();
    },
    setGround(y: number) {
      ground = y;
    },
    plan(todo: Step[]) {
      steps = [...todo];
      rested = 0;
    },
    /** Get up and move along now. */
    moveAlong() {
      if (steps.length && 'rest' in steps[0]) next();
    },
    /**
     * Make a fuss of him. On the ground he goes over on his side; up on something he leans into it. Keep it up and his
     * ears go back and his tail starts going; keep it up past that and he gets you with his paws (Sam, 2026-12-23:
     * the real Miles gets overstimulated).
     */
    adore(from: THREE.Vector3): Petted {
      if (hop || tell >= 0 || huff > 0) {
        earT = Math.min(earT, 0.22);
        return 'no';
      }
      viewer.copy(from);
      nerves += 1;
      if (nerves >= TOO_MUCH) {
        fuss = -1;
        tell = 0;
        swiped = 0;
        return 'enough';
      }
      if (fuss >= 0) return 'more';
      fuss = 0;
      return 'purr';
    },
    update(dt: number, t: number) {
      if (tell < 0) nerves = Math.max(0, nerves - dt / FORGIVES);
      huff = Math.max(0, huff - dt);
      const low = at.y < ground + 0.12;
      let goal: PoseName = want;
      let speed = 0;
      if (hop) {
        hop.t += dt;
        const k = Math.min(1, hop.t / hop.secs);
        const crouch = 0.28; // of the hop, gathering himself
        const u = Math.max(0, (k - crouch) / (1 - crouch));
        at.lerpVectors(hop.from, hop.to, u);
        const rise = Math.max(0.12, (hop.to.y - hop.from.y) * 0.25 + 0.12);
        at.y = hop.from.y + (hop.to.y - hop.from.y) * (hop.to.y > hop.from.y ? Math.sin((u * Math.PI) / 2) : 1 - Math.cos((u * Math.PI) / 2)) + Math.sin(Math.PI * u) * rise;
        goal = u > 0 && u < 0.85 ? 'leap' : 'sit';
        cat.group.rotation.x = u > 0 && u < 1 ? (hop.to.y > hop.from.y ? -0.5 : 0.45) * Math.sin(Math.PI * u) : 0;
        if (k >= 1) {
          at.copy(hop.to);
          hop = null;
        }
      } else if (tell >= 0) {
        // up, square on to you, and then the paws
        tell += dt;
        goal = 'sit';
        faceTo = Math.atan2(viewer.x - at.x, viewer.z - at.z);
        while (swiped < TELL.swipes && tell > TELL.first + TELL.every * (swiped + 0.45)) {
          swiped++;
          onSwipe();
        }
        if (tell > TELL.secs) {
          tell = -1;
          nerves = 1;
          huff = HUFF;
          want = 'sit';
          // that's you told. He'll be over there
          if (steps.length && 'rest' in steps[0]) next();
        }
      } else if (fuss >= 0) {
        fuss += dt;
        const toward = Math.atan2(viewer.x - at.x, viewer.z - at.z);
        if (low) {
          // paws toward you, chin up
          faceTo = toward - Math.PI / 2;
          goal = fuss < FUSS - 0.9 ? 'flop' : 'sit';
        } else goal = 'sit';
        if (fuss > FUSS) fuss = -1;
      } else if (steps.length) {
        const s = steps[0];
        if ('go' in s) {
          const dx = s.go[0] - at.x;
          const dz = s.go[1] - at.z;
          const d = Math.hypot(dx, dz);
          goal = 'stand';
          if (d < 0.03) next();
          else {
            faceTo = Math.atan2(dx, dz);
            // gets up first, and turns before he sets off
            const off = Math.abs(wrap(faceTo - yaw));
            const up = pose.hipY > 0.22 && pose.roll < 0.2 ? 1 : 0;
            speed = PACE * up * Math.max(0, 1 - off / 0.9) * Math.min(1, 0.35 + d * 3);
            const m = Math.min(d, speed * dt);
            at.x += (dx / d) * m;
            at.z += (dz / d) * m;
            step += cycles(m / SIZE);
          }
        } else if ('hop' in s) {
          const to = new THREE.Vector3(...s.hop);
          faceTo = Math.atan2(to.x - at.x, to.z - at.z);
          goal = 'sit';
          if (Math.abs(wrap(faceTo - yaw)) < 0.12) {
            hop = { from: at.clone(), to, t: 0, secs: 0.75 + Math.abs(to.y - at.y) * 0.25 };
            next();
          }
        } else if ('rest' in s) {
          goal = s.rest;
          if (s.face !== undefined) faceTo = s.face;
          rested += dt;
          if (rested >= s.secs) next();
        } else {
          s.then();
          next();
        }
        want = goal === 'stand' ? 'sit' : goal;
      }

      if (!hop) cat.group.rotation.x += (-slope(at) - cat.group.rotation.x) * (reduce ? 1 : Math.min(1, dt * 10));

      // ease into it
      const k = reduce ? 1 : 1 - Math.exp(-dt * (goal === 'leap' ? 14 : goal === 'stand' ? 8 : 5));
      const to = POSES[goal];
      POSE_KEYS.forEach((key) => (pose[key] += (to[key] - pose[key]) * k));
      const turn = wrap(faceTo - yaw);
      yaw += reduce ? turn : Math.sign(turn) * Math.min(Math.abs(turn), TURN * dt * Math.min(1, 0.25 + Math.abs(turn)));
      cat.group.rotation.y = yaw;
      going += ((speed > 0.02 ? 1 : 0) - going) * Math.min(1, dt * 8);

      // the tail: a slow curl of the tip, quicker when he's pleased; straight up behind him on the move
      const happy = fuss >= 0 ? 1 : 0;
      // ...and it lashes when he's had about enough: the warning
      const crossTo = tell >= 0 || huff > HUFF - 3 ? 1 : fuss >= 0 ? ease((nerves - TOO_MUCH + 2.6) / 1.6) : 0;
      cross += (crossTo - cross) * (reduce ? 1 : Math.min(1, dt * 7));
      tailT += dt * (1.1 + happy * 1.8 + cross * 5.5);
      cat.hold(pose, step, going, (i) => (reduce ? 0 : Math.sin(tailT - i * 0.55) * (0.02 + i * 0.012) * (1 + happy + cross * 2.2)), reduce ? 0 : Math.sin(t * 1.7) * 0.012);
      if (tell >= 0) {
        const n = Math.floor((tell - TELL.first) / TELL.every);
        const u = (tell - TELL.first) / TELL.every - n;
        if (n >= 0 && n < TELL.swipes) cat.swipe(pose, n % 2 ? -1 : 1, reduce ? 0.6 : u < 0.55 ? ease(u / 0.55) : ease((1 - u) / 0.45));
      }

      // eyes on you when you're being nice; otherwise wherever the interesting thing is
      if (!reduce && (nextGlance -= dt) <= 0) {
        nextGlance = 2.5 + Math.random() * 5;
        glance = Math.random() < 0.35 ? 0 : (Math.random() - 0.5) * 1.5;
      }
      let ly = going > 0.3 ? 0 : glance;
      let lp = 0;
      let tilt = 0;
      if (tell >= 0) {
        // eyes on you, chin tucked
        ly = 0;
        lp = -0.1;
      } else if (fuss >= 0) {
        const in_ = ease(fuss / 0.5) * ease((FUSS - fuss) / 0.8);
        ly = low ? 0.65 * in_ : Math.max(-1.1, Math.min(1.1, wrap(Math.atan2(viewer.x - at.x, viewer.z - at.z) - yaw)));
        lp = low ? 0 : -0.12 - Math.max(0, Math.min(0.4, Math.atan2(viewer.y - at.y - 0.35, Math.hypot(viewer.x - at.x, viewer.z - at.z)))) * 0.6;
        tilt = low ? Math.sin(t * 1.6) * 0.1 : (0.24 + Math.sin(t * 2.4) * 0.1) * in_;
      }
      const lk = Math.min(1, dt * 5);
      lookYaw += (ly - lookYaw) * lk;
      lookPitch += (lp - lookPitch) * lk;
      cat.head.rotation.set(pose.headPitch + lookPitch, lookYaw, cat.head.rotation.z + ((reduce ? 0 : tilt) - cat.head.rotation.z) * lk);
      // blinks; the slow ones are a compliment
      if ((blinkAt -= dt) <= 0) blinkAt = 3 + Math.random() * 5;
      const slow = fuss > 1.8 && fuss < 4.4;
      const shut = slow ? ease(Math.min(1, (fuss - 1.8) / 0.6, (4.4 - fuss) / 0.6)) * 0.8 : !reduce && blinkAt < 0.14 ? 1 : want === 'lie' && goal === 'lie' && fuss < 0 ? 0.45 : 0;
      blink += (1 - shut - blink) * Math.min(1, dt * 18);
      cat.eyes.forEach((e) => (e.scale.y = Math.max(0.12, blink)));
      // big round pupils when he's having a nice time
      wide += ((tell >= 0 ? 1.9 : fuss >= 0 ? 1.55 : 1) - wide) * Math.min(1, dt * 3);
      cat.pupils.forEach((p) => p.scale.set(wide, 1, 1));
      // an ear goes round now and then
      if (!reduce && (earT -= dt) <= 0) earT = 2 + Math.random() * 6;
      const flick = earT < 0.22 && !reduce ? Math.sin((earT / 0.22) * Math.PI) * 0.45 : 0;
      cat.ears[0].rotation.y = -0.3 - flick;
      // both of them out sideways and flat: leave him alone
      cat.ears.forEach((e, i) => {
        const s = i ? 1 : -1;
        e.rotation.z = -s * (0.34 + cross * 0.75);
        e.rotation.x = -0.12 - cross * 0.5;
      });

      const air = hop ? Math.max(0, at.y - Math.min(hop.from.y, hop.to.y)) : 0;
      cat.shade.visible = air < 0.05;
    },
  };
}

/** Whether he's in the store or out on the walk, for whoever draws him next. */
export const whereabouts = { inside: false };
