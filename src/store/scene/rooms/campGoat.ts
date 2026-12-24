import * as THREE from 'three';
import { sfx } from '../../engine/sfx';
import { CAMPSITE } from '../campArt';
import type { RoomKit } from './kit';

/**
 * The mountain goat (Sam's model, adventure-goat; Sam, 2026-12-23, in place of the tents and the summit flag): he
 * picks his way about the mountain, ledge to ledge, stopping to graze and look round. Pick a game on the trail map
 * and he goes to where it's waiting; ring the triangle and he's off to the summit to see the gondola in.
 */
const TALL = 0.86;
/** The furthest he'll jump in one go, in meters. */
const LEAP = 1.35;

/** The fewest leaps from ledge `from` to ledge `to` (after `from`); straight there if there's no way round. */
export function goatPath(ledges: THREE.Vector3[], from: number, to: number, leap: number): number[] {
  if (from === to) return [];
  const via = new Map<number, number>([[from, -1]]);
  const queue = [from];
  for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
    if (at === to) {
      const path: number[] = [];
      for (let k = to; k !== from; k = via.get(k)!) path.unshift(k);
      return path;
    }
    ledges.forEach((l, i) => {
      if (via.has(i) || l.distanceTo(ledges[at!]) > leap) return;
      via.set(i, at!);
      queue.push(i);
    });
  }
  return [to];
}

/** His poses, bent into the model: legs tucked for a leap, head down to graze, head round to one side. */
function poses(mesh: THREE.Mesh) {
  const geo = mesh.geometry;
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const s = bb.max.y - bb.min.y;
  const [cx, cz] = [(bb.min.x + bb.max.x) / 2, (bb.min.z + bb.max.z) / 2];
  const smooth = THREE.MathUtils.smoothstep;
  const bend = (fn: (v: THREE.Vector3) => void) => {
    const out = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      // in a goat one unit tall, feet at 0, facing +z
      v.fromBufferAttribute(p, i);
      v.set((v.x - cx) / s, (v.y - bb.min.y) / s, (v.z - cz) / s);
      const [x, y, z] = v.toArray();
      fn(v);
      out.set([(v.x - x) * s, (v.y - y) * s, (v.z - z) * s], i * 3);
    }
    return new THREE.BufferAttribute(out, 3);
  };
  const HIP = 0.42;
  const neck = (q: THREE.Vector3) => smooth(q.y + q.z * 0.5, 0.6, 0.82);
  geo.morphTargetsRelative = true;
  geo.morphAttributes.position = [
    bend((q) => {
      const k = Math.max(0, HIP - q.y) / HIP;
      const front = q.z > -0.03;
      q.y += k * (front ? 0.17 : 0.07);
      q.z += k * (front ? 0.12 : -0.17);
    }),
    bend((q) => {
      const a = neck(q) * 1.15;
      const [y, z] = [q.y - 0.58, q.z - 0.14];
      q.y = 0.58 + y * Math.cos(a) - z * Math.sin(a);
      q.z = 0.14 + z * Math.cos(a) + y * Math.sin(a);
    }),
    bend((q) => {
      const a = neck(q) * 0.85;
      const [x, z] = [q.x, q.z - 0.1];
      q.x = x * Math.cos(a) + z * Math.sin(a);
      q.z = 0.1 + z * Math.cos(a) - x * Math.sin(a);
    }),
  ];
  mesh.updateMorphTargets();
}

