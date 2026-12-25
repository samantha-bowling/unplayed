import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assetUrl } from '../engine/assets';
import { sfx } from '../engine/sfx';
import { canvasTexture, px } from '../engine/textures';
import type { Figure } from '../lib/telescope';
import type { StoreItem } from '../data/inventory';
import { buildMoonStairs } from './moonStairs';
import type { Toy } from './backlogToys';

/**
 * The planetarium under the Rotunda: a studio where somebody's faking a moon landing (Sam's pick, 2026-12-23).
 * Gray hills with real craters, a foil lander that's plywood round the back, a photograph of the Earth on strings,
 * a film light, Bob's director's chair. The gravity's the one part that isn't fake.
 *
 * It's still where you find constellations: the coin-op viewer (rotundaCenter) looks into the library's sky, and each
 * figure you find there gets wired up in lights on the painted wall down here.
 *
 * One hard light comes from the film light. Everything is lit by it once, as it's built (into vertex colors, and
 * into the ground's texture along with the shadows), so the set costs a handful of draws and no lights.
 */

/** The chamber's shape (meters): its wall, and the ring the stairs keep to. */
export const MOON_R = 9.5;
export const MOON_H = 8.7;
/** Down here you weigh what you would up there. */
export const MOON_GRAVITY = 1.62;
const HOP = 2.15;

/** The Earth: how far out it hangs, how far round to the right of straight ahead (radians), and how high its middle is. */
export const EARTH_AT: [r: number, round: number] = [7.2, THREE.MathUtils.degToRad(23)];
export const EARTH_Y = 4.35;

/** Craters: where, how wide. Everything's in the set's own terms: ahead of you as you come off the stairs, and to the right. */
const CRATERS: Array<[ahead: number, right: number, r: number]> = [
  [-1.9, -3.9, 1.5],
  [3.6, 4.0, 1.2],
  [5.3, -2.4, 0.9],
  [-2.9, 4.9, 0.8],
  [1.7, -5.7, 0.8],
  [-4.2, 0.9, 0.55],
  [1.6, 1.9, 0.5],
];

/** A found constellation, to hang on the wall. */
export interface FoundFigure {
  genre: string;
  color: number;
  fig: Figure;
}

export interface MoonSetOptions {
  /** Which way the stairs' foot is from the middle (radians; x = cos, z = sin), and how far round they climb from it. */
  foot: number;
  turn: number;
  /** Sealed games: the slate's take number, and who's on the lander's radio. */
  sealed: StoreItem[];
  pitR: number;
  /** Whether you're down here. */
  active: () => boolean;
  /** Up the stairs, back to the Rotunda. */
  onUp: () => void;
}

export interface MoonSet {
  /** Stands on y = 0, the chamber's floor. */
  group: THREE.Group;
  toys: Toy[];
  /** A spot in the set's own terms, in the chamber's x, z. */
  at(ahead: number, right: number): [number, number];
  ground(x: number, z: number): number;
  blocked(x: number, z: number, r: number): boolean;
  /** You put a foot down. */
  tread(x: number, z: number, yaw: number): void;
  /** You came down from a hop. */
  land(x: number, z: number): void;
  setFound(found: FoundFigure[], total: number): void;
  /** Something's brushed past the Earth. */
  nudgeEarth(): void;
  update(dt: number, t: number): void;
  dispose(): void;
}

/** Height of a hop, `s` seconds after you leave the ground (0 once you're down). */
export const hopHeight = (s: number) => Math.max(0, HOP * s - (MOON_GRAVITY / 2) * s * s);
export const HOP_SECONDS = (2 * HOP) / MOON_GRAVITY;

