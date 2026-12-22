import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { StoreItem } from '../../data/inventory';
import { type CrowdCounts, libraryCounts } from '../../data/libraryCounts';
import type { Readable } from '../../engine/readable';
import { sfx } from '../../engine/sfx';
import { pedestalPick, WHY_ROOMS } from '../../lib/backlogRooms';
import type { DriveFrame } from '../greatLibrary';
import { balloonShapeTex, neonWordsTex, PARTY, PARTY_HEX, sunburstTex, wrappingTex } from '../partyArt';
import { clothTex, crt, foldingChair, keysAndMouse, kidsChair, pcTower } from './partyFurniture';
import { lanGame, type LanScreen, lanScreen } from './partyLan';
import { LIGHTS_Y, partySkirtTex } from './partyWalls';
import type { RoomKit } from './kit';

const EYE = 1.6;
/** How far you sink wading into the middle of the ball pit (chest deep). */
const PIT_DEEP = 1.05;
/** The ball pit's outline, room-local x, z: a kidney-shaped pool sunk into the floor, about a third of the room. */
const PIT_OUTLINE: Array<[number, number]> = [
  [-7.8, 20.4],
  [-5.2, 19.6],
  [-2.6, 19.5],
  [0.2, 19.9],
  [1.6, 20.8],
  [2.3, 22.8],
  [1.5, 25.0],
  [-0.8, 26.5],
  [-4.4, 26.8],
  [-8.0, 26.5],
  [-9.6, 24.8],
  [-9.0, 22.0],
];
/** The way the bounce house's slide points: at the way in (this way, out of the house), down into the balls. */
const SLIDE_DIR: [number, number] = [0.3, -0.954];
/** Where the bounce house sits in the pit (Sam, 2026-12-11: no island or bridge; it sits down in the balls). */
const HOUSE_C: [number, number] = [-3.0, 24.0];
/** How far it's sunk into the pit: down on the pit's floor, the balls lapping round it. */
const SINK = 0.3;
/** The piñata rig, in the middle of the room over the pedestal. */
const PZ = 18.2;
/** The piñata's rope runs this far along under the ceiling to its handle; the bat's arm hangs this far the other way. */
const POST = 2.4;
/** The piñata's pulley, on a rod down from the ceiling. */
const BEAM_Y = 4.6;
/** The toy train runs round the room up near the ceiling, this far in from the walls. */
const TRACK_Y = 3.85;

const smooth = (k: number) => {
  const c = Math.max(0, Math.min(1, k));
  return c * c * (3 - 2 * c);
};
const lerpAngle = (a: number, b: number, k: number) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

