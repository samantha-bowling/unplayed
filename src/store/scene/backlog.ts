import * as THREE from 'three';
import { disposeScene, type Stage } from '../engine/pixelRenderer';
import { canvasTexture, coverTexture, px } from '../engine/textures';
import { aisleSignTexture, carpetTexture, laminateTexture, pegboardTexture, repeatOf, wainscotTexture, wallPaintTexture } from '../engine/surfaces';
import { loadCover } from '../engine/shelfArt';
import { seeded } from '../lib/picker';
import { dustGrade } from '../lib/dustGrade';
import type { Inventory, StoreItem } from '../data/inventory';
import { addBacklogToys, type Toy } from './backlogToys';

/**
 * The Backlog: past the hall's emergency exit, the store again, gone on too long. A chain of rooms, one
 * per release year of the player's unopened games, newest first; each doorway in the far wall leads to
 * an older year. The look is the store's own motif (teal paint, pink stripe, wood wainscot, confetti
 * carpet, pegboard gondolas) repeated past reason, and it fades the deeper you go: colour drains toward
 * a grey-lilac dust, the haze thickens, motes hang in the light, tubes start to die. How far it fades
 * comes from the player's dust grade (an A library keeps some colour at the back; an F goes grey).
 *
 * It has no time of day: the Backlog looks the same whenever you come.
 *
 * Rooms run down -z, each BACKLOG_ROOM.d deep; room 0 starts at z = 0, where you come in.
 */
export interface BacklogOptions {
  inventory: Inventory;
  seed?: number;
  /** The store walks you around (camera, keys) instead of the preview's slow look. */
  controlled?: boolean;
  /** At most this many rooms; years are sampled newest to oldest so the oldest is always last. */
  maxRooms?: number;
}

/** [x0, x1, z0, z1] on the floor. */
type Rect = [number, number, number, number];

export const BACKLOG_ROOM = { w: 9, d: 11, h: 2.7 };
const ROOM = BACKLOG_ROOM;
/** Where you come in: the doorway in the wall behind you, back to the hall. */
export const BACKLOG_ENTRY: [number, number] = [-0.6, -0.7];
/** Where Bob works: by the pallet at the far end of the first room. Nothing gets stacked here. */
export const BACKLOG_BOB: [number, number] = [0.7, -8.5];
/**
 * Where Bob can turn up in any room (room-local x, z): by the pallet, in the right-hand aisle, just
 * inside the doorway you came through, by the return slots, in the front corners either side of you,
 * between the gondolas. Kept clear of the floor towers.
 */
export const BACKLOG_BOB_SPOTS: Array<[number, number]> = [BACKLOG_BOB, [3.4, -3.0], [-0.4, -2.2], [3.6, -7.2], [-3.4, -9.6], [-3.3, -1.1], [3.9, -1.1], [-0.35, -6.4]];
/** Each room's shrink-wrapped pallet, by the far wall: in the first room, the one Bob tends. */
export const BACKLOG_PALLET: [number, number] = [1.4, -ROOM.d + 1.1];
/** The doorway through every far wall, on to the next (older) room. */
const DOOR_X = -1.2;
const DOOR_W = 1.3;

export interface BacklogStage extends Stage {
  /** The first room's year (the newest). */
  year: string;
  /** Every room's year, front to back. */
  years: string[];
  bounds: Rect;
  /** Everything you'd walk into, as floor rectangles, including the walls between rooms. */
  obstacles: Rect[];
  /** Click any of these to go back out to the hall. */
  exits: THREE.Object3D[];
  /** The inchworm, the fortune machine, the dome, the viewer and the planetarium's EXIT. */
  toys: Toy[];
  /** Walk into this (the planetarium's EXIT) and you're out the front of the store. */
  exitPoint: THREE.Vector2;
  /** Where the viewer is (z), so only the nearby rooms draw. */
  focus(z: number): void;
}

const DUST = new THREE.Color(0xa49fb2);

