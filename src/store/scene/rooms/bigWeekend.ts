import * as THREE from 'three';
import type { StoreItem } from '../../data/inventory';
import { type CrowdCounts, libraryCounts } from '../../data/libraryCounts';
import type { Readable } from '../../engine/readable';
import { sfx } from '../../engine/sfx';
import { pedestalPick, WHY_ROOMS } from '../../lib/backlogRooms';
import type { DriveFrame } from '../greatLibrary';
import { CAMP_HEX as C, CAMPSITE, canvasWeaveTex, seeded, TREELINE, clearingTex, drawSummitSign, GROUND_TILE, groundTex, type SummitSign, trailMapTex } from '../campArt';
import { CAMP_LOOK, groundPainting } from '../campForest';
import { buildCampScenery } from './campScenery';
import type { RoomKit } from './kit';

const EYE = 1.6;
const smooth = (k: number) => {
  const c = Math.max(0, Math.min(1, k));
  return c * c * (3 - 2 * c);
};
/** The side doors' place on the walls (backlog.ts's ring of doorways): keep trees and tents clear of them. */
const R_RING = 16.1;
const RING_DOOR_HALF = 0.92;
/** The trail up the big mountain's face: its switchbacks as (how far across the face, -1 to 1; height), foot to
 * summit. The face narrows as it climbs, so the turns come in. */
const TRAIL: Array<[number, number]> = [
  [-0.72, 0.12],
  [0.7, 0.8],
  [-0.66, 1.55],
  [0.62, 2.3],
  [-0.55, 3.05],
  [0.4, 3.75],
  [0, 4.5],
];
/** The ring of log seats round the fire: angles (0 is toward the mountain) and the radius. */
const LOG_RING = [0, 1.257, -1.257, 2.513, -2.513];
const LOG_R = 1.8;
/** How many games wait on the trail at once (the map pages through the rest). */
const ON_TRAIL = 60;

/**
 * Saving it for a big weekend: a campground at night under a mountain (Sam, 2026-12-09; canvas "Big weekend:
 * Campground and summit"). Tents round a campfire, pines along the walls, lanterns on posts, a picnic table and a
 * hammock; the back wall rises into a mountain with a switchback trail to a flag at the summit, every game waiting on
 * the trail under its own little light. Machine: ring the camp triangle; a hiker climbs, plants the flag, and the game
 * comes down a zipline in a backpack. Browse: the trail map, a pin per game. Readout: the game's signpost. Toys: roast
 * a marshmallow; lie in the hammock. The way in (a tent flap) and the side doors (an outhouse, a hollow stump) are
 * in backlog.ts.
 *
 * Sam's models (adventure-*.glb, 2026-12-09): the mountain (one relief on the back wall), campfire, tents, pines (from her tree collection), dead evergreens, lamp posts, picnic table,
 * log and hiking gear, each over a code stand-in. Her outhouse and hollow stump are the side doors (backlog.ts).
 */
