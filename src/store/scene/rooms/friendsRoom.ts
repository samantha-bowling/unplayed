import * as THREE from 'three';
import type { StoreItem } from '../../data/inventory';
import { type CrowdCounts, libraryCounts } from '../../data/libraryCounts';
import type { Readable } from '../../engine/readable';
import { sfx } from '../../engine/sfx';
import { pedestalPick, WHY_ROOMS } from '../../lib/backlogRooms';
import type { DriveFrame } from '../greatLibrary';
import { balloonLettersTex, balloonShapeTex, PARTY, PARTY_HEX, sunburstTex, wrappingTex } from '../partyArt';
import type { RoomKit } from './kit';

const EYE = 1.6;
/** How far you sink wading into the middle of the ball pit (chest deep). */
const PIT_DEEP = 1.05;
/** The ball pit's outline, room-local x, z: a kidney-shaped pool sunk into the floor, about a third of the room. */
const PIT_OUTLINE: Array<[number, number]> = [
  [-7.6, 20.2],
  [-5.0, 19.8],
  [-2.4, 20.9],
  [0.2, 20.5],
  [2.6, 21.4],
  [3.4, 23.4],
  [2.4, 25.4],
  [-0.6, 26.5],
  [-4.4, 26.7],
  [-8.0, 26.4],
  [-9.6, 24.8],
  [-8.8, 22.0],
];
/** The piñata rig, in the middle of the room over the pedestal. */
const PZ = 18.2;
const POST = 2.4;
const BEAM_Y = 4.6;
/** The slide: off the bounce castle's tower, down into the pit. Room-local x, y, z. */
const SLIDE: Array<[number, number, number]> = [
  [4.0, 2.45, 22.8],
  [3.5, 2.2, 22.0],
  [2.7, 1.75, 21.5],
  [1.8, 1.2, 21.5],
  [0.9, 0.65, 22.1],
  [0.2, 0.2, 23.0],
  [-0.3, -0.05, 23.9],
];
const DECK_Y = 2.45;
const LADDER: [number, number] = [4.6, 21.75];
const LADDER_TOP: [number, number] = [4.6, 22.55];
/** The toy train runs round the room up near the ceiling, this far in from the walls. */
const TRACK_Y = 3.85;
const TRACK_IN = 0.5;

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