export function buildGoat(kit: RoomKit, mountain: THREE.Group) {
  const { room, dress, heroToys, reduce } = kit;
  const goat = new THREE.Group();
  goat.visible = false;
  room.add(goat);
  let body: THREE.Mesh | null = null;
  void dress('adventure-goat', goat, [TALL, TALL, TALL], [0, 0, 0], 0, [], {
    uniform: true,
    tint: 0xffffff,
    onModel: (m) =>
      m.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        // moonlit, like the mountain he's on
        const mat = (mesh.material as THREE.MeshLambertMaterial).clone();
        mat.emissive?.setHex(0x4a4f5e);
        mesh.material = mat;
        poses(mesh);
        body = mesh;
      }),
  });

  let ledges: THREE.Vector3[] = [];
  let at = 0;
  let route: number[] = [];
  /** Seconds till he moves on, and whether he's been sent somewhere (then he looks at you when he gets there). */
  let idle = 2;
  let sent = false;
  /** A hop on the spot, pleased with himself. */
  let glee = 0;
  let last = -1;
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  let air = -1;
  let airFor = 0.5;
  let land = 0;
  let yaw = Math.PI / 2;
  let wantYaw = yaw;
  let graze = 0;
  let turn = 0;
  let pose = 0; // 0 looking ahead, 1 grazing, 2 looking at you
  let side = 1;

  /** The flat places on the mountain, spread out over the face: once Sam's mountain is in. `mast`: keep clear of its legs. */
  const settle = (mast: THREE.Vector3) => {
    room.updateMatrixWorld(true);
    const inv = room.matrixWorld.clone().invert();
    const [a, b, c, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const flat: Array<{ p: THREE.Vector3; up: number }> = [];
    const m = new THREE.Matrix4();
    const mid = new THREE.Vector3();
    // how far out the rock comes in each 12 cm square of the face, so he's never put behind any of it
    const CELL = 0.12;
    const front = new Map<string, number>();
    const cell = (x: number, y: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
    const seen = (q: THREE.Vector3) => [-0.24, 0, 0.24].every((dx) => [0.15, 0.4, 0.65].every((dy) => (front.get(cell(q.x + dx, q.y + dy)) ?? 99) > q.z - 0.06));
    mountain.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      m.multiplyMatrices(inv, mesh.matrixWorld);
      const pos = mesh.geometry.attributes.position;
      const idx = mesh.geometry.index;
      const count = idx ? idx.count : pos.count;
      for (let i = 0; i < count; i += 3) {
        [a, b, c].forEach((q, k) => q.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(m));
        mid.copy(a).add(b).add(c).divideScalar(3);
        [a, b, c, mid].forEach((q) => {
          const key = cell(q.x, q.y);
          front.set(key, Math.min(front.get(key) ?? 99, q.z));
        });
        const p = mid;
        const up = n.copy(b).sub(a).cross(c.sub(a)).normalize().y;
        if (up > 0.4 && p.y > 1.4 && p.y < CAMPSITE.sky.height - TALL - 0.05 && p.z < kit.APOTHEM_OUT - 0.12 && (Math.abs(p.x - mast.x) > 0.46 || Math.abs(p.z - mast.z) > 0.26)) flat.push({ p: p.clone(), up });
      }
    });
    // flattest first, each a stride from the others
    flat.sort((q, r) => r.up - q.up);
    ledges = [];
    for (const { p } of flat) if (ledges.length < 60 && ledges.every((l) => l.distanceTo(p) > 0.5) && seen(p)) ledges.push(p);
    route = [];
    air = -1;
    goat.visible = ledges.length > 4;
    if (!goat.visible) return;
    at = nearest(0.8, 2.6);
    goat.position.copy(ledges[at]);
  };
  const nearest = (x: number, y: number) => ledges.reduce((best, l, i) => (Math.hypot(l.x - x, l.y - y) < Math.hypot(ledges[best].x - x, ledges[best].y - y) ? i : best), 0);
  const top = () => ledges.reduce((best, l, i) => (l.y > ledges[best].y ? i : best), 0);
  const goTo = (i: number) => {
    route = goatPath(ledges, at, i, LEAP);
    sent = true;
    idle = Math.min(idle, 0.15);
    if (reduce && route.length) {
      // still: he's simply there
      at = i;
      route = [];
      goat.position.copy(ledges[i]);
    }
    if (route.length) return;
    glee = reduce ? 0 : 1;
    pose = 2;
    idle = 4;
  };

  heroToys.push({
    obj: goat,
    hit: { kind: 'note', label: 'Say hi to the goat', lines: [] },
    reach: 14,
    active: () => goat.visible,
    act: () => {
      if (air >= 0) return;
      glee = reduce ? 0 : 1;
      pose = 2;
      idle = Math.max(idle, 3);
    },
  });

  return {
    settle,
    /** Go to the ledge nearest a spot on the face (x across, height). */
    visit: (x: number, y: number) => {
      if (goat.visible) goTo(nearest(x, y));
    },
    /** `run`: seconds into a run, or -1. */
    tick: (d: number, t: number, run: number) => {
      if (!goat.visible) return;
      if (run >= 0 && last < 0) goTo(top());
      if (run >= 5.3 && last < 5.3 && last >= 0 && !reduce) glee = 1;
      last = run;
      let tuck = 0;
      let squash = 0;
      if (air >= 0) {
        air = Math.min(1, air + d / airFor);
        const far = from.distanceTo(to);
        goat.position.lerpVectors(from, to, air);
        // up over the lip of the ledge he's going to, and out from the rock on the way
        goat.position.y += Math.sin(air * Math.PI) * (0.14 + far * 0.2);
        goat.position.z -= Math.sin(air * Math.PI) * 0.16;
        tuck = Math.sin(air * Math.PI);
        goat.rotation.x = -Math.cos(air * Math.PI) * 0.35 * Math.min(1, far);
        if (air >= 1) {
          air = -1;
          land = 1;
          sfx.hoof(Math.max(0.15, 1 - Math.hypot(goat.position.x, goat.position.z - (kit.APOTHEM_OUT - 7)) / 12));
          idle = route.length ? 0.12 + Math.random() * 0.25 : sent ? 5 : 2.5 + Math.random() * 5;
          pose = route.length ? 0 : sent ? 2 : Math.random() < 0.55 ? 1 : 0;
          if (!route.length) sent = false;
        }
      } else {
        goat.rotation.x *= Math.max(0, 1 - d * 10);
        if (glee > 0) {
          glee = Math.max(0, glee - d / 0.9);
          // two little hops
          const h = Math.abs(Math.sin(glee * Math.PI * 2));
          goat.position.y = ledges[at].y + h * 0.13;
          tuck = h * 0.6;
          if (glee === 0) land = 1;
        } else {
          idle -= d;
          goat.position.y = ledges[at].y;
          if (idle <= 0 && !route.length && !reduce) {
            // somewhere else close by, not straight back where he was
            const near = ledges.map((l, i) => i).filter((i) => i !== at && ledges[i].distanceTo(ledges[at]) < LEAP && ledges[i].distanceTo(from) > 0.1);
            if (near.length) route = [near[Math.floor(Math.random() * near.length)]];
            else idle = 3;
          }
          if (idle <= 0 && route.length) {
            from.copy(goat.position);
            at = route.shift()!;
            to.copy(ledges[at]);
            side = Math.sign(to.x - from.x) || side;
            // side-on to the room as he goes, a little toward it
            wantYaw = side * (Math.PI / 2 + 0.25);
            airFor = 0.3 + from.distanceTo(to) * 0.24;
            air = 0;
            pose = 0;
          }
        }
        // gather himself before a leap, and give at the knees after one
        if (route.length && idle < 0.15 && idle > 0) squash = 0.1 * (1 - idle / 0.15);
      }
      land = Math.max(0, land - d * 5);
      squash = Math.max(squash, Math.sin(land * Math.PI) * 0.12);
      goat.scale.set(1 + squash * 0.4, 1 - squash, 1 + squash * 0.4);
      yaw += Math.atan2(Math.sin(wantYaw - yaw), Math.cos(wantYaw - yaw)) * Math.min(1, d * 12);
      goat.rotation.y = yaw;
      const still = air < 0 && glee === 0;
      const nibble = pose === 1 && still ? 0.92 + Math.sin(t * 5) * 0.08 : 0;
      graze += (nibble - graze) * Math.min(1, d * 4);
      // round to the room, or idly up and down it
      const look = pose === 2 ? side : pose === 0 && still ? Math.sin(t * 0.6) * 0.5 : 0;
      turn += (look - turn) * Math.min(1, d * 5);
      const inf = body?.morphTargetInfluences;
      if (inf) [inf[0], inf[1], inf[2]] = [tuck, graze, turn];
    },
  };
}
