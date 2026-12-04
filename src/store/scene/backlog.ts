import * as THREE from 'three';
import { disposeScene, type Stage } from '../engine/pixelRenderer';
import { canvasTexture, coverTexture, px } from '../engine/textures';
import { loadCover } from '../engine/shelfArt';
import { seeded } from '../lib/picker';
import type { Inventory, StoreItem } from '../data/inventory';

/**
 * The Backlog: the stockroom behind EMPLOYEES ONLY, built out of the player's unopened games.
 * MOCKUP: one room (one acquisition year), day or night, laid out from a seed. The full version
 * strings rooms together oldest-deepest and remembers visits.
 *
 * Day is playful: bright tubes, SAM's cardboard signs, jokey notes, towers you could knock over.
 * Night is the same room gone quiet: tubes dying, fog by dust, boxes turned to the wall, notes
 * that know exactly how long it's been.
 */
export interface BacklogOptions {
  inventory: Inventory;
  mood: 'day' | 'night';
  /** Which acquisition year this room holds; defaults to the year with the most unopened games. */
  year?: string;
  seed?: number;
}

const ROOM = { w: 9, d: 11, h: 2.7 };

export function buildBacklog(opts: BacklogOptions): Stage & { year: string } {
  const night = opts.mood === 'night';
  const rnd = seeded(opts.seed ?? Date.now());
  const all = [...opts.inventory.shelved, ...opts.inventory.stockroom].filter((i) => !i.extra);
  const byYear = new Map<string, StoreItem[]>();
  all.forEach((i) => {
    const y = i.acquiredAt?.slice(0, 4);
    if (y) byYear.set(y, [...(byYear.get(y) ?? []), i]);
  });
  const year =
    opts.year ?? [...byYear.entries()].sort((a, b) => b[1].filter((i) => !i.played).length - a[1].filter((i) => !i.played).length)[0]?.[0] ?? '1997';
  const bought = byYear.get(year) ?? [];
  const sealed = bought.filter((i) => !i.played);
  const stock = sealed.length ? sealed : all.filter((i) => !i.played).slice(0, 24);

  const scene = new THREE.Scene();
  const fogCol = night ? 0x14140c : 0xe8dca0;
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

  // ---- surfaces: mono-yellow wallpaper with water stains, damp carpet, low acoustic tile
  const wallTex = canvasTexture(64, 64, (g, w, h) => {
    px(g, '#c9b56a', 0, 0, w, h);
    for (let x = 0; x < w; x += 8) {
      px(g, '#bfa95e', x, 0, 1, h);
      for (let y = 0; y < h; y += 8) px(g, '#d2bf74', x + 3, y + ((x / 8) % 2) * 4, 2, 2);
    }
    // one faint water stain, running down from the ceiling
    const sx = Math.floor(rnd() * 50);
    for (let k = 0; k < 18; k++) px(g, '#b8a25a', sx + Math.floor(rnd() * 8), Math.floor(rnd() * 14), 1, 1 + Math.floor(rnd() * 3));
  });
  wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
  wallTex.repeat.set(4, 1.2);
  const carpetTex = canvasTexture(64, 64, (g, w, h) => {
    px(g, '#a8996a', 0, 0, w, h);
    for (let i = 0; i < 900; i++) px(g, ['#9e8f60', '#b2a374', '#958658'][Math.floor(rnd() * 3)], Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
    for (let i = 0; i < 4; i++) px(g, '#8a7c50', Math.floor(rnd() * 56), Math.floor(rnd() * 56), 6 + Math.floor(rnd() * 6), 4); // damp patches
  });
  carpetTex.wrapS = carpetTex.wrapT = THREE.RepeatWrapping;
  carpetTex.repeat.set(4, 5);
  const ceilTex = canvasTexture(32, 32, (g, w, h) => {
    px(g, '#d8cfa8', 0, 0, w, h);
    for (let i = 0; i < 160; i++) px(g, '#c8bf98', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
    px(g, '#b4ab86', 0, 0, w, 1);
    px(g, '#b4ab86', 0, 0, 1, h);
  });
  ceilTex.wrapS = ceilTex.wrapT = THREE.RepeatWrapping;
  ceilTex.repeat.set(ROOM.w / 0.6, ROOM.d / 0.6);

  const wallM = lam(night ? 0x8a8a6a : 0xffffff, { map: wallTex });
  const floor = add(new THREE.PlaneGeometry(ROOM.w, ROOM.d), lam(night ? 0x7a7a60 : 0xffffff, { map: carpetTex }), 0, 0, -ROOM.d / 2);
  floor.rotation.x = -Math.PI / 2;
  const ceil = add(new THREE.PlaneGeometry(ROOM.w, ROOM.d), lam(night ? 0x6a6a58 : 0xffffff, { map: ceilTex }), 0, ROOM.h, -ROOM.d / 2);
  ceil.rotation.x = Math.PI / 2;

  // walls with doorways: one behind you (the way back), one ahead and one to the right into the next rooms
  const wall = (w: number, x: number, z: number, ry: number, gapAt?: number, gapW = 1.3) => {
    if (gapAt === undefined) return add(new THREE.PlaneGeometry(w, ROOM.h), wallM, x, ROOM.h / 2, z, ry);
    const left = w / 2 + gapAt - gapW / 2;
    const right = w / 2 - gapAt - gapW / 2;
    const dir = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
    add(new THREE.PlaneGeometry(left, ROOM.h), wallM, x + dir.x * (-w / 2 + left / 2), ROOM.h / 2, z + dir.z * (-w / 2 + left / 2), ry);
    add(new THREE.PlaneGeometry(right, ROOM.h), wallM, x + dir.x * (w / 2 - right / 2), ROOM.h / 2, z + dir.z * (w / 2 - right / 2), ry);
    add(new THREE.PlaneGeometry(gapW, ROOM.h - 2.1), wallM, x + dir.x * gapAt, 2.1 + (ROOM.h - 2.1) / 2, z + dir.z * gapAt, ry);
    // the dark beyond the doorway: a short corridor that fades out
    const beyond = add(new THREE.PlaneGeometry(gapW, 2.1), new THREE.MeshBasicMaterial({ color: night ? 0x050503 : 0x9c8c54 }), 0, 1.05, 0, ry);
    beyond.position.set(x + dir.x * gapAt + Math.sin(ry) * -2.5, 1.05, z + dir.z * gapAt + Math.cos(ry) * -2.5);
    return null;
  };
  wall(ROOM.d, -ROOM.w / 2, -ROOM.d / 2, Math.PI / 2); // left
  wall(ROOM.d, ROOM.w / 2, -ROOM.d / 2, -Math.PI / 2, 1.8); // right, with a doorway
  wall(ROOM.w, 0, -ROOM.d, 0, -1.2); // far, with a doorway
  wall(ROOM.w, 0, 0, Math.PI); // behind you
  const base = lam(night ? 0x4a4632 : 0x8a7a48);
  box(ROOM.w, 0.1, 0.02, base, 0, 0.05, -ROOM.d + 0.01);
  box(0.02, 0.1, ROOM.d, base, -ROOM.w / 2 + 0.01, 0.05, -ROOM.d / 2);

  // ---- lights: a grid of troffers. Day: all on. Night: most dead, one flickering, one pool in the middle.
  const tubeOn = new THREE.MeshBasicMaterial({ color: night ? 0xd8e8c8 : 0xfffbe8, fog: false });
  const tubeOff = new THREE.MeshBasicMaterial({ color: night ? 0x2a2a22 : 0xb8b090 });
  const troffers: THREE.Mesh[] = [];
  for (let x = -3; x <= 3; x += 3)
    for (let z = -1.8; z >= -ROOM.d + 1; z -= 3) {
      const t = add(new THREE.PlaneGeometry(1.2, 0.6), tubeOn, x, ROOM.h - 0.01, z);
      t.rotation.x = Math.PI / 2;
      troffers.push(t);
    }
  scene.add(new THREE.AmbientLight(night ? 0x5a6248 : 0xfff2cc, night ? 0.8 : 1.25));
  const flickers: THREE.Mesh[] = [];
  let pool: THREE.PointLight | null = null;
  if (night) {
    troffers.forEach((t, i) => (t.material = i === 4 ? tubeOn : rnd() < 0.75 ? tubeOff : tubeOn));
    flickers.push(troffers[7] ?? troffers[0]);
    pool = new THREE.PointLight(0xe8f4d0, 14, 6, 1.4);
    pool.position.set(troffers[4].position.x, ROOM.h - 0.3, troffers[4].position.z);
    scene.add(pool);
  } else {
    [-4.5, -8].forEach((z) => {
      const l = new THREE.PointLight(0xfff0c8, 6, 9);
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

  // warehouse racks along the left wall, boxes face out; at night a few turned to the wall, a few blank
  const rackM = lam(night ? 0x3a3a40 : 0x5a6a8a);
  const shelfM = lam(night ? 0x6a6050 : 0xb8a878);
  let k = 0;
  for (let r = 0; r < 3; r++) {
    const z0 = -2 - r * 3;
    [-0.95, 0.95].forEach((dz) => box(0.06, 2.2, 0.06, rackM, -ROOM.w / 2 + 0.55, 1.1, z0 + dz));
    [-0.95, 0.95].forEach((dz) => box(0.06, 2.2, 0.06, rackM, -ROOM.w / 2 + 0.05, 1.1, z0 + dz));
    for (let s = 0; s < 4; s++) {
      const y = 0.15 + s * 0.55;
      box(0.55, 0.03, 2, shelfM, -ROOM.w / 2 + 0.3, y, z0);
      for (let b = 0; b < 9; b++) {
        if (rnd() < 0.18) {
          if (rnd() < 0.5) carton(-ROOM.w / 2 + 0.3, y + 0.015, z0 - 0.8 + b * 0.2, rnd() * 0.2);
          b += 2;
          continue;
        }
        const item = stock[k++ % stock.length];
        const wallward = night && rnd() < 0.3;
        gameBox(item, -ROOM.w / 2 + 0.45, y + 0.015, z0 - 0.85 + b * 0.2, Math.PI / 2 + (rnd() - 0.5) * 0.1, wallward, night && rnd() < 0.2);
      }
    }
  }
  // towers on the floor: cartons stacked 1-3 high with the year's boxes leaning on them, face out,
  // and a flat stack beside. Day: crooked, one fallen. Night: squared up, too neat.
  const towers = 4 + Math.floor(rnd() * 3);
  for (let t = 0; t < towers; t++) {
    const tx = -1.6 + rnd() * 4.6;
    const tz = -3.2 - rnd() * 6;
    const ry = night ? 0 : (rnd() - 0.5) * 0.5;
    // at night the pool of light in the middle is kept clear for the one box that stands in it
    if (night && Math.hypot(tx - troffers[4].position.x, tz - troffers[4].position.z) < 1.6) continue;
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
  const oldest = [...sealed].filter((i) => i.acquiredAt).sort((a, b) => a.acquiredAt!.localeCompare(b.acquiredAt!))[0];
  const days = oldest ? Math.floor((Date.now() - new Date(oldest.acquiredAt!).getTime()) / 86_400_000) : 0;
  const dayNotes = [
    [`${year}:`, 'THE YEAR OF', 'THE BUNDLE'],
    [`${bought.length} CAME IN.`, `${sealed.length} NEVER`, 'LEFT.'],
    ['IF FOUND', 'PLEASE PLAY'],
    ['DO NOT STACK', 'MORE THAN 6', '(WE DID)'],
    [`$${Math.round(unopenedCents / 100)} OF`, 'SHRINKWRAP', '-SAM'],
  ];
  const nightNotes = [
    oldest ? ['you bought', oldest.title.slice(0, 14).toLowerCase(), `${days} days ago`] : ['it waited'],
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
  add(new THREE.PlaneGeometry(0.5, 0.18), new THREE.MeshBasicMaterial({ map: exitTex, fog: false }), 2.2, 2.35, -ROOM.d + 0.02);

  // ---- night only: the oddity. One box, alone, in the only working light, with no cover.
  if (night && pool) {
    const lone = gameBox(stock[0], pool.position.x, 0, pool.position.z + 0.4, 0.15, false, true, 2.2);
    lone.position.y = 0.27;
  }

  // ---- camera: standing just inside the doorway, a slow look around
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 40);
  camera.position.set(-0.6, 1.6, -0.9);
  let alive = true;
  let flickT = 0;
  return {
    scene,
    camera,
    year,
    update(dt, t) {
      const sway = Math.sin(t * 0.2) * 0.25;
      camera.lookAt(-0.2 + sway * 3, 1.25, -ROOM.d + 1);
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
