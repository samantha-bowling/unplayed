import * as THREE from 'three';
import type { StoreItem } from '../../data/inventory';
import { type CrowdCounts, libraryCounts } from '../../data/libraryCounts';
import type { Readable } from '../../engine/readable';
import { sfx } from '../../engine/sfx';
import { pedestalPick, WHY_ROOMS } from '../../lib/backlogRooms';
import {
  chalkTex,
  drawPriceTag,
  FENCE_TILE,
  fenceTex,
  GARAGE,
  handSignTex,
  LOOK,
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
import { yardGround } from '../yardPaint';
import { hopscotch } from './hopscotch';
import { yardSun } from './yardSun';
import { leafy } from './yardGreens';
import { glowTex } from './partyCake';
import { movingBoxTex, stockShelf, wheelBackTex } from './garageClutter';
import { flamingo, lemonadeStand } from './yardThings';
import { saleOutfit } from './bobGear';
import { buildCardTable, buildYardChair } from './yardChair';
import { buildBirds, type CloudKind, softCloudTex } from './yardSky';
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
 * sign's post, the sprinkler, the lemonade stand. The way in (a picket gate under a heap of sale finds) and the two side
 * doors (a doghouse, a playhouse) are in backlog.ts.
 */
export function* buildUnderTen(kit: RoomKit): Generator<void> {
  const { APOTHEM_OUT, L, SHOP_Z, WEDGE_H, add, beats, block, box, def, dress, gameBox, glow, group, halfAt, heroToys, inward, items, pedGate, planeGeo, pool, prop, propEnd, propStart, ri, rnd, room, roomTicks, toWorld } = kit;
  const GZ = GARAGE.z;
  const GH = GARAGE.half;
  const [PX, PZ] = GARAGE.ped;
  const white = L(C.white);
  const kraft = L(C.kraft);
  const kraftDark = L(0xa87a44);
  const flat = (geo: THREE.BufferGeometry) => {
    geo.rotateX(-Math.PI / 2);
    return geo;
  };

  const SUN = new THREE.Vector3(...LOOK.sun).normalize();
  const inside = L(0x16301a);
  const BUSHES: Array<[number, number, number]> = [
    [0x1c3f1e, 0x3f7030, 0x86a84c],
    [0x1f3a1c, 0x4a6a2e, 0x94a650],
    [0x173a26, 0x2f6a40, 0x6fa262],
  ];
  // ---- the ground: lawn all over, the driveway down the middle, the garage's slab, curbs along the drive
  {
    kit.lampLit({ depth: LOOK.dim, dark: LOOK.haze, house: LOOK.house, wash: (_t, c) => void c.setHex(LOOK.wash) });
    const { geo, map } = yardGround([[6.6, 22.2, 1.6], [-6.6, 24.6, 1.5], [4.7, 17.3, 0.7], [-5.6, 19.0, 0.8]]);
    const under = yardSun(kit, geo, { from: LOOK.sun, shade: LOOK.shade, strength: LOOK.strength });
    under.skip.add(under.shade);
    under.skip.add(add(geo, L(0xffffff, { map, color: new THREE.Color(...LOOK.lit) }), 0, 0.004, 0));
    // an oil stain where the car usually is, and chalk on the drive
    prop('oil-stain', 'oil stain', () => add(flat(new THREE.PlaneGeometry(1.4, 1.0)), new THREE.MeshLambertMaterial({ map: oilTex(), transparent: true, depthWrite: false }), 0.6, 0.01, 22.6));
    (
      [
        ['hopscotch', -1.4, 15.2, 1.6, 0.1],
        ['sun', 1.4, 14.6, 1.3, -0.2],
        ['squiggle', 1.2, 18.6, 1.4, 0.5],
      ] as Array<['hopscotch' | 'sun' | 'squiggle', number, number, number, number]>
    ).forEach(([k, x, z, s, ry]) =>
      prop(`chalk-${k}`, `chalk ${k}`, () => {
        const m = add(flat(new THREE.PlaneGeometry(s, s)), new THREE.MeshLambertMaterial({ map: chalkTex(k), transparent: true, depthWrite: false }), x, 0.011, z);
        m.rotation.y = ry;
        if (k === 'hopscotch') roomTicks.push({ room, tick: hopscotch(m, s, kit.you) });
      }),
    );
  }

  yield;
  // ---- the fence along the side walls and the back (sky above it is the walls' own paint), shrubs over its top
  {
    const fT = fenceTex();
    const fenceAlong = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const t = fT.clone();
      t.repeat.set(len / FENCE_TILE[0], 1);
      // the boards line up with the side doors' fences (backlog.ts paints those by how far along the wall they are)
      const along = Math.sign(x0) * (Math.abs(x0) * Math.sin(Math.PI / 8) + z0 * Math.cos(Math.PI / 8));
      t.offset.x = along / FENCE_TILE[0];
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
    // shrubs poking over the fence: low green clumps pressed flat against the wall, so none come out in the party
    // room on its other side
    const leaf = [L(0x3f8f2f), L(0x4fa63a), L(0x2f7a22)];
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const over: THREE.Mesh[] = [];
    [-1, 1].forEach((sd) => {
      for (let z = SHOP_Z + 1.2; z < APOTHEM_OUT - 0.6; z += 2.3 + rnd() * 1.2) {
        if (z > gapA - 0.6 && z < gapB + 0.6) continue;
        const n = 2 + Math.floor(rnd() * 3);
        for (let k = 0; k < n; k++) {
          const s = 0.35 + rnd() * 0.3;
          const sz = z + (k - n / 2) * 0.4;
          const press = group(sd * (halfAt(sz) - (s * 0.4 + 0.06) / Math.cos(Math.PI / 8)), GARAGE.fenceH + s * 0.4, sz, inward(sd));
          press.scale.z = 0.4;
          const m = add(geo, leaf[(k + Math.floor(z)) % 3], 0, 0, 0, 0, press);
          m.scale.set(s, s, s * 0.7);
          m.rotation.set(rnd(), rnd(), rnd());
          m.material = inside;
          over.push(m);
        }
      }
    });
    leafy(room, over, { greens: BUSHES[0], sun: SUN, seed: 31, size: 0.2, per: 60, room });
  }

  yield;
  // ---- a few bushes along the fence (Sam: sparingly), round clumps of leaves sat on the lawn
  {
    const leaves = [L(0x2f7a22, { flatShading: true }), L(0x3f8f2f, { flatShading: true }), L(0x56a438, { flatShading: true })];
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const wallIn = (sd: number, z: number, inset: number) => sd * (halfAt(z) - inset);
    (
      [
        [wallIn(1, 13.5, 0.75), 13.5, 0.62],
        [wallIn(1, 19.4, 0.8), 19.4, 0.7],
        [wallIn(1, 23.0, 0.85), 23.0, 0.66],
        [9.9, APOTHEM_OUT - 0.75, 0.72],
        [wallIn(-1, 13.5, 0.75), 13.5, 0.6],
        [wallIn(-1, 20.0, 0.85), 20.0, 0.74],
        [-6.7, APOTHEM_OUT - 0.7, 0.6],
      ] as Array<[number, number, number]>
    ).forEach(([x, z, r], i) =>
      prop(`bush-${i + 1}`, `bush ${i + 1}`, () => {
        const n = 4 + (i % 3);
        const lumps: THREE.Mesh[] = [];
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + i;
          const out = k === 0 ? 0 : r * (0.45 + rnd() * 0.2);
          const s = r * (k === 0 ? 0.75 : 0.5 + rnd() * 0.15);
          // (kept off the side wall, so none of its leaves come out in the room next door)
          const mz = z + Math.sin(a) * out * 0.8;
          const reach = halfAt(mz) - (s + 0.05) / Math.cos(Math.PI / 8);
          const mx = Math.max(-reach, Math.min(reach, x + Math.cos(a) * out));
          const m = add(geo, leaves[k === 0 ? 1 : (k + i) % 3], mx, s * 0.8 + (k === 0 ? r * 0.25 : 0), mz);
          m.scale.set(s, s * 0.85, s);
          m.rotation.set(rnd() * 3, rnd() * 3, 0);
          m.material = inside;
          lumps.push(m);
        }
        leafy(lumps[0].parent!, lumps, { greens: BUSHES[i % 3], sun: SUN, seed: 40 + i, size: 0.2, per: 70, room });
        block(x, z, r * 0.9, r * 0.8);
      }),
    );
  }

  yield;
  // ---- privacy trees along the fence (Sam: more of them, and varied): arborvitae columns, cypress spires, tiered
  // leylands and broad laurels, never two alike side by side. Down both side fences behind the doors' aisle, and
  // along the back fence either side of the garage. Each is its own thing in arrange mode.
  {
    const greens = {
      arbor: [L(0x2f6e2b, { flatShading: true }), L(0x387a30, { flatShading: true })],
      cypress: [L(0x2a5c3c, { flatShading: true }), L(0x31674a, { flatShading: true })],
      leyland: [L(0x3f7a35, { flatShading: true }), L(0x346b2d, { flatShading: true })],
      laurel: [L(0x2f7a22, { flatShading: true }), L(0x3f8f2f, { flatShading: true }), L(0x4a9a36, { flatShading: true })],
    };
    const bark = L(0x6b4a2e);
    type Kind = keyof typeof greens;
    let grow: THREE.Mesh[] = [];
    const TREES: Record<Kind, [number, number, number]> = {
      arbor: [0x1a3c20, 0x35663a, 0x7a9c4c],
      cypress: [0x15332a, 0x2a5a44, 0x5f8a5c],
      leyland: [0x1d3a1e, 0x3c6432, 0x7f9646],
      laurel: [0x1a4020, 0x397034, 0x8cb052],
    };
    /** A turned shape (radius by height), its rings nudged in and out so no two come out the same. */
    const lathe = (prof: Array<[number, number]>, sides: number, jit: number) => {
      const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), sides);
      const a = geo.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const k = 1 + (rnd() - 0.5) * jit;
        a.setX(i, a.getX(i) * k);
        a.setZ(i, a.getZ(i) * k);
      }
      geo.computeVertexNormals();
      return geo;
    };
    const build: Record<Kind, (x: number, z: number, h: number, w: number) => void> = {
      // emerald arborvitae: a dense column, rounded shoulders, a soft point
      arbor: (x, z, h, w) => {
        const r = w / 2;
        grow.push(add(lathe([[0, 0.05], [r * 0.8, 0.12], [r, h * 0.3], [r * 0.92, h * 0.6], [r * 0.6, h * 0.85], [0, h]], 8, 0.18), greens.arbor[Math.floor(rnd() * 2)], x, 0, z));
      },
      // Italian cypress: tall, thin, dark, a little wider a third of the way up
      cypress: (x, z, h, w) => {
        const r = w / 2;
        grow.push(add(lathe([[0, 0.05], [r * 0.7, 0.2], [r, h * 0.35], [r * 0.8, h * 0.7], [r * 0.35, h * 0.92], [0, h]], 7, 0.14), greens.cypress[Math.floor(rnd() * 2)], x, 0, z));
      },
      // leyland: a trunk, then cones stacked in tiers, the two greens taking turns
      leyland: (x, z, h, w) => {
        add(new THREE.CylinderGeometry(0.08, 0.11, 0.5, 6), bark, x, 0.25, z);
        const tiers = 3 + Math.floor(rnd() * 2);
        for (let t = 0; t < tiers; t++) {
          const k = t / tiers;
          const r = (w / 2) * (1 - k * 0.62);
          const th = (h - 0.3) * (0.5 - k * 0.08);
          const m = add(new THREE.ConeGeometry(r, th, 7), greens.leyland[t % 2], x, 0.3 + (h - 0.3) * k * 0.78 + th / 2, z);
          m.rotation.y = rnd() * Math.PI;
          grow.push(m);
        }
      },
      // cherry laurel: a broad, rounded mass of leaves, taller than wide only just
      laurel: (x, z, h, w) => {
        const geo = new THREE.IcosahedronGeometry(1, 1);
        const n = 6 + Math.floor(rnd() * 3);
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + rnd();
          const up = k < 2 ? h * (0.55 + k * 0.2) : h * (0.25 + rnd() * 0.35);
          const s = (w / 2) * (k < 2 ? 0.62 : 0.45 + rnd() * 0.15);
          const out = k < 2 ? 0 : (w / 2) * (0.35 + rnd() * 0.15);
          const m = add(geo, greens.laurel[(k + (Math.floor(x * 3) % 3) + 3) % 3], x + Math.cos(a) * out, up, z + Math.sin(a) * out * 0.7);
          m.scale.set(s, s * 1.05, s);
          m.rotation.set(rnd() * 3, rnd() * 3, 0);
          grow.push(m);
        }
      },
    };
    const size: Record<Kind, () => [number, number]> = {
      arbor: () => [3.0 + rnd() * 0.9, 1.0 + rnd() * 0.2],
      cypress: () => [3.8 + rnd() * 0.6, 0.7 + rnd() * 0.12],
      leyland: () => [3.3 + rnd() * 0.8, 1.45 + rnd() * 0.25],
      laurel: () => [2.3 + rnd() * 0.5, 1.7 + rnd() * 0.3],
    };
    let n = 0;
    const plant = (kind: Kind, at: (w: number) => [number, number], side: string) => {
      const [h, w] = size[kind]();
      const [x, z] = at(w);
      n++;
      prop(`privacy-${n}`, `privacy tree ${n} (${side}, ${kind === 'arbor' ? 'arborvitae' : kind})`, () => {
        const made: THREE.Mesh[] = [];
        grow = made;
        build[kind](x, z, h, w);
        made.forEach((m) => (m.material = inside));
        leafy(made[0].parent!, made, { greens: TREES[kind], sun: SUN, seed: 90 + n, size: kind === 'laurel' ? 0.26 : 0.2, per: kind === 'laurel' ? 55 : 80, room });
        block(x, z, w * 0.4, w * 0.4);
      });
    };
    // down the side fences behind the doors' aisle, in the gaps Sam's layout leaves (her bushes, beds and gnome stay
    // where she put them), each one's far side at the fence; then the back fence beside the garage. Never two alike
    // side by side.
    const SIDES: Array<[number, number, Kind]> = [
      [1, 17.95, 'arbor'],
      [1, 20.45, 'cypress'],
      [1, 23.95, 'leyland'],
      [-1, 17.3, 'cypress'],
      [-1, 18.6, 'laurel'],
      [-1, 21.35, 'arbor'],
      [-1, 23.3, 'cypress'],
      [-1, 25.8, 'leyland'],
    ];
    SIDES.forEach(([sd, z, kind]) =>
      plant(kind, (w) => [sd * (halfAt(z) - (w / 2 + 0.08) / Math.cos(Math.PI / 8)), z], sd > 0 ? 'left fence' : 'right fence'),
    );
    (
      [
        [1, 5.3, 'laurel'],
        [-1, 5.3, 'arbor'],
      ] as Array<[number, number, Kind]>
    ).forEach(([sd, ax, kind]) => plant(kind, (w) => [sd * ax, APOTHEM_OUT - 0.08 - w / 2], sd > 0 ? 'back fence, left' : 'back fence, right'));
  }

  yield;
  // ---- the garage (Sam's garage-garage, its depth cut down to fit): its door rolled up into the header, a full-size
  // car parked nose out, a big workbench on the back wall under a pegboard, steel shelving down the sides, a bare bulb.
  // The code-built shell stands in until the model arrives.
  const garageDoor = new THREE.Group();
  // the string lights (Sam: on the garage's trim): round bulbs, twinkling slowly, chasing during a run
  const bulbs: THREE.Mesh[] = [];
  const bulbOn = new THREE.MeshBasicMaterial({ color: 0xfff3b0, fog: false });
  const bulbDim = new THREE.MeshBasicMaterial({ color: 0xb8a878, fog: false });
  const rows = kit.purposeRows();
  rows[1] = 'UNDER $10. PRICED TO GO';
  let board!: ReturnType<typeof kit.flapBoard>;
  {
    const D = APOTHEM_OUT - 0.05 - GZ;
    const RY = GARAGE.roofY;
    const GW = GH;
    const DH = GARAGE.doorHalf;
    const siding = L(0xffffff, { map: sidingTex() });
    prop('garage', 'garage', () => {
    const shell: THREE.Object3D[] = [];
    [-1, 1].forEach((sd) => {
      shell.push(box(0.16, RY, D, siding, sd * GW, RY / 2, GZ + D / 2));
      shell.push(box(GW - DH, RY, 0.16, siding, sd * (DH + (GW - DH) / 2), RY / 2, GZ));
      block(sd * GW, GZ + D / 2, 0.1, D / 2);
      block(sd * (DH + (GW - DH) / 2), GZ, (GW - DH) / 2, 0.1);
    });
    shell.push(box(DH * 2, RY - GARAGE.doorH, 0.16, siding, 0, GARAGE.doorH + (RY - GARAGE.doorH) / 2, GZ));
    shell.push(box(GW * 2 + 0.6, 0.12, D + 0.4, L(0x3a3f48), 0, RY, GZ + D / 2));
    // Sam's garage: walls front to back, so the back wall's just inside the room's
    dress('garage-garage', room, [8.89, GARAGE.ridge, 6.09], [0, 0, GZ + 2.95], Math.PI, shell);
    // the roll-up door, up in its tracks under the roof; it rattles down and up during a run
    garageDoor.position.set(0, GARAGE.doorH, GZ + 0.12);
    room.add(garageDoor);
    const rt = rollupTex();
    rt.repeat.set(1, 3);
    box(DH * 2 - 0.1, 0.06, 1.6, L(0xffffff, { map: rt }), 0, 0.05, 0.8, 0, garageDoor);
    [-1, 1].forEach((sd) => box(0.05, 0.05, 2.0, L(0x9aa0a4), sd * (DH - 0.03), 0.02, 1.0, 0, garageDoor));
    board = kit.flapBoard(rows, [0, GARAGE.doorH + 0.36, GZ - 0.1], { width: 3.0, hang: false });
    // the lights along the trim: up the front gable's two edges to the ridge, and down both eaves to the back. The
    // cord runs under the bargeboard; the bulbs hang off it in shallow loops (Sam's garage: the gable's edge drops
    // 0.33 a meter from the ridge at 4.78 to the eaves at 3.33, its face at z 21.16; the eaves are at 3.38)
    {
      const cord = L(0x2a2622);
      const bulbGeo = new THREE.SphereGeometry(0.055, 6, 4);
      const run = (a: THREE.Vector3, b: THREE.Vector3, gap: number) => {
        const len = a.distanceTo(b);
        const seg = box(len, 0.014, 0.014, cord, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        seg.rotation.set(0, -Math.atan2(b.z - a.z, b.x - a.x), Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)), 'YZX');
        const n = Math.max(1, Math.round(len / gap));
        for (let i = 0; i < n; i++) {
          const k = (i + 0.5) / n;
          bulbs.push(add(bulbGeo, bulbOn, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k - 0.09, a.z + (b.z - a.z) * k));
        }
      };
      const FZ = 21.08;
      const EX = 4.36;
      const ridge = new THREE.Vector3(0, GARAGE.ridge - 0.1, FZ);
      [-1, 1].forEach((sd) => {
        const eave = new THREE.Vector3(sd * EX, 3.24, FZ);
        run(ridge, eave, 0.32);
        run(new THREE.Vector3(sd * 4.41, 3.27, FZ + 0.12), new THREE.Vector3(sd * 4.41, 3.27, APOTHEM_OUT - 0.2), 0.34);
      });
    }
    });
    // the bare bulb on its pull chain from the ridge, and its light on the floor
    const BZ = GZ + D * 0.55;
    prop('bulb', 'bare bulb', () => {
      box(0.01, GARAGE.ridge - 2.9, 0.01, L(0x3a3530), 0, (GARAGE.ridge + 2.9) / 2, BZ);
      add(new THREE.SphereGeometry(0.08, 8, 6), glow(0xfff7b0), 0, 2.84, BZ);
      box(0.006, 0.5, 0.006, L(0xc0c4c8), 0.05, 2.55, BZ);
      pool(0, BZ, 3.0, 0xfff0c0, 0.4);
    });
    // the workbench across the middle of the back wall (Sam: bigger), the pegboard of tools centered over it
    // (the garage's back wall is 0.2 inside the room's)
    const bz = APOTHEM_OUT - 0.85;
    prop('workbench', 'workbench', () => {
      const bench = [box(3.1, 0.08, 0.9, L(0xa06a3a), 0, 0.9, bz), box(3.0, 0.05, 0.8, L(0x7a4a22), 0, 0.25, bz)];
      [-1.4, 1.4].forEach((dx) => [-0.38, 0.38].forEach((dz) => bench.push(box(0.08, 0.9, 0.08, L(0x7a4a22), dx, 0.45, bz + dz))));
      block(0, bz, 1.6, 0.55);
      dress('garage-workbench', group(0, 0, bz, Math.PI), [3.2, 1.62, 1.2], [0, 0, 0], 0, bench, { uniform: true });
    });
    prop('pegboard', 'pegboard', () => add(planeGeo(2.8, 1.1), L(0xffffff, { map: pegboardTex() }), 0, 2.25, APOTHEM_OUT - 0.22, Math.PI));
    // a full-size car (Sam's garage-car), nose out to the door on the right-hand side
    prop('car', 'car', () => {
      const CX = -1.15;
      const CZ = GZ + 2.05;
      const car = group(CX, 0, CZ, -Math.PI / 2);
      const body = [box(4.3, 0.75, 1.9, L(0xd62828), 0, 0.6, 0, 0, car), box(2.2, 0.55, 1.7, L(0xb81e1e), -0.2, 1.1, 0, 0, car)];
      dress('garage-car', car, [4.4, 1.34, 1.97], [0, 0, 0], 0, body, { uniform: true });
      block(CX, CZ, 1.0, 2.2);
    });
    // the store's steel shelving down each side wall, thirty years of garage on it
    (
      [
        [-1, GZ + 3.3],
        [1, GZ + 3.9],
      ] as Array<[number, number]>
    ).forEach(([sd, z]) =>
      prop(sd > 0 ? 'shelf-left' : 'shelf-right', sd > 0 ? 'shelving (left)' : 'shelving (right)', () => {
        const g = group(sd * (GW - 0.47), 0, z, -sd * (Math.PI / 2));
        const st = [box(2.0, 0.03, 0.4, L(0x3a3a3e), 0, 1.0, 0, 0, g), box(2.0, 0.03, 0.4, L(0x3a3a3e), 0, 1.6, 0, 0, g)];
        dress('shelf-steel', g, [2.07, 2.0, 0.41], [0, 0, 0], 0, st, { uniform: true });
        stockShelf(kit, g, sd);
        block(sd * (GW - 0.47), z, 0.24, 1.05);
      }),
    );
  }

  // a little glow round each bulb: they've been on all night
  {
    const p = new THREE.BufferGeometry().setFromPoints(bulbs.map((b) => b.position));
    const halo = new THREE.Points(p, new THREE.PointsMaterial({ map: glowTex(), color: 0xffc870, size: 0.55, transparent: true, opacity: 0.38, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    bulbs[0].parent!.add(halo);
  }

  yield;
  // ---- the sky: fair-weather clouds drifting overhead, a few birds now and then, the sun
  // near the back; bunting across
  const birds = kit.reduce ? null : buildBirds(room, WEDGE_H - 0.42, halfAt, rnd);
  const clouds: Array<{ m: THREE.Mesh; mat: THREE.MeshBasicMaterial; z: number; sp: number; w: number; a: number }> = [];
  {
    // soft uneven ones (yardSky.ts), big and small, with thin wisps higher up that hardly move
    (
      [
        [2.5, 17.5, 9.5, 4.2, 0.02, 31, 'wisp'],
        [-4.5, 23.0, 11, 4.6, 0.025, 47, 'wisp'],
        [-3.4, 14.8, 4.6, 2.5, 0.07, 3, 'puff'],
        [3.8, 16.2, 3.0, 1.6, 0.055, 12, 'puff'],
        [-6.2, 19.4, 5.6, 3.0, 0.06, 21, 'puff'],
        [3.2, 21.2, 6.4, 3.4, 0.05, 8, 'puff'],
        [-1.6, 24.6, 4.0, 2.2, 0.065, 17, 'puff'],
        [7.0, 25.6, 5.2, 2.6, 0.06, 5, 'puff'],
      ] as Array<[number, number, number, number, number, number, CloudKind]>
    ).forEach(([x, z, w, deep, sp, seed, kind], k) => {
      const mat = new THREE.MeshBasicMaterial({ map: softCloudTex(seed, kind), color: LOOK.cloud, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
      // flat overhead, seen from underneath
      const m = add(planeGeo(w, deep), mat, x, WEDGE_H - 0.06 - k * 0.02, z);
      m.rotation.x = Math.PI / 2;
      m.renderOrder = 2 + k;
      clouds.push({ m, mat, z, sp, w, a: kind === 'puff' ? 0.92 : 0.7 });
    });
    // the sun: just clear of the left-hand fence, where the shadows say it is, a soft gold glow with no hard edge
    // (flat on the wall's sky: a sprite turns with the eye and gets cut off by the wall)
    const sun = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 4.2),
      new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xffe2a0, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }),
    );
    const reach = (halfAt(17.6) - 0.1) / LOOK.sun[0];
    sun.position.set(LOOK.sun[0] * reach, LOOK.sun[1] * reach, 20 + LOOK.sun[2] * reach);
    // where the tilted wall really is at that height
    sun.position.x = halfAt(sun.position.z) - 0.08;
    sun.rotation.y = -Math.PI / 2 + Math.PI / 8;
    room.add(sun);
  }
  // bunting: one long line of flags off the garage's ridge, zigzagging down the yard between tall posts bolted to the
  // fence, sagging a little (Sam, 2026-12-22: strung between the walls it hung off nothing but sky)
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
    const timber = L(0x7d5c3a);
    const steel = L(0x8d9094);
    /** A 4x4 against the fence at z, `h` tall, bolted on, with an eye at the top; returns where a string ties on. */
    const post = (sd: number, z: number, h: number) => {
      const lean = -sd * (Math.PI / 8);
      const x = sd * (halfAt(z) - 0.14);
      box(0.1, h, 0.1, timber, x, h / 2, z, lean);
      box(0.13, 0.03, 0.13, L(0x5f4429), x, h + 0.015, z, lean);
      // two straps round it into the fence, and the cord's few turns round the top, its tail hanging
      [0.7, 1.5].forEach((y) => box(0.115, 0.05, 0.12, steel, x, y, z, lean));
      box(0.125, 0.07, 0.125, cord, x, h - 0.17, z, lean);
      box(0.012, 0.34, 0.012, cord, x - sd * 0.07, h - 0.36, z + 0.03);
      return new THREE.Vector3(x - sd * 0.06, h - 0.17, z);
    };
    const X = new THREE.Vector3(1, 0, 0);
    const string = (a: THREE.Vector3, b: THREE.Vector3, sag: number, from: number) => {
      const len = a.distanceTo(b);
      const n = Math.round(len / 0.42);
      const at = (k: number) => a.clone().lerp(b, k).add(new THREE.Vector3(0, -4 * sag * k * (1 - k), 0));
      const yaw = -Math.atan2(b.z - a.z, b.x - a.x);
      for (let i = 0; i < n; i++) {
        const [p, q] = [at(i / n), at((i + 1) / n)];
        const mid = p.clone().add(q).multiplyScalar(0.5);
        const seg = box(p.distanceTo(q) + 0.01, 0.014, 0.014, cord, mid.x, mid.y, mid.z);
        seg.quaternion.setFromUnitVectors(X, q.sub(p).normalize());
        // bare cord by the knots
        if (i > 0) add(flagGeo, flagMs[(i + from) % flagMs.length], p.x, p.y, p.z).rotation.y = yaw;
      }
    };
    prop('bunting', 'bunting', () => {
      // a screw eye in the point of the gable
      const hook = new THREE.Vector3(0, GARAGE.ridge - 0.3, 20.98);
      add(new THREE.TorusGeometry(0.04, 0.012, 5, 10), steel, hook.x, hook.y, hook.z + 0.02);
      const [p1, p2, p3] = [post(1, 16.75, 3.95), post(-1, 16.1, 3.8), post(1, 13.05, 3.7)];
      string(hook, p1, 0.4, 0);
      string(p1, p2, 0.55, 3);
      string(p2, p3, 0.5, 1);
    });
  }
  yield;
  // ---- the board, over the garage door (built with the garage, so it moves with it): what the room is, and you
  // against everyone
  const shortT = (t: string) => t.replace(/[^\x20-\x7e]/g, '').toUpperCase();
  let crowd: CrowdCounts | null = null;
  void Promise.all([libraryCounts(items.map((i) => i.appId)), kit.built]).then(([counts]) => {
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

  yield;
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
  const makeLift = (item: StoreItem, parent: THREE.Object3D, x: number, y: number, z: number, ry: number, color: string, tip = 1) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    parent.add(g);
    // the game, face up, its list price on a dot sticker in the corner
    const game = gameBox(item, 0, 0, 0, 0, 0.9, g);
    game.position.set(0, 0.02, 0);
    game.rotation.x = -Math.PI / 2;
    const st = add(new THREE.CircleGeometry(0.045, 14), new THREE.MeshBasicMaterial({ map: stickerTex(priceOf(item), color), transparent: true }), 0.045, 0.07, 0.021, 0, game);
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

  yield;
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
  TABLES.slice(0, tableCount).forEach(([x, z, ry], i) => {
    // long side along the drive, so you browse walking up it
    propStart(`table-${i + 1}`, `table ${i + 1} (${x > 0 ? 'left' : 'right'} lawn)`);
    const g = group(x, 0, z, Math.PI / 2 + ry);
    const stand = [box(1.8, 0.04, 0.8, L(0xf4f1ea), 0, 0.74, 0, 0, g)];
    [-0.8, 0.8].forEach((dx) => stand.push(box(0.04, 0.74, 0.7, L(0x8a8478), dx, 0.37, 0, 0, g)));
    dress('foldingtable', g, [1.8, 0.76, 0.8], [0, 0, 0], 0, stand);
    block(x, z, 0.42, 0.92, ry);
    tableTops.push(g);
    propEnd();
  });
  const byPrice = [...items].sort((a, b) => (a.priceCents ?? 0) - (b.priceCents ?? 0) || a.title.localeCompare(b.title));
  // dealt round the tables in turn, so a few games spread out instead of crowding one
  byPrice.slice(0, onTables).forEach((item, i) => {
    const t = i % tableCount;
    const k = Math.floor(i / tableCount);
    const col = k % 6;
    const row = Math.floor(k / 6);
    // it tips up toward the drive, where you stand
    makeLift(item, tableTops[t], -0.7 + col * 0.28, 0.76, row ? 0.17 : -0.17, (rnd() - 0.5) * 0.25, STICKERS[(i + t) % STICKERS.length], TABLES[t][0] > 0 ? -1 : 1);
  });

  yield;
  // ---- the box to dig through: the games that didn't fit on the tables, one at a time
  const rest = byPrice.slice(onTables);
  /** On the lawn by the garage's front corner. */
  const DIG: [number, number] = [-3.5, 19.9];
  if (rest.length) {
    propStart('dig-box', 'the box to dig through');
    const g = group(DIG[0], 0, DIG[1], 0.3);
    box(0.8, 0.5, 0.6, kraft, 0, 0.25, 0, 0, g);
    box(0.82, 0.03, 0.06, L(0xd8c49a), 0, 0.5, 0, 0, g);
    [-1, 1].forEach((sd) => {
      const fl = box(0.8, 0.02, 0.28, kraftDark, 0, 0.5, sd * 0.42, 0, g);
      fl.rotation.x = sd * 0.9;
    });
    add(planeGeo(0.6, 0.22), new THREE.MeshLambertMaterial({ map: handSignTex(['MORE IN HERE'], YARD.kraft, YARD.ink, 160, 56), transparent: false }), 0, 0.3, -0.305, Math.PI, g);
    // the tops of more games sticking up out of it
    for (let k = 0; k < Math.min(6, rest.length); k++) box(0.17, 0.05, 0.24, L(boxesCol(k)), -0.28 + k * 0.11, 0.48, ((k * 7) % 3) * 0.08 - 0.08, 0, g).rotation.set(0.3, 0, (rnd() - 0.5) * 0.4);
    block(DIG[0], DIG[1], 0.45, 0.35, 0.3);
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
    propEnd();
  }
  function boxesCol(k: number) {
    return [C.red, C.blue, C.yellow, C.green, C.pink, C.orange][k % 6];
  }

  yield;
  // ---- the machine: the haggle wheel on a card table in the middle of the drive, the price gun beside it
  const WZ = 17.2;
  propStart('haggle-wheel', 'the haggle wheel');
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
  add(new THREE.CircleGeometry(WR, 32), L(0xffffff, { map: wheelBackTex() }), 0, 0, -0.022, Math.PI, wheel);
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
  propEnd();

  yield;
  // ---- the big cardboard box on the drive round the pedestal: its flaps open and the game comes up out of it
  const BOXH = 1.0;
  const BW = 0.74;
  {
    const t = new THREE.Group();
    t.position.set(PX, 0, PZ);
    room.add(t);
    // card walls: what's written on each side, and plain card inside
    (
      [
        [0, -1, ['MISC.', 'GAMES']],
        [0, 1, ['THIS WAY', 'UP (?)']],
        [-1, 0, ['FRAGILE', '-ISH']],
        [1, 0, ["MOM'S", 'ATTIC']],
      ] as Array<[number, number, string[]]>
    ).forEach(([sx, sz, words], i) => {
      const face = L(0xffffff, { map: movingBoxTex(words, 60 + i) });
      add(planeGeo(BW, BOXH), face, (sx * BW) / 2, BOXH / 2, (sz * BW) / 2, Math.atan2(sx, sz), t);
      add(planeGeo(BW, BOXH), kraftDark, sx * (BW / 2 - 0.012), BOXH / 2, sz * (BW / 2 - 0.012), Math.atan2(-sx, -sz), t);
    });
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
    const p = group(PX + (sx * BW) / 2, BOXH + (axis === 'x' ? 0.008 : 0), PZ + (sz * BW) / 2, 0);
    const flapM = L(0xffffff, { map: movingBoxTex([], 70) });
    if (axis === 'x') box(BW, 0.015, BW / 2, flapM, 0, 0, (-sz * BW) / 4, 0, p);
    else box(BW / 2, 0.015, BW, flapM, (-sx * BW) / 4, 0, 0, 0, p);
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

  yield;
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

  yield;
  // ---- toys: the SALE sign by the gate with the price gun on its post
  const SIGN: [number, number] = [-2.9, 13.7];
  const SIGN_RY = 0.9;
  /** A point on something's front (local x, y, z in its group at (gx, gz) turned ry), for a sticker. */
  const front = (gx: number, gz: number, ry: number, lx: number, y: number, lz: number) => ({ x: gx + Math.cos(ry) * lx + Math.sin(ry) * lz, y, z: gz - Math.sin(ry) * lx + Math.cos(ry) * lz, ry });
  propStart('sale-sign', 'the SALE sign and price gun');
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
  propEnd();
  // what it can hit: spots on things round the yard (the furthest last)
  /** `on`: the thing it's on, so it follows it when Sam moves it (arrange mode). */
  type Spot = { x: number; y: number; z: number; ry: number; on?: THREE.Object3D };
  /** Where a spot is now: as built, moved with its thing. */
  const spotNow = (sp: Spot): Spot => {
    let g: THREE.Object3D | null = sp.on ?? null;
    while (g && !g.name.startsWith('arrange:')) g = g.parent;
    if (!g) return sp;
    g.updateMatrix();
    const p = new THREE.Vector3(sp.x, sp.y, sp.z).applyMatrix4(g.matrix);
    return { x: p.x, y: p.y, z: p.z, ry: sp.ry + new THREE.Euler().setFromQuaternion(g.quaternion, 'YXZ').y };
  };
  const spots: Spot[] = [];
  /** Bob's chair, and where he puts the cash box when he sits in it. */
  let bobChair = new THREE.Group();
  const boxSpot = new THREE.Group();
  const stuck: Array<{ m: THREE.Mesh; t: number; from: THREE.Vector3; to: THREE.Vector3 }> = [];
  let shots = 0;
  heroToys.push({
    obj: handGun,
    hit: { kind: 'note', label: 'The price gun', lines: [] },
    act: () => {
      const order = [...spots].sort((a, b) => Math.hypot(a.x - SIGN[0], a.z - SIGN[1]) - Math.hypot(b.x - SIGN[0], b.z - SIGN[1]));
      const sp = spotNow(order[shots % order.length]);
      const text = GUN_PRICES[shots % GUN_PRICES.length];
      const m = add(new THREE.CircleGeometry(0.11, 16), new THREE.MeshBasicMaterial({ map: stickerTex(text, STICKERS[shots % STICKERS.length]), transparent: true, side: THREE.DoubleSide }), 0, 0, 0, sp.ry);
      m.rotation.z = (rnd() - 0.5) * 0.6;
      stuck.push({ m, t: 0, from: room.worldToLocal(handGun.getWorldPosition(new THREE.Vector3())), to: new THREE.Vector3(sp.x, sp.y, sp.z) });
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

  yield;
  // ---- the lemonade stand by the gate: pour a cup; five and it's sold out
  const LEM: [number, number] = [2.9, 13.6];
  const LEM_RY = -0.9;
  const cups: THREE.Mesh[] = [];
  let poured = 0;
  let soldOutT = -1;
  const soldOut = new THREE.Group();
  propStart('lemonade', 'the lemonade stand');
  {
    const g = group(LEM[0], 0, LEM[1], LEM_RY);
    lemonadeStand(kit, g);
    add(planeGeo(0.8, 0.3), new THREE.MeshLambertMaterial({ map: handSignTex(['LEMONADE 5¢'], '#efe8d8', '#b3352c', 200, 72) }), 0, 0.5, 0.268, 0, g).rotation.z = 0.025;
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
    spots.push({ ...front(LEM[0], LEM[1], LEM_RY, -0.25, 0.3, 0.27), on: g });
  }
  propEnd();

  yield;
  // ---- the sprinkler on the right-hand lawn, between the shade tree and the tables: an oscillating one, its tube
  // rocking back and forth throwing a fan of water. It's on when you arrive; click it off and on.
  const SPR: [number, number] = [-7.5, 24.0];
  const SPR_RY = 0.25;
  let sprOn = true;
  const tube = new THREE.Group();
  const DROPS = 640;
  const dropPos = new Float32Array(DROPS * 3);
  const dropVel = new Float32Array(DROPS * 3);
  const dropAge = new Float32Array(DROPS).fill(-1);
  const dropGeo = new THREE.BufferGeometry();
  dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3));
  const spray = new THREE.Points(dropGeo, new THREE.PointsMaterial({ color: 0xd4eeff, size: 0.028, transparent: true, opacity: 0.7, depthWrite: false }));
  spray.frustumCulled = false;
  propStart('sprinkler', 'the sprinkler');
  const sprG = group(SPR[0], 0, SPR[1], SPR_RY);
  sprG.add(spray);
  // the wet patch it leaves on the grass
  const wetM = new THREE.MeshBasicMaterial({ color: 0x1f5a1a, transparent: true, opacity: 0, depthWrite: false });
  const wet = add(new THREE.CircleGeometry(1, 24), wetM, 0, 0.013, 0, 0, sprG);
  wet.rotation.x = -Math.PI / 2;
  wet.scale.set(0.7, 1.9, 1);
  {
    // its sled: two green runners and a cross bar, the yellow tube across them on its pivots
    [-0.18, 0.18].forEach((dz) => box(0.62, 0.04, 0.05, L(0x2f8a3a), 0, 0.02, dz, 0, sprG));
    box(0.05, 0.05, 0.4, L(0x2f8a3a), 0.26, 0.05, 0, 0, sprG);
    [-0.27, 0.27].forEach((dx) => box(0.03, 0.12, 0.03, L(0x2f8a3a), dx, 0.08, 0, 0, sprG));
    tube.position.set(0, 0.13, 0);
    sprG.add(tube);
    add(new THREE.CylinderGeometry(0.025, 0.025, 0.54, 10), L(0xffd60a), 0, 0, 0, 0, tube).rotation.z = Math.PI / 2;
    for (let k = 0; k < 8; k++) box(0.012, 0.012, 0.012, L(0x6b6458), -0.21 + k * 0.06, 0.024, 0, 0, tube);
    // its hose, off round the garage's corner
    const hose = add(new THREE.TorusGeometry(0.7, 0.018, 4, 18, Math.PI * 0.9), L(0x3a8a3a), 0.95, 0.02, 0, 0, sprG);
    hose.rotation.x = -Math.PI / 2;
    const hit = box(0.7, 0.3, 0.5, new THREE.MeshBasicMaterial({ visible: false }), 0, 0.15, 0, 0, sprG);
    const sprHit = { kind: 'note' as const, label: 'Turn the sprinkler off', lines: [] as string[] };
    heroToys.push({
      obj: hit,
      hit: sprHit,
      act: () => {
        sprOn = !sprOn;
        sprHit.label = sprOn ? 'Turn the sprinkler off' : 'Turn the sprinkler on';
        // a burst as it comes on, just the tap going off
        if (sprOn) {
          const hiss = sfx.water();
          window.setTimeout(() => hiss.stop(), 900);
        } else sfx.tick(0.45);
      },
    });
  }
  block(SPR[0], SPR[1], 0.32, 0.22, SPR_RY);
  propEnd();
  let sprT = 0;
  let sprEmit = 0;
  let sprWet = 0;
  const tickSprinkler = (d: number) => {
    sprT += d;
    // the tube rocks slowly from one side to the other, the fan of water swinging with it
    const rock = sprOn ? Math.sin(sprT * 0.8) * 0.95 : tube.rotation.x * (1 - Math.min(1, d * 2));
    tube.rotation.x = rock;
    sprWet += ((sprOn ? 0.32 : 0) - sprWet) * Math.min(1, d * 0.25);
    wetM.opacity = sprWet;
    if (sprOn) sprEmit += d * 740;
    for (let i = 0; i < DROPS; i++) {
      const j = i * 3;
      if (dropAge[i] < 0) {
        if (sprEmit < 1) continue;
        sprEmit -= 1;
        // out of one of the tube's holes, up and over to the side it's tipped to, fanned out along the tube
        const hole = -0.21 + (i % 8) * 0.06;
        const a = rock + (rnd() - 0.5) * 0.12;
        const v = 4.0 + rnd() * 0.5;
        const fan = hole * 1.6 + (rnd() - 0.5) * 0.15;
        dropPos[j] = hole;
        dropPos[j + 1] = 0.16;
        dropPos[j + 2] = 0;
        dropVel[j] = fan;
        dropVel[j + 1] = v * Math.cos(a);
        dropVel[j + 2] = v * Math.sin(a);
        dropAge[i] = 0;
        continue;
      }
      dropAge[i] += d;
      dropVel[j + 1] -= 9.8 * d;
      dropPos[j] += dropVel[j] * d;
      dropPos[j + 1] += dropVel[j + 1] * d;
      dropPos[j + 2] += dropVel[j + 2] * d;
      if (dropPos[j + 1] < 0) {
        dropAge[i] = -1;
        dropPos[j + 1] = -9;
      }
    }
    for (let i = 0; i < DROPS; i++) if (dropAge[i] < 0) dropPos[i * 3 + 1] = -9;
    dropGeo.attributes.position.needsUpdate = true;
  };

  yield;
  // ---- the odds and ends that make it a yard: a lawn flamingo, a gnome, a bike, a cooler, Bob's lawn chair; Sam's
  // yard models (garage-*)
  {
    propStart('flamingo', 'lawn flamingo');
    const fl = group(-6.1, 0, 16.9, 0.4);
    flamingo(kit, fl);
    spots.push({ x: -5.9, y: 0.7, z: 16.9, ry: Math.PI / 2, on: fl });
    propEnd();
    // the garden gnome (Sam's garage-gardengnome), looking out over the lawn
    propStart('gnome', 'garden gnome');
    const gn = group(6.0, 0, 16.5, -0.9);
    dress('garage-gardengnome', gn, [0.26, 0.56, 0.18], [0, 0, 0], 0, [
      box(0.16, 0.18, 0.14, L(C.blue), 0, 0.09, 0, 0, gn),
      add(new THREE.SphereGeometry(0.07, 8, 6), L(0xf1c27d), 0, 0.23, 0, 0, gn),
      add(new THREE.ConeGeometry(0.08, 0.2, 8), L(C.red), 0, 0.37, 0, 0, gn),
    ], { uniform: true });
    block(6.0, 16.5, 0.16, 0.14, -0.9);
    spots.push({ x: 5.86, y: 0.25, z: 16.5, ry: -Math.PI / 2, on: gn });
    propEnd();
    // a kids' bike on its stand
    propStart('bike', "kids' bike");
    const bk = group(6.6, 0, 18.0, -0.6);
    const bikeStand = [-0.3, 0.3].map((dx) => add(new THREE.TorusGeometry(0.2, 0.025, 6, 16), L(C.ink), dx, 0.22, 0, 0, bk));
    bikeStand.push(box(0.6, 0.04, 0.04, L(C.red), 0, 0.36, 0, 0, bk), box(0.04, 0.3, 0.04, L(C.red), 0.22, 0.42, 0, 0, bk), box(0.14, 0.04, 0.08, L(C.ink), -0.22, 0.5, 0, 0, bk));
    const bars = box(0.24, 0.03, 0.04, L(0xc0c4c8), 0.24, 0.58, 0, 0, bk);
    bars.rotation.y = Math.PI / 2;
    bikeStand.push(bars);
    dress('garage-bike', bk, [1.2, 0.72, 0.47], [0, 0, 0], 0, bikeStand, { uniform: true });
    block(6.6, 18.0, 0.4, 0.2, -0.6);
    spots.push({ x: 6.55, y: 0.4, z: 18.0, ry: -Math.PI / 2, on: bk });
    propEnd();
    // a cooler, and a lawn chair just inside the garage with the cash box by it (Bob's spot)
    propStart('cooler', 'cooler');
    const co = group(-6.0, 0, 17.8, 0.4);
    dress('garage-cooler', co, [0.5, 0.48, 0.36], [0, 0, 0], 0, [box(0.5, 0.36, 0.32, L(C.blue), 0, 0.18, 0, 0, co), box(0.52, 0.06, 0.34, white, 0, 0.39, 0, 0, co)], { uniform: true });
    block(-6.0, 17.8, 0.28, 0.2, 0.4);
    spots.push({ x: -5.73, y: 0.22, z: 17.9, ry: Math.PI / 2 + 0.4, on: co });
    propEnd();
    // Sam's yard things: a lawnmower left out by the garage, a trash can round its side, a shade tree in the back
    // corner; the flower planters either side of the drive, the vegetable beds on the left-hand lawn at the back, an
    // inflatable pool on the left lawn
    (
      [
        ['lawnmower', 'lawnmower', 'garage-lawnmower', -5.4, 25.6, 0.9, 0.78, 0.45, 0.4],
        ['trashcan', 'trash can', 'garage-trashcan', 4.75, 26.3, -0.3, 1.05, 0.3, 0.3],
        ['tree', 'shade tree', 'garage-tree', -8.3, 25.6, 0.6, 4.6, 0.3, 0.3],
        ['planter-left', 'flower planter (left)', 'garage-flowerplanter', 3.4, 15.55, Math.PI / 2, 1.8, 1.19, 0.56],
        ['planter-right', 'flower planter (right)', 'garage-flowerplanter', -3.4, 15.55, -Math.PI / 2, 1.8, 1.19, 0.56],
        ['veg-bed-1', 'vegetable bed 1', 'garage-raisedvegplanter', 7.1, 25.4, Math.PI / 2, 0.8, 0.92, 0.28],
        ['veg-bed-2', 'vegetable bed 2', 'garage-raisedvegplanter', 8.5, 25.4, Math.PI / 2, 0.8, 0.92, 0.28],
      ] as Array<[string, string, string, number, number, number, number, number, number]>
    ).forEach(([id, label, file, x, z, r, h, bw, bd]) => {
      propStart(id, label);
      const g = group(x, 0, z, r);
      const stub = file === 'garage-tree' ? [box(0.3, 2.2, 0.3, L(0x7a4a22), 0, 1.1, 0, 0, g), add(new THREE.IcosahedronGeometry(1.6, 0), L(0x4fa63a), 0, 3.0, 0, 0, g)] : [box(bw * 2, h * 0.5, bd * 2, L(0x8a8478), 0, h * 0.25, 0, 0, g)];
      dress(file, g, [h, h, h], [0, 0, 0], 0, stub, { uniform: true });
      block(x, z, bw, bd, r);
      propEnd();
    });
    {
      const PL: [number, number] = [7.4, 21.3];
      propStart('pool', 'paddling pool');
      const g = group(PL[0], 0, PL[1], 0.3);
      const stub = [add(new THREE.CylinderGeometry(0.82, 0.82, 0.42, 20), L(0x7cc6f0), 0, 0.21, 0, 0, g)];
      dress('garage-abovegroundpool', g, [1.64, 0.44, 1.64], [0, 0, 0], 0, stub);
      block(PL[0], PL[1], 0.82, 0.82);
      spots.push({ x: PL[0] - 0.84, y: 0.3, z: PL[1], ry: -Math.PI / 2, on: g });
      propEnd();
    }
    const CH: [number, number] = [2.1, 22.6];
    propStart('bob-chair', "Bob's lawn chair");
    bobChair = group(CH[0], 0, CH[1], Math.PI + 0.4);
    buildYardChair(L, bobChair);
    block(CH[0], CH[1], 0.32, 0.3, Math.PI + 0.4);
    propEnd();
    // the card table by it: a game for sale, and room for the cash box when he sits down
    const [TX, TZ] = [CH[0] + 0.7, CH[1] + 0.75];
    propStart('cash-table', 'cash table');
    const cashTop = buildCardTable(L, room, TX, TZ, 0.62, 0.52);
    boxSpot.position.set(TX + 0.02, 0.72, TZ + 0.1);
    room.add(boxSpot);
    block(TX, TZ, 0.32, 0.28);
    spots.push({ x: TX, y: 0.79, z: TZ - 0.11, ry: Math.PI, on: cashTop });
    propEnd();
    // the SALE sign and the doghouse's roof, the garage's side
    spots.push({ ...front(SIGN[0], SIGN[1], SIGN_RY, 0.3, 1.1, 0.065), on: handGun });
    spots.push({ x: GH + 0.05, y: 1.4, z: GZ + 1.6, ry: Math.PI / 2, on: garageDoor });
    spots.push({ x: -GH - 0.05, y: 1.2, z: GZ + 2.2, ry: -Math.PI / 2, on: garageDoor });
    spots.push({ x: 0.3, y: 0.95, z: WZ - 0.36, ry: Math.PI, on: wheelTable });
    spots.push({ x: PX + 0.2, y: 0.4, z: PZ - BW / 2 - 0.02, ry: Math.PI });
  }

  yield;
  // ---- Bob's beat: up and down the drive with his visor and the cash box, round the tables
  {
    const prop = new THREE.Group();
    const { held, cash } = saleOutfit(kit, prop);
    // the same box, put down on the card table while he's in his chair (its foot's 0.22 under its handle)
    const down = cash.clone();
    down.position.y = 0.22;
    down.rotation.y = Math.PI / 2 + 0.2;
    boxSpot.add(down);
    boxSpot.visible = false;
    beats[ri] = {
      path: ([[1.6, 14.6], [1.8, 19.0], [1.4, 22.0], [0.8, 25.2], [0.5, 22.4], [0.3, 20.75], [-2.4, 20.6], [-1.8, 18.6], [-1.6, 14.6]] as Array<[number, number]>).map(([x, z]) => toWorld(x, z)),
      prop,
      machine: toWorld(0.9, WZ - 0.6),
      run: () => runT,
      rest: {
        at: () => {
          bobChair.updateWorldMatrix(true, false);
          const p = bobChair.localToWorld(new THREE.Vector3(0, 0, -0.02));
          const f = bobChair.localToWorld(new THREE.Vector3(0, 0, -1.02)).sub(p);
          return { x: p.x, z: p.z, yaw: Math.atan2(f.x, f.z) };
        },
        sat: (now) => {
          boxSpot.visible = now;
          held.visible = !now;
        },
      },
      greet: [
        !items.length ? 'The garage sale! All sold out! Everything must go, and it went!' : `The garage sale! ${items.length} ${items.length === 1 ? 'game' : 'games'}, every one under ten dollars. Make me an offer! Or spin the wheel!`,
        "Everything's priced to go! I straightened the tables. Nobody's touched them. I'll straighten them again!",
        "The lemonade's five cents! I'm not allowed to drink it. Great rule!",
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
      // the string lights on the garage: a slow twinkle, chasing during a run
      const rate = run ? 10 : 0.6;
      if (Math.floor(t * rate) !== Math.floor((t - d) * rate)) bulbs.forEach((b, i) => (b.material = (i + Math.floor(t * rate)) % (run ? 3 : 7) === 0 ? bulbDim : bulbOn));
      // the clouds drift across, fading out at one wall and back in at the other
      clouds.forEach((c) => {
        c.m.position.x += c.sp * d * 2;
        const lim = halfAt(c.z) + c.w * 0.5;
        if (c.m.position.x > lim) c.m.position.x = -lim;
        const edge = halfAt(c.z) - Math.abs(c.m.position.x);
        c.mat.opacity = c.a * smooth((edge + c.w * 0.3) / (c.w * 0.6));
      });
      birds?.tick(d, t);
      // lifted games stand up off the table, tag and all; put down ones lie back
      lifts.forEach((l) => {
        l.up += (l.want - l.up) * Math.min(1, d * 6);
        if (l.onTable) {
          // on a table: tip up toward you and rise a little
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
      tickSprinkler(d);
    },
  });
}
