import * as THREE from 'three';
import { loadProp } from '../engine/props';
import { canvasTexture, px } from '../engine/textures';
import { sfx } from '../engine/sfx';
import { speak as speakHud } from '../engine/speech';
import type { Readable } from '../engine/readable';
import { buildMembership } from '../lib/membership';
import { galaxy, wormSegments } from '../lib/libraryStats';
import type { Inventory, StoreItem } from '../data/inventory';

/**
 * The classic site's charts, grown up and left in the Backlog: the rainbow genre inchworm, inching
 * down the line of doorways from room to room; DUSTRADAMUS, the fortune machine, whose
 * six dials are your Library DNA; and a coin-op viewer by a window that shouldn't be there, which
 * shows your library as a night sky (the Genre Galaxy; the store draws the view).
 */

/** What a click on Madame Poussière did: a quarter went in, the printed card was pulled, or she's mid-reading. */
export type FortuneStep = 'coin' | 'pull' | 'busy';
export type ToyHit =
  | { kind: 'note'; label: string; lines: string[]; read?: Readable }
  | { kind: 'fortune'; act?: () => FortuneStep | void }
  | { kind: 'item'; item: StoreItem }
  | { kind: 'telescope' }
  | { kind: 'front-exit' }
  // the Great Unplayed Library (greatLibrary.ts): a spine (its shelf place), SAM at the desk, the directory
  | { kind: 'lib-book'; pos: number; label: string }
  | { kind: 'lib-sam' }
  | { kind: 'lib-directory' };
export interface Toy {
  obj: THREE.Object3D;
  hit: ToyHit;
  /** Runs when it's clicked (before the hit is handled). */
  act?: () => FortuneStep | void;
  /** How far away it can be clicked, in metres (most toys are within arm's reach; a jellyfish in the dome isn't). */
  reach?: number;
  /** False while it can't be used (it's in a room you're not in): it's skipped for hover and click. */
  active?: () => boolean;
  /** While it wants your attention: where the camera should stand and look (world space). */
  focus?: () => { eye: THREE.Vector3; look: THREE.Vector3 } | null;
  /** You walked off: stop holding the view (what it was doing carries on). */
  release?: () => void;
  /** What exactly was hit, from the intersection (a book on a shelf): null if nothing there. */
  hitAt?: (h: THREE.Intersection) => ToyHit | null;
}

/** [x0, x1, z0, z1] on the floor, room 0 coordinates. */
type Rect = [number, number, number, number];

export interface ToyOptions {
  inventory: Inventory;
  /** Reduced motion: Madame Poussière reads quicker. */
  reduce?: boolean;
  rooms: THREE.Group[];
  roomDepth: number;
  /** 0..1 how faded room i is */
  fade: (ri: number) => number;
  /** Desaturate a colour toward dust by f. */
  dusty: (hex: number, f: number) => number;
  rnd: () => number;
  obstacles: Rect[];
  /** The inchworm's lane: down the line of doorways, x, from z0 (front) to z1 (back), world z. */
  lane: { x: number; z0: number; z1: number };
  /** World-z offset of room 0 (e.g. -BACKLOG_LOBBY_D when preceded by the Liminal Lobby). */
  zOffset?: number;
  /** Optional custom placement for Madame Poussière (e.g. permanently stationed in the Liminal Lobby). */
  fortunePlacement?: { parent: THREE.Group; x: number; z: number; ry: number; blockRect: Rect };
  /** Optional circular non-Euclidean ring path for the Inchworm through the 6 year wedges. */
  ring?: { cx: number; cz: number; r: number; sectorAngles: number[] };
  /** 0..1, how far into a secret door (x, z) is: the inchworm shrinks and lifts to `squeezeY` to fit it. */
  squeeze?: (x: number, z: number) => number;
  squeezeY?: number;
  /** Optional explicit Planetarium threshold (center x, far wall z). */
  planetariumAt?: { backZ: number; doorX: number };
  /** No planetarium past the last year (the Backlog ends somewhere else). */
  noPlanetarium?: boolean;
}

/** The intercom barely reaches back here. */
const faint = (s: string) => `(intercom, faintly) ${s}`;

