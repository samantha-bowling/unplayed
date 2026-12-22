import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { PARTY, PARTY_HEX, wrappingTex } from '../partyArt';
import { glowTex } from './partyCake';
import type { RoomKit } from './kit';

/**
 * The party room's two little portal doors (Sam, 2026-12-22): the bottom present of a heap, its paper torn open, to
 * the campground's stump; and a baby bounce house, to the garage sale's playhouse. Both hang on their door's face:
 * u along the wall, z out into the room. They return where the static is and how far out they stand.
 */
type Kit = Pick<RoomKit, 'L' | 'add' | 'box'>;
type Spot = { back: number; front: number };

/** The static's cold light on whatever it's shining out of. */
const cold = (face: THREE.Object3D, y: number, z: number, s: number) => {
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0x8fa8ff, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0.6 }));
  m.position.set(0, y, z);
  m.scale.setScalar(s);
  face.add(m);
};

/** A shape's own meters as its UVs already; `m` meters to a tile of the paper. */
const paper = (L: RoomKit['L'], k: number, m: number, w = 1, h = 1) => {
  const t = wrappingTex(k);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / m, h / m);
  return L(0xffffff, { map: t, side: THREE.DoubleSide });
};

/** A proper bow: loops of flat ribbon and two tails, `s` across. */
const bowGeo = (s: number) => {
  const strip = (pts: Array<[number, number]>, w: number) => {
    const pos: number[] = [];
    for (let i = 1; i < pts.length; i++) {
      const [[a, b], [c, d]] = [pts[i - 1], pts[i]];
      pos.push(a, b, w, a, b, -w, c, d, w, a, b, -w, c, d, -w, c, d, w);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  };
  const loop: Array<[number, number]> = Array.from({ length: 13 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return [(1 - Math.cos(a)) * 0.25 * s, Math.sin(a) * 0.13 * s + (1 - Math.cos(a)) * 0.06 * s];
  });
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 6; k++) {
    const g = strip(loop, 0.09 * s);
    g.rotateZ(k % 2 ? 0.5 : 0.12);
    g.rotateY((k / 6) * Math.PI * 2);
    parts.push(g);
  }
  const knot = new THREE.SphereGeometry(0.09 * s, 8, 6).toNonIndexed();
  knot.deleteAttribute('uv');
  knot.translate(0, 0.07 * s, 0);
  return mergeGeometries([...parts, knot])!;
};

