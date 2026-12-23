import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../engine/textures';

/**
 * The way down to the moon: a studio's steel stair, bolted to the wall and climbing round it to the hatch in the
 * Rotunda floor. Open grating to walk on, a beam down each side, rails, lattice towers under the high part, and a
 * string of work lamps. Lit once by the film light, like the rest of the set, and drawn as one piece.
 */

export const STAIR_IN = 7.92;
export const STAIR_OUT = 9.3;
const STEPS = 60;
/** How high the walking line is, `k` of the way round (0 at the foot, 1 at the hatch). */
const line = (k: number, rise: number) => k * rise;
/** The top of each tread, lowest first: every one a full step above the last, and the first a full step off the ground. */
export const treadTops = (rise: number) => Array.from({ length: STEPS }, (_, i) => ((i + 1) / STEPS) * rise);

export interface MoonStairsOptions {
  /** Bearing of the foot (radians; x = cos, z = sin), how far round it climbs, and how high. */
  foot: number;
  turn: number;
  rise: number;
  wall: number;
  sun: THREE.Vector3;
  ground: (x: number, z: number) => number;
  /** Throws a triangle's shadow on the ground (x, z, three times). */
  cast: (tri: number[]) => void;
}

/** The stair's paint: shared with what shows of it through the hatch (hatchWell.ts). */
export const STAIR_PAINT = { FRAME: 0x707a9a, GRATE: 0xaab0c6, SAFETY: 0xf2b840, RAIL: 0xe0a52e, DARK: 0x2a2c3a };
const { FRAME, GRATE, SAFETY, RAIL, DARK } = STAIR_PAINT;