export function buildBigWeekend(kit: RoomKit) {
  const { APOTHEM_OUT, L, SHOP_Z, WEDGE_H, add, addToy, beats, block, box, def, dress, gameBox, glow, group, halfAt, heroToys, items, pedGate, planeGeo, pool, ri, rnd, room, roomTicks, toWorld } = kit;
  const [FX, FZ] = CAMPSITE.fire;
  const [PX, PZ] = CAMPSITE.ped;
  const PEAK = CAMPSITE.peak;
  const wood = L(C.wood);
  const woodDark = L(C.woodDark);
  const gapA = (R_RING - RING_DOOR_HALF - 0.4) * Math.cos(Math.PI / 8);
  const gapB = (R_RING + RING_DOOR_HALF + 0.4) * Math.cos(Math.PI / 8);
  const nearDoor = (z: number) => z > gapA - 1.6 && z < gapB + 0.6;
  const flat = (geo: THREE.BufferGeometry) => {
    geo.rotateX(-Math.PI / 2);
    return geo;
  };

  // ---- the ground: grass and needles, a beaten clearing round the fire
  {
    const shape = new THREE.Shape();
    shape.moveTo(-halfAt(12), -12);
    shape.lineTo(halfAt(12), -12);
    shape.lineTo(halfAt(APOTHEM_OUT), -APOTHEM_OUT);
    shape.lineTo(-halfAt(APOTHEM_OUT), -APOTHEM_OUT);
    shape.closePath();
    const t = CAMP_LOOK ? groundPainting(CAMP_LOOK) : groundTex();
    if (!CAMP_LOOK) t.repeat.set(1 / GROUND_TILE, 1 / GROUND_TILE);
    add(flat(new THREE.ShapeGeometry(shape)), L(0xffffff, { map: t }), 0, 0, 0);
    if (!CAMP_LOOK) add(flat(planeGeo(6.4, 6.4)), new THREE.MeshLambertMaterial({ map: clearingTex(), transparent: true, depthWrite: false }), FX, 0.006, FZ + 0.4);
    // a worn path from the tent flap to the fire
    if (!CAMP_LOOK) add(flat(planeGeo(1.3, FZ - SHOP_Z - 1.6)), new THREE.MeshLambertMaterial({ color: 0x5e4c32, transparent: true, opacity: 0.6, depthWrite: false }), 0, 0.005, (SHOP_Z + FZ - 1.6) / 2 + 0.3);
  }

  // ---- the mountain: Sam's mountain (adventure-mountain) as a relief on the back wall (Sam, 2026-12-09: split in
  // half, a design on the wall). One mountain, its middle on the wall so only its front half is in the room, pressed
  // shallow and spread wide across the wall. A code peak stands in until the model loads.
  const mountain = new THREE.Group();
  mountain.position.set(0, 0, APOTHEM_OUT);
  room.add(mountain);
  /** Half its width along the wall, and how far its face stands out from the wall at the foot. */
  const MT_HALF = 6.2;
  const MT_DEPTH = 1.1;
  {
    const peakMesh = (r: number, h: number, depth: number, x: number, seed: number) => {
      const geo = new THREE.ConeGeometry(1, 1, 9, 5);
      const pos = geo.attributes.position;
      const colors: number[] = [];
      const rock = new THREE.Color(C.rock);
      const rockLight = new THREE.Color(C.rockLight);
      const snow = new THREE.Color(C.snow);
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) + 0.5;
        // a little jitter so it isn't a perfect cone, none at the tip or the base
        if (y > 0.02 && y < 0.98) {
          const k = Math.sin(i * 12.9898 + seed) * 43758.5453;
          const j = (k - Math.floor(k) - 0.5) * 0.18;
          pos.setX(i, pos.getX(i) * (1 + j));
          pos.setZ(i, pos.getZ(i) * (1 + j));
        }
        const c = y > 0.78 ? snow : (i + seed) % 3 ? rock : rockLight;
        colors.push(c.r, c.g, c.b);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const m = add(geo.toNonIndexed(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, color: 0x8a90a0 }), x, h / 2, 0, 0, mountain);
      m.scale.set(r, h, depth);
      return m;
    };
    const stand = peakMesh(MT_HALF, PEAK, MT_DEPTH, 0, 1);
    dress('adventure-mountain', mountain, [MT_HALF * 2, PEAK, MT_DEPTH * 2], [0, 0, 0], 0, [stand], {
      tint: 0xffffff,
      // moonlit: the night would make it a black shape otherwise
      onModel: (m) =>
        m.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mat = (mesh.material as THREE.MeshLambertMaterial).clone();
          mat.emissive?.setHex(0x2a3044);
          mesh.material = mat;
        }),
    });
    // the room can't walk into it: blocks along its foot
    for (let x = -MT_HALF; x <= MT_HALF; x += 0.8) {
      const d = MT_DEPTH * Math.sqrt(Math.max(0, 1 - (x / MT_HALF) ** 2));
      if (d > 0.15) block(x, APOTHEM_OUT - d / 2, 0.4, d / 2 + 0.1);
    }
  }
  /** Where the mountain's face is at (x, height): cast a ray at it from the room. */
  const ray = new THREE.Raycaster();
  const onFace = (x: number, y: number): THREE.Vector3 | null => {
    room.updateMatrixWorld(true);
    const from = room.localToWorld(new THREE.Vector3(x, y, SHOP_Z + 2));
    const to = room.localToWorld(new THREE.Vector3(x, y, APOTHEM_OUT + 1));
    ray.set(from, to.sub(from).normalize());
    const hit = ray.intersectObject(mountain, true).find((h) => h.object.visible);
    return hit ? room.worldToLocal(hit.point.clone()) : null;
  };
  // the trail: points every 0.2 m along the switchbacks
  const trailPts: THREE.Vector2[] = [];
  /** The big mountain's half-width at a height, roughly (the model's a cone, more or less). */
  const across = ([f, y]: [number, number]): [number, number] => [f * MT_HALF * (1 - y / PEAK), y];
  for (let i = 0; i < TRAIL.length - 1; i++) {
    const [x0, y0] = across(TRAIL[i]);
    const [x1, y1] = across(TRAIL[i + 1]);
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.2));
    for (let k = 0; k < n; k++) trailPts.push(new THREE.Vector2(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n));
  }
  trailPts.push(new THREE.Vector2(...across(TRAIL[TRAIL.length - 1])));
  const trailLen: number[] = [0];
  for (let i = 1; i < trailPts.length; i++) trailLen.push(trailLen[i - 1] + trailPts[i].distanceTo(trailPts[i - 1]));
  const TOTAL = trailLen[trailLen.length - 1];
  /** A point on the trail, `u` of the way up (0 foot, 1 summit), on the mountain's face. */
  let faceCache: Array<THREE.Vector3 | null> = [];
  const placeTrail = () => {
    faceCache = trailPts.map((p) => onFace(p.x, p.y));
  };
  const trailAt = (u: number) => {
    const d = Math.max(0, Math.min(1, u)) * TOTAL;
    let i = trailLen.findIndex((l) => l >= d);
    if (i <= 0) i = 1;
    const k = (d - trailLen[i - 1]) / Math.max(1e-6, trailLen[i] - trailLen[i - 1]);
    const a = faceCache[i - 1] ?? new THREE.Vector3(trailPts[i - 1].x, trailPts[i - 1].y, APOTHEM_OUT - 1);
    const b = faceCache[i] ?? new THREE.Vector3(trailPts[i].x, trailPts[i].y, APOTHEM_OUT - 1);
    return a.clone().lerp(b, k);
  };
  // the trail's path, drawn on the face as a dashed line of flat stones
  const trailStones = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.03, 0.1), L(0xd8c79a), trailPts.length);
  room.add(trailStones);
  // every game waits at a spot on the trail under a little lantern: the most recent near the foot, the one that's
  // waited longest near the summit
  const byWait = [...items].sort((a, b) => (a.dustScore ?? 0) - (b.dustScore ?? 0) || a.title.localeCompare(b.title));
  let page = 0;
  const pages = Math.max(1, Math.ceil(byWait.length / ON_TRAIL));
  const onPage = () => byWait.slice(page * ON_TRAIL, page * ON_TRAIL + ON_TRAIL);
  const lightOn = new THREE.MeshBasicMaterial({ color: 0xffd27a, fog: false });
  const lightFlash = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  const lightOff = new THREE.MeshBasicMaterial({ color: 0x8a7a5a });
  const lamps: THREE.Mesh[] = [];
  for (let i = 0; i < ON_TRAIL; i++) {
    const m = add(new THREE.BoxGeometry(0.13, 0.16, 0.13), lightOn, 0, -5, 0);
    m.visible = false;
    lamps.push(m);
  }
  const lampU = (k: number, n: number) => 0.04 + (k / Math.max(1, n - 1)) * 0.9;
  const layTrail = () => {
    placeTrail();
    const o = new THREE.Object3D();
    trailPts.forEach((_, i) => {
      const p = faceCache[i];
      if (!p) {
        o.position.set(0, -5, 0);
      } else {
        o.position.set(p.x, p.y + 0.02, p.z - 0.05);
        const q = trailPts[Math.min(i + 1, trailPts.length - 1)];
        o.rotation.set(0, 0, Math.atan2(q.y - trailPts[i].y, q.x - trailPts[i].x) * 0.3);
      }
      o.updateMatrix();
      trailStones.setMatrixAt(i, o.matrix);
    });
    trailStones.instanceMatrix.needsUpdate = true;
    const games = onPage();
    lamps.forEach((m, k) => {
      m.visible = k < games.length;
      if (!m.visible) return;
      const p = trailAt(lampU(k, games.length));
      m.position.set(p.x, p.y + 0.14, p.z - 0.12);
    });
    // the summit flag's pole
    const top = trailAt(1);
    flagPole.position.set(top.x, top.y, top.z - 0.1);
    zip.from.set(top.x + 0.35, top.y + 0.6, top.z - 0.2);
    layZip();
  };

  // ---- the summit: a flag on a pole (it goes up during a run); the zipline from it down to the pedestal
  const flagPole = new THREE.Group();
  flagPole.scale.setScalar(1.8);
  room.add(flagPole);
  box(0.03, 0.7, 0.03, L(0xf4efe2), 0, 0.35, 0, 0, flagPole);
  const flag = box(0.32, 0.2, 0.01, L(0xd62828), 0.17, 0.1, 0, 0, flagPole);
  let flagUp = 0;
  const zip = { from: new THREE.Vector3(0.2, PEAK + 0.3, APOTHEM_OUT - 1), to: new THREE.Vector3(PX + 0.1, 1.55, PZ) };
  const zipLine = box(1, 0.012, 0.012, L(0xc8c4b8), 0, 0, 0);
  const layZip = () => {
    const d = zip.to.clone().sub(zip.from);
    zipLine.scale.x = d.length();
    zipLine.position.copy(zip.from).addScaledVector(d, 0.5);
    zipLine.rotation.set(0, -Math.atan2(d.z, d.x), Math.atan2(d.y, Math.hypot(d.x, d.z)), 'YZX');
  };
  // the zipline's foot: a post by the pedestal
  box(0.08, 1.6, 0.08, wood, PX + 0.15, 0.8, PZ + 0.1);
  layTrail();
  // when Sam's mountain loads, lay the trail on it again
  let relaid = 0;

  // ---- the night: stars scattered over the ceiling and the sky above the painted trees, every one in its own place
  // and its own size and color, a few twinkling (Sam, 2026-12-09: more organic); a moon, fireflies, and a shooting
  // star during a run
  const twinkles: THREE.PointsMaterial[] = [];
  {
    const r = seeded(3);
    const MOON: [number, number] = [-5.0, 21.0];
    const classes = [
      { n: 520, size: 1.5, a: 0.75 },
      { n: 150, size: 2.5, a: 0.9 },
      { n: 24, size: 2.0, a: 1, twinkle: true },
      { n: 24, size: 2.0, a: 1, twinkle: true },
      { n: 24, size: 2.0, a: 1, twinkle: true },
      { n: 28, size: 3.5, a: 1 },
      // the Milky Way: a drift of faint little ones across the ceiling
      { n: 700, size: 1, a: 0.55, band: true },
    ];
    const tints = [new THREE.Color(0xffffff), new THREE.Color(0xfff1c8), new THREE.Color(0xd8e4ff), new THREE.Color(0xffe0b0)];
    /** A place for a star: most on the ceiling, the rest on the walls' strip of sky above the trees. */
    const spot = (): THREE.Vector3 | null => {
      const k = r();
      if (k < 0.72) {
        const z = SHOP_Z + 0.3 + r() * (APOTHEM_OUT - SHOP_Z - 0.4);
        const x = (r() * 2 - 1) * (halfAt(z) - 0.1);
        if (Math.hypot(x - MOON[0], z - MOON[1]) < 0.9) return null;
        return new THREE.Vector3(x, WEDGE_H - 0.04, z);
      }
      const y = TREELINE + 0.15 + r() * (WEDGE_H - TREELINE - 0.2);
      if (k < 0.9) {
        // a side wall
        const z = SHOP_Z + 0.3 + r() * (APOTHEM_OUT - SHOP_Z - 0.4);
        const sd = r() < 0.5 ? -1 : 1;
        return new THREE.Vector3(sd * (halfAt(z) - 0.04), y, z);
      }
      // the back wall, where the mountain isn't
      const x = (r() * 2 - 1) * (halfAt(APOTHEM_OUT) - 0.1);
      if (y < PEAK * (1 - Math.abs(x) / MT_HALF) + 0.35) return null;
      return new THREE.Vector3(x, y, APOTHEM_OUT - 0.04);
    };
    /** The Milky Way's line across the ceiling, and a place in its drift (thicker in the middle of the room). */
    const bandSpot = (): THREE.Vector3 | null => {
      const z = SHOP_Z + 0.3 + r() * (APOTHEM_OUT - SHOP_Z - 0.4);
      const mid = Math.sin(((z - SHOP_Z) / (APOTHEM_OUT - SHOP_Z)) * Math.PI);
      const x = -4 + (z - SHOP_Z) * 0.55 + (r() + r() + r() - 1.5) * (1.2 + 1.6 * mid);
      if (Math.abs(x) > halfAt(z) - 0.1 || Math.hypot(x - MOON[0], z - MOON[1]) < 0.9) return null;
      return new THREE.Vector3(x, WEDGE_H - 0.04, z);
    };
    classes.forEach((c) => {
      const pos: number[] = [];
      const col: number[] = [];
      while (pos.length < c.n * 3) {
        const p = 'band' in c ? bandSpot() : spot();
        if (!p) continue;
        pos.push(p.x, p.y, p.z);
        const t = tints[Math.floor(r() * r() * tints.length)];
        const b = 0.55 + r() * 0.45;
        col.push(t.r * b, t.g * b, t.b * b);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({ size: c.size, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: c.a, fog: false, depthWrite: false });
      room.add(new THREE.Points(geo, mat));
      if (c.twinkle) twinkles.push(mat);
    });

    // a crescent moon, cut as one shape so the sky behind shows through its hollow
    const crescent = new THREE.Shape();
    crescent.absarc(0, 0, 0.6, Math.PI * 0.2, Math.PI * 1.8, false);
    crescent.absarc(0.25, 0.08, 0.52, Math.PI * 1.62, Math.PI * 0.38, true);
    const moon = add(new THREE.ShapeGeometry(crescent, 24), new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false, side: THREE.DoubleSide }), -5.0, WEDGE_H - 0.02, 21.0);
    moon.rotation.x = Math.PI / 2;
  }
  const shooting = box(1.4, 0.02, 0.02, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, fog: false }), 0, -5, 0);
  const flies = new THREE.InstancedMesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), new THREE.MeshBasicMaterial({ color: 0xe8ff8a, fog: false }), 24);
  room.add(flies);
  const flySeeds = Array.from({ length: 24 }, (_, k) => ({ x: (rnd() - 0.5) * 10, y: 0.6 + rnd() * 1.6, z: 15 + rnd() * 7, p: rnd() * 6, s: 0.4 + rnd() * 0.5, k }));

  // ---- Sam's pines (cut from her tree collection, adventure-treecollection: twelve kinds, adventure-pine0..11) along
  // the walls, clear of the side doors; two on the right hold the hammock; small ones at the mountain's foot; a couple
  // of her dead evergreens among them. Stacked cones stand in till they load
  const pineM = [L(C.pine), L(C.pineLight), L(0x26452a)];
  const PINES = 12;
  const night = (glow: number) => (m: THREE.Object3D) =>
    m.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = (mesh.material as THREE.MeshLambertMaterial).clone();
      mat.emissive?.setHex(glow);
      mesh.material = mat;
    });
  let pineN = 0;
  let deadN = 0;
  const pine = (x: number, z: number, h: number, k: number, kind = k % PINES) => {
    pineN++;
    kit.propStart(`pine-${pineN}`, `pine ${pineN}`);
    const g = group(x, 0, z, rnd() * 3);
    const stand = [box(0.16, h * 0.35, 0.16, woodDark, 0, h * 0.17, 0, 0, g)];
    [0.25, 0.5, 0.72].forEach((t, i) => {
      const r = (1 - t) * h * 0.38 + 0.25;
      stand.push(add(new THREE.ConeGeometry(r, h * 0.42, 7), pineM[(i + k) % 3], 0, h * t + h * 0.1, 0, 0, g));
    });
    dress(`adventure-pine${kind}`, g, [h, h, h], [0, 0, 0], 0, stand, { uniform: true, tint: 0xffffff, onModel: night(0x0c1a10) });
    block(x, z, 0.3, 0.3);
    kit.propEnd();
    return g;
  };
  const deadTree = (x: number, z: number, h: number) => {
    deadN++;
    kit.propStart(`dead-tree-${deadN}`, `dead tree ${deadN}`);
    const g = group(x, 0, z, rnd() * 3);
    dress('adventure-deadevergreen', g, [h, h, h], [0, 0, 0], 0, [box(0.14, h, 0.14, woodDark, 0, h / 2, 0, 0, g)], { uniform: true, tint: 0xffffff, onModel: night(0x141008) });
    block(x, z, 0.2, 0.2);
    kit.propEnd();
  };
  // in clumps, not rows (Sam, 2026-12-09: more organic): a few by each wall, clear of the side doors and
  // the hammock (whose two pines are placed by hand)
  {
    const r = seeded(5);
    let k = 0;
    (
      [
        [-1, 17.7, 2],
        [-1, 21.2, 2],
        [-1, 24.4, 2],
        [1, 23.3, 2],
      ] as Array<[number, number, number]>
    ).forEach(([sd, zc, n]) => {
      for (let i = 0; i < n; i++) {
        const z = zc + (i - (n - 1) / 2) * (1.1 + r() * 0.6) + (r() - 0.5) * 0.4;
        if (nearDoor(z)) continue;
        // (the open ridge keeps one of each pair)
        if (CAMP_LOOK === 'c' && i) continue;
        pine(sd * (halfAt(z) - 0.8 - r() * 1.1), z, 3.2 + r() * 1.4, k++);
      }
    });
  }
  const HAM_A = new THREE.Vector3(6.3, 1.0, 18.3);
  const HAM_B = new THREE.Vector3(7.2, 1.0, 20.9);
  pine(HAM_A.x, HAM_A.z, 4.0, 1, 4);
  pine(HAM_B.x, HAM_B.z, 4.3, 2, 9);
  // small ones at the mountain's foot, and two dead evergreens
  (
    [
      [-7.6, 25.7, 1.6, 2],
      [-5.9, 26.0, 2.1, 6],
      [-4.9, 25.5, 1.3, 11],
      [5.4, 25.8, 1.8, 0],
      [7.3, 25.4, 2.3, 8],
    ] as Array<[number, number, number, number]>
  ).forEach(([x, z, h, kind], i) => pine(x, z, h, 20 + i, kind));
  deadTree(-(halfAt(19.6) - 0.9), 19.6, 4.3);
  deadTree(9.0, 24.3, 3.8);

  if (CAMP_LOOK) {
    const [tents, clear]: [Array<[number, number, number]>, Array<[number, number, number]>] = [
      [[4.2, 22.0, 1.3], [-4.6, 20.6, 1.3], [-2.4, 22.6, 1.3]],
      [[-4.4, 17.3, 1.1], [PX, PZ, 0.8], [-PX, PZ, 0.6], [-2.0, 14.5, 0.5], [-3.4, 15.2, 0.9], [0, 22.7, 0.6]],
    ];
    buildCampScenery(kit, CAMP_LOOK, nearDoor, (x, z) => ![...tents, ...clear].some(([a, b, q]) => Math.hypot(x - a, z - b) < q) && !(Math.abs(x) > halfAt(z) - 1.3 && z > gapA - 0.3 && z < gapB + 0.3));
  }

  // ---- tents, a picnic table with a lantern, lantern posts round the camp
  (
    [
      [4.2, 22.0, -0.5 + Math.PI, 1.45],
      [-4.6, 20.6, 0.6 + Math.PI, 1.4],
      [-2.4, 22.6, 0.2 + Math.PI, 1.3],
    ] as Array<[number, number, number, number]>
  ).forEach(([x, z, ry, h], i) => {
    kit.propStart(`tent-${i + 1}`, `tent ${i + 1}`);
    const g = group(x, 0, z, ry);
    const stand = add(new THREE.ConeGeometry(1.1, 1.4, 4), L(0xffffff, { map: canvasWeaveTex('#5a7a3a') }), 0, 0.7, 0, Math.PI / 4, g);
    stand.scale.set(1.2, 1, 1);
    // Sam's canvas tent, its door to the fire
    dress('adventure-tent', g, [2.3, h, 2.0], [0, 0, 0], 0, [stand], {
      uniform: true,
      tint: 0xffffff,
      // the night swallows them otherwise: a little of their own color back, as if the fire caught them
      onModel: (m) =>
        m.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mat = (mesh.material as THREE.MeshLambertMaterial).clone();
          mat.emissive?.setHex(0x3a4a22).multiplyScalar(0.5);
          mesh.material = mat;
        }),
    });
    block(x, z, 1.1, 1.0, ry);
    kit.propEnd();
  });
  kit.propStart('picnic-table', 'picnic table');
  {
    const g = group(-4.4, 0, 17.3, 0.35);
    const stand = [box(1.6, 0.06, 0.7, wood, 0, 0.74, 0, 0, g)];
    [-1, 1].forEach((s) => {
      stand.push(box(1.6, 0.05, 0.26, wood, 0, 0.44, s * 0.55, 0, g));
      const a = box(0.06, 0.74, 0.06, woodDark, -0.6, 0.37, s * 0.25, 0, g);
      const b = box(0.06, 0.74, 0.06, woodDark, 0.6, 0.37, s * 0.25, 0, g);
      a.rotation.x = b.rotation.x = s * 0.35;
      stand.push(a, b);
    });
    dress('adventure-picnictable', g, [1.9, 0.86, 1.7], [0, 0, 0], 0, stand, { uniform: true });
    box(0.16, 0.22, 0.16, glow(0xffd27a), 0.3, 0.88, 0, 0, g);
    box(0.2, 0.03, 0.2, L(0x2a2a2a), 0.3, 1.0, 0, 0, g);
    block(-4.4, 17.3, 0.85, 0.7, 0.35);
    pool(-4.4, 17.3, 2.0, 0xffd27a, 0.35);
  }
  kit.propEnd();
  (
    [
      [2.6, 15.6],
      [-2.7, 16.0],
      [3.3, 22.6],
      [-3.9, 23.0],
    ] as Array<[number, number]>
  ).forEach(([x, z], i) => {
    kit.propStart(`lamp-post-${i + 1}`, `lamp post ${i + 1}`);
    const stand = [box(0.08, 1.7, 0.08, woodDark, x, 0.85, z), box(0.4, 0.05, 0.05, woodDark, x + 0.18, 1.66, z), box(0.02, 0.12, 0.02, L(0x2a2a2a), x + 0.34, 1.58, z)];
    const lamp = box(0.16, 0.22, 0.16, glow(0xffd27a), x + 0.34, 1.42, z);
    // Sam's lamp post: its lantern hangs off the arm on the post's left, so turn it round to hang where ours does
    const g = group(x + 0.1, 0, z, Math.PI);
    dress('adventure-lightpost', g, [0.78, 2.0, 0.26], [0, 0, 0], 0, stand, {
      uniform: true,
      onModel: () => {
        lamp.scale.set(0.6, 0.55, 0.6);
        lamp.position.y = 1.5;
      },
    });
    block(x, z, 0.1, 0.1);
    pool(x + 0.34, z, 1.8, 0xffd27a, 0.3);
    kit.propEnd();
  });

  // ---- the campfire: a ring of stones, logs, flames that lick, sparks going up; the triangle on its tripod
  const flames: THREE.Mesh[] = [];
  const sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.022, 0.022, 0.022), new THREE.MeshBasicMaterial({ color: 0xffb04a, fog: false }), 18);
  room.add(sparks);
  const sparkSeeds = Array.from({ length: 18 }, () => ({ t: rnd() * 2, x: (rnd() - 0.5) * 0.3, z: (rnd() - 0.5) * 0.3, s: 0.8 + rnd() * 0.8 }));
  let flare = 0;
  const firePool = pool(FX, FZ, 3.2, 0xff8a2a, 0.55);
  /** The flames' height: smaller once Sam's campfire is in, peeking out of its own. */
  let flameK = 1;
  {
    const ring: THREE.Object3D[] = [];
    const stone = new THREE.DodecahedronGeometry(0.16, 0);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const m = add(stone, L(k % 2 ? 0x6b6458 : 0x8a8478), FX + Math.sin(a) * 0.72, 0.1, FZ + Math.cos(a) * 0.72);
      m.rotation.set(k, k * 2, 0);
      ring.push(m);
    }
    [0.2, 1.3, 2.4].forEach((a) => {
      const lg = add(new THREE.CylinderGeometry(0.07, 0.08, 0.9, 7), woodDark, FX, 0.12, FZ, 0);
      lg.rotation.set(Math.PI / 2 - 0.3, a, 0);
      ring.push(lg);
    });
    [
      [0, 0.5, 0.26, 0xff8a2a],
      [0.12, 0.38, 0.18, 0xffb04a],
      [-0.1, 0.34, 0.16, 0xffd27a],
    ].forEach(([dx, h, r, hex]) => flames.push(add(new THREE.ConeGeometry(r, h, 6), glow(hex), FX + dx, 0.2 + h / 2, FZ)));
    // Sam's campfire: stones, logs and its own flames; ours stay inside it, smaller, to keep it moving
    const fire = group(FX, 0, FZ, 0.4);
    dress('adventure-campfire', fire, [1.7, 1.2, 1.7], [0, 0, 0], 0, ring, {
      uniform: true,
      onModel: () => {
        flameK = 0.6;
        flames.forEach((f) => (f.position.y = 0.16 + (f.geometry as THREE.ConeGeometry).parameters.height * 0.3));
      },
    });
    block(FX, FZ, 0.85, 0.85);
    // a circle of logs to sit on round the fire (Sam, 2026-12-09): Sam's log five times, evenly round, the path in
    // between the front two; the triangle and the pedestal stand just outside
    LOG_RING.forEach((a, i) => {
      const x = FX + Math.sin(a) * LOG_R;
      const z = FZ + Math.cos(a) * LOG_R;
      const seatG = group(x, 0, z, a + (i % 2 ? 0.08 : -0.06));
      const seat = add(new THREE.CylinderGeometry(0.2, 0.2, 1.5, 8), wood, 0, 0.2, 0, 0, seatG);
      seat.rotation.z = Math.PI / 2;
      dress('adventure-log', seatG, [1.5, 0.4, 0.43], [0, 0, 0], i % 2 ? Math.PI : 0, [seat], { uniform: true });
      block(x, z, 0.75, 0.22, a);
    });
    // the trailhead: everybody's packs in a heap by the map
    const packs = group(-3.4, 0, 15.2, 0.7);
    const packStand = box(1.2, 0.6, 1.0, L(0x5a6a3a), 0, 0.3, 0, 0, packs);
    dress('adventure-hikinggear', packs, [1.3, 0.72, 1.4], [0, 0, 0], 0, [packStand], { uniform: true });
    block(-3.4, 15.2, 0.65, 0.6, 0.7);
  }
  // the camp triangle on its tripod: the machine
  const TRI: [number, number] = [-CAMPSITE.ped[0], CAMPSITE.ped[1]];
  const triangle = new THREE.Group();
  kit.propStart('triangle', 'the camp triangle');
  const tripod = group(TRI[0], 0, TRI[1], 0.3);
  {
    const g = tripod;
    // something solid to click: the triangle's mostly air
    box(0.55, 1.9, 0.55, new THREE.MeshBasicMaterial({ visible: false }), 0, 0.95, 0, 0, g);
    [0, 2.1, 4.2].forEach((a) => {
      const leg = box(0.05, 1.9, 0.05, woodDark, Math.sin(a) * 0.3, 0.9, Math.cos(a) * 0.3, 0, g);
      leg.rotation.set(Math.cos(a) * -0.16, 0, Math.sin(a) * 0.16);
    });
    triangle.position.set(0, 1.4, 0);
    g.add(triangle);
    box(0.01, 0.2, 0.01, L(0x8a8a8a), 0, 0.28, 0, 0, triangle);
    [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3].forEach((a) => {
      const bar = box(0.36, 0.025, 0.025, L(0xc0c4c8, { emissive: 0x1a1e24 }), Math.sin(a + Math.PI / 3) * 0.1, Math.cos(a + Math.PI / 3) * 0.1, 0, 0, triangle);
      bar.rotation.z = -a;
    });
    // its striker, hanging off the tripod
    box(0.012, 0.3, 0.012, L(0x8a8a8a), 0.2, 1.2, 0.1, 0, g);
    block(TRI[0], TRI[1], 0.35, 0.35);
  }
  kit.propEnd();

  // ---- the pedestal: in a big backpack by the fire. Its flap flips open when the game comes down
  const PACK_H = 1.0;
  const packFlap = new THREE.Group();
  {
    const g = group(PX, 0, PZ, 0);
    const green = L(0x3a6a3a);
    [-1, 1].forEach((s) => {
      box(0.74, PACK_H, 0.04, green, 0, PACK_H / 2, s * 0.3, 0, g);
      box(0.04, PACK_H, 0.6, green, s * 0.37, PACK_H / 2, 0, 0, g);
    });
    // pockets, straps, a bedroll tied on the side
    box(0.4, 0.3, 0.1, L(0x2f5a2e), 0, 0.35, -0.35, 0, g);
    [-0.2, 0.2].forEach((x) => box(0.06, 0.9, 0.04, L(0x2a2a2a), x, 0.55, 0.33, 0, g));
    const roll = add(new THREE.CylinderGeometry(0.14, 0.14, 0.7, 10), L(0xd62828), 0.5, 0.5, 0, 0, g);
    roll.rotation.x = Math.PI / 2;
    packFlap.position.set(0, PACK_H, 0.3);
    g.add(packFlap);
    box(0.78, 0.05, 0.64, L(0x2f5a2e), 0, 0, -0.32, 0, packFlap);
    block(PX, PZ, 0.42, 0.36);
  }
  let flapOpen = 0;
  let flapWant = 0;
  // the little hiker who does the climbing, and the backpack that rides the zipline
  const hiker = new THREE.Group();
  {
    box(0.1, 0.16, 0.08, L(0xe8742a), 0, 0.14, 0, 0, hiker);
    add(new THREE.SphereGeometry(0.05, 8, 6), L(0xf1c27d), 0, 0.27, 0, 0, hiker);
    box(0.08, 0.12, 0.05, L(0x3a6a3a), 0, 0.16, 0.06, 0, hiker);
    [-0.025, 0.025].forEach((x) => box(0.03, 0.08, 0.03, L(0x2e3a5a), x, 0.03, 0, 0, hiker));
  }
  // toy-sized, so you can follow him up from the fire
  hiker.scale.setScalar(2.2);
  room.add(hiker);
  const rider = box(0.18, 0.22, 0.12, L(0x3a6a3a), 0, -5, 0);

  // ---- the run: ring the triangle. The lights come on up the trail, the hiker climbs, the flag goes up, the
  // backpack rides the zipline down, a shooting star, and the game comes out of the backpack. Pick: unchanged
  // (the one that's waited longest).
  pedGate.on = true;
  const RUN = 9.4;
  const REVEAL = 8.6;
  let runT = -1;
  let given: StoreItem | undefined;
  const startRun = () => {
    if (runT >= 0) return;
    runT = 0;
    pedGate.sink?.();
    flapWant = 0;
    flagUp = 0;
    sfx.ding();
    window.setTimeout(() => sfx.ding(), 220);
    window.setTimeout(() => sfx.ding(), 440);
  };
  pedGate.start = startRun;
  heroToys.push({ obj: tripod, hit: { kind: 'note', label: 'Ring the triangle', lines: [] }, active: () => runT < 0, act: startRun });

  // ---- the board, on a log frame at the trail's foot: what the room is, and you against everyone
  const rows = kit.purposeRows();
  rows[1] = 'RPGS, OPEN WORLDS, STRATEGY';
  kit.propStart('board', 'the board');
  {
    // low, so the mountain shows over it
    [-1.4, 1.4].forEach((x) => box(0.12, 1.6, 0.12, wood, x, 0.8, 22.7));
    box(3.0, 0.12, 0.14, wood, 0, 1.6, 22.7);
    [-1.4, 1.4].forEach((x) => block(x, 22.7, 0.1, 0.1));
  }
  const board = kit.flapBoard(rows, [0, 1.15, 22.62], { width: 2.6, hang: false });
  kit.propEnd();
  const shortT = (t: string) => t.replace(/[^\x20-\x7e]/g, '').toUpperCase();
  let crowd: CrowdCounts | null = null;
  libraryCounts(items.map((i) => i.appId)).then((counts) => {
    if (!counts.size) return;
    crowd = counts;
    let saving = 0;
    let started = 0;
    items.forEach((i) => {
      const m = counts.get(i.appId)?.most;
      if (m === 'unopened') saving++;
      else if (m === 'opened') started++;
    });
    if (!saving && !started) return;
    const n = items.length;
    rows[2] = saving >= started ? (`MOST ARE SAVING ${saving} OF ${n} TOO`.length <= 28 ? `MOST ARE SAVING ${saving} OF ${n} TOO` : `SAVING ${saving} OF ${n} TOO`) : `MOST HAVE STARTED ${started} OF ${n}`;
    if (board.seen) board.flapTo(rows);
  });
  let lastFlap = -1;
  const tickFlaps = (r: number) => {
    if (r >= 0 && lastFlap < 0) board.flapTo([WHY_ROOMS[ri].name, 'HEADING UP. BACK SOON', `${items.length} ON THE TRAIL`]);
    if (r >= 5.5 && lastFlap < 5.5) board.flapTo([WHY_ROOMS[ri].name, 'SUMMIT!', 'INCOMING']);
    if (r >= REVEAL && lastFlap < REVEAL && given) board.flapTo([WHY_ROOMS[ri].name, rows[1], `DOWN: ${shortT(given.title)}`.slice(0, 28)]);
    lastFlap = r;
  };

  // ---- the readout: a game's signpost (everyone's numbers). Part B adds the hours; until then, who's saving it too
  const signFor = (item: StoreItem): SummitSign => {
    const c = crowd?.get(item.appId);
    const rare = !!c && c.members === null;
    const most = c?.most ?? null;
    return {
      title: item.title,
      lines: [
        !c ? 'NOT COUNTED YET' : rare ? 'A RARE ONE: UNDER 5 HAVE IT' : `ABOUT ${c.members!.toLocaleString('en-US')} MEMBERS ARE SAVING IT TOO`,
        most === 'unopened' ? "MOST HAVEN'T SET OUT EITHER" : most === 'opened' ? 'MOST HAVE BEEN UP' : most === 'split' ? 'ABOUT HALF HAVE BEEN UP' : c ? 'TOO FEW TO SAY' : '—',
      ],
      shelf: c ? `Great Library: ${c.section}, no. ${c.pos.toLocaleString('en-US')}` : '',
      note: !c
        ? "The library counts everyone's copies once a day. This one isn't on its shelves yet."
        : most === 'unopened'
          ? "Most people who own it are waiting for the same weekend you are. It'll keep."
          : most === 'opened'
            ? "Most people who own it have set out. The trail's well worn."
            : 'Pack snacks.',
    };
  };

  // ---- browse: the trail map at the trailhead, a pin per game. Click one: its light flashes up the mountain, and
  // the game turns up in the box under the map (and its signpost is on the pin)
  const MAP: [number, number] = [-2.0, 14.5];
  kit.propStart('trail-map', 'the trail map');
  const mapG = group(MAP[0], 0, MAP[1], Math.PI - 0.35);
  const pinsG = new THREE.Group();
  {
    [-0.7, 0.7].forEach((x) => box(0.1, 1.9, 0.1, wood, x, 0.95, 0, 0, mapG));
    box(1.6, 1.0, 0.06, [wood, wood, wood, wood, L(0xffffff, { map: trailMapTex() }), wood], 0, 1.35, 0, 0, mapG);
    box(1.8, 0.1, 0.4, woodDark, 0, 1.92, 0.05, 0, mapG).rotation.x = -0.2;
    // the box under the map where the picked game turns up
    box(0.6, 0.05, 0.3, wood, 0, 0.66, 0.15, 0, mapG);
    pinsG.position.set(0, 1.35, 0.035);
    mapG.add(pinsG);
    const [bx, bz] = [MAP[0], MAP[1]];
    block(bx, bz, 0.85, 0.25, Math.PI - 0.35);
  }
  kit.propEnd();
  let shown: { mesh: THREE.Mesh; item: StoreItem } | null = null;
  let flashK = -1;
  let flashT = 0;
  const pinM = new THREE.MeshLambertMaterial({ color: 0xd62828 });
  const pinOn = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  const pinGeo = new THREE.SphereGeometry(0.022, 6, 4);
  const layPins = () => {
    pinsG.clear();
    const games = onPage();
    games.forEach((item, k) => {
      // the trail's spot, drawn on the map: the face (x across, height up) into the map's mountain
      const u = lampU(k, games.length);
      const d = u * TOTAL;
      let i = trailLen.findIndex((l) => l >= d);
      if (i <= 0) i = 1;
      const f = (d - trailLen[i - 1]) / Math.max(1e-6, trailLen[i] - trailLen[i - 1]);
      const p = trailPts[i - 1].clone().lerp(trailPts[i], f);
      const pin = new THREE.Mesh(pinGeo, pinM);
      // the map's mountain: 0.7 either side at its foot (v -0.4), its summit at v 0.32; the room's +x is the map's left
      pin.position.set(-(p.x / MT_HALF) * 0.7, -0.4 + (p.y / PEAK) * 0.72, 0.02);
      pinsG.add(pin);
      const hit = { kind: 'note' as const, label: item.title, lines: [] as string[], read: undefined as Readable | undefined };
      addToy({
        obj: pin,
        hit,
        active: () => pin.parent === pinsG,
        act: () => {
          flashK = k;
          flashT = 0;
          pinsG.children.forEach((c) => ((c as THREE.Mesh).material = c === pin ? pinOn : pinM));
          if (shown) mapG.remove(shown.mesh);
          const mesh = gameBox(item, 0, 0.69, 0.15, 0, 1.2, mapG);
          shown = { mesh, item };
          // the game in the box under the map opens like any other
          addToy({ obj: mesh, hit: { kind: 'item', item }, active: () => mesh.parent === mapG });
          hit.label = 'Read its signpost';
          const info = signFor(item);
          hit.read = { title: 'The signpost', w: 300, h: 380, draw: (gg, w, h) => drawSummitSign(gg, w, h, info) };
          sfx.tick(1.4);
        },
      });
    });
  };
  layPins();
  // more games than the trail holds: turn the map over to the next stretch
  if (pages > 1) {
    const lever = box(0.08, 0.3, 0.08, L(0xd62828), 0.72, 1.0, 0.06, 0, mapG);
    const leverHit = { kind: 'note' as const, label: `Next stretch of trail (1 of ${pages})`, lines: [] as string[] };
    heroToys.push({
      obj: lever,
      hit: leverHit,
      act: () => {
        page = (page + 1) % pages;
        leverHit.label = `Next stretch of trail (${page + 1} of ${pages})`;
        // whatever was picked off the last stretch goes back
        flashK = -1;
        if (shown) mapG.remove(shown.mesh);
        shown = null;
        layTrail();
        layPins();
        sfx.rustle();
      },
    });
  }

  // ---- toys: roast a marshmallow at the fire: the stick rests on the front-left log, its end over the flames
  const STICK_A = LOG_RING[4];
  const stick = new THREE.Group();
  stick.position.set(FX + Math.sin(STICK_A) * (LOG_R - 0.25), 0.28, FZ + Math.cos(STICK_A) * (LOG_R - 0.25));
  stick.rotation.y = STICK_A + Math.PI;
  room.add(stick);
  {
    const s = box(0.02, 0.02, 1.0, L(0xc8a46a), 0, 0.2, 0.45, 0, stick);
    s.rotation.x = -0.35;
    // a stick's too thin to click: something fatter round it
    box(0.2, 0.2, 1.1, new THREE.MeshBasicMaterial({ visible: false }), 0, 0.2, 0.45, 0, stick).rotation.x = -0.35;
  }
  const mallow = add(new THREE.CylinderGeometry(0.04, 0.04, 0.07, 8), L(0xfff6e8), 0, 0.55, 0.92, 0, stick);
  mallow.rotation.x = Math.PI / 2;
  const ROAST = [0xfff6e8, 0xf2d08a, 0xb8742a, 0x3a2a1a];
  let roast = 0;
  let burning = -1;
  heroToys.push({
    obj: stick,
    hit: { kind: 'note', label: 'Roast a marshmallow', lines: [] },
    act: () => {
      if (burning >= 0) return;
      roast++;
      if (roast <= 3) {
        (mallow.material as THREE.MeshLambertMaterial).color.setHex(ROAST[roast]);
        sfx.tick(0.8 + roast * 0.2);
        if (roast === 3) burning = 0;
      }
    },
  });

  // ---- toys: the hammock between two pines; lie back and look at the stars, any step gets you out
  const ham = new THREE.Group();
  room.add(ham);
  const hamMid = HAM_A.clone().lerp(HAM_B, 0.5);
  const hamTh = Math.atan2(HAM_B.x - HAM_A.x, HAM_B.z - HAM_A.z);
  {
    const len = HAM_A.distanceTo(HAM_B) - 0.4;
    const bed = new THREE.Mesh(
      (() => {
        const geo = new THREE.PlaneGeometry(len, 0.9, 10, 2);
        const p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i) / (len / 2);
          p.setZ(i, -(1 - x * x) * 0.35 - (1 - Math.abs(p.getY(i)) / 0.45) * 0.1);
        }
        geo.computeVertexNormals();
        return geo;
      })(),
      new THREE.MeshLambertMaterial({ map: canvasWeaveTex('#c8a46a'), side: THREE.DoubleSide }),
    );
    bed.rotation.x = -Math.PI / 2;
    ham.add(bed);
    ham.position.copy(hamMid);
    ham.rotation.y = hamTh - Math.PI / 2;
    // its ropes to the trunks
    [HAM_A, HAM_B].forEach((p) => {
      const d = p.clone().sub(hamMid);
      const r = box(d.length(), 0.015, 0.015, L(0xd8c79a), 0, 0, 0);
      r.position.copy(hamMid).addScaledVector(d, 0.5);
      r.position.y = 1.05;
      r.rotation.y = -Math.atan2(d.z, d.x);
    });
    block(hamMid.x, hamMid.z, 0.5, 1.0, hamTh);
  }
  const ride = { on: false, phase: 'in' as 'in' | 'lie' | 'out', t: 0 };
  const front = new THREE.Vector2(hamMid.x - Math.cos(hamTh) * 1.1, hamMid.z + Math.sin(hamTh) * 1.1);
  const frame = (lx: number, ly: number, lz: number, th: number, pitch: number): DriveFrame => {
    const [x, z] = toWorld(lx, lz);
    return { x, y: ly, z, yaw: kit.yawToWorld(th), pitch };
  };
  const lookTh = Math.atan2(FX - hamMid.x, FZ - hamMid.z);
  heroToys.push({
    obj: ham,
    hit: { kind: 'note', label: 'Lie in the hammock', lines: [] },
    active: () => !ride.on,
    act: () => {
      Object.assign(ride, { on: true, phase: 'in', t: 0 });
      sfx.rustle();
    },
  });
  kit.walk.drive = (dt, interrupt) => {
    if (!ride.on) return null;
    ride.t += Math.min(dt, 0.1);
    const LIE_Y = 1.0;
    if (ride.phase === 'in') {
      const e = smooth(ride.t / 1.2);
      if (ride.t >= 1.2) Object.assign(ride, { phase: 'lie', t: 0 });
      return frame(front.x + (hamMid.x - front.x) * e, EYE + (LIE_Y - EYE) * e, front.y + (hamMid.z - front.y) * e, lookTh, 1.05 * e);
    }
    if (ride.phase === 'lie') {
      if (interrupt && ride.t > 0.4) {
        Object.assign(ride, { phase: 'out', t: 0 });
        sfx.rustle();
      }
      const sway = Math.sin(ride.t * 0.9) * 0.08;
      ham.rotation.z = sway * 0.6;
      return frame(hamMid.x + Math.cos(hamTh) * sway, LIE_Y, hamMid.z - Math.sin(hamTh) * sway, lookTh + Math.sin(ride.t * 0.2) * 0.3, 1.05);
    }
    const e = smooth(ride.t / 0.8);
    ham.rotation.z *= 1 - e;
    if (ride.t >= 0.8) ride.on = false;
    return frame(hamMid.x + (front.x - hamMid.x) * e, LIE_Y + (EYE - LIE_Y) * e, hamMid.z + (front.y - hamMid.z) * e, lookTh, 1.05 * (1 - e));
  };

  // ---- the ground's flat: walking here always puts you back at standing height (coming in from the party you can
  // arrive at whatever height its ball pit or slide left you at)
  kit.walk.step = (x, z, mx, mz, r) => {
    let tx = x + mx;
    let tz = z + mz;
    const stuck = kit.blockedAt(x, z, r);
    if (!stuck && kit.blockedAt(tx, z, r)) tx = x;
    if (!stuck && kit.blockedAt(tx, tz, r)) tz = z;
    return { x: tx, z: tz, y: EYE, turn: 0 };
  };

  // ---- Bob's beat: round the fire with his bucket hat and a backpack too big for him
  {
    const prop = new THREE.Group();
    box(0.46, 0.6, 0.3, L(0x3a6a3a), 0, 1.15, 0.24, 0, prop);
    const roll = add(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 8), L(0xd62828), 0, 1.52, 0.24, 0, prop);
    roll.rotation.z = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.17, 0.2, 0.1, 10), L(0xd8c79a), 0, 1.9, 0, 0, prop);
    add(new THREE.CylinderGeometry(0.26, 0.26, 0.015, 12), L(0xd8c79a), 0, 1.85, 0, 0, prop);
    beats[ri] = {
      path: ([[-0.6, 16.4], [1.6, 17.2], [2.4, 18.8], [1.0, 21.0], [-1.0, 21.2], [-2.6, 19.0], [-1.4, 16.8]] as Array<[number, number]>).map(([x, z]) => toWorld(x, z)),
      prop,
      machine: toWorld(TRI[0] - 0.5, TRI[1] - 0.7),
      run: () => runT,
      greet: [
        `The big weekend. ${items.length} ${items.length === 1 ? 'game' : 'games'} up the mountain, waiting for two days with nothing else in them. Pack snacks.`,
        'Ring the triangle and somebody goes up for one. Not me. I mind the fire.',
        "Lie in the hammock if you like. The stars don't do anything. That's the point.",
      ],
    };
  }

  roomTicks.push({
    room,
    tick: (dt, t) => {
      const d = Math.min(dt, 0.1);
      // Sam's mountain arrived since the last frame: lay the trail on it
      if (relaid < 2 && mountain.children.length > 3) {
        relaid++;
        layTrail();
      }
      const r = runT;
      if (r >= 0) {
        runT += d;
        const now = runT;
        if (r < 5.5 && now >= 5.5) {
          sfx.twinkle();
        }
        if (r < 6.5 && now >= 6.5) sfx.whirr();
        if (r < 8.0 && now >= 8.0) sfx.twinkle();
        if (r < 8.4 && now >= 8.4) {
          flapWant = 1;
          sfx.thump();
        }
        if (r < REVEAL && now >= REVEAL) {
          const others = items.filter((it) => it !== given);
          given = given === undefined ? (pedestalPick(def.id, items, null) ?? items[0]) : (others[Math.floor(rnd() * others.length)] ?? given);
          if (given) pedGate.reveal?.(given);
          flare = 1;
          sfx.land();
        }
        if (now >= RUN) runT = -1;
      }
      tickFlaps(r);
      const run = runT >= 0;
      const now = runT;
      // the trail's lights: on one by one up the mountain at the start of a run, steady after; a picked one flashes
      const games = onPage().length;
      const litTo = run && now < 1.6 ? Math.floor((now / 1.6) * games) : games;
      if (flashK >= 0) flashT += d;
      lamps.forEach((m, k) => {
        if (!m.visible) return;
        const flashing = k === flashK && flashT < 4 && Math.floor(flashT * 6) % 2 === 0;
        m.material = flashing ? lightFlash : k <= litTo ? lightOn : lightOff;
      });
      // the hiker: waits at the trail's foot; climbs it from 1.0 s to 5.5 s
      const hu = run ? smooth((now - 1.0) / 4.5) : 0;
      const hp = trailAt(hu);
      hiker.position.set(hp.x, hp.y, hp.z - 0.2);
      hiker.visible = !run || now < 6.0 || now > RUN - 0.1;
      if (run && now > 1.0 && now < 5.5) hiker.position.y += Math.abs(Math.sin(now * 12)) * 0.06;
      // the flag goes up at the summit, and stays up till the next run
      if (run && now >= 5.3) flagUp = Math.min(1, flagUp + d * 2);
      flag.position.y = 0.1 + flagUp * 0.48;
      flag.rotation.y = Math.sin(t * 3) * 0.25;
      // the backpack on the zipline
      if (run && now >= 6.5 && now < 8.4) {
        const u = smooth((now - 6.5) / 1.9);
        rider.position.copy(zip.from).lerp(zip.to, u);
        rider.position.y -= 0.18;
      } else rider.position.set(0, -5, 0);
      // the shooting star
      if (run && now >= 8.0 && now < 8.9) {
        const u = (now - 8.0) / 0.9;
        shooting.position.set(-6 + u * 12, WEDGE_H - 0.3 - u * 0.4, 19 + u * 2);
        shooting.rotation.y = -0.15;
        (shooting.material as THREE.MeshBasicMaterial).opacity = Math.sin(u * Math.PI);
      } else shooting.position.y = -5;
      // the backpack's flap
      flapOpen += (flapWant - flapOpen) * Math.min(1, d * 4);
      packFlap.rotation.x = -flapOpen * 1.9;
      // the triangle sways after a ring
      triangle.rotation.z = run && now < 2 ? Math.sin(now * 18) * 0.25 * (1 - now / 2) : 0;
      // a few stars twinkle
      twinkles.forEach((m, i) => (m.opacity = 0.55 + 0.45 * Math.abs(Math.sin(t * (1.3 + i * 0.7)))));
      // the fire: flames lick, the light breathes, sparks go up (more after a flare or a dropped marshmallow)
      flare = Math.max(0, flare - d * 0.6);
      flames.forEach((f, i) => {
        const s = 1 + Math.sin(t * (7 + i * 2.3) + i) * 0.12 + flare * 0.6;
        f.scale.set(flameK, s * flameK, flameK);
      });
      (firePool.material as THREE.MeshBasicMaterial).opacity = 0.42 + Math.sin(t * 9) * 0.05 + Math.sin(t * 13.7) * 0.04 + flare * 0.3;
      const m4 = new THREE.Matrix4();
      sparkSeeds.forEach((s, i) => {
        s.t += d * s.s * (1 + flare * 2);
        if (s.t > 1.6) {
          s.t = 0;
          s.x = (rnd() - 0.5) * 0.5;
          s.z = (rnd() - 0.5) * 0.5;
        }
        m4.makeTranslation(FX + s.x + Math.sin(s.t * 5 + i) * 0.1, 0.4 + s.t * 1.4, FZ + s.z);
        sparks.setMatrixAt(i, m4);
      });
      sparks.instanceMatrix.needsUpdate = true;
      // fireflies drift and blink
      flySeeds.forEach((f, i) => {
        const on = Math.sin(t * f.s * 3 + f.p) > 0.3;
        m4.makeTranslation(f.x + Math.sin(t * f.s + f.p) * 0.6, on ? f.y + Math.sin(t * f.s * 1.3 + f.k) * 0.3 : -5, f.z + Math.cos(t * f.s * 0.8 + f.p) * 0.6);
        flies.setMatrixAt(i, m4);
      });
      flies.instanceMatrix.needsUpdate = true;
      // the marshmallow: once it's caught, it burns, then drops into the fire; a fresh one after
      if (burning >= 0) {
        burning += d;
        mallow.scale.setScalar(1 + Math.sin(burning * 20) * 0.08);
        if (burning > 2.2 && mallow.visible) {
          mallow.visible = false;
          flare = 1;
          sfx.thump();
        }
        if (burning > 4.5) {
          burning = -1;
          roast = 0;
          mallow.visible = true;
          mallow.scale.setScalar(1);
          (mallow.material as THREE.MeshLambertMaterial).color.setHex(ROAST[0]);
        }
      }
    },
  });
}