/** Sweep a cross-section (side, up) along a curve: the slide's half-pipe, the train's track. */
function sweep(curve: THREE.Curve<THREE.Vector3>, profile: Array<[number, number]>, segs: number, closed: boolean) {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = profile.length;
  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const S = new THREE.Vector3();
  const U = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const rows = closed ? segs : segs + 1;
  for (let i = 0; i < rows; i++) {
    const u = i / segs;
    curve.getPointAt(u, P);
    curve.getTangentAt(u, T);
    S.crossVectors(T, UP).normalize();
    U.crossVectors(S, T).normalize();
    profile.forEach(([a, b]) => pos.push(P.x + S.x * a + U.x * b, P.y + S.y * a + U.y * b, P.z + S.z * a + U.z * b));
  }
  for (let i = 0; i < segs; i++) {
    const i1 = closed ? (i + 1) % segs : i + 1;
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j;
      const b = i1 * n + j;
      const c = i1 * n + j + 1;
      const d = i * n + j + 1;
      idx.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Tissue-paper fringe in rows, for the piñata. */
function fringeTex(cols: string[]) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  const rowH = 8;
  for (let r = 0; r < 64 / rowH + 1; r++) {
    g.fillStyle = cols[r % cols.length];
    g.beginPath();
    g.moveTo(0, r * rowH - 2);
    for (let x = 0; x <= 64; x += 4) g.lineTo(x, r * rowH + (x % 8 ? rowH + 2 : rowH - 1));
    g.lineTo(64, r * rowH - 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The bottom of the ball pit, under the top layer: more balls, painted. */
function pitDotsTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#23306a';
  g.fillRect(0, 0, 128, 128);
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 140; i++) {
    g.fillStyle = PARTY[i % PARTY.length];
    g.beginPath();
    g.arc(r() * 128, r() * 128, 6, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.7, 0.7);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Pin the tail on the inchworm: the party poster (Sam's canvas, "Toy: pin the tail"). 256 × 192. */
function posterTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 192);
  PARTY.forEach((col, i) => {
    g.fillStyle = col;
    for (let x = i * 16; x < 256; x += 64) g.fillRect(x, 0, 16, 18);
  });
  g.fillStyle = '#1b1c22';
  g.font = 'bold 13px monospace';
  g.textAlign = 'center';
  g.fillText('PIN THE TAIL ON THE INCHWORM', 128, 36);
  g.fillStyle = '#bff0a8';
  g.fillRect(0, 150, 256, 42);
  g.lineWidth = 3;
  g.strokeStyle = '#1b1c22';
  (
    [
      [66, 124, 15],
      [92, 104, 15],
      [124, 94, 15],
      [158, 94, 15],
      [188, 104, 15],
      [214, 122, 21],
    ] as Array<[number, number, number]>
  ).forEach(([x, y, r]) => {
    g.fillStyle = '#7ed957';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  });
  g.lineWidth = 2;
  [206, 222].forEach((x) => {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(x, 118, 5, 6, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#1b1c22';
    g.fillRect(x - 1, 117, 3, 4);
  });
  g.fillStyle = '#ff4fa3';
  g.beginPath();
  g.moveTo(206, 104);
  g.lineTo(216, 78);
  g.lineTo(226, 104);
  g.closePath();
  g.fill();
  g.stroke();
  g.setLineDash([4, 3]);
  g.beginPath();
  g.arc(40, 130, 11, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = '#1b1c22';
  g.font = 'bold 9px monospace';
  g.textAlign = 'left';
  g.fillText('TAIL GOES HERE', 8, 162);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A paper tail, cut out. */
function tailTex(col: string) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 24;
  const g = c.getContext('2d')!;
  g.fillStyle = col;
  g.strokeStyle = '#1b1c22';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(2, 8);
  g.lineTo(44, 2);
  g.lineTo(62, 12);
  g.lineTo(44, 22);
  g.lineTo(2, 16);
  g.closePath();
  g.fill();
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface InviteInfo {
  title: string;
  room: string;
  members: string;
  played: string;
  rsvp: string;
}

/** The invitation (Sam's canvas, "Readout: the invitation"): your game, everyone's numbers. Counts only, never names. */
export function drawInvite(g: CanvasRenderingContext2D, w: number, h: number, p: InviteInfo) {
  const u = w / 100;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#1b1c22';
  g.lineWidth = 2;
  g.strokeRect(1, 1, w - 2, h - 2);
  // a party-stripe edge along the top
  ['#ff4fa3', '#ffd23f', '#4fc3ff', '#7ed957'].forEach((col, i) => {
    g.fillStyle = col;
    for (let x = i * 5 * u; x < w; x += 20 * u) g.fillRect(x, 2, 5 * u, 3 * u);
  });
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#ff4fa3';
  g.font = `bold ${8.5 * u}px sans-serif`;
  g.textAlign = 'left';
  g.fillText("You're invited!", 6 * u, 17 * u);
  ['#ffd23f', '#4fc3ff', '#7ed957'].forEach((col, i) => {
    g.fillStyle = col;
    g.beginPath();
    g.ellipse(w - (8 + i * 6) * u, 12 * u, 2.4 * u, 3.2 * u, 0, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 1.5;
    g.stroke();
  });
  g.fillStyle = '#1b1c22';
  g.font = `bold ${3.4 * u}px monospace`;
  g.fillText('TO PLAY', 6 * u, 26 * u);
  // the title, on up to three lines
  g.font = `bold ${6 * u}px sans-serif`;
  const words = p.title.split(/\s+/);
  const lines: string[] = [''];
  words.forEach((wd) => {
    const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${wd}` : wd;
    if (g.measureText(t).width > w - 12 * u && lines[lines.length - 1]) lines.push(wd);
    else lines[lines.length - 1] = t;
  });
  lines.slice(0, 3).forEach((ln, i) => g.fillText(ln, 6 * u, (34 + i * 7) * u));
  let y = (34 + Math.min(3, lines.length) * 7) * u;
  g.setLineDash([1.5 * u, 1.5 * u]);
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(5 * u, y);
  g.lineTo(w - 5 * u, y);
  g.stroke();
  g.setLineDash([]);
  y += 9 * u;
  const row = (k: string, v: string) => {
    g.font = `${3.6 * u}px sans-serif`;
    g.textAlign = 'left';
    g.fillText(k, 6 * u, y);
    g.font = `bold ${3.6 * u}px sans-serif`;
    g.textAlign = 'right';
    g.fillText(v, w - 6 * u, y);
    y += 7 * u;
  };
  row('Who else has it', p.members);
  row('Have they played it?', p.played);
  row('Where', p.room);
  // the RSVP, in a pink box that fits it
  g.font = `${3.6 * u}px sans-serif`;
  const rl: string[] = [''];
  p.rsvp.split(/\s+/).forEach((wd) => {
    const t = rl[rl.length - 1] ? `${rl[rl.length - 1]} ${wd}` : wd;
    if (g.measureText(t).width > w - 16 * u && rl[rl.length - 1]) rl.push(wd);
    else rl[rl.length - 1] = t;
  });
  y += 1 * u;
  g.fillStyle = '#ffe9f3';
  g.fillRect(5 * u, y - 4 * u, w - 10 * u, rl.length * 5.4 * u + 4 * u);
  g.fillStyle = '#1b1c22';
  g.textAlign = 'left';
  rl.forEach((ln, i) => g.fillText(ln, 8 * u, y + 1.5 * u + i * 5.4 * u));
  // confetti in what's left at the bottom
  const top = y + rl.length * 5.4 * u + 3 * u;
  let s = p.title.length * 31 + 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 40 && h - 4 * u > top; i++) {
    g.fillStyle = ['#ff4fa3', '#ffd23f', '#4fc3ff', '#7ed957', '#a875ff'][i % 5];
    g.save();
    g.translate(5 * u + r() * (w - 10 * u), top + r() * (h - 4 * u - top));
    g.rotate(r() * Math.PI);
    g.fillRect(-1.2 * u, -0.5 * u, 2.4 * u, 1 * u);
    g.restore();
  }
}

/**
 * Waiting for friends: a kids' birthday party (Sam, 2026-12-09; canvas "Party room: Waiting for friends").
 * Presents stacked up both side walls nearly to the ceiling with a game in every one of the room's, LET'S PARTY in
 * foil balloon letters on a pink sunburst across the back wall, a ceiling full of balloons with a toy train
 * running round under it, a sunken pool of a ball pit (a third of the floor; you wade in), the bounce castle with
 * a tower and a slide down into the pit, the giant piñata in the middle (the room's machine) and the kids' table
 * with a cake much too big for it. The way in (a slice of cake) is in backlog.ts's shop front.
 */
export function buildFriendsRoom(kit: RoomKit) {
  const { APOTHEM_OUT, L, SHOP_Z, WEDGE_H, add, alongWall, beats, block, box, def, gameBox, glow, group, halfAt, heroToys, inward, items, mood, pedGate, planeGeo, ri, rnd, room, roomTicks, toWorld } = kit;
  const ribbonM = PARTY_HEX.map((h) => L(h));

  // ---- the bounce house's size and where it sits (it's built further down)
  const HOUSE_H = 4.0;
  /** How high you're bouncing in it right now (0 when you're not): the house bounces with you. */
  let bouncing = 0;
  /** Sam's model's size, measured (its bounding box): its slide runs out along its +z; its body is the rest. */
  const HM = { h: 1.4612, base: -0.7301, halfW: 0.706 };
  const hk = HOUSE_H / HM.h;
  /** The house turned so its slide points along SLIDE_DIR, its body down in the pit (the model's middle is 0.725 of a
   * unit... ahead of its body's: the slide's on the front). */
  const HOUSE_RY = Math.atan2(SLIDE_DIR[0], SLIDE_DIR[1]);
  const H0: [number, number] = [HOUSE_C[0] + SLIDE_DIR[0] * 0.265 * hk, HOUSE_C[1] + SLIDE_DIR[1] * 0.265 * hk];
  const HX = H0[0];
  const HZ = H0[1];
  /** Inside the house's body (not its slide), for keeping the balls out of it. */
  const inHouseBody = (x: number, z: number) => {
    const dx = (x - HX) / hk;
    const dz = (z - HZ) / hk;
    const mx = dx * Math.cos(HOUSE_RY) - dz * Math.sin(HOUSE_RY);
    const mz = dx * Math.sin(HOUSE_RY) + dz * Math.cos(HOUSE_RY);
    return Math.abs(mx) < HM.halfW + 0.02 && mz > -0.97 && mz < 0.4;
  };

  // ---- the pit's outline, smoothed; inside / distance to the edge for wading, placing and keeping clear
  const pitCurve = new THREE.CatmullRomCurve3(
    PIT_OUTLINE.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
  );
  const pitPts = pitCurve.getSpacedPoints(120).slice(0, 120);
  const inOuter = (x: number, z: number) => {
    let inside = false;
    for (let i = 0, j = pitPts.length - 1; i < pitPts.length; j = i++) {
      const a = pitPts[i];
      const b = pitPts[j];
      if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
    }
    return inside;
  };
  /** In the balls: inside the pit. */
  const inPit = inOuter;
  const edgeDist = (x: number, z: number) => {
    let best = Infinity;
    const pts = pitPts;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[j];
      const b = pts[i];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const k = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz)));
      best = Math.min(best, Math.hypot(x - a.x - vx * k, z - a.z - vz * k));
    }
    return best;
  };
  /** How far into the pit (x, z) is: positive inside, negative outside. */
  const inset = (x: number, z: number) => (inPit(x, z) ? edgeDist(x, z) : -edgeDist(x, z));
  const eyeAt = (x: number, z: number) => EYE - PIT_DEEP * smooth(inset(x, z) / 1.0);

  // ---- the floor: confetti terrazzo with the pit cut out of it
  {
    const shape = new THREE.Shape();
    const z0 = 12;
    const z1 = APOTHEM_OUT;
    shape.moveTo(-halfAt(z0), -z0);
    shape.lineTo(halfAt(z0), -z0);
    shape.lineTo(halfAt(z1), -z1);
    shape.lineTo(-halfAt(z1), -z1);
    shape.closePath();
    shape.holes.push(new THREE.Path(pitPts.map((p) => new THREE.Vector2(p.x, -p.z))));
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    add(geo, kit.floorMat, 0, 0, 0);
    // the pit: padded walls going down, balls painted on its floor, a padded coping round the edge
    const wall: number[] = [];
    const D = 0.5;
    pitPts.forEach((p, i) => {
      const q = pitPts[(i + 1) % pitPts.length];
      wall.push(p.x, 0, p.z, q.x, 0, q.z, q.x, -D, q.z, p.x, 0, p.z, q.x, -D, q.z, p.x, -D, p.z);
    });
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
    wg.computeVertexNormals();
    add(wg, L(0x3b7de0, { side: THREE.DoubleSide }), 0, 0, 0);
    const bottomShape = new THREE.Shape(pitPts.map((p) => new THREE.Vector2(p.x, -p.z)));
    const bottom = new THREE.ShapeGeometry(bottomShape);
    bottom.rotateX(-Math.PI / 2);
    add(bottom, L(0xffffff, { map: pitDotsTex() }), 0, -0.3, 0);
    const coping = new THREE.CatmullRomCurve3(
      pitPts.map((p) => new THREE.Vector3(p.x, 0.03, p.z)),
      true,
    );
    add(new THREE.TubeGeometry(coping, 180, 0.09, 6, true), L(0xffffff), 0, 0, 0);
  }

  // ---- the balls: a top layer level with the floor (the rest painted under them); wade in and they part round
  // you, and pile up a bit. A few have been thrown out onto the floor.
  const BALL_R = 0.12;
  const homes: number[] = [];
  {
    const xs = pitPts.map((p) => p.x);
    const zs = pitPts.map((p) => p.z);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    let row = 0;
    for (let z = z0; z <= z1; z += 0.19, row++) {
      for (let x = x0 + (row % 2) * 0.11; x <= x1; x += 0.22) {
        const bx = x + (rnd() - 0.5) * 0.08;
        const bz = z + (rnd() - 0.5) * 0.08;
        if (inset(bx, bz) < BALL_R * 0.7 || inHouseBody(bx, bz)) continue;
        homes.push(bx, -0.13 + rnd() * 0.08, bz);
      }
    }
  }
  const NB = homes.length / 3;
  const FLY = 40;
  const SPILL = 46;
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(BALL_R, 8, 6), new THREE.MeshLambertMaterial({ color: 0xffffff }), NB + FLY + SPILL);
  balls.frustumCulled = false;
  room.add(balls);
  const off = new Float32Array(NB * 3);
  const mm = new THREE.Matrix4();
  {
    const c = new THREE.Color();
    for (let i = 0; i < NB + FLY + SPILL; i++) balls.setColorAt(i, c.set(PARTY_HEX[(i * 7) % PARTY_HEX.length]));
    for (let i = 0; i < NB; i++) balls.setMatrixAt(i, mm.makeTranslation(homes[i * 3], homes[i * 3 + 1], homes[i * 3 + 2]));
    for (let i = 0; i < FLY; i++) balls.setMatrixAt(NB + i, mm.makeScale(0, 0, 0));
    let k = 0;
    for (let tries = 0; k < SPILL && tries < 600; tries++) {
      const p = pitPts[Math.floor(rnd() * pitPts.length)];
      const a = rnd() * Math.PI * 2;
      const r = 0.3 + rnd() * 1.4;
      const x = p.x + Math.cos(a) * r;
      const z = p.z + Math.sin(a) * r;
      // out the front and left of the pit only (the slide, the castle and the table are on the right)
      if (inset(x, z) > -0.25 || x > 1.6 || Math.abs(x) > halfAt(z) - 1.4 || z > APOTHEM_OUT - 0.5 || (x < -3.6 && z < 19.8)) continue;
      balls.setMatrixAt(NB + FLY + k++, mm.makeTranslation(x, BALL_R, z));
    }
    for (; k < SPILL; k++) balls.setMatrixAt(NB + FLY + k, mm.makeScale(0, 0, 0));
  }
  // where you are (room-local), as you step: the balls part round you
  let wader: [number, number] | null = null;
  let parting = false;
  // a splash: balls thrown up where you land off the slide
  const flyers = Array.from({ length: FLY }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), on: false }));
  const splash = (x: number, z: number) => {
    flyers.forEach((f) => {
      const a = rnd() * Math.PI * 2;
      const sp = 0.6 + rnd() * 1.8;
      f.p.set(x + Math.cos(a) * 0.3, 0.05, z + Math.sin(a) * 0.3);
      f.v.set(Math.cos(a) * sp, 2.2 + rnd() * 2.4, Math.sin(a) * sp);
      f.on = true;
    });
    sfx.rustle();
    sfx.crinkle();
  };
  roomTicks.push({
    room,
    tick: (dt) => {
      const d = Math.min(dt, 0.1);
      const near = wader !== null && inset(wader[0], wader[1]) > -0.2;
      if (near || parting) {
        const [wx, wz] = wader ?? [1e9, 1e9];
        const R = 0.95;
        const a = Math.min(1, d * 7);
        let moved = false;
        for (let i = 0; i < NB; i++) {
          const hx = homes[i * 3];
          const hz = homes[i * 3 + 2];
          const dx = hx - wx;
          const dz = hz - wz;
          const d2 = dx * dx + dz * dz;
          let tx = 0;
          let ty = 0;
          let tz = 0;
          if (near && d2 < R * R) {
            const dd = Math.sqrt(d2) + 1e-4;
            const f = 1 - dd / R;
            // pushed out of the way, and heaped up round you
            tx = (dx / dd) * f * 0.34;
            tz = (dz / dd) * f * 0.34;
            ty = Math.sin(f * Math.PI) * 0.16;
          }
          const o = i * 3;
          off[o] += (tx - off[o]) * a;
          off[o + 1] += (ty - off[o + 1]) * a;
          off[o + 2] += (tz - off[o + 2]) * a;
          if (Math.abs(off[o]) + Math.abs(off[o + 1]) + Math.abs(off[o + 2]) > 0.002) moved = true;
          balls.setMatrixAt(i, mm.makeTranslation(hx + off[o], homes[o + 1] + off[o + 1], hz + off[o + 2]));
        }
        parting = moved;
        balls.instanceMatrix.needsUpdate = true;
      }
      let flying = false;
      flyers.forEach((f, i) => {
        if (!f.on) return;
        flying = true;
        f.v.y -= 7 * d;
        f.p.addScaledVector(f.v, d);
        if (f.p.y < -0.05 && f.v.y < 0) {
          f.on = false;
          balls.setMatrixAt(NB + i, mm.makeScale(0, 0, 0));
        } else balls.setMatrixAt(NB + i, mm.makeTranslation(f.p.x, f.p.y, f.p.z));
      });
      if (flying) balls.instanceMatrix.needsUpdate = true;
    },
  });

  // the pool's ladder: two chrome rails over the edge at the front, where you'd climb in
  {
    let best = pitPts[0];
    pitPts.forEach((p) => {
      if (Math.hypot(p.x + 6.4, p.z - 20.0) < Math.hypot(best.x + 6.4, best.z - 20.0)) best = p;
    });
    const n = new THREE.Vector2(-6.6 - best.x, 22.6 - best.z).normalize();
    const s = new THREE.Vector2(n.y, -n.x);
    const chrome = L(0xdfe6f0, { emissive: 0x222833 });
    [-0.32, 0.32].forEach((o) => {
      const at = (along: number, up: number) => new THREE.Vector3(best.x + s.x * o + n.x * along, up, best.z + s.y * o + n.y * along);
      const rail = new THREE.CatmullRomCurve3([at(-0.5, 0), at(-0.42, 0.85), at(-0.1, 1.0), at(0.18, 0.7), at(0.26, -0.3)]);
      add(new THREE.TubeGeometry(rail, 20, 0.035, 6, false), chrome, 0, 0, 0);
    });
    block(best.x - n.x * 0.5, best.z - n.y * 0.5, 0.35, 0.08, Math.atan2(s.x, s.y));
  }

  // ---- a strip of lights along the walls where the carpet stops, the player colors chasing each other round it
  {
    const pts: Array<[number, number]> = [];
    const [zA, zB] = [SHOP_Z + 0.14, APOTHEM_OUT - 0.05];
    const n = 60;
    for (let i = 0; i <= n; i++) pts.push([-halfAt(zA + (i / n) * (zB - zA)) + 0.05, zA + (i / n) * (zB - zA)]);
    for (let i = 1; i < 44; i++) pts.push([-halfAt(zB) + (i / 44) * 2 * halfAt(zB), zB]);
    for (let i = n; i >= 0; i--) pts.push([halfAt(zA + (i / n) * (zB - zA)) - 0.05, zA + (i / n) * (zB - zA)]);
    const strip = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.045, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), pts.length);
    const o = new THREE.Object3D();
    pts.forEach(([x, z], i) => {
      const [x1, z1] = pts[Math.min(pts.length - 1, i + 1)];
      o.position.set((x + x1) / 2, LIGHTS_Y, (z + z1) / 2);
      if (i < pts.length - 1) o.rotation.y = Math.atan2(x1 - x, z1 - z);
      o.scale.z = Math.hypot(x1 - x, z1 - z) + 0.02;
      o.updateMatrix();
      strip.setMatrixAt(i, o.matrix);
    });
    strip.frustumCulled = false;
    room.add(strip);
    const cols = PARTY_HEX.map((h) => new THREE.Color(h).lerp(new THREE.Color(0xffffff), 0.25));
    const c = new THREE.Color();
    const paint = (t: number) => {
      for (let i = 0; i < pts.length; i++) {
        const u = (((i / 22 - t * 0.35) % 4) + 4) % 4;
        const k = Math.floor(u);
        strip.setColorAt(i, c.copy(cols[k]).lerp(cols[(k + 1) % 4], Math.max(0, (u - k - 0.7) / 0.3)));
      }
      strip.instanceColor!.needsUpdate = true;
    };
    paint(0);
    roomTicks.push({ room, tick: (_d, t) => paint(t) });
  }

  // ---- the back wall: a sunburst in the room's paint, LET'S PARTY UP in big bold neon (Sam, 2026-12-11), a word per
  // player color
  const outW = 2 * halfAt(APOTHEM_OUT);
  add(planeGeo(outW, WEDGE_H), L(0xffffff, { map: sunburstTex() }), 0, WEDGE_H / 2, APOTHEM_OUT - 0.02, Math.PI);
  add(planeGeo(outW, LIGHTS_Y), L(0xffffff, { map: partySkirtTex(outW) }), 0, LIGHTS_Y / 2, APOTHEM_OUT - 0.03, Math.PI);
  {
    const NZ = APOTHEM_OUT - 0.4;
    const neonM = (tex: THREE.Texture) => new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
    const steel = L(0x8a8f99);
    // (off to the left of the bounce house as you face it, so the castle doesn't hide it from the way in)
    const W = 9.6;
    const SX = 3.3;
    // high on the wall, so it shows over the bounce house
    const sign = add(planeGeo(W, 2.0), neonM(neonWordsTex([["LET'S", PARTY[3]], ['PARTY', PARTY[1]], ['UP', PARTY[0]]], "'Space Grotesk', 'Arial Black', sans-serif", 2048, 330)), SX, 3.75, NZ, Math.PI);
    sign.renderOrder = 2;
    [-0.42, -0.14, 0.14, 0.42].forEach((f0) => box(0.035, 0.035, 0.36, steel, SX + f0 * W, 4.1, APOTHEM_OUT - 0.22));
    [
      [SX + 3.0, PARTY_HEX[3]],
      [SX, PARTY_HEX[1]],
      [SX - 3.4, PARTY_HEX[0]],
    ].forEach(([x, hex]) => kit.pool(x, NZ - 1.3, 2.0, hex, 0.3));
  }

  // ---- the presents (Sam, 2026-12-11: organic piles, not walls): heaps of them against the walls with the room's
  // navy showing between, every size, every which way, a few tumbled off onto the floor. A game in every one of the
  // room's, in the presents round the front of the heaps you can reach, nearest the way in first. Each heap is a
  // thing Sam can move.
  const paper = Array.from({ length: 8 }, (_, k) => {
    const t = wrappingTex(k);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    return L(0xffffff, { map: t });
  });
  type Present = {
    wrap: THREE.Object3D;
    game: THREE.Object3D;
    shards: THREE.Mesh[];
    vel: THREE.Vector3[];
    t: number;
    open: boolean;
    since: number;
    body: THREE.Mesh;
    ribbons: THREE.Mesh[];
    paper: THREE.Material;
    z0: number;
    bow: { show(on: boolean): void } | null;
  };
  const kraft = L(0xc9a46a);
  const presents: Present[] = [];
  // a bow on the front of every present, where its ribbons cross
  const bowGeo = (() => {
    const loops = [-1, 1].map((sx) => {
      const t = new THREE.TorusGeometry(0.085, 0.028, 5, 10);
      t.rotateZ(sx * 0.45);
      t.translate(sx * 0.085, 0.02, 0);
      return t;
    });
    const knot = new THREE.SphereGeometry(0.04, 8, 6);
    const tails = [-1, 1].map((sx) => {
      const b = new THREE.BoxGeometry(0.035, 0.16, 0.012);
      b.rotateZ(sx * 0.35);
      b.translate(sx * 0.04, -0.08, 0);
      return b;
    });
    return mergeGeometries([...loops, knot, ...tails].map((g) => g.toNonIndexed())) ?? knot;
  })();
  const bowZero = new THREE.Matrix4().makeScale(0, 0, 0);
  type Heap = { id: string; label: string; c: [number, number]; along: [number, number]; ru: number; rv: number; H: number };
  const wallAlong = (sd: number): [number, number] => [sd * Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)];
  const wallAt = (sd: number, z: number, inset0: number): [number, number] => [sd * (halfAt(z) - inset0), z];
  const HEAPS: Heap[] = [
    { id: 'heap-left', label: 'heap of presents (left)', c: wallAt(-1, 18.2, 0.35), along: wallAlong(-1), ru: 1.7, rv: 1.7, H: 2.5 },
    { id: 'heap-right', label: 'heap of presents (right)', c: wallAt(1, 18.0, 0.35), along: wallAlong(1), ru: 1.6, rv: 1.6, H: 2.4 },
    { id: 'heap-corner', label: 'heap of presents (back corner)', c: [8.9, 25.7], along: wallAlong(1), ru: 2.0, rv: 2.1, H: 3.1 },
    { id: 'heap-back', label: 'heap of presents (under the sign)', c: [3.5, 26.7], along: [1, 0], ru: 1.5, rv: 0.9, H: 1.5 },
    { id: 'heap-front', label: 'heap of presents (by the way in)', c: [4.6, 13.0], along: [1, 0], ru: 1.0, rv: 0.75, H: 1.4 },
  ];
  type Piece = { x: number; z: number; base: number; w: number; h: number; d: number; yaw: number; tx: number; tz: number; e: number; heap: number; outer: boolean };
  const pieces: Piece[] = [];
  const inRoom = (x: number, z: number, m: number) => z > SHOP_Z + 0.3 + m && z < APOTHEM_OUT - 0.12 - m && Math.abs(x) < halfAt(z) - 0.12 - m;
  /** A present's place, slid in off the side wall if a corner of it would go through. */
  const offWall = (x: number, z: number, w: number, d: number, yaw: number): [number, number] => {
    const sd = Math.sign(x);
    const [nx, nz] = [sd * Math.cos(Math.PI / 8), -Math.sin(Math.PI / 8)];
    const reach = Math.abs(Math.cos(yaw) * nx - Math.sin(yaw) * nz) * (w / 2) + Math.abs(Math.sin(yaw) * nx + Math.cos(yaw) * nz) * (d / 2);
    const over = x * nx + z * nz + reach + 0.08;
    return over > 0 ? [x - nx * over, z - nz * over] : [x, z];
  };
  HEAPS.forEach((hp, hi) => {
    const [ax, az] = hp.along;
    // out of the heap toward the room: the along direction turned a quarter, whichever way points at the middle
    let [ox, oz] = [-az, ax];
    if ((0 - hp.c[0]) * ox + (20 - hp.c[1]) * oz < 0) [ox, oz] = [az, -ax];
    const cell = new Map<string, number>();
    const key = (u: number, v: number) => `${Math.round(u * 10)},${Math.round(v * 10)}`;
    const heightUnder = (u: number, v: number, r: number) => {
      let m = 0;
      for (let du = -r; du <= r; du += 0.1) for (let dv = -r; dv <= r; dv += 0.1) if (du * du + dv * dv <= r * r) m = Math.max(m, cell.get(key(u + du, v + dv)) ?? 0);
      return m;
    };
    const raise = (u: number, v: number, r: number, y: number) => {
      for (let du = -r; du <= r; du += 0.1) for (let dv = -r; dv <= r; dv += 0.1) if (du * du + dv * dv <= r * r) cell.set(key(u + du, v + dv), y);
    };
    const want = Math.round(Math.min(70, Math.max(8, hp.ru * hp.rv * hp.H * 4.5)));
    let placed = 0;
    for (let tries = 0; tries < 2500 && placed < want; tries++) {
      const u = (rnd() * 2 - 1) * hp.ru;
      const v = (rnd() * 2 - 1) * hp.rv;
      const e = (u / hp.ru) ** 2 + (v / hp.rv) ** 2;
      if (e >= 1) continue;
      const x = hp.c[0] + ax * u + ox * v;
      const z = hp.c[1] + az * u + oz * v;
      const w = 0.38 + rnd() * 0.5;
      const d = w * (0.75 + rnd() * 0.3);
      const h = 0.3 + rnd() * 0.4;
      const r = Math.max(w, d) * 0.42;
      if (!inRoom(x, z, r * 0.8) || inset(x, z) > -0.35) continue;
      const base = heightUnder(u, v, r);
      // keep the mound's shape: high in the middle, low at the rim
      const top = hp.H * (1 - Math.sqrt(e) * 0.9);
      if (base + h > top + 0.2) continue;
      raise(u, v, r, base + h);
      // facing out of the heap (the front, where a game would slide out), give or take
      const out = Math.atan2(ox * 0.6 + (x - hp.c[0]) * 0.4, oz * 0.6 + (z - hp.c[1]) * 0.4);
      const yaw = out + (rnd() - 0.5) * (base > 1.2 ? 2.4 : 0.9);
      const [px, pz] = offWall(x, z, w, d, yaw);
      pieces.push({ x: px, z: pz, base, w, h, d, yaw, tx: base > 0 ? (rnd() - 0.5) * 0.2 : 0, tz: base > 0 ? (rnd() - 0.5) * 0.2 : 0, e, heap: hi, outer: v > hp.rv * 0.15 && base < 1.25 });
      placed++;
    }
    // and a few tumbled off onto the floor round the front
    for (let k = 0, tries = 0; k < 3 && tries < 40; tries++) {
      const u = (rnd() * 2 - 1) * hp.ru * 0.8;
      const v = hp.rv * (1.05 + rnd() * 0.35);
      const x = hp.c[0] + ax * u + ox * v;
      const z = hp.c[1] + az * u + oz * v;
      if (!inRoom(x, z, 0.3) || inset(x, z) > -0.5) continue;
      const sz = 0.3 + rnd() * 0.2;
      pieces.push({ x, z, base: 0, w: sz, h: sz * 0.8, d: sz, yaw: rnd() * 6.3, tx: 0, tz: (rnd() < 0.5 ? 1 : -1) * (Math.PI / 2) * (rnd() < 0.5 ? 1 : 0), e: 1, heap: hi, outer: false });
      k++;
    }
  });
  // the games: in the outer, reachable presents, nearest the way in first
  const games = [...items].sort((a, b) => a.title.localeCompare(b.title));
  const gameSlots = pieces
    .map((pc, i) => ({ pc, i }))
    .filter(({ pc }) => pc.outer)
    .sort((a, b) => a.pc.z - b.pc.z || a.pc.base - b.pc.base);
  const gameOf = new Map<number, StoreItem>();
  gameSlots.slice(0, games.length).forEach(({ i }, k) => gameOf.set(i, games[k]));
  let pk = 0;
  HEAPS.forEach((hp, hi) => {
    kit.prop(hp.id, hp.label, () => {
      const heapG = group(0, 0, 0, 0);
      const bowSets = PARTY_HEX.map((hex) => {
        const m = new THREE.InstancedMesh(bowGeo, L(hex), 90);
        m.count = 0;
        m.frustumCulled = false;
        heapG.add(m);
        return m;
      });
      const bowOff = new THREE.Matrix4();
      const bowAt = new THREE.Matrix4();
      pieces.forEach((pc, i) => {
        if (pc.heap !== hi) return;
        const k = pk++;
        const g = new THREE.Group();
        g.position.set(pc.x, pc.base, pc.z);
        g.rotation.set(pc.tx, pc.yaw, pc.tz, 'YXZ');
        heapG.add(g);
        const wrap = new THREE.Group();
        wrap.position.set(0, pc.h / 2, 0);
        g.add(wrap);
        const pm = paper[k % paper.length];
        const body = box(pc.w, pc.h, pc.d, pm, 0, 0, 0, 0, wrap);
        const rib = ribbonM[(k + 3) % ribbonM.length];
        const ribbons = [box(0.08, pc.h + 0.01, pc.d + 0.01, rib, 0, 0, 0, 0, wrap), box(pc.w + 0.01, pc.h + 0.01, 0.08, rib, 0, 0, 0, 0, wrap)];
        // its bow, on the front
        const set = bowSets[(k + 3) % bowSets.length];
        let bow: Present['bow'] = null;
        if (set.count < 90) {
          g.updateMatrix();
          wrap.updateMatrix();
          bowOff.makeTranslation(0, Math.min(0.08, pc.h * 0.15), pc.d / 2 + 0.03);
          bowAt.copy(g.matrix).multiply(wrap.matrix).multiply(bowOff);
          const bi = set.count++;
          set.setMatrixAt(bi, bowAt);
          const m = bowAt.clone();
          bow = {
            show: (on) => {
              set.setMatrixAt(bi, on ? m : bowZero);
              set.instanceMatrix.needsUpdate = true;
            },
          };
        }
        const item = gameOf.get(i);
        if (!item) return;
        // a game inside: unwrap it (the paper tears off, the box is plain card) and it slides out to pick up; it
        // wraps itself again later
        const game = gameBox(item, 0, 0.04, pc.d / 2 - 0.28, 0, 1.9, g);
        const z0 = game.position.z;
        const shards = Array.from({ length: 7 }, () => {
          const m = add(planeGeo(0.26, 0.2), pm, 0, 0, 0, 0, g);
          m.visible = false;
          (m.material as THREE.Material).side = THREE.DoubleSide;
          return m;
        });
        const p: Present = { wrap, game, shards, vel: shards.map(() => new THREE.Vector3()), t: 0, open: false, since: 0, body, ribbons, paper: pm, z0, bow };
        presents.push(p);
        heroToys.push({
          obj: wrap,
          hit: { kind: 'note', label: 'A present', lines: [] },
          active: () => !p.open,
          act: () => {
            if (p.open) return;
            p.open = true;
            p.since = 0;
            p.t = 0;
            body.material = kraft;
            ribbons.forEach((m) => (m.visible = false));
            p.bow?.show(false);
            shards.forEach((sh, si) => {
              sh.visible = true;
              sh.position.set(0, pc.h / 2, pc.d / 2);
              p.vel[si].set((rnd() - 0.5) * 1.8, 0.8 + rnd() * 1.4, 0.6 + rnd() * 0.9);
            });
            sfx.tear();
            sfx.crinkle();
          },
        });
        heroToys.push({ obj: game, hit: { kind: 'item', item }, active: () => p.open });
      });
      bowSets.forEach((m) => (m.instanceMatrix.needsUpdate = true));
      // you can't walk into a heap: its footprint, roughly, in three pieces along it
      const [ax, az] = hp.along;
      const ry = Math.atan2(-az, ax);
      [-0.6, 0, 0.6].forEach((f) => block(hp.c[0] + ax * f * hp.ru, hp.c[1] + az * f * hp.ru, hp.ru * 0.4, hp.rv * 0.85 * Math.sqrt(1 - f * f * 0.8), ry));
    });
  });
  roomTicks.push({
    room,
    tick: (dt) => {
      const d = Math.min(dt, 0.1);
      presents.forEach((p) => {
        if (!p.open) return;
        p.t += d;
        p.since += d;
        p.shards.forEach((s, i) => {
          if (!s.visible) return;
          p.vel[i].y -= 4.5 * d;
          s.position.addScaledVector(p.vel[i], d);
          s.rotation.x += d * 7;
          s.rotation.z += d * 5;
          if (s.position.y < 0.02 || p.t > 1.6) s.visible = false;
        });
        p.game.position.z = p.z0 + 0.42 * Math.min(1, p.t / 0.5);
        if (p.since > 25) {
          p.open = false;
          p.body.material = p.paper;
          p.ribbons.forEach((m) => (m.visible = true));
          p.bow?.show(true);
          p.game.position.z = p.z0;
          p.shards.forEach((s) => (s.visible = false));
          sfx.crinkle();
        }
      });
    },
  });

  // ---- one present far too big for anyone, stacked four high on the left: give it a shake
  kit.propStart('giant-present', "the giant present");
  {
    const tower = group(6.6, 0, 21.9, -0.35);
    const sway = new THREE.Group();
    tower.add(sway);
    let y = 0;
    [
      [1.45, 1.05],
      [1.15, 0.9],
      [0.9, 0.8],
      [0.66, 0.62],
    ].forEach(([s, h], i) => {
      const g = new THREE.Group();
      g.position.y = y + h / 2;
      g.rotation.y = (i % 2 ? 1 : -1) * 0.18;
      sway.add(g);
      box(s, h, s, paper[(i + 5) % paper.length], 0, 0, 0, 0, g);
      box(0.12, h + 0.01, s + 0.01, ribbonM[(i + 1) % ribbonM.length], 0, 0, 0, 0, g);
      box(s + 0.01, h + 0.01, 0.12, ribbonM[(i + 1) % ribbonM.length], 0, 0, 0, 0, g);
      y += h;
    });
    // a giant party hat on the top (Sam's party-hatdecor), a bow till it loads
    const topBow = [-1, 1].map((s) => {
      const loop = add(new THREE.TorusGeometry(0.22, 0.06, 5, 10), ribbonM[0], s * 0.2, y + 0.16, 0, 0, sway);
      loop.rotation.y = Math.PI / 2;
      loop.rotation.x = s * 0.5;
      return loop;
    });
    kit.dress('party-hatdecor', sway, [0.6, 0.95, 0.6], [0, y, 0], 0.4, topBow, { uniform: true, tint: 0xffffff });
    block(6.6, 21.9, 0.78, 0.78, -0.35);
    let shakeT = -1;
    heroToys.push({
      obj: tower,
      hit: { kind: 'note', label: 'Shake it', lines: [] },
      act: () => {
        shakeT = 0;
        sfx.rustle();
        sfx.thump();
      },
    });
    roomTicks.push({
      room,
      tick: (dt) => {
        if (shakeT < 0) return;
        shakeT += Math.min(dt, 0.1);
        const k = Math.max(0, 1 - shakeT / 1.2);
        sway.rotation.z = Math.sin(shakeT * 26) * 0.05 * k;
        sway.rotation.x = Math.sin(shakeT * 21 + 1) * 0.03 * k;
        sway.children.forEach((c, i) => (c.position.x = Math.sin(shakeT * 30 + i) * 0.03 * k * (i + 1)));
        if (shakeT > 1.2) shakeT = -1;
      },
    });
  }
  kit.propEnd();

  // ---- the bounce house (Sam's party-bouncehouse; Sam, 2026-12-11: twice the size, as big as the room's height
  // allows), in the back corner on the right as you face the back wall (room-local +x), its own little slide out
  // toward the ball pit. Its baked-in window panels are swapped for real netting. It's the ride now: climb up its
  // slide, bounce, and slide back down and off the end into the balls.
  /** A point on the model (its own x, y, z) in the room. */
  const onHouse = (mx: number, my: number, mz: number) =>
    new THREE.Vector3(HX + (mx * Math.cos(HOUSE_RY) + mz * Math.sin(HOUSE_RY)) * hk, (my - HM.base) * hk - SINK, HZ + (-mx * Math.sin(HOUSE_RY) + mz * Math.cos(HOUSE_RY)) * hk);
  const SLIDE_TOP = onHouse(0, -0.39, 0.44);
  const SLIDE_MID = onHouse(0, -0.53, 0.66);
  const SLIDE_TIP = onHouse(0, -0.58, 0.95);
  const FLOOR_C = onHouse(0, -0.42, -0.25);
  const FOOT: [number, number] = [SLIDE_TIP.x + SLIDE_DIR[0] * 0.6, SLIDE_TIP.z + SLIDE_DIR[1] * 0.6];
  const LAND: [number, number] = [SLIDE_TIP.x + SLIDE_DIR[0] * 0.45, SLIDE_TIP.z + SLIDE_DIR[1] * 0.45];
  const rideObjs: THREE.Object3D[] = [];
  {
    const castle = group(HX, -SINK, HZ, 0);
    const blow = new THREE.Group();
    castle.add(blow);
    // a code house stands in till Sam's loads
    blow.rotation.y = HOUSE_RY;
    box(3.8, 0.9, 3.6, L(PARTY_HEX[1]), 0, 0.45, -0.7, 0, blow);
    [-1, 1].forEach((s) => box(0.4, 2.4, 3.6, L(PARTY_HEX[0]), s * 1.7, 2.1, -0.7, 0, blow));
    box(3.8, 2.4, 0.4, L(PARTY_HEX[0]), 0, 2.1, -2.4, 0, blow);
    /** Netting for the window panels: dark mesh you can see through, tiled in the room's meters. */
    const netTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 16;
      const g = c.getContext('2d')!;
      g.fillStyle = 'rgba(32,38,58,0.22)';
      g.fillRect(0, 0, 16, 16);
      g.fillStyle = '#20263a';
      g.fillRect(0, 0, 16, 2);
      g.fillRect(0, 0, 2, 16);
      g.fillRect(8, 0, 1, 16);
      g.fillRect(0, 8, 16, 1);
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.NearestFilter;
      // mipmapped, so from across the room it's a dark see-through mesh rather than nothing at all
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    const netM = new THREE.MeshLambertMaterial({ map: netTex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    /**
     * The model's window panels are painted (gray mesh with a made-up room behind it, from when it was made): find
     * them by their texture (gray or pale, hardly any color) and give them netting instead.
     */
    const netWindows = (root: THREE.Object3D) =>
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || mesh.userData.netted) return;
        const mat = mesh.material as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
        const img = mat.map?.image as CanvasImageSource & { width: number; height: number } | undefined;
        if (!img?.width) return;
        const cv = document.createElement('canvas');
        cv.width = img.width;
        cv.height = img.height;
        const cg = cv.getContext('2d', { willReadFrequently: true })!;
        cg.drawImage(img, 0, 0);
        const px = cg.getImageData(0, 0, cv.width, cv.height).data;
        const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        const pos = geo.getAttribute('position');
        const uvA = geo.getAttribute('uv');
        const n = pos.count / 3;
        // each triangle: where it is, which way it faces, and what's painted at its middle
        const tri = Array.from({ length: n }, () => ({ c: new THREE.Vector3(), nr: new THREE.Vector3(), band: false, strict: false }));
        const ta = new THREE.Vector3();
        const tb = new THREE.Vector3();
        const tc = new THREE.Vector3();
        for (let t = 0; t < n; t++) {
          const T = tri[t];
          ta.fromBufferAttribute(pos, t * 3);
          tb.fromBufferAttribute(pos, t * 3 + 1);
          tc.fromBufferAttribute(pos, t * 3 + 2);
          T.c.copy(ta).add(tb).add(tc).divideScalar(3);
          T.nr.subVectors(tc, tb).cross(new THREE.Vector3().subVectors(ta, tb)).normalize();
          // the panels are upright, between the yellow band and the top tubes (the model's own units)
          T.band = T.c.y > WIN_Y[0] && T.c.y < WIN_Y[1] && Math.max(Math.abs(T.nr.x), Math.abs(T.nr.z)) > 0.93;
          if (!T.band) continue;
          let u = 0;
          let v = 0;
          for (let k = 0; k < 3; k++) {
            u += uvA.getX(t * 3 + k) / 3;
            v += uvA.getY(t * 3 + k) / 3;
          }
          const x = Math.min(cv.width - 1, Math.max(0, Math.floor(u * cv.width)));
          const y = Math.min(cv.height - 1, Math.max(0, Math.floor((mat.map!.flipY ? 1 - v : v) * cv.height)));
          const q = (y * cv.width + x) * 4;
          const mx = Math.max(px[q], px[q + 1], px[q + 2]) / 255;
          const mn = Math.min(px[q], px[q + 1], px[q + 2]) / 255;
          // surely a window: gray or pale, hardly any color
          T.strict = mx > 0.2 && (mx - mn) / mx < 0.3;
        }
        // A window is a rectangle on a wall. Per wall (x or z, which side) find it from the surely-window triangles
        // on whichever face of the wall has more of them, then every flat triangle in that rectangle on either face is
        // window (smears of the tubes' red painted into it too); the tubes round it are left alone.
        const isWin = new Array<boolean>(n).fill(false);
        const pct = (vals: number[], p: number) => {
          const sorted = [...vals].sort((a2, b3) => a2 - b3);
          return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * sorted.length)))];
        };
        (['x', 'z'] as const).forEach((ax) => {
          const oth = ax === 'x' ? 'z' : 'x';
          [1, -1].forEach((side) => {
            const faces = [1, -1].map((sg) => tri.map((T, t) => t).filter((t) => tri[t].strict && Math.sign(tri[t].nr[ax]) === sg && Math.abs(tri[t].nr[ax]) > 0.93 && Math.sign(tri[t].c[ax]) === side));
            const best = faces[0].length >= faces[1].length ? faces[0] : faces[1];
            if (best.length < 20) return;
            // (a little past its painted edge, so no teeth of the old paint are left along the tubes)
            const lo = pct(best.map((t) => tri[t].c[oth]), 0.02) - 0.035;
            const hi = pct(best.map((t) => tri[t].c[oth]), 0.98) + 0.035;
            const ylo = pct(best.map((t) => tri[t].c.y), 0.02) - 0.03;
            const yhi = pct(best.map((t) => tri[t].c.y), 0.98) + 0.03;
            [1, -1].forEach((sg, fi) => {
              if (faces[fi].length < 5) return;
              const plane = pct(faces[fi].map((t) => tri[t].c[ax]), 0.5);
              tri.forEach((T, t) => {
                if (T.band && Math.sign(T.nr[ax]) === sg && Math.abs(T.nr[ax]) > 0.93 && Math.abs(T.c[ax] - plane) < 0.03 && T.c[oth] > lo && T.c[oth] < hi && T.c.y > ylo && T.c.y < yhi) isWin[t] = true;
              });
            });
          });
        });
        // reorder: the painted triangles first, the window panels after, with their own uvs in meters
        const order = [...Array(n).keys()].sort((a, b) => Number(isWin[a]) - Number(isWin[b]));
        const nWin = isWin.filter(Boolean).length;
        const P = new Float32Array(n * 9);
        const UV = new Float32Array(n * 6);
        const N = new Float32Array(n * 9);
        const nrm = geo.getAttribute('normal');
        const a = new THREE.Vector3();
        const b2 = new THREE.Vector3();
        const c2 = new THREE.Vector3();
        const fn = new THREE.Vector3();
        order.forEach((t, w) => {
          a.fromBufferAttribute(pos, t * 3);
          b2.fromBufferAttribute(pos, t * 3 + 1);
          c2.fromBufferAttribute(pos, t * 3 + 2);
          fn.subVectors(c2, b2).cross(new THREE.Vector3().subVectors(a, b2)).normalize();
          const ax = Math.abs(fn.x) > Math.abs(fn.z) ? 'z' : 'x';
          [a, b2, c2].forEach((p, k) => {
            P.set([p.x, p.y, p.z], (w * 3 + k) * 3);
            if (nrm) N.set([nrm.getX(t * 3 + k), nrm.getY(t * 3 + k), nrm.getZ(t * 3 + k)], (w * 3 + k) * 3);
            if (isWin[t]) UV.set([(ax === 'x' ? p.x : p.z) * 70, p.y * 70], (w * 3 + k) * 2);
            else UV.set([uvA.getX(t * 3 + k), uvA.getY(t * 3 + k)], (w * 3 + k) * 2);
          });
        });
        const out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.BufferAttribute(P, 3));
        out.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
        if (nrm) out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
        else out.computeVertexNormals();
        out.addGroup(0, (n - nWin) * 3, 0);
        out.addGroup((n - nWin) * 3, nWin * 3, 1);
        mesh.geometry = out;
        mesh.material = [mat, netM];
        mesh.userData.netted = true;
      });
    /** The window panels' height on Sam's model (its own units, as loaded: the node's scale is in the mesh). */
    const WIN_Y: [number, number] = [-0.3, 0.42];
    let house: { m: THREE.Object3D; s: number } | null = null;
    kit.dress('party-bouncehouse', castle, [2.9, HOUSE_H, 3.9], [0, 0, 0], HOUSE_RY, [blow], {
      uniform: true,
      tint: 0xffffff,
      onModel: (m) => {
        netWindows(m);
        house = { m, s: m.scale.x };
      },
    });
    // its body, down in the balls, and its slide out over them
    block(HOUSE_C[0], HOUSE_C[1], HM.halfW * hk, 0.685 * hk, HOUSE_RY);
    block(SLIDE_MID.x, SLIDE_MID.z, 0.4 * hk, SLIDE_TOP.distanceTo(SLIDE_TIP) / 2, HOUSE_RY);
    rideObjs.push(castle);
    roomTicks.push({
      room,
      tick: (_d, t) => {
        // it bounces (Sam, 2026-12-11): as if kids were jumping in it, a springy squash and a wobble, and a big one
        // every time you land when it's you in there
        const k0 = house?.s ?? 1;
        const kids = Math.pow(Math.abs(Math.sin(t * 3.1)), 4) * 0.03 + Math.pow(Math.abs(Math.sin(t * 2.2 + 1.3)), 4) * 0.02;
        const sq = kids + (0.45 - Math.min(0.45, bouncing)) * (bouncing > 0 ? 0.16 : 0);
        (house?.m ?? blow).scale.set(k0 * (1 + sq * 0.5), k0 * (1 - sq), k0 * (1 + sq * 0.5));
        castle.rotation.set(Math.sin(t * 1.9) * 0.008 + Math.sin(t * 3.1) * sq * 0.1, 0, Math.sin(t * 1.5 + 0.7) * 0.01);
      },
    });
    // the blower that keeps it up, humming at the back, its hose into the house's side
    const bl = onHouse(0.55, HM.base, -1.12);
    // (it's back in the pit, half in the balls)
    const by = inPit(bl.x, bl.z) ? -0.2 : 0;
    box(0.7, 0.55, 0.5, L(PARTY_HEX[3]), bl.x, by + 0.275, bl.z, HOUSE_RY);
    const hoseTo = onHouse(0.3, -0.55, -0.92);
    const hose = new THREE.CatmullRomCurve3([new THREE.Vector3(bl.x, by + 0.3, bl.z), bl.clone().lerp(hoseTo, 0.5).setY(by + 0.12), hoseTo]);
    add(new THREE.TubeGeometry(hose, 12, 0.13, 8, false), L(PARTY_HEX[2]), 0, 0, 0);
    block(bl.x, bl.z, 0.38, 0.28, HOUSE_RY);
  }

  // ---- the bounce house ride: click it and you climb up its slide, bounce a few times, then slide down and fly off
  // the end into the ball pit
  type Phase = 'walk' | 'climb' | 'bounce' | 'slide' | 'fly' | 'splash';
  const ride = { on: false, phase: 'walk' as Phase, t: 0, len: 1, fx: 0, fz: 0, fy: EYE };
  const SIT = 0.9;
  const STAND = 1.1;
  const slideCurve = new THREE.CatmullRomCurve3([FLOOR_C.clone().setX(FLOOR_C.x - 0.6), SLIDE_TOP, SLIDE_MID, SLIDE_TIP]);
  const tangent = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const frame = (lx: number, ly: number, lz: number, th: number, pitch: number): DriveFrame => {
    const [x, z] = toWorld(lx, lz);
    return { x, y: ly, z, yaw: kit.yawToWorld(th), pitch };
  };
  const next = (p: Phase, len: number) => {
    ride.phase = p;
    ride.t = 0;
    ride.len = len;
  };
  const startRide = () => {
    if (ride.on) return;
    const [fx, fz] = wader ?? FOOT;
    ride.on = true;
    ride.fx = fx;
    ride.fz = fz;
    ride.fy = eyeAt(fx, fz);
    next('walk', Math.max(0.6, Math.hypot(FOOT[0] - fx, FOOT[1] - fz) / 3));
  };
  /** Facing into the house (up its slide) and out (down it, toward the way in). */
  const IN = Math.atan2(-SLIDE_DIR[0], -SLIDE_DIR[1]);
  const OUT = Math.atan2(SLIDE_DIR[0], SLIDE_DIR[1]);
  const climbCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(FOOT[0], 0, FOOT[1]), SLIDE_TIP.clone(), SLIDE_MID.clone(), SLIDE_TOP.clone()]);
  /** The train ride's own drive (set up with the train, further down): null when you're not on it. */
  let trainDrive: ((dt: number, interrupt: boolean) => DriveFrame | null) | null = null;
  let trainRiding = () => false;
  kit.walk.drive = (dt, interrupt) => {
    const onTrain = trainDrive?.(dt, interrupt);
    if (onTrain) return onTrain;
    if (!ride.on) return null;
    ride.t += Math.min(dt, 0.1);
    const k = Math.min(1, ride.t / ride.len);
    const e = smooth(k);
    switch (ride.phase) {
      case 'walk': {
        if (interrupt) {
          ride.on = false;
          return null;
        }
        const x = ride.fx + (FOOT[0] - ride.fx) * e;
        const z = ride.fz + (FOOT[1] - ride.fz) * e;
        const toward = Math.atan2(FOOT[0] - ride.fx, FOOT[1] - ride.fz);
        wader = [x, z];
        if (k >= 1) next('climb', 1.6);
        return frame(x, ride.fy + (eyeAt(FOOT[0], FOOT[1]) - ride.fy) * e, z, lerpAngle(toward, IN, smooth(k * 1.4)), 0);
      }
      case 'climb': {
        wader = null;
        // up the slide on hands and knees, out of the balls
        climbCurve.getPointAt(e, pt);
        const y = k < 0.25 ? eyeAt(FOOT[0], FOOT[1]) + (SLIDE_TIP.y + STAND - eyeAt(FOOT[0], FOOT[1])) * smooth(k / 0.25) : pt.y + STAND;
        if (Math.floor(k * 6) !== Math.floor((k - 0.02) * 6)) sfx.blip();
        if (k >= 1) {
          next('bounce', 2.8);
          sfx.whirr();
        }
        return frame(pt.x, y + Math.sin(k * Math.PI * 6) * 0.03, pt.z, IN, 0.05);
      }
      case 'bounce': {
        // in, three big bounces, and round to face the slide
        const p = SLIDE_TOP.clone().lerp(FLOOR_C, smooth(Math.min(1, k * 2)));
        const hop = Math.abs(Math.sin(k * Math.PI * 3)) * 0.45 * (1 - k * 0.4);
        bouncing = hop;
        if (Math.floor(k * 3) !== Math.floor((k - 0.04) * 3)) sfx.land();
        if (k >= 1) {
          bouncing = 0;
          next('slide', 1.3);
        }
        return frame(p.x, FLOOR_C.y + STAND + hop, p.z, lerpAngle(IN, OUT, smooth(Math.max(0, k * 1.6 - 0.6))), -0.1 * hop);
      }
      case 'slide': {
        const u = Math.pow(k, 1.5);
        slideCurve.getPointAt(u, pt);
        slideCurve.getTangentAt(u, tangent);
        if (k >= 1) {
          next('fly', 0.75);
          sfx.whirr();
        }
        return frame(pt.x, pt.y + STAND - (STAND - SIT) * Math.min(1, k * 3), pt.z, OUT, -0.15);
      }
      case 'fly': {
        // off the end and up, and down into the balls
        const x = SLIDE_TIP.x + (LAND[0] - SLIDE_TIP.x) * k;
        const z = SLIDE_TIP.z + (LAND[1] - SLIDE_TIP.z) * k;
        const y0 = SLIDE_TIP.y + SIT;
        const y1 = eyeAt(LAND[0], LAND[1]);
        const y = y0 + (y1 - y0) * k + Math.sin(k * Math.PI) * 0.8;
        if (k >= 1) {
          next('splash', 0.9);
          splash(LAND[0], LAND[1]);
          wader = [LAND[0], LAND[1]];
          sfx.land();
        }
        return frame(x, y, z, OUT, 0.15 - 0.5 * k);
      }
      case 'splash': {
        const rest = eyeAt(LAND[0], LAND[1]);
        const dip = Math.sin(Math.min(1, k * 1.4) * Math.PI) * 0.3;
        if (k >= 1) ride.on = false;
        return frame(LAND[0], rest - dip, LAND[1], OUT, -0.2 * (1 - k));
      }
    }
    return null;
  };
  rideObjs.forEach((obj) => heroToys.push({ obj, hit: { kind: 'note', label: 'Bounce in the bounce house', lines: [] }, active: () => !ride.on && !trainRiding(), act: startRide }));

  // ---- wading: the pit takes over your step anywhere near it, sinking you to the chest in the middle
  kit.walk.step = (x, z, mx, mz, r) => {
    const [px, pz] = kit.toLocal(x, z);
    const [nx, nz] = kit.toLocal(x + mx, z + mz);
    if (inset(px, pz) < -0.45 && inset(nx, nz) < -0.45) {
      wader = null;
      return null;
    }
    // slower in the balls
    const slow = inset(px, pz) > 0.2 ? 0.6 : 1;
    let tx = x + mx * slow;
    let tz = z + mz * slow;
    const stuck = kit.blockedAt(x, z, r);
    if (!stuck && kit.blockedAt(tx, z, r)) tx = x;
    if (!stuck && kit.blockedAt(tx, tz, r)) tz = z;
    const [lx, lz] = kit.toLocal(tx, tz);
    wader = [lx, lz];
    return { x: tx, z: tz, y: eyeAt(lx, lz), turn: 0 };
  };

  // ---- the LAN table (Sam, 2026-12-11: a kids' party meets a LAN party, and PC gaming at that): out in the room
  // right of the pedestal, four chunky old PCs in party hats, one per player color, their chairs empty (it's waiting
  // for friends), the screens waiting for players to join; cables everywhere, a hub blinking at the end, a pizza
  kit.propStart('kids-table', 'the LAN table');
  {
    const TX = 3.3;
    const TZ = 16.4;
    const top = 0.75;
    const cable = L(0x2f6fd6);
    // a paper cloth over it, hanging to a scalloped hem
    box(3.26, 0.05, 1.36, L(0xfff4dc), TX, top, TZ);
    [
      [3.27, 0, 0.685, 0],
      [3.27, 0, -0.685, Math.PI],
      [1.37, 1.635, 0, Math.PI / 2],
      [1.37, -1.635, 0, -Math.PI / 2],
    ].forEach(([w, x, z, ry]) => add(planeGeo(w, 0.34), L(0xffffff, { map: clothTex(w, 0.34, PARTY[1]), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }), TX + x, top - 0.15, TZ + z, ry));
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => box(0.07, top, 0.07, L(0xdddddd), TX + sx * 1.5, top / 2, TZ + sz * 0.58)));
    block(TX, TZ, 1.65, 1.08);
    // the screens: a pixel font on a dark CRT, P1 ready, the others waiting
    const screens: LanScreen[] = [];
    const lan = lanGame(screens, sfx);
    const seats: Array<[number, number]> = [
      [TX + 0.95, -1],
      [TX - 0.95, -1],
      [TX + 0.95, 1],
      [TX - 0.95, 1],
    ];
    seats.forEach(([x, side], i) => {
      const hex = PARTY[i];
      // the chair, pushed in a little, empty, no two quite straight
      foldingChair(kit, group(x + [0.03, -0.05, 0.04, -0.02][i], 0, TZ + side * 1.06, (side < 0 ? 0 : Math.PI) + [0.12, -0.2, -0.1, 0.3][i]), PARTY_HEX[i]);
      const mon = group(x, top + 0.03, TZ + side * 0.24, (side < 0 ? Math.PI : 0) + [0.08, -0.1, -0.06, 0.12][i]);
      const cv = document.createElement('canvas');
      cv.width = 96;
      cv.height = 72;
      const tex = new THREE.CanvasTexture(cv);
      tex.magFilter = THREE.NearestFilter;
      tex.colorSpace = THREE.SRGBColorSpace;
      screens.push(lanScreen(cv, tex, i));
      crt(kit, mon, i, new THREE.MeshBasicMaterial({ map: tex }));
      keysAndMouse(kit, mon, 0.31, PARTY_HEX[i]);
      const joinHit = { kind: 'note' as const, label: 'Press any key', lines: [] as string[] };
      heroToys.push({ obj: mon, hit: joinHit, active: () => lan.canJoin(i), act: () => lan.join(i) });
      // its tower on the floor by the chair
      pcTower(kit, group(x + 0.44, 0, TZ + side * 0.72, side < 0 ? Math.PI : 0), i);
      // a party hat on every monitor (Sam's party-partyhat), a code cone till it loads
      const hatAt = group(x + 0.08, top + 0.465, TZ + side * 0.31, 0.3 * i);
      const cone = add(new THREE.ConeGeometry(0.09, 0.26, 10), L(PARTY_HEX[(i + 2) % PARTY_HEX.length]), 0, 0.13, 0, 0, hatAt);
      hatAt.rotation.z = (i % 2 ? 1 : -1) * 0.25;
      kit.dress('party-partyhat', hatAt, [0.2, 0.28, 0.2], [0, 0, 0], 0, [cone], { uniform: true, tint: 0xffffff });
    });
    // the hub at the end, its lights blinking, and the cables over the table to it
    const hub = group(TX + 1.42, top + 0.03, TZ, Math.PI / 2);
    box(0.36, 0.06, 0.18, L(0x3a3f4a), 0, 0.03, 0, 0, hub);
    const leds = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => add(new THREE.BoxGeometry(0.016, 0.012, 0.01), glow(k < 4 ? 0x5aff7a : 0xffc53d), -0.12 + k * 0.034, 0.045, 0.092, 0, hub));
    seats.forEach(([x, side]) => {
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, top + 0.06, TZ + side * 0.08),
        new THREE.Vector3((x + TX + 1.42) / 2, top + 0.035, TZ + side * (0.2 + rnd() * 0.12)),
        new THREE.Vector3(TX + 1.34, top + 0.05, TZ + side * 0.05),
      ]);
      add(new THREE.TubeGeometry(c, 12, 0.012, 4, false), cable, 0, 0, 0);
    });
    // and a tangle off the end of the table to the floor
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(TX + 1.55, top + 0.05, TZ), new THREE.Vector3(TX + 1.7, 0.4, TZ + 0.2), new THREE.Vector3(TX + 1.55, 0.02, TZ + 0.5), new THREE.Vector3(TX + 1.9, 0.02, TZ + 0.1), new THREE.Vector3(TX + 1.6, 0.02, TZ - 0.3)]), 30, 0.014, 4, false), cable, 0, 0, 0);
    let ledT = 0;
    roomTicks.push({
      room,
      tick: (dt) => {
        ledT += Math.min(dt, 0.1);
        if (ledT > 0.18) {
          ledT = 0;
          leds.forEach((l) => (l.visible = rnd() > 0.35));
        }
        lan.tick(Math.min(dt, 0.1));
      },
    });
    // a pizza in the middle (the store's pizza box), and a fizzy drink by every keyboard
    const pizzaAt = group(TX, top + 0.03, TZ, 0.3);
    const pizzaStand = box(0.42, 0.05, 0.42, L(0xe8d8b0), 0, 0.025, 0, 0, pizzaAt);
    kit.dress('pizzabox', pizzaAt, [0.46, 0.06, 0.46], [0, 0, 0], 0, [pizzaStand], {});
    seats.forEach(([x, side], i) => {
      add(new THREE.CylinderGeometry(0.045, 0.035, 0.13, 8), L(PARTY_HEX[(i + 2) % 4]), x - 0.3, top + 0.095, TZ + side * 0.5);
      add(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 4), L(0xffffff), x - 0.29, top + 0.18, TZ + side * 0.5).rotation.z = 0.25;
    });
  }
  kit.propEnd();

  // ---- the cake table (the kids' party half): a round kids' table left of the pedestal, four little chairs, plates
  // and party hats, and Sam's cake in the middle with candles you can blow out
  kit.propStart('cake-table', 'the cake table');
  {
    const TX = -2.9;
    const TZ = 16.6;
    const top = 0.6;
    add(new THREE.CylinderGeometry(0.78, 0.78, 0.04, 24), L(0xfff4dc), TX, top, TZ);
    add(new THREE.CylinderGeometry(0.8, 0.8, 0.12, 24, 1, true), L(PARTY_HEX[0], { side: THREE.DoubleSide }), TX, top - 0.07, TZ);
    add(new THREE.CylinderGeometry(0.06, 0.09, top, 8), L(0xdddddd), TX, top / 2, TZ);
    add(new THREE.CylinderGeometry(0.32, 0.36, 0.03, 16), L(0xdddddd), TX, 0.015, TZ);
    block(TX, TZ, 0.82, 0.82);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i / 4) * Math.PI * 2;
      const cx = TX + Math.cos(a) * 1.05;
      const cz = TZ + Math.sin(a) * 1.05;
      const chair = group(cx, 0, cz, Math.atan2(TX - cx, TZ - cz));
      kidsChair(kit, chair, PARTY_HEX[i]);
      // a plate, a cup, and a party hat at every place
      const px = TX + Math.cos(a) * 0.55;
      const pz = TZ + Math.sin(a) * 0.55;
      add(new THREE.CylinderGeometry(0.13, 0.13, 0.012, 12), L(0xffffff), px, top + 0.026, pz);
      add(new THREE.CylinderGeometry(0.04, 0.032, 0.11, 8), L(PARTY_HEX[(i + 1) % 4]), px + Math.cos(a + 1.2) * 0.2, top + 0.075, pz + Math.sin(a + 1.2) * 0.2);
      const hatAt = group(px + Math.cos(a - 1.2) * 0.18, top + 0.02, pz + Math.sin(a - 1.2) * 0.18, a);
      const cone = add(new THREE.ConeGeometry(0.08, 0.22, 10), L(PARTY_HEX[(i + 2) % 4]), 0, 0.11, 0, 0, hatAt);
      hatAt.rotation.z = 0.9;
      kit.dress('party-partyhat', hatAt, [0.16, 0.22, 0.16], [0, 0, 0], 0, [cone], { uniform: true, tint: 0xffffff });
    }
    // the cake, in the middle of it all (Sam's party-cake), with candles you can blow out; a code cake stands in
    const cakeStand: THREE.Object3D[] = [];
    const cakeTop0 = (
      [
        [0.36, 0.26, 0xfff4dc],
        [0.26, 0.22, 0xffffff],
      ] as Array<[number, number, number]>
    ).reduce((y, [r, h, hex], i) => {
      cakeStand.push(add(new THREE.CylinderGeometry(r, r, h, 18), L(hex), TX, y + h / 2, TZ));
      const rim = add(new THREE.TorusGeometry(r, 0.03, 5, 18), L(PARTY_HEX[i * 2]), TX, y + h, TZ);
      rim.rotation.x = Math.PI / 2;
      cakeStand.push(rim);
      return y + h;
    }, top + 0.03);
    const CAKE_H = 0.62;
    kit.dress('party-cake', room, [0.7, CAKE_H, 0.7], [TX, top + 0.03, TZ], 0.4, cakeStand, { uniform: true, tint: 0xffffff });
    // candles round the cherry, on the frosting (about three quarters of the way up Sam's cake)
    const cakeTop = Math.max(cakeTop0, top + 0.03 + CAKE_H * 0.74);
    const flames: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const cx = TX + Math.cos(a) * 0.17;
      const cz = TZ + Math.sin(a) * 0.17;
      box(0.035, 0.22, 0.035, L(PARTY_HEX[i]), cx, cakeTop + 0.11, cz);
      const fl = add(new THREE.ConeGeometry(0.035, 0.1, 6), glow(0xffb02e), cx, cakeTop + 0.27, cz);
      flames.push(fl);
    }
    let outT = -1;
    const cakeHit = new THREE.Group();
    cakeHit.position.set(TX, (cakeTop + top) / 2, TZ);
    room.add(cakeHit);
    add(new THREE.CylinderGeometry(0.4, 0.4, cakeTop - top + 0.3, 10), new THREE.MeshBasicMaterial({ visible: false }), 0, 0, 0, 0, cakeHit);
    heroToys.push({
      obj: cakeHit,
      hit: { kind: 'note', label: 'Make a wish', lines: [] },
      active: () => outT < 0,
      act: () => {
        outT = 0;
        sfx.rustle();
      },
    });
    roomTicks.push({
      room,
      tick: (dt, t) => {
        if (outT >= 0) {
          outT += Math.min(dt, 0.1);
          flames.forEach((f, i) => (f.visible = outT < 0.15 + i * 0.06 || outT > 7));
          if (outT > 7) {
            outT = -1;
            sfx.twinkle();
          }
        }
        flames.forEach((f, i) => (f.scale.y = 1 + Math.sin(t * 13 + i * 2) * 0.18));
      },
    });
  }
  kit.propEnd();

  // the room's counts (everyone's copies of your games): the invitation and the board's last line use them
  let crowd: CrowdCounts | null = null;

  // ---- the invitations: a stack on a little table by the way in. Take one and it's for one of the room's games:
  // how many other members own it and whether most of them have played it. Counts only, never names.
  kit.propStart('invitations', "the invitations table");
  {
    const IX = 2.7;
    const IZ = 13.95;
    const TOP = 0.74;
    add(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 16), L(0xffffff), IX, TOP, IZ);
    add(new THREE.CylinderGeometry(0.45, 0.47, 0.16, 16), L(PARTY_HEX[0]), IX, TOP - 0.09, IZ);
    add(new THREE.CylinderGeometry(0.04, 0.06, TOP - 0.1, 8), L(0xdddddd), IX, (TOP - 0.1) / 2, IZ);
    add(new THREE.CylinderGeometry(0.24, 0.26, 0.03, 12), L(0xdddddd), IX, 0.015, IZ);
    block(IX, IZ, 0.46, 0.46);
    // the stack of envelopes
    const stack = group(IX - 0.12, TOP + 0.02, IZ + 0.05, 0.3);
    for (let k = 0; k < 7; k++) box(0.3, 0.018, 0.22, L([0xf6b3ad, 0xffe3a0, 0xb4cdf5][k % 3]), (rnd() - 0.5) * 0.02, 0.01 + k * 0.02, (rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.15, stack);
    // the card you took, standing on a little easel
    const W = 300;
    const H = 330;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const easel = group(IX + 0.16, TOP + 0.02, IZ - 0.06, -0.35);
    box(0.02, 0.24, 0.02, L(0x8a6a42), 0, 0.12, 0.05, 0, easel).rotation.x = -0.25;
    const card = add(planeGeo(0.26, 0.286), L(0xffffff, { map: tex }), 0, 0.16, 0, 0, easel);
    card.rotation.x = -0.2;
    card.visible = false;
    const byTitle = [...items].sort((a, b) => a.title.localeCompare(b.title));
    let k = -1;
    let tT = -1;
    const cardHit = { kind: 'note' as const, label: 'Your invitation', lines: [] as string[], read: undefined as Readable | undefined };
    const info = (item: StoreItem): InviteInfo => {
      const c = crowd?.get(item.appId);
      const rare = !!c && c.members === null;
      const most = c?.most ?? null;
      return {
        title: item.title,
        room: `Room ${kit.roman(ri + 1)}, the Rotunda`,
        members: !c ? 'Not counted yet' : rare ? 'Only a handful' : `About ${c.members!.toLocaleString('en-US')} members`,
        played: most === 'unopened' ? "Most haven't yet" : most === 'opened' ? 'Most of them have' : most === 'split' ? 'About half' : c ? 'Too few to say' : '—',
        rsvp: !c
          ? "The library counts everyone's copies once a day. This one isn't on its shelves yet."
          : most === 'unopened'
            ? "Most of the members who own it are waiting for someone too. Bring a friend: that's the whole game."
            : most === 'opened'
              ? 'Most of the members who own it have played it. One of them could show you the way.'
              : most === 'split'
                ? 'About half the members who own it have played it. Half the party is already here.'
                : 'Only a few members own this one. A small party, then.',
      };
    };
    const take = () => {
      if (!byTitle.length || (tT >= 0 && tT < 0.7)) return;
      k = (k + 1) % byTitle.length;
      const inf = info(byTitle[k]);
      const g2 = cv.getContext('2d')!;
      drawInvite(g2, W, H, inf);
      tex.needsUpdate = true;
      cardHit.read = undefined;
      card.visible = true;
      tT = 0;
      sfx.crinkle();
      window.setTimeout(() => (cardHit.read = { title: 'Your invitation', w: W, h: H, draw: (g, w, h) => drawInvite(g, w, h, inf) }), 700);
    };
    heroToys.push({ obj: stack, hit: { kind: 'note', label: 'Take an invitation', lines: [] }, act: take });
    heroToys.push({ obj: card, hit: cardHit, active: () => card.visible && !!cardHit.read });
    roomTicks.push({
      room,
      tick: (dt) => {
        if (tT < 0) return;
        tT += Math.min(dt, 0.1);
        // up out of the stack and onto the easel
        const e = smooth(tT / 0.6);
        card.position.set(-0.26 * (1 - e), 0.16 - 0.1 * (1 - e) + Math.sin(e * Math.PI) * 0.12, 0.08 * (1 - e));
        card.rotation.x = -0.2 - (1 - e) * 1.2;
        if (tT > 0.6) tT = -1;
      },
    });
  }
  kit.propEnd();

  // ---- pin the tail on the inchworm: a poster on the wall by the way in, a blindfold and a hook of paper tails.
  // You're blindfolded: every click pins a tail near where it should go, usually not that near. Nothing's saved.
  {
    const PX = -3.0;
    const PY = 1.75;
    const PZ0 = SHOP_Z + 0.16;
    const PW = 2.2;
    const PH = 1.65;
    const poster = add(planeGeo(PW, PH), L(0xffffff, { map: posterTex() }), PX, PY, PZ0);
    box(PW + 0.1, PH + 0.1, 0.03, L(0x3b7de0), PX, PY, PZ0 - 0.02);
    // the blindfold and the tails, on hooks beside it
    box(0.05, 0.05, 0.1, L(0x8a8f99), PX + PW / 2 + 0.3, 1.5, PZ0);
    box(0.06, 0.5, 0.02, L(0x1b1c22), PX + PW / 2 + 0.3, 1.24, PZ0 + 0.03);
    box(0.05, 0.05, 0.1, L(0x8a8f99), PX - PW / 2 - 0.3, 1.5, PZ0);
    const mats = PARTY.map((col) => new THREE.MeshLambertMaterial({ map: tailTex(col), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
    for (let i = 0; i < 4; i++) {
      const t = add(planeGeo(0.3, 0.11), mats[i], PX - PW / 2 - 0.3, 1.38 - i * 0.03, PZ0 + 0.04 + i * 0.004);
      t.rotation.z = -Math.PI / 2 + (i - 1.5) * 0.1;
    }
    // where the tail goes, in the poster's own meters (the dashed circle)
    const TX = ((40 - 128) / 256) * PW;
    const TY = ((96 - 130) / 192) * PH;
    const tails: THREE.Mesh[] = [];
    let best = Infinity;
    const hit = { kind: 'note' as const, label: 'Pin the tail', lines: [] as string[] };
    const pin = () => {
      // somewhere round the poster, now and then close
      const r = 0.03 + Math.pow(rnd(), 0.8) * 0.95;
      const a = rnd() * Math.PI * 2;
      const x = Math.max(-PW / 2 + 0.15, Math.min(PW / 2 - 0.15, TX + Math.cos(a) * r));
      const y = Math.max(-PH / 2 + 0.08, Math.min(PH / 2 - 0.08, TY + Math.sin(a) * r));
      const off = Math.round(Math.hypot(x - TX, y - TY) * 100);
      const t = add(planeGeo(0.3, 0.11), mats[tails.length % mats.length], PX + x + 0.13, PY + y, PZ0 + 0.01 + (tails.length % 20) * 0.002);
      t.rotation.z = (rnd() - 0.5) * 1.6;
      tails.push(t);
      if (tails.length > 14) room.remove(tails.shift()!);
      sfx.thump();
      // a new closest: a little fanfare
      if (off < best) {
        best = off;
        if (tails.length > 1) sfx.land();
      }
      hit.label = `Pin the tail (closest: ${best} cm off)`;
    };
    heroToys.push({ obj: poster, hit, act: pin });
  }

  // ---- the toy train: round the room up under the balloons, presents on its cars. Still till the first party;
  // after that it never quite stops, and it races while the piñata goes.
  // (Sam, 2026-12-11: not just round the edges) it winds: down the left wall, round behind the castle, down
  // over the balls in front of its slide, back across the front of the room, out round the right
  // side and the corner, and home along the front
  const trackCurve = new THREE.CatmullRomCurve3(
    (
      [
        [-4.4, 13.9],
        [-6.4, 17.4],
        [-8.0, 21.6],
        [-8.4, 25.4],
        [-5.6, 26.75],
        [-1.0, 26.6],
        [1.9, 24.6],
        [0.7, 21.6],
        [-1.6, 20.2],
        [-3.4, 18.6],
        [-1.2, 16.2],
        [2.0, 16.8],
        [4.8, 19.4],
        [5.6, 23.6],
        [7.4, 26.3],
        [8.9, 24.0],
        [7.1, 19.4],
        [5.6, 15.8],
        [3.6, 13.7],
        [0.6, 14.5],
        [-1.9, 13.7],
      ] as Array<[number, number]>
    ).map(([x, z]) => new THREE.Vector3(x, TRACK_Y, z)),
    true,
    'centripetal',
  );
  const trackLen = trackCurve.getLength();
  // a wooden toy track: two beams under the rails and ties across them, so from the floor it reads as a railway
  [-0.13, 0.13].forEach((o) =>
    add(
      sweep(
        trackCurve,
        [
          [o - 0.035, 0],
          [o + 0.035, 0],
          [o + 0.035, -0.05],
          [o - 0.035, -0.05],
          [o - 0.035, 0],
        ],
        220,
        true,
      ),
      L(PARTY_HEX[1]),
      0,
      0,
      0,
    ),
  );
  {
    const n = Math.round(trackLen / 0.24);
    const ties = new THREE.InstancedMesh(new THREE.BoxGeometry(0.44, 0.03, 0.09), L(0xffffff), n);
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    for (let k = 0; k < n; k++) {
      const p = trackCurve.getPointAt(k / n);
      const t = trackCurve.getTangentAt(k / n);
      o.position.set(p.x, p.y - 0.062, p.z);
      o.rotation.y = Math.atan2(t.x, t.z);
      o.updateMatrix();
      ties.setMatrixAt(k, o.matrix);
      ties.setColorAt(k, c.set([0xd9a860, 0xcf9c52, 0xe0b26c][k % 3]));
    }
    ties.frustumCulled = false;
    room.add(ties);
  }
  [-0.13, 0.13].forEach((o) => {
    const rail = new THREE.CatmullRomCurve3(
      trackCurve.getSpacedPoints(160).slice(0, 160).map((p, i, all) => {
        const nx = all[(i + 1) % all.length];
        const t = new THREE.Vector3().subVectors(nx, p).normalize();
        return new THREE.Vector3(p.x - t.z * o, p.y + 0.02, p.z + t.x * o);
      }),
      true,
    );
    add(new THREE.TubeGeometry(rail, 220, 0.02, 4, true), L(0xd8dde6), 0, 0, 0);
  });
  // hung from the ceiling on rods to one side of it, an arm under the track to each, so the train runs clear of them
  {
    const rodM = L(0x3a3a3a);
    for (let k = 0; k < 26; k++) {
      const u = k / 26;
      const p = trackCurve.getPointAt(u);
      const t = trackCurve.getTangentAt(u);
      const side = new THREE.Vector3(-t.z, 0, t.x).normalize().multiplyScalar(k % 2 ? 0.5 : -0.5);
      // on the room's side where the track runs along a wall
      if (halfAt(p.z + side.z) - Math.abs(p.x + side.x) < 0.15) side.negate();
      box(0.03, WEDGE_H - TRACK_Y + 0.1, 0.03, rodM, p.x + side.x, (WEDGE_H + TRACK_Y - 0.1) / 2, p.z + side.z);
      const arm = box(0.52, 0.03, 0.03, rodM, p.x + side.x / 2, TRACK_Y - 0.085, p.z + side.z / 2);
      arm.rotation.y = -Math.atan2(side.z, side.x);
    }
  }
  const train: Array<{ g: THREE.Object3D; s: number }> = [];
  {
    const engine = new THREE.Group();
    room.add(engine);
    box(0.34, 0.16, 0.7, L(0x222222), 0, 0.1, 0, 0, engine);
    const boiler = add(new THREE.CylinderGeometry(0.15, 0.15, 0.46, 10), L(PARTY_HEX[0]), 0, 0.32, 0.1, 0, engine);
    boiler.rotation.x = Math.PI / 2;
    box(0.34, 0.38, 0.26, L(PARTY_HEX[1]), 0, 0.37, -0.22, 0, engine);
    box(0.4, 0.05, 0.32, L(PARTY_HEX[3]), 0, 0.58, -0.22, 0, engine);
    add(new THREE.CylinderGeometry(0.06, 0.045, 0.2, 8), L(0x222222), 0, 0.55, 0.24, 0, engine);
    add(new THREE.ConeGeometry(0.17, 0.14, 4), L(PARTY_HEX[3]), 0, 0.13, 0.4, 0, engine).rotation.x = Math.PI / 2;
    [-1, 1].forEach((s) => [-0.22, 0.02, 0.24].forEach((z) => add(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 10), L(PARTY_HEX[2]), s * 0.18, 0.07, z, 0, engine).rotation.set(0, 0, Math.PI / 2)));
    train.push({ g: engine, s: 0 });
    for (let k = 0; k < 6; k++) {
      const car = new THREE.Group();
      room.add(car);
      box(0.34, 0.12, 0.56, L(PARTY_HEX[(k + 2) % PARTY_HEX.length]), 0, 0.1, 0, 0, car);
      [-1, 1].forEach((s) => [-0.18, 0.18].forEach((z) => add(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 8), L(0x222222), s * 0.18, 0.06, z, 0, car).rotation.set(0, 0, Math.PI / 2)));
      const ps = 0.26 + rnd() * 0.06;
      box(ps, ps, ps, paper[k % paper.length], 0, 0.16 + ps / 2, 0, rnd() * 0.6, car);
      box(0.05, ps + 0.01, ps + 0.01, ribbonM[k % ribbonM.length], 0, 0.16 + ps / 2, 0, 0, car);
      train.push({ g: car, s: -0.72 * (k + 1) });
    }
    // the last car's empty: a little open car with a bench, for you (the balloon lift takes you up to it)
    const rider = new THREE.Group();
    room.add(rider);
    box(0.34, 0.12, 0.56, L(PARTY_HEX[3]), 0, 0.1, 0, 0, rider);
    [-1, 1].forEach((s) => [-0.18, 0.18].forEach((z) => add(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 8), L(0x222222), s * 0.18, 0.06, z, 0, rider).rotation.set(0, 0, Math.PI / 2)));
    [-1, 1].forEach((s) => box(0.03, 0.08, 0.5, L(PARTY_HEX[0]), s * 0.16, 0.2, 0, 0, rider));
    box(0.3, 0.05, 0.14, L(0xfff4dc), 0, 0.2, -0.1, 0, rider);
    box(0.3, 0.16, 0.04, L(0xfff4dc), 0, 0.28, -0.17, 0, rider);
    train.push({ g: rider, s: -0.72 * 7 });
  }
  let trainS = trackLen * 0.62;
  const placeTrain = () => {
    train.forEach((c) => {
      const u = ((((trainS + c.s) % trackLen) + trackLen) % trackLen) / trackLen;
      trackCurve.getPointAt(u, pt);
      trackCurve.getTangentAt(u, tangent);
      c.g.position.copy(pt);
      c.g.rotation.set(0, Math.atan2(tangent.x, tangent.z), 0);
    });
  };
  placeTrain();

  // ---- ride the train (Sam, 2026-12-11): a bunch of balloons by the way in lifts you up to the track, shrinking you
  // to toy size on the way; you ride a lap in the empty last car, up among the streamers, and any step gets you off
  // and floats you back down.
  const LIFT: [number, number] = [-4.6, 18.4];
  kit.propStart('balloon-lift', 'the balloon lift');
  const liftG = group(LIFT[0], 0, LIFT[1], 0);
  const lift = new THREE.Group();
  liftG.add(lift);
  {
    box(0.3, 0.26, 0.3, paper[1], 0, 0.13, 0, 0.3, liftG);
    box(0.05, 0.27, 0.31, ribbonM[0], 0, 0.13, 0, 0.3, liftG);
    const strs: number[] = [];
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      const r = k ? 0.32 : 0;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = 2.3 + (k % 3) * 0.2 + (k ? 0 : 0.35);
      add(new THREE.SphereGeometry(0.24, 10, 8), L(PARTY_HEX[k % PARTY_HEX.length]), x, y, z, 0, lift).scale.y = 1.18;
      strs.push(0, 0.3, 0, x, y - 0.28, z);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(strs, 3));
    lift.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0x8a8f99 })));
    block(LIFT[0], LIFT[1], 0.22, 0.22);
  }
  kit.propEnd();
  // where you get on: the point on the track nearest the lift
  let boardU = 0;
  {
    let best = Infinity;
    for (let k = 0; k < 400; k++) {
      trackCurve.getPointAt(k / 400, pt);
      const d = Math.hypot(pt.x - LIFT[0], pt.z - LIFT[1]);
      if (d < best) {
        best = d;
        boardU = k / 400;
      }
    }
  }
  const RIDE_EYE = 0.62;
  const RIDE_SPEED = 2.4;
  const tr = { on: false, phase: 'walk' as 'walk' | 'rise' | 'ride' | 'float', t: 0, len: 1, fx: 0, fz: 0, fy: EYE, rode: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), yaw: 0 };
  trainRiding = () => tr.on;
  const riderCar = train[train.length - 1];
  const trainPhase = (p: typeof tr.phase, len: number) => {
    tr.phase = p;
    tr.t = 0;
    tr.len = len;
  };
  /** Off the train: float down from where you are to the floor a little way in toward the middle. */
  const floatDown = () => {
    lift.visible = true;
    const [cx, cz] = [riderCar.g.position.x, riderCar.g.position.z];
    tr.from.set(cx, TRACK_Y + RIDE_EYE, cz);
    const k = 1.8 / Math.max(1, Math.hypot(cx, cz - 20));
    tr.to.set(cx - cx * k, EYE, cz + (20 - cz) * k);
    trainPhase('float', 2.8);
    sfx.whirr();
  };
  trainDrive = (dt, interrupt) => {
    if (!tr.on) return null;
    const d = Math.min(dt, 0.1);
    tr.t += d;
    const k = Math.min(1, tr.t / tr.len);
    const e = smooth(k);
    // the balloons ride above you
    const above = (x: number, y: number, z: number) => {
      const [wx, wz] = [x - LIFT[0], z - LIFT[1]];
      lift.position.set(wx, y - 1.5, wz);
    };
    switch (tr.phase) {
      case 'walk': {
        if (interrupt) {
          tr.on = false;
          return null;
        }
        const x = tr.fx + (LIFT[0] - tr.fx) * e;
        const z = tr.fz + (LIFT[1] - tr.fz) * e;
        if (k >= 1) {
          // the train comes round so your car is waiting where you'll get on
          trainS = boardU * trackLen - riderCar.s;
          placeTrain();
          trackCurve.getPointAt(boardU, pt);
          tr.from.set(LIFT[0], EYE, LIFT[1]);
          tr.to.set(pt.x, TRACK_Y + RIDE_EYE, pt.z);
          trainPhase('rise', 3.0);
          sfx.whirr();
        }
        return frame(x, tr.fy + (EYE - tr.fy) * e, z, Math.atan2(LIFT[0] - tr.fx, LIFT[1] - tr.fz), 0.2 * e);
      }
      case 'rise': {
        const p = tr.from.clone().lerp(tr.to, e);
        p.y = tr.from.y + (tr.to.y - tr.from.y) * smooth(Math.min(1, k * 1.15)) + Math.sin(k * Math.PI * 3) * 0.05;
        above(p.x, p.y, p.z);
        trackCurve.getTangentAt(boardU, tangent);
        const th = lerpAngle(Math.atan2(LIFT[0] - tr.fx, LIFT[1] - tr.fz), Math.atan2(tangent.x, tangent.z), e);
        if (k >= 1) {
          trainPhase('ride', trackLen / RIDE_SPEED);
          tr.rode = 0;
          sfx.bell();
        }
        return frame(p.x, p.y, p.z, th, 0.08 - 0.2 * e);
      }
      case 'ride': {
        if (interrupt && tr.t > 0.6) {
          floatDown();
          return frame(tr.from.x, tr.from.y, tr.from.z, tr.yaw, -0.1);
        }
        trainS += RIDE_SPEED * d;
        tr.rode += RIDE_SPEED * d;
        placeTrain();
        const u = ((((trainS + riderCar.s) % trackLen) + trackLen) % trackLen) / trackLen;
        trackCurve.getTangentAt(u, tangent);
        const p = riderCar.g.position;
        tr.yaw = Math.atan2(tangent.x, tangent.z);
        // the balloons wait at the stop while you go round
        lift.visible = false;
        if (tr.rode >= trackLen) floatDown();
        // from the back of your car, looking over the train ahead
        return frame(p.x - tangent.x * 0.22, p.y + RIDE_EYE + Math.sin(tr.t * 9) * 0.006, p.z - tangent.z * 0.22, tr.yaw, -0.16);
      }
      case 'float': {
        const p = tr.from.clone().lerp(tr.to, e);
        p.y = tr.from.y + (tr.to.y - tr.from.y) * e;
        above(p.x, p.y, p.z);
        if (k >= 1) {
          tr.on = false;
          lift.position.set(0, 0, 0);
          sfx.land();
        }
        return frame(p.x, p.y, p.z, tr.yaw, -0.35 * (1 - e));
      }
    }
    return null;
  };
  heroToys.push({
    obj: liftG,
    hit: { kind: 'note', label: 'Ride the train', lines: [] },
    active: () => !tr.on && !ride.on,
    act: () => {
      if (tr.on || ride.on) return;
      const [fx, fz] = wader ?? LIFT;
      tr.on = true;
      tr.fx = fx;
      tr.fz = fz;
      tr.fy = eyeAt(fx, fz);
      trainPhase('walk', Math.max(0.6, Math.hypot(LIFT[0] - fx, LIFT[1] - fz) / 3));
      sfx.blip();
    },
  });

  // ---- the ceiling (Sam, 2026-12-11: more streamers, fewer balloons): twisted crepe streamers swagged from the middle
  // out to every wall, spirals hanging and turning, a string of pennants on LAN cable across the front, and a few
  // balloons left in bunches, kept in off the train's track
  {
    // nothing hangs where the train runs: it rides through up here (and so can you)
    const trackPts = trackCurve.getSpacedPoints(120);
    const nearTrack = (x: number, z: number, r: number) => trackPts.some((p) => Math.hypot(p.x - x, p.z - z) < r);
    /** Two crepe ribbons twisted round each other along a curve, into the arrays for their two colors. */
    const crepe = (curve: THREE.Curve<THREE.Vector3>, into: [number[], number[]], twists: number, w = 0.055, r = 0.03) => {
      const N = 70;
      const P = new THREE.Vector3();
      const T = new THREE.Vector3();
      const A = new THREE.Vector3();
      const B = new THREE.Vector3();
      const UP = new THREE.Vector3(0, 1, 0);
      [0, 1].forEach((k) => {
        const out = into[k];
        let prev: THREE.Vector3[] | null = null;
        for (let n = 0; n <= N; n++) {
          const u = n / N;
          curve.getPointAt(u, P);
          curve.getTangentAt(u, T);
          A.crossVectors(T, UP).normalize();
          B.crossVectors(A, T).normalize();
          const th = u * twists * Math.PI * 2 + k * Math.PI;
          const off = A.clone().multiplyScalar(Math.cos(th) * r).addScaledVector(B, Math.sin(th) * r);
          const wd = A.clone().multiplyScalar(-Math.sin(th) * w).addScaledVector(B, Math.cos(th) * w);
          const c = P.clone().add(off);
          const row = [c.clone().add(wd), c.clone().sub(wd)];
          if (prev) out.push(...prev[0].toArray(), ...prev[1].toArray(), ...row[0].toArray(), ...prev[1].toArray(), ...row[1].toArray(), ...row[0].toArray());
          prev = row;
        }
      });
    };
    const byColor: number[][] = PARTY_HEX.map(() => []);
    const hub = new THREE.Vector3(0, WEDGE_H - 0.04, 21.2);
    // to the walls: points round the room just under the ceiling, the back wall's over the neon
    const ends: THREE.Vector3[] = [];
    for (let k = 0; k <= 3; k++) ends.push(new THREE.Vector3(-halfAt(SHOP_Z + 0.4) + 0.3 + (k / 3) * 2 * (halfAt(SHOP_Z + 0.4) - 0.3), WEDGE_H - 0.3, SHOP_Z + 0.4));
    for (let k = 1; k <= 3; k++) {
      const z = SHOP_Z + 0.4 + (k / 4) * (APOTHEM_OUT - SHOP_Z - 0.8);
      [-1, 1].forEach((sd) => ends.push(new THREE.Vector3(sd * (halfAt(z) - 0.25), WEDGE_H - 0.3, z)));
    }
    for (let k = 0; k <= 3; k++) ends.push(new THREE.Vector3(-halfAt(APOTHEM_OUT - 0.4) + 0.4 + (k / 3) * 2 * (halfAt(APOTHEM_OUT - 0.4) - 0.4), WEDGE_H - 0.3, APOTHEM_OUT - 0.4));
    ends.forEach((e, k) => {
      const mid = hub.clone().lerp(e, 0.5);
      mid.y -= 0.12 + rnd() * 0.08;
      const curve = new THREE.QuadraticBezierCurve3(hub, mid, e);
      crepe(curve, [byColor[k % 4], byColor[(k + 1) % 4]], 5 + Math.round(curve.getLength() / 1.2));
    });
    // a rosette where they all meet
    const rosette = new THREE.Group();
    rosette.position.copy(hub).setY(WEDGE_H - 0.1);
    room.add(rosette);
    for (let k = 0; k < 8; k++) {
      const petal = add(new THREE.SphereGeometry(0.22, 8, 6), L(PARTY_HEX[k % 4]), Math.cos((k / 8) * Math.PI * 2) * 0.22, 0, Math.sin((k / 8) * Math.PI * 2) * 0.22, 0, rosette);
      petal.scale.set(1, 0.35, 0.6);
      petal.rotation.y = -(k / 8) * Math.PI * 2;
    }
    // spirals hanging down here and there, turning slowly
    const spiralGeo = (() => {
      const pos: number[] = [];
      const N = 60;
      for (let n = 0; n < N; n++) {
        const at = (m: number, side: number) => {
          const u = m / N;
          const a = u * Math.PI * 2 * 4;
          const rr = 0.07 * (1 - u * 0.4);
          return new THREE.Vector3(Math.cos(a) * rr, -u * 1.1 + side * 0.025, Math.sin(a) * rr);
        };
        const a0 = at(n, 1);
        const a1 = at(n, -1);
        const b0 = at(n + 1, 1);
        const b1 = at(n + 1, -1);
        pos.push(...a0.toArray(), ...a1.toArray(), ...b0.toArray(), ...a1.toArray(), ...b1.toArray(), ...b0.toArray());
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      return g;
    })();
    const spiralM = PARTY_HEX.map((hex) => L(hex, { side: THREE.DoubleSide }));
    const spirals: THREE.Mesh[] = [];
    for (let i = 0, tries = 0; i < 22 && tries < 200; tries++) {
      const z = 14.4 + rnd() * (APOTHEM_OUT - 15.4);
      const x = (rnd() - 0.5) * 2 * (halfAt(z) - 1.3);
      // clear of the piñata's frame, the slide tower and the train
      if ((Math.abs(z - PZ) < 0.8 && Math.abs(x) < POST + 0.5) || nearTrack(x, z, 0.9) || Math.hypot(x - HOUSE_C[0], z - HOUSE_C[1]) < 3.0) continue;
      const m = add(spiralGeo, spiralM[i % 4], x, WEDGE_H - 0.02, z, rnd() * 6);
      m.scale.y = 0.8 + rnd() * 0.5;
      spirals.push(m);
      i++;
    }
    roomTicks.push({ room, tick: (dt) => spirals.forEach((m, i) => (m.rotation.y += Math.min(dt, 0.1) * (0.4 + (i % 3) * 0.15) * (i % 2 ? 1 : -1))) });
    // pennants on a LAN cable, three strings across the front half of the room, a plug at each end
    const flagGeo = new THREE.BufferGeometry();
    flagGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.13, 0, 0, 0.13, 0, 0, 0, -0.28, 0], 3));
    flagGeo.computeVertexNormals();
    const flagM = PARTY_HEX.map((hex) => L(hex, { side: THREE.DoubleSide }));
    const cableM = L(0x2f6fd6);
    // (tied up at the walls above the train's track, so the train runs under them)
    [
      [14.2, 16.6, 4.88],
      [16.0, 14.6, 4.86],
      [17.4, 19.4, 4.9],
    ].forEach(([z0, z1, y], si) => {
      const a = new THREE.Vector3(halfAt(z0) - 0.2, y, z0);
      const b = new THREE.Vector3(-(halfAt(z1) - 0.2), y, z1);
      const mid = a.clone().lerp(b, 0.5);
      mid.y -= 0.3;
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      add(new THREE.TubeGeometry(curve, 40, 0.012, 4, false), cableM, 0, 0, 0);
      [a, b].forEach((p) => box(0.05, 0.04, 0.08, L(0xe6ecf2), p.x, p.y - 0.02, p.z));
      const n = Math.round(curve.getLength() / 0.42);
      for (let k = 1; k < n; k++) {
        // none near the walls, where the train runs under the cable
        if (nearTrack(curve.getPointAt(k / n).x, curve.getPointAt(k / n).z, 0.9)) continue;
        const p = curve.getPointAt(k / n);
        const t = curve.getTangentAt(k / n);
        const f = add(flagGeo, flagM[(k + si) % 4], p.x, p.y, p.z);
        f.rotation.y = -Math.atan2(t.z, t.x);
      }
    });
    byColor.forEach((arr, k) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      g.computeVertexNormals();
      add(g, L(PARTY_HEX[k], { side: THREE.DoubleSide }), 0, 0, 0);
    });
    // Sam's party popper (party-popperemojidecor), big, on the floor just in from the way in, as if it set all the
    // streamers off
    {
      const pop = group(-1.9, 0, 14.5, 0.7);
      const stand = add(new THREE.ConeGeometry(0.45, 1.3, 10), L(PARTY_HEX[3]), 0, 0.65, 0, 0, pop);
      kit.dress('party-popperemojidecor', pop, [1.5, 1.5, 0.9], [0, 0, 0], 0, [stand], { uniform: true, tint: 0xffffff });
      block(-1.9, 14.5, 0.55, 0.55);
    }
    // what's left of the balloons: a few bunches up in the corners and along the walls
    const N = 46;
    const round = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshLambertMaterial({ color: 0xffffff }), N);
    const bob: Array<{ x: number; y: number; z: number; r: number; ph: number }> = [];
    const strings: number[] = [];
    const c = new THREE.Color();
    const bunches: Array<[number, number]> = [
      [-1, 15.4],
      [1, 15.6],
      [-1, 19.0],
      [1, 21.5],
      [-1, 24.6],
      [1, 24.8],
    ];
    for (let i = 0, tries = 0; bob.length < N && tries < 600; i++, tries++) {
      const [sd, bz] = bunches[i % bunches.length];
      const z = bz + (rnd() - 0.5) * 1.4;
      // in off the train's track, so it runs past them rather than through them
      const x = sd * (halfAt(z) - 1.5 - rnd() * 1.4);
      if (nearTrack(x, z, 1.0)) continue;
      const r = 0.16 + rnd() * 0.14;
      const y = WEDGE_H - r * 1.2 - rnd() * 0.15;
      bob.push({ x, y, z, r, ph: rnd() * 6.3 });
      round.setColorAt(bob.length - 1, c.set(PARTY_HEX[bob.length % PARTY_HEX.length]));
      strings.push(x, y - r * 1.15, z, x + (rnd() - 0.5) * 0.08, y - r * 1.15 - 0.35 - rnd() * 0.7, z);
    }
    round.count = bob.length;
    round.frustumCulled = false;
    room.add(round);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(strings, 3));
    room.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0x8a8f99 })));
    const shapes = (['heart', 'star'] as const).flatMap((kind) => PARTY.map((hex) => new THREE.MeshLambertMaterial({ map: balloonShapeTex(kind, hex), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide })));
    for (let i = 0, tries = 0; i < 8 && tries < 80; tries++) {
      const [sd, bz] = bunches[(i + 2) % bunches.length];
      const z = bz + (rnd() - 0.5) * 1.2;
      if (nearTrack(sd * (halfAt(z) - 1.8), z, 1.0)) continue;
      i++;
      add(planeGeo(0.55, 0.55), shapes[i % shapes.length], sd * (halfAt(z) - 1.8), WEDGE_H - 0.45 - rnd() * 0.15, z, rnd() * Math.PI);
    }
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const place = (t: number) => {
      bob.forEach((b, i) => {
        pos.set(b.x, b.y + Math.sin(t * 0.9 + b.ph) * 0.03, b.z);
        sc.set(b.r, b.r * 1.18, b.r);
        m4.compose(pos, q, sc);
        round.setMatrixAt(i, m4);
      });
      round.instanceMatrix.needsUpdate = true;
    };
    place(0);
    roomTicks.push({ room, tick: (_d, t) => place(t) });
  }

  // ---- the machine: the piñata hangs from the ceiling over the pedestal (Sam, 2026-12-11: no frame, no pillars), a
  // bat on a spring arm off a rod from the ceiling, and a rope to pull hanging down beside it. A run: the rope lowers
  // it, it sways, the bat bonks it four times, it bursts (candy everywhere, the train races), the game pops up on the
  // pedestal, and a new piñata comes down from the ceiling.
  pedGate.on = true;
  const rig = group(0, 0, PZ, 0);
  const steelM = L(0x8a8f99);
  // the ceiling hook and the pulley it hangs from
  box(0.3, 0.04, 0.3, steelM, 0, WEDGE_H - 0.02, 0, 0, rig);
  box(0.03, WEDGE_H - BEAM_Y, 0.03, steelM, 0, (WEDGE_H + BEAM_Y) / 2, 0, 0, rig);
  // the board hangs from the ceiling, above where the piñata swings
  const rows = kit.purposeRows();
  const board = kit.flapBoard(rows, [0, 4.0, PZ - 0.6], { width: 3.0 });
  // the rope: over the pulley, along under the ceiling and down to a handle you can reach
  const pulley = add(new THREE.TorusGeometry(0.12, 0.04, 6, 12), L(0x8a6a42), 0, BEAM_Y - 0.12, 0, 0, rig);
  pulley.rotation.y = Math.PI / 2;
  const ropeM = L(0xe8d8b0);
  box(POST, 0.03, 0.03, ropeM, -POST / 2, BEAM_Y - 0.14, 0.13, 0, rig);
  box(0.03, WEDGE_H - BEAM_Y + 0.14, 0.03, steelM, -POST + 0.05, (WEDGE_H + BEAM_Y - 0.14) / 2, 0.16, 0, rig);
  const ropeDown = box(0.03, 1, 0.03, ropeM, -POST + 0.05, 0, 0.16, 0, rig);
  const handle = add(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), L(PARTY_HEX[0]), -POST + 0.05, 1.1, 0.16, 0, rig);
  handle.rotation.z = Math.PI / 2;
  // the piñata: on a short rope from the pulley; a star in tissue-paper fringe
  const pivot = new THREE.Group();
  pivot.position.set(0, BEAM_Y - 0.12, 0);
  rig.add(pivot);
  const hangRope = box(0.03, 1, 0.03, ropeM, 0, 0, 0, 0, pivot);
  const star = new THREE.Group();
  pivot.add(star);
  const looks = [
    [PARTY[0], PARTY[3], PARTY[1], '#fff4dc'],
    [PARTY[2], PARTY[1], PARTY[3], PARTY[0]],
    [PARTY[1], PARTY[0], PARTY[2], PARTY[3]],
  ].map((cols) => L(0xffffff, { map: fringeTex(cols) }));
  let look = 0;
  const starParts: THREE.Mesh[] = [];
  {
    const body = add(new THREE.CylinderGeometry(0.42, 0.42, 0.46, 10), looks[0], 0, 0, 0, 0, star);
    body.rotation.x = Math.PI / 2;
    starParts.push(body);
    for (let k = 0; k < 5; k++) {
      const a = Math.PI / 2 + (k / 5) * Math.PI * 2;
      const cone = add(new THREE.ConeGeometry(0.24, 0.52, 8), looks[0], Math.cos(a) * 0.66, Math.sin(a) * 0.66, 0, 0, star);
      cone.rotation.z = a - Math.PI / 2;
      starParts.push(cone);
      // tassels off the points
      const tas = box(0.05, 0.3, 0.02, ribbonM[k % ribbonM.length], Math.cos(a) * 0.94, Math.sin(a) * 0.94 - 0.16, 0, 0, star);
      starParts.push(tas);
    }
  }
  // Sam's donkey piñata (party-pinata) hangs side on to the way in; the code star stands in till it loads
  kit.dress('party-pinata', star, [0.5, 1.25, 1.05], [0, -0.42, 0], Math.PI / 2, [...starParts], { uniform: true, tint: 0xffffff });
  const STAR_TOP = 0.92;
  const REST = 0.38;
  const LOW = 0.88;
  let ropeLen = REST;
  const setRope = (len: number) => {
    ropeLen = len;
    hangRope.scale.y = Math.max(0.01, len);
    hangRope.position.y = -Math.max(0.01, len) / 2;
    hangRope.visible = len > 0.02;
    star.position.y = -(len + STAR_TOP);
    // the rope down the post takes up what the piñata gives
    const down = Math.min(BEAM_Y - 0.14 - 0.3, BEAM_Y - 0.14 - 1.1 + (REST - len) * 0.8);
    ropeDown.scale.y = down;
    ropeDown.position.y = BEAM_Y - 0.14 - down / 2;
    handle.position.y = BEAM_Y - 0.14 - down;
  };
  setRope(REST);
  // the swing: a pendulum, kicked by the bat
  const sw = { z: 0, vz: 0, x: 0, vx: 0, spin: 0, vs: 0 };
  // the bat, on a spring arm off the right post
  const armPivot = new THREE.Group();
  armPivot.position.set(POST - 0.15, 2.75, 0);
  rig.add(armPivot);
  // its rod up to the ceiling
  box(0.04, WEDGE_H - 2.85, 0.04, steelM, POST - 0.15, (WEDGE_H + 2.85) / 2, 0, 0, rig);
  box(0.24, 0.04, 0.24, steelM, POST - 0.15, WEDGE_H - 0.02, 0, 0, rig);
  for (let k = 0; k < 5; k++) add(new THREE.TorusGeometry(0.1, 0.025, 5, 10), L(0xd8dde6), 0, -0.12 + k * 0.06, 0, 0, armPivot).rotation.x = Math.PI / 2;
  box(1.0, 0.07, 0.07, L(0x8a8f99), -0.5, 0, 0, 0, armPivot);
  const bat = add(new THREE.CylinderGeometry(0.09, 0.045, 1.0, 8), L(PARTY_HEX[3]), -1.45, 0, 0, 0, armPivot);
  bat.rotation.z = Math.PI / 2;
  box(0.14, 0.14, 0.14, L(PARTY_HEX[0]), -1.0, 0, 0, 0, armPivot);
  const ARM_REST = 1.35;
  armPivot.rotation.y = ARM_REST;
  const BONKS = [1.4, 2.35, 3.25, 4.15];
  const BURST = 4.15;
  const REVEAL = 5.5;
  const RUN = 9.8;
  const armAt = (r: number) => {
    for (const b of BONKS) {
      const s = r - (b - 0.3);
      if (s < 0 || s > 0.9) continue;
      // wind up, swing through, spring back with a wobble
      if (s < 0.2) return ARM_REST + 0.35 * smooth(s / 0.2);
      if (s < 0.3) return ARM_REST + 0.35 - (ARM_REST + 0.45) * ((s - 0.2) / 0.1);
      const k = (s - 0.3) / 0.6;
      return -0.1 + (ARM_REST + 0.1) * smooth(k) + Math.sin(k * 18) * 0.12 * (1 - k);
    }
    return ARM_REST;
  };
  // the burst: the star's bits fly, candy rains down and stays where it lands
  const debris = starParts.slice(0, 6).map((p) => {
    const m = new THREE.Mesh(p.geometry, looks[0]);
    m.visible = false;
    room.add(m);
    return { m, v: new THREE.Vector3(), spin: new THREE.Vector3() };
  });
  const candyGeo = [new THREE.BoxGeometry(0.14, 0.06, 0.06), new THREE.SphereGeometry(0.055, 8, 6), new THREE.CylinderGeometry(0.08, 0.08, 0.03, 10)];
  const candy = Array.from({ length: 40 }, (_, k) => {
    const m = new THREE.Mesh(candyGeo[k % 3], L(PARTY_HEX[k % PARTY_HEX.length]));
    m.visible = false;
    room.add(m);
    return { m, v: new THREE.Vector3(), spin: new THREE.Vector3(), flying: false };
  });
  const burst = () => {
    const at = new THREE.Vector3();
    star.getWorldPosition(at);
    room.worldToLocal(at);
    star.visible = false;
    debris.forEach((d, i) => {
      d.m.material = looks[look];
      d.m.position.copy(at);
      d.m.visible = true;
      const a = (i / 6) * Math.PI * 2;
      d.v.set(Math.cos(a) * 2.2, 1.5 + rnd() * 2, Math.sin(a) * 1.4);
      d.spin.set(rnd() * 8, rnd() * 8, rnd() * 8);
    });
    candy.forEach((c) => {
      const a = rnd() * Math.PI * 2;
      const sp = 0.8 + rnd() * 2.4;
      c.m.position.copy(at);
      c.m.visible = true;
      c.flying = true;
      c.v.set(Math.cos(a) * sp, 1 + rnd() * 2.5, Math.sin(a) * sp * 0.8);
      c.spin.set(rnd() * 10, rnd() * 10, rnd() * 10);
    });
    sfx.tear();
    sfx.crinkle();
    sfx.thump();
  };
  let runT = -1;
  let everRun = false;
  let given: StoreItem | undefined;
  const startRun = () => {
    if (runT >= 0) return;
    runT = 0;
    pedGate.sink?.();
    sfx.rustle();
  };
  pedGate.start = startRun;
  heroToys.push({ obj: handle, hit: { kind: 'note', label: 'Pull the piñata rope', lines: [] }, active: () => runT < 0, act: startRun });
  heroToys.push({ obj: star, hit: { kind: 'note', label: 'The piñata', lines: [] }, active: () => runT < 0, act: startRun });

  // the board: what the room is; while the piñata goes, and then what came out of it. Its last line says how
  // your presents compare with everyone's copies.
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
    if (r >= 0 && lastFlap < 0) board.flapTo([WHY_ROOMS[ri].name, 'PINATA TIME. STAND BACK', `${items.length} PRESENTS WAITING`]);
    if (r >= REVEAL && lastFlap < REVEAL && given) board.flapTo([WHY_ROOMS[ri].name, rows[1], `OUT: ${shortT(given.title)}`]);
    lastFlap = r;
  };

  // Bob's beat: round the front of the room with a balloon bunch and a present under his arm
  {
    const prop = new THREE.Group();
    box(0.34, 0.26, 0.3, paper[2], 0.26, 1.15, 0.02, 0.3, prop);
    box(0.06, 0.27, 0.31, ribbonM[0], 0.26, 1.15, 0.02, 0.3, prop);
    const strs: number[] = [];
    [
      [0.0, 2.45, -0.1],
      [0.22, 2.6, 0.05],
      [-0.18, 2.62, 0.08],
      [0.08, 2.82, -0.02],
    ].forEach(([x, y, z], k) => {
      add(new THREE.SphereGeometry(0.17, 10, 8), L(PARTY_HEX[k % PARTY_HEX.length]), x, y, z, 0, prop).scale.y = 1.18;
      strs.push(-0.28, 1.15, 0.1, x, y - 0.2, z);
    });
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(strs, 3));
    prop.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0x5a4a5a })));
    // and his party hat (Sam's party-partyhat), at an angle
    const hat = new THREE.Group();
    hat.position.set(0.03, 1.84, 0);
    hat.rotation.z = -0.22;
    prop.add(hat);
    const hatCone = add(new THREE.ConeGeometry(0.1, 0.28, 10), L(PARTY_HEX[0]), 0, 0.14, 0, 0, hat);
    kit.dress('party-partyhat', hat, [0.22, 0.3, 0.22], [0, 0, 0], 0, [hatCone], { uniform: true, tint: 0xffffff });
    beats[ri] = {
      path: ([[0, 13.9], [1.2, 14.7], [1.3, 19.4], [-1.4, 19.7], [-1.3, 15.4]] as Array<[number, number]>).map(([x, z]) => toWorld(x, z)),
      prop,
      machine: toWorld(0, PZ),
      run: () => runT,
      greet: [
        `Waiting for friends! ${items.length} games that are better with company, and not one of them launched yet.`,
        "Everybody's invited. The piñata's for when they get here. Or now. Now's good!",
        "Pull the rope. I'd hold the bat, but the bat's on a spring. Don't ask.",
      ],
    };
  }

  // the run, the swing, the candy, the train
  roomTicks.push({
    room,
    tick: (dt, t) => {
      const d = Math.min(dt, 0.1);
      const r = runT;
      if (r >= 0) {
        runT += d;
        const now = runT;
        // pull: the piñata comes down to swinging height
        if (now < 0.7) setRope(REST + (LOW - REST) * smooth(now / 0.7));
        BONKS.forEach((b, i) => {
          if (r < b && now >= b && i < BONKS.length - 1) {
            sw.vz -= 1.5 + rnd() * 0.4;
            sw.vx += (rnd() - 0.5) * 0.8;
            sw.vs += (rnd() - 0.5) * 6;
            sfx.thump();
          }
        });
        if (r < BURST && now >= BURST) {
          burst();
          sw.z = sw.vz = sw.x = sw.vx = 0;
        }
        if (r < REVEAL && now >= REVEAL) {
          const others = items.filter((it) => it !== given);
          given = given === undefined ? (pedestalPick(def.id, items, mood) ?? items[0]) : (others[Math.floor(rnd() * others.length)] ?? given);
          if (given) pedGate.reveal?.(given);
          sfx.land();
        }
        // a new piñata, down from the ceiling
        if (r < 7.4 && now >= 7.4) {
          look = (look + 1) % looks.length;
          starParts.forEach((p, i) => {
            if (i === 0 || i % 2 === 1) p.material = looks[look];
          });
          star.rotation.set(0, 0, 0);
          sw.spin = sw.vs = 0;
          star.visible = true;
          sfx.whirr();
        }
        if (now >= 7.4) setRope(-1.1 + (REST + 1.1) * smooth((now - 7.4) / 2.0));
        if (now >= RUN) {
          runT = -1;
          everRun = true;
          setRope(REST);
        }
      }
      tickFlaps(r);
      armPivot.rotation.y = armAt(r < 0 ? -10 : runT);
      // the pendulum: a gentle sway between runs
      const g = 9.8 / (ropeLen + STAR_TOP + 0.4);
      sw.vz += (-g * sw.z - 0.5 * sw.vz) * d;
      sw.vx += (-g * sw.x - 0.5 * sw.vx) * d;
      sw.z += sw.vz * d;
      sw.x += sw.vx * d;
      sw.vs -= sw.vs * 0.8 * d;
      sw.spin += sw.vs * d;
      pivot.rotation.z = sw.z + Math.sin(t * 0.9) * 0.025;
      pivot.rotation.x = sw.x + Math.sin(t * 0.7 + 1) * 0.02;
      star.rotation.y = sw.spin + Math.sin(t * 0.5) * 0.15;
      debris.forEach((dd) => {
        if (!dd.m.visible) return;
        dd.v.y -= 7 * d;
        dd.m.position.addScaledVector(dd.v, d);
        dd.m.rotation.x += dd.spin.x * d;
        dd.m.rotation.y += dd.spin.y * d;
        if (dd.m.position.y < 0.1) dd.m.visible = false;
      });
      candy.forEach((c) => {
        if (!c.flying) return;
        c.v.y -= 7 * d;
        c.m.position.addScaledVector(c.v, d);
        c.m.rotation.x += c.spin.x * d;
        c.m.rotation.z += c.spin.z * d;
        if (c.m.position.y <= 0.04) {
          // landed: on the floor it stays; into the balls it's gone
          c.flying = false;
          c.m.position.y = 0.04;
          c.m.rotation.x = 0;
          c.m.rotation.z = 0;
          if (inset(c.m.position.x, c.m.position.z) > -0.05) c.m.visible = false;
        }
      });
      // the train: still till the first party, ticking round after, racing while the piñata goes
      const v = r >= 0 ? (r < BURST ? 0.8 : r < 8.6 ? 3.2 : 1.2) : everRun ? 0.6 : 0;
      if (r >= 0 && r < BURST && runT >= BURST) sfx.bell();
      if (v > 0 && !trainRiding()) {
        trainS += v * d;
        placeTrain();
      }
    },
  });
  roomTicks[roomTicks.length - 1].tick(0, 0);
}
