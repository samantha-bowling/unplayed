import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sfx } from '../../engine/sfx';
import { seeded } from '../campArt';
import { boxP, canP, part } from './garageClutter';
import { MAIL, TRIO } from './mailPaint';
import type { RoomKit } from './kit';

/**
 * The hungry sorting machine (Sam, 2026-12-22, over a street of booths and stacks of parcels: the middle was sparse and
 * the machine was spindly). A face three meters tall at the back eats the post.
 * The belts come out of its cheek and wind back and forth on two painted cabinets, either side of the way in, past
 * things that happen to a letter: a scanner that has opinions, a great big rubber stamp and a wheel of tongues that licks the envelopes.
 */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Where the face stands, and where its mouth is. */
export const FACE = { x: 0, z: 24.7, w: 2.6, h: 2.35, d: 2.4, mouthY: 0.74 };
/** The cabinets the belts wind over: `s` either side, this wide and deep. */
export const CABINET = { x: 3.6, z: 18.8, w: 2.5, d: 4.3 };
const flat = (bits: THREE.BufferGeometry[]) => mergeGeometries(bits.map((b) => (b.index ? b.toNonIndexed() : b)))!;

/** The belt, start to end: out of the face's cheek, over one cabinet, up and across the room, over the other, up to the chute. */
export function machineRoute(chuteTop: [number, number]) {
  const zs = [20.6, 19.7, 18.8, 17.9, 17.0];
  const side = (sd: number) => {
    const p: THREE.Vector3[] = [];
    zs.forEach((z, k) => {
      const out = k % 2 === 0;
      p.push(V(sd * (out ? 2.5 : 4.7), 1.0, z), V(sd * (out ? 4.7 : 2.5), 1.0, z));
      if (k < 4) p.push(V(sd * (out ? 5.1 : 2.1), 1.0, z - 0.45));
    });
    return p;
  };
  const [cx, cz] = chuteTop;
  return [
    V(-1.2, 1.0, 23.7), V(-2.2, 1.0, 22.7), V(-2.2, 1.0, 21.2), ...side(-1).slice(1),
    V(-4.95, 1.5, 16.95), V(-5.05, 3.3, 16.9), V(-5.0, 4.2, 16.6), V(-3, 4.36, 15.2), V(0, 4.4, 14.6), V(3, 4.36, 15.2), V(5.0, 4.2, 16.6), V(5.05, 3.3, 16.9), V(4.95, 1.5, 16.95),
    ...side(1).reverse().slice(0, -1), V(2.3, 1.0, 21.2), V(3.0, 1.05, 21.9), V(4.0, 1.5, 22.0), V(4.9, 3.0, 22.0), V(cx - 1.2, 4.15, cz - 1.4),
  ];
}