export function buildPresentPortal({ L, add, box }: Kit, face: THREE.Object3D, stat: THREE.Material): Spot {
  const W = 1.16;
  const H = 0.86;
  const D = 0.86;
  const BACK = 0.7;
  const r = seeded(19);
  const red = L(PARTY_HEX[0], { side: THREE.DoubleSide });
  const blue = L(PARTY_HEX[1], { side: THREE.DoubleSide });
  const kraft = L(0xb98f58, { side: THREE.DoubleSide });
  // the big one: sides and top in paper, its front a sheet with a ragged tear in it, card showing round the tear
  const side = paper(L, 5, 0.42, D, H);
  [-1, 1].forEach((s) => box(0.02, H, D, side, s * (W / 2), H / 2, D / 2, 0, face));
  box(W, 0.02, D, paper(L, 5, 0.42, W, D), 0, H, D / 2, 0, face);
  const tear = (rx: number, ry: number, jag: number, seed: number) => {
    const q = seeded(seed);
    const n = 26;
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const k = 1 + (q() - 0.5) * jag;
      return new THREE.Vector2(Math.cos(a) * rx * k, Math.max(0.03, 0.36 + Math.sin(a) * ry * k));
    });
  };
  const sheet = (hole: THREE.Vector2[], m: THREE.Material, z: number) => {
    const sh = new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(W / 2, H), new THREE.Vector2(-W / 2, H)]);
    sh.holes.push(new THREE.Path(hole));
    add(new THREE.ShapeGeometry(sh), m, 0, 0, z, 0, face);
  };
  const paperHole = tear(0.4, 0.36, 0.22, 4);
  sheet(paperHole, paper(L, 5, 0.42), D);
  sheet(tear(0.335, 0.3, 0.1, 9), kraft, D - 0.02);
  // the box's inside: card, then the static at the back of it
  const inner = L(0x8a6638, { side: THREE.BackSide });
  add(new THREE.BoxGeometry(W - 0.1, H - 0.06, D - BACK - 0.02), inner, 0, H / 2, (D + BACK) / 2 - 0.01, 0, face);
  add(new THREE.PlaneGeometry(W - 0.14, H - 0.1), stat, 0, H / 2, BACK + 0.02, 0, face);
  // strips of paper curling back off the tear
  for (let i = 0; i < paperHole.length; i += 2) {
    const p = paperHole[i];
    if (p.y < 0.1) continue;
    const a = Math.atan2(p.y - 0.36, p.x);
    const g = new THREE.Group();
    g.position.set(p.x, p.y, D + 0.004);
    g.rotation.z = a;
    face.add(g);
    const l = 0.07 + r() * 0.1;
    const w = 0.07 + r() * 0.05;
    const curl = new THREE.BufferGeometry();
    const pos: number[] = [];
    const at = (k: number): [number, number, number] => [l * Math.sin(k * 1.9) * 0.55, l * 0.5 * (1 - Math.cos(k * 2.3)), w * (1 - k * 0.75)];
    for (let k = 0; k < 5; k++) {
      const [x0, z0, w0] = at(k / 5);
      const [x1, z1, w1] = at((k + 1) / 5);
      pos.push(x0, -w0 / 2, z0, x1, -w1 / 2, z1, x0, w0 / 2, z0, x1, -w1 / 2, z1, x1, w1 / 2, z1, x0, w0 / 2, z0);
    }
    curl.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    curl.computeVertexNormals();
    add(curl, L(0xf4ecd8, { side: THREE.DoubleSide }), 0, 0, 0, 0, g);
  }
  // scraps on the floor in front
  for (let i = 0; i < 9; i++) {
    const m = add(new THREE.PlaneGeometry(0.04 + r() * 0.06, 0.03 + r() * 0.04), i % 3 ? paper(L, 5, 0.42, 0.3, 0.2) : L(0xf4ecd8, { side: THREE.DoubleSide }), (r() - 0.5) * 1.1, 0.012 + i * 0.001, D + 0.1 + r() * 0.35, 0, face);
    m.rotation.set(-Math.PI / 2 + (r() - 0.5) * 0.25, 0, r() * 6);
  }
  // its ribbon, burst by the tear: the ends hang loose each side, whole over the top
  box(0.12, 0.012, D + 0.02, red, 0, H + 0.014, D / 2, 0, face);
  box(W + 0.02, 0.012, 0.12, red, 0, H + 0.014, D / 2, 0, face);
  [-1, 1].forEach((s) => box(0.012, H, 0.12, red, s * (W / 2 + 0.012), H / 2, D / 2, 0, face));
  box(0.12, 0.1, 0.012, red, 0, H - 0.04, D + 0.01, 0, face);
  // three more on top, square on their corners, each with a lid, a ribbon and a bow
  const pres = (w: number, h: number, d: number, y: number, x: number, z: number, ry: number, k: number, rib: THREE.Material) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    face.add(g);
    const p = paper(L, k, 0.3, w, h);
    box(w, h, d, p, 0, h / 2, 0, 0, g);
    box(w + 0.04, h * 0.24, d + 0.04, p, 0, h * 0.89, 0, 0, g);
    box(0.07, h + 0.015, d + 0.055, rib, 0, h / 2 + 0.006, 0, 0, g);
    box(w + 0.055, h + 0.015, 0.07, rib, 0, h / 2 + 0.006, 0, 0, g);
    return g;
  };
  const green = L(PARTY_HEX[2], { side: THREE.DoubleSide });
  const yellow = L(PARTY_HEX[3], { side: THREE.DoubleSide });
  pres(0.72, 0.46, 0.58, H + 0.02, -0.12, 0.4, 0.14, 1, yellow);
  pres(0.32, 0.24, 0.3, H + 0.02, 0.42, 0.5, -0.4, 4, green);
  const top = pres(0.46, 0.36, 0.42, H + 0.48, -0.06, 0.38, -0.25, 2, blue);
  add(bowGeo(0.5), blue, 0, 0.37, 0, 0.3, top);
  add(bowGeo(0.3), green, 0.42, H + 0.27, 0.5, 0, face);
  cold(face, 0.36, D - 0.1, 1.1);
  return { back: BACK, front: D };
}