/** Candy-cane stripes, for the piñata rig's posts. */
function candyStripeTex(a: string, b: string) {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = a;
  g.fillRect(0, 0, 32, 64);
  g.fillStyle = b;
  for (let k = -2; k < 4; k++) {
    g.beginPath();
    g.moveTo(0, k * 32);
    g.lineTo(32, k * 32 + 16);
    g.lineTo(32, k * 32 + 32);
    g.lineTo(0, k * 32 + 16);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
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
  g.fillStyle = '#b03a7a';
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
  ['#ff4fa3', '#ffd23f', '#4fc3ff', '#7ed957'].forEach((col, i) => {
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

  // ---- the pit's outline, smoothed; inside / distance to the edge for wading, placing and keeping clear
  const pitCurve = new THREE.CatmullRomCurve3(
    PIT_OUTLINE.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
  );
  const pitPts = pitCurve.getSpacedPoints(120).slice(0, 120);
  const inPit = (x: number, z: number) => {
    let inside = false;
    for (let i = 0, j = pitPts.length - 1; i < pitPts.length; j = i++) {
      const a = pitPts[i];
      const b = pitPts[j];
      if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
    }
    return inside;
  };
  const edgeDist = (x: number, z: number) => {
    let best = Infinity;
    for (let i = 0, j = pitPts.length - 1; i < pitPts.length; j = i++) {
      const a = pitPts[j];
      const b = pitPts[i];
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
    add(wg, L(0xff4fa3, { side: THREE.DoubleSide }), 0, 0, 0);
    const bottom = new THREE.ShapeGeometry(new THREE.Shape(pitPts.map((p) => new THREE.Vector2(p.x, -p.z))));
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
        if (inset(bx, bz) < BALL_R * 0.7) continue;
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
      if (Math.hypot(p.x + 2.2, p.z - 20.6) < Math.hypot(best.x + 2.2, best.z - 20.6)) best = p;
    });
    const n = new THREE.Vector2(-3.0 - best.x, 23.4 - best.z).normalize();
    const s = new THREE.Vector2(n.y, -n.x);
    const chrome = L(0xdfe6f0, { emissive: 0x222833 });
    [-0.32, 0.32].forEach((o) => {
      const at = (along: number, up: number) => new THREE.Vector3(best.x + s.x * o + n.x * along, up, best.z + s.y * o + n.y * along);
      const rail = new THREE.CatmullRomCurve3([at(-0.5, 0), at(-0.42, 0.85), at(-0.1, 1.0), at(0.18, 0.7), at(0.26, -0.3)]);
      add(new THREE.TubeGeometry(rail, 20, 0.035, 6, false), chrome, 0, 0, 0);
    });
    block(best.x - n.x * 0.5, best.z - n.y * 0.5, 0.35, 0.08, Math.atan2(s.x, s.y));
  }

  // ---- the back wall: a pink sunburst, LET'S PARTY in giant foil balloon letters where the mail room has its neons
  const outW = 2 * halfAt(APOTHEM_OUT);
  add(planeGeo(outW, WEDGE_H), L(0xffffff, { map: sunburstTex() }), 0, WEDGE_H / 2, APOTHEM_OUT - 0.02, Math.PI);
  add(planeGeo(7.4, 1.45), new THREE.MeshBasicMaterial({ map: balloonLettersTex("LET'S PARTY"), transparent: true, alphaTest: 0.4, fog: false }), 0, 3.0, APOTHEM_OUT - 0.35, Math.PI);

  // ---- the presents: stacked up both side walls nearly to the ceiling, like the laundromat's washers, a game in
  // every one of the room's. Yours sit in the bottom three rows nearest the way in; the plain ones go on up.
  const paper = Array.from({ length: 8 }, (_, k) => {
    const t = wrappingTex(k);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    return L(0xffffff, { map: t });
  });
  const STACK_TOP = 3.55;
  type Col = { x: number; z: number; ry: number; sd: number; d: number; games: boolean };
  const columns: Col[] = [];
  // with games: down the walls as far as the pit (on the left) and the bounce castle (on the right)
  [
    [-1, 19.3],
    [1, 22.4],
  ].forEach(([sd, zEnd]) => alongWall(sd, SHOP_Z + 0.9, zEnd, 1.12, 0.5).forEach(([x, z]) => columns.push({ x, z, ry: inward(sd), sd, d: 0.8, games: true })));
  columns.sort((a, b) => a.z - b.z);
  const gameCols = columns.length;
  // thinner ones on past the pit and behind the castle, so the walls are presents all the way
  [
    [-1, 20.0],
    [1, 23.2],
  ].forEach(([sd, z0]) =>
    alongWall(sd, z0, APOTHEM_OUT - 0.6, 0.9, 0.32).forEach(([x, z]) => {
      if (inset(x, z) > -0.42) return;
      columns.push({ x, z, ry: inward(sd), sd, d: 0.4, games: false });
    }),
  );
  const ROW_PREF = [1, 0, 2];
  const slots: Array<[number, number]> = [];
  ROW_PREF.forEach((r) => columns.slice(0, gameCols).forEach((_, c) => slots.push([c, r])));
  slots.sort((a, b) => columns[a[0]].z - columns[b[0]].z || ROW_PREF.indexOf(a[1]) - ROW_PREF.indexOf(b[1]));
  const games = [...items].sort((a, b) => a.title.localeCompare(b.title));
  const gameAt = new Map<string, StoreItem>();
  slots.slice(0, games.length).forEach(([c, r], i) => gameAt.set(`${c}:${r}`, games[i]));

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
  };
  const kraft = L(0xc9a46a);
  const presents: Present[] = [];
  let pk = 0;
  columns.forEach((col, c) => {
    const g = group(col.x, 0, col.z, col.ry);
    let y = 0;
    for (let r = 0; y < STACK_TOP - 0.45; r++) {
      const w = (col.games ? 0.9 : 0.78) + rnd() * 0.14;
      const h = Math.min(STACK_TOP - y, 0.55 + rnd() * 0.28);
      const d = col.d;
      const k = pk++;
      const wrap = new THREE.Group();
      wrap.position.set((rnd() - 0.5) * 0.08, y + h / 2, 0);
      wrap.rotation.y = (rnd() - 0.5) * 0.16;
      g.add(wrap);
      const pm = paper[k % paper.length];
      const body = box(w, h, d, pm, 0, 0, 0, 0, wrap);
      const rib = ribbonM[(k + 3) % ribbonM.length];
      const ribbons = [box(0.09, h + 0.01, d + 0.01, rib, 0, 0, 0, 0, wrap), box(w + 0.01, h + 0.01, 0.09, rib, 0, 0, 0, 0, wrap)];
      const item = col.games ? gameAt.get(`${c}:${r}`) : undefined;
      if (item) {
        // a game inside: unwrap it (the paper tears off, the box is plain card) and it slides out to pick up;
        // it wraps itself again later
        const game = gameBox(item, wrap.position.x, y + 0.04, d / 2 - 0.28, wrap.rotation.y, 1.9, g);
        const z0 = game.position.z;
        const shards = Array.from({ length: 7 }, () => {
          const m = add(planeGeo(0.26, 0.2), pm, 0, 0, 0, 0, g);
          m.visible = false;
          (m.material as THREE.Material).side = THREE.DoubleSide;
          return m;
        });
        const p: Present = { wrap, game, shards, vel: shards.map(() => new THREE.Vector3()), t: 0, open: false, since: 0, body, ribbons, paper: pm, z0 };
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
            shards.forEach((s, i) => {
              s.visible = true;
              s.position.set(wrap.position.x, wrap.position.y, wrap.position.z + d / 2);
              p.vel[i].set((rnd() - 0.5) * 1.8, 0.8 + rnd() * 1.4, 0.6 + rnd() * 0.9);
            });
            sfx.tear();
            sfx.crinkle();
          },
        });
        heroToys.push({ obj: game, hit: { kind: 'item', item }, active: () => p.open });
      }
      y += h + 0.005;
    }
    // a bow on top of each stack
    const bow = ribbonM[c % ribbonM.length];
    [-1, 1].forEach((s) => {
      const loop = add(new THREE.TorusGeometry(0.14, 0.045, 5, 10), bow, s * 0.13, y + 0.1, 0, 0, g);
      loop.rotation.y = Math.PI / 2;
      loop.rotation.x = s * 0.5;
    });
    block(col.x, col.z, 0.52, col.d / 2 + 0.02, col.ry);
  });
  // a few that have tumbled off the stacks onto the floor
  for (let i = 0, tries = 0; i < 7 && tries < 40; tries++) {
    const col = columns[Math.floor(rnd() * gameCols)];
    if (!col) break;
    const inX = col.x - col.sd * 1.05;
    const z = col.z + (rnd() - 0.5) * 0.5;
    if ((z > 14.8 && z < 17.4) || inset(inX, z) > -0.5) continue;
    const s = 0.34 + rnd() * 0.18;
    box(s, s * 0.8, s, paper[i % paper.length], inX, (s * 0.8) / 2, z, rnd() * 3);
    i++;
  }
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
    const tower = group(-4.5, 0, 18.5, 0.15);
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
    [-1, 1].forEach((s) => {
      const loop = add(new THREE.TorusGeometry(0.22, 0.06, 5, 10), ribbonM[0], s * 0.2, y + 0.16, 0, 0, sway);
      loop.rotation.y = Math.PI / 2;
      loop.rotation.x = s * 0.5;
    });
    block(-4.5, 18.5, 0.78, 0.78, 0.15);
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

  // ---- the bounce castle, in the back corner on the right as you face the back wall (room-local +x), with a tall
  // tower at the corner nearest the pit and a slide off it down into the balls
  const slideCurve = new THREE.CatmullRomCurve3(SLIDE.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const rideObjs: THREE.Object3D[] = [];
  {
    const C: [number, number] = [6.9, 24.9];
    const W = 3.4;
    const D = 3.0;
    const castle = group(C[0], 0, C[1], 0);
    const blow = new THREE.Group();
    castle.add(blow);
    const P = (hex: number) => L(hex);
    const stripes = (() => {
      const t = candyStripeTex('#ffd23f', '#ff4fa3');
      t.repeat.set(4, 1);
      return L(0xffffff, { map: t });
    })();
    box(W, 0.45, D, P(0x4fc3ff), 0, 0.225, 0, 0, blow);
    box(W, 2.1, 0.36, stripes, 0, 1.45, D / 2 - 0.18, 0, blow);
    [-1, 1].forEach((s) => box(0.36, 1.5, D - 0.4, P(0xff4fa3), s * (W / 2 - 0.18), 1.2, 0.1, 0, blow));
    // the front: low walls either side of the way in, an arch over it
    [-1, 1].forEach((s) => box(0.95, 1.1, 0.36, P(0xffd23f), s * (W / 2 - 0.48), 1.0, -D / 2 + 0.18, 0, blow));
    add(new THREE.TorusGeometry(0.78, 0.2, 6, 14, Math.PI), P(0x7ed957), 0, 1.45, -D / 2 + 0.18, 0, blow);
    // turrets at three corners
    [
      [W / 2, -D / 2],
      [-W / 2, D / 2],
      [W / 2, D / 2],
    ].forEach(([x, z], i) => {
      add(new THREE.CylinderGeometry(0.34, 0.38, 2.7, 10), P(i % 2 ? 0x7ed957 : 0xa875ff), x, 1.35, z, 0, blow);
      add(new THREE.ConeGeometry(0.44, 0.6, 10), P(0xff4fa3), x, 3.0, z, 0, blow);
    });
    // the tall one, with the deck the slide goes from
    const TX = -W / 2;
    const TZ = -D / 2;
    add(new THREE.CylinderGeometry(0.6, 0.66, 3.6, 12), P(0xa875ff), TX, 1.8, TZ, 0, blow);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      box(0.22, 0.26, 0.22, P(0xffd23f), TX + Math.cos(a) * 0.6, 3.72, TZ + Math.sin(a) * 0.6, -a, blow);
    }
    add(new THREE.ConeGeometry(0.74, 0.62, 12), P(0xff4fa3), TX, 4.18, TZ, 0, blow);
    const flag = add(planeGeo(0.36, 0.22), L(0x4fc3ff, { side: THREE.DoubleSide }), TX + 0.2, 4.62, TZ, 0, blow);
    box(0.03, 0.5, 0.03, P(0xffffff), TX, 4.62, TZ, 0, blow);
    block(C[0], C[1], W / 2 + 0.05, D / 2 + 0.05);
    rideObjs.push(castle);
    block(C[0] + TX, C[1] + TZ, 0.68, 0.68);
    roomTicks.push({
      room,
      tick: (_d, t) => {
        blow.scale.set(1 + Math.sin(t * 2.6) * 0.006, 1 + Math.sin(t * 2.6 + 1) * 0.012, 1);
        flag.rotation.y = Math.sin(t * 3) * 0.3;
      },
    });
    // the deck off the tower, and an inflatable ladder up to it
    box(1.25, 0.14, 1.0, P(0x4fc3ff), 4.45, DECK_Y - 0.07, 22.95);
    [-1, 1].forEach((s) => box(1.25, 0.28, 0.12, P(0xffd23f), 4.45, DECK_Y + 0.14, 22.95 + s * 0.5));
    const ladder = group(LADDER[0], 0, 22.42, 0);
    [-1, 1].forEach((s) => add(new THREE.CylinderGeometry(0.07, 0.07, DECK_Y + 0.3, 8), P(0xff4fa3), s * 0.32, (DECK_Y + 0.3) / 2, 0, 0, ladder));
    for (let k = 0; k < 6; k++) {
      const rung = add(new THREE.CylinderGeometry(0.055, 0.055, 0.64, 8), P(0x7ed957), 0, 0.3 + k * 0.4, 0, 0, ladder);
      rung.rotation.z = Math.PI / 2;
    }
    block(LADDER[0], 22.42, 0.4, 0.1);
    rideObjs.push(ladder);
    // the slide: a yellow half-pipe, on posts where it's over the floor
    const half: Array<[number, number]> = Array.from({ length: 11 }, (_, k) => {
      const a = Math.PI + (k / 10) * Math.PI;
      return [Math.cos(a) * 0.42, Math.sin(a) * 0.42 + 0.12];
    });
    add(sweep(slideCurve, half, 60, false), L(0xffd23f, { side: THREE.DoubleSide }), 0, 0, 0);
    const lip = (o: number) =>
      new THREE.CatmullRomCurve3(
        slideCurve.getSpacedPoints(30).map((p, i, all) => {
          const nx = all[Math.min(i + 1, all.length - 1)];
          const pv = all[Math.max(i - 1, 0)];
          const t = new THREE.Vector3().subVectors(nx, pv).setY(0).normalize();
          return new THREE.Vector3(p.x - t.z * o, p.y + 0.13, p.z + t.x * o);
        }),
      );
    [-0.43, 0.43].forEach((o) => add(new THREE.TubeGeometry(lip(o), 40, 0.05, 5, false), P(0xff4fa3), 0, 0, 0));
    [0.18, 0.36, 0.52].forEach((u) => {
      const p = slideCurve.getPointAt(u);
      if (inset(p.x, p.z) > -0.1) return;
      add(new THREE.CylinderGeometry(0.06, 0.06, p.y - 0.25, 6), P(0xff4fa3), p.x, (p.y - 0.25) / 2, p.z);
      block(p.x, p.z, 0.08, 0.08);
    });
    // the blower that keeps it all up, humming at the back, its hose into the castle's side
    box(0.7, 0.55, 0.5, P(0xff8a3d), 3.9, 0.275, 26.5);
    box(0.5, 0.06, 0.06, P(0x333333), 3.9, 0.4, 26.24);
    const hose = new THREE.CatmullRomCurve3([new THREE.Vector3(4.25, 0.3, 26.5), new THREE.Vector3(4.8, 0.12, 26.3), new THREE.Vector3(5.4, 0.35, 25.9)]);
    add(new THREE.TubeGeometry(hose, 12, 0.13, 8, false), P(0x7ed957), 0, 0, 0);
    block(3.9, 26.5, 0.38, 0.28);
  }

  // ---- the slide ride: click the tower or its ladder and you go up and down into the pit
  type Phase = 'walk' | 'climb' | 'perch' | 'slide' | 'splash';
  const ride = { on: false, phase: 'walk' as Phase, t: 0, len: 1, fx: 0, fz: 0, fy: EYE, rungs: 0 };
  const slideEnd = slideCurve.getPointAt(1);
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
    const [fx, fz] = wader ?? LADDER;
    ride.on = true;
    ride.fx = fx;
    ride.fz = fz;
    ride.fy = eyeAt(fx, fz);
    ride.rungs = 0;
    next('walk', Math.max(0.6, Math.hypot(LADDER[0] - fx, LADDER[1] - fz) / 3));
  };
  const s0 = slideCurve.getPointAt(0);
  slideCurve.getTangentAt(0, tangent);
  const thSlide0 = Math.atan2(tangent.x, tangent.z);
  kit.walk.drive = (dt, interrupt) => {
    if (!ride.on) return null;
    ride.t += Math.min(dt, 0.1);
    const k = Math.min(1, ride.t / ride.len);
    switch (ride.phase) {
      case 'walk': {
        if (interrupt) {
          ride.on = false;
          return null;
        }
        const e = smooth(k);
        const x = ride.fx + (LADDER[0] - ride.fx) * e;
        const z = ride.fz + (LADDER[1] - ride.fz) * e;
        const toward = Math.atan2(LADDER[0] - ride.fx, LADDER[1] - ride.fz);
        wader = [x, z];
        if (k >= 1) next('climb', 1.8);
        return frame(x, ride.fy + (EYE - ride.fy) * e, z, lerpAngle(toward, 0, smooth(k * 1.4)), 0.3 * e);
      }
      case 'climb': {
        const e = smooth(k);
        const rung = Math.floor(k * 6);
        if (rung > ride.rungs && rung <= 6) {
          ride.rungs = rung;
          sfx.blip();
        }
        if (k >= 1) {
          next('perch', 0.7);
          sfx.whirr();
        }
        wader = null;
        const y = EYE + (DECK_Y + 1.45 - EYE) * e + Math.sin(k * Math.PI * 6) * 0.04;
        return frame(LADDER[0], y, LADDER[1] + (LADDER_TOP[1] - LADDER[1]) * e, 0, 0.35 - 0.25 * e);
      }
      case 'perch': {
        const e = smooth(k);
        if (k >= 1) next('slide', 2.3);
        return frame(LADDER_TOP[0] + (s0.x - LADDER_TOP[0]) * e, DECK_Y + 1.45 + (s0.y + 0.8 - DECK_Y - 1.45) * e, LADDER_TOP[1] + (s0.z - LADDER_TOP[1]) * e, lerpAngle(0, thSlide0, e), 0.1 - 0.35 * e);
      }
      case 'slide': {
        const u = Math.pow(k, 1.6);
        slideCurve.getPointAt(u, pt);
        slideCurve.getTangentAt(u, tangent);
        if (k >= 1) {
          next('splash', 0.9);
          splash(pt.x, pt.z);
          wader = [pt.x, pt.z];
          sfx.land();
        }
        const pitch = Math.atan2(tangent.y, Math.hypot(tangent.x, tangent.z)) * 0.6 - 0.12;
        return frame(pt.x, pt.y + 0.8 - 0.3 * k, pt.z, Math.atan2(tangent.x, tangent.z), pitch);
      }
      case 'splash': {
        const rest = eyeAt(slideEnd.x, slideEnd.z);
        const dip = Math.sin(Math.min(1, k * 1.4) * Math.PI) * 0.3;
        const y = slideEnd.y + 0.5 + (rest - slideEnd.y - 0.5) * smooth(k) - dip;
        slideCurve.getTangentAt(1, tangent);
        if (k >= 1) ride.on = false;
        return frame(slideEnd.x, y, slideEnd.z, Math.atan2(tangent.x, tangent.z), -0.2 * (1 - k));
      }
    }
    return null;
  };
  rideObjs.forEach((obj) => heroToys.push({ obj, hit: { kind: 'note', label: 'Ride the slide', lines: [] }, active: () => !ride.on, act: startRide }));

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

  // ---- the kids' table on the right, with chairs, hats and plates, and a cake much too big for it
  kit.propStart('kids-table', "the kids' table and cake");
  {
    const TX = 4.5;
    const TZ = 18.6;
    const top = 0.75;
    box(3.2, 0.06, 1.1, L(0xffffff), TX, top, TZ);
    box(3.26, 0.26, 1.16, L(0xff7ac8), TX, top - 0.15, TZ);
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => box(0.07, top, 0.07, L(0xdddddd), TX + sx * 1.5, top / 2, TZ + sz * 0.48)));
    block(TX, TZ, 1.65, 0.95);
    for (let i = 0; i < 6; i++) {
      const x = TX - 1.1 + (i % 3) * 1.1;
      const side = i < 3 ? -1 : 1;
      const chair = L(PARTY_HEX[i % PARTY_HEX.length]);
      box(0.46, 0.05, 0.46, chair, x, 0.44, TZ + side * 0.86);
      box(0.46, 0.5, 0.05, chair, x, 0.7, TZ + side * 1.08);
      [-1, 1].forEach((a) => [-1, 1].forEach((b) => box(0.04, 0.44, 0.04, chair, x + a * 0.2, 0.22, TZ + side * 0.86 + b * 0.2)));
      add(new THREE.CylinderGeometry(0.16, 0.16, 0.012, 12), L(0xffffff), x, top + 0.04, TZ + side * 0.34);
      add(new THREE.CylinderGeometry(0.05, 0.04, 0.13, 8), L(PARTY_HEX[(i + 3) % PARTY_HEX.length]), x + 0.24, top + 0.1, TZ + side * 0.36);
      const hat = add(new THREE.ConeGeometry(0.1, 0.28, 10), L(PARTY_HEX[(i + 2) % PARTY_HEX.length]), x - 0.24, top + 0.17, TZ + side * 0.3);
      hat.rotation.z = 0.4;
      // a balloon tied to every chair
      const bx = x + (rnd() - 0.5) * 0.3;
      const bz = TZ + side * 1.1;
      const by = 2.2 + rnd() * 0.5;
      const bal = add(new THREE.SphereGeometry(0.24, 10, 8), L(PARTY_HEX[(i + 1) % PARTY_HEX.length]), bx, by, bz);
      bal.scale.y = 1.18;
      const sg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(bx, by - 0.28, bz), new THREE.Vector3(x, 0.95, TZ + side * 1.08)]);
      room.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0x5a4a5a })));
    }
    // the cake: three tiers on a stand, candles you can blow out
    add(new THREE.CylinderGeometry(0.06, 0.18, 0.2, 10), L(0xffffff), TX, top + 0.13, TZ);
    add(new THREE.CylinderGeometry(0.72, 0.72, 0.03, 18), L(0xffffff), TX, top + 0.245, TZ);
    const cakeTop = (
      [
        [0.64, 0.4, 0xffd9ec],
        [0.48, 0.34, 0xffffff],
        [0.33, 0.3, 0xffe0a3],
      ] as Array<[number, number, number]>
    ).reduce((y, [r, h, hex], i) => {
      add(new THREE.CylinderGeometry(r, r, h, 18), L(hex), TX, y + h / 2, TZ);
      add(new THREE.TorusGeometry(r, 0.035, 5, 18), L(PARTY_HEX[i * 2]), TX, y + h, TZ).rotation.x = Math.PI / 2;
      return y + h;
    }, top + 0.26);
    const flames: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const cx = TX + Math.cos(a) * 0.2;
      const cz = TZ + Math.sin(a) * 0.2;
      box(0.045, 0.3, 0.045, L(PARTY_HEX[i]), cx, cakeTop + 0.15, cz);
      const fl = add(new THREE.ConeGeometry(0.04, 0.11, 6), glow(0xffb02e), cx, cakeTop + 0.36, cz);
      flames.push(fl);
    }
    let outT = -1;
    const cakeHit = new THREE.Group();
    cakeHit.position.set(TX, cakeTop / 2, TZ);
    room.add(cakeHit);
    add(new THREE.CylinderGeometry(0.66, 0.66, cakeTop - top, 10), new THREE.MeshBasicMaterial({ visible: false }), 0, 0, 0, 0, cakeHit);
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
    add(new THREE.CylinderGeometry(0.45, 0.47, 0.16, 16), L(0xff7ac8), IX, TOP - 0.09, IZ);
    add(new THREE.CylinderGeometry(0.04, 0.06, TOP - 0.1, 8), L(0xdddddd), IX, (TOP - 0.1) / 2, IZ);
    add(new THREE.CylinderGeometry(0.24, 0.26, 0.03, 12), L(0xdddddd), IX, 0.015, IZ);
    block(IX, IZ, 0.46, 0.46);
    // the stack of envelopes
    const stack = group(IX - 0.12, TOP + 0.02, IZ + 0.05, 0.3);
    for (let k = 0; k < 7; k++) box(0.3, 0.018, 0.22, L([0xffc0dc, 0xfff3b0, 0xbfe9ff][k % 3]), (rnd() - 0.5) * 0.02, 0.01 + k * 0.02, (rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.15, stack);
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
    box(PW + 0.1, PH + 0.1, 0.03, L(0xff4fa3), PX, PY, PZ0 - 0.02);
    // the blindfold and the tails, on hooks beside it
    box(0.05, 0.05, 0.1, L(0x8a8f99), PX + PW / 2 + 0.3, 1.5, PZ0);
    box(0.06, 0.5, 0.02, L(0xa875ff), PX + PW / 2 + 0.3, 1.24, PZ0 + 0.03);
    box(0.05, 0.05, 0.1, L(0x8a8f99), PX - PW / 2 - 0.3, 1.5, PZ0);
    const mats = ['#ff4fa3', '#4fc3ff', '#a875ff', '#ff8a3d'].map((col) => new THREE.MeshLambertMaterial({ map: tailTex(col), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
    for (let i = 0; i < 4; i++) {
      const t = add(planeGeo(0.3, 0.11), mats[i], PX - PW / 2 - 0.3, 1.38 - i * 0.03, PZ0 + 0.04 + i * 0.004);
      t.rotation.z = -Math.PI / 2 + (i - 1.5) * 0.1;
    }
    // where the tail goes, in the poster's own metres (the dashed circle)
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
  const trackCurve = (() => {
    const z0 = 13.7;
    const z1 = APOTHEM_OUT - 0.8;
    const c: Array<[number, number]> = [
      [-(halfAt(z0) - TRACK_IN), z0],
      [-(halfAt(z1) - TRACK_IN), z1],
      [halfAt(z1) - TRACK_IN, z1],
      [halfAt(z0) - TRACK_IN, z0],
    ];
    const pts: THREE.Vector3[] = [];
    c.forEach(([ax, az], i) => {
      const [bx, bz] = c[(i + 1) % 4];
      [0.12, 0.5, 0.88].forEach((u) => pts.push(new THREE.Vector3(ax + (bx - ax) * u, TRACK_Y, az + (bz - az) * u)));
    });
    return new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  })();
  const trackLen = trackCurve.getLength();
  add(
    sweep(
      trackCurve,
      [
        [-0.2, 0],
        [0.2, 0],
        [0.2, -0.07],
        [-0.2, -0.07],
        [-0.2, 0],
      ],
      220,
      true,
    ),
    L(0x6a4bc8),
    0,
    0,
    0,
  );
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
  trackCurve.getSpacedPoints(18).slice(0, 18).forEach((p) => box(0.03, WEDGE_H - TRACK_Y, 0.03, L(0x3a3a3a), p.x, (WEDGE_H + TRACK_Y) / 2, p.z));
  const train: Array<{ g: THREE.Object3D; s: number }> = [];
  {
    const engine = new THREE.Group();
    room.add(engine);
    box(0.34, 0.16, 0.7, L(0x222222), 0, 0.1, 0, 0, engine);
    const boiler = add(new THREE.CylinderGeometry(0.15, 0.15, 0.46, 10), L(0xff4fa3), 0, 0.32, 0.1, 0, engine);
    boiler.rotation.x = Math.PI / 2;
    box(0.34, 0.38, 0.26, L(0x4fc3ff), 0, 0.37, -0.22, 0, engine);
    box(0.4, 0.05, 0.32, L(0xffd23f), 0, 0.58, -0.22, 0, engine);
    add(new THREE.CylinderGeometry(0.06, 0.045, 0.2, 8), L(0x222222), 0, 0.55, 0.24, 0, engine);
    add(new THREE.ConeGeometry(0.17, 0.14, 4), L(0xffd23f), 0, 0.13, 0.4, 0, engine).rotation.x = Math.PI / 2;
    [-1, 1].forEach((s) => [-0.22, 0.02, 0.24].forEach((z) => add(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 10), L(0xff8a3d), s * 0.18, 0.07, z, 0, engine).rotation.set(0, 0, Math.PI / 2)));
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

  // ---- the ceiling: balloons of every size and shape crowding it, strings hanging, kept in off the train's track;
  // paper streamers swag across between them
  {
    const N = 190;
    const round = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshLambertMaterial({ color: 0xffffff }), N);
    const bob: Array<{ x: number; y: number; z: number; r: number; ph: number }> = [];
    const strings: number[] = [];
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const z = 14.4 + rnd() * (APOTHEM_OUT - 15.6);
      const edge = 1 - rnd() * rnd();
      const x = (rnd() < 0.5 ? -1 : 1) * edge * (halfAt(z) - 1.1);
      const r = 0.15 + rnd() * 0.22;
      const y = WEDGE_H - r * 1.2 - rnd() * 0.1;
      bob.push({ x, y, z, r, ph: rnd() * 6.3 });
      round.setColorAt(i, c.set(PARTY_HEX[i % PARTY_HEX.length]));
      strings.push(x, y - r * 1.15, z, x + (rnd() - 0.5) * 0.08, y - r * 1.15 - 0.35 - rnd() * 0.7, z);
    }
    round.frustumCulled = false;
    room.add(round);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(strings, 3));
    room.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0x5a4a5a })));
    const shapes = (['heart', 'star'] as const).flatMap((kind) => PARTY.map((hex) => new THREE.MeshLambertMaterial({ map: balloonShapeTex(kind, hex), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide })));
    for (let i = 0; i < 30; i++) {
      const z = 14.6 + rnd() * (APOTHEM_OUT - 16);
      const x = (rnd() - 0.5) * 2 * (halfAt(z) - 1.2);
      add(planeGeo(0.55, 0.55), shapes[i % shapes.length], x, WEDGE_H - 0.42 - rnd() * 0.2, z, rnd() * Math.PI);
    }
    const longGeo = new THREE.CapsuleGeometry(0.06, 0.9, 4, 8);
    for (let i = 0; i < 16; i++) {
      const z = 14.6 + rnd() * (APOTHEM_OUT - 16);
      const x = (rnd() - 0.5) * 2 * (halfAt(z) - 1.2);
      const m = add(longGeo, L(PARTY_HEX[i % PARTY_HEX.length]), x, WEDGE_H - 0.2, z, rnd() * Math.PI);
      m.rotation.z = Math.PI / 2 + (rnd() - 0.5) * 0.5;
    }
    [14.6, 20.4, 23.0, 25.4].forEach((z, i) => {
      const hw = halfAt(z) - 0.1;
      const curve = new THREE.CatmullRomCurve3([-1, -0.5, 0, 0.5, 1].map((u) => new THREE.Vector3(u * hw, WEDGE_H - 0.25 - (1 - u * u) * 0.55, z + Math.sin(u * 3 + i) * 0.3)));
      add(new THREE.TubeGeometry(curve, 24, 0.03, 4, false), L(PARTY_HEX[(i * 2) % PARTY_HEX.length]), 0, 0, 0);
    });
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

  // ---- the machine: a giant star piñata hanging from a candy-striped frame over the pedestal, a bat on a spring
  // arm, and the rope to pull. A run: the rope lowers it, it sways, the bat bonks it four times, it bursts (candy
  // everywhere, the train races), the game pops up on the pedestal, and a new piñata comes down from the ceiling.
  pedGate.on = true;
  const stripe = candyStripeTex('#ffffff', '#ff4fa3');
  stripe.repeat.set(1, 7);
  const stripeM = L(0xffffff, { map: stripe });
  const rig = group(0, 0, PZ, 0);
  [-1, 1].forEach((s) => {
    add(new THREE.CylinderGeometry(0.13, 0.13, BEAM_Y, 10), stripeM, s * POST, BEAM_Y / 2, 0, 0, rig);
    add(new THREE.CylinderGeometry(0.34, 0.4, 0.14, 12), L(0xff4fa3), s * POST, 0.07, 0, 0, rig);
    add(new THREE.SphereGeometry(0.2, 10, 8), L(0xffd23f), s * POST, BEAM_Y + 0.18, 0, 0, rig);
    // a bunch of balloons on each post-top
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const b = add(new THREE.SphereGeometry(0.2, 10, 8), L(PARTY_HEX[(k + (s > 0 ? 2 : 0)) % PARTY_HEX.length]), s * POST + Math.cos(a) * 0.26, BEAM_Y - 0.2 + (k % 2) * 0.14, Math.sin(a) * 0.26, 0, rig);
      b.scale.y = 1.18;
    }
    block(s * POST, PZ, 0.2, 0.2);
  });
  const beam = add(new THREE.CylinderGeometry(0.11, 0.11, POST * 2, 10), stripeM, 0, BEAM_Y, 0, 0, rig);
  beam.rotation.z = Math.PI / 2;
  // the board hangs on the frame, above where the piñata swings
  const rows = kit.purposeRows();
  const board = kit.flapBoard(rows, [0, 4.08, PZ - 0.2], { width: 3.0, hang: false });
  [-1.1, 1.1].forEach((x) => box(0.04, 0.3, 0.04, L(0x3a3a3a), x, 4.45, PZ - 0.12));
  // the rope: from a pulley mid-beam, along it and down the left post to a cleat, with a handle to pull
  const pulley = add(new THREE.TorusGeometry(0.12, 0.04, 6, 12), L(0x8a6a42), 0, BEAM_Y - 0.12, 0, 0, rig);
  pulley.rotation.y = Math.PI / 2;
  const ropeM = L(0xe8d8b0);
  box(POST, 0.03, 0.03, ropeM, -POST / 2, BEAM_Y - 0.14, 0.13, 0, rig);
  const ropeDown = box(0.03, 1, 0.03, ropeM, -POST + 0.05, 0, 0.16, 0, rig);
  const handle = add(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), L(0xff4fa3), -POST + 0.05, 1.1, 0.16, 0, rig);
  handle.rotation.z = Math.PI / 2;
  box(0.1, 0.24, 0.08, L(0x8a6a42), -POST + 0.12, 0.95, 0.12, 0, rig);
  // the piñata: on a short rope from the pulley; a star in tissue-paper fringe
  const pivot = new THREE.Group();
  pivot.position.set(0, BEAM_Y - 0.12, 0);
  rig.add(pivot);
  const hangRope = box(0.03, 1, 0.03, ropeM, 0, 0, 0, 0, pivot);
  const star = new THREE.Group();
  pivot.add(star);
  const looks = [
    ['#ff4fa3', '#ffd23f', '#4fc3ff', '#ffffff'],
    ['#7ed957', '#a875ff', '#ffd23f', '#ff8a3d'],
    ['#4fc3ff', '#ff4fa3', '#7ed957', '#ffd23f'],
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
  for (let k = 0; k < 5; k++) add(new THREE.TorusGeometry(0.1, 0.025, 5, 10), L(0xd8dde6), 0, -0.12 + k * 0.06, 0, 0, armPivot).rotation.x = Math.PI / 2;
  box(1.0, 0.07, 0.07, L(0x8a8f99), -0.5, 0, 0, 0, armPivot);
  const bat = add(new THREE.CylinderGeometry(0.09, 0.045, 1.0, 8), L(0xff8a3d), -1.45, 0, 0, 0, armPivot);
  bat.rotation.z = Math.PI / 2;
  box(0.14, 0.14, 0.14, L(0xffd23f), -1.0, 0, 0, 0, armPivot);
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
      add(new THREE.SphereGeometry(0.17, 10, 8), L(PARTY_HEX[(k * 2 + 1) % PARTY_HEX.length]), x, y, z, 0, prop).scale.y = 1.18;
      strs.push(-0.28, 1.15, 0.1, x, y - 0.2, z);
    });
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(strs, 3));
    prop.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0x5a4a5a })));
    beats[ri] = {
      path: ([[-3.4, 15.3], [0, 14.7], [3.4, 15.3], [3.4, 16.9], [0.6, 16.6], [-2.6, 16.9]] as Array<[number, number]>).map(([x, z]) => toWorld(x, z)),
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
      if (v > 0) {
        trainS += v * d;
        placeTrain();
      }
    },
  });
  roomTicks[roomTicks.length - 1].tick(0, 0);
}
