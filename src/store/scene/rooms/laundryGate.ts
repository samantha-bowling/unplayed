import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { sfx } from '../../engine/sfx';
import { seeded } from '../campArt';
import { glowTex } from './partyCake';
import type { OwnDoor, RoomKit } from './kit';

/**
 * The way in to the laundromat: the whole arch is one tall washing machine (Sam's pick, 2026-12-22, over neon rings and
 * overflowing suds). You walk in through its drum, turning slowly round you, and out past its glass door, and the
 * dial and the display are up in its rounded top, on both sides. Give the dial a turn and the drum picks up.
 */
type Kit = Pick<RoomKit, 'L' | 'add' | 'box' | 'group' | 'block' | 'dress' | 'halfAt' | 'heroToys' | 'room' | 'roomTicks' | 'SHOP_Z'>;
const R = 1.2;
const CY = 1.28;
const LEN = 1.0;

export function buildLaundryGate(kit: Kit, o: { archTop: (u: number) => number; archHalf: number }): OwnDoor {
  const { L, add, box, group, block, dress, halfAt, heroToys, room, roomTicks, SHOP_Z } = kit;
  const chrome = L(0xd8dde0);
  const FRONT = SHOP_Z + 0.12 + LEN;
  /** The arch's outline, a hair over the grand doorway all round, the drum's mouth cut in it. */
  const W = o.archHalf + 0.12;
  const top = (x: number) => o.archTop(Math.max(-1, Math.min(1, x / W))) + 0.08;
  const archPts = (inset = 0) => {
    const pts: THREE.Vector2[] = [new THREE.Vector2(-W + inset, 0)];
    for (let k = 0; k <= 44; k++) {
      const x = -W + (2 * W * k) / 44;
      pts.push(new THREE.Vector2(x * (1 - inset / W), top(x) - inset));
    }
    pts.push(new THREE.Vector2(W - inset, 0));
    return pts;
  };
  const face = () => {
    const sh = new THREE.Shape(archPts());
    const hole = new THREE.Path();
    hole.absarc(0, CY, R, 0, Math.PI * 2, true);
    sh.holes.push(hole);
    return new THREE.ShapeGeometry(sh, 40);
  };
  const tubeAlong = (pts: THREE.Vector3[], r: number, mat: THREE.Material, to: THREE.Object3D) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), pts.length * 2, r, 6), mat, 0, 0, 0, 0, to);
  const halo = glowTex();
  const glow = (hex: number, x: number, y: number, z: number, s: number, op: number, to: THREE.Object3D) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: hex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: op }));
    m.position.set(x, y, z);
    m.scale.setScalar(s);
    to.add(m);
  };

  // ---- the drum
  const perf = canvasTexture(32, 32, (g, w, h) => {
    px(g, '#b8c0c4', 0, 0, w, h);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) px(g, '#5a6268', 3 + i * 8, 3 + j * 8, 3, 3);
  });
  perf.wrapS = perf.wrapT = THREE.RepeatWrapping;
  perf.repeat.set(10, 3);
  const drumT = new THREE.Group();
  drumT.position.set(0, CY, SHOP_Z + 0.12 + LEN / 2);
  drumT.rotation.x = Math.PI / 2;
  room.add(drumT);
  const inner = add(new THREE.CylinderGeometry(R, R, LEN + 0.24, 32, 1, true), L(0xffffff, { map: perf, side: THREE.BackSide }), 0, -0.12, 0, 0, drumT);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    box(0.16, LEN * 0.9, 0.18, L(0xc8d0d4), Math.cos(a) * (R - 0.08), 0.12, Math.sin(a) * (R - 0.08), -a, inner);
  }
  // the dial's six stops: each turn sends the drum round faster for a while
  const dials: THREE.Object3D[] = [];
  let stop = 0;
  let speed = 0.45;
  const turnDial = () => {
    stop++;
    speed = 3.2;
    sfx.clunk();
    sfx.whirr();
  };
  roomTicks.push({
    room,
    tick: (dt) => {
      const d = Math.min(dt, 0.1);
      speed += (0.45 - speed) * Math.min(1, d * 0.45);
      inner.rotation.y += speed * d;
      dials.forEach((o) => (o.rotation.z += (-0.7 - (stop * Math.PI) / 3 - o.rotation.z) * Math.min(1, d * 12)));
    },
  });
  [-1, 1].forEach((sd) => block(sd * (R + 0.4), SHOP_Z + 0.12 + LEN / 2, 0.08, LEN / 2));

  /** A ring of rubber and one of chrome round the mouth, on a face at z facing `dir`. */
  const mouth = (to: THREE.Object3D, z: number) => {
    add(new THREE.TorusGeometry(R + 0.09, 0.1, 10, 48), chrome, 0, CY, z, 0, to);
    add(new THREE.TorusGeometry(R - 0.01, 0.045, 8, 48), L(0x2c3236), 0, CY, z + 0.05, 0, to);
  };
  // the two faces, each looking out: the Rotunda's (flat to the wall) and the room's (at the drum's end)
  const out = group(0, 0, SHOP_Z - 0.128, Math.PI);
  const ins = group(0, 0, FRONT, 0);
  mouth(out, 0.01);
  mouth(ins, 0.02);
  // its glass door: shut over the mouth till you click it, then swung wide
  const hinge = group(-(R + 0.12), CY, FRONT + 0.03, -2.0);
  add(new THREE.TorusGeometry(R * 0.94, 0.12, 10, 40), chrome, R * 0.94, 0, 0.06, 0, hinge);
  add(new THREE.CircleGeometry(R * 0.9, 40), new THREE.MeshLambertMaterial({ color: 0xbfe0f0, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false }), R * 0.94, 0, 0.06, 0, hinge);
  box(0.12, 0.42, 0.14, chrome, R * 1.88, 0, 0.06, 0, hinge);

  // washers stacked either side along the shop front
  for (let x = 1.98; x < halfAt(SHOP_Z + 0.5) - 0.45; x += 0.72)
    [-1, 1].forEach((sd) => {
      const g = group(sd * x, 0, SHOP_Z + 0.44, 0);
      dress('washerdryer', g, [0.68, 1.66, 0.62], [0, 0, 0], 0, [box(0.68, 1.66, 0.62, L(0xf2f2ee), 0, 0.83, 0, 0, g)]);
      block(sd * x, SHOP_Z + 0.44, 0.36, 0.33);
    });

  /** The body of the machine behind the room's face: the same arch, all the way back to the wall. */
  const hood = (mat: THREE.Material) => {
    const p = archPts();
    const v: number[] = [];
    for (let i = 1; i < p.length; i++) {
      const [a, b] = [p[i - 1], p[i]];
      v.push(a.x, a.y, 0, b.x, b.y, 0, b.x, b.y, -LEN, a.x, a.y, 0, b.x, b.y, -LEN, a.x, a.y, -LEN);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    (mat as THREE.MeshLambertMaterial).side = THREE.DoubleSide;
    add(g, mat, 0, 0, 0, 0, ins);
  };
  /** Enamel that's been leaned on for years: yellowing at the foot, scuffs, a chip or two along the edges. */
  const enamelTex = () => {
    const t = canvasTexture(142, 236, (g, w, h) => {
      const r = seeded(17);
      px(g, '#e9ece8', 0, 0, w, h);
      for (let i = 0; i < 700; i++) px(g, r() < 0.5 ? 'rgba(255,255,255,0.25)' : 'rgba(120,130,125,0.1)', Math.floor(r() * w), Math.floor(r() * h), 2 + Math.floor(r() * 5), 1);
      for (let i = 0; i < 260; i++) px(g, 'rgba(140,112,64,0.13)', Math.floor(r() * w), h - 1 - Math.floor(r() * r() * 60), 2 + Math.floor(r() * 4), 1);
      for (let i = 0; i < 16; i++) px(g, '#8b8f8c', r() < 0.5 ? 4 + Math.floor(r() * 8) : w - 12 + Math.floor(r() * 8), Math.floor(h * (0.45 + r() * 0.5)), 2, 1 + Math.floor(r() * 2));
    });
    // (the shape's UVs are in meters)
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / (2 * W), 1 / 4.72);
    t.offset.x = 0.5;
    return t;
  };
  const led = (text: string, w: number, h: number) =>
    new THREE.MeshBasicMaterial({
      map: canvasTexture(Math.round(w * 120), Math.round(h * 120), (g, cw, ch) => {
        px(g, '#0a1214', 0, 0, cw, ch);
        g.fillStyle = '#7affd8';
        g.font = `bold ${Math.floor(Math.min(ch * 0.62, (cw * 1.5) / text.length))}px monospace`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(text, cw / 2, ch / 2 + 1);
      }),
      fog: false,
    });
  /** The machine's front: enamel in a chrome edge, and in its rounded top the controls. */
  const machineFace = (to: THREE.Object3D, text: string) => {
    add(face(), L(0xffffff, { map: enamelTex() }), 0, 0, 0, 0, to);
    tubeAlong(archPts(0.05).map((p) => new THREE.Vector3(p.x, p.y, 0.02)), 0.05, chrome, to);
    // the panel: a darker band across the foot of the arch, following its curve
    const y0 = 2.86;
    const sh = new THREE.Shape();
    sh.moveTo(-W + 0.16, y0);
    for (let k = 0; k <= 30; k++) {
      const x = (-W + 0.16) * (1 - (2 * k) / 30);
      sh.lineTo(x, top(x * 1.08) - 0.2);
    }
    sh.lineTo(W - 0.16, y0);
    add(new THREE.ShapeGeometry(sh, 4), L(0x9aa6a8), 0, 0, 0.012, 0, to);
    box(2 * W - 0.36, 0.035, 0.03, chrome, 0, y0, 0.02, 0, to);
    add(new THREE.PlaneGeometry(1.5, 0.34), led(text, 1.5, 0.34), 0, 3.12, 0.03, 0, to);
    box(1.58, 0.42, 0.03, L(0x23292c), 0, 3.12, 0.012, 0, to);
    // a soap drawer and a coin slide, either side of the display
    box(0.34, 0.2, 0.04, L(0xe4e8e4), -1.03, 3.12, 0.02, 0, to);
    box(0.2, 0.03, 0.03, chrome, -1.03, 3.07, 0.05, 0, to);
    box(0.24, 0.2, 0.04, chrome, 1.03, 3.12, 0.02, 0, to);
    [-0.05, 0, 0.05].forEach((k) => box(0.016, 0.09, 0.01, L(0x23292c), 1.03 + k, 3.14, 0.045, 0, to));
    // the big dial, its marks round it, and a button either side
    const dial = new THREE.Group();
    dial.position.set(0, 3.86, 0.05);
    dial.rotation.z = -0.7;
    to.add(dial);
    dials.push(dial);
    add(new THREE.CylinderGeometry(0.34, 0.38, 0.1, 28), chrome, 0, 0, 0, 0, dial).rotation.x = Math.PI / 2;
    box(0.09, 0.62, 0.05, L(0x2a2d30), 0, 0, 0.07, 0, dial);
    box(0.03, 0.14, 0.01, L(0xb4574e), 0, 0.23, 0.1, 0, dial);
    heroToys.push({ obj: dial, hit: { kind: 'note', label: 'The dial', lines: [] }, act: turnDial, reach: 6 });
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      box(0.03, 0.08, 0.015, L(k < 5 ? 0xb4574e : 0x2a2d30), Math.sin(a) * 0.48, 3.86 + Math.cos(a) * 0.48, 0.02, 0, to).rotation.z = -a;
    }
    ([[-0.78, 0xff5a5a], [0.78, 0x7affd8]] as const).forEach(([x, hex]) => {
      add(new THREE.CylinderGeometry(0.1, 0.12, 0.06, 18), chrome, x, 3.66, 0.03, 0, to).rotation.x = Math.PI / 2;
      add(new THREE.CircleGeometry(0.075, 18), new THREE.MeshBasicMaterial({ color: hex, fog: false }), x, 3.66, 0.066, 0, to);
      glow(hex, x, 3.66, 0.1, 0.5, 0.4, to);
    });
  };
  machineFace(out, 'TRIED IT ONCE');
  machineFace(ins, 'ROTUNDA');
  hood(L(0xdfe3df));
  return {
    at: [FRONT],
    hits: [hinge],
    apply: (e) => {
      hinge.rotation.y = -2.0 * e;
      // (shut, it sits square over the mouth)
      hinge.position.x = -(R * 0.94) - (R * 0.06 + 0.12) * e;
    },
    sound: () => {
      sfx.clunk();
      window.setTimeout(() => sfx.tick(0.7), 260);
    },
  };
}
