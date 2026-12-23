import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture } from '../engine/textures';
import { seeded } from '../lib/picker';
import { gamesPerTopping, toppingCount, toppingFor, type PizzaSlice, type ToppingKind } from '../lib/libraryStats';

/**
 * The Unplayed Pizza, in the break room (Sam, 2026-12-23: "I still like it, but I think we should do another polish
 * pass"). It's still a pie chart of the library: a slice for every genre, as wide as the genre is big, with the part
 * you've played eaten. But it's a pizza now: baked crust, sauce and cheese in the aisle's color, each genre's own
 * topping with one piece per sealed game (one per 2, 5, 10... in a big library), and where the played games were,
 * grease on the paper, crumbs and the crusts somebody left.
 *
 * Pick a slice and it lifts, cheese and all, then drops back. Everything is in the box's own space, in meters, with
 * the lid's hinge at -z; the whole pie sits under PIE_TOP so the lid shuts over it.
 */
export const PIE_R = 0.185;
/** Nothing on the pie is taller than this off the table: the shut lid is at 0.051. */
export const PIE_TOP = 0.048;

const PAPER_Y = 0.0045;
const BASE_Y = 0.0055;
const CHEESE_Y = 0.0175;
/** Where the cheese stops and the crust starts. */
const CHEESE_R = PIE_R - 0.024;
const TEX = 640;
/** How long a picked-up slice is off the paper, and when it lets go. */
const LIFT = 2.5;
const LETS_GO = 2.05;

type Vec = [number, number, number];
/** A direction on the pie: angles run counterclockwise seen from above, from +x. */
const polar = (a: number, r: number, y: number): Vec => [Math.cos(a) * r, y, -Math.sin(a) * r];

/** The crust isn't a perfect circle: how far it bulges at an angle (whole turns, so it meets itself). */
const bulge = (a: number) => Math.sin(a * 7 + 1) * 0.0016 + Math.sin(a * 13 + 4) * 0.0011 + Math.sin(a * 23) * 0.0006;
const bubble = (x: number, z: number) => Math.sin(x * 190 + 2) * Math.cos(z * 170) * 0.0007 + Math.sin(x * 410) * Math.sin(z * 390 + 1) * 0.0004;

