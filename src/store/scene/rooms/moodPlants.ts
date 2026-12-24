import * as THREE from 'three';
import { SEVENTIES_HEX as C } from '../moodArt';
import { glossy, joinStill, solids } from './solid';
import type { RoomKit } from './kit';

/**
 * The 70s room's hanging plants, built so everything meets (Sam, 2026-12-23: they looked like they were floating in
 * pieces): a knotted macramé hanger off one ceiling hook, a pot sitting in its cords, soil in the pot, and every
 * stem growing out of the soil, over the rim, with its leaves on it.
 */
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A pothos leaf: a heart 1 long from its stalk's end, folded a little along its middle, facing +z. */
const heartGeo = () => {
  const edge: Array<[number, number]> = [[0.2, -0.06], [0.42, 0.12], [0.44, 0.38], [0.27, 0.7]];
  const pos: number[] = [];
  [1, -1].forEach((s) => {
    const rim = [[0, 0], ...edge.map(([x, y]) => [x * s, y]), [0, 1.05]];
    for (let i = 1; i < rim.length; i++) {
      const [a, b, m] = [rim[i - 1], rim[i], [0, 0.42]];
      const tri = [m, a, b].map(([x, y]) => [x, y, Math.abs(x) * 0.32 - y * y * 0.12]);
      (s > 0 ? tri : [tri[0], tri[2], tri[1]]).forEach((p) => pos.push(...p));
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
};

/** A fern's leaflet: a slim blade 1 long, facing +z. */
const bladeGeo = () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.15, 0.4, 0.04, 0, 1, -0.05, 0, 0, 0, 0, 1, -0.05, -0.15, 0.4, 0.04], 3));
  g.computeVertexNormals();
  return g;
};

interface Leaf {
  at: THREE.Vector3;
  /** Which way it points from its stalk, and which way its face is turned. */
  way: THREE.Vector3;
  face: THREE.Vector3;
  size: number;
  hex: number;
}

