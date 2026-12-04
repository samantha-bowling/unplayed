import * as THREE from 'three';
import { disposeScene, type Stage } from '../engine/pixelRenderer';
import { canvasTexture, coverTexture, px } from '../engine/textures';
import { aisleSignTexture, carpetTexture, laminateTexture, pegboardTexture, repeatOf, wainscotTexture, wallPaintTexture } from '../engine/surfaces';
import { loadCover } from '../engine/shelfArt';
import { seeded } from '../lib/picker';
import type { Inventory, StoreItem } from '../data/inventory';

/**
 * The Backlog: the stockroom behind EMPLOYEES ONLY, built out of the player's unopened games.
 * MOCKUP: one room (one release year), day or night, laid out from a seed. The full version
 * strings rooms together oldest-deepest and remembers visits.
 *
 * Its motif is the store's own, not anyone else's: the same teal walls, pink stripe, wood wainscot,
 * confetti carpet and pegboard gondolas, gone on too long. Aisles signed with years instead of
 * genres, a wall of return slots where games came back and never got reshelved, shrink-wrapped pallets.
 *
 * Day is playful: the store at its tidiest, SAM's cardboard signs, jokey notes, crooked towers.
 * Night is the same room gone quiet: tubes dying, colour draining, boxes turned to face the pegboard,
 * notes that know exactly how long it's been.
 */
export interface BacklogOptions {
  inventory: Inventory;
  mood: 'day' | 'night';
  /** Which release year this room holds; defaults to the year with the most unopened games. */
  year?: string;
  seed?: number;
  /** The store walks you around (camera, keys) instead of the mockup's slow look. */
  controlled?: boolean;
}

/** [x0, x1, z0, z1] on the floor. */
type Rect = [number, number, number, number];

export const BACKLOG_ROOM = { w: 9, d: 11, h: 2.7 };
const ROOM = BACKLOG_ROOM;
/** Where you come in: the doorway in the wall behind you, back to the store. */
export const BACKLOG_ENTRY: [number, number] = [-0.6, -0.7];
/** Where Bob works: by the pallet, at the far end. Nothing gets stacked here. */
export const BACKLOG_BOB: [number, number] = [0.7, -8.5];

export interface BacklogStage extends Stage {
  year: string;
  bounds: Rect;
  /** Everything you'd walk into, as floor rectangles. */
  obstacles: Rect[];
  /** Click any of these to go back out to the store. */
  exits: THREE.Object3D[];
}

