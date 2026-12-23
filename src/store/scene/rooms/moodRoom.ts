import * as THREE from 'three';
import { MOODS, type MoodId, moodsOf } from '@/lib/moods';
import type { StoreItem } from '../../data/inventory';
import { type CrowdCounts, libraryCounts } from '../../data/libraryCounts';
import type { Readable } from '../../engine/readable';
import { sfx } from '../../engine/sfx';
import { moodLabel, pedestalPick, WHY_ROOMS } from '../../lib/backlogRooms';
import type { DriveFrame } from '../greatLibrary';
import {
  drawClockFace,
  drawLinerNotes,
  drawTv,
  grassclothTex,
  type LinerNotes,
  MOOD_PIT,
  MOOD_PIT_FLOOR,
  MOOD_RAISE_H,
  MOOD_RAISE_Z,
  SEVENTIES,
  SEVENTIES_HEX as C,
  shagTex,
  sunburstMirrorTex,
  travertineTex,
  tuftTex,
} from '../moodArt';
import { createLavaMotion, createLavaWax } from '../lavaWax';
import { moodOutfit } from './bobGear';
import { buildMoodPlayer } from './moodPlayer';
import { cityView, sunOnFloor } from './cityView';
import type { RoomKit } from './kit';

const EYE = 1.6;
/** The color the room's light goes for each mood (the dial, and the run sliding through them). */
const MOOD_HEX: Record<MoodId, number> = {
  cozy: 0xffb46a,
  spooky: 0x8a6ad8,
  story: 0xffc98a,
  friends: 0xff8a4a,
  quick: 0xfff07a,
  big: 0xc8d860,
  challenge: 0xff6a5a,
  adrenaline: 0xff5a8a,
  thinky: 0x6ad0e8,
};
const smooth = (k: number) => {
  const c = Math.max(0, Math.min(1, k));
  return c * c * (3 - 2 * c);
};

/**
 * Waiting for the right mood: a 70s mid-century living room (Sam, 2026-12-09; canvas "Mood room: Waiting for the
 * right mood"). Three levels: a raised back with the hi-fi under a sunburst mirror, the main floor, and a sunken
 * conversation pit lined with sofa, the pedestal rising out of its coffee table. The record wall down one side
 * (a sleeve per game, liner notes on the back), giant lava lamps down the other, a phone bench, a coat stand and a
 * console TV by the door, an egg chair on a chain, a starburst chandelier, globes, an arc lamp, plants everywhere,
 * and the mirror ball (from the party) over the pit. The way in (a beaded curtain) is in backlog.ts's shop front.
 */
