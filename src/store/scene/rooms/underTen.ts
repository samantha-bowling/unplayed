import * as THREE from 'three';
import type { StoreItem } from '../../data/inventory';
import { type CrowdCounts, libraryCounts } from '../../data/libraryCounts';
import type { Readable } from '../../engine/readable';
import { sfx } from '../../engine/sfx';
import { pedestalPick, WHY_ROOMS } from '../../lib/backlogRooms';
import {
  chalkTex,
  CONCRETE_TILE,
  concreteTex,
  drawPriceTag,
  FENCE_TILE,
  fenceTex,
  GARAGE,
  handSignTex,
  LAWN_TILE,
  lawnTex,
  oilTex,
  pegboardTex,
  type PriceTag,
  rollupTex,
  sidingTex,
  stickerTex,
  STICKERS,
  YARD,
  YARD_HEX as C,
} from '../garageArt';
import type { RoomKit } from './kit';

/** The side doors' place on the walls (backlog.ts's ring of doorways): keep the fence clear of them. */
const R_RING = 16.1;
const RING_DOOR_HALF = 0.92;
const smooth = (k: number) => {
  const c = Math.max(0, Math.min(1, k));
  return c * c * (3 - 2 * c);
};
const priceOf = (item: StoreItem) => (item.priceCents === null ? '?' : `$${(item.priceCents / 100).toFixed(2)}`);
/** What the price gun writes on things. Never a real price. */
const GUN_PRICES = ['PRICELESS', '3 FOR $1', 'OR BEST OFFER', 'ASK BOB', '25¢', 'MAKE AN OFFER', 'FREE-ISH', 'A HUG', '2¢', 'NOT FOR SALE', 'AS IS', '50¢'];
/** The haggle wheel's segments (jokes: the room is about list price, not what you paid). */
const WHEEL = ['50¢', 'A HUG', '$2', 'FREE', 'MAKE AN OFFER', '$5', 'TWO FOR ONE', 'SOLD!'];
const WHEEL_COLS = [YARD.red, YARD.yellow, YARD.blue, YARD.green, YARD.orange, '#ffffff', YARD.pink, '#7cc6f0'];

/**
 * Under $10: a garage sale on a sunny Saturday morning (Sam, 2026-12-09; canvas "Under $10: Garage sale"). An open
 * garage at the back with the board over its door, a concrete driveway down the middle, lawn either side, a
 * wooden fence along the walls and sky above it. Machine: the haggle wheel on a card table (the game comes out of a
 * big cardboard box on the driveway). Browse: games laid out on folding tables, each with its list price on a dot
 * sticker; the rest in a box to dig through. Readout: the price tag on its string. Toys: the price gun on the SALE
 * sign's post, the sprinkler, the lemonade stand. The way in (a picket gate under a rose arbor) and the two side
 * doors (a doghouse, a playhouse) are in backlog.ts.
 */