/** Rows of points, `cols` across, joined into a surface. */
class Sheet {
  private at: number[] = [];
  private uv: number[] = [];
  private index: number[] = [];
  /** `flat` lays each row's texture out at its own radius instead, so a steep side doesn't smear. */
  grid(rows: Vec[][], flat?: (row: number) => number) {
    const base = this.at.length / 3;
    const cols = rows[0].length;
    rows.forEach((row, ri) =>
      row.forEach(([x0, y, z0]) => {
        this.at.push(x0, y, z0);
        const k = flat ? flat(ri) / Math.hypot(x0, z0) : 1;
        const x = x0 * k;
        const z = z0 * k;
        this.uv.push(0.5 + x / (2 * PIE_R * 1.03), 0.5 - z / (2 * PIE_R * 1.03));
      }),
    );
    for (let r = 0; r + 1 < rows.length; r++)
      for (let c = 0; c + 1 < cols; c++) {
        const i = base + r * cols + c;
        this.index.push(i, i + cols, i + 1, i + 1, i + cols, i + cols + 1);
      }
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

const stepsFor = (arc: number) => Math.max(2, Math.ceil(arc / 0.07));
const spread = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);

/** The crust from angle a0 to a1: a puffed-up rim, `R` out to its edge. */
function crustGeo(a0: number, a1: number) {
  const profile = spread(9).map((k) => {
    // up the outside, over the top and down to meet the cheese
    const t = k * Math.PI * 0.86;
    return { out: Math.cos(t), up: Math.sin(t) };
  });
  const rows = profile.map(({ out, up }) =>
    spread(stepsFor(a1 - a0)).map((k): Vec => {
      const a = a0 + (a1 - a0) * k;
      const puff = 1 + bulge(a) * 90;
      return polar(a, PIE_R - 0.0135 + bulge(a) + out * 0.0135, BASE_Y + up * 0.0195 * puff + (out < 0 ? -out * 0.008 : 0));
    }),
  );
  return new Sheet().grid(rows, (row) => PIE_R * 1.02 - (row / 9) * 0.03).build();
}

/** The cheese between two angles, bubbled and sagging a little toward the cuts. */
function cheeseGeo(a0: number, a1: number) {
  const n = stepsFor(a1 - a0);
  const rows = spread(8)
    .reverse()
    .map((rk) =>
      spread(n).map((k): Vec => {
        const a = a0 + (a1 - a0) * k;
        const r = Math.max(0.0005, rk * (CHEESE_R + 0.002));
        const edge = Math.min(k, 1 - k) * (a1 - a0) * r;
        const [x, , z] = polar(a, r, 0);
        return [x, CHEESE_Y + bubble(x, z) - Math.max(0, 0.004 - edge) * 0.45, z];
      }),
    );
  return new Sheet().grid(rows).build();
}

/** One cut face, from the tip out to the crust, with the crust's own end on it. */
function cutGeo(a: number, facing: 1 | -1) {
  const rs = spread(6).map((k) => k * CHEESE_R);
  const top = rs.map((r) => polar(a, r, CHEESE_Y - 0.0016));
  const foot = rs.map((r) => polar(a, r, BASE_Y));
  const end = spread(8).map((k) => {
    const t = k * Math.PI;
    return polar(a, PIE_R - 0.0135 + bulge(a) + Math.cos(t) * 0.0133, BASE_Y + Math.sin(t) * 0.0192 * (1 + bulge(a) * 90));
  });
  const endFoot = end.map(([x, , z]): Vec => [x, BASE_Y, z]);
  const sheet = new Sheet();
  if (facing === 1) sheet.grid([top, foot]).grid([endFoot, end]);
  else sheet.grid([foot, top]).grid([end, endFoot]);
  return sheet.build();
}

// ---- toppings: each a small geometry about its own center, base at y = 0, 1 unit in radius, colored by vertex

const paint = (g: THREE.BufferGeometry, c: THREE.Color) => {
  const flat = g.index ? g.toNonIndexed() : g;
  const n = flat.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(col, 3));
  flat.deleteAttribute('uv');
  return flat;
};
const lay = (shape: THREE.Shape, thick: number) => new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 8 }).rotateX(-Math.PI / 2);
const ring = (r: number, tube: number, lobes = 0) => {
  const pts = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    const k = r * (1 + (lobes ? Math.cos(a * lobes) * 0.16 : 0));
    return new THREE.Vector3(Math.cos(a) * k, tube, Math.sin(a) * k);
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 24, tube, 6, true);
};