/** Blown-up vinyl, wrapped once round a tube `w` x `h` meters: seams, a sheen down one side, creases at the seams. */
const vinylTex = (hex: string, w: number, h: number, pitch: number) =>
  canvasTexture(Math.max(8, Math.round(w * 64)), Math.max(8, Math.round(h * 64)), (g, W, H) => {
    const c = new THREE.Color(hex);
    const r = seeded(Math.round(w * 100 + h * 10));
    px(g, hex, 0, 0, W, H);
    for (let y = 0; y < H; y += pitch * 64) {
      px(g, '#' + c.clone().multiplyScalar(0.45).getHexString(), 0, Math.round(y), W, 1);
      for (let i = 0; i < W / 5; i++) px(g, r() < 0.6 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.25)', Math.floor(r() * W), Math.round(y) + (r() < 0.5 ? 1 : -4), 1, 4);
    }
  });

export function buildTurretPortal({ L, add, roomTicks, room }: Kit & Pick<RoomKit, 'roomTicks' | 'room'>, face: THREE.Object3D, stat: THREE.Material): Spot {
  const D = 0.95;
  const BACK = 0.6;
  const g = new THREE.Group();
  face.add(g);
  const vin = (k: number, w: number, h: number, pitch = 0.3) => L(0xffffff, { map: vinylTex(PARTY[k], w, h, pitch) });
  /** A tube bulging between its seams, standing on `y`. */
  const column = (x: number, z: number, y: number, rad: number, h: number, k: number, pitch = 0.3) => {
    const pts: THREE.Vector2[] = [];
    const n = Math.round(h / pitch);
    for (let i = 0; i <= n * 6; i++) pts.push(new THREE.Vector2(rad * (0.9 + 0.1 * Math.sqrt(Math.abs(Math.sin((i / 6) * Math.PI)))), (i / (n * 6)) * h));
    return add(new THREE.LatheGeometry(pts, 18), vin(k, rad * 6, h, h / n), x, y, z, 0, g);
  };
  const tube = (pts: Array<[number, number, number]>, rad: number, k: number, len: number) => {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const m = vin(k, 0.5, len, 0.28);
    const t = m.map!;
    // a tube's u runs along it: turn the seams to cross it
    t.center.set(0.5, 0.5);
    t.rotation = Math.PI / 2;
    return add(new THREE.TubeGeometry(c, 40, rad, 12), m, 0, 0, 0, 0, g);
  };
  const HW = 0.27;
  const HH = 0.64;
  const F = D - 0.2;
  // the base: a fat blue tube round the front and sides, with a doorstep
  [-1, 1].forEach((s) => tube([[s * 0.72, 0.15, 0.05], [s * 0.72, 0.15, F]], 0.16, 1, 0.8));
  [-1, 1].forEach((s) => tube([[s * 0.72, 0.15, F], [s * (HW + 0.12), 0.15, F]], 0.16, 1, 0.5));
  // the front wall, red, quilted, its doorway cut out; the sides and the top
  const wall = new THREE.Shape([new THREE.Vector2(-0.66, 0), new THREE.Vector2(0.66, 0), new THREE.Vector2(0.66, 1.18), new THREE.Vector2(-0.66, 1.18)]);
  const door = new THREE.Path();
  door.moveTo(-HW, 0);
  door.lineTo(-HW, HH - HW);
  door.absarc(0, HH - HW, HW, Math.PI, 0, true);
  door.lineTo(HW, 0);
  door.closePath();
  wall.holes.push(door);
  const quilt = canvasTexture(32, 32, (c, W) => {
    px(c, PARTY[0], 0, 0, W, W);
    for (let x = 0; x < W; x++) px(c, `rgba(${x < 16 ? '255,255,255' : '0,0,0'},${(Math.abs(x - 16) / 16) * 0.13})`, x, 0, 1, W);
    px(c, 'rgba(70,0,0,0.6)', 0, 0, 1, W);
  });
  quilt.wrapS = quilt.wrapT = THREE.RepeatWrapping;
  quilt.repeat.set(1 / 0.22, 1);
  const red = L(0xffffff, { map: quilt, side: THREE.DoubleSide });
  const fw = add(new THREE.ExtrudeGeometry(wall, { depth: 0.1, bevelEnabled: false, curveSegments: 14 }), red, 0, 0, F - 0.12, 0, g);
  void fw;
  [-1, 1].forEach((s) => add(new THREE.PlaneGeometry(F, 1.18), red, s * 0.68, 0.59, F / 2, (s * Math.PI) / 2, g));
  // a yellow tube round the doorway
  const arch: Array<[number, number, number]> = [[-HW - 0.05, 0.02, F + 0.02], [-HW - 0.05, HH - HW - 0.04, F + 0.02]];
  for (let i = 1; i < 8; i++) arch.push([-Math.cos((i / 8) * Math.PI) * (HW + 0.05), HH - HW + Math.sin((i / 8) * Math.PI) * (HW + 0.05), F + 0.02]);
  arch.push([HW + 0.05, HH - HW - 0.04, F + 0.02], [HW + 0.05, 0.02, F + 0.02]);
  tube(arch, 0.075, 3, 1.6);
  // towers at the corners, striped cones on them, a fat red roll between with battlements
  [-1, 1].forEach((s) => {
    column(s * 0.72, F, 0.18, 0.19, 1.3, 0);
    const cone = canvasTexture(32, 48, (c, W, H) => {
      for (let i = 0; i < 6; i++) px(c, i % 2 ? PARTY[1] : PARTY[3], 0, i * 8, W, 8);
      void H;
    });
    add(new THREE.ConeGeometry(0.25, 0.5, 18), L(0xffffff, { map: cone }), s * 0.72, 1.72, F, 0, g);
    add(new THREE.SphereGeometry(0.05, 8, 6), L(PARTY_HEX[0]), s * 0.72, 1.98, F, 0, g);
    column(s * 0.72, 0.16, 0.18, 0.15, 1.1, 0);
    tube([[s * 0.7, 1.2, 0.05], [s * 0.7, 1.2, F]], 0.12, 0, 0.8);
  });
  tube([[-0.6, 1.2, F], [0, 1.24, F + 0.02], [0.6, 1.2, F]], 0.13, 0, 1.2);
  [-0.36, 0, 0.36].forEach((x, i) => {
    const b = add(new THREE.CapsuleGeometry(0.1, 0.1, 6, 12), vin(i === 1 ? 3 : 1, 0.6, 0.3, 0.5), x, 1.42, F, 0, g);
    b.scale.z = 0.8;
  });
  // a gold star on the front, over the door
  const star = new THREE.Shape(Array.from({ length: 10 }, (_, i) => new THREE.Vector2(Math.sin((i / 5) * Math.PI) * (i % 2 ? 0.055 : 0.125), Math.cos((i / 5) * Math.PI) * (i % 2 ? 0.055 : 0.125))));
  add(new THREE.ShapeGeometry(star), L(PARTY_HEX[3]), 0, 0.93, F + 0.0, 0, g);
  // inside: dark vinyl, and the static, the doorway's own shape and set back in it
  add(new THREE.BoxGeometry(HW * 2 + 0.1, HH + 0.06, F - BACK), L(0x5a1410, { side: THREE.BackSide }), 0, HH / 2 + 0.02, (F + BACK) / 2, 0, face);
  add(new THREE.PlaneGeometry(HW * 2 + 0.08, HH + 0.04), stat, 0, HH / 2 + 0.02, BACK + 0.015, 0, face);
  cold(face, 0.36, F, 1.0);
  // a doormat of the same vinyl, and the blower that keeps it up, its hose into the side
  const mat = add(new THREE.CapsuleGeometry(0.1, 0.5, 4, 10), vin(1, 0.6, 0.6, 0.2), 0, 0.02, D - 0.03, 0, g);
  mat.rotation.z = Math.PI / 2;
  mat.scale.set(0.6, 0.8, 1.4);
  const fanM = L(PARTY_HEX[3]);
  const dark = L(0x23262e);
  const fan = add(new THREE.CylinderGeometry(0.17, 0.17, 0.2, 18), fanM, -1.12, 0.2, 0.45, 0, face);
  fan.rotation.z = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.11, 0.11, 0.21, 14), dark, -1.12, 0.2, 0.45, 0, face).rotation.z = Math.PI / 2;
  add(new THREE.BoxGeometry(0.24, 0.04, 0.36), dark, -1.12, 0.02, 0.45, 0, face);
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-1.1, 0.12, 0.3), new THREE.Vector3(-1.02, 0.13, 0.16), new THREE.Vector3(-0.8, 0.16, 0.16)]), 10, 0.075, 8), L(PARTY_HEX[1]), 0, 0, 0, 0, face);
  // it breathes
  roomTicks.push({ room, tick: (_d, t) => g.scale.set(1 + Math.sin(t * 2.2) * 0.006, 1 + Math.sin(t * 2.2 + 0.7) * 0.009, 1) });
  return { back: BACK, front: D };
}
