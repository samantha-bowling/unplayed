import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../../engine/textures';
import { neonWordTexture } from '../../engine/neon';
import { seeded } from '../campArt';
import { part } from './garageClutter';
import { glowTex } from './partyCake';
import type { RoomKit } from './kit';

/**
 * The way in to the laundromat: the drum of a washer you walk through, turning slowly round you, its glass door swung
 * open where you step out into the room.
 */
type Kit = Pick<RoomKit, 'L' | 'add' | 'box' | 'group' | 'block' | 'dress' | 'halfAt' | 'room' | 'roomTicks' | 'SHOP_Z'>;
/** MOCKUP ONLY: ?gate=machine|rings|suds. */
export const GATE = (new URLSearchParams(location.search).get('gate') ?? 'machine') as 'machine' | 'rings' | 'suds';

const R = 1.2;
const CY = 1.28;
const LEN = 1.0;

export function buildLaundryGate(kit: Kit, o: { archTop: (u: number) => number; archHalf: number }) {
  const { L, add, box, group, block, dress, halfAt, room, roomTicks, SHOP_Z } = kit;
  const chrome = L(0xd8dde0);
  const enamel = L(0xe9ece8);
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
  roomTicks.push({ room, tick: (_dt, t) => (inner.rotation.y = t * 0.45) });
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
  // its glass door, swung wide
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
    add(face(), L(0xe9ece8), 0, 0, 0, 0, to);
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
    // the big dial, its marks round it, and a button either side
    const dial = add(new THREE.CylinderGeometry(0.34, 0.38, 0.1, 28), chrome, 0, 3.86, 0.05, 0, to);
    dial.rotation.x = Math.PI / 2;
    box(0.09, 0.62, 0.05, L(0x2a2d30), 0, 3.86, 0.12, 0, to).rotation.z = -0.7;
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
  if (GATE === 'machine') {
    machineFace(out, 'TRIED IT ONCE');
    machineFace(ins, 'TO THE ROTUNDA');
    hood(L(0xdfe3df));
  } else if (GATE === 'suds') {
    [out, ins].forEach((to, k) => {
      add(face(), enamel, 0, 0, 0, 0, to);
      const r = seeded(5 + k);
      const blobs: THREE.BufferGeometry[] = [];
      const S = (x: number, y: number, z: number, s: number) => blobs.push(part(new THREE.IcosahedronGeometry(s, 2), r() < 0.3 ? 0xcfe8f2 : 0xf4fbff, x, y, z));
      // it's boiling over: foam from the top of the arch down both sides of the drum and out along the floor
      for (let i = 0; i < 330; i++) {
        const x = (r() * 2 - 1) * (W - 0.1);
        const y = r() * (top(x) - 0.1);
        const d = Math.hypot(x, y - CY);
        if (d < R + 0.17 || (d < R + 0.34 && r() < 0.5)) continue;
        S(x, y, 0.02 + r() * 0.05, (y > 2.6 ? 0.16 : 0.1) + r() * 0.13);
      }
      if (k)
        for (let i = 0; i < 60; i++) {
          const x = (r() < 0.5 ? -1 : 1) * (1.0 + r() * 1.3);
          S(x, 0.02, 0.1 + r() * 0.7, 0.1 + r() * 0.14);
        }
      add(mergeGeometries(blobs)!, L(0xffffff, { vertexColors: true, emissive: 0x2a3a40 }), 0, 0, 0, 0, to);
      const bub = new THREE.MeshBasicMaterial({ color: 0xbfeaff, transparent: true, opacity: 0.35, depthWrite: false, fog: false });
      for (let i = 0; i < 12; i++) add(new THREE.SphereGeometry(0.05 + r() * 0.08, 10, 8), bub, (r() * 2 - 1) * 1.1, 1.4 + r() * 2.6, 0.3 + r() * 0.1, 0, to);
    });
    hood(L(0xdfe3df));
  } else {
    [out, ins].forEach((to, k) => {
      // white tile, and neon rings opening out from the drum's mouth till they're the arch
      add(
        face(),
        L(0xffffff, {
          map: (() => {
            const t = canvasTexture(64, 64, (g, w, h) => {
              px(g, '#13282c', 0, 0, w, h);
              for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) px(g, (i * 3 + j * 5) % 4 ? '#234c50' : '#1f4448', i * 16, j * 16, 15, 15);
            });
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.repeat.set(1.05, 1.05);
            return t;
          })(),
        }),
        0, 0, 0, 0, to,
      );
      const RINGS: Array<[string, number]> = [['a', 0xff4a6a], ['b', 0x4ac8ff], ['c', 0xff4a6a], ['d', 0x4ac8ff]];
      RINGS.forEach(([, hex], i) => {
        const u = (i + 0.6) / 4; // 0 at the drum's mouth, 1 at the arch
        const pts: THREE.Vector3[] = [];
        for (let q = 0; q <= 40; q++) {
          const a = Math.PI * (1 - q / 40);
          const [cx, cy] = [Math.cos(a) * (R + 0.2), CY + Math.sin(a) * (R + 0.2)];
          const x = Math.cos(a) * (W - 0.1);
          const ay = top(x) - 0.1 - (Math.abs(Math.cos(a)) > 0.9 ? (Math.abs(Math.cos(a)) - 0.9) * 8 : 0);
          pts.push(new THREE.Vector3(cx + (x - cx) * u, cy + (ay - cy) * u, 0.09));
        }
        const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).lerp(new THREE.Color(0xffffff), 0.45), fog: false });
        tubeAlong(pts, 0.022, m, to);
        tubeAlong(pts, 0.06, new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.35, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), to);
      });
      add(new THREE.PlaneGeometry(1.5, 0.54), new THREE.MeshBasicMaterial({ map: neonWordTexture('WASH', { color: 'rgba(255,200,90,0.95)', core: '#fff6dc', width: 11 }, { w: 360, h: 128 }), transparent: true, depthWrite: false, fog: false }), 0, 2.95, 0.12, 0, to);
      glow(k ? 0xff4a6a : 0x4ac8ff, 0, 3.2, 0.2, 3, 0.16, to);
    });
    hood(L(0x1f4448));
  }
}