export function buildMailMachine(kit: RoomKit) {
  const { L, add, block, box, group, heroToys, items, room, roomTicks } = kit;
  const vc = L(0xffffff, { vertexColors: true });
  const hitM = new THREE.MeshBasicMaterial({ visible: false });
  const note = (label: string) => ({ kind: 'note' as const, label, lines: [] as string[] });
  /** An eye that looks about: `look` moves its pupil, -1..1 each way. */
  const googly = (to: THREE.Object3D, x: number, y: number, z: number, r: number) => {
    add(new THREE.SphereGeometry(r, 16, 12), L(0xffffff), x, y, z, 0, to);
    const p = add(new THREE.SphereGeometry(r * 0.46, 12, 8), L(0x181014), x, y, z + r * 0.7, 0, to);
    return (u: number, v: number) => p.position.set(x + u * r * 0.42, y + v * r * 0.42, z + r * (0.72 - 0.12 * Math.hypot(u, v)));
  };

  // ---- the cabinets
  [-1, 1].forEach((sd) => {
    const { w, d } = CABINET;
    const hex = sd < 0 ? MAIL.mint : MAIL.butter;
    const bits = [boxP(w, 0.7, d, hex, 0, 0.1, 0), boxP(w - 0.1, 0.1, d - 0.1, MAIL.plum, 0, 0, 0), boxP(w + 0.06, 0.05, d + 0.06, MAIL.cream, 0, 0.78, 0)];
    // down both long sides: a porthole, then a pair of drawers, and so on
    [-1, 1].forEach((f) => {
      const X = (f * w) / 2;
      for (let k = 0; k < 5; k++) {
        const q = -d / 2 + 0.43 + k * 0.86;
        bits.push(boxP(0.03, 0.5, 0.74, k % 2 ? MAIL.pink : MAIL.cream, X, 0.2, q));
        if (k % 2)
          [0.235, 0.475].forEach((y) => bits.push(boxP(0.05, 0.19, 0.64, MAIL.cream, X, y, q), boxP(0.05, 0.05, 0.2, MAIL.butter, X + f * 0.004, y + 0.11, q), boxP(0.075, 0.022, 0.18, MAIL.plum, X, y + 0.05, q)));
        else {
          bits.push(part(new THREE.TorusGeometry(0.17, 0.032, 8, 22).rotateY(Math.PI / 2), MAIL.pink, X + f * 0.02, 0.45, q));
          bits.push(part(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 18).rotateZ(Math.PI / 2), MAIL.foam, X + f * 0.012, 0.45, q), boxP(0.006, 0.1, 0.03, 0xf4fffc, X + f * 0.028, 0.45, q - 0.06));
        }
        // a screw in each corner of the panel
        for (const a of [-0.32, 0.32]) for (const y of [0.235, 0.665]) bits.push(boxP(0.045, 0.025, 0.025, MAIL.steel, X, y, q + a));
      }
    });
    // across the front: gauges
    [-0.8, 0, 0.8].forEach((u, k) => {
      bits.push(boxP(0.68, 0.5, 0.03, k === 1 ? MAIL.pink : MAIL.cream, u, 0.2, -d / 2));
      bits.push(part(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 20).rotateX(Math.PI / 2), MAIL.plum, u, 0.46, -d / 2 - 0.02), part(new THREE.CylinderGeometry(0.125, 0.125, 0.03, 20).rotateX(Math.PI / 2), k === 1 ? MAIL.cream : 0xffffff, u, 0.46, -d / 2 - 0.03));
      for (let i = 0; i < 5; i++) {
        const a = -0.5 + (i / 4) * (Math.PI + 1);
        bits.push(boxP(0.016, 0.016, 0.006, MAIL.plum, u + Math.cos(a) * 0.1, 0.45 + Math.sin(a) * 0.1, -d / 2 - 0.047));
      }
    });
    const g = group(sd * CABINET.x, 0, CABINET.z, 0);
    add(flat(bits), vc, 0, 0, 0, 0, g);
    const needles = [-0.8, 0, 0.8].map((u, k) => {
      const p = new THREE.Group();
      p.position.set(u, 0.46, -d / 2 - 0.052);
      g.add(p);
      box(0.012, 0.1, 0.006, L(MAIL.pink), 0, 0.045, 0, 0, p);
      return { p, k };
    });
    roomTicks.push({ room, tick: (_d, t) => needles.forEach(({ p, k }) => (p.rotation.z = Math.sin(t * (0.7 + k * 0.23) + sd + k * 2) * 0.9)) });
    // (a touch wider than it's built: the belts' bends hang over the edge)
    block(sd * CABINET.x, CABINET.z, w / 2 + 0.3, d / 2 + 0.12);
  });

  // ---- the face
  const face = group(FACE.x, 0, FACE.z, Math.PI);
  const { w, h, d } = FACE;
  const Z = d / 2;
  const head = new THREE.Group();
  face.add(head);
  {
    // built round its mouth, which goes right in
    const [mw, m0, m1] = [1.8, 0.36, 1.12];
    const bits = [
      boxP(w, h - m1, d, MAIL.pink, 0, m1, 0),
      boxP((w - mw) / 2, m1 - m0, d, MAIL.pink, -(w + mw) / 4, m0, 0),
      boxP((w - mw) / 2, m1 - m0, d, MAIL.pink, (w + mw) / 4, m0, 0),
      boxP(mw, m1 - m0, 0.1, 0x3a1424, 0, m0, Z - 0.7),
      boxP(w, m0, d, MAIL.pink, 0, 0, 0),
      boxP(w + 0.08, 0.12, d + 0.08, MAIL.plum, 0, 0, 0),
      boxP(w + 0.08, 0.09, d + 0.08, MAIL.cream, 0, h - 0.02, 0),
      // cheeks, a belly plate with vents, and a seam round it
      part(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 18).rotateX(Math.PI / 2), MAIL.rose, -1.08, 1.27, Z),
      part(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 18).rotateX(Math.PI / 2), MAIL.rose, 1.08, 1.27, Z),
      boxP(w + 0.02, 0.02, d + 0.02, 0xc04a6c, 0, 1.17, 0),
    ];
    for (let i = 0; i < 9; i++) [-1, 1].forEach((s) => bits.push(part(new THREE.SphereGeometry(0.028, 6, 5), MAIL.cream, s * (w / 2 - 0.09), 0.24 + i * 0.24, Z)));
    for (let i = 0; i < 9; i++) bits.push(part(new THREE.SphereGeometry(0.028, 6, 5), MAIL.cream, -w / 2 + 0.33 + i * 0.243, h - 0.12, Z));
    // the side you walk past: a hatch, and the hole the belt comes out of
    bits.push(boxP(0.04, 0.8, 1.0, MAIL.butter, -w / 2, 0.5, 0.1), boxP(0.07, 0.05, 0.3, MAIL.plum, -w / 2, 0.9, 0.1), boxP(0.05, 0.5, 0.8, 0x3a1424, w / 2, 0.86, 0.6));
    // top teeth
    [-0.66, -0.22, 0.22, 0.66].forEach((u, i) => bits.push(boxP(0.36, i % 3 ? 0.2 : 0.17, 0.1, 0xfffaf0, u, m1 - (i % 3 ? 0.2 : 0.17), Z - 0.07)));
    add(flat(bits), vc, 0, 0, 0, 0, head);
  }
  // its hat's the hopper: a spun metal funnel with a rolled rim
  const cone = new THREE.Group();
  cone.position.y = h + 0.06;
  head.add(cone);
  add(new THREE.LatheGeometry([[0.62, 0], [0.7, 0.05], [0.72, 0.16], [1.5, 1.08], [1.66, 1.14], [1.7, 1.2], [1.66, 1.25], [1.56, 1.2], [0.6, 0.18]].map(([a, b]) => new THREE.Vector2(a, b)), 28), L(MAIL.butter, { side: THREE.DoubleSide }), 0, 0, 0, 0, cone);
  add(flat(Array.from({ length: 14 }, (_, i) => part(new THREE.SphereGeometry(0.03, 6, 5), MAIL.cream, Math.cos((i / 14) * Math.PI * 2) * 0.75, 0.13, Math.sin((i / 14) * Math.PI * 2) * 0.75))), vc, 0, 0, 0, 0, cone);
  const looks = [-0.54, 0.54].map((u) => googly(head, u, 1.72, Z - 0.02, 0.36));
  const lids = [-0.54, 0.54].map((u) => {
    const m = add(new THREE.SphereGeometry(0.435, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), L(0xd4557a), u, 1.72, Z - 0.02, 0, head);
    return m;
  });
  // bottom jaw: teeth on a lip that comes up to bite
  const jaw = new THREE.Group();
  jaw.position.set(0, 0.36, Z - 0.07);
  head.add(jaw);
  add(flat([boxP(1.78, 0.1, 0.24, 0xc04a6c, 0, -0.06, 0.02), ...[-0.44, 0, 0.44].map((u) => boxP(0.34, 0.13, 0.1, 0xfffaf0, u, 0.03, 0))]), vc, 0, 0, 0, 0, jaw);
  block(FACE.x, FACE.z, w / 2 + 0.05, d / 2 + 0.05);

  // ---- the scanner: the post goes through its curtains, and it says what it saw
  const scan = group(-3.6, 1.05, 18.8, 0);
  add(
    flat([
      boxP(1.0, 0.9, 1.0, MAIL.pink, 0, 0.05, 0),
      boxP(1.08, 0.08, 1.08, MAIL.cream, 0, 0.94, 0),
      ...[-1, 1].flatMap((s) => [boxP(0.03, 0.6, 0.7, 0x3a1424, s * 0.5, 0.06, 0), boxP(0.05, 0.05, 0.8, MAIL.cream, s * 0.52, 0.66, 0)]),
      boxP(0.62, 0.05, 0.05, MAIL.plum, 0, 0.3, -0.5),
      boxP(0.3, 0.14, 0.24, MAIL.plum, 0.2, 1.02, 0.1),
      ...[0, 1, 2, 3].map((i) => part(new THREE.SphereGeometry(0.022, 6, 5), MAIL.cream, i % 2 ? 0.44 : -0.44, i < 2 ? 0.12 : 0.86, -0.5)),
    ]),
    vc,
    0,
    0,
    0,
    0,
    scan,
  );
  const strips = [-1, 1].flatMap((s) =>
    Array.from({ length: 6 }, (_, i) => {
      const p = new THREE.Group();
      p.position.set(s * 0.53, 0.66, -0.29 + i * 0.116);
      scan.add(p);
      box(0.015, 0.54, 0.1, L(i % 2 ? MAIL.cream : MAIL.butter), 0, -0.27, 0, 0, p);
      return { p, i, s };
    }),
  );
  const brow = new THREE.Group();
  brow.rotation.y = Math.PI;
  scan.add(brow);
  const scanEyes = [-0.21, 0.21].map((u) => googly(brow, u, 0.62, 0.49, 0.14));
  const brows = [-1, 1].map((s) => box(0.26, 0.05, 0.05, L(MAIL.plum), s * 0.21, 0.82, 0.55, 0, brow));
  const lampM = new THREE.MeshBasicMaterial({ color: MAIL.foam, fog: false });
  add(new THREE.SphereGeometry(0.1, 14, 10), lampM, -0.25, 1.1, 0, 0, scan);
  const scanHit = note('Scan a letter');
  let scanT = -1;
  let scanned = -1;
  const VERDICT = ['Free. Still sealed', 'Free. Not a scratch on it', 'Free, and untouched', 'Contents: good intentions'];
  heroToys.push({
    obj: add(new THREE.BoxGeometry(1.15, 1.25, 1.15), hitM, 0, 0.6, 0, 0, scan),
    hit: scanHit,
    act: () => {
      if (scanT >= 0 || !items.length) return;
      scanT = 0;
      sfx.whirr();
    },
  });

  // ---- the big rubber stamp: it thumps along with the belt, and harder when you ask
  const STX = 3.6;
  const STZ = 17.9;
  add(
    flat([
      ...[-0.6, 0.6].flatMap((u) => [boxP(0.13, 1.72, 0.13, MAIL.mint, u, 0.8, 0), boxP(0.2, 0.06, 0.24, MAIL.cream, u, 0.82, 0)]),
      boxP(1.5, 0.18, 0.32, MAIL.mint, 0, 2.5, 0),
      boxP(1.56, 0.05, 0.36, MAIL.cream, 0, 2.68, 0),
      ...[-0.6, -0.2, 0.2, 0.6].flatMap((u) => [part(new THREE.SphereGeometry(0.026, 6, 5), MAIL.cream, u, 2.59, -0.16)]),
    ]),
    vc,
    STX,
    0,
    STZ,
  );
  const stamp = group(STX, 1.7, STZ, 0);
  kit.soundAt('press', STX, STZ);
  add(
    flat([
      boxP(0.78, 0.1, 0.54, MAIL.pink, 0, 0, 0),
      boxP(0.84, 0.13, 0.6, MAIL.kraft, 0, 0.1, 0),
      part(new THREE.LatheGeometry([[0.2, 0], [0.12, 0.08], [0.09, 0.26], [0.14, 0.42], [0.2, 0.52], [0.19, 0.64], [0.1, 0.72], [0, 0.74]].map(([a, b]) => new THREE.Vector2(a, b)), 18), MAIL.pink, 0, 0.23, 0),
    ]),
    vc,
    0,
    0,
    0,
    0,
    stamp,
  );
  const ink = add(new THREE.RingGeometry(0.2, 0.3, 24), new THREE.MeshBasicMaterial({ color: MAIL.pink, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide }), STX, 1.34, STZ);
  ink.rotation.x = -Math.PI / 2;
  let thump = 9;
  heroToys.push({
    obj: add(new THREE.BoxGeometry(1.5, 1.7, 0.9), hitM, STX, 1.9, STZ),
    hit: note('Stamp it'),
    act: () => {
      if (thump > 0.9) thump = 0;
    },
  });

  // ---- the licking wheel: four tongues turning over the belt, each dragging over the letters as it comes round (the face had
  // the tongue, in among its teeth; Sam, 2026-12-23). Spin it and it deals letters everywhere.
  const [WX, WY, WZ] = [3.6, 2.0, 19.7];
  const TONGUE = 0.98;
  const wheel = group(WX, WY, WZ, 0);
  {
    const bits = [part(new THREE.CylinderGeometry(0.15, 0.15, 0.5, 18).rotateX(Math.PI / 2), MAIL.pink, 0, 0, 0), part(new THREE.CylinderGeometry(0.07, 0.07, 0.72, 12).rotateX(Math.PI / 2), MAIL.steel, 0, 0, 0)];
    // a pair of lips round the root of each tongue
    for (let k = 0; k < 4; k++) bits.push(part(new THREE.TorusGeometry(0.13, 0.035, 6, 14).rotateY(Math.PI / 2).scale(1, 0.62, 1.35).translate(0.17, 0, 0).rotateZ((k / 4) * Math.PI * 2), 0xc04a6c, 0, 0, 0));
    add(flat(bits), vc, 0, 0, 0, 0, wheel);
    add(flat([-0.34, 0.34].flatMap((q) => [boxP(0.1, 1.2, 0.08, MAIL.mint, 0, 0.83, q), part(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14).rotateX(Math.PI / 2), MAIL.mint, 0, WY, q)])), vc, WX, 0, WZ);
  }
  const tongues = Array.from({ length: 4 }, (_, k) => {
    // flat along x, rounder and wider toward the tip, with a crease down the middle
    const geo = new THREE.BoxGeometry(TONGUE, 0.07, 0.44, 12, 1, 8).translate(TONGUE / 2, 0, 0);
    const p = geo.getAttribute('position');
    const cols = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / TONGUE;
      const wide = (0.72 + 0.36 * Math.min(1, u * 1.5)) * (u < 0.78 ? 1 : Math.sqrt(Math.max(0, 1 - ((u - 0.78) / 0.23) ** 2)));
      const across = p.getZ(i) / 0.22;
      c.set(0xf58aa2).multiplyScalar(Math.abs(across) < 0.1 && u < 0.85 ? 0.74 : 0.86 + 0.14 * u).toArray(cols, i * 3);
      p.setXYZ(i, p.getX(i), p.getY(i) * (1 - u * 0.3) - (Math.abs(across) < 0.1 ? 0.024 : across * across * 0.02) * Math.sign(p.getY(i)), p.getZ(i) * wide);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const m = add(geo, vc, 0, 0, 0, 0, wheel);
    m.rotation.z = (k / 4) * Math.PI * 2;
    return { m, geo, flat: Float32Array.from(p.array), bend: 9 };
  });
  /** Bends a tongue along its length: `k` is how far round its tip points, in radians. */
  const curl = (o: (typeof tongues)[number], k: number) => {
    if (Math.abs(k - o.bend) < 0.01) return;
    o.bend = k;
    const p = o.geo.getAttribute('position') as THREE.BufferAttribute;
    const c = Math.abs(k) < 1e-3 ? 1e-3 : k;
    for (let i = 0; i < p.count; i++) {
      const [x, y] = [o.flat[i * 3], o.flat[i * 3 + 1]];
      const a = (c * x) / TONGUE;
      p.setXY(i, (Math.sin(a) * TONGUE) / c - Math.sin(a) * y, ((1 - Math.cos(a)) * TONGUE) / c + Math.cos(a) * y);
    }
    p.needsUpdate = true;
    o.geo.computeVertexNormals();
  };
  const r = seeded(77);
  const dealt = Array.from({ length: 14 }, (_, i) => {
    const m = box(0.24, 0.16, 0.012, L([MAIL.cream, 0xf8d0dc, 0xc8f0e4][i % 3]), 0, 0, 0);
    box(0.045, 0.05, 0.014, L(TRIO[i % 3]), 0.075, 0.035, 0, 0, m);
    m.visible = false;
    return { m, at: 0.25 + i * 0.07, a: r() * Math.PI * 2, far: 0.9 + r() * 1.5, spin: (r() - 0.5) * 9 };
  });
  let spinT = 99;
  let wheelV = 0.5;
  heroToys.push({
    obj: add(new THREE.BoxGeometry(1.6, 1.6, 0.6), hitM, WX, WY, WZ),
    hit: note('Spin the tongues'),
    act: () => {
      if (spinT < 4) return;
      spinT = 0;
      sfx.spin();
      sfx.rustle();
    },
  });

  // ---- the face's own click: it wants feeding
  const faceHit = note('Feed it a letter');
  let gulp = -1;
  let fed = 0;
  const snack = box(0.42, 0.28, 0.02, L(MAIL.cream), 0, 0, 0, 0, face);
  box(0.09, 0.1, 0.024, L(MAIL.pink), 0.13, 0.06, 0, 0, snack);
  snack.visible = false;
  heroToys.push({
    obj: add(new THREE.BoxGeometry(w + 0.1, h, 0.5), hitM, 0, h / 2, Z, 0, face),
    hit: faceHit,
    act: () => {
      if (gulp >= 0) return;
      gulp = 0;
      sfx.basket();
    },
  });
  const MOOD = ['Still hungry', 'More', 'It could eat', 'One more letter', 'It never fills up'];

  /** Each frame: the run's clock (-1 between runs) and how fast the belts are going. */
  const tick = (run: number, v: number, dt: number, t: number) => {
    const s = Math.min(dt, 0.1);
    const eating = run >= 1.2 && run < 8.6;
    // the mouth: chewing through a run, a bite when it's fed, else just breathing
    let bite = eating ? 0.5 + 0.5 * Math.sin(t * 9) : 0.08 + 0.06 * Math.sin(t * 1.2);
    if (gulp >= 0) {
      const was = gulp;
      gulp += s;
      const k = Math.min(1, gulp / 0.7);
      snack.visible = gulp < 0.75;
      snack.position.set(Math.sin(k * 3) * 0.2, 0.9 + Math.sin(k * Math.PI) * 0.5 - k * 0.2, Z + 1.5 - k * 1.75);
      snack.rotation.set(k * 3, k * 2, 0);
      bite = gulp < 0.7 ? 0 : 0.5 + 0.5 * Math.cos((gulp - 0.7) * 11);
      if (was < 0.7 && gulp >= 0.7) {
        sfx.clunk();
        faceHit.label = MOOD[fed++ % MOOD.length];
      }
      if (gulp > 2) gulp = -1;
    }
    jaw.position.y = 0.36 + bite * 0.36;
    head.position.x = run >= 1.4 && run < 2.4 ? Math.sin((run - 1.4) * 40) * 0.05 * (2.4 - run) : 0;
    cone.rotation.z = eating ? Math.sin(t * 13) * 0.012 : 0;
    looks.forEach((look, i) => {
      if (eating) look(Math.cos(t * (6 + i)) * 0.9, Math.sin(t * (6 + i)) * 0.9);
      else if (gulp >= 0) look(0, gulp < 0.7 ? 0.5 - gulp * 1.6 : 0.9);
      else look(Math.sin(t * 0.5) * 0.8, -0.35 + Math.cos(t * 0.37) * 0.3);
    });
    // a slow blink, and half shut when it's enjoying a mouthful
    const shut = gulp > 0.8 && gulp < 1.8 ? 0.85 : Math.max(0, 1 - Math.abs((t % 5.3) - 0.12) / 0.12);
    lids.forEach((m) => (m.rotation.x = -0.75 + shut * 1.95));

    // the scanner
    if (scanT >= 0) {
      const was = scanT;
      scanT += s;
      if (was < 1.3 && scanT >= 1.3) {
        scanned = (scanned + 1) % items.length;
        scanHit.label = `${items[scanned].title}. ${VERDICT[scanned % VERDICT.length]}`;
        sfx.blip();
      }
      if (scanT > 2.2) scanT = -1;
    }
    const busy = scanT >= 0 && scanT < 1.3;
    lampM.color.setHex(busy ? MAIL.butter : scanT >= 0 ? 0xffffff : MAIL.foam);
    scanEyes.forEach((look) => (busy ? look(Math.sin(scanT * 9) * 0.9, -0.6) : look(Math.sin(t * 0.6 + 2) * 0.7, -0.1)));
    brows.forEach((m, i) => (m.rotation.z = (i ? 1 : -1) * (scanT >= 1.3 ? -0.25 : 0.28)));
    strips.forEach(({ p, i, s: q }) => (p.rotation.z = (busy ? 0.35 : 0.07 + v * 0.06) * Math.sin(t * (busy ? 11 : 2.4) + i * 1.3 + q)));

    // the stamp: its own slow beat, faster with the belts; asked, it goes up, waits and slams
    let up = Math.max(0, Math.sin(t * 1.5)) * 0.42;
    if (v > 1) up = Math.max(0, Math.sin(t * 6)) * 0.36;
    if (thump <= 0.9) {
      const was = thump;
      thump += s;
      up = thump < 0.42 ? 0.42 + Math.sin((thump / 0.42) * (Math.PI / 2)) * 0.12 : thump < 0.5 ? 0.54 * (1 - (thump - 0.42) / 0.08) : 0;
      if (was < 0.5 && thump >= 0.5) sfx.thump();
    }
    stamp.position.y = 1.32 + up;
    const ring = thump > 0.5 && thump < 0.9 ? (thump - 0.5) / 0.4 : 1;
    ink.scale.setScalar(1 + ring * 2.2);
    (ink.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - ring);

    // the wheel
    spinT += s;
    const want = spinT < 1.6 ? 9 : 0.5 + v * 0.8;
    wheelV += (want - wheelV) * Math.min(1, s * 3);
    wheel.rotation.z += wheelV * s;
    tongues.forEach((o, k) => {
      // it lolls under its own weight; hanging down it's on the letters, and trails behind
      const a = wheel.rotation.z + o.m.rotation.z;
      const drag = Math.max(0, (-Math.sin(a) - 0.55) / 0.45);
      curl(o, -0.85 * Math.cos(a) - drag * drag * (3 - 2 * drag) * 1.3 - Math.min(0.5, wheelV * 0.05) + Math.sin(t * 2.1 + k * 1.7) * 0.12);
    });
    if (spinT < 4.4)
      dealt.forEach((o) => {
        const q = (spinT - o.at) / 2.6;
        o.m.visible = q > 0 && q < 1;
        if (!o.m.visible) return;
        const e = 1 - (1 - q) * (1 - q);
        o.m.position.set(WX + Math.cos(o.a) * o.far * e, WY + 0.5 + q * 2.4 - q * q * 4.4, WZ + Math.sin(o.a) * o.far * e);
        o.m.rotation.set(o.spin * q, o.a + q * 3, Math.sin(q * 9) * 0.6);
        o.m.scale.setScalar(Math.min(1, (1 - q) * 5));
      });
  };
  return { tick };
}

