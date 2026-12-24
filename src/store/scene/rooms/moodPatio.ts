import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import type { RoomKit } from './kit';

/**
 * The patio outside the 70s room's picture windows (Sam, 2026-12-23: "it looks like a sheer cliff if you get close to
 * the window"): a paved terrace as deep as the pool, a planter wall along the drop, a fire bowl with low sofas round it,
 * two chaises by the water, a breeze-block screen, string lights out from the roof. The furniture is upholstered as
 * finely as the room's own (Sam, 2026-12-23): piped and buttoned cushions, slatted walnut, Sam's armchair and monstera.
 *
 * The paving and the pool are drawn on the glass (cityView.ts); these are real things standing on them, past it. The
 * glass is drawn first and leaves no depth behind, so whatever stands out there shows through it. No light of the room's
 * reaches them: the low sun, the windows' glow and the fire are painted into their colors once.
 *
 * Looking out, left is +x. `out` is meters past the glass.
 */
export const PATIO = {
  /** Where the paving runs, on the pool's left, and how far out. */
  x0: 1.75,
  x1: 12.4,
  out: 5.5,
  fire: [7.3, 2.95] as [number, number],
  /** The striped rug under the seats: half its width and depth, centered on the fire. */
  rug: [2.55, 1.5] as [number, number],
};

/** The pool: its edges in x, and how far out it runs. The low wall round it stands from there to the terrace's edge. */
export const POOL = { x0: -10.5, x1: 1.5, near: 1.15, far: 5.2, wall: 0.5 };

/** What stands on the paving, for its shadow there: x, out, half-width, half-depth. */
export const PATIO_SHADE: Array<[number, number, number, number]> = [
  [2.65, 2.75, 0.55, 1.2],
  [3.95, 2.75, 0.55, 1.2],
  [3.3, 2.2, 0.32, 0.32],
  [5.4, 2.95, 0.7, 1.3],
  [9.2, 2.95, 0.7, 1.3],
  [7.3, 2.95, 0.85, 0.85],
  [8.25, 4.28, 0.5, 0.5],
  [10.9, 0.75, 0.5, 0.5],
  [10.75, 4.2, 0.55, 0.5],
  [7.1, 5.05, 6.2, 0.45],
];

const CAP = 0xf0dcc0;
const WALNUT = 0x7a4826;
const SUN = new THREE.Vector3(-0.68, 0.3, 0.72).normalize();
const [n, p, to, lit] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
const FIRE = new THREE.Vector3(PATIO.fire[0], 0.6, PATIO.fire[1]);

/** The evening light on a point of the terrace (`n` and `p`, its normal and place), over its own color. */
const inLight = (base: THREE.Color, glow = 0) => {
  const sun = Math.max(0, n.dot(SUN));
  const room = (Math.max(0, -n.z) * 0.75 + Math.max(0, n.y) * 0.25) * Math.exp(-Math.max(0, p.z) / 4.5);
  to.subVectors(FIRE, p);
  const far = to.length();
  const fire = (Math.max(0, n.dot(to.divideScalar(far || 1))) * 1.5) / (1 + far * far * 0.9);
  const up = 0.5 + n.y * 0.5;
  // (a little darker right down by the paving)
  const low = 0.72 + 0.28 * Math.min(1, Math.max(0, p.y) / 0.3);
  return lit.setRGB(
    base.r * (low * (0.3 + 0.14 * up + 0.95 * sun + 0.7 * room + 1.5 * fire) + glow),
    base.g * (low * (0.23 + 0.12 * up + 0.52 * sun + 0.46 * room + 0.75 * fire) + glow),
    base.b * (low * (0.27 + 0.2 * up + 0.3 * sun + 0.3 * room + 0.28 * fire) + glow),
  );
};

/** What things are made of: small pale pictures that repeat, colored by the shape they're on. `size` is one repeat, in meters. */
type Stuff = 'plain' | 'weave' | 'wood' | 'stone' | 'tile';
const STUFF: Record<Exclude<Stuff, 'plain'>, { size: [number, number]; draw: (g: CanvasRenderingContext2D, r: () => number) => void }> = {
  // a thick basket weave
  weave: {
    size: [0.16, 0.16],
    draw: (g, r) => {
      px(g, '#c9c4be', 0, 0, 64, 64);
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          const v = 226 + Math.floor(r() * 29);
          g.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
          if ((x + y) % 2) g.fillRect(x * 4, y * 4 + 0.5, 4, 3);
          else g.fillRect(x * 4 + 0.5, y * 4, 3, 4);
        }
    },
  },
  // oiled walnut, its grain running along u
  wood: {
    size: [1.1, 0.22],
    draw: (g, r) => {
      px(g, '#dcd2c8', 0, 0, 64, 64);
      for (let i = 0; i < 46; i++) {
        const y = r() * 64;
        const v = 150 + Math.floor(r() * 105);
        g.fillStyle = `rgba(${v},${v - 8},${v - 18},0.55)`;
        for (let x = 0; x < 64; x++) g.fillRect(x, y + Math.sin((x / 64) * 6.283 + i) * 1.6, 1, r() < 0.8 ? 1 : 2);
      }
    },
  },
  // stucco and cast concrete: a fine speckle
  stone: {
    size: [0.6, 0.6],
    draw: (g, r) => {
      px(g, '#ece6e0', 0, 0, 64, 64);
      for (let i = 0; i < 900; i++) px(g, ['#fffaf2', '#d6ccc4', '#c4b8b0', '#f6eee6'][Math.floor(r() * 4)], Math.floor(r() * 64), Math.floor(r() * 64), 1 + Math.floor(r() * 2), 1);
    },
  },
  // the pool's little glass tiles
  tile: {
    size: [0.32, 0.32],
    draw: (g, r) => {
      px(g, '#e8f0ea', 0, 0, 64, 64);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) px(g, ['#2a9a9c', '#3fb4b0', '#1f7f8c', '#62c8bc', '#2a9a9c'][Math.floor(r() * 5)], x * 8, y * 8, 7, 7);
    },
  },
};