export function buildMoodRoom(kit: RoomKit) {
  const { APOTHEM_OUT, L, SHOP_Z, WEDGE_H, add, alongWall, beats, block, box, def, dress, gameBox, group, halfAt, heroToys, inward, items, mood, pedGate, planeGeo, pool, propEnd, propStart, ri, rnd, room, roomTicks, toWorld } = kit;
  // lit only by its own lamps (Sam): the house lights go down while you're in here. The warm lamps take a little of
  // the mood's color when the dial turns (the ones with a color of their own, lava lamps and the TV, don't)
  // (with the sunset in through the back windows, it's the last warm light of the day, not a dark den: Sam, 2026-12-22)
  kit.lampLit({ depth: 0.55, dark: 0x5a2a1c, house: 0xffb488 });
  const warm: Array<[THREE.PointLight, THREE.Color]> = [];
  const lamp = (hex: number, base: number, dist: number, x: number, y: number, z: number, parent?: THREE.Object3D, flicker = 0) => {
    const l = kit.lamp(hex, base, dist, x, y, z, parent, flicker);
    if (!flicker) warm.push([l, l.color.clone()]);
    return l;
  };
  const [PCX, PCZ, PRX, PRZ] = MOOD_PIT;
  const PF = MOOD_PIT_FLOOR;
  const RH = MOOD_RAISE_H;
  const RZ = MOOD_RAISE_Z;
  const walnut = L(C.walnut);
  const darkWood = L(C.dark);
  const brass = L(0xd9a85a, { emissive: 0x2a1a08 });
  const chrome = L(0xc8d0d8, { emissive: 0x1a1e24 });
  // (Sam, 2026-12-14: a realism pass, "a room in Architectural Digest or Atomic Ranch") satin metal that catches
  // the lamps, smooth-shaded; and travertine
  const satin = (hex: number) => new THREE.MeshPhongMaterial({ color: hex, specular: 0x8a8070, shininess: 38, emissive: 0x120c06 });
  const lampBrass = satin(0xb8894a);
  /** A turned rod from one point to another (inside `parent`), thicker at `from` by default: legs, arms, rails. */
  const strut = (parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, rFrom: number, rTo: number, mat: THREE.Material, seg = 10) => {
    const len = from.distanceTo(to);
    // CylinderGeometry's top is +y: point +y from `from` to `to`
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTo, rFrom, len, seg), mat);
    m.position.copy(from).add(to).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    parent.add(m);
    return m;
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  /** A group inside another, at (x, y, z). */
  const sub = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  // ---- the den's haze (Sam, 2026-12-11: a lava-lamp den, cool and moody): a soft glow round every lamp, as if the
  // air were a little smoky; it comes up with the lamps. Sprites, no lights.
  const haloTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.18)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const halos: Array<{ m: THREE.SpriteMaterial; base: number }> = [];
  const halo = (hex: number, size: number, x: number, y: number, z: number, parent: THREE.Object3D = room, strength = 0.55) => {
    const m = new THREE.SpriteMaterial({ map: haloTex, color: hex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const sp = new THREE.Sprite(m);
    sp.position.set(x, y, z);
    sp.scale.set(size, size, 1);
    sp.renderOrder = 3;
    parent.add(sp);
    halos.push({ m, base: strength });
    return m;
  };
  roomTicks.push({ room, tick: () => halos.forEach((h) => (h.m.opacity = h.base * kit.lampLevel())) });
  let lastY = EYE;

  // ---- the pit's outline (an oval), inside / distance to the edge
  const pitPts: THREE.Vector2[] = Array.from({ length: 96 }, (_, i) => {
    const a = (i / 96) * Math.PI * 2;
    return new THREE.Vector2(PCX + Math.sin(a) * PRX, PCZ - Math.cos(a) * PRZ);
  });
  const inPit = (x: number, z: number) => ((x - PCX) / PRX) ** 2 + ((z - PCZ) / PRZ) ** 2 < 1;
  const edgeDist = (x: number, z: number) => {
    let best = Infinity;
    for (let i = 0, j = pitPts.length - 1; i < pitPts.length; j = i++) {
      const a = pitPts[j];
      const b = pitPts[i];
      const vx = b.x - a.x;
      const vz = b.y - a.y;
      const k = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.y) * vz) / (vx * vx + vz * vz)));
      best = Math.min(best, Math.hypot(x - a.x - vx * k, z - a.y - vz * k));
    }
    return best;
  };
  const inset = (x: number, z: number) => (inPit(x, z) ? edgeDist(x, z) : -edgeDist(x, z));
  /** The way down into the pit: a gap in the sofa at the front, with two carpeted steps. */
  const GAP = 1.0;
  const inGap = (x: number, z: number) => Math.abs(x - PCX) < GAP && z < PCZ;
  /** The floor's height at (x, z): the pit and its steps, the main floor, the raised back and its step. */
  const floorAt = (x: number, z: number) => {
    if (z >= RZ) return RH;
    if (z >= RZ - 0.35) return RH / 2;
    const d = inset(x, z);
    if (d <= 0) return 0;
    if (inGap(x, z)) return d < 0.35 ? -0.3 : d < 0.7 ? -0.6 : PF;
    // (the sofa's back rises above the rim; it's blocked, so only the steps get you in)
    return d > 0.75 ? PF : 0;
  };

  /** The back wall: glass from the floor up either side of a solid middle, on steel posts at these x's. */
  const PIER = 1.75;
  const GLASS_W = halfAt(APOTHEM_OUT) - 0.12;
  const BAYS = 4;
  const POSTS = [-1, 1].flatMap((s) => Array.from({ length: BAYS + 1 }, (_, i) => s * (GLASS_W - (i * (GLASS_W - PIER)) / BAYS)));

  // ---- the floor: herringbone parquet, the pit cut out of it
  {
    const shape = new THREE.Shape();
    const z0 = 12;
    const z1 = RZ - 0.35;
    shape.moveTo(-halfAt(z0), -z0);
    shape.lineTo(halfAt(z0), -z0);
    shape.lineTo(halfAt(z1), -z1);
    shape.lineTo(-halfAt(z1), -z1);
    shape.closePath();
    shape.holes.push(new THREE.Path(pitPts.map((p) => new THREE.Vector2(p.x, -p.y))));
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    add(geo, kit.floorMat, 0, 0, 0);
    sunOnFloor(kit, geo, 0.006, APOTHEM_OUT, POSTS, [-PIER, PIER], 1.5);
    // the raised back and its step, right across the room
    const slab = (za: number, zb: number, y: number) => {
      const s = new THREE.Shape();
      s.moveTo(-halfAt(za), -za);
      s.lineTo(halfAt(za), -za);
      s.lineTo(halfAt(zb), -zb);
      s.lineTo(-halfAt(zb), -zb);
      s.closePath();
      const g = new THREE.ShapeGeometry(s);
      g.rotateX(-Math.PI / 2);
      add(g, kit.floorMat, 0, y, 0);
      sunOnFloor(kit, g, y + 0.006, APOTHEM_OUT, POSTS, [-PIER, PIER], 1.5);
      // its riser, facing the room (turned round: facing the back wall it was culled from the room, and the night sky
      // under the floor showed through it)
      add(planeGeo(2 * halfAt(za), y - (za === RZ ? RH / 2 : 0)), darkWood, 0, (y + (za === RZ ? RH / 2 : 0)) / 2, za, Math.PI);
    };
    slab(RZ - 0.35, RZ, RH / 2);
    slab(RZ, APOTHEM_OUT, RH);
  }

  // ---- the pit: its wall going down, burnt-orange shag on its floor, a walnut rim, the steps in, and the sofa all
  // the way round it
  {
    const wall: number[] = [];
    pitPts.forEach((p, i) => {
      const q = pitPts[(i + 1) % pitPts.length];
      wall.push(p.x, 0, p.y, q.x, 0, q.y, q.x, PF, q.y, p.x, 0, p.y, q.x, PF, q.y, p.x, PF, p.y);
    });
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
    wg.computeVertexNormals();
    add(wg, L(C.walnut, { side: THREE.DoubleSide }), 0, 0, 0);
    // an oatmeal wool shag (was burnt orange: the sofa's one colour reads against it now)
    const shag = shagTex('#cdb994', '#ddcdab', '#ad9a76');
    shag.repeat.set(1.4, 1.4);
    const floorGeo = new THREE.ShapeGeometry(new THREE.Shape(pitPts.map((p) => new THREE.Vector2(p.x, -p.y))));
    floorGeo.rotateX(-Math.PI / 2);
    add(floorGeo, L(0xffffff, { map: shag }), 0, PF, 0);
    const rim = new THREE.CatmullRomCurve3(
      pitPts.map((p) => new THREE.Vector3(p.x, 0.07, p.y)),
      true,
    );
    // a walnut cap round the edge: wide and flat with rounded edges (a squashed tube), not a rail
    const cap = add(new THREE.TubeGeometry(rim, 200, 0.12, 10, true), L(C.walnut, { flatShading: false }), 0, 0, 0);
    cap.scale.y = 0.3;
    // two carpeted steps down at the front
    const shagM = L(0xffffff, { map: shag });
    [
      [0.175, -0.3],
      [0.525, -0.6],
    ].forEach(([d, top]) => box(GAP * 2 - 0.1, top - PF, 0.36, shagM, PCX, (top + PF) / 2, PCZ - PRZ + d + 0.02));
    // the sofa (Sam: a realism pass, tufted): one long upholstered sectional all the way round the pit, a gap at the
    // front for the steps. The back is diamond-tufted velvet with buttons, rising past the rim and rolled over the
    // top; the seat is loose cushions with soft rounded ends, piped along the front, over a dark recessed plinth.
    // (Pillows are Sam's to add: 70s-pillow, in arrange mode.)
    const BT = 0.42;
    const SEAT = PF + 0.46;
    const velvet = (hex: number) => L(hex, { flatShading: false, side: THREE.DoubleSide });
    const backM = velvet(0xb04c16);
    // one colour all round, back and seat (was mustard seats on an orange back), as a real pit sofa would be
    const seatM = velvet(0xc4602a);
    const pipeM = L(C.rust, { flatShading: false });
    const plinthM = L(0x24150c);
    const tuft = tuftTex('#c4561a', '#da763c', '#8a3410');
    const tuftM = L(0xffffff, { map: tuft, flatShading: false, side: THREE.DoubleSide });
    // the oval, by angle: where it is, which way is in (the true normal, so the sofa's the same depth all round)
    const at = (a: number) => new THREE.Vector2(PCX + Math.sin(a) * PRX, PCZ - Math.cos(a) * PRZ);
    const inOf = (a: number) => new THREE.Vector2(-Math.sin(a) / PRX, Math.cos(a) / PRZ).normalize();
    const A0 = Math.asin(GAP / PRX) + 0.02;
    const A1 = Math.PI * 2 - A0;
    const onSofa = (a: number, d: number, y: number) => {
      const p = at(a).addScaledVector(inOf(a), d);
      return new THREE.Vector3(p.x, y, p.y);
    };
    /** Sweep a closed profile (inward distance, height) round the oval from a0 to a1, capped at both ends. */
    const sweep = (a0: number, a1: number, steps: number, prof: Array<[number, number]>, shape?: (k: number) => number) => {
      const pos: number[] = [];
      const idx: number[] = [];
      const n = prof.length;
      const cd = prof.reduce((s2, p) => s2 + p[0], 0) / n;
      const cy = prof.reduce((s2, p) => s2 + p[1], 0) / n;
      for (let i = 0; i <= steps; i++) {
        const k = i / steps;
        const a = a0 + (a1 - a0) * k;
        const sc = shape ? shape(k) : 1;
        prof.forEach(([d, y]) => {
          const v = onSofa(a, cd + (d - cd) * sc, cy + (y - cy) * sc);
          pos.push(v.x, v.y, v.z);
        });
      }
      for (let i = 0; i < steps; i++)
        for (let j = 0; j < n; j++) {
          const p0 = i * n + j;
          const p1 = i * n + ((j + 1) % n);
          idx.push(p0, p0 + n, p1 + n, p0, p1 + n, p1);
        }
      // the ends: a fan from each end's middle
      [0, steps].forEach((i, e) => {
        const a = a0 + (a1 - a0) * (i / steps);
        const c = onSofa(a, cd, cy);
        const ci = pos.length / 3;
        pos.push(c.x, c.y, c.z);
        for (let j = 0; j < n; j++) {
          const q0 = i * n + j;
          const q1 = i * n + ((j + 1) % n);
          if (e === 0) idx.push(ci, q1, q0);
          else idx.push(ci, q0, q1);
        }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return geo;
    };
    const STEPS = 220;
    // the back: up from the pit's floor against its wall, rolled over the top past the rim, down its tufted face
    add(
      sweep(A0, A1, STEPS, [
        [0.02, PF],
        [0.02, BT - 0.06],
        [0.05, BT + 0.02],
        [0.13, BT + 0.05],
        [0.22, BT + 0.02],
        [0.27, BT - 0.05],
        [0.29, BT - 0.12],
        [0.31, SEAT - 0.02],
        [0.31, PF],
      ]),
      backM,
      0,
      0,
      0,
    );
    // its tufted face: a strip just proud of the back's face, from the seat up to under the roll, a diamond every
    // 0.42 m and three rows tall, buttons on the corners
    {
      const yA = SEAT;
      const yB = BT - 0.12;
      const dA = 0.316;
      const dB = 0.296;
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      const ROWS = 2;
      const DW = 0.42;
      let len = 0;
      let prev = onSofa(A0, dA, yA);
      const cols: number[] = [];
      for (let i = 0; i <= STEPS * 2; i++) {
        const a = A0 + ((A1 - A0) * i) / (STEPS * 2);
        const lo = onSofa(a, dA, yA);
        const hi = onSofa(a, dB, yB);
        len += lo.distanceTo(prev);
        prev = lo;
        cols.push(len);
        pos.push(lo.x, lo.y, lo.z, hi.x, hi.y, hi.z);
        uv.push(len / DW, 0, len / DW, ROWS);
        if (i > 0) {
          const b = (i - 1) * 2;
          idx.push(b, b + 2, b + 3, b, b + 3, b + 1);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      add(geo, tuftM, 0, 0, 0);
      // the buttons themselves, a little proud, where the texture puts them
      const btnGeo = new THREE.SphereGeometry(0.022, 6, 4);
      const spots: THREE.Vector3[] = [];
      const total = len;
      const angleAt = (s2: number) => {
        let i = cols.findIndex((c) => c >= s2);
        if (i < 0) i = cols.length - 1;
        return A0 + ((A1 - A0) * i) / (STEPS * 2);
      };
      for (let s2 = 0; s2 <= total; s2 += DW / 2) {
        const odd = Math.round(s2 / (DW / 2)) % 2 === 1;
        for (let r = 0; r <= ROWS * 2; r++) {
          if ((r % 2 === 1) !== odd) continue;
          const k = r / (ROWS * 2);
          spots.push(onSofa(angleAt(s2), dA + (dB - dA) * k - 0.012, yA + (yB - yA) * k));
        }
      }
      const btns = new THREE.InstancedMesh(btnGeo, L(0x5a1e06, { flatShading: false }), spots.length);
      const mx = new THREE.Matrix4();
      spots.forEach((p, k) => btns.setMatrixAt(k, mx.makeTranslation(p.x, p.y, p.z)));
      btns.instanceMatrix.needsUpdate = true;
      room.add(btns);
    }
    // piping along the roll's inner edge
    {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= STEPS; i++) pts.push(onSofa(A0 + ((A1 - A0) * i) / STEPS, 0.245, BT - 0.02));
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), STEPS, 0.016, 5, false), pipeM, 0, 0, 0);
    }
    // the plinth under the seat, set back from the front
    add(
      sweep(A0, A1, STEPS / 2, [
        [0.3, PF],
        [0.3, PF + 0.1],
        [0.72, PF + 0.1],
        [0.72, PF],
      ]),
      plinthM,
      0,
      0,
      0,
    );
    // the seat cushions: the arc cut into cushions about a meter long (measured along their front), each a soft
    // block with a bullnose front and rounded ends, piped along its front edge
    {
      let len = 0;
      const samples: Array<[number, number]> = [];
      let prev = onSofa(A0, 0.78, SEAT);
      for (let i = 0; i <= 600; i++) {
        const a = A0 + ((A1 - A0) * i) / 600;
        const p = onSofa(a, 0.78, SEAT);
        len += p.distanceTo(prev);
        prev = p;
        samples.push([a, len]);
      }
      const K = Math.max(1, Math.round(len / 1.05));
      const angleAt = (s2: number) => samples.find(([, l]) => l >= s2)?.[0] ?? A1;
      const GAPLEN = 0.012;
      const prof: Array<[number, number]> = [
        [0.32, PF + 0.1],
        [0.32, SEAT - 0.01],
        [0.4, SEAT + 0.015],
        [0.62, SEAT + 0.02],
        [0.74, SEAT + 0.005],
        [0.79, SEAT - 0.04],
        [0.8, SEAT - 0.12],
        [0.79, PF + 0.14],
        [0.76, PF + 0.1],
      ];
      for (let k = 0; k < K; k++) {
        const a0 = angleAt((k * len) / K + GAPLEN);
        const a1 = angleAt(((k + 1) * len) / K - GAPLEN);
        const soft = (t: number) => 0.9 + 0.1 * smooth(Math.min(t, 1 - t) / 0.05);
        add(sweep(a0, a1, 24, prof, soft), seatM, 0, 0, 0);
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          if (t < 0.03 || t > 0.97) continue;
          pts.push(onSofa(a0 + (a1 - a0) * t, 0.765, SEAT - 0.005));
        }
        add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.014, 5, false), L(0x7a2e0c, { flatShading: false }), 0, 0, 0);
      }
    }
    // what stops you walking through it: the same boxes as ever, in sections all the way round
    const N = 40;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      const p0 = new THREE.Vector2(PCX + Math.sin(a0) * PRX, PCZ - Math.cos(a0) * PRZ);
      const p1 = new THREE.Vector2(PCX + Math.sin(a1) * PRX, PCZ - Math.cos(a1) * PRZ);
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      if (inGap(mid.x, mid.y + 0.01) && mid.y < PCZ - PRZ * 0.6) continue;
      const tx = p1.x - p0.x;
      const tz = p1.y - p0.y;
      const len = Math.hypot(tx, tz) + 0.02;
      const ry = Math.atan2(-tz, tx);
      const nx = PCX - mid.x;
      const nz = PCZ - mid.y;
      const nl = Math.hypot(nx, nz);
      block(mid.x + (nx / nl) * 0.38, mid.y + (nz / nl) * 0.38, len / 2, 0.38, ry);
    }
    // the coffee table: a travertine drum (was walnut), with the record player the game comes up off (moodPlayer.ts)
    const TOP = PF + 0.42;
    const trav = travertineTex();
    trav.repeat.set(3, 1);
    const stone = L(0xffffff, { map: trav, flatShading: false });
    const topTex = travertineTex();
    topTex.repeat.set(1.4, 1.4);
    const stoneTop = L(0xffffff, { map: topTex, flatShading: false });
    // its sides run in a little under the top's lip, the way a carved drum does
    add(new THREE.CylinderGeometry(0.74, 0.7, TOP - PF - 0.05, 48, 1, true), stone, PCX, (TOP + PF) / 2 - 0.025, PCZ);
    const ring = add(new THREE.CircleGeometry(0.8, 48), stoneTop, PCX, TOP + 0.003, PCZ);
    ring.rotation.x = -Math.PI / 2;
    // the top's eased edge
    add(new THREE.TorusGeometry(0.8, 0.035, 8, 64), stone, PCX, TOP - 0.01, PCZ).rotation.x = Math.PI / 2;
    block(PCX, PCZ, 0.8, 0.8);
    kit.soundAt('record', PCX, PCZ);
    // things on it, styled: a stack of records, two big art books squared off with a ceramic bowl on top, an
    // avocado-glaze pot
    for (let k = 0; k < 4; k++) add(new THREE.CylinderGeometry(0.15, 0.15, 0.012, 24), L([0x1b1410, C.orange, 0x1b1410, C.mustard][k]), PCX - 0.6, TOP + 0.01 + k * 0.013, PCZ + 0.2);
    const books = group(PCX + 0.1, TOP + 0.004, PCZ + 0.56, 0.18);
    box(0.36, 0.035, 0.28, L(0xe9e1d0), 0, 0.018, 0, 0, books);
    box(0.33, 0.03, 0.25, L(0x2e3a4a), 0.01, 0.05, -0.005, 0.06, books);
    const bowl = add(new THREE.SphereGeometry(0.075, 20, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), L(0xf0e8da, { side: THREE.DoubleSide, flatShading: false }), 0, 0.14, 0, 0, books);
    bowl.scale.y = 0.6;
    add(new THREE.SphereGeometry(0.16, 24, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), L(C.avocado, { side: THREE.DoubleSide, flatShading: false }), PCX + 0.6, TOP + 0.16, PCZ - 0.18);
  }

  // ---- the walls: the supergraphic's three bands come round the corner from the entry wall at the same height and
  // run straight along the lava-lamp wall, then break into one big wave at the far end, which breathes slowly (Sam:
  // on the paneling only, none on the far wall; one side only; connected to the entry wall, one dramatic wave at
  // the end). The paneling runs down to the floor (backlog.ts) with a walnut baseboard along its foot; grasscloth
  // behind the sunburst mirror; walnut beams across the ceiling
  /** The bands' middles where they meet the entry wall (its texture: orange, mustard, avocado down from 3.75 m). */
  const BAND_MID = [3.6, 3.3, 3.0];
  const BAND_W = 0.3;
  let swell: ((t: number, hurry: boolean) => void) | null = null;
  [-1, 1].forEach((sd) => {
    const za = SHOP_Z + 0.15;
    const zb = APOTHEM_OUT - 0.05;
    const p0 = [sd * halfAt(za), za];
    const p1 = [sd * halfAt(zb), zb];
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const nx = -sd * Math.cos(Math.PI / 8);
    const nz = Math.sin(Math.PI / 8);
    const ry = Math.atan2(nx, nz);
    const mx = (p0[0] + p1[0]) / 2 + nx * 0.03;
    const mz = (p0[1] + p1[1]) / 2 + nz * 0.03;
    if (sd < 0) {
      // three ribbons along the wall, a strip each, rebuilt as the wave breathes
      const N = 180;
      const W0 = 0.45; // straight for the first 45% of the wall, then the wave
      const ux = (p1[0] - p0[0]) / len;
      const uz = (p1[1] - p0[1]) / len;
      const ribbons = BAND_MID.map((mid, i) => {
        const geo = new THREE.BufferGeometry();
        const pos = new Float32Array((N + 1) * 2 * 3);
        const nrm = new Float32Array((N + 1) * 2 * 3);
        const idx: number[] = [];
        for (let k = 0; k <= N; k++) {
          for (let e = 0; e < 2; e++) nrm.set([nx, 0, nz], (k * 2 + e) * 3);
          if (k < N) idx.push(k * 2, k * 2 + 3, k * 2 + 1, k * 2, k * 2 + 2, k * 2 + 3);
        }
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
        geo.setIndex(idx);
        // (a little of its own color in it, so the paint reads the same as the entry wall's whichever lamps reach it)
        const hex = [C.orange, C.mustard, C.avocado][i];
        add(geo, L(hex, { side: THREE.DoubleSide, emissive: new THREE.Color(hex).multiplyScalar(0.22) }), 0, 0, 0);
        return { geo, pos, mid };
      });
      swell = (t: number, hurry: boolean) => {
        const A = hurry ? 1.0 + 0.25 * Math.sin(t * 2.6) : 1.0 + 0.1 * Math.sin(t * 0.35);
        for (let k = 0; k <= N; k++) {
          const u = (k / N) * len;
          const sw = Math.max(0, (u / len - W0) / (1 - W0));
          const env = smooth(Math.min(1, sw / 0.12));
          const off = A * Math.sin(sw * Math.PI * 2) * env;
          const x = p0[0] + ux * u + nx * (0.03 + 0.004 * k / N);
          const z = p0[1] + uz * u + nz * (0.03 + 0.004 * k / N);
          ribbons.forEach((r, i) => {
            const y = r.mid + off;
            // (each band a hair further off the wall than the one above, so where they cross nothing fights)
            const lift = i * 0.002;
            r.pos.set([x + nx * lift, y + BAND_W / 2, z + nz * lift, x + nx * lift, y - BAND_W / 2, z + nz * lift], k * 6);
          });
        }
        ribbons.forEach((r) => {
          r.geo.attributes.position.needsUpdate = true;
          r.geo.computeBoundingSphere();
        });
      };
      swell(0, false);
    }
    // the baseboard: along the floor to the raised back (round the side door's opening), then along its step
    const GA = (16.1 - 0.92) * Math.cos(Math.PI / 8);
    const GB = (16.1 + 0.92) * Math.cos(Math.PI / 8);
    (
      [
        [za, GA, 0],
        [GB, RZ, 0],
        [RZ, zb, RH],
      ] as Array<[number, number, number]>
    ).forEach(([z0, z1, y]) => {
      const q0 = [sd * halfAt(z0), z0];
      const q1 = [sd * halfAt(z1), z1];
      const l = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]);
      box(l, 0.13, 0.025, darkWood, (q0[0] + q1[0]) / 2 + nx * 0.015, y + 0.065, (q0[1] + q1[1]) / 2 + nz * 0.015, ry);
    });
  });
  {
    const outW = 2 * halfAt(APOTHEM_OUT);
    const gc = grassclothTex();
    gc.repeat.set((2 * PIER) / 1.2, (WEDGE_H - RH) / 1.2);
    add(planeGeo(2 * PIER, WEDGE_H - RH), L(0xffffff, { map: gc }), 0, RH + (WEDGE_H - RH) / 2, APOTHEM_OUT - 0.1, Math.PI);
    // the pool out past the glass, heard from its near edge (cityView.ts draws it from x -10.5 to 1.5)
    kit.soundAt('pool', -4.5, APOTHEM_OUT + 1.2);
    // the picture windows (Sam, 2026-12-22): slim bronze steel, a walnut beam across the top
    const GT = 4.5;
    const steel = L(0x4a3226, { emissive: 0x1c100a });
    cityView(kit, APOTHEM_OUT - 0.045, [[-GLASS_W, -PIER], [PIER, GLASS_W]], RH, GT, RH - 0.08);
    POSTS.forEach((x) => box(0.07, GT - RH, 0.12, steel, x, RH + (GT - RH) / 2, APOTHEM_OUT - 0.09));
    [-1, 1].forEach((s) => {
      const [w, x] = [GLASS_W - PIER, (s * (GLASS_W + PIER)) / 2];
      box(w, 0.07, 0.14, steel, x, RH + 0.035, APOTHEM_OUT - 0.09);
      box(0.1, WEDGE_H - RH, 0.16, walnut, s * PIER, RH + (WEDGE_H - RH) / 2, APOTHEM_OUT - 0.1);
    });
    box(outW - 0.1, WEDGE_H - GT, 0.18, walnut, 0, GT + (WEDGE_H - GT) / 2, APOTHEM_OUT - 0.1);
    for (let z = SHOP_Z + 1.2; z < APOTHEM_OUT - 0.5; z += 2.6) box(2 * halfAt(z) - 0.1, 0.16, 0.22, walnut, 0, WEDGE_H - 0.08, z);
  }

  // ---- the raised back: the XL PC (Sam: it's a PC games library), a 1970s computer far too big for a living room,
  // under a sunburst mirror, a lounge chair either side. Tape drives with reels, a console of blinking lights and
  // toggles with the mood knob, a big amber screen on top, a keyboard with keys like footstools, a printer feeding
  // paper onto the floor. The look of the era; no real makes or models.
  const HZ = 26.3;
  propStart('xl-pc', 'the XL PC');
  const pc = group(0, RH, HZ, 0);
  const beige = L(0xe9dcc0);
  const reels: THREE.Mesh[] = [];
  let dial: THREE.Group;
  let returnKey: THREE.Mesh;
  let paper: THREE.Mesh;
  const screenCv = document.createElement('canvas');
  screenCv.width = 256;
  screenCv.height = 176;
  const screenTex = new THREE.CanvasTexture(screenCv);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.magFilter = THREE.NearestFilter;
  /** The screen: amber text on dark, a blinking cursor on the last line. */
  const drawScreen = (lines: string[], cursor: boolean) => {
    const g = screenCv.getContext('2d')!;
    g.fillStyle = '#2a1a06';
    g.fillRect(0, 0, 256, 176);
    g.fillStyle = '#ffc040';
    g.font = 'bold 17px monospace';
    g.textBaseline = 'top';
    const shown = lines.slice(-8);
    shown.forEach((l, i) => g.fillText(l.slice(0, 22), 12, 10 + i * 20));
    if (cursor) g.fillRect(12 + Math.min(22, shown[shown.length - 1]?.length ?? 0) * 10.3, 10 + (shown.length - 1) * 20, 9, 16);
    screenTex.needsUpdate = true;
  };
  const lightCols = [0xff6a3a, 0xffd27a, 0x4a2a14];
  const lightMs = lightCols.map((h) => new THREE.MeshBasicMaterial({ color: h, fog: false }));
  const lights: THREE.Mesh[] = [];
  {
    // two tape drives on the left: tall beige cabinets, a window with two reels each
    [-2.95, -2.05].forEach((x) => {
      box(0.84, 2.2, 0.72, beige, x, 1.1, 0, 0, pc);
      // the reel window, lit from inside
      box(0.66, 1.0, 0.02, new THREE.MeshBasicMaterial({ color: 0x6a4418, fog: false }), x, 1.5, -0.37, 0, pc);
      // a bar of blinking lights across the top
      for (let c = 0; c < 6; c++) lights.push(box(0.07, 0.07, 0.02, lightMs[2], x - 0.3 + c * 0.12, 2.08, -0.37, 0, pc));
      [1.78, 1.22].forEach((y) => {
        const r = add(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 16), L(0x3a2214), x, y, -0.38, 0, pc);
        r.rotation.x = Math.PI / 2;
        box(0.05, 0.36, 0.045, L(0xb8c0c8), 0, 0, 0, 0, r).rotation.x = Math.PI / 2;
        reels.push(r);
      });
      box(0.6, 0.12, 0.02, L(C.walnut), x, 0.45, -0.37, 0, pc);
    });
    // the console: walnut base, beige front panel of lights and toggles, the mood knob
    // tall enough that its panel shows over the keyboard desk
    box(2.6, 1.2, 0.8, walnut, 0.1, 0.6, 0, 0, pc);
    box(2.6, 0.06, 0.84, darkWood, 0.1, 1.23, 0, 0, pc);
    box(1.5, 0.62, 0.04, L(0x2a1a10), -0.35, 0.82, -0.41, 0, pc);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 10; c++) {
        const m = box(0.095, 0.095, 0.02, lightMs[2], -0.98 + c * 0.14, 1.02 - r * 0.13, -0.44, 0, pc);
        lights.push(m);
      }
    for (let k = 0; k < 8; k++) {
      const t = box(0.04, 0.12, 0.04, k % 3 === 1 ? L(C.orange) : beige, -0.98 + k * 0.18, 0.6, -0.45, 0, pc);
      t.rotation.x = (k % 2 ? 1 : -1) * 0.4;
    }
    dial = new THREE.Group();
    dial.position.set(0.85, 0.82, -0.42);
    pc.add(dial);
    const knob = add(new THREE.CylinderGeometry(0.22, 0.25, 0.1, 20), L(C.mustard), 0, 0, -0.03, 0, dial);
    knob.rotation.x = Math.PI / 2;
    box(0.035, 0.17, 0.03, darkWood, 0, 0.09, -0.09, 0, dial);
    const faceCv = document.createElement('canvas');
    faceCv.width = 128;
    faceCv.height = 128;
    const fg = faceCv.getContext('2d')!;
    fg.fillStyle = '#2a1a10';
    fg.beginPath();
    fg.arc(64, 64, 63, 0, Math.PI * 2);
    fg.fill();
    fg.fillStyle = '#e0a526';
    fg.font = 'bold 9px monospace';
    fg.textAlign = 'center';
    fg.textBaseline = 'middle';
    MOODS.forEach((m, k) => {
      const a = -Math.PI * 0.75 + (k / (MOODS.length - 1)) * Math.PI * 1.5;
      fg.save();
      fg.translate(64 + Math.sin(a) * 50, 64 - Math.cos(a) * 50);
      fg.fillText(m.label.split(' ').pop()!.slice(0, 7), 0, 0);
      fg.restore();
    });
    const faceTex = new THREE.CanvasTexture(faceCv);
    faceTex.colorSpace = THREE.SRGBColorSpace;
    add(new THREE.CircleGeometry(0.42, 24), new THREE.MeshBasicMaterial({ map: faceTex }), 0.85, 0.82, -0.405, Math.PI, pc);
    // the screen on top: a deep beige housing, round-cornered amber glass
    box(1.5, 1.1, 1.0, beige, 0.1, 1.81, 0.05, 0, pc);
    box(1.34, 0.94, 0.04, L(0x2a1a10), 0.1, 1.83, -0.46, 0, pc);
    add(planeGeo(1.2, 0.82), new THREE.MeshBasicMaterial({ map: screenTex, fog: false }), 0.1, 1.83, -0.485, Math.PI, pc);
    // the amber glow off the screen and the panel, in the haze
    halo(0xffb02e, 2.8, 0.1, 1.83, -0.7, pc, 0.6);
    halo(0xff6a3a, 1.8, -0.35, 0.85, -0.6, pc, 0.3);
    // the keyboard on a walnut desk out front, keys like footstools, a giant orange RETURN
    const desk = group(0, RH, HZ - 1.35, 0);
    box(3.0, 0.06, 0.8, walnut, 0, 0.6, 0, 0, desk);
    [-1, 1].forEach((sx) => box(0.06, 0.6, 0.7, darkWood, sx * 1.42, 0.3, 0, 0, desk));
    box(2.5, 0.16, 0.62, beige, -0.15, 0.71, 0, 0, desk);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 9; c++) {
        const k = box(0.2, 0.09, 0.15, beige, -1.27 + c * 0.24 + r * 0.06, 0.83, -0.2 + r * 0.19, 0, desk);
        k.rotation.x = -0.12;
      }
    returnKey = box(0.42, 0.14, 0.34, L(C.orange), 1.1, 0.85, 0.02, 0, desk);
    block(0, HZ - 1.35, 1.5, 0.42);
    // the printer at the right, paper feeding out and down onto the floor
    box(0.9, 0.5, 0.62, beige, 2.85, 0.98, -0.15, 0, pc);
    box(0.9, 0.73, 0.5, darkWood, 2.85, 0.365, -0.15, 0, pc);
    box(0.7, 0.18, 0.3, L(0xffffff), 2.85, 1.3, 0.05, 0, pc);
    const paperTex = new THREE.CanvasTexture(
      (() => {
        const c = document.createElement('canvas');
        c.width = 32;
        c.height = 64;
        const g = c.getContext('2d')!;
        for (let y = 0; y < 64; y += 8) {
          g.fillStyle = y % 16 ? '#ffffff' : '#d8ecd8';
          g.fillRect(0, y, 32, 8);
        }
        g.fillStyle = '#9aa0a8';
        for (let y = 2; y < 64; y += 6) {
          g.fillRect(2, y, 2, 2);
          g.fillRect(28, y, 2, 2);
        }
        return c;
      })(),
    );
    paperTex.wrapT = THREE.RepeatWrapping;
    paperTex.repeat.set(1, 4);
    paper = add(planeGeo(0.6, 1), L(0xffffff, { map: paperTex, side: THREE.DoubleSide }), 2.85, 0, -0.47, 0, pc);
    // a pile of fanfold paper it's already printed, on the floor in front of it
    {
      const pileM = L(0xf4f1e8);
      for (let k = 0; k < 9; k++) box(0.62, 0.024, 0.4, k % 3 === 2 ? L(0xd8ecd8) : pileM, 2.85 + (k % 2 ? 0.03 : -0.02), 0.012 + k * 0.024, -0.95 + (k % 2 ? 0.02 : 0), (k % 2 ? 0.04 : -0.03), pc);
      block(2.85, HZ - 0.95, 0.34, 0.22);
    }
    block(-2.5, HZ, 0.9, 0.4);
    block(0.1, HZ, 1.32, 0.46);
    block(2.85, HZ - 0.15, 0.46, 0.33);
    propEnd();
    // the sunburst mirror over it (Sam's, 70s-sunburstmirror; the painted one stands in)
    propStart('mirror', 'sunburst mirror');
    const sunPaint = add(planeGeo(2.0, 2.0), new THREE.MeshLambertMaterial({ map: sunburstMirrorTex(SEVENTIES.mustard, '#cfd8dc'), transparent: true, alphaTest: 0.5 }), 0, RH + 2.85, APOTHEM_OUT - 0.07, Math.PI);
    dress('70s-sunburstmirror', group(0, RH + 1.85, APOTHEM_OUT - 0.12, Math.PI), [2.1, 2.1, 0.12], [0, 0, 0], 0, [sunPaint], { uniform: true });
    propEnd();
    // a chair either side, turned to look over the pit (Sam's): the lounge chair and its ottoman on the left, the
    // orange armchair on the right. Code-built lounge chairs stand in
    [-1, 1].forEach((sx) => {
      propStart(sx < 0 ? 'lounge-chair' : 'armchair', sx < 0 ? 'lounge chair and ottoman' : 'orange armchair');
      const c = group(sx * 3.6, RH, 25.0, Math.PI + sx * 0.45);
      const shell = L(C.dark);
      const leather = L(sx < 0 ? C.orange : C.mustard);
      const stand = [box(0.9, 0.12, 0.8, shell, 0, 0.42, 0, 0, c), box(0.82, 0.16, 0.72, leather, 0, 0.55, 0, 0, c)];
      const back = box(0.86, 0.9, 0.12, shell, 0, 0.95, -0.4, 0, c);
      back.rotation.x = -0.25;
      const bc = box(0.78, 0.8, 0.12, leather, 0, 0.95, -0.32, 0, c);
      bc.rotation.x = -0.25;
      stand.push(back, bc, add(new THREE.CylinderGeometry(0.05, 0.08, 0.36, 8), chrome, 0, 0.18, 0, 0, c), box(0.7, 0.04, 0.7, chrome, 0, 0.02, 0, 0, c));
      const [wx, wz] = [sx * 3.6, 25.0];
      block(wx, wz, 0.5, 0.5);
      if (sx < 0) {
        stand.push(box(0.6, 0.3, 0.5, leather, 0, 0.3, 0.95, 0, c));
        dress('70s-eameslounger', c, [0.95, 1.0, 1.72], [0, 0, 0.4], 0, stand, { uniform: true });
        block(wx + Math.sin(Math.PI + sx * 0.45) * 0.95, wz + Math.cos(Math.PI + sx * 0.45) * 0.95, 0.32, 0.27, sx * 0.45);
      } else dress('70s-sidechair', c, [0.86, 0.9, 1.0], [0, 0, 0], 0, stand, { uniform: true });
      propEnd();
    });
    // either side of the XL PC, against the back wall: a walnut sideboard under an abstract print, the orbit
    // chandelier over it; and a two-seat bench under the sputnik chandelier (all Sam's)
    {
      propStart('sideboard', 'sideboard');
      const sb = group(-6.4, RH, APOTHEM_OUT - 0.45, Math.PI);
      dress('70s-sideboard', sb, [2.2, 0.57, 0.68], [0, 0, 0], 0, [box(2.1, 0.5, 0.5, walnut, 0, 0.3, 0, 0, sb)], { uniform: true });
      block(-6.4, APOTHEM_OUT - 0.45, 1.1, 0.35);
      propEnd();
      // the print: Sam's model lies flat, so it's stood up on the wall (over the sideboard, by the way in)
      // (a new name: layouts saved before the windows went in have it on the old back wall)
      propStart('abstract-print', 'abstract print');
      const art = group(3.3, 2.08, SHOP_Z + 0.16, 0);
      const artUp = new THREE.Group();
      artUp.rotation.x = Math.PI / 2;
      art.add(artUp);
      dress('70s-wallart', artUp, [1.4, 0.02, 1.2], [0, 0, 0], 0, [], {});
      propEnd();
      propStart('bench', 'two-seat bench');
      const bench = group(6.4, RH, APOTHEM_OUT - 0.55, Math.PI);
      dress('70s-entryseat', bench, [1.7, 1.0, 0.83], [0, 0, 0], 0, [box(1.5, 0.45, 0.5, L(C.avocado), 0, 0.3, 0, 0, bench)], { uniform: true });
      block(6.4, APOTHEM_OUT - 0.55, 0.85, 0.4);
      propEnd();
      (
        [
          ['70s-orbitchandelier', -6.4, 1.3],
          ['70s-chanedlier', 6.4, 1.6],
        ] as Array<[string, number, number]>
      ).forEach(([file, x, h]) => {
        propStart(x < 0 ? 'orbit-chandelier' : 'sputnik-chandelier', x < 0 ? 'orbit chandelier' : 'sputnik chandelier');
        const top = WEDGE_H;
        const hang = group(x, top - h, APOTHEM_OUT - 1.4, 0);
        dress(file, hang, [h, h, h], [0, 0, 0], 0, [], { uniform: true });
        lamp(0xffd49a, 2.4, 6.5, 0, h * 0.4, 0, hang);
        halo(0xffd49a, h * 1.4, 0, h * 0.45, 0, hang, 0.4);
        // and its light on the wall and the floor
        pool(x, APOTHEM_OUT - 1.4, 2.2, C.mustard, 0.2).position.y = RH + 0.012;
        propEnd();
      });
    }
  }

  // ---- the lighting: a starburst chandelier by the way in, globe pendants at every height, an arc lamp over the
  // sofa, and the mirror ball parked up over the pit. The room's wash (the floor pools) takes the mood's color.
  const washes: THREE.Mesh[] = [pool(PCX, PCZ, 3.4, C.mustard, 0.15), pool(-4.5, 17.5, 2.4, C.mustard, 0.1), pool(4.5, 17.5, 2.4, C.mustard, 0.1), pool(0, 25.2, 2.8, C.mustard, 0.1)];
  washes[0].position.y = PF + 0.012; // the pit's, on its floor, inside the sofa (squashed to the pit's oval)
  washes[0].scale.y = 0.5;
  washes[3].position.y = RH + 0.012;
  const globeM = new THREE.MeshBasicMaterial({ color: 0xfff3dc, fog: false });
  {
    // chandelier
    propStart('starburst-chandelier', 'starburst chandelier');
    const ch = group(0, WEDGE_H - 0.9, 14.6, 0);
    lamp(0xffcf96, 3.6, 8, 0, -0.1, 0, ch);
    halo(0xffcf96, 2.4, 0, 0, 0, ch, 0.5);
    box(0.03, 0.9, 0.03, brass, 0, 0.45, 0, 0, ch);
    add(new THREE.SphereGeometry(0.16, 12, 8), brass, 0, 0, 0, 0, ch);
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * Math.PI * 2;
      const e = ((k * 7) % 5) / 5 - 0.4;
      const dir = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
      const rod = box(0.02, 0.02, 0.75, brass, dir.x * 0.4, dir.y * 0.4, dir.z * 0.4, 0, ch);
      rod.lookAt(ch.localToWorld(dir.clone().multiplyScalar(2)));
      rod.rotation.set(-Math.asin(dir.y), Math.atan2(dir.x, dir.z), 0, 'YXZ');
      add(new THREE.SphereGeometry(0.05, 8, 6), globeM, dir.x * 0.8, dir.y * 0.8, dir.z * 0.8, 0, ch);
    }
    propEnd();
    // globes
    (
      [
        [-5.0, 15.0, 1.3],
        [5.2, 15.4, 1.0],
        [-2.8, 23.0, 1.6],
        [3.0, 23.2, 1.2],
        [-6.4, 19.0, 0.9],
        [6.2, 21.0, 1.4],
      ] as Array<[number, number, number]>
    ).forEach(([x, z, drop], k) => {
      propStart(`globe-${k + 1}`, `globe pendant ${k + 1}`);
      box(0.012, drop, 0.012, L(0x2a1a10), x, WEDGE_H - drop / 2, z);
      add(new THREE.SphereGeometry(0.26, 14, 10), globeM, x, WEDGE_H - drop - 0.24, z);
      lamp(0xffd9a6, 1.5, 5, x, WEDGE_H - drop - 0.3, z);
      halo(0xffd9a6, 1.4, x, WEDGE_H - drop - 0.24, z);
      add(new THREE.CylinderGeometry(0.05, 0.08, 0.08, 10), brass, x, WEDGE_H - drop + 0.02, z);
      propEnd();
    });
    // the arc lamp: a marble foot by the record wall, a long chrome arc over the sofa, a dome
    propStart('arc-lamp', 'arc lamp');
    const foot = [5.6, 22.9];
    const head = new THREE.Vector3(2.9, 2.55, 21.9);
    // (realism pass) a white marble block with eased edges, a brushed-steel arc, a satin dome lit warm inside
    {
      const sq = new THREE.Shape();
      sq.moveTo(-0.19, -0.19);
      sq.lineTo(0.19, -0.19);
      sq.lineTo(0.19, 0.19);
      sq.lineTo(-0.19, 0.19);
      sq.lineTo(-0.19, -0.19);
      const blockGeo = new THREE.ExtrudeGeometry(sq, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 3 });
      blockGeo.rotateX(-Math.PI / 2);
      const marble = add(blockGeo, satin(0xeeeae3), foot[0], 0.035, foot[1], Math.PI / 4);
      (marble.material as THREE.MeshPhongMaterial).shininess = 60;
    }
    const arc = new THREE.CatmullRomCurve3([new THREE.Vector3(foot[0], 0.3, foot[1]), new THREE.Vector3(foot[0] - 0.2, 2.4, foot[1] - 0.2), new THREE.Vector3(foot[0] - 1.2, 3.3, foot[1] - 0.6), new THREE.Vector3(head.x + 0.4, 3.0, head.z + 0.1), new THREE.Vector3(head.x, head.y + 0.25, head.z)]);
    add(new THREE.TubeGeometry(arc, 90, 0.026, 10, false), satin(0xc4c8cc), 0, 0, 0);
    add(new THREE.SphereGeometry(0.34, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), satin(0xd6dade), head.x, head.y, head.z);
    // the inside of the dome, glowing with the bulb
    add(new THREE.SphereGeometry(0.33, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe9c2, side: THREE.BackSide, fog: false }), head.x, head.y - 0.002, head.z);
    add(new THREE.SphereGeometry(0.12, 16, 10), globeM, head.x, head.y - 0.06, head.z);
    lamp(0xffe2b0, 2.8, 6, head.x, head.y - 0.25, head.z);
    halo(0xffe2b0, 1.3, head.x, head.y - 0.2, head.z, room, 0.45);
    block(foot[0], foot[1], 0.26, 0.26);
    propEnd();
  }
  // the mirror ball: parked up over the pit; it comes down and spins for a run, sparkles sweeping the walls
  const BALL_UP = WEDGE_H - 0.55;
  const BALL_DOWN = 3.1;
  propStart('mirror-ball', 'mirror ball');
  const ball = new THREE.Group();
  ball.position.set(PCX, BALL_UP, PCZ);
  room.add(ball);
  const mirrorCv = document.createElement('canvas');
  mirrorCv.width = 64;
  mirrorCv.height = 32;
  {
    const g = mirrorCv.getContext('2d')!;
    for (let y = 0; y < 32; y += 4) for (let x = 0; x < 64; x += 4) {
      const v = 150 + ((x * 13 + y * 7) % 97);
      g.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
      g.fillRect(x, y, 3, 3);
    }
  }
  const mirrorTex = new THREE.CanvasTexture(mirrorCv);
  mirrorTex.magFilter = THREE.NearestFilter;
  const ballMesh = add(new THREE.SphereGeometry(0.42, 16, 12), new THREE.MeshBasicMaterial({ map: mirrorTex, fog: false }), 0, 0, 0, 0, ball);
  const ballCord = box(0.015, 1, 0.015, L(0x2a1a10), PCX, 0, PCZ);
  const sparkCv = document.createElement('canvas');
  sparkCv.width = 512;
  sparkCv.height = 256;
  {
    const g = sparkCv.getContext('2d')!;
    let s = 5;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.fillRect(Math.floor(r() * 512), Math.floor(r() * 256), 2, 2);
    }
  }
  const sparkTex = new THREE.CanvasTexture(sparkCv);
  sparkTex.magFilter = THREE.NearestFilter;
  sparkTex.minFilter = THREE.NearestFilter;
  const sparkM = new THREE.MeshBasicMaterial({ map: sparkTex, transparent: true, opacity: 0, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const sparks = add(new THREE.SphereGeometry(7.5, 24, 16), sparkM, 0, 0, 0, 0, ball);
  sparks.visible = false;
  const placeBall = (y: number) => {
    ball.position.y = y;
    ballCord.scale.y = WEDGE_H - y - 0.42;
    ballCord.position.y = (WEDGE_H + y + 0.42) / 2;
  };
  placeBall(BALL_UP);
  // Sam's mirror ball model, the sphere standing in till it loads
  dress('discoball', ball, [0.9, 0.9, 0.9], [0, -0.45, 0], 0, [ballMesh], { uniform: true, tint: 0xffffff });
  propEnd();

  // ---- giant lava lamps down the other wall (Sam: real slow-moving lava, after the one on her site, and wax that
  // merges): a pool of wax in the bottom, blobs coming off it and sinking back, joining up and pulling apart. Tap
  // one to switch it off (the wax cools and sinks into the pool, its glow goes) and on again (it warms back up).
  const LAVA: Array<[number, number]> = [
    ['#c4561a', '#ffd27a'],
    ['#8a8f2c', '#f0e68a'],
    ['#a8325a', '#ffb0c8'],
    ['#4a3a8a', '#9ad0ff'],
    ['#e0a526', '#fff3b0'],
  ].map(([w, gl]) => [new THREE.Color(w).getHex(), new THREE.Color(gl).getHex()]);
  type Lamp = {
    glass: THREE.MeshBasicMaterial;
    glassHex: number;
    wax: ReturnType<typeof createLavaWax>['uniforms'];
    motion: ReturnType<typeof createLavaMotion>;
    on: boolean;
    pool: THREE.Mesh;
    poolBase: number;
    light: THREE.PointLight | null;
  };
  const lamps: Lamp[] = [];
  {
    const spots: Array<[number, number]> = [
      [16.95, 2.0], // was by the way in: Sam's fireplace (3x) stands there now
      [18.0, 1.7],
      [19.3, 2.4],
      [20.6, 1.9],
      [22.0, 2.2],
    ];
    spots.forEach(([z, H], k) => {
      const x = -(halfAt(z) - 0.75);
      propStart(`lava-lamp-${k + 1}`, `lava lamp ${k + 1}`);
      const g = group(x, 0, z, 0);
      const R = 0.17 + H * 0.06;
      // the base: a tall cone that flares at its foot and waists in under the glass, in satin brass, turned smooth
      // (it was a 14-sided chrome cone)
      const baseProf = [
        [1.32, 0],
        [1.34, 0.02],
        [1.22, 0.05],
        [1.0, 0.3],
        [0.86, 0.62],
        [0.76, 0.9],
        [0.78, 0.97],
        [0.72, 1],
      ].map(([r, y]) => new THREE.Vector2(R * r, H * 0.24 * y));
      add(new THREE.LatheGeometry(baseProf, 40), lampBrass, 0, 0, 0, 0, g);
      // the glass shows the wax through it: the classic shape, widest a third of the way up, easing in to the neck
      const glassM = new THREE.MeshBasicMaterial({ color: LAVA[k][1], fog: false, transparent: true, opacity: 0.34, depthWrite: false });
      const key = [new THREE.Vector2(R * 0.72, 0), new THREE.Vector2(R * 1.05, H * 0.2), new THREE.Vector2(R * 1.02, H * 0.36), new THREE.Vector2(R * 0.55, H * 0.56), new THREE.Vector2(R * 0.45, H * 0.6)];
      const spline = new THREE.SplineCurve(key);
      const prof = spline.getPoints(11);
      // the wax first (drawn in the glass's shape, inside it), then the glass over it
      const wax = createLavaWax(prof, LAVA[k][0], LAVA[k][1]);
      wax.mesh.position.set(0, H * 0.24, 0);
      g.add(wax.mesh);
      const glass = add(new THREE.LatheGeometry(prof, 40), glassM, 0, H * 0.24, 0, 0, g);
      glass.renderOrder = 2;
      // the cap: a little cone with a lip at the bottom and a rounded top, in the base's brass
      const capProf = [
        [1.0, 0],
        [1.06, 0.04],
        [0.98, 0.1],
        [0.62, 0.86],
        [0.5, 0.95],
        [0.3, 1],
        [0, 1.01],
      ].map(([r, y]) => new THREE.Vector2(R * 0.48 * r, H * 0.16 * y));
      add(new THREE.LatheGeometry(capProf, 40), lampBrass, 0, H * 0.84, 0, 0, g);
      // every other one lights the floor and the wall round it in its color, a slow wobble
      const light = k % 2 === 0 ? lamp(LAVA[k][1], 3.6, 4.4, 0, H * 0.5, 0.25, g, 0.15) : null;
      halo(LAVA[k][1], H * 1.3, 0, H * 0.45, 0, g, 0.75);
      const pl = pool(x + 0.6, z, 1.4, LAVA[k][1], 0.4);
      lamps.push({ glass: glassM, glassHex: LAVA[k][1], wax: wax.uniforms, motion: createLavaMotion(prof, rnd), on: true, pool: pl, poolBase: (pl.material as THREE.MeshBasicMaterial).opacity, light });
      block(x, z, R + 0.08, R + 0.08);
      const hit = { kind: 'note' as const, label: 'Switch the lava lamp off', lines: [] as string[] };
      heroToys.push({
        obj: g,
        hit,
        act: () => {
          const l = lamps[k];
          l.on = !l.on;
          hit.label = l.on ? 'Switch the lava lamp off' : 'Switch the lava lamp on';
          sfx.tick();
        },
      });
      propEnd();
    });
  }

  // ---- the record wall: walnut cubes of LPs down the side wall, a sleeve per game facing out at eye level nearest
  // the way in, plain spines everywhere else. Pull one: it slides out, its game in front; its back has the liner
  // notes (everyone's numbers).
  let crowd: CrowdCounts | null = null;
  const ROWS = 6;
  const CUBE = 0.48;
  const cols: Array<{ x: number; z: number; ry: number; g: THREE.Group }> = [];
  propStart('record-wall', 'the record wall');
  alongWall(1, SHOP_Z + 0.7, RZ - 0.6, 0.52, 0.24).forEach(([x, z]) => {
    const ry = inward(1);
    cols.push({ x, z, ry, g: group(x, 0, z, ry) });
  });
  cols.sort((a, b) => a.z - b.z);
  const slotRows = [2, 1, 3];
  const slots: Array<[number, number]> = [];
  slotRows.forEach((r) => cols.forEach((_, c) => slots.push([c, r])));
  slots.sort((a, b) => cols[a[0]].z - cols[b[0]].z || slotRows.indexOf(a[1]) - slotRows.indexOf(b[1]));
  const byTitle = [...items].sort((a, b) => a.title.localeCompare(b.title));
  const gameAt = new Map<string, StoreItem>();
  slots.slice(0, byTitle.length).forEach(([c, r], i) => gameAt.set(`${c}:${r}`, byTitle[i]));
  const sleeveM = [C.orange, C.mustard, C.avocado, C.cream, C.rust, C.leaf].map((h) => L(h));
  const spineGeo = new THREE.BoxGeometry(1, 1, 1);
  const spineTotal = cols.length * ROWS * 11;
  const spines = new THREE.InstancedMesh(spineGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), spineTotal);
  spines.frustumCulled = false;
  room.add(spines);
  let si = 0;
  const tmp = new THREE.Object3D();
  const SPINE_COLS = [0x2a1a10, 0x5a3420, 0xa8460f, 0xe0a526, 0xefe0c2, 0x8a8f2c, 0x3a3a4a, 0x7a2a2a];
  type Sleeve = { pull: THREE.Group; t: number; out: boolean; since: number; hit: { kind: 'note'; label: string; lines: string[]; read?: Readable } };
  const sleeves: Sleeve[] = [];
  const linerFor = (item: StoreItem): LinerNotes => {
    const c = crowd?.get(item.appId);
    const rare = !!c && c.members === null;
    const most = c?.most ?? null;
    const ms = moodsOf(item.tags);
    return {
      title: item.title,
      moods: ms.length ? ms.map((m) => moodLabel(m)).slice(0, 2).join(' · ') : 'NO MOOD YET',
      members: !c ? 'Not counted yet' : rare ? 'A rare one (under 5)' : `About ${c.members!.toLocaleString('en-US')}`,
      wrap: most === 'unopened' ? 'For most of them, yes' : most === 'opened' ? 'Most have played it' : most === 'split' ? 'About half' : c ? 'Too few to say' : '—',
      shelf: c ? `${c.section}, no. ${c.pos.toLocaleString('en-US')}` : '—',
      note: !c
        ? "The library counts everyone's copies once a day. This one isn't on its shelves yet."
        : rare
          ? 'Only a handful of collections have this one. A deep cut.'
          : most === 'unopened'
            ? "Still in the shrinkwrap for most of them too. Nobody's been in the mood yet. It keeps."
            : most === 'opened'
              ? "Most of the collectors who own it have played it. When the mood comes, you'll be in good company."
              : 'About half the collectors who own it have played it.',
    };
  };
  cols.forEach((col, c) => {
    const g = col.g;
    // the cube frame: uprights and shelves
    box(0.03, ROWS * CUBE + 0.04, 0.42, walnut, -0.26, (ROWS * CUBE) / 2 + 0.02, 0, 0, g);
    for (let r = 0; r <= ROWS; r++) box(0.52, 0.03, 0.42, walnut, 0, 0.02 + r * CUBE, 0, 0, g);
    block(col.x, col.z, 0.27, 0.22, col.ry);
    g.updateMatrix();
    for (let r = 0; r < ROWS; r++) {
      const y = 0.035 + r * CUBE;
      const item = gameAt.get(`${c}:${r}`);
      if (item) {
        const pull = new THREE.Group();
        pull.position.set(0, y, 0.02);
        g.add(pull);
        box(0.42, 0.42, 0.02, sleeveM[(c + r) % sleeveM.length], 0, 0.215, 0.06, 0, pull);
        const game = gameBox(item, 0, 0.04, 0.1, 0, 1.4, pull);
        const hit = { kind: 'note' as const, label: 'Pull a record', lines: [] as string[], read: undefined as Readable | undefined };
        const s: Sleeve = { pull, t: 0, out: false, since: 0, hit };
        sleeves.push(s);
        heroToys.push({
          obj: pull,
          hit,
          act: () => {
            if (s.out) return;
            s.out = true;
            s.t = 0;
            s.since = 0;
            hit.label = 'Liner notes';
            const info = linerFor(item);
            hit.read = { title: 'Liner notes', w: 300, h: 330, draw: (gg, w, h) => drawLinerNotes(gg, w, h, info) };
            sfx.rustle();
          },
        });
        heroToys.push({ obj: game, hit: { kind: 'item', item }, active: () => s.out });
      } else {
        // spines, leaning a little
        let x = -0.22;
        const n = 6 + Math.floor(rnd() * 5);
        for (let k = 0; k < n && si < spineTotal; k++) {
          const wdt = 0.012 + rnd() * 0.012;
          tmp.position.set(x + wdt / 2, y + 0.19, -0.02);
          tmp.rotation.set(0, 0, k === n - 1 ? -0.12 : 0);
          tmp.scale.set(wdt, 0.36, 0.36);
          tmp.updateMatrix();
          spines.setMatrixAt(si, new THREE.Matrix4().multiplyMatrices(g.matrix, tmp.matrix));
          spines.setColorAt(si, new THREE.Color(SPINE_COLS[(c * 7 + r * 3 + k) % SPINE_COLS.length]));
          si++;
          x += wdt + 0.006;
        }
      }
    }
  });
  spines.count = si;
  propEnd();
  roomTicks.push({
    room,
    tick: (dt) => {
      const d = Math.min(dt, 0.1);
      sleeves.forEach((s) => {
        if (!s.out) return;
        s.t += d;
        s.since += d;
        const e = smooth(s.t / 0.5);
        s.pull.position.z = 0.02 + e * 0.38;
        s.pull.rotation.x = -0.12 * e;
        if (s.since > 25) {
          s.out = false;
          s.pull.position.z = 0.02;
          s.pull.rotation.x = 0;
          s.hit.label = 'Pull a record';
          s.hit.read = undefined;
        }
      });
    },
  });
  // a mustard shag rug by the record wall
  propStart('rug-records', 'shag rug (by the records)');
  {
    const rug = shagTex(SEVENTIES.mustard, '#f0b83a', '#c98a1e');
    rug.repeat.set(1.5, 1.5);
    const m = add(new THREE.CircleGeometry(1, 24), L(0xffffff, { map: rug }), 5.4, 0.012, 19.6);
    m.rotation.x = -Math.PI / 2;
    m.scale.set(1.1, 1.9, 1);
  }
  propEnd();

  // ---- by the way in (canvas "Inside: the entry wall"): the phone bench, the coat stand, the console TV, the clock
  const EZ = SHOP_Z + 0.14;
  // the last of the sun reaches right across the room to this wall, round the way out
  {
    const hw = halfAt(SHOP_Z) - 0.05;
    const wall = new THREE.Shape([new THREE.Vector2(-hw, 0), new THREE.Vector2(hw, 0), new THREE.Vector2(hw, 3.2), new THREE.Vector2(-hw, 3.2)]);
    const way = new THREE.Path();
    way.moveTo(-0.75, 0);
    way.lineTo(-0.75, 2.6);
    way.lineTo(0.75, 2.6);
    way.lineTo(0.75, 0);
    wall.holes.push(way);
    const geo = new THREE.ShapeGeometry(wall);
    geo.translate(0, 0, SHOP_Z + 0.132);
    sunOnFloor(kit, geo, 0, APOTHEM_OUT, POSTS, [-PIER, PIER], 7);
  }
  // the phone bench
  propStart('phone-bench', 'phone bench');
  const phone = new THREE.Group();
  /** The handset (it lifts when you pick up) and a rebuild of the cord to follow it. */
  let phoneSet: THREE.Object3D | null = null;
  let phoneCord = () => {};
  const phoneHit = { kind: 'note' as const, label: 'The phone', lines: [] as string[] };
  {
    const b = group(-3.4, 0, EZ + 0.32, 0);
    // (realism pass) a walnut gossip bench: a soft upholstered seat with eased edges, the phone's table with a
    // drawer and a brass pull, on tapered splayed legs
    const softBox = (w: number, h: number, d: number, r: number) => {
      const sh = new THREE.Shape();
      sh.moveTo(-w / 2 + r, -d / 2);
      sh.lineTo(w / 2 - r, -d / 2);
      sh.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
      sh.lineTo(w / 2, d / 2 - r);
      sh.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
      sh.lineTo(-w / 2 + r, d / 2);
      sh.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
      sh.lineTo(-w / 2, -d / 2 + r);
      sh.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
      const g = new THREE.ExtrudeGeometry(sh, { depth: h - 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 3, curveSegments: 6 });
      g.rotateX(-Math.PI / 2);
      g.translate(0, -h / 2 + 0.02, 0);
      return g;
    };
    const walS = L(C.walnut, { flatShading: false });
    add(softBox(0.92, 0.05, 0.42, 0.03), walS, -0.3, 0.4, 0, 0, b);
    add(softBox(0.86, 0.1, 0.38, 0.05), L(C.orange, { flatShading: false }), -0.3, 0.48, 0, 0, b);
    add(softBox(0.56, 0.04, 0.42, 0.02), walS, 0.45, 0.72, 0, 0, b);
    add(softBox(0.5, 0.26, 0.38, 0.01), walS, 0.45, 0.57, 0, 0, b);
    // the drawer's face and its pull
    box(0.44, 0.12, 0.01, L(0x5a3218), 0.45, 0.6, 0.195, 0, b);
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 10), lampBrass, 0.45, 0.6, 0.21, 0, b).rotation.z = Math.PI / 2;
    // tapered legs splayed out to the floor from right under the seat's and the table's undersides, a rail across
    // each end between its pair and one down the middle joining them
    const LEGS: Array<[number, number]> = [
      [-0.68, 0.375],
      [0.64, 0.44],
    ];
    LEGS.forEach(([x, top]) =>
      [-1, 1].forEach((sz) => {
        const out = Math.sign(x);
        strut(b, V(x + out * 0.07, 0, sz * 0.19), V(x, top, sz * 0.15), 0.011, 0.02, walS);
      }),
    );
    LEGS.forEach(([x]) => strut(b, V(x + Math.sign(x) * 0.042, 0.17, -0.168), V(x + Math.sign(x) * 0.042, 0.17, 0.168), 0.011, 0.011, walS, 8));
    strut(b, V(-0.68 - 0.042, 0.17, 0), V(0.64 + 0.042, 0.17, 0), 0.011, 0.011, walS, 8);
    block(-3.4, EZ + 0.32, 0.75, 0.25);
    phone.position.set(0.45, 0.74, 0);
    b.add(phone);
    // (realism pass) a rotary phone in glossy mustard plastic: a sloped body with soft edges, a cream dial with its
    // finger holes, the handset on two cradle prongs, a coiled cord to it
    const plastic = new THREE.MeshPhongMaterial({ color: C.mustard, specular: 0x6a5a40, shininess: 70, emissive: 0x1a1004 });
    {
      const side = new THREE.Shape();
      // its side, front (+) to back: low at the front, sloping up to a high back
      side.moveTo(-0.11, 0);
      side.lineTo(0.11, 0);
      side.lineTo(0.09, 0.06);
      side.lineTo(-0.02, 0.115);
      side.lineTo(-0.1, 0.115);
      side.lineTo(-0.11, 0);
      const body = new THREE.ExtrudeGeometry(side, { depth: 0.17, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.018, bevelSegments: 3 });
      body.translate(0, 0, -0.085);
      // (its side shape's x is front to back: turned so the front faces the phone's +z)
      body.rotateY(-Math.PI / 2);
      add(body, plastic, 0, 0.018, 0, 0, phone);
    }
    // the dial on the sloped front, tipped toward you
    const dial = sub(phone, 0, 0.12, 0.05);
    dial.rotation.x = 0.47;
    add(new THREE.CylinderGeometry(0.058, 0.058, 0.008, 32), L(0xf4ecdc, { flatShading: false }), 0, 0, 0, 0, dial);
    for (let k = 0; k < 10; k++) {
      const a = -0.9 + (k / 10) * Math.PI * 1.6;
      add(new THREE.CylinderGeometry(0.008, 0.008, 0.01, 10), L(0x2a2218), Math.cos(a) * 0.04, 0.002, Math.sin(a) * 0.04, 0, dial);
    }
    add(new THREE.CylinderGeometry(0.016, 0.016, 0.011, 16), L(C.mustard), 0, 0.001, 0, 0, dial);
    // the cradle's prongs
    [-1, 1].forEach((sd) => add(new THREE.CylinderGeometry(0.012, 0.014, 0.035, 10), plastic, sd * 0.07, 0.15, -0.06, 0, phone));
    // the handset: a grip with an ear cup and a mouth cup, lying across the prongs
    const handset = sub(phone, 0, 0.175, -0.06);
    const grip = add(new THREE.CapsuleGeometry(0.022, 0.16, 6, 12), plastic, 0, 0, 0, 0, handset);
    grip.rotation.z = Math.PI / 2;
    [-1, 1].forEach((sd) => {
      const cup = add(new THREE.CylinderGeometry(0.034, 0.028, 0.04, 20), plastic, sd * 0.1, -0.02, 0, 0, handset);
      cup.rotation.z = sd * 0.25;
    });
    // the coiled cord from the body's side down and back up to the handset's end (rebuilt when it's picked up)
    const cordM = L(0x9a7410, { flatShading: false });
    const cord = new THREE.Mesh(new THREE.BufferGeometry(), cordM);
    phone.add(cord);
    const cordFrom = new THREE.Vector3(-0.12, 0.04, 0);
    const cordTo = new THREE.Vector3();
    phoneCord = () => {
      cordTo.set(-0.12, -0.02, 0).applyMatrix4(handset.matrix);
      const pts: THREE.Vector3[] = [];
      const N = 90;
      const sag = Math.max(0.05, 0.16 - cordFrom.distanceTo(cordTo) * 0.3);
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const c = cordFrom.clone().lerp(cordTo, t);
        c.y -= Math.sin(Math.PI * t) * sag;
        c.x -= Math.sin(Math.PI * t) * 0.05;
        // the coil: a little loop round the line every 2 cm
        const w = t * 36 * Math.PI;
        c.y += Math.cos(w) * 0.008;
        c.z += Math.sin(w) * 0.008;
        pts.push(c);
      }
      cord.geometry.dispose();
      cord.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N * 2, 0.0035, 4, false);
    };
    phoneSet = handset;
    phoneCord();
    propEnd();
    // a framed abstract print: over the two-seat bench by the way in, since the back wall's all glass now
    propStart('sun-print', 'framed sun print');
    const art = document.createElement('canvas');
    art.width = 96;
    art.height = 72;
    const ag = art.getContext('2d')!;
    ag.fillStyle = '#efe0c2';
    ag.fillRect(0, 0, 96, 72);
    ag.fillStyle = SEVENTIES.orange;
    ag.beginPath();
    ag.arc(30, 30, 20, 0, Math.PI * 2);
    ag.fill();
    ag.fillStyle = SEVENTIES.avocado;
    ag.beginPath();
    ag.arc(58, 48, 22, Math.PI, 0);
    ag.fill();
    ag.fillStyle = SEVENTIES.mustard;
    ag.fillRect(14, 54, 66, 6);
    const at = new THREE.CanvasTexture(art);
    at.colorSpace = THREE.SRGBColorSpace;
    box(1.12, 0.86, 0.04, darkWood, -3.2, 1.95, EZ + 0.02);
    add(planeGeo(1.0, 0.75), L(0xffffff, { map: at }), -3.2, 1.95, EZ + 0.045);
  }
  propEnd();
  const LINES = ["Hello? Is the mood there? No? I'll hold.", 'Your backlog called. It says no rush.', 'Wrong number. Unless you fancy a story.', "It's the lamps. They want to know what you're playing.", 'Just checking in. Take your time.'];
  let ringT = -1;
  let nextRing = 40;
  let lineK = 0;
  let saidT = -1;
  let hereT = -100;
  let clock = 0;
  heroToys.push({
    obj: phone,
    hit: phoneHit,
    act: () => {
      ringT = -1;
      phoneHit.label = LINES[lineK++ % LINES.length];
      saidT = 0;
      sfx.blip();
    },
  });
  // the coat stand
  propStart('coat-stand', 'coat stand');
  {
    // (realism pass) a turned walnut pole on three splayed legs, brass hooks, a felt hat and a scarf over a hook
    const cs = group(-1.75, 0, EZ + 0.4, 0);
    const wal = L(C.walnut, { flatShading: false });
    add(new THREE.CylinderGeometry(0.022, 0.03, 1.72, 16), wal, 0, 0.95, 0, 0, cs);
    add(new THREE.SphereGeometry(0.04, 16, 10), wal, 0, 1.83, 0, 0, cs);
    // three legs splayed out to the floor from a collar low on the pole
    [0, 1, 2].forEach((k) => {
      const a = (k / 3) * Math.PI * 2 + 0.3;
      strut(cs, V(Math.cos(a) * 0.3, 0.01, Math.sin(a) * 0.3), V(Math.cos(a) * 0.025, 0.36, Math.sin(a) * 0.025), 0.012, 0.022, wal);
      add(new THREE.SphereGeometry(0.016, 10, 8), lampBrass, Math.cos(a) * 0.3, 0.014, Math.sin(a) * 0.3, 0, cs);
    });
    add(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 16), wal, 0, 0.36, 0, 0, cs);
    // the hooks: two tiers of brass, each an arm angling up out of the pole with a ball on the end
    const hookTip: THREE.Vector3[] = [];
    [1.72, 1.52].forEach((y, tier) =>
      [0, 1, 2, 3].forEach((k) => {
        const a = (k / 4) * Math.PI * 2 + tier * 0.78;
        const tip = V(Math.cos(a) * 0.13, y + 0.06, Math.sin(a) * 0.13);
        strut(cs, V(Math.cos(a) * 0.02, y - 0.03, Math.sin(a) * 0.02), tip, 0.009, 0.007, lampBrass, 8);
        add(new THREE.SphereGeometry(0.016, 10, 8), lampBrass, tip.x, tip.y, tip.z, 0, cs);
        hookTip.push(tip);
      }),
    );
    // a rust felt hat hung off a top hook by its brim, tipped forward the way a hat hangs (Sam: not sat square on
    // the top)
    const h0 = hookTip[0];
    const hat = sub(cs, h0.x + 0.07, h0.y - 0.13, h0.z);
    hat.rotation.set(0.15, 0, -1.25);
    const felt = L(C.rust, { flatShading: false });
    add(new THREE.CylinderGeometry(0.085, 0.1, 0.11, 24), felt, 0, 0.055, 0, 0, hat);
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.012, 32), felt, 0, 0.004, 0, 0, hat);
    add(new THREE.TorusGeometry(0.1, 0.008, 6, 32), L(0x3a1a08), 0, 0.02, 0, 0, hat).rotation.x = Math.PI / 2;
    // an avocado scarf hung over a lower hook, its two ends hanging
    [-1, 1].forEach((sd) => {
      const pts = [new THREE.Vector3(0.11, 1.55, 0), new THREE.Vector3(0.14 + sd * 0.02, 1.4, sd * 0.03), new THREE.Vector3(0.15 + sd * 0.03, 1.15, sd * 0.05), new THREE.Vector3(0.14 + sd * 0.04, 0.95 + sd * 0.06, sd * 0.06)];
      const tail = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.03, 6, false), L(C.avocado, { flatShading: false }), 0, 0, 0, 0, cs);
      tail.scale.z = 0.5;
    });
    block(-1.75, EZ + 0.4, 0.18, 0.18);
  }
  propEnd();
  // the console TV
  let tvCh = 0;
  let tvMood = moodLabel(mood);
  const tvCv = document.createElement('canvas');
  tvCv.width = 96;
  tvCv.height = 72;
  const tvTex = new THREE.CanvasTexture(tvCv);
  tvTex.colorSpace = THREE.SRGBColorSpace;
  tvTex.magFilter = THREE.NearestFilter;
  const drawTvNow = (t: number) => {
    drawTv(tvCv.getContext('2d')!, 96, 72, tvCh, tvMood, t);
    tvTex.needsUpdate = true;
  };
  drawTvNow(0);
  propStart('console-tv', 'console TV');
  {
    const tv = group(3.4, 0, EZ + 0.4, 0);
    box(1.6, 0.8, 0.55, walnut, 0, 0.6, 0, 0, tv);
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => box(0.05, 0.22, 0.05, darkWood, sx * 0.7, 0.1, sz * 0.2, 0, tv)));
    box(0.82, 0.62, 0.03, L(0x1b1410), -0.3, 0.62, 0.27, 0, tv);
    const scr = add(planeGeo(0.72, 0.54), new THREE.MeshBasicMaterial({ map: tvTex, fog: false }), -0.3, 0.62, 0.29, 0, tv);
    lamp(0x9ad8ff, 1.3, 3.4, -0.3, 0.7, 0.7, tv, 0.35);
    add(planeGeo(0.5, 0.6), L(0x3a2214), 0.48, 0.62, 0.28, 0, tv);
    add(new THREE.CylinderGeometry(0.15, 0.12, 0.22, 10), L(C.orange), 0.5, 1.11, 0, 0, tv);
    add(new THREE.SphereGeometry(0.28, 10, 8), L(C.leaf), 0.5, 1.38, 0, 0, tv);
    block(3.4, EZ + 0.4, 0.82, 0.3);
    heroToys.push({
      obj: scr,
      hit: { kind: 'note', label: 'Change the channel', lines: [] },
      act: () => {
        tvCh++;
        drawTvNow(0);
        sfx.channel();
      },
    });
    // a floating shelf above it, pothos trailing off
    box(1.6, 0.05, 0.26, walnut, 3.4, 2.1, EZ + 0.13);
    [2.9, 3.5, 4.0].forEach((x, k) => {
      add(new THREE.CylinderGeometry(0.1, 0.08, 0.18, 10), L([C.cream, C.orange, C.avocado][k]), x, 2.22, EZ + 0.13);
      if (k !== 1)
        for (let v = 0; v < 3; v++) {
          const vine = add(new THREE.CapsuleGeometry(0.05, 0.3 + v * 0.15, 3, 6), L(C.leafLight), x + (v - 1) * 0.07, 2.0 - v * 0.12, EZ + 0.2);
          vine.rotation.z = (v - 1) * 0.15;
        }
    });
  }
  propEnd();
  // the starburst clock, beside the porch
  const clockCv = document.createElement('canvas');
  clockCv.width = 64;
  clockCv.height = 64;
  const clockTex = new THREE.CanvasTexture(clockCv);
  clockTex.colorSpace = THREE.SRGBColorSpace;
  const tickClock = () => {
    drawClockFace(clockCv.getContext('2d')!, 64, 64, new Date());
    clockTex.needsUpdate = true;
  };
  tickClock();
  propStart('clock', 'starburst clock');
  {
    const [cx, cy] = [-2.1, 2.3];
    kit.soundAt('clock', cx, EZ);
    add(planeGeo(1.0, 1.0), new THREE.MeshLambertMaterial({ map: sunburstMirrorTex(SEVENTIES.mustard, '#fff3dc'), transparent: true, alphaTest: 0.5 }), cx, cy, EZ + 0.02);
    add(new THREE.CircleGeometry(0.18, 20), new THREE.MeshBasicMaterial({ map: clockTex, transparent: true }), cx, cy, EZ + 0.04);
  }
  propEnd();
  // a round shag rug just inside the door
  propStart('rug-door', 'shag rug (by the door)');
  {
    const rug = shagTex(SEVENTIES.mustard, '#f0b83a', '#c98a1e');
    rug.repeat.set(1.2, 1.2);
    const m = add(new THREE.CircleGeometry(1.1, 24), L(0xffffff, { map: rug }), 0, 0.012, SHOP_Z + 1.1);
    m.rotation.x = -Math.PI / 2;
    m.scale.set(1.2, 0.7, 1);
  }
  propEnd();

  // ---- plants everywhere: big ones in pots in the corners, ferns and pothos in macramé at every height
  // big plants in pots: Sam's 70s plants (a monstera in an orange pot, a bird of paradise in glass), a code-built
  // pot plant standing in till they load
  const pot = (x: number, z: number, y: number, s: number, hex: number, model: '70s-plant1' | '70s-plant2') => {
    const stand: THREE.Object3D[] = [add(new THREE.CylinderGeometry(0.28 * s, 0.22 * s, 0.5 * s, 12), L(hex), x, y + 0.25 * s, z)];
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      const leaf = add(new THREE.SphereGeometry(0.28 * s, 8, 6), L(k % 2 ? C.leaf : C.leafLight), x + Math.cos(a) * 0.22 * s, y + (0.9 + (k % 3) * 0.35) * s, z + Math.sin(a) * 0.22 * s);
      leaf.scale.set(0.8, 1.3, 0.5);
      leaf.rotation.y = a;
      stand.push(leaf);
    }
    stand.push(add(new THREE.CylinderGeometry(0.03 * s, 0.04 * s, 0.9 * s, 6), L(0x5a3a1a), x, y + 0.85 * s, z));
    dress(model, room, [0.9 * s, 1.5 * s, 0.9 * s], [x, y, z], rnd() * Math.PI * 2, stand, { uniform: true, tint: 0xffffff });
    block(x, z, 0.3 * s, 0.3 * s);
  };
  kit.prop('plant-1', 'bird of paradise (back left)', () => pot(halfAt(26.6) - 0.7, 26.6, RH, 1.6, C.orange, '70s-plant2'));
  kit.prop('plant-2', 'monstera (back right)', () => pot(-(halfAt(26.6) - 0.7), 26.6, RH, 1.5, C.cream, '70s-plant1'));
  kit.prop('plant-3', 'monstera (by the door)', () => pot(4.7, SHOP_Z + 0.6, 0, 1.3, C.orange, '70s-plant1'));
  kit.prop('plant-4', 'bird of paradise (by the lamps)', () => pot(-(halfAt(23.2) - 0.8), 23.2, 0, 1.2, C.mustard, '70s-plant2'));
  // ferns and pothos in macramé at every height (Sam, 2026-12-11: they read as cacti; now the pothos trails down in
  // long strands and the ferns arch over their pots, and they sway a little in the warm air)
  const leafGeo = (() => {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.bezierCurveTo(0.045, 0.01, 0.05, 0.05, 0, 0.085);
    sh.bezierCurveTo(-0.05, 0.05, -0.045, 0.01, 0, 0);
    return new THREE.ShapeGeometry(sh, 2);
  })();
  const frondTex = (() => {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 128;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, 32, 128);
    for (let y = 4; y < 124; y += 5) {
      const w = 14 * Math.sin((y / 128) * Math.PI) + 2;
      g.fillStyle = y % 10 ? '#4f7a2a' : '#6b9a36';
      g.beginPath();
      g.moveTo(16, y);
      g.lineTo(16 - w, y + 5);
      g.lineTo(16, y + 3);
      g.lineTo(16 + w, y + 5);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#3a5a1e';
    g.fillRect(15, 0, 2, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    return t;
  })();
  const frondM = new THREE.MeshLambertMaterial({ map: frondTex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
  /** A frond: a strip along a curve that arches up out of the pot and over, tapering. */
  const frondGeo = (len: number) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const N = 10;
    for (let n = 0; n <= N; n++) {
      const u = n / N;
      const y = Math.sin(u * Math.PI * 0.85) * len * 0.35 - u * u * len * 0.55;
      const x = u * len * 0.8;
      const w = 0.09 * (1 - u * 0.6);
      pos.push(x, y, -w, x, y, w);
      uv.push(0, 1 - u, 1, 1 - u);
    }
    const idx: number[] = [];
    for (let n = 0; n < N; n++) idx.push(n * 2, n * 2 + 1, n * 2 + 2, n * 2 + 1, n * 2 + 3, n * 2 + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const swayers: Array<{ g: THREE.Object3D; ph: number }> = [];
  const macrame = (x: number, z: number, drop: number, fern: boolean) => {
    box(0.012, drop, 0.012, L(C.cream), x, WEDGE_H - drop / 2, z);
    const y = WEDGE_H - drop;
    const plant = group(x, y, z, rnd() * Math.PI * 2);
    swayers.push({ g: plant, ph: rnd() * 6.3 });
    // the hanger: four cords down to a knot, a fringe under the pot
    [0, 1, 2, 3].forEach((k) => {
      const a = (k / 4) * Math.PI * 2;
      const cord = box(0.01, 0.5, 0.01, L(C.cream), Math.cos(a) * 0.1, -0.22, Math.sin(a) * 0.1, 0, plant);
      cord.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    });
    add(new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), L(fern ? C.rust : C.cream, { side: THREE.DoubleSide }), 0, -0.42, 0, 0, plant);
    for (let k = 0; k < 8; k++) box(0.012, 0.28, 0.012, L(C.cream), Math.cos(k) * 0.05, -0.75, Math.sin(k) * 0.05, 0, plant);
    if (fern) {
      // fronds arching up out of the pot and over its rim, all the way round
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2 + rnd() * 0.3;
        const f = add(frondGeo(0.55 + rnd() * 0.35), frondM, Math.cos(a) * 0.05, -0.44, Math.sin(a) * 0.05, -a, plant);
        f.rotation.z = (rnd() - 0.3) * 0.3;
      }
      return;
    }
    // pothos: strands trailing down from the rim, heart-shaped leaves along them, alternate sides
    const strands = 7;
    const perStrand = 18;
    const leaves = new THREE.InstancedMesh(leafGeo, L(C.leaf, { side: THREE.DoubleSide }), strands * perStrand);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const col = new THREE.Color();
    let n = 0;
    for (let s0 = 0; s0 < strands; s0++) {
      const a = (s0 / strands) * Math.PI * 2 + rnd() * 0.4;
      const len = 0.6 + rnd() * 1.1;
      const out = 0.18 + rnd() * 0.08;
      const pts = [0, 0.3, 0.65, 1].map((u) => new THREE.Vector3(Math.cos(a) * (out + u * 0.12), -0.4 - u * len, Math.sin(a) * (out + u * 0.12)));
      const vine = new THREE.CatmullRomCurve3(pts);
      add(new THREE.TubeGeometry(vine, 10, 0.006, 3, false), L(C.leaf), 0, 0, 0, 0, plant);
      for (let k = 0; k < perStrand; k++) {
        const u = (k + 0.5) / perStrand;
        if (u * len > len) break;
        const p = vine.getPointAt(u);
        const side = k % 2 ? 1 : -1;
        e.set(-0.4 + rnd() * 0.3, a + side * 0.9 + Math.PI / 2, side * 0.6);
        q.setFromEuler(e);
        const sc = 0.9 + rnd() * 0.5 - u * 0.25;
        m4.compose(p, q, new THREE.Vector3(sc, sc, sc));
        leaves.setMatrixAt(n, m4);
        leaves.setColorAt(n, col.setHex(k % 3 ? C.leaf : C.leafLight));
        n++;
      }
    }
    leaves.count = n;
    plant.add(leaves);
  };
  (
    [
      [-4.6, 13.4, 1.6],
      [5.9, 16.6, 1.1],
      [-6.6, 17.0, 1.5],
      [-1.6, 24.6, 1.3],
      [1.8, 24.8, 1.0],
      [6.6, 24.0, 1.6],
    ] as Array<[number, number, number]>
  ).forEach(([x, z, d], k) => kit.prop(`macrame-${k + 1}`, `hanging plant ${k + 1}`, () => macrame(x, z, d, k % 3 === 1)));
  roomTicks.push({ room, tick: (_d, t) => swayers.forEach((sw) => (sw.g.rotation.z = Math.sin(t * 0.6 + sw.ph) * 0.03)) });

  // ---- little lava lamps (the den's own, plain code, no wax shader: blobs bobbing in tinted glass) on the
  // sideboard and the XL PC; Sam can move them
  {
    const little: Array<{ blobs: THREE.Mesh[]; ph: number; H: number }> = [];
    (
      [
        [-6.95, RH + 0.57, APOTHEM_OUT - 0.45, '#c4561a', '#ffd27a'],
        [-5.85, RH + 0.57, APOTHEM_OUT - 0.45, '#4a3a8a', '#9ad0ff'],
        [-1.0, RH + 1.26, 26.3, '#a8325a', '#ffb0c8'],
      ] as Array<[number, number, number, string, string]>
    ).forEach(([x, y, z, wax, gl], k) => {
      kit.prop(`little-lava-${k + 1}`, `little lava lamp ${k + 1}`, () => {
        const g = group(x, y, z, 0);
        const H = 0.5;
        add(new THREE.CylinderGeometry(0.05, 0.085, 0.12, 12), chrome, 0, 0.06, 0, 0, g);
        add(new THREE.LatheGeometry([new THREE.Vector2(0.05, 0), new THREE.Vector2(0.075, 0.1), new THREE.Vector2(0.07, 0.18), new THREE.Vector2(0.035, 0.28)], 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(gl), transparent: true, opacity: 0.45, depthWrite: false, fog: false }), 0, 0.12, 0, 0, g);
        add(new THREE.CylinderGeometry(0.03, 0.04, 0.06, 10), chrome, 0, 0.43, 0, 0, g);
        const blobs = [0, 1, 2].map((b) => add(new THREE.SphereGeometry(0.03 + b * 0.008, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(wax), fog: false }), 0, 0.16, 0, 0, g));
        halo(new THREE.Color(gl).getHex(), 0.7, 0, 0.26, 0, g, 0.45);
        little.push({ blobs, ph: k * 2.1, H });
      });
    });
    roomTicks.push({
      room,
      tick: (_d, t) =>
        little.forEach((l) =>
          l.blobs.forEach((b, i) => {
            const u = 0.5 + 0.5 * Math.sin(t * (0.35 + i * 0.13) + l.ph + i * 2);
            b.position.y = 0.15 + u * 0.22;
            b.scale.y = 1 + 0.4 * Math.sin(t * 0.7 + i);
          }),
        ),
    });
  }

  // ---- the egg chair (Sam's, on its own foot; a hanging one stands in): click to sit in it; it turns slowly round;
  // any step gets you out. Sam can move it in arrange mode; the ride goes wherever it is and faces the way it faces.
  // Where the bird of paradise by the lamps stood, brought out from the corner (Sam, 2026-12-14: the chair there,
  // that plant hidden for now; then out from the wall a bit), clear of the bar stools and the lamps.
  const EGG = new THREE.Vector3(-7.4, 0, 22.5);
  propStart('egg-chair', 'egg chair');
  const egg = new THREE.Group();
  egg.position.set(EGG.x, 0, EGG.z);
  room.add(egg);
  const eggSwing = new THREE.Group();
  let chain: THREE.Mesh;
  /** Sam's egg chair is in: it stands on its foot, so it only swivels. */
  let onFoot = false;
  eggSwing.position.y = WEDGE_H;
  egg.add(eggSwing);
  {
    chain = box(0.03, WEDGE_H - 1.95, 0.03, chrome, 0, -(WEDGE_H - 1.95) / 2, 0, 0, eggSwing);
    const wicker = document.createElement('canvas');
    wicker.width = 16;
    wicker.height = 16;
    const wg2 = wicker.getContext('2d')!;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      wg2.fillStyle = (x + y) % 4 < 2 ? '#c9a06a' : '#a8804a';
      wg2.fillRect(x, y, 1, 1);
    }
    const wt = new THREE.CanvasTexture(wicker);
    wt.wrapS = wt.wrapT = THREE.RepeatWrapping;
    wt.repeat.set(6, 4);
    // a shell with its opening turned toward the pit
    const shell = add(new THREE.SphereGeometry(0.68, 18, 14, Math.PI * 0.32, Math.PI * 1.36), L(0xffffff, { map: wt, side: THREE.DoubleSide }), 0, -(WEDGE_H - 1.2), 0, 0, eggSwing);
    shell.scale.set(1, 1.25, 1);
    shell.rotation.y = Math.atan2(PCX - EGG.x, PCZ - EGG.z) + Math.PI / 2;
    const cushion = add(new THREE.SphereGeometry(0.42, 12, 8), L(C.orange), 0, -(WEDGE_H - 0.95), 0, 0, eggSwing);
    cushion.scale.set(1, 0.45, 1);
    block(EGG.x, EGG.z, 0.6, 0.6);
    // Sam's egg chair stands on its own foot, so its chain goes; it swivels instead of swinging
    dress('70s-eggchair', eggSwing, [1.1, 1.6, 0.95], [0, -WEDGE_H, 0], Math.atan2(PCX - EGG.x, PCZ - EGG.z), [chain, shell, cushion], {
      uniform: true,
      onModel: () => (onFoot = true),
    });
  }
  propEnd();
  const SEAT_EYE = 1.35;
  const ride = { on: false, phase: 'in' as 'in' | 'sit' | 'out', t: 0, fx: 0, fz: 0, fy: EYE, th: 0 };
  /** Which way it faces as built (at the pit); arrange mode may have turned it since. */
  const FACE0 = Math.atan2(PCX - EGG.x, PCZ - EGG.z);
  let faceTh = FACE0;
  const eggAt = new THREE.Vector3();
  const eggDir = new THREE.Vector3();
  const roomInv = new THREE.Matrix4();
  /** Where the chair is now and which way it faces, in the room (wherever Sam's put it). */
  const placeEgg = () => {
    egg.updateWorldMatrix(true, false);
    roomInv.copy(room.matrixWorld).invert();
    eggAt.setFromMatrixPosition(egg.matrixWorld).applyMatrix4(roomInv);
    eggDir.set(Math.sin(FACE0), 0, Math.cos(FACE0)).transformDirection(egg.matrixWorld).transformDirection(roomInv);
    faceTh = Math.atan2(eggDir.x, eggDir.z);
  };
  let wader: [number, number] | null = null;
  const frame = (lx: number, ly: number, lz: number, th: number, pitch: number): DriveFrame => {
    const [x, z] = toWorld(lx, lz);
    return { x, y: ly, z, yaw: kit.yawToWorld(th), pitch };
  };
  heroToys.push({
    obj: egg,
    hit: { kind: 'note', label: 'Sit in the egg chair', lines: [] },
    active: () => !ride.on,
    act: () => {
      placeEgg();
      const [fx, fz] = wader ?? [eggAt.x + Math.sin(faceTh) * 1.2, eggAt.z + Math.cos(faceTh) * 1.2];
      Object.assign(ride, { on: true, phase: 'in', t: 0, fx, fz, fy: EYE + floorAt(fx, fz), th: Math.atan2(eggAt.x - fx, eggAt.z - fz) });
      sfx.rustle();
    },
  });
  kit.walk.drive = (dt, interrupt) => {
    if (!ride.on) return null;
    ride.t += Math.min(dt, 0.1);
    const out = new THREE.Vector2(eggAt.x + Math.sin(faceTh) * 1.1, eggAt.z + Math.cos(faceTh) * 1.1);
    if (ride.phase === 'in') {
      const e = smooth(ride.t / 1.0);
      if (ride.t >= 1.0) Object.assign(ride, { phase: 'sit', t: 0 });
      const th = ride.th + (faceTh - ride.th) * e;
      return frame(ride.fx + (eggAt.x - ride.fx) * e, ride.fy + (SEAT_EYE - ride.fy) * e, ride.fz + (eggAt.z - ride.fz) * e, th, -0.05 * e);
    }
    if (ride.phase === 'sit') {
      if (interrupt && ride.t > 0.4) {
        Object.assign(ride, { phase: 'out', t: 0 });
        sfx.rustle();
      }
      // you turn slowly round and back, swaying
      const th = faceTh + Math.sin(ride.t * 0.35) * 0.9;
      eggSwing.rotation.y = Math.sin(ride.t * 0.35) * 0.9;
      eggSwing.rotation.z = onFoot ? 0 : Math.sin(ride.t * 1.1) * 0.04;
      return frame(eggAt.x + (onFoot ? 0 : Math.sin(ride.t * 1.1) * 0.05), SEAT_EYE + Math.sin(ride.t * 2.2) * 0.02, eggAt.z, th, -0.08);
    }
    const e = smooth(ride.t / 0.6);
    eggSwing.rotation.y *= 1 - e;
    eggSwing.rotation.z = 0;
    if (ride.t >= 0.6) {
      ride.on = false;
      wader = [out.x, out.y];
      lastY = EYE;
    }
    return frame(eggAt.x + (out.x - eggAt.x) * e, SEAT_EYE + (EYE - SEAT_EYE) * e, eggAt.z + (out.y - eggAt.z) * e, faceTh, 0);
  };

  // ---- walking: down into the pit (steps at the front), up onto the raised back; the room takes your step near them
  kit.walk.step = (x, z, mx, mz, r) => {
    const [px, pz] = kit.toLocal(x, z);
    const [nx, nz] = kit.toLocal(x + mx, z + mz);
    hereT = clock;
    const far = (lx: number, lz: number) => inset(lx, lz) < -0.5 && lz < RZ - 0.9;
    if (far(px, pz) && far(nx, nz) && Math.abs(lastY - EYE) < 0.01) {
      wader = [px, pz];
      return null;
    }
    let tx = x + mx;
    let tz = z + mz;
    const stuck = kit.blockedAt(x, z, r);
    if (!stuck && kit.blockedAt(tx, z, r)) tx = x;
    if (!stuck && kit.blockedAt(tx, tz, r)) tz = z;
    const [lx, lz] = kit.toLocal(tx, tz);
    wader = [lx, lz];
    const want = EYE + floorAt(lx, lz);
    lastY += (want - lastY) * 0.3;
    if (Math.abs(want - lastY) < 0.005) lastY = want;
    return { x: tx, z: tz, y: lastY, turn: 0 };
  };

  // ---- the run (the machine): drop the needle or press the button. The lamps bubble, the mirror ball comes down and
  // spins, the light slides through every mood faster and faster, settles on the room's, and the
  // game rises off the record player on the coffee table.
  pedGate.on = true;
  const RUN = 9.4;
  const REVEAL = 8.6;
  let runT = -1;
  let everRun = false;
  let given: StoreItem | undefined;
  const moodIds = MOODS.map((m) => m.id);
  let dialK = Math.max(0, moodIds.indexOf(mood ?? 'story'));
  const washTo = (hex: number) => {
    washes.forEach((w) => (w.material as THREE.MeshBasicMaterial).color.setHex(hex));
    const c = new THREE.Color(hex);
    warm.forEach(([l, base]) => l.color.copy(base).lerp(c, 0.3));
  };
  // the floor washes fade back when the lamps are the light (they'd glow under nothing)
  const washBase = washes.map((w) => (w.material as THREE.MeshBasicMaterial).opacity);
  const setMood = (k: number) => {
    dialK = ((k % moodIds.length) + moodIds.length) % moodIds.length;
    const hex = MOOD_HEX[moodIds[dialK]];
    washTo(hex);
    sparkM.color.setHex(hex);
    globeM.color.setHex(new THREE.Color(0xfff3dc).lerp(new THREE.Color(hex), 0.5).getHex());
  };
  setMood(dialK);
  let dialAim = 0;
  heroToys.push({
    obj: dial,
    hit: { kind: 'note', label: 'Turn the mood knob', lines: [] },
    act: () => {
      setMood(dialK + 1);
      if (runT < 0) showReady();
      sfx.tick(1.2);
    },
  });
  // the screen between runs: ready, and the knob's mood
  const showReady = () => drawScreen(['READY.', `> MOOD: ${moodLabel(moodIds[dialK])}`, '> '], true);
  let screenLines: string[] = [];
  const say = (line: string) => {
    screenLines.push(line);
    drawScreen(screenLines, true);
  };
  const startRun = () => {
    if (runT >= 0) return;
    runT = 0;
    pedGate.sink?.();
    screenLines = ['> RUN MOOD'];
    say('LOADING FROM TAPE...');
    returnKey.position.y -= 0.05;
    window.setTimeout(() => (returnKey.position.y += 0.05), 250);
    sfx.thump();
    sfx.whirr();
  };
  pedGate.start = startRun;
  pedGate.stand = buildMoodPlayer(kit, () => runT, REVEAL);
  showReady();
  heroToys.push({ obj: returnKey, hit: { kind: 'note', label: 'Press RETURN', lines: [] }, active: () => runT < 0, act: startRun });

  // the board: on the back wall over the mirror; its last line, your records against everyone's
  const rows = kit.purposeRows();
  const board = kit.flapBoard(rows, [0, 4.45, APOTHEM_OUT - 0.12], { width: 3.0, hang: false });
  const shortT = (t: string) => t.replace(/[^\x20-\x7e]/g, '').toUpperCase();
  libraryCounts(items.map((i) => i.appId)).then((counts) => {
    if (!counts.size) return;
    crowd = counts;
    let opened = 0;
    let unopened = 0;
    items.forEach((i) => {
      const m = counts.get(i.appId)?.most;
      if (m === 'opened') opened++;
      else if (m === 'unopened') unopened++;
    });
    if (!opened && !unopened) return;
    const n = items.length;
    rows[2] = opened >= unopened ? (`MOST MEMBERS OPENED ${opened} OF ${n}`.length <= 28 ? `MOST MEMBERS OPENED ${opened} OF ${n}` : `MEMBERS OPENED ${opened} OF ${n}`) : `${unopened} OF ${n} UNOPENED BY MOST`;
    if (board.seen) board.flapTo(rows);
  });
  let lastFlap = -1;
  const tickFlaps = (r: number) => {
    if (r >= 0 && lastFlap < 0) board.flapTo([WHY_ROOMS[ri].name, 'RUNNING. PLEASE STAND BY', `${items.length} RECORDS`]);
    if (r >= REVEAL && lastFlap < REVEAL && given) board.flapTo([WHY_ROOMS[ri].name, rows[1], `OUT: ${shortT(given.title)}`]);
    lastFlap = r;
  };

  // Bob's beat: round the front of the room in a wide collar, with a watering can
  {
    const prop = new THREE.Group();
    moodOutfit(kit, prop);
    beats[ri] = {
      path: ([[-3.2, 15.4], [0, 14.6], [3.4, 15.4], [5.4, 17.4], [5.0, 23.0], [-4.8, 23.1], [-5.6, 17.6]] as Array<[number, number]>).map(([x, z]) => toWorld(x, z)),
      prop,
      machine: toWorld(0, HZ),
      run: () => runT,
      greet: [
        `The mood room! ${items.length} ${items.length === 1 ? 'game' : 'games'} waiting for the right evening. I water the plants till it comes!`,
        'Press RETURN on the big computer! Or sink into the pit for a bit. Both count!',
        'The phone rings sometimes! Nobody knows who it is. I always pick up!',
      ],
    };
  }

  roomTicks.push({
    room,
    tick: (dt, t) => {
      const d = Math.min(dt, 0.1);
      clock = t;
      const lit = kit.lampLevel();
      // the supergraphic's wave rolls slowly along the walls (faster through a run)
      swell?.(t, runT > 0.8);
      washes.forEach((w, i) => ((w.material as THREE.MeshBasicMaterial).opacity = washBase[i] * (1 - 0.7 * lit)));
      const r = runT;
      if (r >= 0) {
        runT += d;
        const now = runT;
        if (r < 2.0 && now >= 2.0) sfx.spin();
        if (r < 1.2 && now >= 1.2) say('OK.');
        if (r < 2.4 && now >= 2.4) {
          say('WHICH MOOD?');
          sfx.printer(8);
        }
        // the light slides through every mood, faster and faster, then settles on the room's
        if (now >= 3.5 && now < 7.0) {
          const k = Math.floor(Math.pow((now - 3.5) / 3.5, 0.6) * 22);
          if (k !== Math.floor(Math.pow((r - 3.5) / 3.5, 0.6) * 22) || r < 3.5) {
            setMood(dialK + 1);
            say(`${moodLabel(moodIds[dialK])}?`);
            sfx.tick(1 + (k % 3) * 0.2);
          }
        }
        if (r < 7.0 && now >= 7.0) {
          setMood(Math.max(0, moodIds.indexOf(mood ?? 'story')));
          tvMood = moodLabel(moodIds[dialK]);
          screenLines = ['> RUN MOOD', `MOOD: ${tvMood}`, 'LOADING...'];
          drawScreen(screenLines, true);
          tvCh = 0;
          drawTvNow(t);
          sfx.ding();
        }
        if (r < 8.0 && now >= 8.0) {
          sfx.whirr();
        }
        if (r < REVEAL && now >= REVEAL) {
          const others = items.filter((it) => it !== given);
          given = given === undefined ? (pedestalPick(def.id, items, mood) ?? items[0]) : (others[Math.floor(rnd() * others.length)] ?? given);
          if (given) {
            pedGate.reveal?.(given);
            say(given.title.replace(/[^\x20-\x7e]/g, '').toUpperCase().slice(0, 18));
            say('OK. ENJOY.');
          }
          sfx.land();
        }
        if (now >= RUN) {
          runT = -1;
          everRun = true;
        }
      }
      tickFlaps(r);
      const run = runT >= 0;
      // the reels spin while it runs (back and forth, as tape does); after the first time they never quite stop
      reels.forEach((rl, i) => (rl.rotation.y += d * (run ? (i % 2 ? 6 : -4) * (Math.sin(t * 0.9) > -0.3 ? 1 : -1) : everRun ? 0.3 : 0)));
      // the front panel's lights: a slow idle blink, chasing during a run
      if (Math.floor(t * (run ? 12 : 2)) !== Math.floor((t - d) * (run ? 12 : 2)))
        lights.forEach((m, i) => (m.material = lightMs[(i * 7 + Math.floor(t * (run ? 12 : 2)) * 5) % (run ? 3 : 7) === 0 ? i % 2 : 2]));
      // the printer's paper: out and down to the floor during a run
      const want = run ? Math.min(1.35, Math.max(0, runT - 2.4) * 0.35) + 0.05 : paper.scale.y;
      paper.scale.y = Math.max(0.05, want);
      paper.position.y = 1.05 - paper.scale.y / 2;
      // the dial turns to its mood
      dialAim = -Math.PI * 0.75 + (dialK / (moodIds.length - 1)) * Math.PI * 1.5;
      dial.rotation.z += (-dialAim - dial.rotation.z) * Math.min(1, d * 8);
      // the mirror ball: down and spinning for a run, sparkles on; back up after
      const down = run && runT >= 2.0;
      const by = ball.position.y + ((down ? BALL_DOWN : BALL_UP) - ball.position.y) * Math.min(1, d * 1.2);
      placeBall(by);
      ball.rotation.y += d * (down ? 1.4 : 0.15);
      sparkM.opacity += ((down ? 0.85 : 0) - sparkM.opacity) * Math.min(1, d * 2);
      sparks.visible = sparkM.opacity > 0.01;
      // the lava lamps: the wax climbs and sinks, merging and parting; a run switches them all on and hurries them
      const hurry = run && runT > 0.8;
      lamps.forEach((l) => {
        const heat = l.motion.tick(d, t, l.on || hurry, hurry ? 4 : 1, l.wax);
        l.glass.color.setHex(l.glassHex).multiplyScalar(0.35 + 0.65 * heat);
        (l.pool.material as THREE.MeshBasicMaterial).opacity = l.poolBase * heat * (1 - 0.3 * lit);
        if (l.light) l.light.userData.mult = heat;
      });
      // the TV's static moves; the clock
      if (tvCh % 4 === 1 && Math.floor(t * 12) !== Math.floor((t - d) * 12)) drawTvNow(t);
      if (Math.floor(t / 20) !== Math.floor((t - d) / 20)) tickClock();
      // the phone rings now and then while you're about
      // picked up: the handset comes up off the cradle and tips toward you while the line plays, then goes back down
      if (phoneSet && (saidT >= 0 || phoneSet.position.y > 0.176)) {
        const up = saidT >= 0 ? Math.min(1, saidT / 0.35) * (saidT > 7.5 ? Math.max(0, (8 - saidT) / 0.5) : 1) : 0;
        phoneSet.position.set(0.02 * up, 0.175 + up * 0.22, -0.06 + up * 0.08);
        phoneSet.rotation.set(-up * 0.5, 0, up * 0.35);
        phoneCord();
      }
      if (saidT >= 0) {
        saidT += d;
        if (saidT > 8) {
          saidT = -1;
          phoneHit.label = 'The phone';
        }
      }
      if (t - hereT < 60) {
        nextRing -= d;
        if (nextRing <= 0 && ringT < 0) {
          ringT = 0;
          nextRing = 50 + rnd() * 40;
          phoneHit.label = 'Pick up the phone';
        }
      }
      if (ringT >= 0) {
        ringT += d;
        const on = ringT % 3 < 1.2;
        phone.position.y = 0.74 + (on ? Math.abs(Math.sin(ringT * 40)) * 0.012 : 0);
        // the handset rattles on its cradle
        if (phoneSet) {
          phoneSet.position.y = 0.175 + (on ? Math.abs(Math.sin(ringT * 33)) * 0.03 : 0);
          phoneSet.rotation.z = on ? Math.sin(ringT * 27) * 0.12 : 0;
        }
        if (on && Math.floor(ringT * 3) !== Math.floor((ringT - d) * 3)) sfx.ding();
        if (ringT > 12) {
          ringT = -1;
          phone.position.y = 0.74;
          phoneHit.label = 'The phone';
        }
      }
      // the egg chair sways a little on its own
      if (!ride.on && !onFoot) eggSwing.rotation.z = Math.sin(t * 0.8) * 0.015;
    },
  });
}