function toppingGeo(kind: ToppingKind, color: number): THREE.BufferGeometry {
  const base = new THREE.Color(color);
  const dark = base.clone().multiplyScalar(0.42);
  const mid = base.clone().multiplyScalar(0.72);
  const pale = base.clone().lerp(new THREE.Color(0xfff4dc), 0.6);
  const disc = (r: number, h: number, y: number, c: THREE.Color, x = 0, z = 0, seg = 16) => paint(new THREE.CylinderGeometry(r, r, h, seg).translate(x, y + h / 2, z), c);
  const ball = (r: number, flat: number, c: THREE.Color, x = 0, z = 0) => paint(new THREE.SphereGeometry(r, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, flat, 1).translate(x, 0, z), c);
  const parts: THREE.BufferGeometry[] = [];
  switch (kind) {
    case 'pepperoni':
      // cupped at the edge, with flecks of fat
      parts.push(disc(0.94, 0.16, 0, mid), paint(new THREE.TorusGeometry(0.92, 0.1, 6, 18).rotateX(Math.PI / 2).translate(0, 0.18, 0), dark));
      ([[0.3, 0.2, 0.13], [-0.35, 0.3, 0.1], [0.05, -0.45, 0.12], [-0.4, -0.25, 0.08], [0.55, -0.2, 0.08]] as const).forEach(([x, z, r]) => parts.push(disc(r, 0.03, 0.155, pale, x, z, 7)));
      break;
    case 'mushroom': {
      const s = new THREE.Shape();
      s.moveTo(-0.24, -0.9);
      s.lineTo(0.24, -0.9);
      s.lineTo(0.2, -0.1);
      s.quadraticCurveTo(0.6, -0.3, 0.98, -0.12);
      s.bezierCurveTo(1.0, 0.65, 0.5, 0.95, 0, 0.95);
      s.bezierCurveTo(-0.5, 0.95, -1.0, 0.65, -0.98, -0.12);
      s.quadraticCurveTo(-0.6, -0.3, -0.2, -0.1);
      s.closePath();
      parts.push(paint(lay(s, 0.2), mid), paint(lay(s, 0.04).scale(0.8, 1, 0.8).translate(0, 0.2, 0), pale));
      break;
    }
    case 'olive':
      parts.push(paint(ring(0.62, 0.3), mid), disc(0.34, 0.06, 0, new THREE.Color(0x1a120c), 0, 0, 12));
      break;
    case 'pepper':
      parts.push(paint(ring(0.78, 0.16, 3), mid), paint(ring(0.68, 0.09, 3).translate(0, 0.05, 0), pale));
      break;
    case 'pineapple': {
      // a chunk of a ring, core side in
      const s = new THREE.Shape();
      s.absarc(0, -1.0, 1.75, Math.PI * 0.27, Math.PI * 0.73, false);
      s.absarc(0, -1.0, 0.62, Math.PI * 0.73, Math.PI * 0.27, true);
      s.closePath();
      parts.push(paint(lay(s, 0.34), base));
      [-0.5, -0.17, 0.17, 0.5].forEach((a) => parts.push(paint(new THREE.BoxGeometry(0.05, 0.03, 0.8).translate(0, 0.35, -1.18).rotateY(-a).translate(0, 0, 1.0), mid)));
      break;
    }
    case 'meatball':
      parts.push(ball(0.86, 0.85, mid), ball(0.3, 1, dark, 0.45, 0.35), ball(0.24, 1, base, -0.4, 0.4), ball(0.2, 1, dark, -0.15, -0.6));
      break;
    case 'sausage':
      parts.push(ball(0.6, 0.62, mid, -0.3, 0.1), ball(0.5, 0.75, dark, 0.38, -0.12), ball(0.42, 0.7, base, 0.12, 0.45));
      break;
    case 'jalapeno':
      parts.push(paint(ring(0.76, 0.2), dark), disc(0.72, 0.12, 0, pale));
      for (let i = 0; i < 5; i++) parts.push(disc(0.1, 0.05, 0.12, base, Math.cos(i * 1.257) * 0.4, Math.sin(i * 1.257) * 0.4, 6));
      break;
    case 'basil': {
      const s = new THREE.Shape();
      s.moveTo(0, -1);
      s.bezierCurveTo(0.75, -0.6, 0.7, 0.35, 0, 1);
      s.bezierCurveTo(-0.7, 0.35, -0.75, -0.6, 0, -1);
      parts.push(paint(lay(s, 0.1), mid), paint(new THREE.BoxGeometry(0.07, 0.04, 1.7).translate(0, 0.12, 0), pale));
      break;
    }
    case 'onion':
      [0.88, 0.6, 0.34].forEach((r, i) => parts.push(paint(ring(r, 0.085), i % 2 ? pale : mid)));
      break;
    case 'anchovy': {
      const s = new THREE.Shape();
      s.moveTo(-1.2, 0);
      s.quadraticCurveTo(-0.5, 0.42, 0.55, 0.1);
      s.lineTo(1.1, 0.4);
      s.lineTo(0.98, 0);
      s.lineTo(1.1, -0.4);
      s.lineTo(0.55, -0.1);
      s.quadraticCurveTo(-0.5, -0.42, -1.2, 0);
      parts.push(paint(lay(s, 0.2), mid), paint(new THREE.BoxGeometry(1.3, 0.03, 0.1).translate(-0.2, 0.21, 0), pale), disc(0.08, 0.04, 0.2, new THREE.Color(0x14181f), -0.86, 0.06, 6));
      break;
    }
    case 'mystery': {
      const brown = mid.clone().lerp(new THREE.Color(0x7a4526), 0.55);
      parts.push(paint(new THREE.IcosahedronGeometry(0.8, 1).scale(1, 0.5, 0.75).translate(0, 0.25, 0), brown), paint(new THREE.IcosahedronGeometry(0.4, 1).scale(1, 0.6, 1).translate(0.4, 0.4, 0.2), brown.clone().lerp(base, 0.4)));
      break;
    }
  }
  return mergeGeometries(parts)!;
}