export function buildBacklog(opts: BacklogOptions): BacklogStage {
  const rnd = seeded(opts.seed ?? Date.now());
  const all = [...opts.inventory.shelved, ...opts.inventory.stockroom].filter((i) => !i.extra);
  const byYear = new Map<string, StoreItem[]>();
  all.forEach((i) => {
    // rooms are release years: acquisition_date is the import time (randomised by the old importer),
    // so it can't place a game in the year it was bought
    const y = i.releaseDate?.slice(0, 4);
    if (y) byYear.set(y, [...(byYear.get(y) ?? []), i]);
  });
  // the years with unopened games, newest first (any years at all if nothing's sealed)
  let years = [...byYear.entries()].filter(([, items]) => items.some((i) => !i.played)).map(([y]) => y);
  if (!years.length) years = [...byYear.keys()];
  if (!years.length) years = ['1997'];
  years.sort((a, b) => b.localeCompare(a));
  const cap = Math.max(1, opts.maxRooms ?? 6);
  if (years.length > cap) years = Array.from({ length: cap }, (_, i) => years[Math.round((i * (years.length - 1)) / (cap - 1))]);
  const N = years.length;
  // how grey the back room gets: the dustier the library, the further the colour drains
  const grade = opts.inventory.total ? dustGrade(opts.inventory) : null;
  const maxFade = { A: 0.55, B: 0.65, C: 0.75, D: 0.85, F: 0.95 }[grade?.grade ?? 'C'];
  const avgDust = Math.round(grade?.average ?? 0);

  const scene = new THREE.Scene();
  const hazeCol = 0xb3aebf;
  scene.background = new THREE.Color(hazeCol);
  scene.fog = new THREE.Fog(hazeCol, 8, 26);
  const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

  // fading: colours lose saturation and lean lilac; textures are redrawn desaturated with a lilac wash
  const fc = (hex: number, f: number) => {
    const c = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    c.setHSL(hsl.h, hsl.s * Math.max(0, 1 - f * 1.15), hsl.l);
    return c.lerp(DUST, f * 0.5).getHex();
  };
  const ft = (src: THREE.CanvasTexture, f: number) => {
    if (f < 0.02) return src;
    const img = src.image as HTMLCanvasElement;
    const t = canvasTexture(img.width, img.height, (g, w, h) => {
      g.filter = `saturate(${Math.max(0, 1 - f * 1.15)}) brightness(${1 + f * 0.2}) contrast(${1 - f * 0.25})`;
      g.drawImage(img, 0, 0);
      g.filter = 'none';
      g.globalAlpha = f * 0.5;
      g.fillStyle = '#a49fb2';
      g.fillRect(0, 0, w, h);
    });
    t.wrapS = src.wrapS;
    t.wrapT = src.wrapT;
    t.repeat.copy(src.repeat);
    return t;
  };

  const baseCarpet = carpetTexture(ROOM.w, ROOM.d);
  const basePaint = wallPaintTexture();
  const baseWains = wainscotTexture();
  const basePeg = pegboardTexture();
  const baseLam = laminateTexture();
  const baseCeil = canvasTexture(32, 32, (g, w, h) => {
    px(g, '#d0cbb8', 0, 0, w, h);
    for (let i = 0; i < 160; i++) px(g, '#c2bda8', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
    px(g, '#a8a290', 0, 0, w, 1);
    px(g, '#a8a290', 0, 0, 1, h);
  });
  baseCeil.wrapS = baseCeil.wrapT = THREE.RepeatWrapping;
  baseCeil.repeat.set(ROOM.w / 0.6, ROOM.d / 0.6);

  const obstacles: Rect[] = [];
  const exits: THREE.Object3D[] = [];
  const rooms: THREE.Group[] = [];
  const motes: Array<{ pts: THREE.Points; base: Float32Array }> = [];
  const covers = new Map<string, THREE.MeshLambertMaterial>();
  let alive = true;
  const WAINSCOT = 0.95;

  const buildRoom = (ri: number) => {
    const year = years[ri];
    const f = N > 1 ? (maxFade * ri) / (N - 1) : 0;
    const oz = -ri * ROOM.d;
    const room = new THREE.Group();
    room.position.z = oz;
    scene.add(room);
    rooms.push(room);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      room.add(m);
      return m;
    };
    const box = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0) =>
      add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, ry);
    const block = (r: Rect) => obstacles.push([r[0], r[1], r[2] + oz, r[3] + oz]);

    const bought = byYear.get(year) ?? [];
    const sealed = bought.filter((i) => !i.played);
    const stock = sealed.length ? sealed : all.filter((i) => !i.played).slice(0, 24);
    if (!stock.length) stock.push(...all.slice(0, 24));

    // ---- surfaces
    const floor = add(new THREE.PlaneGeometry(ROOM.w, ROOM.d), lam(0xffffff, { map: ft(baseCarpet, f) }), 0, 0, -ROOM.d / 2);
    floor.rotation.x = -Math.PI / 2;
    const ceil = add(new THREE.PlaneGeometry(ROOM.w, ROOM.d), lam(0xffffff, { map: ft(baseCeil, f) }), 0, ROOM.h, -ROOM.d / 2);
    ceil.rotation.x = Math.PI / 2;
    const paint = ft(basePaint, f);
    const wains = ft(baseWains, f);
    const stripeM = lam(fc(0xef5dff, f));
    const paintM = (len: number, h: number) => lam(0xffffff, { map: repeatOf(paint, len / 1.2, h / 1.2) });

    // a wall: teal paint over a pink stripe over wood wainscot
    const wallSeg = (len: number, cx: number, cz: number, ry: number) => {
      if (len <= 0.01) return;
      add(new THREE.PlaneGeometry(len, ROOM.h - WAINSCOT - 0.06), paintM(len, ROOM.h - WAINSCOT), cx, WAINSCOT + 0.06 + (ROOM.h - WAINSCOT - 0.06) / 2, cz, ry);
      add(new THREE.PlaneGeometry(len, 0.06), stripeM, cx, WAINSCOT + 0.03, cz, ry);
      add(new THREE.PlaneGeometry(len, WAINSCOT), lam(0xffffff, { map: repeatOf(wains, len / 0.4, 1) }), cx, WAINSCOT / 2, cz, ry);
    };
    /** A wall with a doorway at gapAt along it; `beyond` paints what's through it (null: really open). */
    const wall = (w: number, x: number, z: number, ry: number, gapAt?: number, gapW = DOOR_W, beyond: number | null = null) => {
      const dir = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
      if (gapAt === undefined) {
        wallSeg(w, x, z, ry);
        return null;
      }
      const left = w / 2 + gapAt - gapW / 2;
      const right = w / 2 - gapAt - gapW / 2;
      wallSeg(left, x + dir.x * (-w / 2 + left / 2), z + dir.z * (-w / 2 + left / 2), ry);
      wallSeg(right, x + dir.x * (w / 2 - right / 2), z + dir.z * (w / 2 - right / 2), ry);
      add(new THREE.PlaneGeometry(gapW, ROOM.h - 2.1), paintM(gapW, ROOM.h - 2.1), x + dir.x * gapAt, 2.1 + (ROOM.h - 2.1) / 2, z + dir.z * gapAt, ry);
      if (beyond === null) return null;
      const through = add(new THREE.PlaneGeometry(gapW, 2.1), new THREE.MeshBasicMaterial({ color: beyond }), 0, 1.05, 0, ry);
      through.position.set(x + dir.x * gapAt + Math.sin(ry) * -2.5, 1.05, z + dir.z * gapAt + Math.cos(ry) * -2.5);
      return through;
    };
    wall(ROOM.d, -ROOM.w / 2, -ROOM.d / 2, Math.PI / 2); // left: the wall of return slots
    wall(ROOM.d, ROOM.w / 2, -ROOM.d / 2, -Math.PI / 2); // right: solid (the side doorway onto a painted panel read as a glitch)
    // far: the way on to an older year; the last room's doorway opens onto haze
    wall(ROOM.w, 0, -ROOM.d, 0, DOOR_X, DOOR_W, null); // the last room's opens on the planetarium
    // front: the first room's door back to the hall; every other room's is the one you came through
    if (ri === 0) {
      const back = wall(ROOM.w, 0, 0, Math.PI, -BACKLOG_ENTRY[0], 1.0, 0xd9d6cc);
      if (back) exits.push(back);
      // the green EXIT over it, like the one on the hall side
      const exitTex = canvasTexture(48, 16, (g, w, h) => {
        px(g, '#0b1b0e', 0, 0, w, h);
        g.fillStyle = '#46ff8a';
        g.font = 'bold 12px monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('EXIT', w / 2, h / 2 + 1);
      });
      exits.push(add(new THREE.PlaneGeometry(0.46, 0.16), new THREE.MeshBasicMaterial({ map: exitTex, fog: false }), BACKLOG_ENTRY[0], 2.3, -0.02, Math.PI));
    } else {
      wall(ROOM.w, 0, 0, Math.PI, -DOOR_X, DOOR_W, null);
      // the wall between this room and the last: solid either side of the doorway
      block([-ROOM.w / 2, DOOR_X - DOOR_W / 2 + 0.05, -0.06, 0.06]);
      block([DOOR_X + DOOR_W / 2 - 0.05, ROOM.w / 2, -0.06, 0.06]);
    }
    // over the far doorway: SAM's hand-lettered sign for the next year back
    if (ri < N - 1) {
      const nt = canvasTexture(48, 16, (g, w, h) => {
        px(g, '#b08a58', 0, 0, w, h);
        g.fillStyle = '#1b1c22';
        g.font = 'bold 11px monospace';
        g.textAlign = 'center';
        g.fillText(`${years[ri + 1]} >`, w / 2, 12);
      });
      add(new THREE.PlaneGeometry(0.62, 0.2), lam(fc(0xffffff, f), { map: nt }), DOOR_X, 2.3, -ROOM.d + 0.02);
    }

    // ---- lights: a grid of troffers; the further back, the more of them have died
    const tubeOn = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfffbf0).lerp(new THREE.Color(0xe9e4f2), f).getHex(), fog: false });
    const tubeOff = new THREE.MeshBasicMaterial({ color: fc(0xb8b4a0, f) });
    for (let x = -3; x <= 3; x += 3)
      for (let z = -1.8; z >= -ROOM.d + 1; z -= 3) {
        const t = add(new THREE.PlaneGeometry(1.2, 0.6), rnd() < f * 0.45 ? tubeOff : tubeOn, x, ROOM.h - 0.01, z);
        t.rotation.x = Math.PI / 2;
      }

    // ---- the stock: covers on game boxes, real art when it loads, faded with the room
    const caseM = lam(fc(0x3a3644, f));
    const coverTint = new THREE.Color(0xffffff).lerp(new THREE.Color(0xc4bdd0), f * 0.85).getHex();
    const gameBox = (item: StoreItem, x: number, y: number, z: number, ry: number, scale = 1) => {
      const key = `${item.appId}:${ri}`;
      let face = covers.get(key);
      if (!face) {
        const made = lam(coverTint, { map: ft(coverTexture(item, 0x6d6a7a), f) });
        face = made;
        covers.set(key, made);
        loadCover(item, 40, 60).then((img) => {
          if (!img || !alive) return;
          made.map = canvasTexture(40, 60, (g) => {
            g.filter = `saturate(${Math.max(0, 1 - f * 1.1)}) brightness(${1 + f * 0.15})`;
            g.drawImage(img, 0, 0, 40, 60);
          });
          made.needsUpdate = true;
        });
      }
      const mats = [caseM, caseM, caseM, caseM, face, caseM];
      return box(0.17 * scale, 0.24 * scale, 0.04 * scale, mats, x, y + 0.12 * scale, z, ry);
    };
    // shipping cartons stamped with the year
    const cartonTex = canvasTexture(32, 24, (g, w) => {
      px(g, '#b08a58', 0, 0, w, 24);
      px(g, '#c8a46a', 0, 10, w, 4); // tape
      g.fillStyle = '#3a2614';
      g.font = 'bold 8px monospace';
      g.fillText(year, 6, 22);
    });
    const cartonM = lam(fc(0xffffff, f * 0.8), { map: ft(cartonTex, f) });
    const carton = (x: number, y: number, z: number, ry: number) => box(0.5, 0.36, 0.4, cartonM, x, y + 0.18, z, ry);

    // the store's gondolas, two rows running off toward the far wall, this year's boxes face out
    const peg = ft(basePeg, f);
    const lamTex = ft(baseLam, f);
    let k = 0;
    [-2.7, 1.9].forEach((gx) => {
      const L = 2.4;
      for (let seg = 0; seg < 2; seg++) {
        const zc = -2.6 - seg * (L + 0.5) - L / 2;
        box(0.5, 1.9, L, lam(0xffffff, { map: repeatOf(peg, L / 0.5, 1.9 / 0.5) }), gx, 0.95, zc);
        box(0.92, 1.95, 0.06, lam(fc(0x5d5a68, f)), gx, 0.975, zc + L / 2 + 0.03);
        block([gx - 0.47, gx + 0.47, zc - L / 2, zc + L / 2 + 0.07]);
        for (let sh = 0; sh < 5; sh++) {
          const y = 0.2 + sh * 0.36;
          box(0.9, 0.03, L, lam(0xffffff, { map: repeatOf(lamTex, 1, L / 0.6) }), gx, y, zc);
          [-1, 1].forEach((side) => {
            for (let b = 0; b < 11; b++) {
              // further back, more of the facings stand empty
              if (rnd() < 0.1 + f * 0.35) continue;
              const item = stock[k++ % stock.length];
              const bz = zc - L / 2 + 0.12 + b * 0.21;
              gameBox(item, gx + side * 0.4, y + 0.015, bz, side > 0 ? Math.PI / 2 : -Math.PI / 2);
            }
          });
        }
      }
      // a hanging aisle sign, in the store's style, with the year where the genre goes
      const SZ = -2.6 - 2.4 - 0.25;
      const sign = add(new THREE.PlaneGeometry(1.1, 0.4), new THREE.MeshBasicMaterial({ map: ft(aisleSignTexture(`AISLE ${year}`, '#ffd866'), f) }), gx, 2.2, SZ);
      sign.rotation.z = f * 0.12 * (gx < 0 ? 1 : -1); // further back, the signs hang crooked
      [-0.42, 0.42].forEach((dx) => box(0.012, ROOM.h - 2.4, 0.012, lam(0x8a8794), gx + dx, (2.4 + ROOM.h) / 2, SZ));
    });

    // the return-slot wall: brushed-steel drops set into the left wall, every one of them full;
    // what came back piles up under each slot and nobody reshelved it
    const steel = lam(fc(0xb8bcc4, f));
    const slotLabel = ft(
      canvasTexture(32, 8, (g, w, h) => {
        px(g, '#ffd866', 0, 0, w, h);
        g.fillStyle = '#1b1c22';
        g.font = 'bold 7px monospace';
        g.fillText('RETURNS', 2, 7);
      }),
      f,
    );
    for (let r = 0; r < 4; r++) {
      const z = -1.9 - r * 2.3;
      block([-ROOM.w / 2, -ROOM.w / 2 + 0.65, z - 0.45, z + 0.45]);
      box(0.04, 0.34, 0.62, steel, -ROOM.w / 2 + 0.02, 1.15, z);
      box(0.05, 0.07, 0.48, lam(0x0b0b0b), -ROOM.w / 2 + 0.03, 1.2, z);
      add(new THREE.PlaneGeometry(0.36, 0.09), lam(fc(0xffffff, f), { map: slotLabel }), -ROOM.w / 2 + 0.05, 1.42, z, Math.PI / 2);
      const pile = 4 + Math.floor(rnd() * 6);
      for (let i = 0; i < pile; i++) {
        const m = gameBox(stock[k++ % stock.length], -ROOM.w / 2 + 0.25 + rnd() * 0.3, 0, z + (rnd() - 0.5) * 0.6, rnd() * Math.PI, 1.5);
        m.rotation.x = -Math.PI / 2;
        m.position.y = 0.03 + i * 0.04;
      }
    }

    // a shrink-wrapped pallet of the year's boxes, waiting since delivery
    // (in the first room it's Bob's; it sits right of the doorway on, so the way through stays clear)
    const palletZ = -ROOM.d + 1.1;
    const px0 = BACKLOG_PALLET[0];
    box(1.1, 0.12, 1.0, lam(fc(0x9a7a52, f)), px0, 0.06, palletZ);
    block([px0 - 0.58, px0 + 0.58, palletZ - 0.52, palletZ + 0.52]);
    for (let i = 0; i < 3; i++) for (let c = 0; c < 2; c++) carton(px0 - 0.26 + c * 0.52, 0.12 + i * 0.36, palletZ, 0);
    box(1.12, 1.12, 0.84, new THREE.MeshLambertMaterial({ color: 0xe8f0f4, transparent: true, opacity: 0.32, depthWrite: false }), px0, 0.12 + 0.56, palletZ);

    // towers on the floor: cartons stacked 1-3 high with the year's boxes leaning on them, face out,
    // and a flat stack beside; crooked, and one fallen. Deeper back: dustier, fewer, more fallen.
    const towers = 3 + Math.floor(rnd() * 2);
    for (let t = 0; t < towers; t++) {
      const tx = -1.6 + rnd() * 2.4;
      const tz = -3.4 - rnd() * 5.6;
      const ry = (rnd() - 0.5) * 0.5;
      // Bob's spots stay clear (he turns up in any room), and so does the way through to the next room
      if (BACKLOG_BOB_SPOTS.some(([bx, bz]) => Math.hypot(tx + 0.15 - bx, tz + 0.25 - bz) < 1.5)) continue;
      if (Math.abs(tx - DOOR_X) < 1.2 && tz < -ROOM.d + 2.6) continue;
      // nor the inchworm's lane, down the line of doorways
      if (tx - 0.4 < DOOR_X + 0.5 && tx + 0.7 > DOOR_X - 0.5) continue;
      block([tx - 0.4, tx + 0.7, tz - 0.3, tz + 0.75]);
      const high = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < high; i++) carton(tx + (rnd() - 0.5) * 0.08, i * 0.36, tz, ry + (rnd() - 0.5) * 0.25);
      const lean = 2 + Math.floor(rnd() * 3);
      for (let i = 0; i < lean; i++) {
        const m = gameBox(stock[k++ % stock.length], tx - 0.18 + i * 0.19, 0, tz + 0.24, ry, 1.5);
        m.rotation.x = -0.18;
        m.position.y = 0.18;
      }
      const flat = 3 + Math.floor(rnd() * 6);
      for (let i = 0; i < flat; i++) {
        const m = gameBox(stock[k++ % stock.length], tx + 0.5, 0, tz + 0.05, ry + (rnd() - 0.5) * 0.3, 1.5);
        m.rotation.x = -Math.PI / 2;
        m.position.y = 0.035 + i * 0.062;
      }
      if (rnd() < 0.6 + f * 0.3) {
        const m = gameBox(stock[k++ % stock.length], tx + 0.2, 0, tz + 0.6, rnd() * 3, 1.5);
        m.rotation.x = -Math.PI / 2;
        m.position.y = 0.03;
      }
    }

    // ---- notes taped to the wall: the year's real numbers. Further back, the dust starts writing them.
    const unopenedCents = sealed.reduce((t, i) => t + (i.priceCents ?? 0), 0);
    const oldest = [...sealed].filter((i) => i.releaseDate).sort((a, b) => a.releaseDate!.localeCompare(b.releaseDate!))[0];
    const days = oldest ? Math.floor((Date.now() - new Date(oldest.releaseDate!).getTime()) / 86_400_000) : 0;
    const front = [
      [`${year}:`, 'THE YEAR OF', 'THE BUNDLE'],
      [`${bought.length} FROM ${year}.`, `${sealed.length} NEVER`, 'OPENED.'],
      ['IF FOUND', 'PLEASE PLAY'],
      ['DO NOT STACK', 'MORE THAN 6', '(WE DID)'],
      [`$${Math.round(unopenedCents / 100)} OF`, 'SHRINKWRAP', '(TODAY $)'],
    ];
    const deep = [
      [`${year}.`, `${sealed.length} STILL`, 'SEALED.'],
      ['LAST DUSTED:', 'NEVER'],
      [`AVG DUST`, `${avgDust}%`, 'AND RISING'],
      oldest ? [oldest.title.split(':')[0].slice(0, 13).toUpperCase(), 'CAME OUT', `${days} DAYS AGO`] : ['IT WAITED'],
      ['IT GETS', 'QUIETER', 'FURTHER IN'],
    ];
    const lines = f < 0.3 ? front : f < 0.6 ? [front[1], deep[1], front[2], deep[3], deep[2]] : deep;
    // a lined index card, bigger than it was, every line sized to fit (no more clipped words)
    const note = (ls: string[], x: number, y: number, z: number, ry: number) => {
      const t = canvasTexture(120, 96, (g, w, h) => {
        px(g, '#f4efd8', 0, 0, w, h);
        px(g, '#e8dcae', 0, 0, w, 8);
        for (let yy = 30; yy < h; yy += 20) px(g, '#d9d3bd', 4, yy + 4, w - 8, 1);
        px(g, '#c8a46a', w / 2 - 10, 0, 20, 6); // tape
        g.fillStyle = '#2a2a6a';
        ls.forEach((l, i) => {
          let size = 18;
          g.font = `bold ${size}px monospace`;
          while (size > 9 && g.measureText(l).width > w - 12) g.font = `bold ${--size}px monospace`;
          g.fillText(l, 6, 30 + i * 20);
        });
      });
      const m = add(new THREE.PlaneGeometry(0.82, 0.66), lam(fc(0xffffff, f * 0.7), { map: t }), x, y, z, ry);
      m.rotation.z = (rnd() - 0.5) * (0.12 + f * 0.2);
    };
    // writing on the walls: a stencilled band up top (the room's numbers, painted by the store), and
    // further back, marker on the paint (by someone who isn't the store)
    const paintText = (text: string, x: number, y: number, z: number, ry: number, width: number, height: number, style: 'stencil' | 'marker', color: string) => {
      const W = Math.round(width * 100);
      const H = Math.round(height * 100);
      const t = canvasTexture(W, H, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = color;
        g.textBaseline = 'middle';
        if (style === 'stencil') {
          let size = h * 0.8;
          g.font = `bold ${size}px monospace`;
          while (size > 8 && g.measureText(text).width > w * 0.96) g.font = `bold ${--size}px monospace`;
          g.textAlign = 'center';
          // stencil bridges: thin gaps through the letters
          g.fillText(text, w / 2, h / 2);
          g.globalCompositeOperation = 'destination-out';
          for (let xx = 0; xx < w; xx += size * 0.6) g.fillRect(xx + size * 0.28, 0, Math.max(1, size * 0.06), h);
          g.globalCompositeOperation = 'source-over';
        } else {
          let size = h * 0.7;
          g.font = `italic bold ${size}px monospace`;
          while (size > 8 && g.measureText(text).width > w * 0.94) g.font = `italic bold ${--size}px monospace`;
          g.save();
          g.translate(w * 0.03, h / 2);
          g.rotate(-0.04);
          g.fillText(text, 0, 0);
          g.restore();
        }
      });
      const m = add(new THREE.PlaneGeometry(width, height), new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.25, opacity: style === 'stencil' ? 0.85 - f * 0.4 : 0.9 }), x, y, z, ry);
      return m;
    };
    const ink = '#' + new THREE.Color(fc(0x2a3f3c, f)).getHexString();
    paintText(`AISLE ${year}`, ROOM.w / 2 - 0.012, 2.32, -ROOM.d / 2, -Math.PI / 2, 5.4, 0.42, 'stencil', ink);
    paintText(`${sealed.length} SEALED · ${bought.length - sealed.length} OPENED`, -ROOM.w / 2 + 0.012, 2.32, -ROOM.d / 2, Math.PI / 2, 5.4, 0.36, 'stencil', ink);
    if (f > 0.25) {
      const scrawls = [
        'PLAY ME',
        oldest ? `${oldest.title.split(':')[0].toUpperCase().slice(0, 22)} WAS HERE` : 'SOMEONE WAS HERE',
        'WHO STACKED THIS',
        `${year} NEVER ENDED`,
        'BOB WAS HERE',
        'IT GETS QUIETER',
        'STILL IN THE WRAP',
      ];
      const pickS = () => scrawls.splice(Math.floor(rnd() * scrawls.length), 1)[0];
      const marker = ['#c2321e', '#2a2a6a', '#3a3a3a'][Math.floor(rnd() * 3)];
      // the far wall, either side of the doorway, above the notes; and low on the right wall
      paintText(pickS(), -3.4, 2.05, -ROOM.d + 0.012, 0, 1.9, 0.34, 'marker', marker);
      if (f > 0.45) paintText(pickS(), 2.2, 2.08, -ROOM.d + 0.012, 0, 2.0, 0.34, 'marker', marker);
      if (f > 0.6) paintText(pickS(), ROOM.w / 2 - 0.012, 1.2, -2.6, -Math.PI / 2, 1.6, 0.3, 'marker', marker);
    }
    const spots: Array<[number, number, number, number]> = [
      [1.2, 1.45, -ROOM.d + 0.01, 0],
      [3.0, 1.6, -ROOM.d + 0.01, 0],
      [ROOM.w / 2 - 0.01, 1.5, -6.6, -Math.PI / 2], // clear of the fortune machine's spots
      [-2.8, 1.55, -ROOM.d + 0.01, 0],
      [ROOM.w / 2 - 0.01, 1.4, -8.6, -Math.PI / 2],
    ];
    lines.forEach((ls, i) => spots[i] && note(ls, ...spots[i]));

    // SAM's hand-lettered year sign, hanging on two strings; the further back, the more it's slipped
    const yearTex = canvasTexture(64, 28, (g, w, h) => {
      px(g, '#b08a58', 0, 0, w, h);
      g.fillStyle = '#1b1c22';
      g.font = 'bold 18px monospace';
      g.textAlign = 'center';
      g.fillText(year, w / 2, 21);
    });
    const yearSign = add(new THREE.PlaneGeometry(0.9, 0.4), lam(0xffffff, { map: ft(yearTex, f), side: THREE.DoubleSide }), 0.6, 2.15, -4.2);
    yearSign.rotation.z = f * 0.35;
    [-0.35, 0.35].forEach((dx, i) => box(0.01, ROOM.h - 2.35 + (i ? f * 0.3 : 0), 0.01, lam(0x2a2a2a), 0.6 + dx, (2.35 + ROOM.h) / 2, -4.2));

    // ---- dust in the air: motes hanging in the light, thicker the further back
    const n = Math.floor(f * 260);
    if (n > 0) {
      const p = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        p[i * 3] = (rnd() - 0.5) * (ROOM.w - 0.6);
        p[i * 3 + 1] = 0.3 + rnd() * (ROOM.h - 0.5);
        p[i * 3 + 2] = -0.3 - rnd() * (ROOM.d - 0.6);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(p.slice(), 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xe6e1ee, size: 0.014, transparent: true, opacity: 0.55, depthWrite: false }));
      room.add(pts);
      motes.push({ pts, base: p });
    }
  };
  for (let i = 0; i < N; i++) buildRoom(i);
  const toyBox = addBacklogToys({
    inventory: opts.inventory,
    rooms,
    roomDepth: ROOM.d,
    fade: (ri) => (N > 1 ? (maxFade * ri) / (N - 1) : 0),
    dusty: fc,
    rnd,
    obstacles,
    lane: { x: DOOR_X, z0: -1.6, z1: -N * ROOM.d + 1.2 },
  });

  // ---- light: one ambient for the whole chain, three ceiling lights that follow you room to room
  // (a fixed count, so walking between rooms never changes the light setup)
  scene.add(new THREE.AmbientLight(0xfff6e8, 1.25));
  const pools = [0, 1, 2].map(() => {
    const l = new THREE.PointLight(0xfff4e0, 6, 10);
    scene.add(l);
    return l;
  });
  let shown = -1;
  const focus = (z: number) => {
    const at = Math.max(0, Math.min(N - 1, Math.floor(-z / ROOM.d)));
    if (at === shown) return;
    shown = at;
    toyBox.focus(at);
    // only this room and its neighbours draw; the haze hides the rest, and thickens further back
    rooms.forEach((r, i) => (r.visible = Math.abs(i - at) <= 1));
    const fh = N > 1 ? (maxFade * at) / (N - 1) : 0;
    const fog = scene.fog as THREE.Fog;
    fog.near = 8 - fh * 6;
    fog.far = 26 - fh * 12;
    [at - 1, at, at + 1].forEach((ri, j) => {
      const l = pools[j];
      const ok = ri >= 0 && ri < N;
      l.intensity = ok ? 6 : 0;
      const f = N > 1 ? (maxFade * Math.max(0, ri)) / (N - 1) : 0;
      l.color.setHex(0xfff4e0).lerp(new THREE.Color(0xe9e4f2), f);
      l.position.set(0, ROOM.h - 0.3, -Math.max(0, ri) * ROOM.d - ROOM.d / 2);
    });
  };
  focus(BACKLOG_ENTRY[1]);

  // ---- camera: standing just inside the doorway, a slow look around (preview); the store drives it otherwise
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 40);
  camera.position.set(BACKLOG_ENTRY[0], 1.6, BACKLOG_ENTRY[1]);
  camera.lookAt(BACKLOG_ENTRY[0] + 0.4, 1.4, -ROOM.d + 1);
  return {
    scene,
    camera,
    year: years[0],
    years,
    bounds: [-ROOM.w / 2, ROOM.w / 2, -N * ROOM.d - toyBox.extraDepth, 0],
    exitPoint: toyBox.exitPoint,
    obstacles,
    exits,
    toys: toyBox.toys,
    focus,
    update(dt, t) {
      toyBox.update(dt, t);
      if (!opts.controlled) {
        const sway = Math.sin(t * 0.2) * 0.25;
        camera.lookAt(-0.2 + sway * 3, 1.25, -ROOM.d + 1);
      }
      // the motes drift, very slowly
      motes.forEach(({ pts, base }, j) => {
        if (!pts.parent?.visible) return;
        const a = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = a.array as Float32Array;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i] = base[i] + Math.sin(t * 0.15 + i + j) * 0.08;
          arr[i + 1] = base[i + 1] + Math.sin(t * 0.11 + i * 0.7) * 0.06;
        }
        a.needsUpdate = true;
      });
    },
    dispose() {
      alive = false;
      toyBox.dispose();
      disposeScene(scene);
    },
  };
}
