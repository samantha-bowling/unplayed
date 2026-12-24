import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seeded } from '../campArt';
import type { RoomKit } from './kit';

/**
 * The patio outside the 70s room's picture windows (Sam, 2026-12-23: "it looks like a sheer cliff if you get close to
 * the window"): a paved terrace as deep as the pool, a planter wall along the drop, a fire bowl with low sofas round it,
 * two chaises by the water, a breeze-block screen, string lights out from the roof.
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
};

/** What stands on the paving, for its shadow there: x, out, half-width, half-depth. */
export const PATIO_SHADE: Array<[number, number, number, number]> = [
  [2.65, 2.75, 0.55, 1.2],
  [3.95, 2.75, 0.55, 1.2],
  [3.3, 2.2, 0.35, 0.35],
  [5.45, 2.95, 0.75, 1.25],
  [9.15, 2.95, 0.75, 1.25],
  [7.3, 2.95, 0.85, 0.85],
  [10.9, 0.75, 0.6, 0.6],
  [7.1, 5.05, 6.2, 0.45],
];

const SUN = new THREE.Vector3(-0.68, 0.3, 0.72).normalize();
const lin = (hex: number) => new THREE.Color(hex);

export function moodPatio(kit: RoomKit, Z: number, y: number, roofY: number) {
  const { add, group, roomTicks, room } = kit;
  const r = seeded(77);
  const g = group(0, y, Z, 0);
  const parts: THREE.BufferGeometry[] = [];
  const fireAt = new THREE.Vector3(PATIO.fire[0], 0.6, PATIO.fire[1]);
  const [n, p, to, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
  /** A shape in the patio's own frame, lit where it stands. */
  const put = (geo: THREE.BufferGeometry, hex: number, x: number, h: number, out: number, turn: [number, number, number] = [0, 0, 0], glow = 0) => {
    const f = geo.index ? geo.toNonIndexed() : geo;
    f.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn, 'YXZ')).setPosition(x, h, out));
    f.computeVertexNormals();
    f.deleteAttribute('uv');
    const { position, normal } = f.attributes;
    const base = lin(hex);
    const color = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      n.fromBufferAttribute(normal, i);
      p.fromBufferAttribute(position, i);
      const sun = Math.max(0, n.dot(SUN));
      const room70 = (Math.max(0, -n.z) * 0.75 + Math.max(0, n.y) * 0.25) * Math.exp(-Math.max(0, p.z) / 4.5);
      to.subVectors(fireAt, p);
      const far = to.length();
      const fire = (Math.max(0, n.dot(to.divideScalar(far || 1))) * 1.5) / (1 + far * far * 0.9);
      const up = 0.5 + n.y * 0.5;
      c.setRGB(
        base.r * (0.3 + 0.14 * up + 0.95 * sun + 0.7 * room70 + 1.5 * fire + glow),
        base.g * (0.23 + 0.12 * up + 0.52 * sun + 0.46 * room70 + 0.75 * fire + glow),
        base.b * (0.27 + 0.2 * up + 0.3 * sun + 0.3 * room70 + 0.28 * fire + glow),
      );
      color.set([c.r, c.g, c.b], i * 3);
    }
    f.deleteAttribute('normal');
    f.setAttribute('color', new THREE.BufferAttribute(color, 3));
    parts.push(f);
  };
  const box = (w: number, h: number, d: number, hex: number, x: number, up: number, out: number, turn?: [number, number, number]) => put(new THREE.BoxGeometry(w, h, d), hex, x, up, out, turn);

  // ---- the planter wall along the drop, pale stucco with a cap, planted end to end
  const { x0, x1, out: edge } = PATIO;
  const mid = (x0 + x1) / 2;
  box(x1 - x0, 0.5, 0.62, 0xd9bfa2, mid, 0.25, edge - 0.31);
  box(x1 - x0 + 0.06, 0.06, 0.12, 0xf0dcc0, mid, 0.53, edge - 0.6);
  box(x1 - x0 + 0.06, 0.06, 0.12, 0xf0dcc0, mid, 0.53, edge - 0.04);
  box(0.12, 0.06, 0.5, 0xf0dcc0, x0 + 0.03, 0.53, edge - 0.31);
  box(x1 - x0 - 0.1, 0.02, 0.5, 0x3a261c, mid, 0.5, edge - 0.31);
  /** An agave: a rosette of long blades, the outer ones leaning right out. */
  const agave = (x: number, h: number, out: number, s: number, hex: number) => {
    const k = 17;
    for (let i = 0; i < k; i++) {
      const lean = 0.25 + (1 - i / k) * 0.95;
      const blade = new THREE.ConeGeometry(0.085 * s, s * (0.75 + r() * 0.3), 4).scale(1, 1, 0.35);
      blade.translate(0, s * 0.42, 0);
      put(blade, i % 3 ? hex : 0x9fb58c, x, h, out, [lean, i * 2.4, 0]);
    }
  };
  /** Mexican feather grass, catching the sun. */
  const tuft = (x: number, h: number, out: number, s: number) => {
    for (let i = 0; i < 16; i++) {
      const blade = new THREE.ConeGeometry(0.016, s * (0.7 + r() * 0.5), 3).translate(0, s * 0.45, 0);
      put(blade, i % 2 ? 0xd2b06a : 0xa88a4e, x + (r() - 0.5) * 0.12, h, out + (r() - 0.5) * 0.12, [(r() - 0.4) * 0.9, r() * 6.3, 0]);
    }
  };
  /** A golden barrel cactus: a ribbed ball. */
  const barrel = (x: number, h: number, out: number, s: number) => put(new THREE.SphereGeometry(s, 14, 8).scale(1, 0.92, 1), 0x6f8f3c, x, h + s * 0.8, out);
  for (let x = x0 + 0.45, i = 0; x < x1 - 0.3; x += 0.62 + r() * 0.16, i++) {
    const out = edge - 0.31 + (r() - 0.5) * 0.1;
    if (i % 4 === 0) agave(x, 0.5, out, 0.85 + r() * 0.25, 0x5f8a78);
    else if (i % 4 === 2) {
      barrel(x, 0.5, out, 0.15 + r() * 0.05);
      tuft(x + 0.28, 0.5, out, 0.5);
    } else tuft(x, 0.5, out, 0.62 + r() * 0.25);
  }

  // ---- the breeze-block screen at the far left end, a ring in every block
  {
    const S = 0.44;
    const x = 11.55;
    for (let k = 0; k < 11; k++)
      for (let j = 0; j < 5; j++) {
        const [h, out] = [S * (j + 0.5), 0.25 + S * (k + 0.5)];
        box(0.14, S, 0.035, 0xe6cfb0, x, h, out - S / 2);
        box(0.14, 0.035, S, 0xe6cfb0, x, h + S / 2, out);
        put(new THREE.TorusGeometry(S * 0.33, 0.035, 4, 10), 0xe6cfb0, x, h, out, [0, Math.PI / 2, 0]);
      }
    box(0.2, 0.07, S * 11 + 0.1, 0xf0dcc0, x, S * 5 + 0.05, 0.25 + S * 5.5);
  }

  // ---- the fire bowl: a wide concrete dish on a foot, lava rock in it
  const [fx, fz] = PATIO.fire;
  put(new THREE.CylinderGeometry(0.34, 0.44, 0.16, 18), 0x8f7a6a, fx, 0.08, fz);
  put(new THREE.CylinderGeometry(0.74, 0.36, 0.26, 22), 0xb59a82, fx, 0.29, fz);
  put(new THREE.TorusGeometry(0.72, 0.045, 6, 24), 0xcdb298, fx, 0.42, fz, [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4;
    const d = 0.1 + 0.034 * i;
    put(new THREE.IcosahedronGeometry(0.075 + r() * 0.03, 0), i % 3 ? 0x3a2a26 : 0xb04a1c, fx + Math.cos(a) * d, 0.43, fz + Math.sin(a) * d, [r() * 3, r() * 3, 0], i % 3 ? 0 : 0.8);
  }

  // ---- two low sofas facing each other over it: walnut decks, fat cushions
  const sofa = (x: number, face: 1 | -1, hex: number, throwHex: number) => {
    const L = 2.2;
    box(0.86, 0.1, L, 0x6b3f22, x, 0.2, fz);
    [-1, 1].forEach((s) => box(0.7, 0.16, 0.08, 0x4a2a16, x, 0.08, fz + s * (L / 2 - 0.2)));
    [-1, 1].forEach((s) => {
      put(new THREE.BoxGeometry(0.78, 0.2, L / 2 - 0.05, 1, 1, 1), hex, x + face * 0.02, 0.35, fz + (s * L) / 4);
      box(0.2, 0.42, L / 2 - 0.07, hex, x - face * 0.31, 0.63, fz + (s * L) / 4, [0, 0, face * 0.16]);
    });
    // a pillow at one end and a striped throw over the back
    box(0.14, 0.34, 0.36, throwHex, x - face * 0.14, 0.62, fz - L / 2 + 0.28, [0.1, 0.35 * face, face * 0.32]);
    [0, 1, 2, 3].forEach((k) => box(0.235, 0.435, 0.09, k % 2 ? 0xf0dcb4 : throwHex, x - face * 0.31, 0.635, fz + 0.45 + k * 0.09, [0, 0, face * 0.16]));
  };
  sofa(5.45, 1, 0xc9622a, 0xe0a83a);
  sofa(9.15, -1, 0xd99a34, 0xb4502a);

  // ---- two chaises by the pool with their heads up, looking at the view, and a drum table between them
  [2.65, 3.95].forEach((x, i) => {
    const hex = i ? 0xf0dcb4 : 0xe8c88e;
    const oz = 2.75;
    [-1, 1].forEach((s) => {
      box(0.05, 0.05, 1.95, 0x5a3420, x + s * 0.34, 0.27, oz + 0.05);
      [-0.75, 0.8].forEach((d) => box(0.05, 0.26, 0.05, 0x5a3420, x + s * 0.34, 0.13, oz + d));
    });
    box(0.62, 0.11, 1.3, hex, x, 0.34, oz + 0.36);
    box(0.62, 0.11, 0.78, hex, x, 0.58, oz - 0.55, [0.72, 0, 0]);
    box(0.5, 0.1, 0.2, 0xc9622a, x, 0.83, oz - 0.76, [0.72, 0, 0]);
    // a towel left over the foot of one
    if (i) [0, 1, 2, 3, 4].forEach((k) => box(0.68, 0.125, 0.1, k % 2 ? 0xf4ead2 : 0x2f8a86, x, 0.342, oz + 0.45 + k * 0.1));
  });
  put(new THREE.CylinderGeometry(0.22, 0.22, 0.4, 14), 0xc9622a, 3.3, 0.2, 2.2);
  put(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 14), 0xf0dcc0, 3.3, 0.415, 2.2);
  put(new THREE.CylinderGeometry(0.045, 0.03, 0.14, 8), 0xffa23a, 3.36, 0.5, 2.24, [0, 0, 0], 0.5);
  put(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 4), 0xf4ead2, 3.38, 0.6, 2.24, [0, 0, -0.35]);

  // ---- a tall cactus in a pot by the glass
  {
    const [x, out] = [10.9, 0.75];
    put(new THREE.CylinderGeometry(0.36, 0.27, 0.52, 16), 0xc9622a, x, 0.26, out);
    put(new THREE.CylinderGeometry(0.33, 0.33, 0.02, 16), 0x3a261c, x, 0.515, out);
    const col = (h: number, rad: number, cx: number, cy: number, cz: number, turn?: [number, number, number]) => put(new THREE.CapsuleGeometry(rad, h, 3, 9), 0x5c8a4a, cx, cy, cz, turn);
    col(1.75, 0.13, x, 1.4, out);
    col(0.2, 0.085, x + 0.22, 1.25, out, [0, 0, 1.3]);
    col(0.55, 0.085, x + 0.36, 1.58, out);
    col(0.16, 0.08, x - 0.2, 1.5, out + 0.05, [0, 0, -1.3]);
    col(0.36, 0.08, x - 0.32, 1.72, out + 0.05);
  }
  // globe lamps sat on the ground at the terrace's corners, as they had them then
  const globes: Array<[number, number, number]> = [[2.05, 4.55, 0.17], [10.95, 4.45, 0.21], [5.0, 0.75, 0.15]];
  const lamps: THREE.BufferGeometry[] = [];
  globes.forEach(([x, out, s]) => {
    put(new THREE.CylinderGeometry(s * 0.55, s * 0.6, 0.05, 12), 0x3a261c, x, 0.025, out);
    lamps.push(new THREE.SphereGeometry(s, 14, 10).translate(x, s + 0.04, out));
  });

  // ---- string lights, from the roof's edge out to two poles in the planter
  const wire = (a: THREE.Vector3, b: THREE.Vector3, sag: number, bulbs: number) => {
    const at = (k: number) => new THREE.Vector3().lerpVectors(a, b, k).setY(a.y + (b.y - a.y) * k - sag * 4 * k * (1 - k));
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      const [s, e] = [at(i / steps), at((i + 1) / steps)];
      const d = e.clone().sub(s);
      const seg = new THREE.CylinderGeometry(0.009, 0.009, d.length(), 3).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
      const m = s.add(e).multiplyScalar(0.5);
      put(seg, 0x241a18, m.x, m.y, m.z);
    }
    for (let i = 0; i < bulbs; i++) {
      const q = at((i + 0.5) / bulbs);
      lamps.push(new THREE.SphereGeometry(0.045, 6, 5).translate(q.x, q.y - 0.055, q.z));
    }
  };
  const top = roofY - y;
  const poles = [4.75, 10.2].map((x) => {
    box(0.06, 2.75, 0.06, 0x4a3226, x, 1.6, edge - 0.31);
    return new THREE.Vector3(x, 2.95, edge - 0.31);
  });
  wire(new THREE.Vector3(3.2, top - 0.02, 2.34), poles[0], 0.3, 8);
  wire(new THREE.Vector3(7.4, top - 0.02, 2.34), poles[0], 0.35, 9);
  wire(poles[0], poles[1], 0.42, 13);
  wire(new THREE.Vector3(7.4, top - 0.02, 2.34), poles[1], 0.35, 9);

  const things = mergeGeometries(parts)!;
  parts.forEach((q) => q.dispose());
  add(things, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), 0, 0, 0, 0, g);
  const bulbs = mergeGeometries(lamps)!;
  lamps.forEach((q) => q.dispose());
  add(bulbs, new THREE.MeshBasicMaterial({ color: 0xffdf9e, fog: false }), 0, 0, 0, 0, g);

  // the glass leaves no depth behind, so this does, round the outside of it all (unseen): or whatever else is out there
  // in the dark, the Rotunda's stars and the floor they're on, would be drawn over the view
  const round = new THREE.BoxGeometry(26, 12, PATIO.out + 1).translate(0, 6 - 0.01, (PATIO.out + 1) / 2);
  add(round, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.BackSide }), 0, 0, 0, 0, g).renderOrder = -9;

  // ---- the fire: tongues of flame, each at its own pace
  const hot = [0xffe08a, 0xff9a32, 0xf0581c].map((color) => new THREE.MeshBasicMaterial({ color, fog: false }));
  const tongue = new THREE.ConeGeometry(0.13, 1, 6).translate(0, 0.5, 0);
  const flames = Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.4;
    const d = i ? 0.1 + i * 0.033 : 0;
    const m = add(tongue, hot[i < 2 ? 0 : i < 5 ? 1 : 2], fx + Math.cos(a) * d, 0.42, fz + Math.sin(a) * d, a, g);
    return { m, h: 0.62 - i * 0.045, ph: i * 1.7 };
  });
  roomTicks.push({
    room,
    tick: (_dt, t) =>
      flames.forEach(({ m, h, ph }) => {
        const k = 0.8 + 0.22 * Math.sin(t * 6.1 + ph) + 0.12 * Math.sin(t * 13.7 + ph * 2.3);
        m.scale.set(1.15 - k * 0.2, h * k, 1.15 - k * 0.2);
        m.rotation.z = 0.12 * Math.sin(t * 3.3 + ph);
      }),
  });
}