/** `n` spots on a slice for its toppings, spread out: each the best of a few guesses. Returns [angle, radius] pairs. */
export function toppingSpots(a0: number, a1: number, n: number, size: number, rnd: () => number): Array<[number, number]> {
  const spots: Array<{ a: number; r: number; x: number; z: number }> = [];
  const rMax = CHEESE_R - size * 0.9;
  for (let i = 0; i < n; i++) {
    let best: (typeof spots)[number] | null = null;
    let bestD = -1;
    for (let t = 0; t < 60; t++) {
      const r = Math.sqrt(rnd()) * rMax;
      // keep it on its own slice; near the tip there's only the middle
      const half = (a1 - a0) / 2;
      const inset = Math.min(half, Math.asin(Math.min(1, size / Math.max(size, r))));
      const a = a0 + inset + rnd() * Math.max(0, a1 - a0 - inset * 2);
      const [x, , z] = polar(a, r, 0);
      const tip = r * Math.sin(Math.min(half, Math.PI / 2)) - size; // hanging over the cuts counts against it
      const d = Math.min(...spots.map((s) => Math.hypot(s.x - x, s.z - z)), size * 6) + Math.min(0, tip) * 3 - (r < 0.03 ? size : 0);
      if (d > bestD || !best) {
        bestD = d;
        best = { a, r, x, z };
      }
    }
    spots.push(best!);
  }
  return spots.map((s) => [s.a, s.r]);
}

/** The baked top, seen from straight above: crust, sauce, cheese and scorch marks, each slice in its aisle's color. */
function bakedTop(cuts: Array<{ a0: number; a1: number; color: number }>, rnd: () => number) {
  return canvasTexture(TEX, TEX, (g) => {
    const mid = TEX / 2;
    const u = TEX / (2 * PIE_R * 1.03); // pixels per meter
    const blot = (a: number, r: number, size: number, c: string) => {
      g.fillStyle = c;
      g.beginPath();
      g.ellipse(mid + Math.cos(a) * r * u, mid - Math.sin(a) * r * u, size * u, size * u * (0.6 + rnd() * 0.4), rnd() * 3, 0, Math.PI * 2);
      g.fill();
    };
    g.fillStyle = '#b9762f';
    g.fillRect(0, 0, TEX, TEX);
    // the crust: gold on top, darker where it caught
    for (let i = 0; i < 900; i++) blot(rnd() * 7, PIE_R - rnd() * 0.026, 0.0015 + rnd() * 0.004, ['#cf8f40', '#c07c30', '#dba052', '#a8652a', '#d6984a'][Math.floor(rnd() * 5)]);
    for (let i = 0; i < 70; i++) blot(rnd() * 7, PIE_R - 0.004 - rnd() * 0.016, 0.001 + rnd() * 0.0035, rnd() < 0.4 ? '#5a3216' : '#8a4f20');
    const hex = (c: THREE.Color) => `#${c.getHexString()}`;
    cuts.forEach(({ a0, a1, color }) => {
      const c = new THREE.Color(color);
      const over = (k: number, base: number) => hex(new THREE.Color(base).lerp(c, k));
      g.save();
      g.beginPath();
      g.moveTo(mid, mid);
      g.arc(mid, mid, (CHEESE_R + 0.0035) * u, -a1, -a0);
      g.closePath();
      g.clip();
      // blue over yellow goes gray, so the cool colors get more of themselves
      const cool = c.b > c.r ? 0.24 : 0;
      // sauce, showing round the outside in the aisle's own color
      g.fillStyle = hex(c.clone().multiplyScalar(0.62));
      g.fillRect(0, 0, TEX, TEX);
      const area = ((a1 - a0) * CHEESE_R * CHEESE_R) / 2;
      const some = (per: number) => Math.ceil(area * per);
      const inside = (): [number, number] => [a0 + rnd() * (a1 - a0), Math.sqrt(rnd()) * (CHEESE_R - 0.006)];
      const tones = [over(0.42 + cool, 0xbf8230), over(0.36 + cool, 0xd29c44), over(0.5 + cool, 0xab7024), over(0.3 + cool, 0xdcae5c)];
      g.fillStyle = tones[0];
      g.beginPath();
      g.moveTo(mid, mid);
      for (let k = 0; k <= 60; k++) {
        const a = a0 + ((a1 - a0) * k) / 60;
        const r = (CHEESE_R - 0.006 + Math.sin(a * 31) * 0.0016 + Math.sin(a * 53 + 2) * 0.0014) * u;
        g.lineTo(mid + Math.cos(a) * r, mid - Math.sin(a) * r);
      }
      g.fill();
      for (let i = 0; i < some(26000); i++) blot(...inside(), 0.002 + rnd() * 0.007, tones[Math.floor(rnd() * 4)]);
      // browned bubbles, each with a darker middle
      for (let i = 0; i < some(2600); i++) {
        const [a, r] = inside();
        const s = 0.002 + rnd() * 0.0035;
        blot(a, r, s, over(0.2, 0x9a5c22));
        blot(a, r, s * 0.5, over(0.12, 0x6e3a16));
      }
      // herbs
      for (let i = 0; i < some(2400); i++) blot(...inside(), 0.0011, '#4c6a2c');
      g.restore();
    });
  });
}

