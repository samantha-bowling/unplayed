import * as THREE from 'three';
import { disposeScene, HI_RES_LAYER, type Stage } from '../engine/pixelRenderer';
import { canvasTexture, coverTexture, fittedLabelTexture, px } from '../engine/textures';
import { ceilingTexture, repeatOf, trofferTexture } from '../engine/surfaces';
import { sfx } from '../engine/sfx';
import { seeded } from '../lib/picker';
import { dustGrade } from '../lib/dustGrade';
import { openBox, type Inventory, type StoreItem } from '../data/inventory';

/**
 * Behind EMPLOYEES ONLY: a perfectly normal back of house. A hall, a stockroom on the left, the break
 * room and the restroom on the right (both shut for now), and the EMERGENCY EXIT at the end, which
 * opens onto the Backlog instead of the street.
 *
 * Nothing's lit when you come in. Motion-sensor lights flicker on, one stretch at a time, as you walk.
 * Every prop that can carry the player's library does: one sealed carton per ten unopened games, the
 * games you hid behind the cage, the open-box returns in the bin, your time card punched on the days
 * you actually played.
 *
 * Coordinates: the door from the sales floor is at z = 0, the hall runs down -z, the stockroom is off
 * to the left (-x).
 */

/** [x0, x1, z0, z1] on the floor. */
type Rect = [number, number, number, number];

export type HallHit =
  | { kind: 'item'; item: StoreItem }
  | { kind: 'emergency-exit' }
  | { kind: 'hall-door' }
  | { kind: 'note'; label: string; lines: string[] }
  | null;

export const HALL = { half: 0.9, len: 10, h: 2.6 };
const STOCK = { x0: -6.4, x1: -HALL.half, z0: -6.6, z1: -0.6 };
/** The stockroom doorway: an opening in the hall's left wall. */
const DOOR = { z0: -2.95, z1: -1.75, top: 2.1 };
/** Just inside the door from the sales floor, facing down the hall (yaw 0 = facing -z). */
export const HALL_ENTRY = { x: 0, z: -0.7, yaw: 0 };
/** Back in through the emergency exit, from the Backlog: by the door, facing up the hall. */
export const HALL_FROM_EXIT = { x: 0, z: -9.2, yaw: Math.PI };
/** Walk this close to the end wall and you're through the emergency exit. */
export const HALL_EXIT_Z = -HALL.len + 0.45;

export interface HallStage extends Stage {
  /** Where you can stand: inside any of these (less your radius). */
  walkable: Rect[];
  /** Everything you'd walk into. */
  obstacles: Rect[];
  hit(ray: THREE.Raycaster): HallHit;
  /** The motion sensors: lights come on where you're standing. */
  sense(x: number, z: number): void;
}

export interface HallOptions {
  inventory: Inventory;
  reduce: boolean;
  /** The release year of the room past the emergency exit (for the corkboard). */
  backlogYear?: string;
}

const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const shortDate = (iso: string) => {
  const d = new Date(iso);
  return `${MON[d.getMonth()]}${String(d.getDate()).padStart(2, '0')}`;
};