/** A canvas post hamper on casters, heaped with parcels. */
export function buildHamper(kit: RoomKit, x: number, z: number, ry: number, seed: number) {
  const { L, add, block, group } = kit;
  const r = seeded(seed);
  const g = group(x, 0, z, ry);
  const bag = add(new THREE.CylinderGeometry(0.72, 0.6, 0.62, 4, 1, true).rotateY(Math.PI / 4), L(0xe8dcc0, { side: THREE.DoubleSide }), 0, 0.5, 0, 0, g);
  bag.scale.z = 0.7;
  const bits = [boxP(0.84, 0.04, 0.56, MAIL.steel, 0, 0.16, 0)];
  [-1, 1].forEach((s) => {
    bits.push(boxP(1.06, 0.045, 0.045, MAIL.pink, 0, 0.79, s * 0.36), boxP(0.045, 0.045, 0.74, MAIL.pink, s * 0.51, 0.79, 0));
    [-1, 1].forEach((q) => bits.push(boxP(0.04, 0.7, 0.04, MAIL.steel, s * 0.5, 0.1, q * 0.35), part(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12).rotateZ(Math.PI / 2), MAIL.plum, s * 0.5, 0.06, q * 0.35)));
  });
  const K = [MAIL.kraft, 0xb08048, MAIL.cream, 0xcda26c];
  for (let i = 0; i < 10; i++) {
    const [bw, bh, bd] = [0.22 + r() * 0.2, 0.14 + r() * 0.14, 0.16 + r() * 0.14];
    const at: [number, number, number, [number, number, number]] = [(r() - 0.5) * 0.6, 0.72 + (i > 5 ? 0.15 : 0) + r() * 0.05, (r() - 0.5) * 0.34, [0, 0, 0]];
    const turn = r() * 3;
    const tip = (r() - 0.5) * 0.4;
    bits.push(part(new THREE.BoxGeometry(bw, bh, bd).rotateZ(tip).rotateY(turn), K[i % 4], ...at), part(new THREE.BoxGeometry(bw + 0.006, bh + 0.006, 0.035).rotateZ(tip).rotateY(turn), i % 4 === 2 ? MAIL.pink : MAIL.tape, ...at));
  }
  add(flat(bits), L(0xffffff, { vertexColors: true }), 0, 0, 0, 0, g);
  block(x, z, 0.54, 0.38, ry);
}

/** A mail sack, tied at the neck. */
export function buildSack(kit: RoomKit, x: number, z: number, s: number) {
  const { L, add, block, group } = kit;
  const g = group(x, 0, z, x * 3);
  const pts = [[0.02, 0], [0.42, 0.02], [0.5, 0.22], [0.46, 0.5], [0.28, 0.72], [0.14, 0.82], [0.24, 0.95], [0.12, 0.94]].map(([a, b]) => new THREE.Vector2(a * s, b * s));
  add(new THREE.LatheGeometry(pts, 14), L(0xd8c090, { side: THREE.DoubleSide }), 0, 0, 0, 0, g).scale.z = 0.86;
  add(flat([part(new THREE.TorusGeometry(0.15 * s, 0.028 * s, 6, 16).rotateX(Math.PI / 2), MAIL.pink, 0, 0.82 * s, 0), canP(0.02 * s, 0.16 * s, MAIL.pink, 0.13 * s, 0.68 * s, -0.09 * s, 6)]), L(0xffffff, { vertexColors: true }), 0, 0, 0, 0, g);
  block(x, z, 0.42 * s, 0.38 * s);
}