/** The paper it came on: greased clear in patches, most of all where the eaten part was. */
function greasyPaper(gone: Array<[number, number]>, rnd: () => number) {
  return canvasTexture(320, 320, (g, w) => {
    const u = w / 0.4;
    g.fillStyle = '#b3a688';
    g.fillRect(0, 0, w, w);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,250,235,.2)' : 'rgba(150,130,95,.13)';
      g.fillRect(Math.floor(rnd() * w), Math.floor(rnd() * w), 2 + rnd() * 5, 1);
    }
    const stain = (x: number, y: number, r: number, c: string) => {
      g.fillStyle = c;
      g.beginPath();
      g.ellipse(x, y, r, r * (0.7 + rnd() * 0.3), rnd() * 3, 0, Math.PI * 2);
      g.fill();
    };
    stain(w / 2, w / 2, PIE_R * u * 1.02, 'rgba(176,132,66,.35)');
    gone.forEach(([a0, a1]) => {
      for (let i = 0; i < Math.ceil((a1 - a0) * 34); i++) {
        const a = a0 + rnd() * (a1 - a0);
        const r = Math.sqrt(rnd()) * PIE_R * 0.96 * u;
        stain(w / 2 + Math.cos(a) * r, w / 2 - Math.sin(a) * r, 3 + rnd() * 13, ['rgba(150,96,36,.22)', 'rgba(188,140,62,.25)', 'rgba(168,60,30,.18)'][Math.floor(rnd() * 3)]);
      }
    });
  });
}

export interface Pizza {
  group: THREE.Group;
  /** Each slice's clickable parts, in pizzaSlices order (an all-eaten one is just its crusts). */
  parts: THREE.Object3D[][];
  /** A point on each slice for a label to point at: on what's left of it, or where it was. */
  mids: THREE.Vector3[];
  /** Pick a slice up: it lifts, strings of cheese and all, and drops back. False while it's already in the air. */
  lift(i: number): boolean;
  /** Raise one a little, because it's being pointed at (null: none). */
  point(i: number | null): void;
  /** Seven years of dust, let out. */
  puff(): void;
  update(dt: number): void;
}

export interface PizzaOptions {
  slices: PizzaSlice[];
  reduce: boolean;
  seed: number;
  /** A slice landed back on the paper. */
  onDrop?: () => void;
}