export function addBacklogToys(o: ToyOptions) {
  const { rooms, rnd } = o;
  const N = rooms.length;
  const toys: Toy[] = [];
  /** The inchworm's body, for wormNear (empty until it's built). */
  let wormParts: THREE.Object3D[] = [];
  const ticks: Array<(dt: number, t: number) => void> = [];
  let alive = true;
  const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const zOff = o.zOffset ?? 0;
  const block = (ri: number, r: Rect) => o.obstacles.push([r[0], r[1], r[2] + zOff - ri * o.roomDepth, r[3] + zOff - ri * o.roomDepth]);
  /** Sam's model in place of the stand-in when it lands: scaled evenly to height h (its own proportions), centred, base on the floor, front +z turned by `turn`. */
  const model = (name: string, holder: THREE.Object3D, standIn: THREE.Object3D, h: number, turn = 0, onLand?: () => void) => {
    void loadProp(`${import.meta.env.BASE_URL}models/props/${name}.glb`, { place: { at: [0, 0], height: h, rotateY: turn } }).then((m) => {
      if (!m || !alive) return;
      const c = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3());
      m.position.x -= c.x;
      m.position.z -= c.z;
      holder.add(m);
      standIn.visible = false;
      onLand?.();
    });
  };

  const exitPoint = new THREE.Vector2(0, 1e6);
  // which room the machine's in
  // a different room, and a different spot on its right-hand wall, every visit
  const fortuneRoom = Math.floor(rnd() * N);
  const fortuneZ = [-5.2, -3.9, -9.6][Math.floor(rnd() * 3)];

  // ---- the inchworm: one segment per genre in the aisle colours, its head your most-played genre.
  // One body (Sam, 2026-12-14: connected like a real inchworm, the colours still distinct): every
  // segment is the same thickness, its length how many games that genre has, each one pinching into
  // the next. Each segment is as dusty as that genre is still sealed (and dustier the deeper it goes).
  // It inches along like the real thing: tail planted while the body throws itself into a loop, then
  // the head reaches out and feels for the next step. True legs behind the head, prolegs at the tail,
  // nothing in between (that's why it loops). You can't walk through it.
  {
    const segs = wormSegments(o.inventory, 0.2, 0.1);
    if (segs.length) {
      const scene = rooms[0].parent!;
      const track = new THREE.Group();
      scene.add(track);
      // the head: whichever genre you've played longest (the first aisle if you've played nothing)
      const top = segs.reduce((best, sg) => (sg.hours > best.hours ? sg : best), segs[0]);
      const body = [top, ...segs.filter((sg) => sg !== top)];
      /** r: the body's thickness (it sits r off the floor); len: the segment's length along the body */
      type Part = { m: THREE.Object3D; r: number; len: number; mat: THREE.MeshLambertMaterial; color: number; sealed: number };
      const BODY_R = 0.12;
      const segLen = (sg: (typeof segs)[number]) => 2.2 * sg.r;
      // a segment: a squashed ball as long as its band, a little longer so it tucks into its neighbours
      const segGeo = (len: number) => new THREE.SphereGeometry(1, 10, 6).scale(BODY_R, BODY_R * 0.96, (len / 2) * 1.32);
      const legMat = lam(0x2a2730);
      const legs = (seg: THREE.Object3D, len: number, stub: boolean) =>
        [-1, 1].forEach((sx) => {
          const leg = mesh(new THREE.CylinderGeometry(stub ? 0.022 : 0.011, stub ? 0.03 : 0.008, stub ? 0.07 : 0.09, 5), legMat, seg, sx * BODY_R * 0.55, -BODY_R * 0.88, stub ? -len * 0.1 : len * 0.12);
          leg.rotation.z = sx * (stub ? 0.15 : 0.35);
        });
      const parts: Part[] = [];
      const lineFor = (sg: (typeof segs)[number]) =>
        faint(`${sg.genre}: ${sg.games} game${sg.games === 1 ? '' : 's'}, ${sg.sealed} sealed, ${sg.hours} hour${sg.hours === 1 ? '' : 's'}.`);
      const headR = BODY_R * 1.25;
      const head = new THREE.Group();
      const headMat = lam(top.color);
      const headBall = mesh(new THREE.IcosahedronGeometry(headR, 1), headMat, head);
      const feelers = new THREE.Group(); // the antennae, which twitch as it reaches
      feelers.position.y = headR * 0.8;
      head.add(feelers);
      [-1, 1].forEach((s) => {
        mesh(new THREE.BoxGeometry(headR * 0.36, headR * 0.1, 0.02), lam(0x111111), head, s * headR * 0.38, headR * 0.15, headR * 0.93);
        const stalk = mesh(new THREE.CylinderGeometry(0.008, 0.008, headR * 0.9, 5), lam(0x111111), feelers, s * headR * 0.35, headR * 0.45, 0);
        stalk.rotation.z = -s * 0.35;
        mesh(new THREE.IcosahedronGeometry(headR * 0.16, 0), lam(s < 0 ? 0xffd866 : 0xa3f7bf), feelers, s * headR * 0.52, headR * 0.9, 0);
      });
      track.add(head);
      const share = (sg: (typeof segs)[number]) => (sg.games ? sg.sealed / sg.games : 0);
      parts.push({ m: head, r: headR, len: headR * 2, mat: headMat, color: top.color, sealed: share(top) });
      toys.push({
        obj: headBall,
        hit: {
          kind: 'note',
          label: 'The inchworm',
          lines: [faint("Oh, the inchworm. It's measuring the rooms."), faint(`Its head is ${top.genre}. ${top.hours} hours. It knows where it's going.`), lineFor(top)],
        },
      });
      // the first genre's segment the colour of the head's: its neck
      const rest = body.slice(1);
      rest.forEach((sg, k) => {
        const mat = lam(sg.color);
        const len = segLen(sg);
        const ball = mesh(segGeo(len), mat, track);
        // true legs on the first three behind the head, prolegs on the last two
        if (k < 3) legs(ball, len, false);
        else if (k >= rest.length - 2) legs(ball, len, true);
        parts.push({ m: ball, r: BODY_R, len, mat, color: sg.color, sealed: share(sg) });
        toys.push({ obj: ball, hit: { kind: 'note', label: `Inchworm: ${sg.genre}`, lines: [lineFor(sg)] } });
      });
      // where each segment's middle sits along the body, from the head's: end to end, tucked in a touch
      const along: number[] = [0];
      for (let i = 1; i < parts.length; i++) along.push(along[i - 1] + ((parts[i - 1].len + parts[i].len) / 2) * 0.9);
      // each segment points along the body at the one ahead of it (the head away from the one behind)
      const ahead = new THREE.Vector3();
      const orient = () => {
        parts.forEach((p, i) => {
          if (i === 0) {
            if (parts.length < 2) return;
            ahead.copy(p.m.position).multiplyScalar(2).sub(parts[1].m.position);
          } else ahead.copy(parts[i - 1].m.position);
          // across a fold the two are in different places: leave it as it was
          if (ahead.distanceTo(p.m.position) > 1.2) return;
          p.m.lookAt(ahead);
        });
      };
      const L = along[along.length - 1] || 0.01;
      wormParts = parts.map((p) => p.m);
      // its footprint, moved with it, so you walk round it
      const foot: Rect = [0, 0, 0, 0];
      o.obstacles.push(foot);

      // the loop's height for a body of length L whose ends are `chord` apart (a sine arch)
      const archLen = (chord: number, h: number) => {
        let len = 0;
        let px = 0;
        let py = 0;
        for (let i = 1; i <= 32; i++) {
          const x = (chord * i) / 32;
          const y = h * Math.sin((Math.PI * i) / 32);
          len += Math.hypot(x - px, y - py);
          px = x;
          py = y;
        }
        return len;
      };
      const archHeight = (chord: number) => {
        if (chord >= L - 1e-4) return 0;
        let lo = 0;
        let hi = L;
        for (let k = 0; k < 24; k++) {
          const m = (lo + hi) / 2;
          if (archLen(chord, m) < L) lo = m;
          else hi = m;
        }
        return lo;
      };
      // the centre line from the head (at `headP` along the ground) to the tail, measured along its length:
      // [distance along the body, distance along the ground, height]
      const curve: Array<[number, number, number]> = [];
      const centreLine = (headP: number, tail: number) => {
        const h = archHeight(Math.abs(headP - tail));
        curve.length = 0;
        let acc = 0;
        let px = headP;
        let py = 0;
        curve.push([0, headP, 0]);
        for (let i = 1; i <= 48; i++) {
          const t = i / 48;
          const x = headP + (tail - headP) * t;
          const y = h * Math.sin(Math.PI * t);
          acc += Math.hypot(x - px, y - py);
          px = x;
          py = y;
          curve.push([acc, x, y]);
        }
        return acc || 1;
      };
      /** Where segment i is on the centre line: [along the ground, height]. */
      const onCurve = (i: number, total: number): [number, number] => {
        const want = (along[i] / L) * total;
        let j = 1;
        while (j < curve.length - 1 && curve[j][0] < want) j++;
        const [a0, x0, y0] = curve[j - 1];
        const [a1, x1, y1] = curve[j];
        const k = a1 > a0 ? (want - a0) / (a1 - a0) : 0;
        return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
      };
      // the gait: the tail catches up (the body loops up off the floor), then the head reaches out
      // (it lies flat again): a step of 35% of its length a cycle
      const STEP = 0.35;

      let lastRoom = -1;
      // Circular folded-space ring mode: the inchworm inches endlessly round the 6 year wedges
      if (o.ring) {
        const { cx, cz, r, sectorAngles } = o.ring;
        const sectorSpan = Math.PI / 4; // 45° per wedge
        const totalArc = sectorAngles.length * sectorSpan; // 6 * 45° = 270° of real space folded into a continuous loop
        const ringLen = totalArc * r;
        // where its tail's planted, in metres round the ring
        let anchor = rnd() * ringLen;
        let c = rnd();
        // walk the wedges in the order they sit round the Rotunda, so it crawls straight through each side
        // door into the room next door; the only jumps are the two folds, through the static, like you
        const order = sectorAngles.map((_, i) => i).sort((a, b) => sectorAngles[a] - sectorAngles[b]);
        const roomAt = (sArc: number) => order[Math.floor((((sArc % totalArc) + totalArc) % totalArc) / sectorSpan) % order.length];
        const arcToWorld = (sArc: number): [number, number] => {
          const wrapped = ((sArc % totalArc) + totalArc) % totalArc;
          const k = Math.floor(wrapped / sectorSpan) % order.length;
          const local = wrapped - k * sectorSpan - sectorSpan / 2;
          const theta = sectorAngles[order[k]] + local;
          return [cx + Math.sin(theta) * r, cz + Math.cos(theta) * r];
        };
        const placeRing = (tNow: number) => {
          const s = (1 - Math.cos(c * Math.PI * 2)) / 2;
          const tail = c < 0.5 ? anchor + L * STEP * s : anchor + L * STEP;
          const headP = c < 0.5 ? anchor + L : tail + L * (1 - STEP * s);
          const total = centreLine(headP, tail);
          // stretching out: the head lifts and feels for the next step
          const reach = c > 0.5 ? Math.sin(Math.PI * (c - 0.5) * 2) : 0;
          feelers.rotation.x = Math.sin(tNow * 5) * 0.14;
          feelers.rotation.z = Math.sin(c * Math.PI * 6) * reach * 0.25;
          let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
          parts.forEach((p, i) => {
            const [g, y] = onCurve(i, total);
            const [wx, wz] = arcToWorld(g / r);
            const k = o.squeeze?.(wx, wz) ?? 0;
            const ks = k * k * (3 - 2 * k);
            p.m.scale.setScalar(1 - 0.65 * ks);
            // through a secret door it flattens out and threads the hole
            const lift = (y + (i === 0 ? reach * 0.12 : 0)) * (1 - ks);
            p.m.position.set(wx, (p.r + lift) * (1 - k) + (o.squeezeY ?? p.r) * k, wz);
            // mid-fold the body is in two places: the footprint keeps to the head's side
            if (i > 0 && Math.hypot(wx - parts[0].m.position.x, wz - parts[0].m.position.z) > L + 1) return;
            const ext = Math.max(p.r, p.len / 2);
            x0 = Math.min(x0, wx - ext);
            x1 = Math.max(x1, wx + ext);
            z0 = Math.min(z0, wz - ext);
            z1 = Math.max(z1, wz + ext);
          });
          orient();
          foot[0] = x0 - 0.08;
          foot[1] = x1 + 0.08;
          foot[2] = z0 - 0.08;
          foot[3] = z1 + 0.08;
          const sIdx = roomAt(headP / r);
          if (sIdx !== lastRoom) {
            lastRoom = sIdx;
            const f = o.fade(sIdx);
            parts.forEach((p) => p.mat.color.setHex(o.dusty(p.color, Math.min(0.75, f * 0.2 + p.sealed * 0.6))));
          }
        };
        placeRing(0);
        ticks.push((dt, tNow) => {
          c += dt * 0.42;
          if (c >= 1) {
            c -= 1;
            anchor = (anchor + L * STEP) % ringLen;
          }
          placeRing(tNow);
        });
      } else {
      // down the lane of doorways instead: p runs along the lane, 0 at the front
      const span = o.lane.z0 - o.lane.z1;
      let dir = rnd() < 0.5 ? 1 : -1; // 1: deeper
      // somewhere in the first room or so, so you run into it, but not on top of you at the door
      const room0 = Math.min(span - L * (1 + STEP), o.roomDepth * 1.4);
      const clear = Math.min(2, Math.max(0, room0 - L));
      let anchor = clear + rnd() * Math.max(0, room0 - L - clear);
      if (dir < 0) anchor += L; // facing the front: the tail's the deeper end
      let c = rnd();
      let turn = -1; // seconds into turning round, or -1
      const pts = parts.map(() => new THREE.Vector3());
      const place = () => {
        const s = (1 - Math.cos(c * Math.PI * 2)) / 2;
        const tail = c < 0.5 ? anchor + dir * L * STEP * s : anchor + dir * L * STEP;
        const headP = c < 0.5 ? anchor + dir * L : tail + dir * L * (1 - STEP * s);
        const total = centreLine(headP, tail);
        parts.forEach((p, i) => {
          const [g, y] = onCurve(i, total);
          pts[i].set(0, p.r + y, g);
        });
        // stretching out: the head lifts and feels for the next step
        const reach = c > 0.5 ? Math.sin(Math.PI * (c - 0.5) * 2) : 0;
        pts[0].y += reach * 0.12;
        pts[0].z += dir * reach * 0.03;
        feelers.rotation.z = Math.sin(c * Math.PI * 6) * reach * 0.25;
        // turning round: rear up, then swing round about the middle (head out into the room), then down
        if (turn >= 0) {
          const rear = turn < 0.7 ? turn / 0.7 : turn < 1.5 ? 1 : Math.max(0, 1 - (turn - 1.5) / 0.7);
          const m = Math.min(1, Math.max(0, (turn - 0.7) / 0.8));
          const th = -dir * Math.PI * (m * m * (3 - 2 * m));
          const mid = anchor + (dir * L) / 2;
          pts.forEach((v, i) => {
            const u = i / Math.max(1, pts.length - 1);
            v.y += rear * (1 - u) * (1 - u) * 0.42;
            const rel = v.z - mid;
            v.x = rel * Math.sin(th);
            v.z = mid + rel * Math.cos(th);
          });
        }
        // lane coordinates to the room: p runs deeper (-z) from the lane's front
        let x0 = Infinity;
        let x1 = -Infinity;
        let z0 = Infinity;
        let z1 = -Infinity;
        parts.forEach((p, i) => {
          const wx = o.lane.x - pts[i].x;
          const wz = o.lane.z0 - pts[i].z;
          p.m.position.set(wx, pts[i].y, wz);
          const ext = Math.max(p.r, p.len / 2);
          x0 = Math.min(x0, wx - ext);
          x1 = Math.max(x1, wx + ext);
          z0 = Math.min(z0, wz - ext);
          z1 = Math.max(z1, wz + ext);
        });
        orient();
        foot[0] = x0 - 0.1;
        foot[1] = x1 + 0.1;
        foot[2] = z0 - 0.1;
        foot[3] = z1 + 0.1;
        // dustier the deeper it goes, on top of each genre's own sealed dust
        const room = Math.max(0, Math.min(N - 1, Math.floor((zOff - (z0 + z1) / 2) / o.roomDepth)));
        if (room !== lastRoom) {
          lastRoom = room;
          const f = o.fade(room);
          parts.forEach((p) => p.mat.color.setHex(o.dusty(p.color, Math.min(0.75, f * 0.2 + p.sealed * 0.6))));
        }
      };
      place();
      ticks.push((dt) => {
        if (turn >= 0) {
          turn += dt;
          if (turn >= 2.2) {
            // facing the other way now: the old head end is the tail
            anchor += dir * L;
            dir = -dir;
            turn = -1;
            c = 0;
          }
        } else {
          c += dt * 0.32;
          if (c >= 1) {
            c -= 1;
            anchor += dir * L * STEP;
            const headNext = anchor + dir * L * (1 + STEP);
            // the end of the line (the front door, or the back room): rear up and turn round
            if (headNext > span || headNext < 0) {
              turn = 0;
              c = 0;
            }
          }
        }
        place();
      });
      }
    }
  }

  // ---- MADAME POUSSIÈRE: fortune teller cabinet (permanently stationed in the Liminal Lobby when provided)
  {
    const dna = buildMembership(o.inventory, {}).dna;
    const fp = o.fortunePlacement;
    const room = fp ? fp.parent : rooms[fortuneRoom];
    const holder = new THREE.Group();
    holder.position.set(fp ? fp.x : 3.95, 0, fp ? fp.z : fortuneZ);
    holder.rotation.y = fp ? fp.ry : -Math.PI / 2;
    room.add(holder);
    if (fp) o.obstacles.push(fp.blockRect);
    else block(fortuneRoom, [3.4, 4.5, fortuneZ - 0.55, fortuneZ + 0.55]);
    const standIn = new THREE.Group();
    holder.add(standIn);
    const wood = lam(0x6a1f2a);
    mesh(new THREE.BoxGeometry(0.78, 1.0, 0.6), wood, standIn, 0, 0.5, 0);
    mesh(new THREE.BoxGeometry(0.78, 0.9, 0.6), lam(0x2a1630, { transparent: true, opacity: 0.55 }), standIn, 0, 1.45, 0);
    mesh(new THREE.BoxGeometry(0.84, 0.12, 0.66), wood, standIn, 0, 1.96, 0);
    mesh(new THREE.BoxGeometry(0.84, 0.06, 0.66), lam(0xc9a24a), standIn, 0, 1.0, 0);
    // the reader inside: a hooded bust, no face to speak of
    mesh(new THREE.BoxGeometry(0.34, 0.3, 0.2), lam(0x3a2a5a), standIn, 0, 1.2, -0.08);
    mesh(new THREE.IcosahedronGeometry(0.11, 1), lam(0x3a2a5a), standIn, 0, 1.45, -0.08);
    const ball = mesh(new THREE.IcosahedronGeometry(0.075, 2), new THREE.MeshBasicMaterial({ color: 0x3a6a5a }), holder, 0, 1.14, 0.16);
    // Sam's cabinet has its own reader and crystal ball; ours is only the stand-in's
    model('fortuneteller', holder, standIn, 1.95, 0, () => (ball.visible = false));
    // Always-on mystic glow inside the glass cabinet so you can spot Madame Poussière through the haze
    const glow = new THREE.PointLight(0xa3f7bf, 0.75, 2.8);
    glow.position.set(0, 1.25, 0.32);
    holder.add(glow);
    // marquee: MADAME POUSSIÈRE in gold on deep carnival burgundy
    const marquee = mesh(
      new THREE.PlaneGeometry(0.76, 0.12),
      new THREE.MeshBasicMaterial({
        map: canvasTexture(176, 28, (g, w, h) => {
          px(g, '#4a111c', 0, 0, w, h);
          px(g, '#ffd866', 2, 2, w - 4, h - 4);
          px(g, '#4a111c', 4, 4, w - 8, h - 8);
          g.fillStyle = '#ffd866';
          g.font = 'bold 12px monospace';
          g.textAlign = 'center';
          g.fillText('MADAME POUSSIÈRE', w / 2, 18);
        }),
      }),
      holder,
      0,
      2.1,
      0.2,
    );
    void marquee;
    mesh(new THREE.BoxGeometry(0.8, 0.15, 0.04), lam(0x1b1c22), holder, 0, 2.1, 0.17);
    // her front panel is the cabinet model's own (Sam: no plate; the trait dials moved to Bob's member file)
    // the card it prints, in the slot: portrait, like the fortune card it opens into (a little copy of its front).
    // It comes out of the cabinet's left slot (the coin slot is the one on the right), measured from
    // fortuneteller.glb at this height: slot 0.23 m left of centre, its lower lip 0.59 m up, the base's front at z 0.5
    const CARD_SLOT = { x: -0.23, top: 0.59, z: 0.512 };
    const card = mesh(
      new THREE.PlaneGeometry(0.1, 0.16),
      lam(0xffffff, {
        map: canvasTexture(50, 80, (g, w, h) => {
          px(g, '#f2eedd', 0, 0, w, h);
          // the fortune card's black rules, top and bottom, and a thin frame
          px(g, '#1b1c17', 2, 2, w - 4, 2);
          px(g, '#1b1c17', 2, h - 4, w - 4, 2);
          px(g, '#1b1c17', 2, 2, 1, h - 4);
          px(g, '#1b1c17', w - 3, 2, 1, h - 4);
          g.fillStyle = '#1b1c17';
          g.textAlign = 'center';
          g.font = 'bold 5px serif';
          g.fillText('MADAME', w / 2, 11);
          g.font = 'bold 6px serif';
          g.fillText('POUSSIÈRE', w / 2, 18);
          // a little medallion where the card's zodiac ring sits
          g.strokeStyle = '#1b1c17';
          g.lineWidth = 1;
          g.beginPath();
          g.arc(w / 2, 32, 9, 0, Math.PI * 2);
          g.stroke();
          g.beginPath();
          g.arc(w / 2, 32, 5.5, 0, Math.PI * 2);
          g.stroke();
          px(g, '#1b1c17', w / 2 - 1, 31, 2, 2);
          g.font = 'bold 5px monospace';
          g.fillText('YOU ARE', w / 2, 49);
          dna.archetype.toUpperCase().split(' ').reduce<string[]>((ls, wd) => {
            const last = ls[ls.length - 1];
            if (last && (last + ' ' + wd).length <= 9) ls[ls.length - 1] = last + ' ' + wd;
            else ls.push(wd);
            return ls;
          }, []).slice(0, 3).forEach((l, i) => g.fillText(l, w / 2, 57 + i * 6));
        }),
      }),
      holder,
      CARD_SLOT.x,
      CARD_SLOT.top - 0.08,
      CARD_SLOT.z,
    );
    card.visible = false;
    const cardHome = card.position.clone();
    const cardMap = (card.material as THREE.MeshLambertMaterial).map!;
    /** How far out of the slot the card is (0..1): it feeds down, bottom edge first, its top kept in the slot. */
    const feed = (p: number) => {
      card.scale.y = Math.max(0.001, p);
      card.rotation.x = 0;
      card.position.set(cardHome.x, CARD_SLOT.top - 0.08 * p, cardHome.z);
      cardMap.repeat.y = p;
    };
    // marquee bulbs: a ring of little lamps round the sign that chase while she reads
    const bulbs: THREE.Mesh[] = [];
    const bulbOn = 0xfff1b8;
    const bulbOff = 0x6b4a2a;
    for (let i = 0; i < 18; i++) {
      const f = i / 18;
      // round the 0.8 x 0.15 sign: top edge, right end, bottom edge, left end
      const per = 2 * (0.8 + 0.15);
      let d = f * per;
      let bx = 0;
      let by = 0;
      if (d < 0.8) [bx, by] = [-0.4 + d, 0.085];
      else if ((d -= 0.8) < 0.15) [bx, by] = [0.42, 0.075 - d];
      else if ((d -= 0.15) < 0.8) [bx, by] = [0.4 - d, -0.085];
      else [bx, by] = [-0.42, -0.075 + (d - 0.8)];
      bulbs.push(mesh(new THREE.BoxGeometry(0.022, 0.022, 0.02), new THREE.MeshBasicMaterial({ color: bulbOff }), holder, bx, 2.1 + by, 0.2));
    }
    // her speech: in the HUD's bubble, bottom left, with her portrait (like SAM), where it can't be lost behind
    // the cabinet or the camera
    const speak = (line: string) => {
      speakHud([line], 'madame');
      sfx.whirr();
    };
    const sealed = o.inventory.counted.filter((i) => !i.played).length;
    const pickLine = (ls: string[]) => ls[Math.floor(Math.random() * ls.length)];
    // the reading: coin, lights, two lines from her, the card prints, then it's yours to pull
    type Phase = 'idle' | 'reading' | 'ready';
    let phase: Phase = 'idle';
    let spin = 0; // seconds since the coin
    let said = 0;
    let held = false; // she has the camera
    let script: Array<[number, string]> = [];
    const pace = o.reduce ? 0.45 : 1; // reduced motion: the same reading, quicker
    ticks.push((dt, t) => {
      if (phase === 'idle') {
        // Gentle idle mystic pulse so Madame Poussière beckons through the dusty rooms
        glow.intensity = 0.65 + Math.sin(t * 2.1) * 0.2;
        bulbs.forEach((b, i) => (b.material as THREE.MeshBasicMaterial).color.setHex(Math.sin(t * 1.3 + i * 0.7) > 0.6 ? bulbOn : bulbOff));
        return;
      }
      spin += dt / pace;
      // chase the bulbs (fast while reading, a slow beckon once the card's out)
      const step = Math.floor(t * (phase === 'reading' ? 14 : 4));
      bulbs.forEach((b, i) => (b.material as THREE.MeshBasicMaterial).color.setHex((i + step) % 3 === 0 ? bulbOn : bulbOff));
      if (phase === 'reading') {
        glow.intensity = Math.min(2.4, 0.8 + spin * 0.6) * (1 + Math.sin(spin * 9) * 0.15);
        (ball.material as THREE.MeshBasicMaterial).color.setHex(spin > 0.4 ? 0xa3f7bf : 0x3a6a5a);
        while (said < script.length && spin >= script[said][0]) speak(script[said++][1]);
        // the card prints out of the slot
        if (spin > 4.2) {
          if (!card.visible) {
            card.visible = true;
            sfx.printer(6);
          }
          feed(Math.min(1, (spin - 4.2) / 1.1));
        }
        if (spin > 5.4) {
          phase = 'ready';
          speak(pickLine(['Take your card, dear.', 'Your card. Take it before it takes you.', 'Pull it. Gently. It bruises.']));
        }
      } else {
        // ready: the card hangs out of the slot, swaying a little, until you pull it
        card.rotation.x = Math.sin(t * 2.5) * 0.06;
        glow.intensity = 1.2 + Math.sin(t * 3) * 0.3;
      }
    });
    const coin: Toy = {
      obj: holder,
      hit: { kind: 'fortune' },
      act: () => {
        if (phase === 'reading') return 'busy';
        if (phase === 'ready') {
          // pulled: the card comes off in your hand and the cabinet settles
          phase = 'idle';
          held = false;
          card.visible = false;
          glow.intensity = 0.65;
          (ball.material as THREE.MeshBasicMaterial).color.setHex(0x3a6a5a);
          sfx.rustle();
          return 'pull';
        }
        phase = 'reading';
        spin = 0;
        said = 0;
        held = true;
        card.visible = false;
        script = [
          [0.7, pickLine(['Ahh. A seeker.', 'A quarter. How generous.', 'You again. The spirits remember.'])],
          [2.5, sealed ? pickLine([`${sealed} sealed boxes. The dust is thick tonight.`, `I see ${sealed} games... still in their plastic.`, `${sealed} unopened. The spirits are not angry. Just tired.`]) : 'Nothing sealed? The spirits are... confused.'],
        ];
        sfx.tick(0.6);
        window.setTimeout(() => sfx.flicker(), 180);
        return 'coin';
      },
      // framed from a step further back, so her words sit clear of the screen's top bar and the dials and card
      // slot clear of the bottom one, on a narrow window too
      focus: () => (held ? { eye: holder.localToWorld(new THREE.Vector3(0, 1.35, 2.05)), look: holder.localToWorld(new THREE.Vector3(0, 1.2, 0.1)) } : null),
      release: () => {
        held = false;
      },
    };
    toys.push(coin);
  }

  let extraDepth = 0;
  const dome = new THREE.Group();
  if (!o.noPlanetarium) {
    // ---- the planetarium: past the last year, a short dark passage into a round room under a dome.
    // The dome is your library as a night sky (the Genre Galaxy: a star per game, a constellation per
    // genre, played games bright by hours), the coin-op viewer stands in the middle for a closer look,
    // and the door on the far side says EXIT. It lets you out at the front of the store.
    const PR = 4.2; // the room's radius
    const WALL_H = 2.2;
    const PASSAGE = 0.9;
    const backZ = o.planetariumAt ? o.planetariumAt.backZ : zOff - N * o.roomDepth; // the last room's far wall
    const doorX = o.planetariumAt ? o.planetariumAt.doorX : o.lane.x;
    const edgeAt = Math.sqrt(PR * PR - doorX * doorX); // how far the circle's edge is from its centre, in line with the doorway
    const centre = new THREE.Vector3(0, 0, backZ - PASSAGE - edgeAt);
    extraDepth = PASSAGE + edgeAt + PR + 0.1;
    rooms[0].parent!.add(dome);
    const dark = (c: number) => new THREE.MeshBasicMaterial({ color: c, fog: false });
    {
      // the passage: dark walls and ceiling, a floor that carries on
      const pz = backZ - PASSAGE / 2;
      const floorP = mesh(new THREE.PlaneGeometry(1.3, PASSAGE + 0.4), dark(0x15142a), dome, doorX, 0.002, pz - 0.2);
      floorP.rotation.x = -Math.PI / 2;
      [-1, 1].forEach((sd) => {
        const w = mesh(new THREE.PlaneGeometry(PASSAGE + 0.3, 2.1), dark(0x1b1a33), dome, doorX + sd * 0.65, 1.05, pz - 0.15);
        w.rotation.y = -sd * Math.PI / 2;
        o.obstacles.push([doorX + sd * 0.65 - (sd > 0 ? 0 : 0.3), doorX + sd * 0.65 + (sd > 0 ? 0.3 : 0), backZ - PASSAGE - 0.3, backZ]);
      });
      const ceilP = mesh(new THREE.PlaneGeometry(1.3, PASSAGE + 0.3), dark(0x0e0d1e), dome, doorX, 2.1, pz - 0.15);
      ceilP.rotation.x = Math.PI / 2;
      // the last room's far wall is solid either side of the doorway
      o.obstacles.push([-5, doorX - 0.6, backZ - 0.06, backZ + 0.06], [doorX + 0.6, 5, backZ - 0.06, backZ + 0.06]);

      // the round room: a carpeted floor, a low wall with the store's pink stripe, then the dome
      const floor = mesh(new THREE.CircleGeometry(PR, 40), dark(0x1d1a36), dome, centre.x, 0.003, centre.z);
      floor.rotation.x = -Math.PI / 2;
      const gapAt = Math.atan2(doorX, edgeAt);
      const gapHalf = Math.asin(0.68 / PR);
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR, WALL_H, 48, 1, true, gapAt + gapHalf, Math.PI * 2 - gapHalf * 2), new THREE.MeshBasicMaterial({ color: 0x232042, side: THREE.BackSide, fog: false }));
      wall.position.set(centre.x, WALL_H / 2, centre.z);
      dome.add(wall);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(PR - 0.01, PR - 0.01, 0.06, 48, 1, true, gapAt + gapHalf, Math.PI * 2 - gapHalf * 2), new THREE.MeshBasicMaterial({ color: 0x7a2a8a, side: THREE.BackSide, fog: false }));
      stripe.position.set(centre.x, 0.95, centre.z);
      dome.add(stripe);
      // above the passage's mouth, the wall carries on (a lintel)
      const lintel = mesh(new THREE.PlaneGeometry(1.36, WALL_H - 2.1), dark(0x232042), dome, doorX, 2.15, backZ - PASSAGE);
      lintel.rotation.y = Math.PI;
      // the curve, as walls you can't walk through
      for (let i = 0; i < 40; i++) {
        const t = (i / 40) * Math.PI * 2;
        if (Math.abs(Math.atan2(Math.sin(t - gapAt), Math.cos(t - gapAt))) < gapHalf + 0.05) continue;
        const x = centre.x + Math.sin(t) * (PR + 0.25);
        const z = centre.z + Math.cos(t) * (PR + 0.25);
        o.obstacles.push([x - 0.45, x + 0.45, z - 0.45, z + 0.45]);
      }

      // the sky: the galaxy, mapped onto the dome from the zenith out
      const sky = galaxy(o.inventory);
      const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
      const W = 1024;
      const H = 256;
      const skyTex = canvasTexture(W, H, (g, w, h) => {
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#070612');
        grad.addColorStop(1, '#1a1636');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) px(g, rnd() > 0.85 ? '#5a5a8a' : '#2e2c52', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
        const maxR = Math.max(0.01, ...sky.stars.map((st) => Math.hypot(st.x, st.y)));
        const at = (x: number, y: number) => {
          const r = Math.hypot(x, y) / maxR; // 0 zenith .. 1 near the horizon
          const th = (Math.atan2(y, x) / (Math.PI * 2) + 1) % 1;
          return [th * w, (0.08 + r * 0.8) * h] as const;
        };
        sky.constellations.forEach((cn) => {
          const mine = sky.stars.filter((st) => st.item.genre === cn.genre).sort((a, b) => b.bright - a.bright).slice(0, 6);
          g.strokeStyle = hex(cn.color) + '66';
          g.lineWidth = 1;
          g.beginPath();
          mine.forEach((st, i) => {
            const [x, y] = at(st.x, st.y);
            if (i) g.lineTo(x, y);
            else g.moveTo(x, y);
          });
          g.stroke();
          const [lx, ly] = at(cn.x, cn.y);
          g.fillStyle = hex(cn.color);
          g.font = 'bold 9px monospace';
          g.textAlign = 'center';
          g.fillText(cn.genre.toUpperCase(), lx, Math.max(10, ly - 10));
        });
        sky.stars.forEach((st) => {
          const [x, y] = at(st.x, st.y);
          const r = 1 + Math.round(st.bright * 3);
          g.globalAlpha = 0.35 + st.bright * 0.65;
          g.fillStyle = hex(st.color);
          g.fillRect(Math.round(x - r / 2), Math.round(y - r / 2), r, r);
          if (st.bright > 0.6) {
            g.globalAlpha = 0.25;
            g.fillRect(Math.round(x - r), Math.round(y - r), r * 2, r * 2);
          }
        });
        g.globalAlpha = 1;
      });
      // seen from inside, so mirrored, or the writing reads backwards
      skyTex.wrapS = THREE.RepeatWrapping;
      skyTex.repeat.x = -1;
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(PR, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }));
      sphere.scale.y = 0.55;
      sphere.position.set(centre.x, WALL_H, centre.z);
      dome.add(sphere);
      toys.push({ obj: sphere, hit: { kind: 'note', label: 'The dome', lines: [faint("That's your library up there."), faint(`${sky.stars.length} stars. The bright ones you've played.`)] } });

      // the viewer, in the middle, aimed at the far side of the sky
      const holder = new THREE.Group();
      holder.position.set(centre.x + 0.6, 0, centre.z + 0.4);
      holder.rotation.y = Math.PI;
      dome.add(holder);
      o.obstacles.push([holder.position.x - 0.32, holder.position.x + 0.32, holder.position.z - 0.32, holder.position.z + 0.32]);
      const standIn = new THREE.Group();
      holder.add(standIn);
      const steel = lam(0x5a6a7a);
      mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.06, 10), steel, standIn, 0, 0.03, 0);
      mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.05, 8), steel, standIn, 0, 0.55, 0);
      const headG = new THREE.Group();
      headG.position.set(0, 1.18, 0);
      headG.rotation.x = 0.18;
      standIn.add(headG);
      mesh(new THREE.BoxGeometry(0.36, 0.2, 0.3), lam(0x7ab8ff), headG);
      mesh(new THREE.BoxGeometry(0.12, 0.14, 0.08), lam(0xffd866), standIn, 0, 0.9, -0.06);
      model('towerviewer', holder, standIn, 1.45, Math.PI); // its eyepieces are its front: toward you
      // a little light on it, or it's a silhouette
      const spot = new THREE.PointLight(0xc8c8ff, 2.2, 3.2);
      spot.position.set(holder.position.x, 2.4, holder.position.z + 0.6);
      dome.add(spot);
      toys.push({ obj: holder, hit: { kind: 'telescope' } });

      // EXIT, on the far side: a fire door in the curve. Click it or walk into it.
      const exitAt = gapAt + Math.PI;
      const ex = centre.x + Math.sin(exitAt) * (PR - 0.04);
      const ez = centre.z + Math.cos(exitAt) * (PR - 0.04);
      const door = new THREE.Group();
      door.position.set(ex, 0, ez);
      door.rotation.y = exitAt + Math.PI; // facing the middle
      dome.add(door);
      const doorStand = new THREE.Group();
      door.add(doorStand);
      mesh(new THREE.BoxGeometry(1.0, 2.1, 0.06), new THREE.MeshBasicMaterial({ color: 0x4a5060, fog: false }), doorStand, 0, 1.05, 0);
      mesh(new THREE.BoxGeometry(0.8, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: 0xb9bfc7, fog: false }), doorStand, 0, 1.0, 0.06);
      mesh(new THREE.BoxGeometry(1.16, 2.2, 0.04), new THREE.MeshBasicMaterial({ color: 0x14132a, fog: false }), door, 0, 1.1, -0.03);
      model('door-emergency', door, doorStand, 2.1);
      const doorLight = new THREE.PointLight(0x46ff8a, 1.2, 2.6);
      doorLight.position.set(0, 2.2, 0.5);
      door.add(doorLight);
      const sign = mesh(
        new THREE.PlaneGeometry(0.5, 0.18),
        new THREE.MeshBasicMaterial({
          fog: false,
          map: canvasTexture(64, 22, (g, w, h) => {
            px(g, '#0b1b0e', 0, 0, w, h);
            g.fillStyle = '#46ff8a';
            g.font = 'bold 14px monospace';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText('EXIT', w / 2, h / 2 + 1);
          }),
        }),
        door,
        0,
        2.3,
        0.04,
      );
      toys.push({ obj: door, hit: { kind: 'front-exit' } });
      toys.push({ obj: sign, hit: { kind: 'front-exit' } });
      exitPoint.set(ex, ez);
    }
  }

  return {
    toys,
    /** Is any part of the inchworm within d of (x, z)? (World x, z.) */
    wormNear(x: number, z: number, d: number) {
      return wormParts.some((m) => Math.hypot(m.position.x - x, m.position.z - z) < d);
    },
    /** How far past the last room's far wall the planetarium reaches. */
    extraDepth,
    /** The planetarium's EXIT, on the floor: walk into it and you're out front. */
    exitPoint,
    /** Only drawn from the last room or the planetarium (it'd show down the line of doorways). */
    focus(room: number) {
      dome.visible = room >= N - 1;
    },
    update(dt: number, t: number) {
      ticks.forEach((f) => f(dt, t));
    },
    dispose() {
      alive = false;
    },
  };
}