export function buildHall(opts: HallOptions): HallStage {
  const { inventory } = opts;
  const rnd = seeded(inventory.total * 7 + 3);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07090a);
  const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = scene) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    parent.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0, parent?: THREE.Object3D) =>
    add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, ry, parent);
  const plane = (w: number, h: number, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => add(new THREE.PlaneGeometry(w, h), mat, x, y, z, ry);
  const obstacles: Rect[] = [];
  const block = (cx: number, cz: number, w: number, d: number) => obstacles.push([cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2]);
  type Click = { obj: THREE.Object3D; hit: Exclude<HallHit, null> };
  const clickables: Click[] = [];
  const click = (obj: THREE.Object3D, hit: Exclude<HallHit, null>) => clickables.push({ obj, hit });
  const note = (label: string, ...lines: string[]): HallHit => ({ kind: 'note', label, lines });
  const colorFor = (genre: string) => inventory.aisles.find((a) => a.genre === genre)?.color ?? 0xc9b79c;

  // ---- surfaces
  // painted cinder block: two staggered courses per tile, 0.8 m wide x 0.4 m tall
  const blockTex = canvasTexture(32, 16, (g, w, h) => {
    px(g, '#c9c6b8', 0, 0, w, h);
    for (let i = 0; i < 60; i++) px(g, rnd() > 0.5 ? '#cfccbf' : '#c1beb0', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
    g.fillStyle = '#a7a396';
    g.fillRect(0, 7, w, 1);
    g.fillRect(0, 15, w, 1);
    g.fillRect(15, 0, 1, 8);
    g.fillRect(31, 0, 1, 8);
    g.fillRect(7, 8, 1, 8);
    g.fillRect(23, 8, 1, 8);
  });
  const wallM = (len: number, h: number) => lam(0xffffff, { map: repeatOf(blockTex, len / 0.8, h / 0.4) });
  // hall: vinyl composition tile, the two-tone checker every back hallway has
  const vctTex = canvasTexture(16, 16, (g) => {
    px(g, '#b9b4a2', 0, 0, 16, 16);
    px(g, '#a9a493', 0, 0, 8, 8);
    px(g, '#a9a493', 8, 8, 8, 8);
    for (let i = 0; i < 30; i++) px(g, rnd() > 0.5 ? '#9d9888' : '#c4bfad', Math.floor(rnd() * 16), Math.floor(rnd() * 16), 1, 1);
  });
  // stockroom: sealed concrete, scuffed
  const concreteTex = canvasTexture(32, 32, (g, w, h) => {
    px(g, '#8f8b80', 0, 0, w, h);
    for (let i = 0; i < 220; i++) px(g, ['#878378', '#97938a', '#7f7b71'][Math.floor(rnd() * 3)], Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
    g.fillStyle = 'rgba(40,36,30,.18)';
    g.fillRect(3, 20, 12, 2);
    g.fillRect(18, 6, 9, 1);
  });
  const baseM = lam(0x2a2c2e); // rubber cove base along every wall

  // ---- the hall
  const L = HALL.len;
  const H = HALL.h;
  const hw = HALL.half;
  plane(hw * 2, L, lam(0xffffff, { map: repeatOf(vctTex, (hw * 2) / 0.6, L / 0.6) }), 0, 0, -L / 2).rotation.x = -Math.PI / 2;
  const hallCeil = plane(hw * 2, L, lam(0xffffff, { map: ceilingTexture(hw * 2, L) }), 0, H, -L / 2);
  hallCeil.rotation.x = Math.PI / 2;
  // right wall (break room, restroom, time clock), whole length
  plane(L, H, wallM(L, H), hw, H / 2, -L / 2, -Math.PI / 2);
  box(0.02, 0.1, L, baseM, hw - 0.01, 0.05, -L / 2);
  // left wall: open where the stockroom door is
  const leftSeg = (z0: number, z1: number) => {
    const len = z0 - z1;
    plane(len, H, wallM(len, H), -hw, H / 2, (z0 + z1) / 2, Math.PI / 2);
    box(0.02, 0.1, len, baseM, -hw + 0.01, 0.05, (z0 + z1) / 2);
  };
  leftSeg(0, DOOR.z1);
  leftSeg(DOOR.z0, -L);
  const doorW = DOOR.z1 - DOOR.z0;
  plane(doorW, H - DOOR.top, wallM(doorW, H - DOOR.top), -hw, (H + DOOR.top) / 2, (DOOR.z0 + DOOR.z1) / 2, Math.PI / 2);
  // end wall and the wall you came in through
  plane(hw * 2, H, wallM(hw * 2, H), 0, H / 2, -L, 0);
  plane(hw * 2, H, wallM(hw * 2, H), 0, H / 2, 0, Math.PI);

  // ---- the stockroom
  const SW = STOCK.x1 - STOCK.x0;
  const SD = STOCK.z1 - STOCK.z0;
  const scx = (STOCK.x0 + STOCK.x1) / 2;
  const scz = (STOCK.z0 + STOCK.z1) / 2;
  plane(SW, SD, lam(0xffffff, { map: repeatOf(concreteTex, SW / 1.2, SD / 1.2) }), scx, 0.001, scz).rotation.x = -Math.PI / 2;
  plane(SW, SD, lam(0xffffff, { map: ceilingTexture(SW, SD) }), scx, H, scz).rotation.x = Math.PI / 2;
  plane(SW, H, wallM(SW, H), scx, H / 2, STOCK.z0, 0);
  plane(SW, H, wallM(SW, H), scx, H / 2, STOCK.z1, Math.PI);
  plane(SD, H, wallM(SD, H), STOCK.x0, H / 2, scz, Math.PI / 2);
  // the stockroom side of the hall wall, open at the door
  const stockSeg = (z0: number, z1: number) => plane(z0 - z1, H, wallM(z0 - z1, H), STOCK.x1, H / 2, (z0 + z1) / 2, -Math.PI / 2);
  stockSeg(STOCK.z1, DOOR.z1);
  stockSeg(DOOR.z0, STOCK.z0);
  plane(doorW, H - DOOR.top, wallM(doorW, H - DOOR.top), STOCK.x1, (H + DOOR.top) / 2, (DOOR.z0 + DOOR.z1) / 2, -Math.PI / 2);
  box(SW, 0.1, 0.02, baseM, scx, 0.05, STOCK.z0 + 0.01);
  box(SW, 0.1, 0.02, baseM, scx, 0.05, STOCK.z1 - 0.01);
  box(0.02, 0.1, SD, baseM, STOCK.x0 + 0.01, 0.05, scz);
  // door frame round the opening (the door itself was taken off years ago)
  const jambM = lam(0x6a7078);
  box(0.14, DOOR.top, 0.06, jambM, -hw, DOOR.top / 2, DOOR.z1 + 0.03);
  box(0.14, DOOR.top, 0.06, jambM, -hw, DOOR.top / 2, DOOR.z0 - 0.03);
  box(0.14, 0.06, doorW + 0.12, jambM, -hw, DOOR.top + 0.03, (DOOR.z0 + DOOR.z1) / 2);
  const stockSign = new THREE.MeshBasicMaterial({ map: fittedLabelTexture('STOCKROOM', 96, 20, '#1b1c22', '#f2eedd', 13) });
  plane(0.62, 0.13, stockSign, -hw + 0.015, DOOR.top + 0.2, (DOOR.z0 + DOOR.z1) / 2, Math.PI / 2);

  // ---- doors
  const doorM = lam(0x55615f);
  const metalM = lam(0xb9bdc2);
  const slab = (x: number, z: number, ry: number, w = 0.95, h = 2.08) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    scene.add(g);
    box(w + 0.1, h + 0.06, 0.04, jambM, 0, (h + 0.06) / 2, 0, 0, g);
    box(w, h, 0.05, doorM, 0, h / 2, 0.02, 0, g);
    box(0.05, 0.12, 0.05, metalM, w / 2 - 0.12, 1.0, 0.06, 0, g); // lever
    box(0.12, 0.03, 0.05, metalM, w / 2 - 0.17, 1.04, 0.08, 0, g);
    return g;
  };
  const signOn = (g: THREE.Group, text: string, y: number, bg = '#f2eedd', fg = '#1b1c22', w = 0.5) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.12), new THREE.MeshLambertMaterial({ map: fittedLabelTexture(text, 128, 30, bg, fg, 18) }));
    m.position.set(0, y, 0.051);
    g.add(m);
    return m;
  };
  // back of EMPLOYEES ONLY: the way out to the sales floor
  const floorDoor = slab(0, -0.03, Math.PI);
  signOn(floorDoor, 'SALES FLOOR', 1.62, '#a3f7bf');
  signOn(floorDoor, 'SMILE. YOU WORK HERE.', 1.46, '#f2eedd', '#1b1c22', 0.62);
  click(floorDoor, { kind: 'hall-door' });
  // the break room: shut until it's built
  const breakDoor = slab(hw - 0.03, -3.6, -Math.PI / 2);
  signOn(breakDoor, 'BREAK ROOM', 1.62);
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.14), new THREE.MeshLambertMaterial({ map: fittedLabelTexture('BACK IN 15', 64, 40, '#ffd866', '#1b1c22', 12) }));
  tag.position.set(-0.3, 1.18, 0.06);
  tag.rotation.z = 0.06;
  breakDoor.add(tag);
  click(breakDoor, note('Break room', "(intercom) Break room's being redone.", "(intercom) Don't ask by who."));
  // the restroom
  const loo = slab(hw - 0.03, -7.0, -Math.PI / 2, 0.9);
  signOn(loo, 'RESTROOM', 1.62, '#5b8cff', '#f2eedd', 0.4);
  const ooo = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.3), new THREE.MeshLambertMaterial({ map: canvasTexture(52, 60, (g, w, h) => {
    px(g, '#f4f4ee', 0, 0, w, h);
    g.fillStyle = '#c2321e';
    g.font = 'bold 10px monospace';
    g.textAlign = 'center';
    g.fillText('OUT OF', w / 2, 16);
    g.fillText('ORDER', w / 2, 28);
    g.fillStyle = '#1b1c22';
    g.font = '7px monospace';
    g.fillText('use the one', w / 2, 42);
    g.fillText('at the mall', w / 2, 51);
  }) }));
  ooo.position.set(0, 1.3, 0.055);
  ooo.rotation.z = -0.05;
  loo.add(ooo);
  click(loo, note('Restroom', '(intercom) Out of order.', '(intercom) Like most of your library.'));

  // the EMERGENCY EXIT: push bar, alarm warning, and the sign that's the only light back here
  const exitDoor = slab(0, -L + 0.03, 0, 1.0, 2.1);
  box(0.82, 0.07, 0.07, metalM, 0, 1.0, 0.09, 0, exitDoor); // push bar
  box(0.06, 0.1, 0.06, metalM, -0.38, 1.0, 0.06, 0, exitDoor);
  box(0.06, 0.1, 0.06, metalM, 0.38, 1.0, 0.06, 0, exitDoor);
  const warn = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.2), new THREE.MeshLambertMaterial({ map: canvasTexture(92, 40, (g, w, h) => {
    px(g, '#c2321e', 0, 0, w, h);
    px(g, '#f4f4ee', 3, 3, w - 6, h - 6);
    g.fillStyle = '#c2321e';
    g.font = 'bold 9px monospace';
    g.textAlign = 'center';
    g.fillText('EMERGENCY EXIT', w / 2, 15);
    g.fillStyle = '#1b1c22';
    g.font = '7px monospace';
    g.fillText('ALARM WILL SOUND', w / 2, 26);
    g.fillText('(it won’t)', w / 2, 35);
  }) }));
  warn.position.set(0, 1.4, 0.055);
  exitDoor.add(warn);
  click(exitDoor, { kind: 'emergency-exit' });
  const exitSignTex = canvasTexture(48, 16, (g, w, h) => {
    px(g, '#1b0c0b', 0, 0, w, h);
    g.fillStyle = '#ff3c38';
    g.font = 'bold 12px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('EXIT', w / 2, h / 2 + 1);
  });
  box(0.42, 0.16, 0.08, lam(0xe8e6de), 0, 2.33, -L + 0.06);
  plane(0.38, 0.13, new THREE.MeshBasicMaterial({ map: exitSignTex }), 0, 2.33, -L + 0.101);
  const exitGlow = new THREE.PointLight(0xff3c38, 2.2, 4.5, 1.6);
  exitGlow.position.set(0, 2.1, -L + 0.5);
  scene.add(exitGlow);

  // ---- the time clock and the card rack (right wall, by the way in)
  const clockTex = canvasTexture(40, 14, () => undefined);
  const drawClock = () => {
    const g = (clockTex.image as HTMLCanvasElement).getContext('2d')!;
    const d = new Date();
    px(g, '#140808', 0, 0, 40, 14);
    g.fillStyle = '#ff3c38';
    g.font = 'bold 11px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, 20, 7.5);
    clockTex.needsUpdate = true;
  };
  drawClock();
  const clockBody = box(0.06, 0.34, 0.3, lam(0xd9d4c2), hw - 0.03, 1.45, -1.25);
  plane(0.2, 0.07, new THREE.MeshBasicMaterial({ map: clockTex }), hw - 0.061, 1.53, -1.25, -Math.PI / 2);
  box(0.02, 0.025, 0.12, lam(0x2a2a2a), hw - 0.065, 1.4, -1.25); // the card slot
  // cards: SAM (always in), BOB (?), and yours, punched on the days you actually played
  const plays = inventory.shelved
    .filter((i) => i.lastPlayed && !i.extra)
    .map((i) => i.lastPlayed as string)
    .sort()
    .reverse()
    .slice(0, 5)
    .map(shortDate);
  const recentDays = inventory.shelved.filter((i) => i.lastPlayed && Date.now() - Date.parse(i.lastPlayed) < 30 * 864e5).length;
  const cardTex = (name: string, rows: string[], bg: string) =>
    canvasTexture(24, 48, (g, w, h) => {
      px(g, bg, 0, 0, w, h);
      g.fillStyle = '#1b1c22';
      g.font = 'bold 6px monospace';
      g.textAlign = 'center';
      g.fillText(name, w / 2, 7);
      px(g, '#1b1c22', 2, 9, w - 4, 1);
      g.font = '5px monospace';
      g.fillStyle = '#4a3a8a';
      rows.forEach((r, i) => g.fillText(r, w / 2, 16 + i * 7));
    });
  box(0.04, 0.4, 0.42, lam(0x8a8f96), hw - 0.02, 1.05, -1.25); // rack
  [
    ['SAM', ['IN', 'IN', 'IN', 'IN', 'IN'], '#f2eedd'],
    ['BOB', ['?'], '#f2eedd'],
    ['YOU', plays.length ? plays : ['-'], '#a3f7bf'],
  ].forEach(([name, rows, bg], i) => {
    const c = plane(0.1, 0.2, lam(0xffffff, { map: cardTex(name as string, rows as string[], bg as string) }), hw - 0.045, 1.1, -1.39 + i * 0.13, -Math.PI / 2);
    c.rotation.z = (rnd() - 0.5) * 0.06;
  });
  click(
    clockBody,
    note(
      'Time clock',
      plays.length ? `(intercom) Your card. Last punch: ${plays[0].slice(0, 3)} ${Number(plays[0].slice(3))}.` : "(intercom) Your card's blank. Never clocked in.",
      recentDays ? `(intercom) ${recentDays} game${recentDays === 1 ? '' : 's'} this month. Bob's says "?".` : '(intercom) Bob’s card says "?". Yours says less.',
    ),
  );

  // ---- corkboard (left wall, past the stockroom)
  const grade = inventory.total ? dustGrade(inventory).grade : '-';
  const corkTex = canvasTexture(120, 80, (g, w, h) => {
    px(g, '#b88a5a', 0, 0, w, h);
    for (let i = 0; i < 160; i++) px(g, rnd() > 0.5 ? '#a87a4a' : '#c49a6a', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
    px(g, '#6a4a2a', 0, 0, w, 3);
    px(g, '#6a4a2a', 0, h - 3, w, 3);
    px(g, '#6a4a2a', 0, 0, 3, h);
    px(g, '#6a4a2a', w - 3, 0, 3, h);
    const slip = (x: number, y: number, ww: number, hh: number, bg: string, lines: string[], size = 6) => {
      px(g, 'rgba(0,0,0,.3)', x + 1, y + 1, ww, hh);
      px(g, bg, x, y, ww, hh);
      px(g, '#c2321e', x + ww / 2 - 1, y + 1, 2, 2);
      g.fillStyle = '#1b1c22';
      g.font = `bold ${size}px monospace`;
      g.textAlign = 'left';
      lines.forEach((l, i) => g.fillText(l, x + 3, y + 9 + i * (size + 1)));
    };
    slip(7, 7, 50, 28, '#f2eedd', ['LOST:', 'MOTIVATION.', 'IF FOUND,', 'KEEP IT.']);
    slip(63, 9, 50, 26, '#ffd866', ['DUST GRADE', 'THIS MONTH:', `   ${grade}`]);
    slip(10, 42, 100, 30, '#ef5dff', ['STAFF: DO NOT OPEN THE', 'EMERGENCY EXIT. -MGMT', "(it's fine -B)"]);
  });
  const cork = plane(1.2, 0.8, lam(0xffffff, { map: corkTex }), -hw + 0.015, 1.5, -7.9, Math.PI / 2);
  click(cork, note('Corkboard', `(intercom) Dust grade's a ${grade} this month.`, "(intercom) Ignore Bob's note. Don't ignore mine."));

  // ---- mop bucket and the wet-floor sign that's been up since 2019
  const yellowM = lam(0xe8c440);
  const bucket = new THREE.Group();
  bucket.position.set(-0.55, 0, -9.45);
  scene.add(bucket);
  box(0.42, 0.32, 0.34, yellowM, 0, 0.2, 0, 0, bucket);
  box(0.36, 0.02, 0.28, lam(0x6a7a6a), 0, 0.35, 0, 0, bucket);
  const handle = box(0.03, 1.2, 0.03, lam(0x8a6a3a), 0.1, 0.85, 0.05, 0, bucket);
  handle.rotation.z = -0.12;
  block(-0.55, -9.45, 0.45, 0.4);
  const cautionTex = canvasTexture(32, 48, (g, w, h) => {
    px(g, '#ffd866', 0, 0, w, h);
    g.fillStyle = '#1b1c22';
    g.font = 'bold 6px monospace';
    g.textAlign = 'center';
    g.fillText('CAUTION', w / 2, 10);
    g.fillText('WET', w / 2, 34);
    g.fillText('FLOOR', w / 2, 41);
    g.beginPath();
    g.moveTo(w / 2, 14);
    g.lineTo(w / 2 + 7, 27);
    g.lineTo(w / 2 - 7, 27);
    g.closePath();
    g.fill();
  });
  const sign = new THREE.Group();
  sign.position.set(0.5, 0, -8.5);
  sign.rotation.y = 0.5;
  scene.add(sign);
  [1, -1].forEach((s) => {
    // an A-frame: the two panels meet at the top
    const p = box(0.3, 0.62, 0.015, lam(0xffffff, { map: cautionTex }), 0, 0.3, s * 0.076, 0, sign);
    p.rotation.x = -s * 0.25;
  });
  block(0.5, -8.5, 0.34, 0.3);
  click(sign, note('Wet floor sign', "(intercom) It's not wet.", "(intercom) It's been up since 2019. It's load-bearing now."));

  // ---- stockroom: metal shelving with the sealed cartons, one per 10 unopened games
  const steelM = lam(0x7a8088);
  const postM = lam(0x4a4f55);
  const LEVELS = [0.12, 0.62, 1.12, 1.62, 2.02];
  type Slot = { x: number; y: number; z: number; ry: number; w: number };
  const shelfUnit = (cx: number, cz: number, w: number, d: number, ry: number) => {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = ry;
    scene.add(g);
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => box(0.04, 2.06, 0.04, postM, (sx * (w - 0.04)) / 2, 1.03, (sz * (d - 0.04)) / 2, 0, g)));
    LEVELS.forEach((y) => box(w, 0.03, d, steelM, 0, y, 0, 0, g));
    // the cross brace on the back
    const brace = box(0.02, Math.hypot(w, 2), 0.02, postM, 0, 1.03, -d / 2 + 0.02, 0, g);
    brace.rotation.z = Math.atan2(w, 2);
    // carton spots on the four lower shelves, three to a shelf
    const slots: Slot[] = [];
    const n = Math.max(2, Math.floor(w / 0.66));
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    for (let l = 0; l < 4; l++)
      for (let i = 0; i < n; i++) {
        const lx = -w / 2 + (w / n) * (i + 0.5);
        slots.push({ x: cx + lx * cos, z: cz - lx * sin, y: LEVELS[l] + 0.015, ry, w: w / n - 0.08 });
      }
    const hx = (Math.abs(cos) * w + Math.abs(sin) * d) / 2;
    const hz = (Math.abs(sin) * w + Math.abs(cos) * d) / 2;
    obstacles.push([cx - hx, cx + hx, cz - hz, cz + hz]);
    return slots;
  };
  const back = shelfUnit(-4.45, STOCK.z0 + 0.34, 2.7, 0.6, 0);
  const side = shelfUnit(STOCK.x0 + 0.34, -3.3, 2.7, 0.6, Math.PI / 2);
  // eye level first, then down, then up
  const order = (s: Slot[]) => [...s].sort((a, b) => Math.abs(a.y - 1.13) - Math.abs(b.y - 1.13) || a.x - b.x || a.z - b.z);
  const slots = [...order(back), ...order(side)];

  const sealedItems = inventory.shelved.filter((i) => !i.played && !i.extra);
  const sealedCount = sealedItems.length;
  const cartons = Math.ceil(sealedCount / 10);
  const oldest = [...sealedItems].filter((i) => i.releaseDate).sort((a, b) => (a.releaseDate! < b.releaseDate! ? -1 : 1))[0];
  const cartonM = lam(0xb08d5e);
  const cartonDark = lam(0x9c7c52);
  const tapeM = lam(0xd8c9a0);
  const cartonLabel = (lines: string[], marker = '#2a2a2a') =>
    canvasTexture(64, 40, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = marker;
      g.textAlign = 'center';
      g.font = 'bold 10px monospace';
      g.fillText(lines[0], w / 2, 14);
      g.font = 'bold 7px monospace';
      lines.slice(1).forEach((l, i) => g.fillText(l, w / 2, 25 + i * 8));
    });
  const carton = (s: Slot, lines: string[], dark = false, marker?: string) => {
    const w = Math.min(s.w, 0.5 + rnd() * 0.12);
    const h = 0.3 + rnd() * 0.12;
    const d = 0.42;
    const g = new THREE.Group();
    g.position.set(s.x, s.y + h / 2, s.z);
    g.rotation.y = s.ry + (rnd() - 0.5) * 0.12;
    scene.add(g);
    box(w, h, d, dark ? cartonDark : cartonM, 0, 0, 0, 0, g);
    box(w + 0.004, 0.012, 0.07, tapeM, 0, h / 2 + 0.002, 0, 0, g);
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(0.42, w * 0.9), 0.26), new THREE.MeshLambertMaterial({ map: cartonLabel(lines, marker), transparent: true, alphaTest: 0.3 }));
    lab.position.set(0, 0, d / 2 + 0.002);
    g.add(lab);
    return g;
  };
  const shown = Math.min(cartons, slots.length - 4);
  for (let k = 0; k < shown; k++) {
    const last = k === shown - 1 && cartons > shown;
    const c = carton(
      slots[k],
      k === 0 && oldest
        ? [`SEALED 1/${cartons}`, 'OLDEST:', oldest.title.toUpperCase().slice(0, 14)]
        : last
          ? [`SEALED ${k + 1}-${cartons}`, `+${cartons - shown} MORE`, 'IN THE BACK']
          : [`SEALED ${k + 1}/${cartons}`],
    );
    click(
      c,
      note(
        'Sealed games',
        `(intercom) ${sealedCount} sealed. That's ${cartons} carton${cartons === 1 ? '' : 's'}.`,
        k === 0 && oldest ? `(intercom) Oldest one's ${oldest.title}. Still in the wrap.` : "(intercom) Ten to a box. Don't open them. You won't.",
      ),
    );
  }
  // the rest: store junk, about half full
  const junk = [['MISC', 'CABLES?'], ['POS PAPER'], ['HOLIDAY', 'DECOR'], ['DO NOT OPEN', '-BOB'], ['RETURNS', '(OLD)'], ['SHRINK', 'WRAP'], ['LOST +', 'FOUND']];
  let j = 0;
  slots.slice(shown).forEach((s) => {
    if (rnd() < 0.5) carton(s, junk[j++ % junk.length], true, '#3a2a1a');
  });
  if (!sealedCount) carton(slots[0], ['NOTHING', 'SEALED', 'NICE'], true, '#3a6a3a');

  // ---- the cage: the games you hid
  const meshTex = canvasTexture(16, 16, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#3a3f44';
    for (let i = 0; i < w; i++) {
      g.fillRect(i, i, 1, 1);
      g.fillRect(w - 1 - i, i, 1, 1);
    }
  });
  const cage = { x0: -2.55, x1: STOCK.x1 - 0.05, z0: STOCK.z0 + 0.05, z1: -4.75 };
  const meshM = (w: number, h: number) => {
    const m = new THREE.MeshLambertMaterial({ map: repeatOf(meshTex, w / 0.12, h / 0.12), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
    m.userData.seeThrough = true; // clicks go through the wire
    return m;
  };
  const CH = 2.2;
  const cw = cage.x1 - cage.x0;
  const cd = cage.z1 - cage.z0;
  const gateW = 0.8;
  // front: a fixed panel and the gate
  plane(cw - gateW, CH, meshM(cw - gateW, CH), cage.x0 + (cw - gateW) / 2, CH / 2, cage.z1);
  const gate = new THREE.Group();
  gate.position.set(cage.x1 - gateW / 2, 0, cage.z1);
  scene.add(gate);
  add(new THREE.PlaneGeometry(gateW, CH - 0.1), meshM(gateW, CH - 0.1), 0, (CH - 0.1) / 2, 0, 0, gate);
  plane(cd, CH, meshM(cd, CH), cage.x0, CH / 2, (cage.z0 + cage.z1) / 2, Math.PI / 2);
  [cage.x0, cage.x1 - gateW, cage.x1].forEach((x) => box(0.04, CH, 0.04, postM, x, CH / 2, cage.z1));
  box(0.04, CH, 0.04, postM, cage.x0, CH / 2, cage.z0);
  box(cw, 0.04, 0.04, postM, (cage.x0 + cage.x1) / 2, CH, cage.z1);
  box(0.04, 0.04, cd, postM, cage.x0, CH, (cage.z0 + cage.z1) / 2);
  // padlock on the gate
  box(0.07, 0.08, 0.03, lam(0xc9a24a), -gateW / 2 + 0.06, 1.0, 0.03, 0, gate);
  box(0.05, 0.05, 0.012, metalM, -gateW / 2 + 0.06, 1.065, 0.03, 0, gate);
  obstacles.push([cage.x0 - 0.02, cage.x1, cage.z0, cage.z1 + 0.02]);
  const hidden = inventory.stockroom.filter((i) => !i.extra);
  // a low shelf inside, the hidden games face out on it
  const inner = shelfUnit((cage.x0 + cage.x1) / 2, cage.z0 + 0.3, cw - 0.3, 0.45, 0);
  obstacles.pop(); // inside the cage already
  void inner;
  const caseGeo = new THREE.BoxGeometry(0.17, 0.24, 0.04);
  hidden.slice(0, 16).forEach((item, i) => {
    const row = Math.floor(i / 4);
    const col = i % 4;
    const per = (cw - 0.5) / 4;
    const m = add(
      caseGeo,
      [lam(0x1b1c22), lam(0x1b1c22), lam(0x1b1c22), lam(0x1b1c22), lam(0xffffff, { map: coverTexture(item, colorFor(item.genre), 40, 60) }), lam(0x1b1c22)],
      cage.x0 + 0.25 + per * (col + 0.5),
      LEVELS[[2, 1, 3, 0][row]] + 0.135,
      cage.z0 + 0.36,
    );
    m.rotation.x = -0.12;
    click(m, { kind: 'item', item });
  });
  const cageTag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.2),
    new THREE.MeshLambertMaterial({
      map: canvasTexture(68, 40, (g, w, h) => {
        px(g, '#2a2a2a', 0, 0, w, h);
        px(g, '#f2eedd', 2, 2, w - 4, h - 4);
        g.textAlign = 'center';
        g.fillStyle = '#c2321e';
        g.font = 'bold 8px monospace';
        g.fillText('HIDDEN GAMES', w / 2, 14);
        g.fillStyle = '#1b1c22';
        g.font = 'bold 10px monospace';
        g.fillText(hidden.length ? `${hidden.length} INSIDE` : 'CAGE: EMPTY', w / 2, 29);
      }),
    }),
  );
  cageTag.position.set(0, 1.45, 0.02);
  gate.add(cageTag);
  click(
    gate,
    note(
      'Hidden games',
      ...(hidden.length
        ? [`(intercom) ${hidden.length} in the cage. The ones you hid.`, "(intercom) They're not in trouble. They're resting."]
        : ['(intercom) Nothing in the cage.', '(intercom) Suspicious.']),
    ),
  );

  // ---- returns bin: the open-box games, played under an hour and brought back
  const ret = openBox(inventory);
  const bin = new THREE.Group();
  bin.position.set(-1.75, 0, STOCK.z1 - 0.42);
  scene.add(bin);
  const binM = lam(0x2b3e7a);
  box(1.0, 0.62, 0.04, binM, 0, 0.31, 0.3, 0, bin);
  box(1.0, 0.62, 0.04, binM, 0, 0.31, -0.3, 0, bin);
  box(0.04, 0.62, 0.6, binM, -0.48, 0.31, 0, 0, bin);
  box(0.04, 0.62, 0.6, binM, 0.48, 0.31, 0, 0, bin);
  box(1.0, 0.04, 0.6, binM, 0, 0.05, 0, 0, bin);
  const binLabel = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.14), new THREE.MeshLambertMaterial({ map: fittedLabelTexture(`RETURNS · ${ret.length}`, 124, 28, '#ffd866', '#0b0c0b', 16) }));
  binLabel.position.set(0, 0.5, -0.323);
  binLabel.rotation.y = Math.PI;
  bin.add(binLabel);
  // cases standing in the bin, covers toward the room, the minutes on a sticker
  ret.slice(0, 9).forEach((item, i) => {
    const m = add(
      caseGeo,
      [lam(0x1b1c22), lam(0x1b1c22), lam(0x1b1c22), lam(0x1b1c22), lam(0x1b1c22), lam(0xffffff, { map: coverTexture(item, colorFor(item.genre), 40, 60) })],
      -0.4 + i * 0.1,
      0.5 + rnd() * 0.04,
      -0.05 + (i % 2) * 0.1,
      0,
      bin,
    );
    m.rotation.x = 0.2 + (rnd() - 0.5) * 0.2;
    m.rotation.z = (rnd() - 0.5) * 0.25;
    const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.04), new THREE.MeshBasicMaterial({ map: fittedLabelTexture(`${item.playtimeMinutes}M`, 36, 16, '#ff3c38', '#f2eedd', 11) }));
    sticker.position.set(0.03, -0.08, -0.021);
    sticker.rotation.y = Math.PI;
    m.add(sticker);
    click(m, { kind: 'item', item });
  });
  block(-1.75, STOCK.z1 - 0.42, 1.04, 0.64);
  click(bin, note('Returns', `(intercom) ${ret.length} returns. Played under an hour, then back in the bin.`, "(intercom) Same ones as the Open Box shelf. I'm efficient."));
  // the box cutter on the rim that nobody owns
  const cutter = box(0.15, 0.03, 0.04, lam(0xe8c440), -1.33, 0.64, STOCK.z1 - 0.15, 0.3);
  click(cutter, note('Box cutter', "(intercom) That's not my box cutter.", "(intercom) It's nobody's. It's been there since the grand opening."));

  // ---- hand truck, leaning by the door; a pallet in the middle
  const truck = new THREE.Group();
  truck.position.set(STOCK.x0 + 0.5, 0, STOCK.z1 - 0.35);
  truck.rotation.y = 0.4;
  scene.add(truck);
  const redM = lam(0xc2321e);
  [-0.17, 0.17].forEach((x) => {
    const r = box(0.04, 1.25, 0.04, redM, x, 0.66, 0.05, 0, truck);
    r.rotation.x = -0.18;
    const wheel = add(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 10), lam(0x1b1c22), x * 1.25, 0.11, -0.02, 0, truck);
    wheel.rotation.z = Math.PI / 2;
  });
  box(0.4, 0.02, 0.22, postM, 0, 0.03, 0.14, 0, truck);
  box(0.36, 0.03, 0.03, redM, 0, 0.5, -0.02, 0, truck);
  block(STOCK.x0 + 0.5, STOCK.z1 - 0.35, 0.55, 0.45);
  const pallet = new THREE.Group();
  pallet.position.set(-3.9, 0, -3.0);
  pallet.rotation.y = 0.08;
  scene.add(pallet);
  const woodM = lam(0xa8845a);
  [-0.5, 0, 0.5].forEach((x) => box(0.1, 0.1, 1.0, woodM, x, 0.05, 0, 0, pallet));
  [-0.42, 0, 0.42].forEach((z) => box(1.2, 0.03, 0.12, woodM, 0, 0.115, z, 0, pallet));
  [0, 1, 2].forEach((k) => box(1.05 - k * 0.04, 0.02, 0.85, k % 2 ? cartonDark : cartonM, (rnd() - 0.5) * 0.06, 0.14 + k * 0.022, 0, (rnd() - 0.5) * 0.1, pallet));
  box(0.55, 0.36, 0.42, cartonM, 0.18, 0.39, 0.05, 0.2, pallet);
  block(-3.9, -3.0, 1.25, 1.05);

  // ---- lights: one motion sensor per stretch; everything starts dark
  const offM = new THREE.MeshBasicMaterial({ map: trofferTexture(true), color: 0x4a4d4a }); // a dead lens, not a hole
  const onM = new THREE.MeshBasicMaterial({ map: trofferTexture(false) });
  type Zone = { rect: Rect; lights: THREE.PointLight[]; tubes: THREE.Mesh[]; led: THREE.Mesh; seq: number[] | null; t: number; on: boolean; level: number; full: number };
  const zones: Zone[] = [];
  const ledOff = new THREE.MeshBasicMaterial({ color: 0x8a1a18 });
  const ledOn = new THREE.MeshBasicMaterial({ color: 0x3aff7a });
  const zone = (rect: Rect, at: Array<[number, number]>, full: number, sensorAt: [number, number]) => {
    const tubes = at.map(([x, z]) => {
      const t = plane(0.6, 1.2, offM, x, H - 0.005, z);
      t.rotation.x = Math.PI / 2;
      return t;
    });
    const lights = at.map(([x, z]) => {
      const l = new THREE.PointLight(0xf2f4e8, 0, 6.5, 1.4);
      l.position.set(x, H - 0.3, z);
      scene.add(l);
      return l;
    });
    // the sensor: a little white dome with an LED
    add(new THREE.SphereGeometry(0.05, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), lam(0xeeeeea), sensorAt[0], H, sensorAt[1]).rotation.x = Math.PI;
    const led = add(new THREE.SphereGeometry(0.012, 6, 4), ledOff, sensorAt[0], H - 0.045, sensorAt[1]);
    zones.push({ rect, lights, tubes, led, seq: null, t: 0, on: false, level: 0, full });
  };
  zone([-hw, hw, -3.4, 0], [[0, -1.7]], 5, [0.5, -0.4]);
  zone([-hw, hw, -6.8, -3.4], [[0, -5.1]], 5, [0.5, -3.6]);
  zone([-hw, hw, -L, -6.8], [[0, -8.5]], 5, [0.5, -7.0]);
  zone([STOCK.x0, STOCK.x1, STOCK.z0, STOCK.z1], [
    [-4.6, -2.0],
    [-2.6, -4.5],
  ], 6, [-1.3, -2.5]);
  // emergency lighting while everything's off: just enough to find your feet
  const amb = new THREE.AmbientLight(0xb8c2c8, 0.28);
  scene.add(amb);
  const hemi = new THREE.HemisphereLight(0xf2f0e6, 0x2a2420, 0);
  scene.add(hemi);
  const FLICKER = [0.06, 0.09, 0.04, 0.22, 0.05, 0.1, 0.07, 0.35, 0.05];
  const trigger = (z: Zone) => {
    if (z.on) return;
    z.on = true;
    z.led.material = ledOn;
    if (opts.reduce) {
      z.level = 1;
      return;
    }
    z.seq = FLICKER.map((d) => d * (0.8 + rnd() * 0.5));
    z.t = 0;
    sfx.flicker();
  };
  const setLevel = (z: Zone, on: boolean) => {
    z.lights.forEach((l) => (l.intensity = on ? z.full : 0));
    z.tubes.forEach((t) => (t.material = on ? onM : offM));
  };

  scene.traverse((o) => {
    if ((o as THREE.Light).isLight) o.layers.enable(HI_RES_LAYER);
  });

  const walkable: Rect[] = [
    [-hw, hw, -L, 0],
    [STOCK.x0, STOCK.x1, STOCK.z0, STOCK.z1],
    [STOCK.x1 - 0.3, -hw + 0.3, DOOR.z0, DOOR.z1], // through the doorway
  ];
  let clockTick = 0;

  return {
    scene,
    camera: new THREE.PerspectiveCamera(), // the backroom drives its own camera
    walkable,
    obstacles,
    hit(ray) {
      // the first solid thing you're pointing at: walls and shelves block, the cage wire doesn't
      for (const h of ray.intersectObjects(scene.children, true)) {
        const mat = (h.object as THREE.Mesh).material as THREE.Material | undefined;
        if (!(h.object as THREE.Mesh).isMesh || (mat && !Array.isArray(mat) && mat.userData.seeThrough)) continue;
        let o: THREE.Object3D | null = h.object;
        while (o) {
          const c = clickables.find((k) => k.obj === o);
          if (c) return c.hit;
          o = o.parent;
        }
        return null;
      }
      return null;
    },
    sense(x, z) {
      zones.forEach((zn) => {
        const [a, b, c, d] = zn.rect;
        if (x >= a - 0.3 && x <= b + 0.3 && z >= c - 0.3 && z <= d + 0.3) trigger(zn);
      });
    },
    update(dt) {
      if ((clockTick -= dt) <= 0) {
        clockTick = 15;
        drawClock();
      }
      let lit = 0;
      zones.forEach((zn) => {
        if (zn.seq) {
          zn.t += dt;
          let acc = 0;
          let i = 0;
          while (i < zn.seq.length && zn.t > acc + zn.seq[i]) acc += zn.seq[i++];
          if (i >= zn.seq.length) {
            zn.seq = null;
            zn.level = 1;
            setLevel(zn, true);
          } else setLevel(zn, i % 2 === 0);
        } else if (zn.level === 1 && zn.tubes[0].material !== onM) setLevel(zn, true);
        if (zn.level === 1) lit++;
      });
      // the more of the place is lit, the less it feels like a basement
      const k = lit / zones.length;
      amb.intensity += (0.28 + k * 0.5 - amb.intensity) * Math.min(1, dt * 4);
      hemi.intensity += (k * 0.5 - hemi.intensity) * Math.min(1, dt * 4);
    },
    dispose() {
      disposeScene(scene);
    },
  };
}