export function buildPizza({ slices, reduce, seed, onDrop }: PizzaOptions): Pizza {
  const rnd = seeded(seed);
  const group = new THREE.Group();
  const per = gamesPerTopping(slices);
  let a = 0;
  const cuts = slices.map((sl) => {
    const a0 = a;
    a += sl.arc;
    const left = sl.arc * (sl.sealed / Math.max(1, sl.sealed + sl.played));
    return { sl, a0, a1: a0 + left, end: a, color: sl.color };
  });
  const gone = cuts.filter((c) => c.end - c.a1 > 0.01).map((c): [number, number] => [c.a1, c.end]);

  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshLambertMaterial({ map: greasyPaper(gone, rnd) }));
  paper.rotation.x = -Math.PI / 2;
  paper.position.y = PAPER_Y;
  group.add(paper);

  const topM = new THREE.MeshLambertMaterial({ map: bakedTop(cuts.filter((c) => c.a1 > c.a0), rnd), side: THREE.DoubleSide });
  const cutM = new THREE.MeshLambertMaterial({ color: 0xd9ae68, side: THREE.DoubleSide });
  const toppingM = new THREE.MeshLambertMaterial({ vertexColors: true });

  // a hair between slices, so the cuts read
  const HAIR = 0.0012;
  const moving = cuts.map(({ sl, a0, a1, end, color }) => {
    const mid = a1 > a0 ? (a0 + a1) / 2 : (a0 + end) / 2;
    // it turns about a point two thirds of the way out, where you'd have hold of it
    const pivot = new THREE.Vector3(...polar(mid, PIE_R * 0.7, BASE_Y));
    const holder = new THREE.Group();
    holder.position.copy(pivot);
    const inner = new THREE.Group();
    inner.position.copy(pivot).negate();
    holder.add(inner);
    group.add(holder);
    if (a1 - a0 > 0.012) {
      const whole = a1 - a0 > Math.PI * 1.98;
      const gap = whole ? 0 : Math.min(0.008, (a1 - a0) * 0.1);
      const from = a0 + gap;
      const to = a1 - gap;
      const pie = new THREE.Mesh(mergeGeometries([crustGeo(from, to), cheeseGeo(from, to)])!, topM);
      inner.add(pie);
      if (!whole) inner.add(new THREE.Mesh(mergeGeometries([cutGeo(from, -1), cutGeo(to, 1)])!, cutM));
      inner.children.forEach((m) => m.position.set(Math.cos(mid) * HAIR, 0, -Math.sin(mid) * HAIR));
      const n = toppingCount(sl, per);
      const room = Math.sqrt((((a1 - a0) / 2) * CHEESE_R * CHEESE_R) / n);
      const size = Math.min(0.0125, room * 0.37);
      const one = toppingGeo(toppingFor(sl.genre).kind, color);
      const at = new THREE.Matrix4();
      const turn = new THREE.Quaternion();
      const all = toppingSpots(from, to, n, size, rnd).map(([ta, r]) => {
        const [x, , z] = polar(ta, r, 0);
        turn.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.22, rnd() * 6.28, (rnd() - 0.5) * 0.22));
        const s = size * (0.92 + rnd() * 0.16);
        return one.clone().applyMatrix4(at.compose(new THREE.Vector3(x, CHEESE_Y - 0.0002 + bubble(x, z), z), turn, new THREE.Vector3(s, s, s)));
      });
      inner.add(new THREE.Mesh(mergeGeometries(all)!, toppingM));
    }
    return { holder, inner, pivot, mid, a0, a1, axis: new THREE.Vector3(Math.sin(mid), 0, Math.cos(mid)), up: 0, t: -1, dropped: false };
  });

  // what's been eaten: the crusts, not quite where they were, and crumbs
  gone.forEach(([g0, g1]) => {
    const arc = g1 - g0;
    const i = cuts.findIndex((c) => c.end === g1);
    if (arc > 0.1) {
      const n = Math.max(1, Math.round(arc / 0.75));
      for (let k = 0; k < n; k++) {
        const each = arc / n;
        const len = Math.min(each * 0.72, 0.5);
        const c0 = g0 + each * k + (each - len) / 2;
        const rind = new THREE.Mesh(crustGeo(c0, c0 + len), topM);
        const ends = new THREE.Mesh(mergeGeometries([cutGeo(c0, -1), cutGeo(c0 + len, 1)].map((e) => stubOnly(e)))!, cutM);
        const m = c0 + len / 2;
        const at = new THREE.Vector3(...polar(m, PIE_R * 0.93, 0));
        const holder = new THREE.Group();
        const inner = new THREE.Group();
        inner.position.copy(at).negate();
        inner.add(rind, ends);
        holder.add(inner);
        holder.position.copy(at).add(new THREE.Vector3(...polar(m, -0.004 - rnd() * 0.016, -0.0005)));
        holder.rotation.y = (rnd() - 0.5) * 0.7 * Math.min(1, arc);
        group.add(holder);
        moving[i].inner.userData.crusts = [...(moving[i].inner.userData.crusts ?? []), holder];
      }
    }
  });
  const crumbs: Array<[number, number, number]> = [];
  gone.forEach(([g0, g1]) => {
    for (let i = 0; i < Math.round((g1 - g0) * 26); i++) crumbs.push([g0 + rnd() * (g1 - g0), 0.02 + Math.sqrt(rnd()) * (PIE_R - 0.03), 0.0008 + rnd() ** 2 * 0.0026]);
  });
  if (crumbs.length) {
    const bits = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), crumbs.length);
    const m = new THREE.Matrix4();
    const tints = [0xc58a42, 0xa0652c, 0xd9a95c, 0x7a4a20].map((c) => new THREE.Color(c));
    crumbs.forEach(([ca, r, s], i) => {
      const [x, , z] = polar(ca, r, 0);
      m.compose(new THREE.Vector3(x, PAPER_Y + s * 0.5, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6)), new THREE.Vector3(s, s * 0.7, s * (0.7 + rnd() * 0.6)));
      bits.setMatrixAt(i, m);
      bits.setColorAt(i, tints[i % 4]);
    });
    group.add(bits);
  }

  // the little plastic table that keeps the lid off the cheese
  const plastic = new THREE.MeshLambertMaterial({ color: 0xb9b6ac });
  const table = new THREE.Group();
  const tabletop = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0155, 0.0022, 20), plastic);
  tabletop.position.y = 0.0435;
  table.add(tabletop);
  [0.5, 2.6, 4.7].forEach((la) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0011, 0.028, 6), plastic);
    leg.position.set(Math.cos(la) * 0.0115, 0.029, Math.sin(la) * 0.0115);
    table.add(leg);
  });
  group.add(table);

  // strings of cheese, for whichever slice is in the air: from its cut edges to the slices either side
  const STRINGS = 7;
  const strandM = new THREE.MeshLambertMaterial({ color: 0xd9ac55 });
  const strandGeo = new THREE.CylinderGeometry(1, 1, 1, 5);
  const strands = Array.from({ length: STRINGS }, () => {
    const m = new THREE.Mesh(strandGeo, strandM);
    m.visible = false;
    group.add(m);
    return { m, from: new THREE.Vector3(), to: new THREE.Vector3(), snap: 0 };
  });
  let stringsOf = -1;
  const tie = (i: number) => {
    stringsOf = i;
    const s = moving[i];
    strands.forEach((st, k) => {
      const side = k % 2 ? s.a1 - 0.01 : s.a0 + 0.01;
      const r = 0.05 + (k / STRINGS) * (CHEESE_R - 0.065);
      st.from.set(...polar(side + (k % 2 ? 0.025 : -0.025), r, CHEESE_Y - 0.004));
      st.to.set(...polar(side, r, CHEESE_Y - 0.004));
      st.snap = 0.045 + rnd() * 0.06;
    });
  };
  const UP = new THREE.Vector3(0, 1, 0);
  const tip = new THREE.Vector3();
  const pull = new THREE.Vector3();
  const stretch = () => {
    const s = stringsOf >= 0 ? moving[stringsOf] : null;
    s?.holder.updateMatrix();
    strands.forEach((st) => {
      st.m.visible = false;
      if (!s || s.t < 0 || s.t > LETS_GO) return;
      tip.copy(st.to).sub(s.pivot).applyMatrix4(s.holder.matrix);
      pull.copy(tip).sub(st.from);
      const len = pull.length();
      if (len > st.snap) st.snap = -1; // it's gone, for this lift
      if (st.snap < 0 || len < 0.006) return;
      st.m.visible = true;
      const w = 0.0018 * Math.sqrt(0.012 / Math.max(0.012, len));
      st.m.scale.set(w, len, w);
      st.m.position.copy(st.from).add(tip).multiplyScalar(0.5);
      st.m.quaternion.setFromUnitVectors(UP, pull.normalize());
    });
  };

  // the dust that comes out when it's opened
  const MOTES = 60;
  const moteGeo = new THREE.BufferGeometry();
  const moteAt = new Float32Array(MOTES * 3);
  const moteV = Array.from({ length: MOTES }, () => [0, 0, 0]);
  moteGeo.setAttribute('position', new THREE.BufferAttribute(moteAt, 3));
  const moteM = new THREE.PointsMaterial({ color: 0xcfc4ae, size: 0.011, transparent: true, opacity: 0, depthWrite: false });
  const motes = new THREE.Points(moteGeo, moteM);
  motes.frustumCulled = false;
  motes.visible = false;
  group.add(motes);
  let puffT = -1;

  let pointed: number | null = null;
  const smooth = (k: number) => {
    const c = Math.max(0, Math.min(1, k));
    return c * c * (3 - 2 * c);
  };
  return {
    group,
    parts: moving.map((s) => [s.holder, ...((s.inner.userData.crusts as THREE.Object3D[] | undefined) ?? [])]),
    mids: moving.map((s) => new THREE.Vector3(...polar(s.mid, PIE_R * 0.6, CHEESE_Y + 0.004))),
    lift(i) {
      const s = moving[i];
      if (!s || s.t >= 0) return false;
      if (s.a1 - s.a0 <= 0.012) return true; // nothing left of it to pick up
      s.t = 0;
      s.dropped = false;
      tie(i);
      return true;
    },
    point(i) {
      pointed = i;
    },
    puff() {
      if (reduce) return;
      puffT = 0;
      for (let i = 0; i < MOTES; i++) {
        const pa = rnd() * 6.28;
        const r = Math.sqrt(rnd()) * 0.19;
        moteAt.set([Math.cos(pa) * r, 0.03, Math.sin(pa) * r], i * 3);
        moteV[i] = [Math.cos(pa) * (0.03 + rnd() * 0.09), 0.1 + rnd() * 0.2, Math.sin(pa) * (0.03 + rnd() * 0.09)];
      }
      motes.visible = true;
    },
    update(dt) {
      moving.forEach((s, i) => {
        const want = pointed === i && s.t < 0 ? 1 : 0;
        if (s.up !== want) s.up = want > s.up ? Math.min(1, s.up + dt * 7) : Math.max(0, s.up - dt * 7);
        let y = smooth(s.up) * 0.007;
        let tilt = 0;
        let out = smooth(s.up) * 0.003;
        if (s.t >= 0) {
          s.t += dt;
          // up slowly while the cheese holds, a wobble, then it slips
          const rise = smooth(s.t / 0.95);
          const fall = s.t > LETS_GO ? Math.min(1, ((s.t - LETS_GO) / 0.17) ** 2) : 0;
          const k = rise * (1 - fall);
          const sway = reduce ? 0 : Math.sin(s.t * 6.5) * 0.035 * rise * (1 - fall);
          y = Math.max(y, k * 0.085);
          out = k * 0.03;
          tilt = k * 0.3 + sway;
          if (fall >= 1) {
            if (!s.dropped) {
              s.dropped = true;
              onDrop?.();
            }
            const b = s.t - LETS_GO - 0.17;
            y = reduce ? 0 : Math.abs(Math.sin(b * 16)) * 0.004 * Math.max(0, 1 - b / 0.28);
          }
          if (s.t >= LIFT) s.t = -1;
        }
        s.holder.position.copy(s.pivot);
        s.holder.position.x += Math.cos(s.mid) * out;
        s.holder.position.z -= Math.sin(s.mid) * out;
        s.holder.position.y += y;
        // the tip droops
        s.holder.quaternion.setFromAxisAngle(s.axis, tilt);
      });
      stretch();
      if (puffT >= 0) {
        puffT += dt;
        for (let i = 0; i < MOTES; i++) {
          const drag = Math.exp(-puffT * 1.6);
          moteAt[i * 3] += moteV[i][0] * drag * dt;
          moteAt[i * 3 + 1] += moteV[i][1] * drag * dt;
          moteAt[i * 3 + 2] += moteV[i][2] * drag * dt;
        }
        moteGeo.attributes.position.needsUpdate = true;
        moteM.opacity = 0.75 * Math.min(1, puffT * 8) * Math.max(0, 1 - puffT / 2.6);
        if (puffT > 2.6) {
          puffT = -1;
          motes.visible = false;
        }
      }
    },
  };
}

/** Just the crust's end from a cut face (an eaten slice's crust has no cheese side left). */
function stubOnly(g: THREE.BufferGeometry) {
  const flat = g.toNonIndexed();
  const p = flat.attributes.position;
  const keep: number[] = [];
  for (let i = 0; i < p.count; i += 3) if ([0, 1, 2].every((k) => Math.hypot(p.getX(i + k), p.getZ(i + k)) > CHEESE_R - 0.006)) keep.push(i, i + 1, i + 2);
  const out = new THREE.BufferGeometry();
  (['position', 'normal', 'uv'] as const).forEach((name) => {
    const src = flat.attributes[name];
    out.setAttribute(name, new THREE.Float32BufferAttribute(keep.flatMap((i) => Array.from({ length: src.itemSize }, (_, k) => src.getComponent(i, k))), src.itemSize));
  });
  return out;
}