export function buildUnderTen(kit: RoomKit) {
  const { APOTHEM_OUT, L, SHOP_Z, WEDGE_H, add, beats, block, box, def, dress, gameBox, glow, group, halfAt, heroToys, items, pedGate, planeGeo, pool, ri, rnd, room, roomTicks, toWorld } = kit;
  const GZ = GARAGE.z;
  const GH = GARAGE.half;
  const DR = GARAGE.drive;
  const [PX, PZ] = GARAGE.ped;
  const white = L(C.white);
  const kraft = L(C.kraft);
  const kraftDark = L(0xa87a44);
  const flat = (geo: THREE.BufferGeometry) => {
    geo.rotateX(-Math.PI / 2);
    return geo;
  };
  const tiled = (t: THREE.Texture, per: number) => {
    t.repeat.set(1 / per, 1 / per);
    return t;
  };

  // ---- the ground: lawn all over, the driveway down the middle, the garage's slab, kerbs along the drive
  {
    const lawn = new THREE.Shape();
    lawn.moveTo(-halfAt(12), -12);
    lawn.lineTo(halfAt(12), -12);
    lawn.lineTo(halfAt(APOTHEM_OUT), -APOTHEM_OUT);
    lawn.lineTo(-halfAt(APOTHEM_OUT), -APOTHEM_OUT);
    lawn.closePath();
    add(flat(new THREE.ShapeGeometry(lawn)), L(0xffffff, { map: tiled(lawnTex(), LAWN_TILE) }), 0, 0, 0);
    const conc = L(0xffffff, { map: tiled(concreteTex(), CONCRETE_TILE) });
    const drive = new THREE.Shape();
    drive.moveTo(-DR, -SHOP_Z);
    drive.lineTo(DR, -SHOP_Z);
    drive.lineTo(DR, -GZ);
    drive.lineTo(GH, -GZ);
    drive.lineTo(GH, -APOTHEM_OUT);
    drive.lineTo(-GH, -APOTHEM_OUT);
    drive.lineTo(-GH, -GZ);
    drive.lineTo(-DR, -GZ);
    drive.closePath();
    add(flat(new THREE.ShapeGeometry(drive)), conc, 0, 0.006, 0);
    [-1, 1].forEach((sd) => box(0.12, 0.05, GZ - SHOP_Z, L(0xa8a397), sd * (DR + 0.06), 0.025, (SHOP_Z + GZ) / 2));
    // an oil stain where the car usually is, and chalk on the drive
    add(flat(planeGeo(1.4, 1.0)), new THREE.MeshLambertMaterial({ map: oilTex(), transparent: true, depthWrite: false }), 0.6, 0.01, 22.6);
    (
      [
        ['hopscotch', -1.4, 15.2, 1.6, 0.1],
        ['sun', 1.4, 14.6, 1.3, -0.2],
        ['squiggle', 1.2, 18.6, 1.4, 0.5],
      ] as Array<['hopscotch' | 'sun' | 'squiggle', number, number, number, number]>
    ).forEach(([k, x, z, s, ry]) => {
      const m = add(flat(planeGeo(s, s)), new THREE.MeshLambertMaterial({ map: chalkTex(k), transparent: true, depthWrite: false }), x, 0.011, z);
      m.rotation.y = ry;
    });
  }

  // ---- the fence along the side walls and the back (sky above it is the walls' own paint), shrubs over its top
  {
    const fT = fenceTex();
    const fenceAlong = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const t = fT.clone();
      t.repeat.set(len / FENCE_TILE[0], 1);
      t.needsUpdate = true;
      const m = add(planeGeo(len, GARAGE.fenceH), L(0xffffff, { map: t }), (x0 + x1) / 2, GARAGE.fenceH / 2, (z0 + z1) / 2);
      // facing into the room
      m.rotation.y = Math.atan2(-(z1 - z0), x1 - x0);
      return m;
    };
    const IN = 0.05;
    const gapA = (R_RING - RING_DOOR_HALF) * Math.cos(Math.PI / 8);
    const gapB = (R_RING + RING_DOOR_HALF) * Math.cos(Math.PI / 8);
    const wallX = (z: number) => halfAt(z) - IN / Math.cos(Math.PI / 8);
    [-1, 1].forEach((sd) => {
      [
        [SHOP_Z + 0.14, gapA],
        [gapB, APOTHEM_OUT - IN],
      ].forEach(([za, zb]) => {
        // drawn from front to back on the left, back to front on the right, so each faces in
        if (sd > 0) fenceAlong(wallX(za), za, wallX(zb), zb);
        else fenceAlong(-wallX(zb), zb, -wallX(za), za);
      });
      // the back fence either side of the garage
      if (sd > 0) fenceAlong(halfAt(APOTHEM_OUT) - 0.1, APOTHEM_OUT - IN, GH + 0.05, APOTHEM_OUT - IN);
      else fenceAlong(-GH - 0.05, APOTHEM_OUT - IN, -halfAt(APOTHEM_OUT) + 0.1, APOTHEM_OUT - IN);
    });
    // shrubs poking over the fence: low green clumps against the wall
    const leaf = [L(0x3f8f2f), L(0x4fa63a), L(0x2f7a22)];
    const geo = new THREE.IcosahedronGeometry(1, 0);
    [-1, 1].forEach((sd) => {
      for (let z = SHOP_Z + 1.2; z < APOTHEM_OUT - 0.6; z += 2.3 + rnd() * 1.2) {
        if (z > gapA - 0.6 && z < gapB + 0.6) continue;
        const n = 2 + Math.floor(rnd() * 3);
        for (let k = 0; k < n; k++) {
          const s = 0.35 + rnd() * 0.3;
          const m = add(geo, leaf[(k + Math.floor(z)) % 3], sd * (halfAt(z) - 0.25), GARAGE.fenceH + s * 0.4, z + (k - n / 2) * 0.4);
          m.scale.set(s * 0.7, s, s);
          m.rotation.set(rnd(), rnd(), rnd());
        }
      }
    });
  }

  // ---- the garage: cream siding, a wide door rolled up into its header, a gable over it; inside a workbench under a
  // pegboard, shelves of finds, and a bare bulb on a pull chain
  const garageDoor = new THREE.Group();
  {
    const siding = sidingTex();
    const sidingFor = (w: number, h: number) => {
      const t = siding.clone();
      t.repeat.set(w, h);
      t.needsUpdate = true;
      return L(0xffffff, { map: t });
    };
    const D = APOTHEM_OUT - GZ;
    const RY = GARAGE.roofY;
    const inside = L(0x8a8478);
    // its sides, outside in siding, inside plain
    [-1, 1].forEach((sd) => {
      box(0.16, RY, D, [sidingFor(D, RY), sidingFor(D, RY), inside, inside, inside, inside], sd * GH, RY / 2, GZ + D / 2);
      block(sd * GH, GZ + D / 2, 0.1, D / 2);
    });
    // the front: either side of the door, and the header over it; a gable above, up towards the sky
    const sideW = GH - GARAGE.doorHalf;
    [-1, 1].forEach((sd) => box(sideW, RY, 0.16, sidingFor(sideW, RY), sd * (GARAGE.doorHalf + sideW / 2), RY / 2, GZ));
    box(GARAGE.doorHalf * 2, RY - GARAGE.doorH, 0.16, sidingFor(GARAGE.doorHalf * 2, RY - GARAGE.doorH), 0, GARAGE.doorH + (RY - GARAGE.doorH) / 2, GZ);
    const gable = new THREE.Shape();
    gable.moveTo(-GH - 0.3, 0);
    gable.lineTo(GH + 0.3, 0);
    gable.lineTo(0, 1.35);
    gable.closePath();
    const gT = siding.clone();
    gT.repeat.set(1, 1);
    gT.needsUpdate = true;
    add(new THREE.ShapeGeometry(gable), L(0xffffff, { map: gT, side: THREE.DoubleSide }), 0, RY, GZ - 0.02);
    // the eaves: white trim along the roof line and up the gable
    box(GH * 2 + 0.7, 0.12, 0.5, white, 0, RY, GZ - 0.1);
    [-1, 1].forEach((sd) => {
      const e = box(Math.hypot(GH + 0.3, 1.35) + 0.2, 0.1, 0.3, white, sd * (GH + 0.3) * 0.5, RY + 0.68, GZ - 0.06);
      e.rotation.z = -sd * Math.atan2(1.35, GH + 0.3);
    });
    add(new THREE.CircleGeometry(0.22, 12), L(0x3a3530), 0, RY + 0.55, GZ - 0.04, Math.PI);
    // the ceiling inside (the roof), the back wall inside
    const ceil = add(planeGeo(GH * 2, D), inside, 0, RY - 0.01, GZ + D / 2);
    ceil.rotation.x = Math.PI / 2;
    add(planeGeo(GH * 2 - 0.2, RY), L(0x9a9488), 0, RY / 2, APOTHEM_OUT - 0.08, Math.PI);
    // the roll-up door, up in its tracks under the ceiling; it rattles down and up during a run
    garageDoor.position.set(0, GARAGE.doorH, GZ + 0.12);
    room.add(garageDoor);
    const rt = rollupTex();
    rt.repeat.set(1, 3);
    const panels = box(GARAGE.doorHalf * 2 - 0.1, 0.06, 1.6, L(0xffffff, { map: rt }), 0, 0.05, 0.8, 0, garageDoor);
    void panels;
    [-1, 1].forEach((sd) => box(0.05, 0.05, 2.0, L(0x9aa0a4), sd * (GARAGE.doorHalf - 0.03), 0.02, 1.0, 0, garageDoor));
    // the bare bulb on its pull chain, and its light on the floor
    box(0.01, 0.4, 0.01, L(0x3a3530), 0, RY - 0.2, GZ + D / 2);
    add(new THREE.SphereGeometry(0.07, 8, 6), glow(0xfff7b0), 0, RY - 0.45, GZ + D / 2);
    box(0.006, 0.5, 0.006, L(0xc0c4c8), 0.05, RY - 0.7, GZ + D / 2);
    pool(0, GZ + D / 2, 2.4, 0xfff0c0, 0.4);
    // the workbench, under a pegboard of tools (some home, some only outlines)
    const bx = 2.3;
    const bz = APOTHEM_OUT - 0.45;
    const bench = [
      box(2.4, 0.08, 0.7, L(0xa06a3a), bx, 0.9, bz),
      box(2.3, 0.05, 0.6, L(0x7a4a22), bx, 0.25, bz),
      // a vise, a coffee can of screws, a radio on the bench
      box(0.16, 0.12, 0.2, L(0x3a5a8a), bx - 0.8, 1.0, bz - 0.1),
      add(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 10), L(0xc0c4c8), bx - 0.3, 1.02, bz),
      box(0.36, 0.2, 0.14, L(0xd62828), bx + 0.6, 1.04, bz + 0.05),
      add(new THREE.CircleGeometry(0.06, 10), L(0x3a3530), bx + 0.5, 1.04, bz - 0.025, Math.PI),
    ];
    [-1.1, 1.1].forEach((dx) => [-0.3, 0.3].forEach((dz) => bench.push(box(0.07, 0.9, 0.07, L(0x7a4a22), bx + dx, 0.45, bz + dz))));
    block(bx, bz, 1.25, 0.4);
    // Sam's workbench (garage-workbench), tools and all; the pegboard over it
    dress('garage-workbench', group(bx, 0, bz - 0.05, Math.PI), [2.4, 1.21, 0.9], [0, 0, 0], 0, bench, { uniform: true });
    add(planeGeo(2.4, 1.0), L(0xffffff, { map: pegboardTex() }), bx, 1.95, APOTHEM_OUT - 0.1, Math.PI);
    // and an old car up on the slab behind the drive, nose out (Sam's garage-car), Bob's beat passing in front
    {
      const car = group(0, 0, 25.9, -Math.PI / 2);
      const body = [box(2.3, 0.45, 1.0, L(0xd62828), 0, 0.42, 0, 0, car), box(1.2, 0.35, 0.9, L(0xb81e1e), -0.1, 0.8, 0, 0, car)];
      dress('garage-car', car, [2.4, 0.73, 1.07], [0, 0, 0], 0, body, { uniform: true });
      block(0, 25.9, 0.56, 1.2);
    }
    // metal shelves of finds on the other side: lamps, a bowling trophy, board-game boxes, a toaster, a globe
    const sx = -2.3;
    const sz = APOTHEM_OUT - 0.4;
    const steel = L(0x9aa0a4);
    [0.05, 0.6, 1.15, 1.7, 2.25].forEach((y) => box(2.4, 0.03, 0.5, steel, sx, y, sz));
    [-1.18, 1.18].forEach((dx) => [-0.22, 0.22].forEach((dz) => box(0.04, 2.3, 0.04, steel, sx + dx, 1.15, sz + dz)));
    block(sx, sz, 1.25, 0.3);
    const finds: Array<[number, number, () => THREE.Object3D]> = [];
    const boxes = [C.red, C.blue, C.yellow, C.green, C.pink, C.orange];
    for (let k = 0; k < 5; k++) finds.push([-0.9 + k * 0.42, 0.07, () => box(0.36, 0.08, 0.3, L(boxes[k % 6]), 0, 0.04, 0)]);
    finds.push([-0.8, 0.62, () => box(0.22, 0.18, 0.16, L(0xc0c4c8), 0, 0.09, 0)]);
    finds.push([-0.3, 0.62, () => add(new THREE.SphereGeometry(0.14, 10, 8), L(0x3a8ad8), 0, 0.2, 0)]);
    finds.push([0.3, 0.62, () => add(new THREE.CylinderGeometry(0.05, 0.12, 0.34, 10), L(0xffd27a), 0, 0.17, 0)]);
    finds.push([0.8, 0.62, () => add(new THREE.ConeGeometry(0.14, 0.2, 10), L(0xff8a1f), 0, 0.35, 0)]);
    finds.push([-0.6, 1.17, () => box(0.08, 0.3, 0.08, L(0xffd60a), 0, 0.15, 0)]);
    finds.push([0.1, 1.17, () => box(0.4, 0.3, 0.3, L(0x6b7a8a), 0, 0.15, 0)]);
    finds.push([0.7, 1.17, () => box(0.26, 0.2, 0.26, L(0xff5fa2), 0, 0.1, 0)]);
    finds.push([-0.5, 1.72, () => box(0.5, 0.06, 0.34, L(0x7e57c2), 0, 0.03, 0)]);
    finds.push([0.4, 1.72, () => box(0.3, 0.22, 0.2, L(0xd8d4c8), 0, 0.11, 0)]);
    finds.forEach(([dx, y, make]) => {
      const g = group(sx + dx, y, sz, (rnd() - 0.5) * 0.3);
      const o = make();
      room.remove(o);
      g.add(o);
    });
  }

  // ---- the sky: puffy clouds drifting under the ceiling, a sun near the back, bunting and string lights across
  const clouds: Array<{ g: THREE.Group; z: number; sp: number }> = [];
  {
    const cm = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const cs = new THREE.MeshBasicMaterial({ color: 0xdff1ff });
    const ico = new THREE.IcosahedronGeometry(1, 1);
    [
      [-3, 15.5, 0.06],
      [4, 19.5, -0.04],
      [-5, 23.0, 0.05],
      [2, 25.8, 0.03],
    ].forEach(([x, z, sp]) => {
      const g = group(x, WEDGE_H - 0.55, z, 0);
      for (let k = 0; k < 5; k++) {
        const m = add(ico, k % 2 ? cs : cm, (k - 2) * 0.45, (k % 2) * 0.12, ((k * 7) % 3) * 0.15 - 0.15, 0, g);
        const s = 0.42 + ((k * 5) % 3) * 0.12;
        m.scale.set(s * 1.3, s * 0.6, s);
      }
      clouds.push({ g, z, sp });
    });
    const sun = add(new THREE.CircleGeometry(0.9, 20), glow(0xffe14d), 6.0, WEDGE_H - 0.02, 24.5);
    sun.rotation.x = Math.PI / 2;
    const halo = add(new THREE.RingGeometry(1.0, 1.4, 20), new THREE.MeshBasicMaterial({ color: 0xfff3a0, transparent: true, opacity: 0.5, fog: false }), 6.0, WEDGE_H - 0.03, 24.5);
    halo.rotation.x = Math.PI / 2;
  }
  // bunting: strings of flags from wall to wall; string lights with round bulbs; both sag a little
  const bulbs: THREE.Mesh[] = [];
  const bulbOn = new THREE.MeshBasicMaterial({ color: 0xfff3b0, fog: false });
  const bulbDim = new THREE.MeshBasicMaterial({ color: 0xb8a878, fog: false });
  {
    const flagGeo = new THREE.ShapeGeometry(
      (() => {
        const t = new THREE.Shape();
        t.moveTo(-0.13, 0);
        t.lineTo(0.13, 0);
        t.lineTo(0, -0.3);
        t.closePath();
        return t;
      })(),
    );
    const flagMs = [C.red, C.yellow, C.blue, C.green, C.pink, C.orange].map((h) => new THREE.MeshLambertMaterial({ color: h, side: THREE.DoubleSide }));
    const cord = L(0x3a3530);
    const string = (z0: number, z1: number, y: number, flags: boolean) => {
      const xa = halfAt(z0) - 0.1;
      const xb = -(halfAt(z1) - 0.1);
      const n = Math.round(Math.hypot(xb - xa, z1 - z0) / (flags ? 0.42 : 0.6));
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        const x = xa + (xb - xa) * k;
        const z = z0 + (z1 - z0) * k;
        const sag = Math.sin(k * Math.PI) * 0.45;
        const yy = y - sag;
        if (i < n) {
          const nx = xa + (xb - xa) * ((i + 1) / n);
          const nz = z0 + (z1 - z0) * ((i + 1) / n);
          const ny = y - Math.sin(((i + 1) / n) * Math.PI) * 0.45;
          const seg = box(Math.hypot(nx - x, nz - z, ny - yy), 0.012, 0.012, cord, (x + nx) / 2, (yy + ny) / 2, (z + nz) / 2);
          seg.rotation.set(0, -Math.atan2(nz - z, nx - x), Math.atan2(ny - yy, Math.hypot(nx - x, nz - z)), 'YZX');
        }
        if (flags) {
          const f = add(flagGeo, flagMs[i % flagMs.length], x, yy, z);
          f.rotation.y = -Math.atan2(z1 - z0, xb - xa);
        } else bulbs.push(add(new THREE.SphereGeometry(0.06, 6, 4), bulbOn, x, yy - 0.08, z));
      }
    };
    string(14.2, 16.4, 4.45, true);
    string(18.4, 17.0, 4.6, true);
    string(21.2, 22.4, 4.5, true);
    string(15.6, 15.0, 4.1, false);
    string(19.6, 20.4, 4.0, false);
    string(22.9, 22.9, 3.9, false);
  }
  // the morning sun on the lawn
  [
    [-4.5, 17.5],
    [4.5, 17.5],
    [0, 16.0],
    [-6, 22.5],
    [6, 22.5],
  ].forEach(([x, z]) => pool(x, z, 2.6, 0xfff4d6, 0.22));

  // ---- the board, over the garage door: what the room is, and you against everyone
  const rows = kit.purposeRows();
  rows[1] = 'UNDER $10. PRICED TO GO';
  const board = kit.flapBoard(rows, [0, GARAGE.doorH + 0.36, GZ - 0.1], { width: 3.0, hang: false });
  const shortT = (t: string) => t.replace(/[^\x20-\x7e]/g, '').toUpperCase();
  let crowd: CrowdCounts | null = null;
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
    rows[2] = opened >= unopened ? (`MOST MEMBERS PLAYED ${opened} OF ${n}`.length <= 28 ? `MOST MEMBERS PLAYED ${opened} OF ${n}` : `MEMBERS PLAYED ${opened} OF ${n}`) : `${unopened} OF ${n} UNPLAYED BY MOST`;
    if (board.seen) board.flapTo(rows);
  });

  // ---- the price tag: a game's string tag, with everyone's numbers
  const tagFor = (item: StoreItem): PriceTag => {
    const c = crowd?.get(item.appId);
    const rare = !!c && c.members === null;
    const most = c?.most ?? null;
    return {
      title: item.title,
      price: priceOf(item),
      members: !c ? 'Not counted yet' : rare ? 'A handful (under 5)' : `About ${c.members!.toLocaleString('en-US')}`,
      most: most === 'opened' ? 'Yes, most have' : most === 'unopened' ? "No. Most haven't either" : most === 'split' ? 'About half' : c ? 'Too few to say' : '—',
      shelf: c ? `${c.section}, no. ${c.pos.toLocaleString('en-US')}` : '—',
      note: !c
        ? "The library counts everyone's copies once a day. This one isn't on its shelves yet."
        : rare
          ? 'Hardly anyone has this one. A real find.'
          : most === 'opened'
            ? 'Most people who picked this up got round to it. Worth the price of a sandwich.'
            : most === 'unopened'
              ? "Most of them bought it cheap and haven't started it either. Nobody's judging."
              : most === 'split'
                ? 'About half the people who own it have played it.'
                : 'Not enough owners yet to say what most of them did.',
    };
  };
  const tagMat = new THREE.MeshLambertMaterial({ color: 0xfff2c8, side: THREE.DoubleSide });
  /** One game you can pick up: lying on a table or held up out of the box. Click: it stands up, its tag turns over. */
  type Lift = { g: THREE.Group; up: number; want: number; onTable: boolean; tip: number; hit: { kind: 'note'; label: string; lines: string[]; read?: Readable } };
  const lifts: Lift[] = [];
  const makeLift = (item: StoreItem, parent: THREE.Object3D, x: number, y: number, z: number, ry: number, colour: string, tip = 1) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    parent.add(g);
    // the game, face up, its list price on a dot sticker in the corner
    const game = gameBox(item, 0, 0, 0, 0, 0.9, g);
    game.position.set(0, 0.02, 0);
    game.rotation.x = -Math.PI / 2;
    const st = add(new THREE.CircleGeometry(0.045, 14), new THREE.MeshBasicMaterial({ map: stickerTex(priceOf(item), colour), transparent: true }), 0.045, 0.07, 0.021, 0, game);
    st.rotation.z = 0.2;
    // the tag on its string, hanging off one corner
    const tag = add(planeGeo(0.13, 0.08), tagMat, 0.15, 0.026, 0.02, 0, g);
    tag.rotation.x = -Math.PI / 2;
    tag.rotation.z = -0.35;
    // its string, back to the game's corner
    box(0.07, 0.004, 0.004, L(0xf4f1ea), 0.08, 0.027, 0.06, 0.5, g);
    const hit = { kind: 'note' as const, label: 'Pick it up', lines: [] as string[], read: undefined as Readable | undefined };
    const l: Lift = { g, up: 0, want: 0, onTable: true, tip, hit };
    lifts.push(l);
    heroToys.push({
      obj: g,
      hit,
      act: () => {
        if (l.want) return;
        lifts.forEach((o) => {
          if (o !== l && o.want) {
            o.want = 0;
            o.hit.label = 'Pick it up';
            o.hit.read = undefined;
          }
        });
        l.want = 1;
        hit.label = 'Read the price tag';
        const info = tagFor(item);
        hit.read = { title: 'The price tag', w: 300, h: 300, draw: (gg, w, h) => drawPriceTag(gg, w, h, info) };
        sfx.crinkle();
      },
    });
    heroToys.push({ obj: game, hit: { kind: 'item', item }, active: () => l.up > 0.8 });
    return { l, game, tag };
  };

  // ---- the folding tables, three on each lawn, the games laid out with care: nearest the drive first
  // (behind the side doors' aisle round the ring, so the doghouse and the playhouse stay clear)
  const TABLES: Array<[number, number, number]> = [
    [4.2, 18.1, 0.06],
    [-4.2, 18.1, -0.06],
    [5.2, 20.7, -0.05],
    [-5.2, 20.7, 0.05],
    [6.0, 23.2, 0.08],
    [-6.0, 23.2, -0.08],
  ];
  const PER = 12;
  const onTables = Math.min(items.length, TABLES.length * PER);
  const tableCount = Math.max(items.length ? 2 : 0, Math.ceil(onTables / PER));
  const tableTops: THREE.Group[] = [];
  TABLES.slice(0, tableCount).forEach(([x, z, ry]) => {
    // long side along the drive, so you browse walking up it
    const g = group(x, 0, z, Math.PI / 2 + ry);
    const stand = [box(1.8, 0.04, 0.8, L(0xf4f1ea), 0, 0.74, 0, 0, g)];
    [-0.8, 0.8].forEach((dx) => stand.push(box(0.04, 0.74, 0.7, L(0x8a8478), dx, 0.37, 0, 0, g)));
    dress('foldingtable', g, [1.8, 0.76, 0.8], [0, 0, 0], 0, stand);
    block(x, z, 0.42, 0.92, ry);
    tableTops.push(g);
  });
  const byPrice = [...items].sort((a, b) => (a.priceCents ?? 0) - (b.priceCents ?? 0) || a.title.localeCompare(b.title));
  // dealt round the tables in turn, so a few games spread out instead of crowding one
  byPrice.slice(0, onTables).forEach((item, i) => {
    const t = i % tableCount;
    const k = Math.floor(i / tableCount);
    const col = k % 6;
    const row = Math.floor(k / 6);
    // it tips up towards the drive, where you stand
    makeLift(item, tableTops[t], -0.7 + col * 0.28, 0.76, row ? 0.17 : -0.17, (rnd() - 0.5) * 0.25, STICKERS[(i + t) % STICKERS.length], TABLES[t][0] > 0 ? -1 : 1);
  });

  // ---- the box to dig through: the games that didn't fit on the tables, one at a time
  const rest = byPrice.slice(onTables);
  if (rest.length) {
    const g = group(-3.4, 0, 24.6, 0.3);
    box(0.8, 0.5, 0.6, kraft, 0, 0.25, 0, 0, g);
    box(0.82, 0.03, 0.06, L(0xd8c49a), 0, 0.5, 0, 0, g);
    [-1, 1].forEach((sd) => {
      const fl = box(0.8, 0.02, 0.28, kraftDark, 0, 0.5, sd * 0.42, 0, g);
      fl.rotation.x = sd * 0.9;
    });
    add(planeGeo(0.6, 0.22), new THREE.MeshLambertMaterial({ map: handSignTex(['MORE IN HERE'], YARD.kraft, YARD.ink, 160, 56), transparent: false }), 0, 0.3, -0.305, Math.PI, g);
    // the tops of more games sticking up out of it
    for (let k = 0; k < Math.min(6, rest.length); k++) box(0.17, 0.05, 0.24, L(boxesCol(k)), -0.28 + k * 0.11, 0.48, ((k * 7) % 3) * 0.08 - 0.08, 0, g).rotation.set(0.3, 0, (rnd() - 0.5) * 0.4);
    block(-3.4, 24.6, 0.45, 0.35, 0.3);
    let dug = -1;
    let shown: { l: Lift; game: THREE.Mesh } | null = null;
    const holder = new THREE.Group();
    holder.position.set(0, 0.9, 0);
    g.add(holder);
    const dig = () => {
      dug = (dug + 1) % rest.length;
      if (shown) {
        holder.remove(shown.l.g);
        lifts.splice(lifts.indexOf(shown.l), 1);
      }
      const made = makeLift(rest[dug], holder, 0, 0, 0, 0, STICKERS[dug % STICKERS.length]);
      shown = { l: made.l, game: made.game };
      // held up out of the box, standing
      made.l.onTable = false;
      made.l.g.rotation.x = Math.PI / 2 - 0.25;
      made.l.want = 1;
      made.l.up = 1;
      made.l.hit.label = 'Read the price tag';
      const info = tagFor(rest[dug]);
      made.l.hit.read = { title: 'The price tag', w: 300, h: 300, draw: (gg, w, h) => drawPriceTag(gg, w, h, info) };
      sfx.rustle();
    };
    heroToys.push({ obj: g, hit: { kind: 'note', label: `Dig through the box (${rest.length} more)`, lines: [] }, act: dig });
  }
  function boxesCol(k: number) {
    return [C.red, C.blue, C.yellow, C.green, C.pink, C.orange][k % 6];
  }

  // ---- the machine: the haggle wheel on a card table in the middle of the drive, the price gun beside it
  const WZ = 17.2;
  const wheelTable = group(0, 0, WZ, 0);
  box(1.1, 0.04, 0.7, L(C.pink), 0, 0.72, 0, 0, wheelTable);
  [-0.5, 0.5].forEach((dx) => [-0.3, 0.3].forEach((dz) => box(0.03, 0.72, 0.03, L(0x6b6458), dx, 0.36, dz, 0, wheelTable)));
  block(0, WZ, 0.6, 0.4);
  // the wheel stands at the table's back edge, its face to the gate; a leather clicker at the top
  const WR = 0.55;
  const wheelPost = box(0.06, 0.62, 0.06, L(0x6b6458), 0, 1.04, 0.24, 0, wheelTable);
  void wheelPost;
  const wheel = new THREE.Group();
  wheel.position.set(0, 0.74 + WR + 0.08, 0.2);
  wheel.rotation.y = Math.PI;
  wheelTable.add(wheel);
  const wheelTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    WHEEL.forEach((label, k) => {
      const a0 = -Math.PI / 2 + (k / WHEEL.length) * Math.PI * 2;
      const a1 = a0 + (Math.PI * 2) / WHEEL.length;
      g.fillStyle = WHEEL_COLS[k];
      g.beginPath();
      g.moveTo(128, 128);
      g.arc(128, 128, 124, a0, a1);
      g.closePath();
      g.fill();
      g.strokeStyle = YARD.ink;
      g.lineWidth = 3;
      g.stroke();
      g.save();
      g.translate(128, 128);
      g.rotate((a0 + a1) / 2);
      g.fillStyle = k === 0 || k === 2 ? '#ffffff' : YARD.ink;
      g.font = `bold ${label.length > 6 ? 13 : 18}px "Comic Sans MS", "Marker Felt", sans-serif`;
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      g.fillText(label, 116, 0);
      g.restore();
    });
    g.fillStyle = '#fdf6e3';
    g.beginPath();
    g.arc(128, 128, 18, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const disc = add(new THREE.CircleGeometry(WR, 32), new THREE.MeshBasicMaterial({ map: wheelTex, fog: false }), 0, 0, 0.035, 0, wheel);
  add(new THREE.CylinderGeometry(WR + 0.02, WR + 0.02, 0.04, 32), L(C.ink), 0, 0, 0, 0, wheel).rotation.x = Math.PI / 2;
  // pegs round the rim the clicker catches on
  for (let k = 0; k < WHEEL.length; k++) {
    const a = (k / WHEEL.length) * Math.PI * 2;
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 6), L(0xd8d4c8), Math.sin(a) * (WR - 0.03), Math.cos(a) * (WR - 0.03), 0.05, 0, disc).rotation.x = Math.PI / 2;
  }
  const clicker = new THREE.Group();
  clicker.position.set(0, wheel.position.y + WR + 0.04, 0.12);
  wheelTable.add(clicker);
  box(0.05, 0.14, 0.02, L(0x7a4a2a), 0, -0.07, 0, 0, clicker);
  box(0.04, 0.12, 0.04, L(0x6b6458), 0, 0.02, 0.08, 0, clicker);
  // the price gun, lying on the table, pointing at the box on the drive
  const gun = group(0.34, 0.74, -0.1, 0);
  wheelTable.add(gun);
  box(0.2, 0.1, 0.06, L(C.orange), 0, 0.08, 0, 0, gun);
  box(0.05, 0.12, 0.05, L(C.orange), -0.06, 0.0, 0, 0, gun).rotation.z = 0.3;
  add(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 12), L(0xffffff), 0.04, 0.1, 0, 0, gun).rotation.x = Math.PI / 2;

  // ---- the big cardboard box on the drive round the pedestal: its flaps open and the game comes up out of it
  const BOXH = 1.0;
  const BW = 0.74;
  {
    const t = new THREE.Group();
    t.position.set(PX, 0, PZ);
    room.add(t);
    [-1, 1].forEach((sd) => {
      box(BW, BOXH, 0.02, kraft, 0, BOXH / 2, sd * (BW / 2), 0, t);
      box(0.02, BOXH, BW, kraft, sd * (BW / 2), BOXH / 2, 0, 0, t);
    });
    // packing tape down its sides
    [-1, 1].forEach((sd) => box(0.12, BOXH, 0.025, L(0xd8c49a), 0, BOXH / 2, sd * (BW / 2), 0, t));
    block(PX, PZ, BW / 2 + 0.04, BW / 2 + 0.04);
  }
  const flaps: Array<{ p: THREE.Group; axis: 'x' | 'z'; s: number }> = [];
  (
    [
      [0, -1, 'x'],
      [0, 1, 'x'],
      [-1, 0, 'z'],
      [1, 0, 'z'],
    ] as Array<[number, number, 'x' | 'z']>
  ).forEach(([sx, sz, axis]) => {
    const p = group(PX + (sx * BW) / 2, BOXH, PZ + (sz * BW) / 2, 0);
    if (axis === 'x') box(BW, 0.015, BW / 2, kraftDark, 0, 0, (-sz * BW) / 4, 0, p);
    else box(BW / 2, 0.015, BW, kraftDark, (-sx * BW) / 4, 0, 0, 0, p);
    flaps.push({ p, axis, s: axis === 'x' ? sz : sx });
  });
  let flapOpen = 0;
  let flapWant = 0;
  // the sticker the gun fires: flies from the table to the box's front
  const flyer = add(new THREE.CircleGeometry(0.07, 14), new THREE.MeshBasicMaterial({ map: stickerTex('SOLD!', YARD.orange), transparent: true, side: THREE.DoubleSide }), 0, -5, 0, Math.PI);
  flyer.visible = false;
  // a puff of dot stickers when the game comes up
  const confetti = Array.from({ length: 24 }, (_, k) => {
    const m = add(new THREE.CircleGeometry(0.035, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(STICKERS[k % STICKERS.length]), side: THREE.DoubleSide }), PX, -5, PZ);
    m.visible = false;
    return { m, v: new THREE.Vector3(), spin: 0 };
  });

  // ---- the run: spin the wheel. It ticks round and lands; the price gun fires a sticker onto the box; the garage
  // door rattles down and up; the box's flaps pop and the game rises out of it. Pick: unchanged (best reviewed).
  pedGate.on = true;
  const RUN = 9.4;
  const REVEAL = 8.6;
  const LAND = 4.0;
  let runT = -1;
  let given: StoreItem | undefined;
  let spinFrom = 0;
  let spinTo = 0;
  let landed = 0;
  const segA = (Math.PI * 2) / WHEEL.length;
  const startRun = () => {
    if (runT >= 0) return;
    runT = 0;
    pedGate.sink?.();
    flapWant = 0;
    flyer.visible = false;
    landed = Math.floor(rnd() * WHEEL.length);
    spinFrom = disc.rotation.z;
    // whole turns, then segment `landed` under the clicker at the top
    const base = spinFrom - (spinFrom % (Math.PI * 2));
    spinTo = base + Math.PI * 2 * 5 + landed * segA + segA / 2;
    sfx.whirr();
  };
  pedGate.start = startRun;
  heroToys.push({ obj: wheel, hit: { kind: 'note', label: 'Spin the wheel', lines: [] }, active: () => runT < 0, act: startRun });
  let lastFlap = -1;
  const tickFlaps = (r: number) => {
    if (r >= 0 && lastFlap < 0) board.flapTo([WHY_ROOMS[ri].name, 'HAGGLING. PLEASE HOLD', `${items.length} FOR SALE`]);
    if (r >= LAND && lastFlap < LAND) board.flapTo([WHY_ROOMS[ri].name, `THE WHEEL SAYS: ${WHEEL[landed]}`.slice(0, 28), 'SOLD!']);
    if (r >= REVEAL && lastFlap < REVEAL && given) board.flapTo([WHY_ROOMS[ri].name, rows[1], `SOLD: ${shortT(given.title)}`.slice(0, 28)]);
    lastFlap = r;
  };

  // ---- toys: the SALE sign by the gate with the price gun on its post
  const SIGN: [number, number] = [-2.9, 13.7];
  const SIGN_RY = 0.9;
  /** A point on something's front (local x, y, z in its group at (gx, gz) turned ry), for a sticker. */
  const front = (gx: number, gz: number, ry: number, lx: number, y: number, lz: number) => ({ x: gx + Math.cos(ry) * lx + Math.sin(ry) * lz, y, z: gz - Math.sin(ry) * lx + Math.cos(ry) * lz, ry });
  {
    const g = group(SIGN[0], 0, SIGN[1], SIGN_RY);
    box(0.06, 1.3, 0.06, L(0x8a6a3a), 0, 0.65, 0, 0, g);
    const card = box(0.9, 0.42, 0.03, [white, white, white, white, L(0xffffff, { map: handSignTex(['SALE'], '#ffffff', YARD.red, 192, 90) }), white], 0, 1.2, 0.04, 0, g);
    card.rotation.z = -0.05;
    block(SIGN[0], SIGN[1], 0.2, 0.2);
  }
  const handGun = group(SIGN[0] + Math.sin(SIGN_RY) * 0.06 + Math.cos(SIGN_RY) * 0.1, 0.9, SIGN[1] + Math.cos(SIGN_RY) * 0.06 - Math.sin(SIGN_RY) * 0.1, SIGN_RY);
  box(0.18, 0.09, 0.05, L(C.orange), 0, 0, 0, 0, handGun);
  box(0.05, 0.12, 0.05, L(C.orange), -0.05, -0.08, 0, 0, handGun).rotation.z = 0.3;
  add(new THREE.CylinderGeometry(0.035, 0.035, 0.055, 12), L(0xffffff), 0.04, 0.02, 0, 0, handGun).rotation.x = Math.PI / 2;
  // what it can hit: spots on things round the yard (the furthest last)
  type Spot = { x: number; y: number; z: number; ry: number };
  const spots: Spot[] = [];
  const stuck: Array<{ m: THREE.Mesh; t: number; from: THREE.Vector3; to: THREE.Vector3 }> = [];
  let shots = 0;
  heroToys.push({
    obj: handGun,
    hit: { kind: 'note', label: 'The price gun', lines: [] },
    act: () => {
      const order = [...spots].sort((a, b) => Math.hypot(a.x - SIGN[0], a.z - SIGN[1]) - Math.hypot(b.x - SIGN[0], b.z - SIGN[1]));
      const sp = order[shots % order.length];
      const text = GUN_PRICES[shots % GUN_PRICES.length];
      const m = add(new THREE.CircleGeometry(0.11, 16), new THREE.MeshBasicMaterial({ map: stickerTex(text, STICKERS[shots % STICKERS.length]), transparent: true, side: THREE.DoubleSide }), 0, 0, 0, sp.ry);
      m.rotation.z = (rnd() - 0.5) * 0.6;
      stuck.push({ m, t: 0, from: handGun.position.clone(), to: new THREE.Vector3(sp.x, sp.y, sp.z) });
      // twelve at most: the oldest peels off
      if (stuck.length > 12) {
        const old = stuck.shift()!;
        room.remove(old.m);
      }
      shots++;
      sfx.tick(1.6);
      window.setTimeout(() => sfx.thump(), 300);
    },
  });

  // ---- the lemonade stand by the gate: pour a cup; five and it's sold out
  const LEM: [number, number] = [2.9, 13.6];
  const LEM_RY = -0.9;
  const cups: THREE.Mesh[] = [];
  let poured = 0;
  let soldOutT = -1;
  const soldOut = new THREE.Group();
  {
    const g = group(LEM[0], 0, LEM[1], LEM_RY);
    box(1.0, 0.8, 0.5, L(C.yellow), 0, 0.4, 0, 0, g);
    box(1.06, 0.04, 0.56, white, 0, 0.82, 0, 0, g);
    add(planeGeo(0.8, 0.3), new THREE.MeshLambertMaterial({ map: handSignTex(['LEMONADE 5¢'], '#ffffff', YARD.red, 200, 72) }), 0, 0.5, 0.26, 0, g);
    [-0.46, 0.46].forEach((dx) => box(0.04, 0.9, 0.04, white, dx, 1.27, -0.2, 0, g));
    const aw = new THREE.CanvasTexture(
      (() => {
        const c = document.createElement('canvas');
        c.width = 32;
        c.height = 8;
        const gg = c.getContext('2d')!;
        for (let x = 0; x < 32; x += 8) {
          gg.fillStyle = '#ffffff';
          gg.fillRect(x, 0, 4, 8);
          gg.fillStyle = YARD.pink;
          gg.fillRect(x + 4, 0, 4, 8);
        }
        return c;
      })(),
    );
    aw.magFilter = THREE.NearestFilter;
    const awning = box(1.1, 0.04, 0.6, L(0xffffff, { map: aw }), 0, 1.72, 0.0, 0, g);
    awning.rotation.x = 0.25;
    // the pitcher, and the cups lining up
    const pitcher = add(new THREE.CylinderGeometry(0.07, 0.08, 0.22, 12), new THREE.MeshLambertMaterial({ color: 0xfff27a, transparent: true, opacity: 0.85 }), -0.3, 0.95, 0, 0, g);
    for (let k = 0; k < 5; k++) {
      const c = add(new THREE.CylinderGeometry(0.035, 0.028, 0.09, 8), L(0xffffff), -0.1 + k * 0.1, 0.885, 0.1, 0, g);
      c.visible = false;
      cups.push(c);
    }
    soldOut.position.set(0.15, 1.05, 0.12);
    g.add(soldOut);
    add(planeGeo(0.5, 0.22), new THREE.MeshLambertMaterial({ map: handSignTex(['SOLD OUT', 'BACK TOMORROW'], '#ffffff', YARD.ink, 160, 72) }), 0, 0, 0, 0, soldOut);
    soldOut.visible = false;
    block(LEM[0], LEM[1], 0.55, 0.32, LEM_RY);
    heroToys.push({
      obj: g,
      hit: { kind: 'note', label: 'Pour a lemonade', lines: [] },
      active: () => soldOutT < 0,
      act: () => {
        if (poured >= 5) return;
        cups[poured++].visible = true;
        pitcher.rotation.z = 0.8;
        window.setTimeout(() => (pitcher.rotation.z = 0), 500);
        sfx.pour();
        window.setTimeout(() => sfx.coin(), 600);
        if (poured >= 5) {
          soldOutT = 0;
          soldOut.visible = true;
        }
      },
    });
    spots.push(front(LEM[0], LEM[1], LEM_RY, -0.25, 0.3, 0.27));
  }

  // ---- the sprinkler on the left lawn: click and it ticks across the grass and back
  const SPR: [number, number] = [7.6, 26.1];
  let sprT = -1;
  const drops = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: 0xd8f2ff }), 60);
  drops.count = 0;
  room.add(drops);
  const head = group(SPR[0], 0, SPR[1], 0);
  {
    add(new THREE.CylinderGeometry(0.1, 0.12, 0.05, 10), L(0x3a8a3a), 0, 0.025, 0, 0, head);
    box(0.36, 0.03, 0.04, L(0xffd60a), 0, 0.09, 0, 0, head);
    box(0.02, 0.06, 0.02, L(0x6b6458), 0, 0.06, 0, 0, head);
    // its hose, off to the garage
    const hose = add(new THREE.TorusGeometry(0.6, 0.015, 4, 16, Math.PI), L(0x3a8a3a), 0.6, 0.015, 0, 0);
    hose.rotation.x = -Math.PI / 2;
    head.add(hose);
    heroToys.push({
      obj: head,
      hit: { kind: 'note', label: 'Turn on the sprinkler', lines: [] },
      active: () => sprT < 0,
      act: () => {
        sprT = 0;
        sfx.water();
      },
    });
  }

  // ---- the odds and ends that make it a yard: a lawn flamingo, a gnome, a bike, a cooler, Bob's lawn chair; Sam's
  // yard models (garage-*)
  {
    const fl = group(-6.1, 0, 16.9, 0.4);
    box(0.012, 0.6, 0.012, L(0x3a3530), 0, 0.3, 0, 0, fl);
    add(new THREE.SphereGeometry(0.14, 8, 6), L(C.pink), 0, 0.68, 0, 0, fl).scale.set(1.3, 0.8, 0.7);
    const neck = box(0.04, 0.26, 0.04, L(C.pink), 0.12, 0.82, 0, 0, fl);
    neck.rotation.z = -0.4;
    add(new THREE.SphereGeometry(0.05, 6, 4), L(C.pink), 0.17, 0.96, 0, 0, fl);
    spots.push({ x: -5.9, y: 0.7, z: 16.9, ry: Math.PI / 2 });
    const gn = group(6.0, 0, 16.5, -0.3);
    box(0.16, 0.18, 0.14, L(C.blue), 0, 0.09, 0, 0, gn);
    add(new THREE.SphereGeometry(0.07, 8, 6), L(0xf1c27d), 0, 0.23, 0, 0, gn);
    add(new THREE.ConeGeometry(0.08, 0.2, 8), L(C.red), 0, 0.37, 0, 0, gn);
    add(new THREE.ConeGeometry(0.06, 0.1, 8), L(0xffffff), 0, 0.17, 0.05, 0, gn).rotation.x = Math.PI;
    spots.push({ x: 5.91, y: 0.12, z: 16.5, ry: -Math.PI / 2 });
    // a kids' bike on its stand
    const bk = group(6.6, 0, 18.0, -0.6);
    const bikeStand = [-0.3, 0.3].map((dx) => add(new THREE.TorusGeometry(0.2, 0.025, 6, 16), L(C.ink), dx, 0.22, 0, 0, bk));
    bikeStand.push(box(0.6, 0.04, 0.04, L(C.red), 0, 0.36, 0, 0, bk), box(0.04, 0.3, 0.04, L(C.red), 0.22, 0.42, 0, 0, bk), box(0.14, 0.04, 0.08, L(C.ink), -0.22, 0.5, 0, 0, bk));
    const bars = box(0.24, 0.03, 0.04, L(0xc0c4c8), 0.24, 0.58, 0, 0, bk);
    bars.rotation.y = Math.PI / 2;
    bikeStand.push(bars);
    dress('garage-bike', bk, [1.2, 0.72, 0.47], [0, 0, 0], 0, bikeStand, { uniform: true });
    block(6.6, 18.0, 0.4, 0.2, -0.6);
    spots.push({ x: 6.55, y: 0.4, z: 18.0, ry: -Math.PI / 2 });
    // a cooler, and a lawn chair in the garage door with the cash box by it (Bob's spot)
    {
      const co = group(-6.0, 0, 17.8, 0.4);
      dress('garage-cooler', co, [0.5, 0.48, 0.36], [0, 0, 0], 0, [box(0.5, 0.36, 0.32, L(C.blue), 0, 0.18, 0, 0, co), box(0.52, 0.06, 0.34, white, 0, 0.39, 0, 0, co)], { uniform: true });
    }
    block(-6.0, 17.8, 0.28, 0.2, 0.4);
    spots.push({ x: -5.73, y: 0.22, z: 17.9, ry: Math.PI / 2 + 0.4 });
    // Sam's yard things: a lawnmower left out by the garage, a trash can round its side, a shade tree in the back
    // corner, and two planters along the front fence either side of the gate (flowers, and vegetables)
    (
      [
        ['garage-lawnmower', -5.4, 25.6, 0.9, 0.78, 0.45, 0.4],
        ['garage-trashcan', 4.85, 26.3, -0.3, 1.05, 0.3, 0.3],
        ['garage-tree', -8.3, 25.0, 0.6, 4.6, 0.3, 0.3],
        ['garage-flowerplanter', -5.3, 13.0, 0, 0.9, 0.62, 0.3],
        ['garage-raisedvegplanter', 5.3, 13.0, 0, 0.8, 0.9, 0.28],
      ] as Array<[string, number, number, number, number, number, number]>
    ).forEach(([file, x, z, r, h, bw, bd]) => {
      const g = group(x, 0, z, r);
      const stub = file === 'garage-tree' ? [box(0.3, 2.2, 0.3, L(0x7a4a22), 0, 1.1, 0, 0, g), add(new THREE.IcosahedronGeometry(1.6, 0), L(0x4fa63a), 0, 3.0, 0, 0, g)] : [box(bw * 2, h * 0.7, bd * 2, L(0x8a8478), 0, h * 0.35, 0, 0, g)];
      dress(file, g, [h, h, h], [0, 0, 0], 0, stub, { uniform: true });
      block(x, z, bw, bd, r);
    });
    const ch = group(3.0, 0, 24.3, Math.PI + 0.4);
    const web = new THREE.CanvasTexture(
      (() => {
        const c = document.createElement('canvas');
        c.width = c.height = 16;
        const gg = c.getContext('2d')!;
        for (let i = 0; i < 16; i += 4) {
          gg.fillStyle = i % 8 ? '#ffffff' : '#1f6fd1';
          gg.fillRect(i, 0, 4, 16);
          gg.fillRect(0, i, 16, 2);
        }
        return c;
      })(),
    );
    web.magFilter = THREE.NearestFilter;
    const webM = L(0xffffff, { map: web });
    box(0.56, 0.04, 0.5, webM, 0, 0.36, 0, 0, ch);
    const back = box(0.56, 0.6, 0.04, webM, 0, 0.66, 0.26, 0, ch);
    back.rotation.x = -0.25;
    [-0.28, 0.28].forEach((dx) => {
      box(0.03, 0.36, 0.03, L(0xc0c4c8), dx, 0.18, -0.2, 0, ch);
      box(0.03, 0.36, 0.03, L(0xc0c4c8), dx, 0.18, 0.22, 0, ch);
      box(0.04, 0.04, 0.48, L(0xc0c4c8), dx, 0.56, 0, 0, ch);
    });
    block(3.0, 24.3, 0.32, 0.3, Math.PI + 0.4);
    // the cash box on the card table by it
    box(0.6, 0.04, 0.5, L(0xf4f1ea), 3.5, 0.7, 25.1);
    [-0.25, 0.25].forEach((dx) => box(0.03, 0.7, 0.03, L(0x6b6458), 3.5 + dx, 0.35, 25.1));
    box(0.28, 0.12, 0.2, L(0x6b7a8a), 3.5, 0.78, 25.1);
    block(3.5, 25.1, 0.32, 0.28);
    spots.push({ x: 3.5, y: 0.79, z: 24.99, ry: Math.PI });
    // the SALE sign and the doghouse's roof, the garage's side
    spots.push(front(SIGN[0], SIGN[1], SIGN_RY, 0.3, 1.1, 0.065));
    spots.push({ x: GH + 0.09, y: 1.4, z: GZ + 0.8, ry: Math.PI / 2 });
    spots.push({ x: -GH - 0.09, y: 1.2, z: GZ + 1.2, ry: -Math.PI / 2 });
    spots.push({ x: 0.3, y: 0.95, z: WZ - 0.36, ry: Math.PI });
    spots.push({ x: PX + 0.2, y: 0.4, z: PZ - BW / 2 - 0.02, ry: Math.PI });
  }

  // ---- Bob's beat: up and down the drive with his visor and the cash box, round the tables
  {
    const prop = new THREE.Group();
    box(0.28, 0.12, 0.2, L(0x6b7a8a), 0.32, 0.95, 0.08, 0, prop);
    box(0.1, 0.03, 0.04, L(0x3a3530), 0.32, 1.02, 0.08, 0, prop);
    // the visor's green brim
    const brim = box(0.26, 0.015, 0.14, new THREE.MeshLambertMaterial({ color: 0x00897b, transparent: true, opacity: 0.8 }), 0, 1.78, 0.16, 0, prop);
    brim.rotation.x = 0.2;
    beats[ri] = {
      path: ([[1.6, 14.6], [1.8, 19.0], [3.6, 21.8], [2.2, 24.2], [-2.2, 24.2], [-3.4, 21.6], [-1.8, 18.6], [-1.6, 14.6]] as Array<[number, number]>).map(([x, z]) => toWorld(x, z)),
      prop,
      machine: toWorld(0.9, WZ - 0.6),
      run: () => runT,
      greet: [
        `The garage sale. ${items.length} ${items.length === 1 ? 'game' : 'games'}, every one under ten dollars. Make me an offer. Use the wheel.`,
        "Everything's priced to go. I straighten the tables. Nobody's touched them. I straighten them anyway.",
        "The lemonade's five cents. I'm not allowed to drink it. That's the rule.",
      ],
    };
  }

  roomTicks.push({
    room,
    tick: (dt, t) => {
      const d = Math.min(dt, 0.1);
      const r = runT;
      if (r >= 0) {
        runT += d;
        const now = runT;
        // the wheel: fast, then slowing, landing at LAND; the clicker catches each peg
        const k = Math.min(1, now / LAND);
        const e = 1 - Math.pow(1 - k, 3);
        const was = disc.rotation.z;
        disc.rotation.z = spinFrom + (spinTo - spinFrom) * e;
        if (Math.floor(disc.rotation.z / segA) !== Math.floor(was / segA)) {
          clicker.rotation.x = -0.5;
          sfx.tick(1.2 + (1 - k) * 0.6);
        }
        if (r < LAND && now >= LAND) sfx.ding();
        // the price gun fires: a sticker arcs over to the box and sticks
        if (now >= 5.5 && now < 6.1) {
          const u = (now - 5.5) / 0.6;
          const from = new THREE.Vector3(0.38, 0.86, WZ - 0.1);
          const to = new THREE.Vector3(PX + 0.18, 0.62, PZ - BW / 2 - 0.02);
          flyer.visible = true;
          flyer.position.lerpVectors(from, to, u);
          flyer.position.y += Math.sin(u * Math.PI) * 0.5;
          if (r < 5.5) sfx.tick(1.8);
        }
        if (r < 6.1 && now >= 6.1) {
          flyer.position.set(PX + 0.18, 0.62, PZ - BW / 2 - 0.02);
          sfx.thump();
        }
        // the garage door rattles down and back up
        if (r < 7.0 && now >= 7.0) sfx.garage();
        if (now >= 7.0 && now < 8.2) {
          const u = (now - 7.0) / 1.2;
          garageDoor.rotation.x = Math.sin(u * Math.PI) * 0.35 + Math.sin(now * 40) * 0.02 * Math.sin(u * Math.PI);
        } else garageDoor.rotation.x = 0;
        if (r < 8.0 && now >= 8.0) {
          flapWant = 1;
          sfx.tear();
        }
        if (r < REVEAL && now >= REVEAL) {
          const others = items.filter((it) => it !== given);
          given = given === undefined ? (pedestalPick(def.id, items, null) ?? items[0]) : (others[Math.floor(rnd() * others.length)] ?? given);
          if (given) pedGate.reveal?.(given);
          confetti.forEach((c) => {
            c.m.visible = true;
            c.m.position.set(PX, BOXH + 0.2, PZ);
            c.v.set((rnd() - 0.5) * 2.2, 2.4 + rnd() * 1.6, (rnd() - 0.5) * 2.2);
            c.spin = (rnd() - 0.5) * 12;
          });
          sfx.land();
        }
        if (now >= RUN) runT = -1;
      }
      tickFlaps(r);
      const run = runT >= 0;
      clicker.rotation.x += (0 - clicker.rotation.x) * Math.min(1, d * 12);
      // the box's flaps
      flapOpen += (flapWant - flapOpen) * Math.min(1, d * 4);
      flaps.forEach(({ p, axis, s }) => {
        if (axis === 'x') p.rotation.x = s * flapOpen * 2.1;
        else p.rotation.z = -s * flapOpen * 2.1;
      });
      // the confetti of stickers falls and settles on the drive
      confetti.forEach((c) => {
        if (!c.m.visible) return;
        c.v.y -= 6 * d;
        c.m.position.addScaledVector(c.v, d);
        c.m.rotation.x += c.spin * d;
        c.m.rotation.y += c.spin * 0.7 * d;
        if (c.m.position.y <= 0.015) {
          c.m.position.y = 0.015;
          c.v.set(0, 0, 0);
          c.spin = 0;
          c.m.rotation.set(-Math.PI / 2, 0, c.m.rotation.z);
        }
      });
      // the string lights: a slow twinkle, chasing during a run
      const rate = run ? 10 : 0.6;
      if (Math.floor(t * rate) !== Math.floor((t - d) * rate)) bulbs.forEach((b, i) => (b.material = (i + Math.floor(t * rate)) % (run ? 3 : 7) === 0 ? bulbDim : bulbOn));
      // the clouds drift across and wrap round
      clouds.forEach((c) => {
        c.g.position.x += c.sp * d * 3;
        const lim = halfAt(c.z) - 1.2;
        if (c.g.position.x > lim) c.g.position.x = -lim;
        if (c.g.position.x < -lim) c.g.position.x = lim;
      });
      // lifted games stand up off the table, tag and all; put down ones lie back
      lifts.forEach((l) => {
        l.up += (l.want - l.up) * Math.min(1, d * 6);
        if (l.onTable) {
          // on a table: tip up towards you and rise a little
          l.g.rotation.x = l.up * 1.2 * l.tip;
          l.g.position.y = 0.76 + l.up * 0.12;
        }
      });
      // price gun stickers in flight
      stuck.forEach((s) => {
        if (s.t >= 1) return;
        s.t = Math.min(1, s.t + d * 2.2);
        s.m.position.lerpVectors(s.from, s.to, s.t);
        s.m.position.y += Math.sin(s.t * Math.PI) * 0.6;
      });
      // the lemonade sells out, and comes back after a while
      if (soldOutT >= 0) {
        soldOutT += d;
        if (soldOutT > 40) {
          soldOutT = -1;
          poured = 0;
          soldOut.visible = false;
          cups.forEach((c) => (c.visible = false));
        }
      }
      // the sprinkler: its arm sweeps across and back for eight seconds, a fan of drops off its end
      if (sprT >= 0) {
        sprT += d;
        const sweep = Math.sin(sprT * 1.6) * 1.1;
        head.rotation.y = sweep;
        if (Math.floor(sprT * 6) !== Math.floor((sprT - d) * 6)) sfx.tick(2.2);
        const m = new THREE.Matrix4();
        const n = 60;
        for (let i = 0; i < n; i++) {
          const u = ((i / n + sprT * 0.9) % 1) * 1.0;
          const a = sweep + Math.PI + (i % 5) * 0.06 - 0.12;
          const dist = u * 1.5;
          m.makeTranslation(SPR[0] + Math.sin(a) * dist, 0.12 + Math.sin(u * Math.PI) * 1.3, SPR[1] + Math.cos(a) * dist);
          drops.setMatrixAt(i, m);
        }
        drops.count = sprT < 8 ? n : 0;
        drops.instanceMatrix.needsUpdate = true;
        if (sprT > 8.4) {
          sprT = -1;
          head.rotation.y = 0;
        }
      }
    },
  });
}