/** A stuffed cushion: rounded all the way round, crowned in the middle, pulled in where its buttons are ([x, z] from the middle). */
const cushion = (w: number, h: number, d: number, { puff = 0.03, round = 0.055, pinch = 0, buttons = [] as Array<[number, number]> } = {}) => {
  const geo = new THREE.BoxGeometry(w, h, d, Math.max(6, Math.round(w / 0.075)), 4, Math.max(6, Math.round(d / 0.075)));
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  const g = mergeVertices(geo);
  const at = g.attributes.position;
  const R = Math.min(round, h / 2 - 0.004);
  const core = new THREE.Vector3(w / 2 - R, h / 2 - R, d / 2 - R);
  const [v, inner] = [new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    const [u, t] = [(2 * v.x) / w, (2 * v.z) / d];
    const side = Math.sign(v.y);
    inner.copy(v).clamp(core.clone().negate(), core);
    v.sub(inner);
    if (v.lengthSq() > 0) v.setLength(R);
    v.add(inner);
    const crown = Math.cos((u * Math.PI) / 2) * Math.cos((t * Math.PI) / 2);
    v.y += side * puff * Math.sqrt(Math.max(0, crown));
    // a pillow is thin at its edges, and its corners stick out
    v.y *= 1 - pinch * Math.pow(Math.max(Math.abs(u), Math.abs(t)), 3);
    v.x *= 1 - pinch * 0.12 * (1 - t * t);
    v.z *= 1 - pinch * 0.12 * (1 - u * u);
    buttons.forEach(([bx, bz]) => (v.y -= side * Math.min(0.035, h * 0.2) * Math.exp(-((v.x - bx) ** 2 + (v.z - bz) ** 2) / 0.0055)));
    at.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
};

/** The piping sewn round a cushion's edge, `h` above its middle. */
const piping = (w: number, d: number, h: number, round = 0.055) => {
  const [a, b] = [w / 2 - round * 0.3, d / 2 - round * 0.3];
  const pts: THREE.Vector3[] = [];
  ([[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const).forEach(([sx, sz, q]) => {
    for (let k = 0; k <= 3; k++) {
      const th = (q + k / 3) * (Math.PI / 2);
      pts.push(new THREE.Vector3(sx * (a - round) + Math.cos(th) * round, h, sz * (b - round) + Math.sin(th) * round));
    }
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), 36, 0.008, 3, true);
};

/** A pillow's seam: its sides drawn in, its corners out. */
const hem = (s: number) =>
  [0, 1, 2, 3].flatMap((q) =>
    [-0.97, -0.6, 0, 0.6].map((u) => {
      const [a, b] = [(u * s) / 2, (s / 2) * (0.99 - 0.0864 * (1 - u * u))];
      return new THREE.Vector3(...([[a, 0, -b], [b, 0, a], [-a, 0, b], [-b, 0, -a]] as const)[q]);
    }),
  );

/** A turned leg, thinner at the foot, its top at y = 0. */
const leg = (h: number, r0 = 0.026) => new THREE.CylinderGeometry(r0, r0 * 0.55, h, 9).translate(0, -h / 2, 0);

/** A cactus stem, standing on y = 0: ribs all the way up, over a round top. */
const ribbed = (rad: number, h: number, ribs: number) => {
  const [seg, rows] = [ribs * 4, 12];
  const geo = new THREE.SphereGeometry(1, seg, rows);
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  const g = mergeVertices(geo);
  const at = g.attributes.position;
  const cap = Math.min(rad, h / 2);
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const k = rad * (0.9 + 0.1 * Math.cos(Math.atan2(z, x) * ribs));
    at.setXYZ(i, x * k, cap + y * cap + (y >= -1e-6 ? h - cap * 2 : 0), z * k);
  }
  g.computeVertexNormals();
  return g;
};

const lathe = (pts: Array<[number, number]>, seg = 28) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

/** Built in steps (`yield` between them), as the room is. */
export function* moodPatio(kit: RoomKit, Z: number, y: number, roofY: number): Generator<void> {
  const { add, group, roomTicks, room, dress } = kit;
  const r = seeded(77);
  const g = group(0, y, Z, 0);
  const parts: Record<Stuff, THREE.BufferGeometry[]> = { plain: [], weave: [], wood: [], stone: [], tile: [] };
  type Turn = [number, number, number];
  /** Where whatever `put` is given stands, when it's part of something turned. */
  let base = new THREE.Matrix4();
  const at = (x: number, h: number, out: number, turn: Turn, draw: () => void) => {
    const was = base;
    base = was.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn, 'YXZ')).setPosition(x, h, out));
    draw();
    base = was;
  };
  /** A shape in the patio's own frame, lit where it stands. Shapes that share their corners are shaded smooth. */
  const put = (geo: THREE.BufferGeometry, hex: number, x: number, h: number, out: number, stuff: Stuff = 'plain', turn: Turn = [0, 0, 0], glow = 0, soft = false) => {
    const f = geo.index ? geo.toNonIndexed() : geo;
    if (!soft || !f.attributes.normal) f.computeVertexNormals();
    // its picture, laid on from whichever side each face looks to, along its longest way
    if (stuff !== 'plain') {
      f.computeBoundingBox();
      const size = f.boundingBox!.getSize(new THREE.Vector3()).toArray();
      const long = size.indexOf(Math.max(...size));
      const { position, normal } = f.attributes;
      const uv = new Float32Array(position.count * 2);
      const [su, sv] = STUFF[stuff].size;
      const off = r();
      for (let i = 0; i < position.count; i += 3) {
        const face = [0, 1, 2].map((k) => Math.abs(normal.getComponent(i, k) + normal.getComponent(i + 1, k) + normal.getComponent(i + 2, k)));
        const axis = face.indexOf(Math.max(...face));
        const rest = [0, 1, 2].filter((k) => k !== axis);
        if (rest[1] === long) rest.reverse();
        for (let j = i; j < i + 3; j++) uv.set([position.getComponent(j, rest[0]) / su + off, position.getComponent(j, rest[1]) / sv + off], j * 2);
      }
      f.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    } else f.deleteAttribute('uv');
    f.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn, 'YXZ')).setPosition(x, h, out).premultiply(base));
    const { position, normal } = f.attributes;
    const tone = new THREE.Color(hex);
    const color = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      n.fromBufferAttribute(normal, i);
      p.fromBufferAttribute(position, i);
      inLight(tone, glow).toArray(color, i * 3);
    }
    f.deleteAttribute('normal');
    f.setAttribute('color', new THREE.BufferAttribute(color, 3));
    parts[stuff].push(f);
  };
  const smooth = (geo: THREE.BufferGeometry, hex: number, x: number, h: number, out: number, stuff: Stuff = 'plain', turn?: Turn, glow = 0) => put(geo, hex, x, h, out, stuff, turn, glow, true);
  const box = (w: number, h: number, d: number, hex: number, x: number, up: number, out: number, stuff: Stuff = 'plain', turn?: Turn) => put(new THREE.BoxGeometry(w, h, d), hex, x, up, out, stuff, turn);
  /** One of Sam's models, standing in the terrace's light instead of the room's. */
  const sams = (file: string, size: [number, number, number], x: number, out: number, ry: number) =>
    dress(file, g, size, [x, 0, out], ry, [], {
      uniform: true,
      onModel: (m) => {
        g.updateWorldMatrix(true, false);
        m.updateMatrixWorld(true);
        const here = new THREE.Matrix4().copy(g.matrixWorld).invert();
        m.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const geo = mesh.geometry.clone();
          const seat = new THREE.Matrix4().multiplyMatrices(here, mesh.matrixWorld);
          const turn = new THREE.Matrix3().getNormalMatrix(seat);
          if (!geo.attributes.normal) geo.computeVertexNormals();
          const { position, normal } = geo.attributes;
          const color = new Float32Array(position.count * 3);
          const white = new THREE.Color(1.15, 1.15, 1.15);
          for (let i = 0; i < position.count; i++) {
            n.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
            p.fromBufferAttribute(position, i).applyMatrix4(seat);
            inLight(white).toArray(color, i * 3);
          }
          geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
          mesh.geometry = geo;
          const was = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshLambertMaterial;
          mesh.material = new THREE.MeshBasicMaterial({ map: was.map, vertexColors: true, fog: false, side: was.side, alphaTest: was.alphaTest });
        });
      },
    });

  // ---- the planter wall along the drop, pale stucco with a cap, planted end to end
  const { x0, x1, out: edge } = PATIO;
  const mid = (x0 + x1) / 2;
  box(x1 - x0, 0.5, 0.62, 0xd9bfa2, mid, 0.25, edge - 0.31, 'stone');
  box(x1 - x0 + 0.06, 0.06, 0.12, CAP, mid, 0.53, edge - 0.6, 'stone');
  box(x1 - x0 + 0.06, 0.06, 0.12, CAP, mid, 0.53, edge - 0.04, 'stone');
  box(0.12, 0.06, 0.5, CAP, x0 + 0.03, 0.53, edge - 0.31, 'stone');
  box(x1 - x0 - 0.1, 0.02, 0.5, 0x3a261c, mid, 0.5, edge - 0.31);
  /** An agave: a rosette of long blades, the outer ones leaning right out. */
  const agave = (x: number, h: number, out: number, s: number, hex: number) => {
    const k = 17;
    for (let i = 0; i < k; i++) {
      const lean = 0.25 + (1 - i / k) * 0.95;
      const blade = new THREE.ConeGeometry(0.085 * s, s * (0.75 + r() * 0.3), 4).scale(1, 1, 0.35);
      blade.translate(0, s * 0.42, 0);
      put(blade, i % 3 ? hex : 0x9fb58c, x, h, out, 'plain', [lean, i * 2.4, 0]);
    }
  };
  /** Mexican feather grass, catching the sun. */
  const tuft = (x: number, h: number, out: number, s: number) => {
    for (let i = 0; i < 16; i++) {
      const blade = new THREE.ConeGeometry(0.016, s * (0.7 + r() * 0.5), 3).translate(0, s * 0.45, 0);
      put(blade, i % 2 ? 0xd2b06a : 0xa88a4e, x + (r() - 0.5) * 0.12, h, out + (r() - 0.5) * 0.12, 'plain', [(r() - 0.4) * 0.9, r() * 6.3, 0]);
    }
  };
  /** A golden barrel cactus. */
  const barrel = (x: number, h: number, out: number, s: number) => put(ribbed(s, s * 1.8, 13), 0x7f9f44, x, h, out);
  for (let x = x0 + 0.45, i = 0; x < x1 - 0.3; x += 0.62 + r() * 0.16, i++) {
    const out = edge - 0.31 + (r() - 0.5) * 0.1;
    if (i % 4 === 0) agave(x, 0.5, out, 0.85 + r() * 0.25, 0x5f8a78);
    else if (i % 4 === 2) {
      barrel(x, 0.5, out, 0.15 + r() * 0.05);
      tuft(x + 0.28, 0.5, out, 0.5);
    } else tuft(x, 0.5, out, 0.62 + r() * 0.25);
  }

  yield;
  // ---- the breeze-block screen at the far left end, a ring in every block
  {
    const S = 0.44;
    const x = 11.55;
    for (let k = 0; k < 11; k++)
      for (let j = 0; j < 5; j++) {
        const [h, out] = [S * (j + 0.5), 0.25 + S * (k + 0.5)];
        box(0.14, S, 0.035, 0xe6cfb0, x, h, out - S / 2);
        box(0.14, 0.035, S, 0xe6cfb0, x, h + S / 2, out);
        put(new THREE.TorusGeometry(S * 0.33, 0.035, 4, 10), 0xe6cfb0, x, h, out, 'plain', [0, Math.PI / 2, 0]);
      }
    box(0.2, 0.07, S * 11 + 0.1, 0xf0dcc0, x, S * 5 + 0.05, 0.25 + S * 5.5);
  }

  yield;
  // ---- the pool's edge, matching the planter wall it carries on from (Sam): stucco with the same cap, little tiles
  // down to the water, and pale coping round the two sides you can walk up to
  {
    const { x0: a, x1: b, near, far, wall } = POOL;
    const [w, m, thick] = [b - a + 0.25, (a + b) / 2, edge - far];
    box(w, wall, thick, 0xd9bfa2, m, wall / 2, edge - thick / 2, 'stone');
    box(w + 0.3, 0.06, thick + 0.08, CAP, m - 0.1, wall + 0.03, edge - thick / 2, 'stone');
    box(w, 0.2, 0.02, 0xffffff, m, 0.1, far - 0.01, 'tile');
    box(0.3, wall, edge - near + 0.2, 0xd9bfa2, a - 0.15, wall / 2, (edge + near) / 2 - 0.1, 'stone');
    box(0.38, 0.06, edge - near + 0.24, CAP, a - 0.15, wall + 0.03, (edge + near) / 2 - 0.1, 'stone');
    box(0.02, 0.2, far - near, 0xffffff, a + 0.01, 0.1, (far + near) / 2, 'tile');
    const stones = Math.round((b - a) / 0.8);
    for (let k = 0; k < stones; k++) box((b - a) / stones - 0.012, 0.05, 0.27, k % 3 ? CAP : 0xe6d0b2, a + ((k + 0.5) * (b - a)) / stones, 0.025, near - 0.1, 'stone');
    const down = Math.round((far - near) / 0.8);
    for (let k = 0; k < down; k++) box(0.27, 0.05, (far - near) / down - 0.012, k % 3 ? CAP : 0xe6d0b2, b + 0.1, 0.025, near + ((k + 0.5) * (far - near)) / down + 0.04, 'stone');
    box(0.225, 0.05, 0.27, CAP, b + 0.1225, 0.025, near - 0.1, 'stone');
  }

  yield;
  // ---- the fire bowl: a wide cast dish on a foot, lava rock heaped in it
  const [fx, fz] = PATIO.fire;
  smooth(lathe([[0.4, 0], [0.42, 0.03], [0.34, 0.1], [0.33, 0.15], [0.42, 0.2], [0.6, 0.27], [0.74, 0.38], [0.77, 0.44], [0.74, 0.47], [0.69, 0.45], [0.62, 0.38], [0, 0.36]], 36), 0xb59a82, fx, 0, fz, 'stone');
  for (let i = 0; i < 46; i++) {
    const a = i * 2.4;
    const d = 0.088 * Math.sqrt(i);
    put(new THREE.IcosahedronGeometry(0.05 + r() * 0.035, 0).scale(1, 0.75, 1), i % 4 ? 0x4a3a36 : 0xb04a1c, fx + Math.cos(a) * d, 0.41 + 0.05 * (1 - d / 0.6), fz + Math.sin(a) * d, 'plain', [r() * 3, r() * 3, 0], i % 4 ? 0.04 * (1 - d) : 0.7);
  }

  // ---- two low sofas facing each other over it: a slatted walnut frame, piped cushions with buttons, pillows, a throw
  const L = 2.3;
  function* sofa(x: number, face: 1 | -1, hex: number, pipe: number, pillows: [number, number]): Generator<void> {
    const D = 0.86;
    const W = (L - 0.14) / 2;
    // (built facing +z, along x)
    const facing = (draw: () => void) => at(x, 0, fz, [0, (face * Math.PI) / 2, 0], draw);
    facing(() => {
      [-1, 1].forEach((s) => {
        box(L, 0.075, 0.045, WALNUT, 0, 0.235, s * (D / 2 - 0.022), 'wood');
        box(0.045, 0.075, D - 0.08, WALNUT, s * (L / 2 - 0.022), 0.235, 0, 'wood');
        [-1, 1].forEach((q) => {
          smooth(leg(0.2), 0x5a3218, s * (L / 2 - 0.13), 0.2, q * (D / 2 - 0.12), 'wood', [q * -0.2, 0, s * 0.2]);
          put(new THREE.CylinderGeometry(0.0155, 0.0155, 0.02, 8), 0xd8a848, s * (L / 2 - 0.09), 0.012, q * (D / 2 - 0.08));
        });
        // the arms: a post at each end under a rounded rail
        box(0.045, 0.34, 0.05, WALNUT, s * (L / 2 - 0.03), 0.42, D / 2 - 0.09, 'wood');
        box(0.045, 0.46, 0.05, WALNUT, s * (L / 2 - 0.03), 0.48, -D / 2 + 0.09, 'wood', [-0.12, 0, 0]);
        smooth(cushion(0.085, 0.04, D - 0.02, { puff: 0.004, round: 0.018 }), WALNUT, s * (L / 2 - 0.03), 0.6, 0.01, 'wood');
      });
      for (let k = 0; k < 8; k++) box(L - 0.1, 0.02, 0.065, 0x6b3f22, 0, 0.262, -D / 2 + 0.1 + k * 0.095, 'wood');
      // the back's rails and slats, leaning
      at(0, 0.28, -D / 2 + 0.06, [-0.2, 0, 0], () => {
        box(L - 0.12, 0.06, 0.035, WALNUT, 0, 0.5, -0.02, 'wood');
        for (let k = 0; k < 15; k++) box(0.032, 0.48, 0.018, 0x6b3f22, -L / 2 + 0.14 + (k * (L - 0.28)) / 14, 0.24, -0.02, 'wood');
      });
    });
    for (const s of [-1, 1]) {
      yield;
      facing(() => {
        const cx = s * (W / 2 + 0.003);
        smooth(cushion(W, 0.17, 0.76, { puff: 0.03, buttons: [[-W / 4, -0.1], [W / 4, -0.1], [-W / 4, 0.17], [W / 4, 0.17]] }), hex, cx, 0.36, 0.035, 'weave');
        [-0.075, 0.075].forEach((h) => smooth(piping(W, 0.76, h), pipe, cx, 0.36, 0.035));
        ([[-W / 4, -0.1], [W / 4, -0.1], [-W / 4, 0.17], [W / 4, 0.17]] as const).forEach(([bx, bz]) => smooth(new THREE.SphereGeometry(0.017, 8, 5), pipe, cx + bx, 0.452, 0.035 + bz));
        at(cx, 0.68, -0.27, [Math.PI / 2 - 0.2, 0, 0], () => {
          smooth(cushion(W, 0.16, 0.48, { puff: 0.045, buttons: [[-W / 4, 0], [W / 4, 0]] }), hex, 0, 0, 0, 'weave');
          [-0.07, 0.07].forEach((h) => smooth(piping(W, 0.48, h), pipe, 0, h, 0));
          [-1, 1].forEach((q) => smooth(new THREE.SphereGeometry(0.017, 8, 5), pipe, (q * W) / 4, 0.087, 0));
        });
      });
    }
    yield;
    facing(() => {
      // two pillows, corners out, one leaning on the other
      const pillow = (px0: number, hex2: number, edge2: number, lean: number, z: number, s = 0.44) =>
        at(px0, 0.65, z, [Math.PI / 2 - 0.35, 0, 0], () => {
          smooth(cushion(s, 0.15, s, { puff: 0.03, round: 0.03, pinch: 0.72 }), hex2, 0, 0, 0, 'weave', [0, lean, 0]);
          smooth(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hem(s), true, 'catmullrom', 0.2), 40, 0.009, 4, true), edge2, 0, 0, 0, 'plain', [0, lean, 0]);
        });
      pillow(-L / 2 + 0.34, pillows[0], CAP, 0.12, -0.1);
      pillow(-L / 2 + 0.68, pillows[1], pillows[0], -0.2, -0.05, 0.38);
      // a striped throw over the back and down across the seat, with a fringe
      const run: Array<[number, number]> = [[0.45, -0.5], [0.72, -0.475], [0.93, -0.42], [0.965, -0.36], [0.94, -0.29], [0.78, -0.17], [0.6, -0.105], [0.475, -0.04], [0.468, 0.14], [0.462, 0.3], [0.44, 0.41], [0.36, 0.445], [0.28, 0.45]];
      const TW = 0.56;
      const HUES = [pillows[0], CAP, 0x2f8a86, CAP, pillows[1], 0x6b2f1a, CAP, 0x2f8a86];
      for (let k = 0; k < 8; k++) {
        const pos: number[] = [];
        const [xa, xb] = [0.5 + (k * TW) / 8, 0.5 + ((k + 1) * TW) / 8];
        for (let i = 0; i < run.length - 1; i++) {
          const [[h0, z0], [h1, z1]] = [run[i], run[i + 1]];
          pos.push(xa, h0, z0, xa, h1, z1, xb, h1, z1, xa, h0, z0, xb, h1, z1, xb, h0, z0);
        }
        const q = new THREE.BufferGeometry();
        q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        put(q, HUES[k], 0, 0, 0, 'weave');
        [0.2, 0.7].forEach((u) => put(new THREE.ConeGeometry(0.012, 0.1, 4), CAP, xa + (u * TW) / 8, 0.235, 0.451));
      }
    });
  }
  yield* sofa(5.4, 1, 0xd06a2c, 0x7a2e12, [0xe0a83a, 0x2f8a86]);
  yield;
  yield* sofa(9.2, -1, 0xe0a03a, 0x8a4a14, [0xb4502a, 0x5f7a3a]);
  // Sam's orange armchair at the corner between them, turned to the fire
  sams('70s-sidechair', [0.8, 0.84, 0.92], fx + 0.95, 4.28, -2.5);

  yield;
  // ---- two chaises by the pool with their heads up, looking at the view: teak rails and slats, channeled cushions
  for (const [i, x] of [2.65, 3.95].entries()) {
    yield;
    const hex = i ? 0xf4e2bc : 0xe9c98c;
    const pipe = i ? 0x2f8a86 : 0xc9622a;
    const TEAK = 0x94602f;
    // (from the head, by the glass, to the foot)
    at(x, 0, 2.75, [0, 0, 0], () => {
      [-1, 1].forEach((s) => {
        box(0.045, 0.07, 1.98, TEAK, s * 0.33, 0.275, 0.05, 'wood');
        smooth(leg(0.27, 0.03), TEAK, s * 0.33, 0.27, 0.88, 'wood', [-0.12, 0, 0]);
        // wheels at the head
        put(new THREE.CylinderGeometry(0.11, 0.11, 0.035, 18), 0x6b3f22, s * 0.385, 0.11, -0.72, 'wood', [0, 0, Math.PI / 2]);
        put(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 10), 0xd8a848, s * 0.385, 0.11, -0.72, 'plain', [0, 0, Math.PI / 2]);
        box(0.045, 0.2, 0.06, TEAK, s * 0.33, 0.18, -0.72, 'wood');
      });
      put(new THREE.CylinderGeometry(0.014, 0.014, 0.78, 8), 0x4a2a16, 0, 0.11, -0.72, 'plain', [0, 0, Math.PI / 2]);
      for (let k = 0; k < 13; k++) box(0.62, 0.02, 0.07, TEAK, 0, 0.3, 1.0 - k * 0.106, 'wood');
      // the cushion, sewn in rolls across
      for (let k = 0; k < 6; k++) smooth(cushion(0.61, 0.1, 0.222, { puff: 0.02, round: 0.045 }), hex, 0, 0.365, 0.92 - k * 0.216, 'weave');
      [-1, 1].forEach((s) => put(new THREE.CylinderGeometry(0.008, 0.008, 1.3, 5), pipe, s * 0.306, 0.366, 0.38, 'plain', [Math.PI / 2, 0, 0]));
      at(0, 0.3, -0.29, [0.72, 0, 0], () => {
        [-1, 1].forEach((s) => box(0.04, 0.045, 0.86, TEAK, s * 0.29, 0.0, -0.42, 'wood'));
        for (let k = 0; k < 7; k++) box(0.6, 0.02, 0.07, TEAK, 0, 0.02, -0.08 - k * 0.118, 'wood');
        for (let k = 0; k < 4; k++) smooth(cushion(0.61, 0.1, 0.217, { puff: 0.02, round: 0.045 }), hex, 0, 0.085, -0.1 - k * 0.211, 'weave');
        [-1, 1].forEach((s) => put(new THREE.CylinderGeometry(0.008, 0.008, 0.84, 5), pipe, s * 0.306, 0.086, -0.42, 'plain', [Math.PI / 2, 0, 0]));
        // a round head roll, held on with two straps
        smooth(new THREE.CapsuleGeometry(0.068, 0.4, 5, 16).rotateZ(Math.PI / 2), pipe, 0, 0.18, -0.68, 'weave');
        [-1, 1].forEach((s) => put(new THREE.TorusGeometry(0.07, 0.008, 4, 16), CAP, s * 0.14, 0.18, -0.68, 'plain', [0, Math.PI / 2, 0]));
      });
      // the prop that holds the head up
      [-1, 1].forEach((s) => box(0.028, 0.4, 0.028, TEAK, s * 0.27, 0.46, -0.77, 'wood', [-0.35, 0, 0]));
      if (i) {
        // a beach towel left over the foot, hanging down both sides
        for (let k = 0; k < 9; k++) {
          const c = [0x2f8a86, 0xf4ead2, 0xe0862c, 0xf4ead2][k % 4];
          box(0.66, 0.012, 0.06, c, 0, 0.436, 0.36 + k * 0.06, 'weave');
          [-1, 1].forEach((s) => box(0.012, 0.2 + 0.012 * (k % 3), 0.06, c, s * 0.328, 0.34, 0.36 + k * 0.06, 'weave'));
        }
      } else {
        // sandals kicked off beside the other
        [0, 1].forEach((s) =>
          at(0.5 + s * 0.13, 0, 0.55 - s * 0.05, [0, 0.25 - s * 0.7, 0], () => {
            smooth(cushion(0.09, 0.024, 0.25, { puff: 0.002, round: 0.011 }), 0xb4502a, 0, 0.014, 0);
            [-1, 1].forEach((q) => put(new THREE.CylinderGeometry(0.006, 0.006, 0.1, 5), CAP, q * 0.02, 0.042, 0.03, 'plain', [0.9, q * 0.45, 0]));
          }),
        );
      }
    });
  }

  // a glazed garden stool between them, with a tray of juice, somebody's sunglasses and a paperback on it
  smooth(lathe([[0.17, 0], [0.18, 0.02], [0.225, 0.1], [0.24, 0.2], [0.225, 0.31], [0.18, 0.39], [0.185, 0.41], [0.17, 0.425], [0, 0.43]], 24), 0xc9622a, 3.3, 0, 2.2);
  [0.055, 0.345].forEach((h) => smooth(new THREE.TorusGeometry(h < 0.2 ? 0.206 : 0.213, 0.011, 5, 26), 0xf0a24a, 3.3, h, 2.2, 'plain', [Math.PI / 2, 0, 0]));
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    put(new THREE.TorusGeometry(0.042, 0.009, 4, 14), 0x7a2e12, 3.3 + Math.sin(a) * 0.238, 0.2, 2.2 + Math.cos(a) * 0.238, 'plain', [0, a, 0]);
  }
  smooth(lathe([[0, 0], [0.19, 0], [0.205, 0.022], [0.197, 0.022], [0.185, 0.008], [0, 0.008]], 24), 0xd8a848, 3.3, 0.432, 2.2);
  ([[3.37, 2.25, 0xffa23a], [3.27, 2.31, 0xff7a4a]] as const).forEach(([x, z, hex], i) => {
    smooth(lathe([[0, 0], [0.028, 0], [0.036, 0.13], [0.034, 0.13], [0, 0.115]], 12), hex, x, 0.442, z, 'plain', undefined, 0.4);
    smooth(lathe([[0.034, 0.112], [0.0375, 0.15], [0.034, 0.15]], 12), 0xe8f0ee, x, 0.442, z, 'plain', undefined, 0.15);
    put(new THREE.CylinderGeometry(0.004, 0.004, 0.17, 5), i ? 0xf4ead2 : 0x2f8a86, x + 0.012, 0.54, z, 'plain', [0, 0, -0.28]);
    put(new THREE.CylinderGeometry(0.026, 0.026, 0.007, 14), 0xffc04a, x - 0.032, 0.592, z, 'plain', [Math.PI / 2, 0.5, 0], 0.2);
    put(new THREE.CylinderGeometry(0.02, 0.02, 0.009, 14), 0xffe08a, x - 0.032, 0.592, z, 'plain', [Math.PI / 2, 0.5, 0], 0.25);
  });
  at(3.24, 0.444, 2.13, [0, 0.5, 0], () => {
    box(0.105, 0.018, 0.16, 0x2f6a7a, 0, 0.012, 0);
    box(0.1, 0.014, 0.156, 0xf0e4c8, 0.004, 0.012, 0.001);
    box(0.07, 0.003, 0.05, 0xf0a24a, 0, 0.022, -0.02);
    box(0.07, 0.003, 0.012, 0xf4ead2, 0, 0.022, 0.04);
  });
  at(3.38, 0.452, 2.11, [0, -0.5, 0], () => {
    [-1, 1].forEach((s) => {
      put(new THREE.TorusGeometry(0.024, 0.0055, 4, 12), 0x6b2f1a, s * 0.031, 0.024, 0);
      put(new THREE.CircleGeometry(0.022, 12), 0x3a2030, s * 0.031, 0.024, 0.001);
      box(0.005, 0.005, 0.09, 0x6b2f1a, s * 0.056, 0.03, -0.045);
    });
  });

  yield;
  // ---- plants in pots: a tall ribbed cactus by the glass, and Sam's monstera in the far corner
  {
    const [x, out] = [10.9, 0.75];
    smooth(lathe([[0.24, 0], [0.25, 0.02], [0.34, 0.42], [0.37, 0.43], [0.37, 0.52], [0.335, 0.52], [0.33, 0.49], [0, 0.49]], 26), 0xc9622a, x, 0, out, 'stone');
    for (let k = 0; k < 26; k++) put(new THREE.IcosahedronGeometry(0.022 + r() * 0.016, 0), k % 2 ? 0xe8d8c0 : 0xb8a08a, x + Math.cos(k * 2.4) * 0.06 * Math.sqrt(k), 0.5, out + Math.sin(k * 2.4) * 0.06 * Math.sqrt(k));
    const GREEN = 0x5f9150;
    const elbow = (s: 1 | -1, h: number, reach: number, rad: number, tall: number) => {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, h, 0), new THREE.Vector3(s * reach, h - 0.02, 0), new THREE.Vector3(s * reach, h + 0.24, 0));
      smooth(new THREE.TubeGeometry(curve, 8, rad * 0.9, 12), GREEN, x, 0, out);
      smooth(ribbed(rad, tall, 9), GREEN, x + s * reach, h + 0.16, out);
    };
    smooth(ribbed(0.145, 1.95, 12), GREEN, x, 0.46, out);
    elbow(1, 1.15, 0.33, 0.088, 0.75);
    elbow(-1, 1.42, 0.3, 0.08, 0.55);
    // it's in flower
    ([[0, 2.41, 0], [0.33, 2.05, 0], [0.05, 2.38, 0.08]] as const).forEach(([dx, h, dz]) => {
      for (let k = 0; k < 7; k++) put(new THREE.ConeGeometry(0.018, 0.075, 4).translate(0, 0.035, 0), k % 2 ? 0xf06a8a : 0xff9ab0, x + dx, h - 0.01, out + dz, 'plain', [0.85, k * 0.9, 0], 0.15);
    });
  }
  sams('70s-plant2', [1.4, 1.35, 1.4], 10.7, 4.1, 0.6);
  // globe lamps sat on the ground at the terrace's corners, as they had them then
  const globes: Array<[number, number, number]> = [[2.05, 4.55, 0.17], [10.0, 4.5, 0.17], [5.0, 0.75, 0.15]];
  const lamps: THREE.BufferGeometry[] = [];
  globes.forEach(([x, out, s]) => {
    put(new THREE.CylinderGeometry(s * 0.55, s * 0.6, 0.05, 12), 0x3a261c, x, 0.025, out);
    lamps.push(new THREE.SphereGeometry(s, 14, 10).translate(x, s + 0.04, out));
  });

  // ---- string lights, from the roof's edge out to two poles in the planter
  const wire = (a: THREE.Vector3, b: THREE.Vector3, sag: number, bulbs: number) => {
    const along = (k: number) => new THREE.Vector3().lerpVectors(a, b, k).setY(a.y + (b.y - a.y) * k - sag * 4 * k * (1 - k));
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      const [s, e] = [along(i / steps), along((i + 1) / steps)];
      const d = e.clone().sub(s);
      const seg = new THREE.CylinderGeometry(0.009, 0.009, d.length(), 3).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
      const m = s.add(e).multiplyScalar(0.5);
      put(seg, 0x241a18, m.x, m.y, m.z);
    }
    for (let i = 0; i < bulbs; i++) {
      const q = along((i + 0.5) / bulbs);
      lamps.push(new THREE.SphereGeometry(0.045, 6, 5).translate(q.x, q.y - 0.055, q.z));
    }
  };
  const top = roofY - y;
  const poles = [4.75, 10.2].map((x) => {
    box(0.06, 2.75, 0.06, 0x4a3226, x, 1.6, edge - 0.31, 'wood');
    return new THREE.Vector3(x, 2.95, edge - 0.31);
  });
  wire(new THREE.Vector3(3.2, top - 0.02, 2.34), poles[0], 0.3, 8);
  wire(new THREE.Vector3(7.4, top - 0.02, 2.34), poles[0], 0.35, 9);
  wire(poles[0], poles[1], 0.42, 13);
  wire(new THREE.Vector3(7.4, top - 0.02, 2.34), poles[1], 0.35, 9);

  yield;
  // one shape to a material, whatever it's part of
  const tr = seeded(31);
  (Object.keys(parts) as Stuff[]).forEach((stuff) => {
    const merged = mergeGeometries(parts[stuff])!;
    parts[stuff].forEach((q) => q.dispose());
    let map: THREE.Texture | null = null;
    if (stuff !== 'plain') {
      map = canvasTexture(64, 64, (c) => STUFF[stuff].draw(c, tr));
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.minFilter = THREE.LinearMipmapLinearFilter;
      map.generateMipmaps = true;
    }
    add(merged, new THREE.MeshBasicMaterial({ map, vertexColors: true, fog: false, side: stuff === 'weave' || stuff === 'plain' ? THREE.DoubleSide : THREE.FrontSide }), 0, 0, 0, 0, g);
  });
  const bulbs = mergeGeometries(lamps)!;
  lamps.forEach((q) => q.dispose());
  add(bulbs, new THREE.MeshBasicMaterial({ color: 0xffdf9e, fog: false }), 0, 0, 0, 0, g);

  // the glass leaves no depth behind, so this does, round the outside of it all (unseen): or whatever else is out there
  // in the dark, the Rotunda's stars and the floor they're on, would be drawn over the view
  const round = new THREE.BoxGeometry(26, 12, PATIO.out + 1).translate(0, 6 - 0.01, (PATIO.out + 1) / 2);
  add(round, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.BackSide }), 0, 0, 0, 0, g).renderOrder = -9;

  // ---- the fire: tongues of flame, pale at the foot and red at the tip, each at its own pace, and sparks going up
  const tongue = lathe([[0, 0], [0.09, 0.03], [0.125, 0.14], [0.115, 0.3], [0.075, 0.55], [0.034, 0.8], [0, 1]], 10);
  {
    const { position } = tongue.attributes;
    const [foot, middle, tip] = [new THREE.Color(0xfff0a8), new THREE.Color(0xffa030), new THREE.Color(0xe8401a)];
    const color = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const k = position.getY(i);
      (k < 0.4 ? lit.lerpColors(foot, middle, k / 0.4) : lit.lerpColors(middle, tip, (k - 0.4) / 0.6)).toArray(color, i * 3);
    }
    tongue.setAttribute('color', new THREE.BufferAttribute(color, 3));
  }
  const hot = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.86, depthWrite: false, blending: THREE.AdditiveBlending });
  const flames = Array.from({ length: 13 }, (_, i) => {
    const a = i * 2.4;
    const d = i ? 0.07 + i * 0.026 : 0;
    const m = add(tongue, hot, fx + Math.cos(a) * d, 0.42, fz + Math.sin(a) * d, a, g);
    return { m, h: 0.74 - i * 0.036, ph: i * 1.7 };
  });
  const SPARKS = 12;
  const up = new THREE.BufferGeometry();
  up.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
  const sparks = new THREE.Points(up, new THREE.PointsMaterial({ color: 0xffb050, size: 2, sizeAttenuation: false, fog: false }));
  sparks.frustumCulled = false;
  g.add(sparks);
  roomTicks.push({
    room,
    tick: (_dt, t) => {
      flames.forEach(({ m, h, ph }) => {
        const k = 0.8 + 0.22 * Math.sin(t * 6.1 + ph) + 0.12 * Math.sin(t * 13.7 + ph * 2.3);
        m.scale.set(1.2 - k * 0.2, h * k, 1.2 - k * 0.2);
        m.rotation.z = 0.12 * Math.sin(t * 3.3 + ph);
      });
      for (let i = 0; i < SPARKS; i++) {
        const k = (t * (0.22 + (i % 5) * 0.03) + i * 0.37) % 1;
        up.attributes.position.setXYZ(i, fx + Math.sin(i * 2.4) * 0.22 + Math.sin(t * 1.7 + i) * 0.16 * k, 0.6 + k * 1.5, fz + Math.cos(i * 2.4) * 0.22 + k * 0.12);
      }
      up.attributes.position.needsUpdate = true;
    },
  });
}