export function buildBacklog(opts: BacklogOptions): BacklogStage {
  const night = opts.mood === 'night';
  const rnd = seeded(opts.seed ?? Date.now());
  const all = [...opts.inventory.shelved, ...opts.inventory.stockroom].filter((i) => !i.extra);
  const byYear = new Map<string, StoreItem[]>();
  all.forEach((i) => {
    // rooms are release years: acquisition_date is the import time (randomised by the old importer),
    // so it can't place a game in the year it was bought
    const y = i.releaseDate?.slice(0, 4);
    if (y) byYear.set(y, [...(byYear.get(y) ?? []), i]);
  });
  const year =
    opts.year ?? [...byYear.entries()].sort((a, b) => b[1].filter((i) => !i.played).length - a[1].filter((i) => !i.played).length)[0]?.[0] ?? '1997';
  const bought = byYear.get(year) ?? [];
  const sealed = bought.filter((i) => !i.played);
  const stock = sealed.length ? sealed : all.filter((i) => !i.played).slice(0, 24);

  const scene = new THREE.Scene();
  const fogCol = night ? 0x0c1412 : 0x9fb8b0;
  scene.background = new THREE.Color(fogCol);
  scene.fog = night ? new THREE.Fog(fogCol, 2, 13) : new THREE.Fog(fogCol, 9, 22);
  const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    scene.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0) =>
    add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, ry);

  // ---- surfaces: the store's own. Night drains them toward grey-green.
  const tint = (day: number, nite: number) => (night ? nite : day);
  const floor = add(new THREE.PlaneGeometry(ROOM.w, ROOM.d), lam(tint(0xffffff, 0x8a9a8a), { map: carpetTexture(ROOM.w, ROOM.d) }), 0, 0, -ROOM.d / 2);
  floor.rotation.x = -Math.PI / 2;
  const ceilTex = canvasTexture(32, 32, (g, w, h) => {
    px(g, '#d0cbb8', 0, 0, w, h);
    for (let i = 0; i < 160; i++) px(g, '#c2bda8', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
    px(g, '#a8a290', 0, 0, w, 1);
    px(g, '#a8a290', 0, 0, 1, h);
  });
  ceilTex.wrapS = ceilTex.wrapT = THREE.RepeatWrapping;
  ceilTex.repeat.set(ROOM.w / 0.6, ROOM.d / 0.6);
  const ceil = add(new THREE.PlaneGeometry(ROOM.w, ROOM.d), lam(tint(0xffffff, 0x6a6e60), { map: ceilTex }), 0, ROOM.h, -ROOM.d / 2);
  ceil.rotation.x = Math.PI / 2;
  const paint = wallPaintTexture();
  const wains = wainscotTexture();
  const stripeM = lam(tint(0xef5dff, 0x6a4a6a));
  const WAINSCOT = 0.95;

  // a wall: teal paint over a pink stripe over wood wainscot, optionally with a doorway
  const wallSeg = (len: number, cx: number, cz: number, ry: number) => {
    const up = add(new THREE.PlaneGeometry(len, ROOM.h - WAINSCOT - 0.06), lam(tint(0xffffff, 0x7a8a80), { map: repeatOf(paint, len / 1.2, (ROOM.h - WAINSCOT) / 1.2) }), cx, WAINSCOT + 0.06 + (ROOM.h - WAINSCOT - 0.06) / 2, cz, ry);
    add(new THREE.PlaneGeometry(len, 0.06), stripeM, cx, WAINSCOT + 0.03, cz, ry);
    add(new THREE.PlaneGeometry(len, WAINSCOT), lam(tint(0xffffff, 0x7a7468), { map: repeatOf(wains, len / 0.4, 1) }), cx, WAINSCOT / 2, cz, ry);
    return up;
  };
  const wall = (w: number, x: number, z: number, ry: number, gapAt?: number, gapW = 1.3, beyondColor?: number) => {
    const dir = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
    if (gapAt === undefined) return wallSeg(w, x, z, ry);
    const left = w / 2 + gapAt - gapW / 2;
    const right = w / 2 - gapAt - gapW / 2;
    wallSeg(left, x + dir.x * (-w / 2 + left / 2), z + dir.z * (-w / 2 + left / 2), ry);
    wallSeg(right, x + dir.x * (w / 2 - right / 2), z + dir.z * (w / 2 - right / 2), ry);
    add(new THREE.PlaneGeometry(gapW, ROOM.h - 2.1), lam(tint(0xffffff, 0x7a8a80), { map: paint }), x + dir.x * gapAt, 2.1 + (ROOM.h - 2.1) / 2, z + dir.z * gapAt, ry);
    // through the doorway: more of the same, darker, then nothing
    const beyond = add(new THREE.PlaneGeometry(gapW, 2.1), new THREE.MeshBasicMaterial({ color: beyondColor ?? (night ? 0x040606 : 0x2b4a47) }), 0, 1.05, 0, ry);
    beyond.position.set(x + dir.x * gapAt + Math.sin(ry) * -2.5, 1.05, z + dir.z * gapAt + Math.cos(ry) * -2.5);
    return beyond;
  };
  const obstacles: Rect[] = [];
  const exits: THREE.Object3D[] = [];
  wall(ROOM.d, -ROOM.w / 2, -ROOM.d / 2, Math.PI / 2); // left: the wall of return slots
  wall(ROOM.d, ROOM.w / 2, -ROOM.d / 2, -Math.PI / 2, 1.8); // right, with a doorway
  wall(ROOM.w, 0, -ROOM.d, 0, -1.2); // far, with a doorway
  // behind you: the way back to the store, warm light through it
  const storeSide = wall(ROOM.w, 0, 0, Math.PI, -BACKLOG_ENTRY[0], 1.0, night ? 0x2a2418 : 0xe8d8b0);
  if (storeSide) exits.push(storeSide);
  const backTex = canvasTexture(64, 12, (g, w, h) => {
    px(g, night ? '#2a2a20' : '#ffd866', 0, 0, w, h);
    g.fillStyle = '#1b1c22';
    g.font = 'bold 9px monospace';
    g.fillText('SALES FLOOR', 4, 10);
  });
  exits.push(add(new THREE.PlaneGeometry(0.8, 0.15), lam(night ? 0x8a8470 : 0xffffff, { map: backTex }), BACKLOG_ENTRY[0], 2.3, -0.02, Math.PI));

  // ---- lights: a grid of troffers. Day: all on. Night: most dead, one flickering, one pool in the middle.
  const tubeOn = new THREE.MeshBasicMaterial({ color: night ? 0xd8f0e0 : 0xfffbf0, fog: false });
  const tubeOff = new THREE.MeshBasicMaterial({ color: night ? 0x222a26 : 0xb8b4a0 });
  const troffers: THREE.Mesh[] = [];
  for (let x = -3; x <= 3; x += 3)
    for (let z = -1.8; z >= -ROOM.d + 1; z -= 3) {
      const t = add(new THREE.PlaneGeometry(1.2, 0.6), tubeOn, x, ROOM.h - 0.01, z);
      t.rotation.x = Math.PI / 2;
      troffers.push(t);
    }
  scene.add(new THREE.AmbientLight(night ? 0x5a6a60 : 0xfff6e8, night ? 0.8 : 1.3));
  const flickers: THREE.Mesh[] = [];
  let pool: THREE.PointLight | null = null;
  if (night) {
    troffers.forEach((t, i) => (t.material = i === 4 ? tubeOn : rnd() < 0.75 ? tubeOff : tubeOn));
    flickers.push(troffers[7] ?? troffers[0]);
    pool = new THREE.PointLight(0xdff4e8, 14, 6, 1.4);
    pool.position.set(troffers[4].position.x, ROOM.h - 0.3, troffers[4].position.z);
    scene.add(pool);
  } else {
    [-4.5, -8].forEach((z) => {
      const l = new THREE.PointLight(0xfff4e0, 6, 9);
      l.position.set(0, ROOM.h - 0.3, z);
      scene.add(l);
    });
  }

  // ---- the stock: covers on game boxes, real art when it loads
  const covers = new Map<number, THREE.MeshLambertMaterial>();
  const caseColor = 0x3a3644;
  const gameBox = (item: StoreItem, x: number, y: number, z: number, ry: number, facingWall: boolean, blank: boolean, scale = 1) => {
    const side = lam(night ? 0x4a4638 : caseColor);
    let face = side;
    if (!facingWall && !blank) {
      face = covers.get(item.appId) ?? lam(night ? 0x9a9a88 : 0xffffff, { map: coverTexture(item, 0x6d6a7a) });
      if (!covers.has(item.appId)) {
        covers.set(item.appId, face);
        loadCover(item, 40, 60).then((img) => {
          if (!img || !alive) return;
          face.map = canvasTexture(40, 60, (g) => g.drawImage(img, 0, 0, 40, 60));
          face.needsUpdate = true;
        });
      }
    }
    const mats = [side, side, side, side, facingWall ? side : face, facingWall ? face : side];
    return box(0.17 * scale, 0.24 * scale, 0.04 * scale, mats, x, y + 0.12 * scale, z, ry);
  };
  // shipping cartons stamped with the year
  const cartonTex = canvasTexture(32, 24, (g, w, h) => {
    px(g, '#b08a58', 0, 0, w, h);
    px(g, '#c8a46a', 0, 10, w, 4); // tape
    g.fillStyle = '#3a2614';
    g.font = 'bold 8px monospace';
    g.fillText(year, 6, 22);
  });
  const cartonM = lam(night ? 0x6a6048 : 0xffffff, { map: cartonTex });
  const carton = (x: number, y: number, z: number, ry: number) => box(0.5, 0.36, 0.4, cartonM, x, y + 0.18, z, ry);

  // the store's gondolas, two rows running off toward the far wall, this year's boxes face out on both
  // sides. Night: half the facings empty, some boxes turned to face the pegboard, some covers gone.
  const peg = pegboardTexture();
  const lamTex = laminateTexture();
  let k = 0;
  [-2.7, 1.9].forEach((gx) => {
    const L = 2.4;
    for (let seg = 0; seg < 2; seg++) {
      const zc = -2.6 - seg * (L + 0.5) - L / 2;
      box(0.5, 1.9, L, lam(tint(0xffffff, 0x8a8a80), { map: repeatOf(peg, L / 0.5, 1.9 / 0.5) }), gx, 0.95, zc);
      box(0.92, 1.95, 0.06, lam(tint(0x5d5a68, 0x3a3a40)), gx, 0.975, zc + L / 2 + 0.03);
      obstacles.push([gx - 0.47, gx + 0.47, zc - L / 2, zc + L / 2 + 0.07]);
      for (let sh = 0; sh < 5; sh++) {
        const y = 0.2 + sh * 0.36;
        box(0.9, 0.03, L, lam(tint(0xffffff, 0x8a8a80), { map: repeatOf(lamTex, 1, L / 0.6) }), gx, y, zc);
        [-1, 1].forEach((side) => {
          for (let b = 0; b < 11; b++) {
            if (night ? rnd() < 0.45 : rnd() < 0.1) continue;
            const item = stock[k++ % stock.length];
            const bz = zc - L / 2 + 0.12 + b * 0.21;
            const wallward = night && rnd() < 0.3;
            gameBox(item, gx + side * 0.4, y + 0.015, bz, side > 0 ? Math.PI / 2 : -Math.PI / 2, wallward, night && rnd() < 0.2);
          }
        });
      }
    }
    // a hanging aisle sign, in the store's style, with a year where the genre goes
    const SZ = -2.6 - 2.4 - 0.25; // over the gap between the two runs, so it reads from the doorway
    const sign = add(new THREE.PlaneGeometry(1.1, 0.4), new THREE.MeshBasicMaterial({ map: aisleSignTexture(`AISLE ${year}`, night ? '#5a5060' : '#ffd866'), color: night ? 0x8a8a8a : 0xffffff }), gx, 2.2, SZ);
    sign.rotation.z = night ? 0.12 : 0;
    [-0.42, 0.42].forEach((dx) => box(0.012, ROOM.h - 2.4, 0.012, lam(0x8a8794), gx + dx, (2.4 + ROOM.h) / 2, SZ));
  });

  // the return-slot wall: brushed-steel drops set into the left wall, every one of them full.
  // What came back piles up under each slot; nobody reshelved it.
  const steel = lam(tint(0xb8bcc4, 0x5a5e64));
  for (let r = 0; r < 4; r++) {
    const z = -1.9 - r * 2.3;
    obstacles.push([-ROOM.w / 2, -ROOM.w / 2 + 0.65, z - 0.45, z + 0.45]);
    box(0.04, 0.34, 0.62, steel, -ROOM.w / 2 + 0.02, 1.15, z);
    box(0.05, 0.07, 0.48, lam(0x0b0b0b), -ROOM.w / 2 + 0.03, 1.2, z);
    const label = canvasTexture(32, 8, (g, w, h) => {
      px(g, night ? '#5a5a3a' : '#ffd866', 0, 0, w, h);
      g.fillStyle = '#1b1c22';
      g.font = 'bold 7px monospace';
      g.fillText('RETURNS', 2, 7);
    });
    add(new THREE.PlaneGeometry(0.36, 0.09), lam(0xffffff, { map: label }), -ROOM.w / 2 + 0.05, 1.42, z, Math.PI / 2);
    const pile = night ? 2 + Math.floor(rnd() * 3) : 4 + Math.floor(rnd() * 6);
    for (let i = 0; i < pile; i++) {
      const m = gameBox(stock[k++ % stock.length], -ROOM.w / 2 + 0.25 + rnd() * 0.3, 0, z + (rnd() - 0.5) * 0.6, rnd() * Math.PI, false, night && rnd() < 0.3, 1.5);
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.03 + i * (night ? 0.062 : 0.04);
    }
  }

  // a shrink-wrapped pallet of the year's boxes, waiting since delivery
  const palletX = -0.9;
  const palletZ = -ROOM.d + 1.1;
  box(1.1, 0.12, 1.0, lam(tint(0x9a7a52, 0x4a3e30)), palletX, 0.06, palletZ);
  obstacles.push([palletX - 0.58, palletX + 0.58, palletZ - 0.52, palletZ + 0.52]);
  for (let i = 0; i < 3; i++) for (let c = 0; c < 2; c++) carton(palletX - 0.26 + c * 0.52, 0.12 + i * 0.36, palletZ, 0);
  box(1.12, 1.12, 0.84, new THREE.MeshLambertMaterial({ color: night ? 0x9aa8a4 : 0xe8f0f4, transparent: true, opacity: night ? 0.18 : 0.32, depthWrite: false }), palletX, 0.12 + 0.56, palletZ);

  // towers on the floor: cartons stacked 1-3 high with the year's boxes leaning on them, face out,
  // and a flat stack beside. Day: crooked, one fallen. Night: squared up, too neat.
  const towers = 3 + Math.floor(rnd() * 2);
  for (let t = 0; t < towers; t++) {
    const tx = -1.6 + rnd() * 2.4;
    const tz = night ? -5.2 - rnd() * 4 : -3.4 - rnd() * 5.6;
    const ry = night ? 0 : (rnd() - 0.5) * 0.5;
    // at night the pool of light in the middle is kept clear for the one box that stands in it
    if (night && Math.hypot(tx - troffers[4].position.x, tz - troffers[4].position.z) < 1.6) continue;
    // and Bob's corner stays clear
    if (Math.hypot(tx + 0.15 - BACKLOG_BOB[0], tz + 0.25 - BACKLOG_BOB[1]) < 1.5) continue;
    obstacles.push([tx - 0.4, tx + 0.7, tz - 0.3, tz + 0.75]);
    const high = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < high; i++) carton(tx + (night ? 0 : (rnd() - 0.5) * 0.08), i * 0.36, tz, ry + (night ? 0 : (rnd() - 0.5) * 0.25));
    const lean = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < lean; i++) {
      const m = gameBox(stock[k++ % stock.length], tx - 0.18 + i * 0.19, 0, tz + 0.24, ry, false, night && rnd() < 0.3, 1.5);
      m.rotation.x = -0.18;
      m.position.y = 0.18;
    }
    const flat = 3 + Math.floor(rnd() * 6);
    for (let i = 0; i < flat; i++) {
      const m = gameBox(stock[k++ % stock.length], tx + 0.5, 0, tz + 0.05, ry + (night ? 0 : (rnd() - 0.5) * 0.3), false, false, 1.5);
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.035 + i * 0.062;
    }
    if (!night && rnd() < 0.6) {
      const m = gameBox(stock[k++ % stock.length], tx + 0.2, 0, tz + 0.6, rnd() * 3, false, false, 1.5);
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.03;
    }
  }

  // ---- notes taped to the wall: the year's real numbers. Day: SAM being SAM. Night: the room being sure.
  const unopenedCents = sealed.reduce((t, i) => t + (i.priceCents ?? 0), 0);
  const oldest = [...sealed].filter((i) => i.releaseDate).sort((a, b) => a.releaseDate!.localeCompare(b.releaseDate!))[0];
  const days = oldest ? Math.floor((Date.now() - new Date(oldest.releaseDate!).getTime()) / 86_400_000) : 0;
  const dayNotes = [
    [`${year}:`, 'THE YEAR OF', 'THE BUNDLE'],
    [`${bought.length} FROM ${year}.`, `${sealed.length} NEVER`, 'OPENED.'],
    ['IF FOUND', 'PLEASE PLAY'],
    ['DO NOT STACK', 'MORE THAN 6', '(WE DID)'],
    [`$${Math.round(unopenedCents / 100)} OF`, 'SHRINKWRAP', '-SAM'],
  ];
  const nightNotes = [
    oldest ? [oldest.title.slice(0, 14).toLowerCase(), 'came out', `${days} days ago`] : ['it waited'],
    [`${sealed.length} of them`, 'are still', 'waiting'],
    ["it's quieter", 'back here'],
    ['the exit is', 'where you', 'left it'],
  ];
  const pool_ = night ? nightNotes : dayNotes;
  const note = (lines: string[], x: number, y: number, z: number, ry: number) => {
    const t = canvasTexture(48, 40, (g, w, h) => {
      px(g, night ? '#cfc8b0' : '#f4efd8', 0, 0, w, h);
      px(g, '#e8dcae', 0, 0, w, 4);
      g.fillStyle = night ? '#3a1c1c' : '#2a2a6a';
      g.font = `${night ? '' : 'bold '}8px monospace`;
      lines.forEach((l, i) => g.fillText(l, 3, 14 + i * 9));
    });
    const m = add(new THREE.PlaneGeometry(0.62, 0.52), lam(night ? 0xb0aa9c : 0xffffff, { map: t }), x, y, z, ry);
    m.rotation.z = (rnd() - 0.5) * 0.12;
  };
  const spots: Array<[number, number, number, number]> = [
    [1.2, 1.45, -ROOM.d + 0.01, 0],
    [3.0, 1.6, -ROOM.d + 0.01, 0],
    [ROOM.w / 2 - 0.01, 1.5, -5.2, -Math.PI / 2],
    [-2.8, 1.55, -ROOM.d + 0.01, 0],
    [ROOM.w / 2 - 0.01, 1.4, -8.6, -Math.PI / 2],
  ];
  pool_.forEach((lines, i) => spots[i] && note(lines, ...spots[i]));

  // SAM's hand-lettered year sign, hanging on two strings (day); at night it's on the floor
  const yearTex = canvasTexture(64, 28, (g, w, h) => {
    px(g, '#b08a58', 0, 0, w, h);
    g.fillStyle = '#1b1c22';
    g.font = 'bold 18px monospace';
    g.textAlign = 'center';
    g.fillText(year, w / 2, 21);
  });
  const yearSign = add(new THREE.PlaneGeometry(0.9, 0.4), lam(night ? 0x6a6048 : 0xffffff, { map: yearTex, side: THREE.DoubleSide }), 0.6, night ? 0.2 : 2.15, -4.2);
  if (night) {
    yearSign.rotation.x = -Math.PI / 2 + 0.25;
    yearSign.rotation.z = 0.4;
  } else [-0.35, 0.35].forEach((dx) => box(0.01, ROOM.h - 2.35, 0.01, lam(0x2a2a2a), 0.6 + dx, (2.35 + ROOM.h) / 2, -4.2));

  // the hidden games: a wire cage in the far corner, padlocked
  const hidden = opts.inventory.stockroom;
  const cageM = new THREE.MeshLambertMaterial({ color: night ? 0x5a5a60 : 0x8a8a94, wireframe: true });
  box(1.6, 2.2, 1.2, cageM, ROOM.w / 2 - 0.9, 1.1, -ROOM.d + 0.7);
  obstacles.push([ROOM.w / 2 - 1.75, ROOM.w / 2, -ROOM.d, -ROOM.d + 1.35]);
  box(0.12, 0.16, 0.05, lam(0xc8a040), ROOM.w / 2 - 1.7, 1.1, -ROOM.d + 1.32);
  hidden.slice(0, 8).forEach((item, i) => {
    const m = gameBox(item, ROOM.w / 2 - 1.4 + (i % 4) * 0.25, 0.02 + Math.floor(i / 4) * 0.3, -ROOM.d + 0.5, 0, false, night);
    m.rotation.x = -0.1;
  });

  // EXIT, over the way you came in (seen when you turn around); the full build loops it once
  const exitTex = canvasTexture(32, 12, (g, w, h) => {
    px(g, '#1a0606', 0, 0, w, h);
    g.fillStyle = '#ff3c38';
    g.font = 'bold 9px monospace';
    g.fillText('EXIT', 5, 10);
  });
  exits.push(add(new THREE.PlaneGeometry(0.5, 0.18), new THREE.MeshBasicMaterial({ map: exitTex, fog: false }), 2.2, 2.35, -ROOM.d + 0.02));

  // ---- night only: the oddity. One box, alone, in the only working light, with no cover.
  if (night && pool) {
    const lone = gameBox(stock[0], pool.position.x, 0, pool.position.z + 0.4, 0.15, false, true, 2.2);
    lone.position.y = 0.27;
    // and Bob's clip lamp on the pallet, the only other light that works
    const lamp = new THREE.PointLight(0xffe0a8, 5, 3.5, 1.6);
    lamp.position.set(palletX + 0.3, 1.5, palletZ + 0.4);
    scene.add(lamp);
  }

  // ---- camera: standing just inside the doorway, a slow look around
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 40);
  camera.position.set(-0.6, 1.6, -0.9);
  let alive = true;
  let flickT = 0;
  if (opts.controlled) {
    camera.position.set(BACKLOG_ENTRY[0], 1.6, BACKLOG_ENTRY[1]);
    camera.lookAt(BACKLOG_ENTRY[0] + 0.4, 1.4, -ROOM.d + 1);
  }
  return {
    scene,
    camera,
    year,
    bounds: [-ROOM.w / 2, ROOM.w / 2, -ROOM.d, 0],
    obstacles,
    exits,
    update(dt, t) {
      if (!opts.controlled) {
        const sway = Math.sin(t * 0.2) * 0.25;
        camera.lookAt(-0.2 + sway * 3, 1.25, -ROOM.d + 1);
      }
      if (flickers.length && (flickT -= dt) <= 0) {
        const f = flickers[0];
        const on = f.material !== tubeOn;
        f.material = on ? tubeOn : tubeOff;
        flickT = on ? 0.03 + Math.random() * 0.08 : Math.random() < 0.7 ? 0.04 + Math.random() * 0.1 : 1.5 + Math.random() * 3;
      }
    },
    dispose() {
      alive = false;
      disposeScene(scene);
    },
  };
}