export function moodPlants(kit: Pick<RoomKit, 'L' | 'rnd'>) {
  const { L, rnd } = kit;
  const heart = heartGeo();
  const blade = bladeGeo();
  const green = L(0xffffff, { side: THREE.DoubleSide, emissive: 0x182208 });
  const stemM = L(0x7c9440, { emissive: 0x141a08 });
  const soilM = L(0x3a2618);
  const cordM = L(0xe9d8b0, { emissive: 0x2a2214 });
  const GREENS = [0x5f9434, 0x77ad42, 0x4e8230, 0x9cc65a];

  const stem = (to: THREE.Object3D, pts: THREE.Vector3[], r: number, steps: number) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    to.add(new THREE.Mesh(new THREE.TubeGeometry(curve, steps, r, 4), stemM));
    return curve;
  };
  const leavesOn = (to: THREE.Object3D, geo: THREE.BufferGeometry, list: Leaf[]) => {
    const mesh = new THREE.InstancedMesh(geo, green, list.length);
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const [x, y, z] = [v(0, 0, 0), v(0, 0, 0), v(0, 0, 0)];
    list.forEach((l, i) => {
      y.copy(l.way).normalize();
      x.crossVectors(y, l.face).normalize();
      z.crossVectors(x, y);
      m.makeBasis(x, y, z).scale(v(l.size, l.size, l.size)).setPosition(l.at);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.setHex(l.hex));
    });
    to.add(mesh);
  };

  /**
   * A pothos growing in a pot whose soil is at y 0 in `to`, `r` across to the rim's middle and `rim` above the soil:
   * a bushy top, and `strands` vines over the rim hanging down `len` or so. `arc`: only over this side (angles).
   */
  const pothos = (to: THREE.Object3D, r: number, rim: number, strands: number, len: number, arc: [number, number] = [0, Math.PI * 2]) => {
    const leaves: Leaf[] = [];
    const [a0, a1] = arc;
    for (let s = 0; s < strands; s++) {
      const a = a0 + ((s + 0.2 + rnd() * 0.6) / strands) * (a1 - a0);
      const out = v(Math.cos(a), 0, Math.sin(a));
      const l = len * (0.45 + rnd() * 0.75);
      const at = (d: number, y: number, swing = 0) => v(out.x * d - out.z * swing, y, out.z * d + out.x * swing);
      const w = (rnd() - 0.5) * 0.12;
      const vine = stem(to, [at(r * 0.35, -0.01), at(r * 0.75, rim + 0.045), at(r + 0.035, rim + 0.005), at(r + 0.055, rim - l * 0.3, w), at(r + 0.03, rim - l * 0.68, -w * 0.5), at(r + 0.06, rim - l, w)], 0.0045, 12 + Math.round(l * 6));
      const n = Math.max(6, Math.round((l + 0.2) / 0.075));
      for (let k = 0; k < n; k++) {
        const u = (k + 0.6) / n;
        const p = vine.getPointAt(Math.min(1, u));
        const side = k % 2 ? 1 : -1;
        const tip = u > 0.88 ? 0.6 : 1;
        // out to one side of the vine, hanging, its face to the room
        leaves.push({ at: p, way: v(out.x * 0.5 - out.z * side * 0.8, u < 0.12 ? 0.3 : -0.55 - rnd() * 0.3, out.z * 0.5 + out.x * side * 0.8), face: v(out.x, 0.55, out.z), size: (0.105 + rnd() * 0.035 - u * 0.03) * tip, hex: GREENS[Math.floor(rnd() * 3) + (u > 0.8 ? 1 : 0)] });
      }
    }
    // the bushy top: leaves on stalks of their own, out of the soil
    for (let k = 0; k < 16; k++) {
      const a = k * 2.4;
      const lean = 0.25 + (k / 16) * 0.75;
      const h = rim + 0.13 - lean * 0.07 + rnd() * 0.03;
      const end = v(Math.cos(a) * r * lean, h, Math.sin(a) * r * lean);
      stem(to, [v(Math.cos(a) * r * 0.25, -0.01, Math.sin(a) * r * 0.25), v(Math.cos(a) * r * lean * 0.6, h * 0.65, Math.sin(a) * r * lean * 0.6), end], 0.004, 4);
      leaves.push({ at: end, way: v(Math.cos(a) * (0.4 + lean), 0.35 - lean * 0.35, Math.sin(a) * (0.4 + lean)), face: v(Math.cos(a) * 0.2, 1, Math.sin(a) * 0.2), size: 0.12 + rnd() * 0.035, hex: GREENS[k % 4] });
    }
    leavesOn(to, heart, leaves);
  };

  /** A Boston fern in the same sort of pot: fronds up out of the soil and over, leaflets all down both sides. */
  const fern = (to: THREE.Object3D, r: number, rim: number) => {
    const leaves: Leaf[] = [];
    const N = 26;
    for (let k = 0; k < N; k++) {
      const a = k * 2.4 + rnd() * 0.3;
      const out = v(Math.cos(a), 0, Math.sin(a));
      const inner = k / N; // the first ones stand up in the middle, the last hang right over
      const l = 0.3 + inner * 0.22 + rnd() * 0.08;
      const at = (d: number, y: number) => v(out.x * d, y, out.z * d);
      const top = rim + 0.2 - inner * 0.1;
      const curve = stem(to, [at(r * 0.2, -0.01), at(r * 0.45 + l * 0.12, top * 0.85), at(r * 0.6 + l * 0.45, top), at(r * 0.75 + l * 0.85, top - 0.1 - inner * 0.1), at(r * 0.8 + l, top - 0.24 - inner * 0.22)], 0.004, 9);
      const M = 15;
      for (let j = 1; j <= M; j++) {
        const u = 0.16 + (j / M) * 0.84;
        const p = curve.getPointAt(u);
        const t = curve.getTangentAt(u);
        const size = 0.088 * Math.sin(Math.min(1, (1.08 - u) * 1.25) * Math.PI * 0.5) + 0.012;
        [-1, 1].forEach((s) => leaves.push({ at: p, way: v(-out.z * s + t.x * 0.35, t.y * 0.35 - 0.12, out.x * s + t.z * 0.35), face: v(out.x * 0.2, 1, out.z * 0.2), size, hex: GREENS[(k + (j > 11 ? 1 : 0)) % 3] }));
      }
    }
    leavesOn(to, blade, leaves);
  };

  /** A plant hanging from the ceiling: everything's in `to`, whose origin is at the hook, so it swings from there. */
  const hanging = (to: THREE.Object3D, drop: number, kind: 'pothos' | 'fern', glaze: number) => {
    const still = new THREE.Group();
    to.add(still);
    const { add } = solids(still);
    const brass = glossy(0xc8963c, { glow: 0.2 });
    const cord = (pts: THREE.Vector3[], r = 0.0065, steps = 14) => still.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps, r, 5), cordM));
    const knot = (x: number, y: number, z: number, r: number, tall = 1) => (add(new THREE.SphereGeometry(r, 7, 5), cordM, x, y, z).scale.y = tall);
    // the hook in the ceiling, the rope, and the ring the cords hang from
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 14), brass, 0, -0.006, 0);
    add(new THREE.TorusGeometry(0.018, 0.005, 6, 12), brass, 0, -0.028, 0);
    const RING = -drop;
    cord([v(0, -0.04, 0), v(0, RING + 0.03, 0)], 0.009, 1);
    add(new THREE.TorusGeometry(0.03, 0.007, 6, 16), brass, 0, RING, 0);
    knot(0, RING - 0.035, 0, 0.022, 1.5);
    // the pot: round-bellied, a rolled rim, two bands in its glaze
    const RIM = RING - 0.5;
    const BASE = RIM - 0.23;
    const R = 0.17;
    const potM = glossy(glaze, { glow: 0.14 });
    const profile = [[0.0, 0], [0.095, 0], [0.13, 0.03], [0.175, 0.11], [0.172, 0.18], [0.155, 0.21], [0.172, 0.222], [0.172, 0.236], [0.15, 0.236], [0.148, 0.16]].map(([x, y]) => new THREE.Vector2(x, y));
    const potGeo = new THREE.LatheGeometry(profile, 24);
    potM.side = THREE.DoubleSide;
    add(potGeo, potM, 0, BASE, 0);
    const band = glossy(C.cream, { glow: 0.14 });
    [0.1, 0.125].forEach((y) => add(new THREE.TorusGeometry(0.1745, 0.004, 5, 28), band, 0, BASE + y, 0).rotateX(Math.PI / 2));
    add(new THREE.CircleGeometry(0.15, 20).rotateX(-Math.PI / 2), soilM, 0, RIM - 0.045, 0);
    // four pairs of cords: from the ring out over the rim, down the pot's side, in under it to one big knot
    const GATHER = BASE - 0.075;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const p = (r: number, y: number, da = 0) => v(Math.cos(a + da) * r, y, Math.sin(a + da) * r);
      const split = RIM + 0.17;
      cord([p(0.008, RING - 0.05), p(0.125, split)], 0.009, 1);
      knot(...(p(0.125, split).toArray() as [number, number, number]), 0.017, 1.3);
      // each pair parts at the knot, runs either side, and crosses to its neighbor's under the belly
      [-1, 1].forEach((s) => cord([p(0.125, split), p(R + 0.012, RIM + 0.005, s * 0.2), p(R + 0.016, BASE + 0.13, s * 0.42), p(R - 0.01, BASE + 0.045, s * 0.62), p(0.1, BASE - 0.012, s * 0.72), p(0.012, GATHER, s * 0.75)]));
      knot(...(p(R + 0.004, BASE + 0.06, Math.PI / 4).toArray() as [number, number, number]), 0.014);
    }
    knot(0, GATHER - 0.01, 0, 0.032, 1.5);
    // the tassel, out of the bottom of the knot
    for (let k = 0; k < 14; k++) {
      const a = k * 2.4;
      const r = 0.02 * Math.sqrt(k / 14);
      cord([v(Math.cos(a) * r * 0.6, GATHER - 0.03, Math.sin(a) * r * 0.6), v(Math.cos(a) * r * 1.6, GATHER - 0.16, Math.sin(a) * r * 1.6), v(Math.cos(a) * r * 2.4, GATHER - 0.27 - (k % 3) * 0.02, Math.sin(a) * r * 2.4)], 0.0045, 3);
    }
    const plant = new THREE.Group();
    plant.position.y = RIM - 0.045;
    still.add(plant);
    if (kind === 'fern') fern(plant, 0.15, 0.05);
    else pothos(plant, 0.15, 0.055, 9, 0.95);
    joinStill(still);
  };
  /** A small pot on a shelf or a set: `y` is what it stands on. */
  const potted = (to: THREE.Object3D, x: number, y: number, z: number, glaze: number, size: number, trail: { strands: number; len: number; arc: [number, number] } | null) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    to.add(g);
    const potM = glossy(glaze, { glow: 0.14 });
    potM.side = THREE.DoubleSide;
    g.add(new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.72, 0], [0.98, 1.5], [1.05, 1.5], [1.05, 1.75], [0.9, 1.75], [0.86, 1.3]].map(([a, b]) => new THREE.Vector2(a * size, b * size)), 18), potM));
    const top = new THREE.Group();
    top.position.y = size * 1.5;
    g.add(top);
    top.add(new THREE.Mesh(new THREE.CircleGeometry(size * 0.88, 14).rotateX(-Math.PI / 2), soilM));
    pothos(top, size * 0.95, size * 0.25, trail?.strands ?? 0, trail?.len ?? 0, trail?.arc);
    joinStill(g);
  };
  return { hanging, potted };
}