export function buildMoonStairs(o: MoonStairsOptions) {
  const group = new THREE.Group();
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const n = new THREE.Vector3();
  const e = new THREE.Vector3();
  const at = (r: number, th: number, y: number) => new THREE.Vector3(Math.cos(o.foot + th) * r, y, Math.sin(o.foot + th) * r);
  const high = (th: number) => line(th / o.turn, o.rise);

  const tri = (a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3, out: THREE.Vector3, paint: number, shadow: boolean) => {
    n.copy(b).sub(a).cross(e.copy(d).sub(a)).normalize();
    const flip = n.dot(e.copy(a).sub(out)) < 0;
    if (flip) n.negate();
    c.set(paint).multiplyScalar(0.2 + 0.92 * Math.max(0, n.dot(o.sun)) + 0.08 * Math.max(0, n.y));
    for (const v of flip ? [a, d, b] : [a, b, d]) {
      pos.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b);
    }
    if (shadow) o.cast([a, b, d].flatMap((v) => [v.x - (o.sun.x / o.sun.y) * v.y, v.z - (o.sun.z / o.sun.y) * v.y]));
  };
  /** A solid with eight corners: the bottom four, then the top four, each going round. */
  const solid = (p: THREE.Vector3[], paint: number, shadow = true) => {
    const mid = p.reduce((s, v) => s.add(v), new THREE.Vector3()).divideScalar(8);
    const low = shadow && mid.y < 3.2; // higher up, it lands off the set
    [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].forEach(([i, j, k, l]) => {
      tri(p[i], p[j], p[k], mid, paint, low);
      tri(p[i], p[k], p[l], mid, paint, low);
    });
  };
  /** A piece of the ring: between two radii and two bearings, its bottom and top at each end. */
  const arc = (r0: number, r1: number, t0: number, t1: number, y0: [number, number], y1: [number, number], paint: number, shadow = true) =>
    solid([at(r0, t0, y0[0]), at(r1, t0, y0[0]), at(r1, t1, y1[0]), at(r0, t1, y1[0]), at(r0, t0, y0[1]), at(r1, t0, y0[1]), at(r1, t1, y1[1]), at(r0, t1, y1[1])], paint, shadow);
  const up = new THREE.Vector3(0, 1, 0);
  /** A bar from one point to another, `w` thick. */
  const bar = (a: THREE.Vector3, b: THREE.Vector3, w: number, paint: number, shadow = false) => {
    const d = b.clone().sub(a).normalize();
    const s = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up).normalize().multiplyScalar(w / 2);
    const t = new THREE.Vector3().crossVectors(d, s).normalize().multiplyScalar(w / 2);
    const ring = (p: THREE.Vector3) => [p.clone().add(s).add(t), p.clone().sub(s).add(t), p.clone().sub(s).sub(t), p.clone().add(s).sub(t)];
    solid([...ring(a), ...ring(b)], paint, shadow);
  };

  // ---- treads: grating in a frame, with a painted nose
  const dt = o.turn / STEPS;
  treadTops(o.rise).forEach((y, i) => {
    const t0 = i * dt;
    const t1 = t0 + dt * 1.06; // each a little under the next
    const flat = (a: number, b: number, h: number, r0: number, r1: number, paint: number, shadow = true) => arc(r0, r1, a, b, [y - h, y], [y - h, y], paint, shadow);
    const L = t1 - t0;
    flat(t0, t0 + L * 0.12, 0.05, STAIR_IN, STAIR_OUT, SAFETY);
    for (let k = 0; k < 4; k++) flat(t0 + L * (0.2 + k * 0.17), t0 + L * (0.3 + k * 0.17), 0.028, STAIR_IN, STAIR_OUT, GRATE);
    flat(t0 + L * 0.9, t1, 0.045, STAIR_IN, STAIR_OUT, FRAME);
    [STAIR_IN, (STAIR_IN + STAIR_OUT) / 2, STAIR_OUT - 0.04].forEach((r) => flat(t0, t1, 0.024, r, r + 0.04, FRAME, false));
  });

  // ---- the beams it hangs on, down both sides: an I, so it catches the light twice
  const SEG = 96;
  for (let i = 0; i < SEG; i++) {
    const t0 = (i / SEG) * o.turn;
    const t1 = ((i + 1) / SEG) * o.turn;
    const span = (r0: number, r1: number, lo: number, hi: number, paint: number) => {
      const a = high(t0) + 0.1;
      const b = high(t1) + 0.1;
      arc(r0, r1, t0, t1, [Math.max(0, a + lo), Math.max(0.02, a + hi)], [Math.max(0, b + lo), Math.max(0.02, b + hi)], paint);
    };
    [STAIR_IN - 0.05, STAIR_OUT].forEach((r) => {
      span(r + 0.015, r + 0.035, -0.3, 0.1, FRAME);
      span(r - 0.02, r + 0.07, 0.1, 0.13, 0x8a94b4);
      span(r - 0.02, r + 0.07, -0.33, -0.3, 0x8a94b4);
    });
  }

  // ---- rails: a round top rail and a knee rail on posts, inside and out
  const tubes: THREE.BufferGeometry[] = [];
  const RI = STAIR_IN - 0.03;
  const RO = STAIR_OUT + 0.03;
  const rail = (r: number, h: number, w: number) => {
    const pts = Array.from({ length: 61 }, (_, i) => at(r, (i / 60) * o.turn, high((i / 60) * o.turn) + 0.14 + h));
    // the top rail rolls over and comes down to the ground at the foot
    if (h > 0.8) pts.unshift(at(r, -0.035, 0.05), at(r, -0.04, h * 0.7), at(r, -0.028, h + 0.08));
    tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 150, w, 6));
  };
  [RI, RO].forEach((r) => {
    rail(r, 0.95, 0.034);
    rail(r, 0.5, 0.018);
  });
  for (let i = 1; i < STEPS; i += 2) {
    const t = i * dt;
    const y = high(t);
    [RI, RO].forEach((r) => {
      bar(at(r, t, y + 0.21), at(r, t, y + 1.09), 0.036, RAIL, true);
      bar(at(r, t, y + 0.19), at(r, t, y + 0.25), 0.07, DARK);
    });
  }

  // ---- what holds it up: a crossbeam and a knee brace to the wall every third step, and towers on the ground
  for (let i = 4; i < STEPS; i += 3) {
    const t = i * dt;
    const y = high(t) - 0.2;
    bar(at(STAIR_IN - 0.02, t, y), at(o.wall - 0.04, t, y), 0.07, FRAME);
    if (y > 1.4) {
      bar(at(STAIR_IN + 0.12, t, y - 0.04), at(o.wall - 0.05, t, y - 1.05), 0.055, FRAME);
      arc(o.wall - 0.08, o.wall - 0.03, t - 0.014, t + 0.014, [y - 1.2, y + 0.1], [y - 1.2, y + 0.1], DARK);
    }
  }
  [60, 103, 147].forEach((deg) => {
    const t = THREE.MathUtils.degToRad(deg);
    const topY = high(t) - 0.24;
    const mid = at(8.35, t, 0);
    const g0 = o.ground(mid.x, mid.z) - 0.05;
    const S = 0.26;
    const leg = (i: number, y: number) => at(8.35 + (i === 0 || i === 3 ? -S : S), t + ((i < 2 ? -S : S) / 8.35), y);
    const bays = Math.round((topY - g0) / 0.62);
    for (let i = 0; i < 4; i++) {
      bar(leg(i, g0), leg(i, topY), 0.055, FRAME, true);
      for (let b = 0; b < bays; b++) {
        const y0 = g0 + ((topY - g0) * b) / bays;
        const y1 = g0 + ((topY - g0) * (b + 1)) / bays;
        bar(leg(i, y1), leg((i + 1) % 4, y1), 0.032, 0x8a94b4);
        bar(leg(i, b % 2 ? y0 : y1), leg((i + 1) % 4, b % 2 ? y1 : y0), 0.026, 0x8a94b4);
      }
    }
    arc(8.35 - 0.42, 8.35 + 0.42, t - 0.05, t + 0.05, [g0 - 0.1, g0 + 0.09], [g0 - 0.1, g0 + 0.09], DARK);
  });

  // ---- the foot: a plywood pad on the dust, a gate over the first step
  arc(STAIR_IN - 0.12, STAIR_OUT + 0.12, -0.13, 0.01, [-0.05, 0.045], [-0.05, 0.045], 0xc99a62);
  const GATE = 2.45;
  [STAIR_IN - 0.06, STAIR_OUT + 0.06].forEach((r) => {
    for (let k = 0; k < 7; k++) arc(r - 0.045, r + 0.045, -0.052, -0.041, [(k * GATE) / 7, ((k + 1) * GATE) / 7], [(k * GATE) / 7, ((k + 1) * GATE) / 7], k % 2 ? SAFETY : DARK);
    arc(r - 0.12, r + 0.12, -0.062, -0.031, [0.02, 0.08], [0.02, 0.08], FRAME);
  });
  for (let k = 0; k < 10; k++) {
    const w = (STAIR_OUT - STAIR_IN + 0.24) / 10;
    arc(STAIR_IN - 0.12 + k * w, STAIR_IN - 0.12 + (k + 1) * w, -0.054, -0.039, [GATE, GATE + 0.17], [GATE, GATE + 0.17], k % 2 ? DARK : SAFETY);
  }

  const mats: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const texs: THREE.Texture[] = [];
  const keepM = <T extends THREE.Material>(m: T) => (mats.push(m), m);
  const keep = <T extends THREE.BufferGeometry>(g: T) => (geos.push(g), g);

  // the round rails, lit smoothly
  const railG = tubes.map((g) => {
    const flat = g.toNonIndexed();
    g.dispose();
    const N = flat.getAttribute('normal');
    const cs = new Float32Array(N.count * 3);
    for (let i = 0; i < N.count; i++) {
      n.fromBufferAttribute(N, i);
      c.set(SAFETY).multiplyScalar(0.24 + 0.9 * Math.max(0, n.dot(o.sun)) + 0.14 * Math.max(0, n.y));
      cs.set([c.r, c.g, c.b], i * 3);
    }
    flat.setAttribute('color', new THREE.BufferAttribute(cs, 3));
    flat.deleteAttribute('uv');
    flat.deleteAttribute('normal');
    return flat;
  });
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const steel = new THREE.Mesh(keep(mergeGeometries([body, ...railG])!), keepM(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false })));
  [body, ...railG].forEach((g) => g.dispose());
  group.add(steel);

  // ---- work lamps strung up the inside rail, the wire sagging from one to the next
  const lamps: THREE.Vector3[] = [];
  for (let i = 1; i < STEPS; i += 6) lamps.push(at(RI - 0.02, i * dt, high(i * dt) + 1.32));
  const wire: THREE.Vector3[] = [];
  lamps.forEach((p, i) => {
    wire.push(p.clone().setY(p.y - 0.23), p);
    const q = lamps[i + 1];
    if (!q) return;
    for (let k = 0; k < 10; k++) {
      [k / 10, (k + 1) / 10].forEach((s) => {
        const th = (1 + (i + s) * 6) * dt;
        wire.push(at(RI - 0.02, th, high(th) + 1.32 - Math.sin(s * Math.PI) * 0.2));
      });
    }
  });
  group.add(new THREE.LineSegments(keep(new THREE.BufferGeometry().setFromPoints(wire)), keepM(new THREE.LineBasicMaterial({ color: 0x6a6f88, fog: false }))));
  const bulbM = keepM(new THREE.MeshBasicMaterial({ color: 0xfff0c0, fog: false }));
  const bulbs = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.055, 8, 6)), bulbM, lamps.length);
  const m4 = new THREE.Matrix4();
  lamps.forEach((p, i) => bulbs.setMatrixAt(i, m4.makeTranslation(p)));
  group.add(bulbs);
  const glowT = canvasTexture(32, 32, (g) => {
    const r = g.createRadialGradient(16, 16, 1, 16, 16, 16);
    r.addColorStop(0, 'rgba(255,205,120,.75)');
    r.addColorStop(0.4, 'rgba(255,170,80,.22)');
    r.addColorStop(1, 'rgba(255,150,60,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 32, 32);
  });
  texs.push(glowT);
  const halo = new THREE.Points(
    keep(new THREE.BufferGeometry().setFromPoints(lamps)),
    keepM(new THREE.PointsMaterial({ map: glowT, size: 0.42, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })),
  );
  group.add(halo);

  // ---- the sign on the gate's near post, turned to the room
  const sign = new THREE.Group();
  sign.position.copy(at(STAIR_IN - 0.12, -0.05, 1.78));
  {
    const a = o.foot - 0.05;
    sign.rotation.y = Math.atan2(Math.sin(a) - Math.cos(a) * 1.1, -Math.cos(a) - Math.sin(a) * 1.1);
  }
  const signT = canvasTexture(128, 60, (g, w, h) => {
    px(g, '#16171f', 0, 0, w, h);
    px(g, '#ffd866', 2, 2, w - 4, 2);
    px(g, '#ffd866', 2, h - 4, w - 4, 2);
    px(g, '#ffd866', 2, 2, 2, h - 4);
    px(g, '#ffd866', w - 4, 2, 2, h - 4);
    g.fillStyle = '#ffd866';
    g.font = 'bold 15px monospace';
    g.textAlign = 'center';
    g.fillText('UP TO THE', w / 2 + 12, 26);
    g.fillText('ROTUNDA', w / 2 + 12, 45);
    // steps, going up
    g.fillStyle = '#9fd8ff';
    for (let i = 0; i < 4; i++) g.fillRect(10 + i * 5, 42 - i * 7, 5, 4 + i * 7);
  });
  texs.push(signT);
  const face = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.98, 0.46)), keepM(new THREE.MeshBasicMaterial({ map: signT, fog: false })));
  face.position.z = 0.09;
  const back = new THREE.Mesh(keep(new THREE.BoxGeometry(1.04, 0.52, 0.06)), keepM(new THREE.MeshBasicMaterial({ color: 0x8a6420, fog: false })));
  back.position.z = 0.055;
  sign.add(back, face);
  group.add(sign);
  // somewhere to aim: the gateway itself, unseen
  const way = new THREE.Mesh(keep(new THREE.BoxGeometry(1.5, 2.4, 0.5)), keepM(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })));
  way.position.copy(at((STAIR_IN + STAIR_OUT) / 2, 0.02, 1.2));
  way.rotation.y = -o.foot;
  const gate = new THREE.Group();
  gate.add(way, sign);
  group.add(gate);

  return {
    group,
    /** Click it to climb. */
    gate,
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
      bulbs.dispose();
    },
  };
}