const smooth = (a: number, b: number, v: number) => {
  const k = THREE.MathUtils.clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

/** The ground's height at a spot (ahead, right): soft hills, crater rims, rising to meet the painted horizon. */
export function moonGround(ahead: number, right: number): number {
  let y = 0.07 * Math.sin(right * 0.9 + 1) * Math.cos(ahead * 0.8) + 0.07;
  for (const [ca, cr, r] of CRATERS) {
    const d = Math.hypot(ahead - ca, right - cr) / r;
    // the little ones are shallower, so none is a wall
    if (d < 1.6) y += Math.min(1, r) * (d < 1 ? -0.2 + 0.42 * smooth(0.35, 1, d) : 0.22 * (1 - smooth(1, 1.6, d)));
  }
  y += Math.max(0, Math.hypot(ahead, right) - 6.6) * 0.22;
  // level where the stairs come down
  return y * smooth(1.6, 3.4, Math.hypot(ahead + MOON_R - 1.6, right));
}

/** Built a step at a time (each `yield` is a place it can stop for a frame): it's out of sight till you go down. */
export function* buildMoonSet(o: MoonSetOptions): Generator<void, MoonSet> {
  const group = new THREE.Group();
  const toys: Toy[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const keep = <T extends THREE.BufferGeometry>(g: T) => (geos.push(g), g);
  const keepM = <T extends THREE.Material>(m: T) => (mats.push(m), m);
  const keepT = <T extends THREE.Texture>(t: T) => (texs.push(t), t);
  let disposed = false;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ---- the set's own directions
  const ax = -Math.cos(o.foot);
  const az = -Math.sin(o.foot);
  const at = (ahead: number, right: number): [number, number] => [ax * ahead - az * right, az * ahead + ax * right];
  const ground = (x: number, z: number) => moonGround(x * ax + z * az, -x * az + z * ax);
  /** Turned to face this way (a thing's front is its +z). */
  const facing = (ahead: number, right: number) => {
    const [x, z] = at(ahead, right);
    return Math.atan2(x, z);
  };
  const LAMP: [number, number] = [-2.6, 6.3];
  const [lx, lz] = at(-0.42, 0.72);
  const SUN = new THREE.Vector3(lx, 0.46, lz).normalize();

  // ---- things: boxes and cylinders, lit once and merged. One basic material for the lot
  const setM = keepM(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
  /** What's thrown a shadow on the ground: triangles, already flattened onto it (x, z). */
  const shadows: number[][] = [];
  type Paint = number | ((n: THREE.Vector3, p: THREE.Vector3) => number);
  const V = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const N = new THREE.Vector3();
  const MID = new THREE.Vector3();
  const C = new THREE.Color();
  /** Something on the set: add parts to it in its own space, then `done()` lights it and stands it there. */
  const thing = (ahead: number, right: number, ry = 0, sink = 0) => {
    const [x, z] = at(ahead, right);
    const holder = new THREE.Group();
    const y0 = ground(x, z) - sink;
    holder.position.set(x, y0, z);
    holder.rotation.y = ry;
    group.add(holder);
    const parts: THREE.BufferGeometry[] = [];
    const me = {
      holder,
      put(geo: THREE.BufferGeometry, paint: Paint, px0 = 0, y = 0, pz = 0, rx = 0, rry = 0, rz = 0, to?: THREE.Vector3) {
        const m = new THREE.Matrix4();
        const q = to ? new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().normalize()) : new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, rry, rz));
        m.compose(new THREE.Vector3(px0, y, pz), q, new THREE.Vector3(1, 1, 1));
        const flat = geo.index ? geo.toNonIndexed() : geo.clone();
        geo.dispose();
        flat.applyMatrix4(m);
        flat.deleteAttribute('uv');
        flat.deleteAttribute('normal');
        const P = flat.getAttribute('position');
        const col = new Float32Array(P.count * 3);
        const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
        for (let i = 0; i < P.count; i += 3) {
          V.forEach((v, k) => v.fromBufferAttribute(P, i + k));
          N.copy(V[1]).sub(V[0]).cross(MID.copy(V[2]).sub(V[0])).normalize();
          MID.copy(V[0]).add(V[1]).add(V[2]).divideScalar(3);
          C.set(typeof paint === 'number' ? paint : paint(N, MID));
          N.applyQuaternion(turn);
          C.multiplyScalar(0.16 + 0.95 * Math.max(0, N.dot(SUN)) + 0.05 * Math.max(0, N.y));
          for (let k = 0; k < 3; k++) col.set([C.r, C.g, C.b], (i + k) * 3);
          // its shadow: slid down the light onto the ground it stands on
          shadows.push(
            V.flatMap((v) => {
              const w = v.clone().applyQuaternion(turn);
              const h = Math.max(0, w.y - sink);
              return [x + w.x - (SUN.x / SUN.y) * h, z + w.z - (SUN.z / SUN.y) * h];
            }),
          );
        }
        flat.setAttribute('color', new THREE.BufferAttribute(col, 3));
        parts.push(flat);
        return me;
      },
      done() {
        const mesh = new THREE.Mesh(keep(mergeGeometries(parts)!), setM);
        parts.forEach((p) => p.dispose());
        holder.add(mesh);
        return holder;
      },
    };
    return me;
  };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const cyl = (a: number, b: number, h: number, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
  const boardBack = keepM(new THREE.MeshBasicMaterial({ color: 0x6b4d2e, side: THREE.BackSide, fog: false }));
  /** A flat picture, lit as evenly as a sign. */
  const board = (tex: THREE.Texture, w: number, h: number, parent: THREE.Object3D, x: number, y: number, z: number, rx = 0) => {
    const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), keepM(new THREE.MeshBasicMaterial({ map: keepT(tex), fog: false })));
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.add(new THREE.Mesh(m.geometry, boardBack)); // bare ply behind, not the words backwards
    parent.add(m);
    return m;
  };
  const toy = (obj: THREE.Object3D, label: string, lines: string[], act?: () => void, reach?: number) => {
    const t: Toy = { obj, hit: { kind: 'note', label, lines }, act, reach, active: o.active };
    toys.push(t);
    return t;
  };
  const solid: Array<[x: number, z: number, r: number]> = [];
  const stands = (ahead: number, right: number, r: number) => solid.push([...at(ahead, right), r]);

  const STEEL = 0xc4c8d8;
  const DARK = 0x3c3f50;
  const PLY = 0xc99a62;
  const PLY2 = 0xa87a48;

  yield;
  // ---- the lander: gold foil and silver card, as far round as the camera can see
  const LANDER: [number, number] = [1.3, -1.9];
  const landerRy = facing(-1, 0.45);
  const lander = thing(...LANDER, landerRy, 0.04);
  const seen = (n: THREE.Vector3) => n.z > -0.3;
  const foil: Paint = (n) => (seen(n) ? [0xf2b840, 0xd99a28, 0xffd066, 0xc4861e][Math.floor(rnd() * 4)] : rnd() < 0.5 ? PLY : PLY2);
  const card: Paint = (n) => (seen(n) ? (rnd() < 0.5 ? 0xb9bdce : 0xa3a7ba) : PLY);
  // crumpled: more faces than it needs, each one knocked about
  const crumple = (g: THREE.CylinderGeometry, by: number) => {
    const P = g.getAttribute('position');
    const moved = new Map<string, number[]>();
    for (let i = 0; i < P.count; i++) {
      const key = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => v.toFixed(3)).join();
      const j = moved.get(key) ?? [rnd() - 0.5, (rnd() - 0.5) * 0.6, rnd() - 0.5];
      moved.set(key, j);
      P.setXYZ(i, P.getX(i) + j[0] * by, P.getY(i) + j[1] * by, P.getZ(i) + j[2] * by);
    }
    return g;
  };
  // everything's built from where it joins on (Sam, 2026-12-23: "Some of the parts aren't attached"): a strut runs
  // between two points, and each of them is on, or just inside, something else
  const at3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const strut = (a: THREE.Vector3, b: THREE.Vector3, r: number, paint: Paint, n = 6) => {
    const d = b.clone().sub(a);
    const m = a.clone().addScaledVector(d, 0.5);
    lander.put(cyl(r, r, d.length(), n), paint, m.x, m.y, m.z, 0, 0, 0, d);
  };
  const TIMBER: Paint = (n) => (n.y > 0.5 ? PLY : PLY2);
  const FOIL = 0xf2b840;
  const FOIL_DARK = 0x9a6c1c;
  // the bottom half: an eight-sided box in crumpled foil between two trim rings, the engine bell under it
  const DECK = 1.72;
  lander
    .put(crumple(new THREE.CylinderGeometry(1.26, 1.3, 0.85, 16, 3), 0.11), foil, 0, 1.25, 0, 0, Math.PI / 8)
    .put(cyl(1.36, 1.36, 0.08, 8), (n) => (seen(n) ? 0x8a6018 : PLY2), 0, DECK, 0, 0, Math.PI / 8)
    .put(cyl(1.34, 1.3, 0.07, 8), (n) => (seen(n) ? FOIL_DARK : PLY2), 0, 0.84, 0, 0, Math.PI / 8)
    .put(cyl(0.3, 0.34, 0.12, 12), 0x55586c, 0, 0.78, 0)
    .put(cyl(0.2, 0.46, 0.42, 14), DARK, 0, 0.55, 0);
  // the top half: silver card, two storeys, sitting on the deck. `cabinAt` is how far out its flat sides are at height y
  const flatOf = Math.cos(Math.PI / 8);
  const cabinAt = (y: number) => (y < 2.65 ? 1.0 - (0.26 * (y - 1.75)) / 0.9 : 0.74 - (0.32 * (y - 2.65)) / 0.42) * flatOf;
  const LEAN = Math.atan((0.26 * flatOf) / 0.9);
  lander
    .put(cyl(0.74, 1.0, 0.92), card, 0, 2.19, 0, 0, Math.PI / 8)
    .put(cyl(0.77, 0.77, 0.05), (n) => (seen(n) ? 0x7d8194 : PLY2), 0, 2.65, 0, 0, Math.PI / 8)
    .put(cyl(0.42, 0.74, 0.42), card, 0, 2.86, 0, 0, Math.PI / 8)
    .put(cyl(0.31, 0.33, 0.16, 12), DARK, 0, 3.12, 0)
    .put(cyl(0.24, 0.24, 0.04, 12), 0x7d8194, 0, 3.21, 0);
  // the hatch, let into the front, with a handle; over it a visor, and a window either side of the front
  const HATCH = 2.12;
  lander
    .put(box(0.6, 0.66, 0.06), 0x7d8194, 0, HATCH, cabinAt(HATCH), -LEAN)
    .put(box(0.5, 0.56, 0.08), 0x15161e, 0, HATCH, cabinAt(HATCH) + 0.006, -LEAN)
    .put(box(0.05, 0.12, 0.05), STEEL, 0.17, HATCH, cabinAt(HATCH) + 0.055, -LEAN)
    .put(box(0.7, 0.05, 0.16), STEEL, 0, 2.5, cabinAt(2.5) + 0.05);
  [-1, 1].forEach((k) => {
    const pane = (r: number, thick: number) => new THREE.CylinderGeometry(r, r, thick, 3).rotateZ(k * 0.3).rotateX(Math.PI / 2).rotateZ(k * 0.35).rotateX(-LEAN);
    const [y, d] = [2.32, cabinAt(2.32)];
    lander.put(pane(0.23, 0.05), 0x15161e, k * d * Math.SQRT1_2, y, d * Math.SQRT1_2, 0, (k * Math.PI) / 4);
    lander.put(pane(0.16, 0.08), 0x9fe4ff, k * d * Math.SQRT1_2, y, d * Math.SQRT1_2, 0, (k * Math.PI) / 4);
    // the little thrusters: four nozzles round a hub, on an arm out of each side
    const hub = 1.02;
    strut(at3(k * (cabinAt(2.3) - 0.06), 2.3, 0), at3(k * hub, 2.3, 0), 0.05, STEEL);
    lander.put(box(0.15, 0.15, 0.15), 0x7d8194, k * hub, 2.3, 0);
    [at3(0, 1, 0), at3(0, -1, 0), at3(0, 0, 1), at3(0, 0, -1)].forEach((d3) => lander.put(cyl(0.025, 0.075, 0.13, 8), DARK, k * hub + d3.x * 0.12, 2.3 + d3.y * 0.12, d3.z * 0.12, 0, 0, 0, d3.clone().negate()));
  });
  // the big dish: a bracket off the top cone, a mast, and the dish on the end of it looking at the Earth
  {
    const root = at3(0.36, 2.92, 0.05);
    const top = at3(0.62, 3.56, 0.08);
    strut(root, top, 0.032, STEEL);
    lander.put(box(0.12, 0.12, 0.12), 0x7d8194, root.x, root.y, root.z).put(box(0.1, 0.1, 0.1), 0x7d8194, top.x, top.y, top.z);
    strut(at3(0.2, 3.02, 0.05), root.clone().lerp(top, 0.55), 0.018, STEEL);
    const aim = at3(0.35, 0.55, 1).normalize();
    // (turned inside out: it's the hollow side that faces you, and gets the light)
    // the bowl's pole sits on the mast's end, its mouth toward `aim`
    lander.put(new THREE.SphereGeometry(0.36, 14, 5, 0, Math.PI * 2, 0, 1.1).scale(-1, 1, 1).translate(0, -0.36, 0), 0xe8ebf6, top.x, top.y, top.z, 0, 0, 0, aim.clone().negate());
    const horn = top.clone().addScaledVector(aim, 0.27);
    strut(top, horn, 0.014, STEEL, 5);
    lander.put(box(0.06, 0.06, 0.06), DARK, horn.x, horn.y, horn.z);
  }
  // a whip aerial at the back of the roof, and a small round radar on the brow
  strut(at3(-0.3, 2.95, -0.1), at3(-0.46, 3.85, -0.16), 0.014, STEEL, 5);
  strut(at3(0, 2.86, 0.5), at3(0, 2.98, 0.72), 0.03, STEEL);
  lander.put(new THREE.SphereGeometry(0.15, 10, 4, 0, Math.PI * 2, 0, 1.1).scale(-1, 1, 1).translate(0, -0.15, 0), 0xe8ebf6, 0, 2.98, 0.72, 0, 0, 0, at3(0, -0.25, -1));
  // four legs: a main strut from under the deck to a ball on the pad, two braces from the bottom ring, a knuckle where they meet
  const feet: Array<[number, number]> = [];
  const HIP = at3(1.22, 1.56, 0);
  const BALL = at3(2.12, 0.15, 0);
  /** How much higher the ground is under a spot on it than under its middle. */
  const groundUnder = (v: THREE.Vector3) => {
    const w = v.clone().applyAxisAngle(at3(0, 1, 0), landerRy).add(lander.holder.position);
    return ground(w.x, w.z) - lander.holder.position.y - 0.04;
  };
  const round = (v: THREE.Vector3, a: number) => at3(v.x * Math.cos(a) - v.z * Math.sin(a), v.y, v.x * Math.sin(a) + v.z * Math.cos(a));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    feet.push([Math.cos(a), Math.sin(a)]);
    // each pad stands on the ground where it is, which isn't level
    const pad = BALL.clone().setY(BALL.y + groundUnder(round(BALL, a)));
    const [hip, ball, knee] = [HIP, pad, HIP.clone().lerp(pad, 0.6)].map((v) => round(v, a));
    strut(hip, ball, 0.05, FOIL);
    strut(hip, knee, 0.075, FOIL);
    [-1, 1].forEach((k) => {
      strut(round(at3(1.16, 0.88, k * 0.46), a), knee, 0.03, STEEL);
      strut(round(at3(1.2, 1.56, k * 0.3), a), hip.clone().lerp(ball, 0.3), 0.022, STEEL);
    });
    lander.put(box(0.18, 0.16, 0.18), FOIL_DARK, knee.x, knee.y, knee.z, 0, -a);
    lander.put(box(0.16, 0.2, 0.3), FOIL_DARK, hip.x, hip.y, hip.z, 0, -a);
    lander.put(new THREE.SphereGeometry(0.085, 8, 6), STEEL, ball.x, ball.y, ball.z);
    lander.put(cyl(0.3, 0.4, 0.1, 12), 0xe0a52e, ball.x, ball.y - 0.08, ball.z);
  }
  // the porch outside the hatch, held up off the hull, and the ladder down the front leg from it
  {
    const leg = at3(0, BALL.y - HIP.y, BALL.x - HIP.x).normalize();
    const out = at3(0, leg.z, -leg.y); // square off the leg, away from the hull
    const PORCH = 1.62; // how far out it goes
    lander.put(box(0.78, 0.05, 0.62), FOIL_DARK, 0, DECK + 0.05, PORCH - 0.31);
    for (let i = 0; i < 5; i++) lander.put(box(0.74, 0.02, 0.05), 0xd99a28, 0, DECK + 0.08, PORCH - 0.56 + i * 0.12);
    [-1, 1].forEach((k) => {
      strut(at3(k * 0.32, 1.4, 1.17), at3(k * 0.32, DECK + 0.03, PORCH - 0.08), 0.022, STEEL);
      // a handrail each side
      strut(at3(k * 0.36, DECK + 0.05, PORCH - 0.04), at3(k * 0.36, 2.16, PORCH - 0.04), 0.018, STEEL, 5);
      strut(at3(k * 0.36, 2.16, PORCH - 0.04), at3(k * 0.36, 2.2, cabinAt(2.2) - 0.05), 0.018, STEEL, 5);
    });
    const top = at3(0, DECK + 0.04, PORCH - 0.02);
    // down beside the leg till it's a big step off the ground, like the real one
    const foot = at3(0, 0.42, HIP.x + ((HIP.y - 0.42) / -leg.y) * leg.z).addScaledVector(out, 0.13);
    const along = (u: number, x: number) => top.clone().lerp(foot, u).setX(x);
    [-1, 1].forEach((k) => {
      strut(along(0, k * 0.19), along(1, k * 0.19), 0.02, STEEL);
      // tied back to the leg at the bottom
      strut(along(0.93, k * 0.19), along(0.93, 0).addScaledVector(out, -0.13), 0.016, STEEL, 5);
    });
    for (let i = 1; i < 7; i++) strut(along(i / 6.6, -0.2), along(i / 6.6, 0.2), 0.016, STEEL, 5);
  }
  // round the back it's all timber: a rail across the hull, a frame up the cabin, two props to the ground and a sandbag on each
  {
    lander.put(box(1.5, 0.09, 0.09), TIMBER, 0, 1.5, -1.24).put(box(1.2, 0.09, 0.09), TIMBER, 0, 1.0, -1.25);
    lander.put(box(0.86, 0.08, 0.06), TIMBER, 0, 1.95, -cabinAt(1.95) - 0.01).put(box(0.6, 0.08, 0.06), TIMBER, 0, 2.5, -cabinAt(2.5) - 0.01);
    [-1, 1].forEach((k) => {
      const low = groundUnder(at3(k * 0.87, 0, -2.12));
      strut(at3(k * 0.28, DECK, -cabinAt(1.76) - 0.03), at3(k * 0.24, 2.6, -cabinAt(2.6) - 0.03), 0.04, TIMBER, 4);
      strut(at3(k * 0.62, 1.52, -1.26), at3(k * 0.86, 0.06 + low, -2.1), 0.045, TIMBER, 4);
      strut(at3(k * 0.56, 0.98, -1.25), at3(k * 0.62, 1.52, -1.26).lerp(at3(k * 0.86, 0.06 + low, -2.1), 0.72), 0.035, TIMBER, 4);
      lander.put(new THREE.SphereGeometry(1, 10, 6).scale(0.26, 0.1, 0.17), 0xb8a888, k * 0.87, 0.14 + low, -2.12, 0, k * 0.3);
    });
  }
  const landerObj = lander.done();
  // a hatch that's a light bulb's idea of a spaceship
  const cabin = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.46, 0.52)), keepM(new THREE.MeshBasicMaterial({ color: 0xffb84a, transparent: true, opacity: 0, fog: false })));
  cabin.position.set(0, HATCH, cabinAt(HATCH) + 0.05);
  cabin.rotation.x = -LEAN;
  landerObj.add(cabin);
  stands(...LANDER, 1.42);
  feet.forEach(([fx, fz]) => {
    const s = Math.sin(landerRy);
    const c = Math.cos(landerRy);
    const [x, z] = at(...LANDER);
    solid.push([x + (fx * c + fz * s) * 2.05, z + (-fx * s + fz * c) * 2.05, 0.4]);
  });
  const radioLines: string[] = [];
  let cabinT = 0;
  toy(landerObj, 'The lander', radioLines, () => {
    cabinT = 3.5;
    sfx.blip();
    sfx.flicker();
    const g = o.sealed.length ? o.sealed[Math.floor(Math.random() * o.sealed.length)] : null;
    radioLines.splice(
      0,
      2,
      g ? `(radio) Unplayed, this is ${g.title}. The seal is holding. Repeat, the seal is holding.` : '(radio) Unplayed, this is the lander. Nobody left to land.',
      "(intercom) It's a tape. The back's plywood. Don't go round the back.",
    );
  });

  yield;
  // ---- the film light, on the right
  const lampRy = facing(1.3, -3.2);
  const lamp = thing(...LAMP, lampRy);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    lamp.put(cyl(0.03, 0.03, 1.3, 5), DARK, Math.cos(a) * 0.3, 0.55, Math.sin(a) * 0.3, 0, 0, 0, new THREE.Vector3(-Math.cos(a) * 0.5, 1, -Math.sin(a) * 0.5));
  }
  lamp
    .put(cyl(0.035, 0.035, 2.0, 6), DARK, 0, 1.9, 0)
    .put(box(0.9, 0.05, 0.06), DARK, 0, 2.72, 0)
    .put(cyl(0.46, 0.34, 0.62, 14), 0x2a2c3a, 0, 3.0, 0, Math.PI / 2 + 0.3)
    .put(cyl(0.5, 0.5, 0.07, 14), 0x55586c, 0, 2.92, 0.3, Math.PI / 2 + 0.3);
  // barn doors
  [-1, 1].forEach((k) => lamp.put(box(0.02, 0.8, 0.42), 0x1c1d28, k * 0.62, 2.86, 0.5, 0.3, k * 0.5));
  const lampObj = lamp.done();
  const lensM = keepM(new THREE.MeshBasicMaterial({ color: 0xfffbe8, fog: false }));
  const lens = new THREE.Mesh(keep(new THREE.CircleGeometry(0.42, 16)), lensM);
  lens.position.set(0, 2.905, 0.345);
  lens.rotation.x = 0.3;
  lampObj.add(lens);
  const beamG = keep(new THREE.CylinderGeometry(1.5, 0.42, 5.2, 18, 1, true));
  {
    const P = beamG.getAttribute('position');
    const c = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      const v = 0.055 * (0.5 - P.getY(i) / 5.2);
      c.set([v, v * 0.93, v * 0.76], i * 3);
    }
    beamG.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  const beam = new THREE.Mesh(beamG, keepM(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })));
  beam.position.set(0, 2.9 - Math.sin(0.3) * 2.6, 0.35 + Math.cos(0.3) * 2.6);
  beam.rotation.x = Math.PI / 2 + 0.3;
  beam.renderOrder = 4;
  beam.raycast = () => undefined; // you can't click a beam of light
  lampObj.add(beam);
  stands(...LAMP, 0.5);
  let lit = true;
  let glow = 1;
  const lampLines: string[] = [];
  toy(lampObj, 'Film light', lampLines, () => {
    lit = !lit;
    sfx.clunk();
    lampLines.splice(0, 1, lit ? '(intercom) And the sun is back. Science.' : '(intercom) You turned off the sun.');
  });

  yield;
  // ---- the camera, the chair and the slate, where a crew of one would have them
  const cam = thing(-0.4, 3.1, facing(1, -2.6));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    cam.put(cyl(0.025, 0.03, 1.25, 5), PLY2, Math.cos(a) * 0.26, 0.58, Math.sin(a) * 0.26, 0, 0, 0, new THREE.Vector3(-Math.cos(a) * 0.42, 1, -Math.sin(a) * 0.42));
  }
  cam
    .put(box(0.26, 0.32, 0.5), 0x4a4d62, 0, 1.36, 0)
    .put(cyl(0.09, 0.12, 0.26, 10), 0x23242f, 0, 1.38, 0.36, Math.PI / 2)
    .put(box(0.05, 0.05, 0.34), STEEL, 0.17, 1.24, -0.3);
  const camObj = cam.done();
  const reelG = keep(new THREE.PlaneGeometry(0.36, 0.36));
  const reelT = keepT(
    canvasTexture(32, 32, (g) => {
      g.fillStyle = '#d3d7e6';
      g.beginPath();
      g.arc(16, 16, 15, 0, 7);
      g.fill();
      g.fillStyle = '#23242f';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        g.beginPath();
        g.arc(16 + Math.cos(a) * 9, 16 + Math.sin(a) * 9, 3.6, 0, 7);
        g.fill();
      }
      px(g, '#ff6b8b', 15, 2, 2, 4);
    }),
  );
  const reelM = keepM(new THREE.MeshBasicMaterial({ map: reelT, alphaTest: 0.5, side: THREE.DoubleSide, fog: false }));
  const reels = [-0.17, 0.19].map((z) => {
    const r = new THREE.Mesh(reelG, reelM);
    r.position.set(0, 1.7, z);
    r.rotation.order = 'YXZ';
    r.rotation.y = Math.PI / 2;
    camObj.add(r);
    return r;
  });
  stands(-0.4, 3.1, 0.42);
  let rolling = 0;
  toy(camObj, 'Film camera', ["(intercom) It's rolling. It's always rolling. There's no film in it.", "(intercom) Fourteen hours of footage. All of it's Bob waving."], () => {
    rolling = 5;
    sfx.printer(3);
  });

  const chair = thing(-3.4, 4.5, facing(1.2, -1.2));
  [-1, 1].forEach((k) => {
    chair
      .put(box(0.045, 0.95, 0.045), PLY, k * 0.28, 0.4, 0, 0.62)
      .put(box(0.045, 0.95, 0.045), PLY, k * 0.28, 0.4, 0, -0.62)
      .put(box(0.045, 0.62, 0.045), PLY, k * 0.3, 1.02, -0.22)
      .put(box(0.06, 0.035, 0.5), PLY, k * 0.3, 0.98, 0.02);
  });
  chair.put(box(0.58, 0.035, 0.46), 0x3a3f8a, 0, 0.72, 0);
  const chairObj = chair.done();
  board(
    canvasTexture(64, 26, (g, w, h) => {
      px(g, '#2b2f78', 0, 0, w, h);
      g.fillStyle = '#ffd866';
      g.font = 'bold 18px monospace';
      g.textAlign = 'center';
      g.fillText('BOB', w / 2, 19);
    }),
    0.6,
    0.25,
    chairObj,
    0,
    1.2,
    -0.24,
  );
  stands(-3.4, 4.5, 0.42);
  toy(chairObj, "The director's chair", ["(intercom) Bob directed it. He cried at every take. The good kind.", '(intercom) His notes were all just "WOW".']);

  const slate = thing(-1.9, 3.9, facing(-1, -0.7));
  slate.put(cyl(0.02, 0.02, 0.95, 5), DARK, 0, 0.47, 0).put(cyl(0.2, 0.22, 0.03, 10), DARK, 0, 0.02, 0);
  const slateObj = slate.done();
  let take = Math.max(1, o.sealed.length);
  const drawSlate = (g: CanvasRenderingContext2D, w: number, h: number) => {
    px(g, '#1c1e29', 0, 0, w, h);
    px(g, '#e9ecf6', 0, 0, w, 2);
    px(g, '#e9ecf6', 0, 23, w, 1);
    g.fillStyle = '#e9ecf6';
    g.font = 'bold 13px monospace';
    g.textAlign = 'center';
    g.fillText('MOON, PROBABLY', w / 2, 17);
    g.font = 'bold 12px monospace';
    g.fillText('TAKE', w / 2, 38);
    g.fillStyle = '#ffd866';
    g.font = 'bold 26px monospace';
    g.fillText(take.toLocaleString('en-US'), w / 2, 62);
  };
  const slateT = canvasTexture(116, 72, drawSlate);
  board(slateT, 0.72, 0.45, slateObj, 0, 1.12, 0.02);
  const clap = new THREE.Group();
  clap.position.set(-0.36, 1.36, 0.02);
  slateObj.add(clap);
  board(
    canvasTexture(58, 8, (g, w, h) => {
      px(g, '#1c1e29', 0, 0, w, h);
      for (let i = 0; i < 6; i++) px(g, '#e9ecf6', 2 + i * 10, 0, 5, h);
    }),
    0.72,
    0.1,
    clap,
    0.36,
    0.05,
    0,
  );
  let clapT = 0;
  const slateLines: string[] = [];
  const nameTake = () => void slateLines.splice(0, 2, `(intercom) Moon, probably. Take ${take.toLocaleString('en-US')}.`, '(intercom) It started at one take per game you never opened.');
  stands(-1.9, 3.9, 0.25);
  toy(slateObj, 'The slate', slateLines, () => {
    take++;
    const c = slateT.image as HTMLCanvasElement;
    drawSlate(c.getContext('2d')!, c.width, c.height);
    slateT.needsUpdate = true;
    clapT = 0.45;
    rolling = 5;
    sfx.tick(0.4);
    sfx.basket();
    nameTake();
  });

  yield;
  // ---- the flag: no wind, so somebody's put a wire in it
  const flag = thing(0.7, -4.5, facing(-1, 0.6));
  flag.put(cyl(0.022, 0.022, 2.2, 5), STEEL, 0, 1.1, 0).put(box(1.2, 0.02, 0.02), STEEL, 0.6, 2.14, 0);
  const flagObj = flag.done();
  const flagG = keep(new THREE.PlaneGeometry(1.15, 0.68, 14, 1));
  const flagP = flagG.getAttribute('position') as THREE.BufferAttribute;
  const flagM = new THREE.Mesh(
    flagG,
    keepM(
      new THREE.MeshBasicMaterial({
        side: THREE.DoubleSide,
        fog: false,
        map: keepT(
          canvasTexture(115, 68, (g, w, h) => {
            px(g, '#b63fd0', 0, 0, w, h);
            px(g, '#ffd866', 0, 0, w, 5);
            px(g, '#ffd866', 0, h - 5, w, 5);
            g.fillStyle = '#ffffff';
            g.font = 'bold 17px monospace';
            g.textAlign = 'center';
            g.fillText("WE'LL PLAY", w / 2, 31);
            g.fillText('IT LATER', w / 2, 50);
          }),
        ),
      }),
    ),
  );
  flagM.position.set(0.6, 1.78, 0);
  flagObj.add(flagM);
  const wave = (t: number, by: number) => {
    for (let i = 0; i < flagP.count; i++) {
      const u = flagP.getX(i) + 0.575;
      flagP.setZ(i, Math.sin(u * 7 + t * 9) * (0.035 + by * 0.09) * u);
    }
    flagP.needsUpdate = true;
  };
  wave(0, 0);
  let flagT = 0;
  stands(0.7, -4.5, 0.12);
  toy(flagObj, 'The flag', ["(intercom) We came in peace. We'll play it later.", "(intercom) There's no wind down there. It's a coat hanger."], () => {
    flagT = 1.6;
    sfx.boing();
  });

  yield;
  // ---- the stairs you came down
  const stairs = buildMoonStairs({ foot: o.foot, turn: o.turn, rise: MOON_H - 0.3, wall: MOON_R, sun: SUN, ground, cast: (t) => shadows.push(t) });
  group.add(stairs.group);
  toy(stairs.gate, 'Up to the Rotunda', [], o.onUp);

  yield;
  // ---- a notice by the stairs
  const notice = thing(-2.7, -3.0, facing(-1, 0.7));
  notice.put(box(0.05, 1.3, 0.05), PLY2, 0, 0.65, -0.03);
  const noticeObj = notice.done();
  board(
    canvasTexture(104, 64, (g, w, h) => {
      px(g, '#ffd866', 0, 0, w, h);
      for (let i = -1; i < 12; i++) {
        g.fillStyle = '#16171f';
        [0, h - 8].forEach((y) => {
          g.beginPath();
          g.moveTo(i * 12, y + 8);
          g.lineTo(i * 12 + 6, y + 8);
          g.lineTo(i * 12 + 14, y);
          g.lineTo(i * 12 + 8, y);
          g.fill();
        });
      }
      g.font = 'bold 16px monospace';
      g.textAlign = 'center';
      g.fillText('LOW GRAVITY', w / 2, 27);
      g.font = 'bold 11px monospace';
      g.fillText('SPACE BAR HOPS', w / 2, 41);
      g.fillText('(SO DOES A)', w / 2, 52);
    }),
    0.86,
    0.53,
    noticeObj,
    0,
    1.3,
    0,
  );
  stands(-2.7, -3.0, 0.15);
  toy(noticeObj, 'Low gravity', ["(intercom) The gravity's real. The rest's a set. Don't ask how we got it that way round."]);

  yield;
  // ---- loose rocks (some throw you a look; none are worth anything)
  const rocks = thing(0, 0);
  const y00 = ground(...at(0, 0));
  for (let i = 0; i < 64; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 1.6 + Math.sqrt(rnd()) * 6.6;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const k = 0.04 + rnd() ** 3 * 0.27;
    const near = (p: [number, number], d: number) => Math.hypot(x - at(...p)[0], z - at(...p)[1]) < d;
    // not on the way in, nor under the lander
    if (near([-7, 0], 2.2) || near(LANDER, 2.6) || solid.some(([sx, sz, sr]) => Math.hypot(x - sx, z - sz) < sr + k + 0.15)) continue;
    rocks.put(new THREE.DodecahedronGeometry(k), 0x8f93a4, x, ground(x, z) - y00 + k * 0.35, z, rnd() * 3, rnd() * 3);
    if (k > 0.17) solid.push([x, z, k * 0.8]);
  }
  rocks.done().traverse((m) => (m.raycast = () => undefined));

  yield;
  // ---- the ground: one sheet, its light and every shadow painted on
  const TS = 768;
  const S = MOON_R * 2;
  const shade = document.createElement('canvas');
  shade.width = shade.height = TS;
  {
    const g = shade.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = '#000';
    for (const t of shadows) {
      g.beginPath();
      for (let k = 0; k < 3; k++) {
        const X = (t[k * 2] / S + 0.5) * TS;
        const Y = (t[k * 2 + 1] / S + 0.5) * TS;
        if (k) g.lineTo(X, Y);
        else g.moveTo(X, Y);
      }
      g.fill();
    }
  }
  const shadeD = shade.getContext('2d')!.getImageData(0, 0, TS, TS).data;
  yield;
  const img = new ImageData(TS, TS);
  const D = img.data;
  const step = S / TS;
  // heights once, on a coarser grid than the picture: the slopes come from it
  const GN = 513;
  const H = new Float32Array(GN * GN);
  for (let j = 0; j < GN; j++) {
    if (j % 64 === 63) yield;
    for (let i = 0; i < GN; i++) H[j * GN + i] = ground((i / (GN - 1) - 0.5) * S, (j / (GN - 1) - 0.5) * S);
  }
  const cell = S / (GN - 1);
  // powder: two sizes of blotch and a grain
  const blot = Array.from({ length: 48 * 48 }, () => rnd());
  const soft = (x: number, y: number, k: number) => {
    const u = x * k;
    const v = y * k;
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [fu, fv] = [u - i, v - j];
    const b = (p: number, q: number) => blot[(q % 48) * 48 + (p % 48)];
    return (b(i, j) * (1 - fu) + b(i + 1, j) * fu) * (1 - fv) + (b(i, j + 1) * (1 - fu) + b(i + 1, j + 1) * fu) * fv;
  };
  yield;
  for (let y = 0; y < TS; y++) {
    if (y % 64 === 63) yield;
    for (let x = 0; x < TS; x++) {
      const i = Math.min(GN - 2, Math.max(1, Math.round((x * step) / cell)));
      const j = Math.min(GN - 2, Math.max(1, Math.round((y * step) / cell)));
      const nx = (H[j * GN + i - 1] - H[j * GN + i + 1]) / (2 * cell);
      const nz = (H[(j - 1) * GN + i] - H[(j + 1) * GN + i]) / (2 * cell);
      const l = Math.max(0, (nx * SUN.x + SUN.y + nz * SUN.z) / Math.sqrt(nx * nx + nz * nz + 1));
      const p = (y * TS + x) * 4;
      const dust = 0.82 + 0.2 * soft(x, y, 0.045) + 0.12 * soft(x, y, 0.21) + (rnd() - 0.5) * 0.07;
      const v = Math.pow(Math.min(1, (0.045 + (shadeD[p + 3] > 90 ? 0 : 0.92 * l)) * dust), 1 / 2.2) * 255;
      D[p] = v * 0.97;
      D[p + 1] = v * 0.975;
      D[p + 2] = Math.min(255, v * 1.04 + 3);
      D[p + 3] = 255;
    }
  }
  const groundT = keepT(canvasTexture(TS, TS, (g) => g.putImageData(img, 0, 0)));
  yield;
  const groundG = keep(new THREE.PlaneGeometry(S, S, 150, 150));
  groundG.rotateX(-Math.PI / 2);
  {
    const P = groundG.getAttribute('position') as THREE.BufferAttribute;
    const U = groundG.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < P.count; i++) {
      let x = P.getX(i);
      let z = P.getZ(i);
      const d = Math.hypot(x, z);
      const k = d > MOON_R ? MOON_R / d : 1;
      x *= k;
      z *= k;
      P.setXYZ(i, x, ground(x, z), z);
      U.setXY(i, x / S + 0.5, 0.5 - z / S);
    }
  }
  const groundM = keepM(new THREE.MeshBasicMaterial({ map: groundT, fog: false }));
  const groundMesh = new THREE.Mesh(groundG, groundM);
  groundMesh.raycast = () => undefined;
  group.add(groundMesh);

  yield;
  // ---- the backdrop: painted space, painted hills, and the seam where the two flats of it don't quite meet
  const WW = 1536;
  const WH = 224;
  // the wall's twice as wide a stretch as it is tall: draw stars that much narrower so they land round
  const squeeze = MOON_H / WH / ((2 * Math.PI * MOON_R) / WW);
  const wallC = document.createElement('canvas');
  const [w, h] = [(wallC.width = WW), (wallC.height = WH)];
  {
    const g = wallC.getContext('2d')!;
    for (let y = 0; y < h; y++) {
      const k = y / h;
      px(g, `rgb(${Math.round(3 + 11 * k * k)},${Math.round(4 + 16 * k * k)},${Math.round(12 + 38 * k * k)})`, 0, y, w, 1);
    }
    for (let i = 0; i < 2600; i++) {
      const a = 0.2 + rnd() ** 2 * 0.8;
      px(g, `rgba(${215 + rnd() * 40},${222 + rnd() * 30},255,${a})`, Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
    }
    for (let k = 0; k < 70; k++) {
      const tint = ['255,246,216', '214,230,255', '255,226,200'][k % 3];
      const rad = rnd() < 0.25 ? 6 : 3.5;
      g.save();
      g.translate(rnd() * w, rnd() * h * 0.8);
      g.scale(squeeze, 1);
      const halo = g.createRadialGradient(0, 0, 0, 0, 0, rad);
      halo.addColorStop(0, `rgba(${tint},1)`);
      halo.addColorStop(0.3, `rgba(${tint},0.4)`);
      halo.addColorStop(1, `rgba(${tint},0)`);
      g.fillStyle = halo;
      g.fillRect(-rad, -rad, rad * 2, rad * 2);
      g.restore();
    }
    // two ranges of hills, lit from the lamp's side
    const lampA = Math.atan2(SUN.z, SUN.x);
    for (const [layer, [base, high, bright, n]] of [
      [0.2, 0.062, 0.34, 3],
      [0.13, 0.05, 0.62, 5],
    ].entries()) {
      const top = (u: number) => base + high * (0.55 * Math.sin(u * n + layer) + 0.3 * Math.sin(u * n * 3 + 2 + layer) + 0.15 * Math.sin(u * n * 7 + 4));
      for (let x = 0; x < w; x++) {
        if (x % 384 === 0) yield;
        // the cylinder's picture runs round from +z toward +x
        const u = (x / w) * Math.PI * 2;
        const wallA = Math.PI / 2 - u;
        const y = Math.floor(h * (1 - top(u)));
        const slope = (top(u + 0.02) - top(u - 0.02)) / 0.04;
        const face = 0.55 - 0.4 * Math.cos(wallA - lampA) + slope * 1.6 * Math.sin(wallA - lampA);
        for (let yy = y; yy < h; yy += 2) {
          const v = Math.max(0.1, Math.min(1, face)) * bright * (0.86 + rnd() * 0.18) * 235;
          px(g, `rgb(${v * 0.96},${v * 0.97},${Math.min(255, v * 1.05 + 4)})`, x, yy, 1, 2);
        }
      }
    }
    // the seam, taped
    const sx = Math.floor(w * 0.02);
    px(g, 'rgba(0,0,0,0.7)', sx, 0, 1, h);
    for (let y = 20; y < h; y += 46) px(g, '#b9bdce', sx - 3, y, 7, 5);
  }
  yield;
  const wallT = keepT(canvasTexture(WW, WH, (g) => g.drawImage(wallC, 0, 0)));
  const wall = new THREE.Mesh(keep(new THREE.CylinderGeometry(MOON_R, MOON_R, MOON_H, 48, 1, true)), keepM(new THREE.MeshBasicMaterial({ map: wallT, side: THREE.BackSide, fog: false })));
  wall.position.y = MOON_H / 2;
  wall.raycast = () => undefined;
  group.add(wall);
  const ceilT = keepT(
    canvasTexture(256, 256, (g, w, h) => {
      px(g, '#03040c', 0, 0, w, h);
      for (let i = 0; i < 900; i++) px(g, `rgba(230,236,255,${0.15 + rnd() ** 2 * 0.8})`, Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
    }),
  );
  const ceil = new THREE.Mesh(keep(new THREE.RingGeometry(o.pitR, MOON_R, 64, 1)), keepM(new THREE.MeshBasicMaterial({ map: ceilT, fog: false })));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = MOON_H;
  group.add(ceil);
  // smoked gel over the hole: the bright Rotunda up there stays up there
  const gel = new THREE.Mesh(keep(new THREE.CircleGeometry(o.pitR, 40)), keepM(new THREE.MeshBasicMaterial({ color: 0x060818, transparent: true, opacity: 0.62, depthWrite: false, fog: false })));
  gel.rotation.x = Math.PI / 2;
  gel.position.y = MOON_H + 0.05;
  gel.raycast = () => undefined;
  group.add(gel);

  yield;
  // ---- the Earth: the real photograph (Apollo 17's), on real string
  const EARTH_A = o.foot + Math.PI + EARTH_AT[1];
  const EARTH_R = 1.55;
  const earth = new THREE.Group();
  // hung from the ceiling, so it swings from up there
  earth.position.set(Math.cos(EARTH_A) * EARTH_AT[0], MOON_H, Math.sin(EARTH_A) * EARTH_AT[0]);
  earth.rotation.y = Math.atan2(-Math.cos(EARTH_A), -Math.sin(EARTH_A));
  group.add(earth);
  const drop = EARTH_Y - MOON_H;
  const earthM = keepM(new THREE.MeshBasicMaterial({ color: 0x0b1530, fog: false }));
  // bowed out a little, so it isn't flat from the side
  const globe = keep(new THREE.RingGeometry(0.001, EARTH_R, 48, 5));
  {
    const P = globe.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < P.count; i++) P.setZ(i, 0.5 * Math.sqrt(Math.max(0, EARTH_R * EARTH_R - P.getX(i) ** 2 - P.getY(i) ** 2)));
  }
  const disc = new THREE.Mesh(globe, earthM);
  disc.position.y = drop;
  earth.add(disc);
  const back = new THREE.Mesh(keep(new THREE.CircleGeometry(EARTH_R, 48)), keepM(new THREE.MeshBasicMaterial({ color: PLY2, side: THREE.BackSide, fog: false })));
  back.position.y = drop;
  earth.add(back);
  const airT = keepT(
    canvasTexture(128, 128, (g) => {
      // the thin blue edge of the air, on the lit side
      const q = g.createRadialGradient(64, 64, 48, 64, 64, 63);
      q.addColorStop(0, 'rgba(120,180,255,0.75)');
      q.addColorStop(0.35, 'rgba(90,150,255,0.22)');
      q.addColorStop(1, 'rgba(60,110,255,0)');
      g.fillStyle = q;
      g.fillRect(0, 0, 128, 128);
      const side = g.createLinearGradient(20, 90, 104, 40);
      side.addColorStop(0.25, 'rgba(0,0,0,1)');
      side.addColorStop(0.6, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = side;
      g.fillRect(0, 0, 128, 128);
    }),
  );
  const air = new THREE.Mesh(keep(new THREE.PlaneGeometry(EARTH_R * 2 * (64 / 49), EARTH_R * 2 * (64 / 49))), keepM(new THREE.MeshBasicMaterial({ map: airT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  air.position.set(0, drop, -0.03);
  air.raycast = () => undefined;
  earth.add(air);
  const stringM = keepM(new THREE.LineBasicMaterial({ color: 0x9aa2c4, fog: false }));
  earth.add(
    new THREE.LineSegments(
      keep(new THREE.BufferGeometry().setFromPoints([-0.75, 0.75].flatMap((x) => [new THREE.Vector3(x, 0, 0), new THREE.Vector3(x, drop + Math.sqrt(EARTH_R ** 2 - x * x), 0)]))),
      stringM,
    ),
  );
  new THREE.TextureLoader().load(assetUrl(`${import.meta.env.BASE_URL}textures/earth-apollo17.jpg`), (t) => {
    if (disposed) return t.dispose();
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    earthM.map = keepT(t);
    earthM.color.set(0xffffff);
    earthM.needsUpdate = true;
  });
  let swing = 0;
  let swingT = 0;
  const swingEarth = (by: number) => {
    swing = by;
    swingT = 0;
  };
  toy(
    earth,
    'The Earth',
    ["(intercom) That's a real photo. Apollo 17, 1972. The string's from the stockroom.", '(intercom) Everyone you know is on that. And they all have a backlog.'],
    () => {
      swingEarth(0.16);
      sfx.whirr();
    },
    16,
  );

  yield;
  // ---- footprints: a trail somebody left on the way to the ladder, and then yours
  const TRAIL = 22;
  const YOURS = 110;
  const printT = keepT(
    canvasTexture(8, 18, (g) => {
      px(g, 'rgba(8,9,16,0.85)', 1, 0, 6, 11);
      px(g, 'rgba(8,9,16,0.85)', 1, 12, 6, 6);
      for (let y = 1; y < 18; y += 3) px(g, 'rgba(120,124,140,0.8)', 1, y, 6, 1);
    }),
  );
  const printG = keep(new THREE.PlaneGeometry(0.13, 0.3));
  printG.rotateX(-Math.PI / 2);
  const prints = new THREE.InstancedMesh(printG, keepM(new THREE.MeshBasicMaterial({ map: printT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false })), TRAIL + YOURS);
  prints.frustumCulled = false;
  prints.raycast = () => undefined;
  prints.renderOrder = 1;
  group.add(prints);
  const M4 = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const tilt = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const ONE = new THREE.Vector3(1, 1, 1);
  const print = (i: number, x: number, z: number, yaw: number) => {
    const e = 0.12;
    N.set(ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)).normalize();
    Q.setFromAxisAngle(UP, -yaw).premultiply(tilt.setFromUnitVectors(UP, N));
    prints.setMatrixAt(i, M4.compose(V[0].set(x, ground(x, z) + 0.015, z), Q, ONE));
    prints.instanceMatrix.needsUpdate = true;
  };
  for (let i = 0; i < TRAIL; i++) {
    const k = i / (TRAIL - 1);
    const [x, z] = at(-6.2 + 5.0 * k, -0.35 - 0.55 * k + Math.sin(k * 4) * 0.35 + (i % 2 ? 0.11 : -0.11));
    const [fx, fz] = at(5, -0.55 + Math.cos(k * 4) * 1.4);
    print(i, x, z, Math.atan2(fx, -fz));
  }
  prints.count = TRAIL;
  let yours = 0;

  yield;
  // ---- dust, for landings
  const DUST = 46;
  const dustP = new Float32Array(DUST * 3).fill(-50);
  const dustV = new Float32Array(DUST * 3);
  const dustG = keep(new THREE.BufferGeometry());
  dustG.setAttribute('position', new THREE.BufferAttribute(dustP, 3));
  const dustM = keepM(new THREE.PointsMaterial({ color: 0xd9dbe6, size: 0.07, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  const dust = new THREE.Points(dustG, dustM);
  dust.frustumCulled = false;
  dust.visible = false;
  dust.raycast = () => undefined;
  group.add(dust);
  let dustT = 9;

  yield;
  // ---- the constellations you've found, wired up in bulbs on the backdrop, clear of the stairs and the Earth
  const SLOTS: Array<[a: number, y: number]> = [];
  for (let i = 0; SLOTS.length < 14 && i < 40; i++) {
    // ahead of you first, then round both ways
    const deg = 180 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 22;
    const from = ((deg % 360) + 360) % 360;
    if (Math.abs(from - 203) < 24 || SLOTS.some(([a]) => Math.abs(a - from) < 12 || Math.abs(a - from) > 348)) continue;
    const stairY = from < THREE.MathUtils.radToDeg(o.turn) + 8 ? (MOON_H - 0.3) * Math.min(1, from / THREE.MathUtils.radToDeg(o.turn)) : -1;
    const y = stairY < 0 ? 5.4 : MOON_H - stairY - 1.1 > 2.4 ? (MOON_H + stairY + 1.1) / 2 : Math.max(3, stairY * 0.5 + 0.6);
    SLOTS.push([from, y]);
  }
  const bulbG = keep(new THREE.OctahedronGeometry(0.085));
  const hung = SLOTS.map(([deg, y]) => {
    const a = o.foot + THREE.MathUtils.degToRad(deg);
    const g = new THREE.Group();
    g.position.set(Math.cos(a) * (MOON_R - 0.25), y, Math.sin(a) * (MOON_R - 0.25));
    g.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
    g.visible = false;
    group.add(g);
    const lines: string[] = [];
    const t = toy(g, '', lines, () => sfx.twinkle(), 16);
    const e = { g, t, lines, genre: '', bulbs: null as THREE.MeshBasicMaterial | null };
    t.active = () => o.active() && g.visible;
    return e;
  });
  // the count, on a card by the viewer's foot
  const tally = thing(-2.7, 1.15, facing(-1, -0.25));
  tally.put(box(0.05, 0.9, 0.05), PLY2, 0, 0.45, -0.03);
  const tallyObj = tally.done();
  let have = 0;
  let total = 0;
  const drawTally = (g: CanvasRenderingContext2D, w: number, h: number) => {
    px(g, '#ffd866', 0, 0, w, h);
    px(g, '#14182e', 3, 3, w - 6, h - 6);
    g.textAlign = 'center';
    g.fillStyle = '#9fd8ff';
    g.font = 'bold 12px monospace';
    g.fillText('CONSTELLATIONS', w / 2, 20);
    g.fillText('FOUND', w / 2, 33);
    g.fillStyle = '#ffd866';
    g.font = 'bold 24px monospace';
    g.fillText(`${have}/${total}`, w / 2, 58);
  };
  const tallyT = canvasTexture(116, 68, drawTally);
  board(tallyT, 0.85, 0.5, tallyObj, 0, 1.1, 0);
  const tallyLines: string[] = [];
  stands(-2.7, 1.15, 0.15);
  toy(tallyObj, 'Star chart', tallyLines, () => {
    tallyLines.splice(0, 1, have >= total && total ? "(intercom) You found all of them. The prize is Bob. He's on the ceiling. No returns." : '(intercom) Use the viewer. Find one, and Bob hangs it on the wall. In lights. He insists.');
  });

  const white = new THREE.Color(0xffffff);
  const night = new THREE.Color(0x2a3358);
  return {
    group,
    toys,
    at,
    ground,
    blocked: (x, z, r) => solid.some(([sx, sz, sr]) => Math.hypot(x - sx, z - sz) < sr + r),
    tread(x, z, yaw) {
      const side = yours % 2 ? 0.1 : -0.1;
      print(TRAIL + (yours % YOURS), x + Math.cos(yaw) * side, z + Math.sin(yaw) * side, yaw);
      yours++;
      prints.count = TRAIL + Math.min(yours, YOURS);
    },
    land(x, z) {
      sfx.thump();
      dustT = 0;
      dust.visible = true;
      const y = ground(x, z);
      for (let i = 0; i < DUST; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 0.5 + Math.random() * 0.9;
        dustP.set([x + Math.cos(a) * 0.15, y + 0.03, z + Math.sin(a) * 0.15], i * 3);
        dustV.set([Math.cos(a) * v, 0.3 + Math.random() * 0.75, Math.sin(a) * v], i * 3);
      }
    },
    nudgeEarth: () => swingEarth(0.07),
    setFound(found, n) {
      have = found.length;
      total = Math.max(n, have);
      const c = tallyT.image as HTMLCanvasElement;
      drawTally(c.getContext('2d')!, c.width, c.height);
      tallyT.needsUpdate = true;
      hung.forEach((h, i) => {
        const f = found[i];
        h.g.visible = !!f;
        if (!f || h.genre === f.genre) return;
        h.genre = f.genre;
        h.g.clear();
        const at3 = (k: number) => new THREE.Vector3(f.fig.p[k][0] * 1.05, -f.fig.p[k][1] * 1.05, 0);
        const wires = keep(new THREE.BufferGeometry().setFromPoints(f.fig.e.flatMap(([p, q]) => [at3(p), at3(q)])));
        h.g.add(new THREE.LineSegments(wires, keepM(new THREE.LineBasicMaterial({ color: new THREE.Color(f.color).lerp(white, 0.25), fog: false }))));
        h.bulbs = keepM(new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false }));
        const b = new THREE.InstancedMesh(bulbG, h.bulbs, f.fig.p.length);
        f.fig.p.forEach((_, k) => b.setMatrixAt(k, M4.makeTranslation(at3(k))));
        h.g.add(b);
        // somewhere to aim at: the whole figure, unseen
        const pane = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.1, 2.1)), keepM(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })));
        h.g.add(pane);
        h.t.hit = { kind: 'note', label: `${f.fig.name}, ${f.fig.nick}`, lines: h.lines };
        h.lines.splice(0, 1, `(intercom) ${f.fig.nick}. ${f.genre}. You found that one.`);
      });
    },
    update(dt, t) {
      const want = lit ? 1 : 0;
      if (glow !== want) {
        glow += (want - glow) * Math.min(1, dt * 9);
        if (Math.abs(want - glow) < 0.01) glow = want;
        groundM.color.copy(night).lerp(white, glow);
        setM.color.copy(groundM.color);
        (prints.material as THREE.MeshBasicMaterial).color.copy(groundM.color);
        lensM.color.setHex(0x40434f).lerp(C.setHex(0xfffbe8), glow);
        beam.visible = glow > 0.4;
      }
      if (cabinT > 0) {
        cabinT -= dt;
        (cabin.material as THREE.MeshBasicMaterial).opacity = cabinT <= 0 ? 0 : 0.55 + 0.4 * Math.sin(t * 31) * Math.sin(t * 7);
      }
      if (rolling > 0) {
        rolling -= dt;
        reels.forEach((r) => (r.rotation.z += dt * 5));
      }
      if (clapT > 0) clapT = Math.max(0, clapT - dt);
      clap.rotation.z = clapT > 0 ? 0.55 * Math.abs(Math.cos((clapT / 0.45) * Math.PI)) * (clapT > 0.22 ? 1 : 0) : 0.3;
      if (flagT > 0) {
        flagT -= dt;
        wave(t, Math.max(0, flagT / 1.6));
      }
      if (swing > 0.002) {
        swingT += dt;
        earth.rotation.x = Math.sin(swingT * 1.7) * swing;
        swing *= Math.exp(-dt * 0.35);
      }
      hung.forEach((h, i) => {
        if (h.g.visible && h.bulbs) h.bulbs.color.setHex(0xfff0c0).multiplyScalar(0.8 + 0.2 * Math.sin(t * 1.3 + i * 1.7));
      });
      if (dustT < 1.6) {
        dustT += dt;
        for (let i = 0; i < DUST * 3; i += 3) {
          dustV[i + 1] -= MOON_GRAVITY * 0.7 * dt;
          for (let k = 0; k < 3; k++) dustP[i + k] += dustV[i + k] * dt;
        }
        (dustG.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        dustM.opacity = 0.75 * Math.max(0, 1 - dustT / 1.6);
        if (dustT >= 1.6) dust.visible = false;
      }
    },
    dispose() {
      stairs.dispose();
      disposed = true;
      prints.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((x) => x.dispose());
    },
  };
}
