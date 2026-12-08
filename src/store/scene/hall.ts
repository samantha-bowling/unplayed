import * as THREE from 'three';
import { disposeScene, HI_RES_LAYER, type Stage } from '../engine/pixelRenderer';
import { loadProp } from '../engine/props';
import { assetUrl } from '../engine/assets';
import { canvasTexture, coverTexture, fittedLabelTexture, px } from '../engine/textures';
import { ceilingTexture, repeatOf, trofferTexture } from '../engine/surfaces';
import { sfx } from '../engine/sfx';
import { seeded } from '../lib/picker';
import { dustGrade } from '../lib/dustGrade';
import { openBox, type Inventory, type StoreItem } from '../data/inventory';
import { cleanLog, dustJars, heightMarks, pizzaSliceLines, pizzaSlices, type LibraryStats } from '../lib/libraryStats';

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
 * to the left (-x), the break room and the restroom off to the right (+x).
 *
 * Props are Sam's Meshy models where she's made one (public/models/props), each with a code-built
 * stand-in that shows until it loads (or if it never does).
 */

/** [x0, x1, z0, z1] on the floor. */
type Rect = [number, number, number, number];

export type HallHit =
  | { kind: 'item'; item: StoreItem }
  | { kind: 'emergency-exit' }
  | { kind: 'hall-door' }
  | { kind: 'note'; label: string; lines: string[]; act?: () => void }
  | { kind: 'bob' }
  /** The pizza box on the break room table: open it and look down at it as a pie chart. */
  | { kind: 'pizza' }
  | null;

export const HALL = { half: 0.9, len: 10, h: 2.6 };
const STOCK = { x0: -6.4, x1: -HALL.half, z0: -6.6, z1: -0.6 };
/** The break room, off the right of the hall by the way in; its door swings in when you come close. */
const BREAK = { x0: HALL.half, x1: 5.3, z0: -5.25, z1: -0.6, door0: -4.05, door1: -3.15 };
/** The restroom, off the right of the hall; its door swings in when you come close. */
const LOO = { x0: HALL.half, x1: 4.4, z0: -8.7, z1: -5.4, door0: -7.45, door1: -6.55 };
/** The stockroom doorway: an opening in the hall's left wall. */
const DOOR = { z0: -2.95, z1: -1.75, top: 2.1 };
/** Just inside the door from the sales floor, facing down the hall (yaw 0 = facing -z). */
export const HALL_ENTRY = { x: 0, z: -0.7, yaw: 0 };
/** Back in through the emergency exit, from the Backlog: by the door, facing up the hall. */
export const HALL_FROM_EXIT = { x: 0, z: -9.2, yaw: Math.PI };
/** Where Bob spends his break: by the vending machine, on his phone (x, z, facing). */
/** Bob on his break: sitting at the table, in the chair on the near side, facing the pizza box (x, z, facing). */
export const HALL_BOB: [number, number, number] = [3.1, -2.35 + 0.68, Math.PI];
/** Walk this close to the end wall and you're through the emergency exit. */
export const HALL_EXIT_Z = -HALL.len + 0.45;

export interface HallStage extends Stage {
  /** Would a body of radius r standing at (x, z) be inside a wall or a prop? */
  blocked(x: number, z: number, r: number): boolean;
  hit(ray: THREE.Raycaster): HallHit;
  /** The motion sensors: lights come on where you're standing. */
  sense(x: number, z: number): void;
  /** Put Bob in the break room (at HALL_BOB); he's clickable while he's here. */
  addBob(holder: THREE.Object3D): void;
  /** Swing the pizza box's lid open (it stays open). */
  openPizza(): void;
  /**
   * The pie, for the overhead view: its centre and rim radius, where to look down from, and a point
   * on each slice (in pizzaSlices order), all in world space.
   */
  pizzaPoints(): { centre: THREE.Vector3; radius: number; eye: THREE.Vector3; up: THREE.Vector3; slices: THREE.Vector3[] };
  /** Something you clicked to read up close (the cleaning log): where to lean in to. Cleared when you step away. */
  inspecting: { eye: THREE.Vector3; look: THREE.Vector3 } | null;
}

export interface HallOptions {
  inventory: Inventory;
  reduce: boolean;
  /** The release year of the room past the emergency exit (for the corkboard). */
  backlogYear?: string;
  /** Clean score and dust factors, when signed in (the cleaning log and the dust jars). */
  stats?: LibraryStats;
}

const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const shortDate = (iso: string) => {
  const d = new Date(iso);
  return `${MON[d.getMonth()]}${String(d.getDate()).padStart(2, '0')}`;
};

export function buildHall(opts: HallOptions): HallStage {
  const { inventory } = opts;
  const rnd = seeded(inventory.owned * 7 + 3);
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
  const click = (obj: THREE.Object3D, hit: Exclude<HallHit, null>) => {
    // SAM's on the intercom: blink the hall intercom LED only when the player actually clicks (not on hover)
    if (hit.kind === 'note' && hit.lines.some((l) => l.startsWith('(intercom)'))) {
      const prev = hit.act;
      const dur = 1.2 + 1.3 * hit.lines.length;
      clickables.push({
        obj,
        hit: {
          ...hit,
          act: () => {
            talking = Math.max(talking, dur);
            prev?.();
          },
        },
      });
      return;
    }
    clickables.push({ obj, hit });
  };
  const note = (label: string, ...lines: string[]): HallHit => ({ kind: 'note', label, lines });
  // the break room's pizza box: its lid (the stand-in's and the model's) opens when you click it, and stays open
  const ease = (t: number) => t * t * (3 - 2 * t);
  const pizza = {
    t: 0,
    target: 0,
    lidOpen: -1.85,
    radius: 0.185,
    box: null as THREE.Object3D | null,
    hinges: [] as THREE.Object3D[],
    /** a point inside each slice, in the box's own space */
    mids: [] as THREE.Vector3[],
    /** a warm glow off the pie once the lid's up, so it reads when you lean over it */
    glow: null as THREE.PointLight | null,
  };
  const colorFor = (genre: string) => inventory.aisles.find((a) => a.genre === genre)?.color ?? 0xc9b79c;

  // Sam's models: each loaded once per visit, then cloned (shared geometry) wherever it's used
  let alive = true;
  const models = new Map<string, Promise<THREE.Group | null>>();
  const model = (name: string) => {
    let pr = models.get(name);
    if (!pr) {
      // fitted to a unit box, base on the floor, so every use just scales it to its own size
      pr = loadProp(`${import.meta.env.BASE_URL}models/props/${name}.glb`, { fit: { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] } });
      models.set(name, pr);
    }
    return pr;
  };
  /** A model stretched to w x h x d with its base at (x, y, z), front (+z) turned by ry. The stand-in shows until it lands; `then` gets the landed copy. */
  const prop = (name: string, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, standIn?: THREE.Object3D, parent: THREE.Object3D = scene, unlit = false, paint?: number, then?: (m: THREE.Object3D) => void) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    parent.add(g);
    if (standIn) g.add(standIn);
    void model(name).then((m) => {
      if (!m || !alive) return;
      const wrap = new THREE.Group();
      wrap.scale.set(w, h, d);
      wrap.add(m.clone());
      // a lit sign: its own glow, untouched by the room's light (its materials are its own: one use)
      if (unlit)
        wrap.traverse((o) => {
          const mesh = o as THREE.Mesh;
          const old = mesh.material as THREE.MeshLambertMaterial | undefined;
          if (mesh.isMesh && old) mesh.material = new THREE.MeshBasicMaterial({ map: old.map, side: THREE.DoubleSide });
        });
      // a model that came without a texture: give this use its own colour
      if (paint !== undefined)
        wrap.traverse((o) => {
          const mesh = o as THREE.Mesh;
          const old = mesh.material as THREE.MeshLambertMaterial | undefined;
          if (mesh.isMesh && old) {
            const mat = old.clone();
            mat.color.setHex(paint);
            mesh.material = mat;
          }
        });
      g.add(wrap);
      if (standIn) standIn.visible = false;
      then?.(wrap);
    });
    return g;
  };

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
  // right wall (time clock, break room), open at the restroom door
  const rightSeg = (z0: number, z1: number) => {
    const len = z0 - z1;
    plane(len, H, wallM(len, H), hw, H / 2, (z0 + z1) / 2, -Math.PI / 2);
    box(0.02, 0.1, len, baseM, hw - 0.01, 0.05, (z0 + z1) / 2);
  };
  rightSeg(0, BREAK.door1);
  rightSeg(BREAK.door0, LOO.door1);
  rightSeg(LOO.door0, -L);
  const looW = LOO.door1 - LOO.door0;
  [BREAK, LOO].forEach((r) => plane(r.door1 - r.door0, H - DOOR.top, wallM(r.door1 - r.door0, H - DOOR.top), hw, (H + DOOR.top) / 2, (r.door0 + r.door1) / 2, -Math.PI / 2));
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
  // door frame round the stockroom opening + swinging door (matching Break Room & Restroom doors)
  /**
   * A hollow-metal door frame round an opening w x h: two jambs and a head that wrap the wall (deeper
   * than the door, so the door sits in it), a stop bead inside, and a flat casing lip on the face.
   * Built facing +z in `parent`'s space, the wall plane at z = wallZ. Sam's door models come without
   * one (they swing), so every door gets this.
   */
  const frameM = lam(0x5d646c);
  const doorFrame = (parent: THREE.Object3D, w: number, h: number, wallZ = 0) => {
    const F = 0.065; // face width
    const D = 0.16; // depth through the wall
    const z = wallZ + 0.03; // stands a little proud on the room side
    [-1, 1].forEach((s) => {
      box(F, h + F, D, frameM, s * (w / 2 + F / 2), (h + F) / 2, z, 0, parent);
      box(0.02, h, 0.03, frameM, s * (w / 2 - 0.01), h / 2, wallZ - 0.01, 0, parent); // stop
      box(0.025, h + F + 0.025, 0.012, frameM, s * (w / 2 + F + 0.0125), (h + F + 0.025) / 2, z + D / 2 - 0.006, 0, parent); // casing lip
    });
    box(w + F * 2, F, D, frameM, 0, h + F / 2, z, 0, parent);
    box(w, 0.02, 0.03, frameM, 0, h - 0.01, wallZ - 0.01, 0, parent);
    box(w + F * 2 + 0.05, 0.025, 0.012, frameM, 0, h + F + 0.0125, z + D / 2 - 0.006, 0, parent);
  };
  const stockFrame = new THREE.Group();
  stockFrame.position.set(-hw, 0, (DOOR.z0 + DOOR.z1) / 2);
  stockFrame.rotation.y = Math.PI / 2; // faces into the hall
  scene.add(stockFrame);
  doorFrame(stockFrame, doorW, DOOR.top);
  const stockSign = new THREE.MeshBasicMaterial({ map: fittedLabelTexture('STOCKROOM', 96, 20, '#1b1c22', '#f2eedd', 13) });
  plane(0.62, 0.13, stockSign, -hw + 0.015, DOOR.top + 0.2, (DOOR.z0 + DOOR.z1) / 2, Math.PI / 2);

  // ---- doors
  const doorM = lam(0x55615f);
  const metalM = lam(0xb9bdc2);
  /** A door in its frame: Sam's door model (standard, employee or emergency), a code slab until it loads. */
  const slab = (x: number, z: number, ry: number, w = 0.95, h = 2.08, model = 'door-standard', framed = true) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    scene.add(g);
    if (framed) doorFrame(g, w, h, -0.03); // the wall is 3 cm behind the door group
    const stand = new THREE.Group();
    box(w, h, 0.05, doorM, 0, h / 2, 0.02, 0, stand);
    box(0.05, 0.12, 0.05, metalM, w / 2 - 0.12, 1.0, 0.06, 0, stand); // lever
    box(0.12, 0.03, 0.05, metalM, w / 2 - 0.17, 1.04, 0.08, 0, stand);
    prop(model, 0, 0, 0.012, w, h, 0.066, 0, stand, g);
    g.userData.stand = stand;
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
  // the break room, restroom, and stockroom: doors that swing inward when you walk up,
  // on a hinge at the far edge, inside a hollow-metal frame that stays put
  type Swing = { hinge: THREE.Group; open: number; target: number; x: number; z: number; strip: Rect };
  const swings: Swing[] = [];
  const rightDoor = (z0: number, z1: number) => {
    const w = z1 - z0;
    // the door model's handle is on its right, which faces +z here, so it hinges on the z0 edge
    const hinge = new THREE.Group();
    hinge.position.set(hw + 0.02, 0, z0);
    scene.add(hinge);
    const door = slab(0, 0, -Math.PI / 2, w, 2.08, 'door-standard', false);
    door.removeFromParent();
    hinge.add(door);
    door.position.set(0, 0, w / 2);
    const fr = new THREE.Group();
    fr.position.set(hw, 0, (z0 + z1) / 2);
    fr.rotation.y = -Math.PI / 2; // faces into the hall
    scene.add(fr);
    doorFrame(fr, w, 2.08);
    swings.push({ hinge, open: 0, target: 0, x: hw, z: (z0 + z1) / 2, strip: [hw - 0.3, hw + 0.3, z0, z1] });
    return door;
  };
  // Stockroom door on the left wall (inside stockFrame): handle faces -z (DOOR.z0), hinges on DOOR.z1, swings into -x (stockroom)
  {
    const hinge = new THREE.Group();
    hinge.position.set(-hw - 0.02, 0, DOOR.z1);
    scene.add(hinge);
    const stockSlab = slab(0, 0, Math.PI / 2, doorW, DOOR.top, 'door-standard', false);
    stockSlab.removeFromParent();
    hinge.add(stockSlab);
    stockSlab.position.set(0, 0, -doorW / 2);
    signOn(stockSlab, 'STOCKROOM', 1.62);
    signOn(stockSlab, 'KEEP CLOSED', 1.46, '#ffd866', '#1b1c22', 0.44);
    swings.push({ hinge, open: 0, target: 0, x: -hw, z: (DOOR.z0 + DOOR.z1) / 2, strip: [STOCK.x1 - 0.3, -hw + 0.3, DOOR.z0, DOOR.z1] });
  }
  const breakDoor = rightDoor(BREAK.door0, BREAK.door1);
  signOn(breakDoor, 'BREAK ROOM', 1.62);
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.14), new THREE.MeshLambertMaterial({ map: fittedLabelTexture('BACK IN 15', 64, 40, '#ffd866', '#1b1c22', 12) }));
  tag.position.set(-0.3, 1.18, 0.06);
  tag.rotation.z = 0.06;
  breakDoor.add(tag);
  click(breakDoor, note('Break room', '(intercom) It says back in 15.', "(intercom) It's said that since 2019."));
  const loo = rightDoor(LOO.door0, LOO.door1);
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
  click(loo, note('Restroom', "(intercom) It's not out of order.", "(intercom) The sign's for Bob."));

  // the EMERGENCY EXIT: push bar, alarm warning, and the sign that's the only light back here
  const exitDoor = slab(0, -L + 0.03, 0, 1.0, 2.1, 'door-emergency');
  const exitStand = exitDoor.userData.stand as THREE.Group;
  box(0.82, 0.07, 0.07, metalM, 0, 1.0, 0.09, 0, exitStand); // push bar
  box(0.06, 0.1, 0.06, metalM, -0.38, 1.0, 0.06, 0, exitStand);
  box(0.06, 0.1, 0.06, metalM, 0.38, 1.0, 0.06, 0, exitStand);
  // the door says the alarm will sound; Bob's note says otherwise
  const wont = new THREE.Mesh(
    new THREE.PlaneGeometry(0.13, 0.1),
    new THREE.MeshLambertMaterial({
      map: canvasTexture(32, 24, (g, w, h) => {
        px(g, '#ffd866', 0, 0, w, h);
        g.fillStyle = '#1b1c22';
        g.font = 'bold 6px monospace';
        g.fillText("(it won't)", 2, 10);
        g.fillText('    -B', 2, 19);
      }),
    }),
  );
  wont.position.set(0.27, 0.84, 0.07);
  wont.rotation.z = -0.12;
  exitDoor.add(wont);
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
  exitStand.add(warn);
  click(exitDoor, { kind: 'emergency-exit' });
  const exitSignTex = canvasTexture(48, 16, (g, w, h) => {
    px(g, '#0b1b0e', 0, 0, w, h);
    g.fillStyle = '#46ff8a';
    g.font = 'bold 12px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('EXIT', w / 2, h / 2 + 1);
  });
  const signStand = new THREE.Group();
  box(0.42, 0.16, 0.08, lam(0xe8e6de), 0, 0.08, 0, 0, signStand);
  const signFace = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.13), new THREE.MeshBasicMaterial({ map: exitSignTex }));
  signFace.position.set(0, 0.08, 0.041);
  signStand.add(signFace);
  prop('exitsign', 0, 2.25, -L + 0.04, 0.46, 0.19, 0.07, 0, signStand, scene, true);
  const exitGlow = new THREE.PointLight(0x46ff8a, 2.0, 4.5, 1.6); // the sign's green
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
  const recentDays = inventory.counted.filter((i) => i.lastPlayed && Date.now() - Date.parse(i.lastPlayed) < 30 * 864e5).length;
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
  // the board is Sam's model; the notes are pinned on top, live
  const corkStand = new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, 0.84),
    lam(0xffffff, {
      map: canvasTexture(60, 42, (g, w, h) => {
        px(g, '#6a4a2a', 0, 0, w, h);
        px(g, '#b88a5a', 2, 2, w - 4, h - 4);
      }),
    }),
  );
  corkStand.position.set(0, 0.42, 0.02);
  const corkboard = prop('corkboard', -hw + 0.02, 1.08, -7.9, 1.2, 0.84, 0.03, Math.PI / 2, corkStand);
  const corkTex = canvasTexture(120, 80, (g, w, h) => {
    g.clearRect(0, 0, w, h);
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
  const notes = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.72), lam(0xffffff, { map: corkTex, transparent: true, alphaTest: 0.3 }));
  notes.position.set(0, 0.42, 0.04);
  corkboard.add(notes);
  click(corkboard, note('Corkboard', `(intercom) Dust grade's a ${grade} this month.`, "(intercom) Ignore Bob's note. Don't ignore mine."));

  // ---- the other notice board: staff notices nobody reads
  const bbStand = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.72), lam(0xb88a5a));
  bbStand.position.set(0, 0.36, 0.03);
  click(
    prop('bulletinboard', hw - 0.035, 1.05, -5.3, 1.1, 0.72, 0.05, -Math.PI / 2, bbStand),
    note('Staff notices', "(intercom) Staff notices. Nobody's read them since we opened.", "(intercom) There's a birthday card for a Gary. We don't have a Gary."),
  );

  // ---- the wet-floor sign that's been up since 2019 (Sam's)
  const sign = prop('wetfloor', 0.5, 0, -8.5, 0.34, 0.62, 0.28, 0.5);
  block(0.5, -8.5, 0.34, 0.3);
  click(sign, note('Wet floor sign', "(intercom) It's not wet.", "(intercom) It's been up since 2019. It's load-bearing now."));

  // ---- the intercom (Sam's), by the way in: every "(intercom)" line back here comes out of it, and
  // its light blinks while one's up. Press it yourself and SAM answers.
  const intercomLeds: THREE.Mesh[] = [];
  let ledLit: THREE.Material | null = null;
  const ledTalk = new THREE.MeshBasicMaterial({ color: 0xff3c38 });
  let talking = 0;
  const icStand = new THREE.Group();
  box(0.25, 0.3, 0.1, lam(0x9a9ca6), 0, 0.15, 0, 0, icStand);
  box(0.2, 0.18, 0.01, lam(0x3a3c44), 0, 0.17, 0.05, 0, icStand);
  const intercom = prop('intercom', -hw + 0.055, 1.3, -0.95, 0.25, 0.3, 0.1, Math.PI / 2, icStand, scene, false, undefined, (m) =>
    m.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && (mesh.material as THREE.Material).name === 'Mat_IntercomLed') {
        ledLit = mesh.material as THREE.Material;
        intercomLeds.push(mesh);
      }
    }),
  );
  const IC_LINES = [
    ['(intercom) What.'],
    ['(intercom) This is for emergencies.', '(intercom) Is this an emergency?'],
    ["(intercom) I can hear you breathing. It's the same button."],
    ["(intercom) Bob, if that's you, the answer's still no."],
  ];
  let icPresses = 0;
  const icHit = { kind: 'note' as const, label: 'Intercom', lines: IC_LINES[0], act: () => (icHit.lines = IC_LINES[icPresses++ % IC_LINES.length]) };
  click(intercom, icHit);

  // ---- the breaker panel (Sam's; its directory is this store's circuits, down to BACKLOG (?)). Flip
  // one and the back of house goes dark; the motion sensors bring it back once you move.
  const brkStand = new THREE.Group();
  box(0.42, 0.68, 0.022, lam(0xa8acb2), 0, 0.34, 0, 0, brkStand);
  const breaker = prop('breakerpanel', -hw + 0.014, 1.12, -4.6, 0.42, 0.68, 0.022, Math.PI / 2, brkStand);
  let blackout = 0;
  let lastSeen: [number, number] | null = null;
  const BRK_LINES = [
    ['(intercom) Was that you?', '(intercom) Motion sensors. Wave your arms. Or walk. Walking works.'],
    ['(intercom) Circuit 9 says BACKLOG. Nobody labeled it.', "(intercom) Don't flip 9."],
    ['(intercom) You flipped 9.', "(intercom) ...Nothing happened. That's worse."],
    ['(intercom) Stop playing with the breakers.', '(intercom) Play with literally anything you own instead.'],
  ];
  let flips = 0;
  const brkHit = {
    kind: 'note' as const,
    label: 'Breaker panel',
    lines: BRK_LINES[0],
    act: () => {
      brkHit.lines = BRK_LINES[Math.min(flips++, BRK_LINES.length - 1)];
      sfx.knock();
      zones.forEach((zn) => {
        zn.on = false;
        zn.seq = null;
        zn.level = 0;
        zn.led.material = ledOff;
        setLevel(zn, false);
      });
      blackout = opts.reduce ? 0.6 : 1.4;
    },
  };
  click(breaker, brkHit);

  // ---- the restroom's soap dispenser (Sam's): the other side of the sink from the paper towels, under the tile cap; its paddle pushes in
  const soapStand = new THREE.Group();
  box(0.13, 0.24, 0.1, lam(0xe8e2cc), 0, 0.12, 0, 0, soapStand);
  let paddle: THREE.Object3D | null = null;
  let pressT = 1;
  const soap = prop('soapdispenser', 1.22, 0.92, LOO.z1 - 0.057, 0.132, 0.241, 0.102, Math.PI, soapStand, scene, false, undefined, (m) => {
    paddle = m.getObjectByName('PushPaddle') ?? null;
  });
  const SOAP_LINES = [
    ["(intercom) That's not soap. It's been in there since 2019."],
    ["(intercom) It's pink. Nobody ordered pink."],
    ['(intercom) Bob refills it with dish soap.', "(intercom) Don't tell him I know."],
  ];
  let pumps = 0;
  const soapHit = {
    kind: 'note' as const,
    label: 'Soap dispenser',
    lines: SOAP_LINES[0],
    act: () => {
      soapHit.lines = SOAP_LINES[pumps++ % SOAP_LINES.length];
      pressT = 0;
      sfx.knock();
    },
  };
  click(soap, soapHit);

  // ---- the break room's motivational poster (Sam's), framed on the wall by the door
  {
    const PW = 0.5;
    const PH = PW * (1200 / 896);
    const frame = box(0.02, PH + 0.06, PW + 0.06, lam(0x1b1c22), BREAK.x0 + 0.032, 1.55, -1.45);
    const face = plane(PW, PH, lam(0xffffff), BREAK.x0 + 0.044, 1.55, -1.45, Math.PI / 2);
    new THREE.TextureLoader().load(assetUrl(`${import.meta.env.BASE_URL}textures/hang-in-there.png`), (t) => {
      if (!alive) return t.dispose();
      t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      (face.material as THREE.MeshLambertMaterial).map = t;
      (face.material as THREE.MeshLambertMaterial).needsUpdate = true;
    });
    const hang = note('Hang in there', '(intercom) Corporate sent that.', "(intercom) Every shift ends eventually. Mine hasn't.");
    click(frame, hang);
    click(face, hang);
  }

  // ---- stockroom shelving: Sam's 3-bay steel units and a wire rack. Carton spots come from the
  // models' own board heights (as fractions of their height), so boxes sit on real shelves.
  const steelM = lam(0x7a8088);
  const postM = lam(0x4a4f55);
  type Slot = { x: number; y: number; z: number; ry: number; w: number; d: number; room: number };
  type Shelving = { aspect: [number, number, number]; levels: number[]; bays: number };
  const STEEL: Shelving = { aspect: [1.9, 1.84, 0.38], levels: [0.025, 0.165, 0.325, 0.5, 0.67, 0.838], bays: 3 };
  const WIRE: Shelving = { aspect: [1.29, 1.88, 0.48], levels: [0.1, 0.388, 0.7], bays: 1 };
  const shelving = (kind: Shelving, name: string, cx: number, cz: number, w: number, ry: number) => {
    const [aw, ah, ad] = kind.aspect;
    const h = (w * ah) / aw;
    const d = (w * ad) / aw;
    // stand-in: corner posts and boards at the model's heights
    const stand = new THREE.Group();
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => box(0.04, h, 0.04, postM, (sx * (w - 0.04)) / 2, h / 2, (sz * (d - 0.04)) / 2, 0, stand)));
    [...kind.levels, 0.99].forEach((f) => box(w, 0.03, d, steelM, 0, f * h, 0, 0, stand));
    prop(name, cx, 0, cz, w, h, d, ry, stand);
    const slots: Slot[] = [];
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const bw = w / kind.bays;
    kind.levels.forEach((f, li) => {
      const room = ((kind.levels[li + 1] ?? 0.99) - f) * h - 0.04;
      for (let i = 0; i < kind.bays; i++) {
        const lx = -w / 2 + bw * (i + 0.5);
        slots.push({ x: cx + lx * cos, z: cz - lx * sin, y: f * h + 0.02, ry, w: bw - 0.08, d: d - 0.04, room });
      }
    });
    const hx = (Math.abs(cos) * w + Math.abs(sin) * d) / 2;
    const hz = (Math.abs(sin) * w + Math.abs(cos) * d) / 2;
    obstacles.push([cx - hx, cx + hx, cz - hz, cz + hz]);
    return slots;
  };
  const back = shelving(STEEL, 'shelf-steel', -4.85, STOCK.z0 + 0.25, 2.3, 0);
  const side = shelving(STEEL, 'shelf-steel', STOCK.x0 + 0.25, -3.4, 2.3, Math.PI / 2);
  const wire = shelving(WIRE, 'shelf-wire', -3.1, STOCK.z0 + 0.26, 0.95, 0);
  // eye level first, then down, then up
  const order = (sl: Slot[]) => [...sl].sort((a, b) => Math.abs(a.y - 1.0) - Math.abs(b.y - 1.0) || a.x - b.x || a.z - b.z);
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
    const w = Math.min(s.w, 0.46 + rnd() * 0.1);
    const h = Math.min(s.room - 0.02, 0.26 + rnd() * 0.06);
    const d = Math.min(s.d, 0.38);
    const stand = new THREE.Group();
    box(w, h, d, dark ? cartonDark : cartonM, 0, h / 2, 0, 0, stand);
    box(w + 0.004, 0.012, 0.07, tapeM, 0, h + 0.002, 0, 0, stand);
    const g = prop('box', s.x, s.y, s.z, w, h, d, s.ry + (rnd() - 0.5) * 0.12, stand);
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(0.42, w * 0.9), Math.min(0.26, h * 0.9)), new THREE.MeshLambertMaterial({ map: cartonLabel(lines, marker), transparent: true, alphaTest: 0.3 }));
    lab.position.set(0, h / 2, d / 2 + 0.006);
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
  carton(wire[0], ['HOLIDAY', 'DECOR'], true, '#3a2a1a');
  const ob = wire[1];
  prop('box-open', ob.x, ob.y, ob.z, 0.5, 0.36, 0.42, 0.2);
  // more clutter on the floor: an open box by the cage
  prop('box-open', -2.95, 0, -4.15, 0.55, 0.4, 0.55, 0.5, box(0.55, 0.4, 0.55, cartonM, 0, 0.2, 0));
  block(-2.95, -4.15, 0.6, 0.6);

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
  // a wire rack inside, the hidden games face out on it
  const inner = shelving(WIRE, 'shelf-wire', (cage.x0 + cage.x1) / 2, cage.z0 + 0.3, 1.2, 0);
  obstacles.pop(); // inside the cage already
  const caseGeo = new THREE.BoxGeometry(0.17, 0.24, 0.04);
  hidden.slice(0, 12).forEach((item, i) => {
    const row = Math.floor(i / 4);
    const col = i % 4;
    const per = 1.0 / 4;
    const lvl = inner[[1, 2, 0][row % 3]];
    const m = add(
      caseGeo,
      [lam(0x1b1c22), lam(0x1b1c22), lam(0x1b1c22), lam(0x1b1c22), lam(0xffffff, { map: coverTexture(item, colorFor(item.genre), 40, 60) }), lam(0x1b1c22)],
      (cage.x0 + cage.x1) / 2 - 0.5 + per * (col + 0.5),
      lvl.y + 0.13,
      cage.z0 + 0.38,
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

  // ---- Sam's mop and bucket, parked against the wall between the doorway and the cage
  const mop = prop('mop', STOCK.x1 - 0.42, 0, -3.95, 0.74, 1.5, 0.77, -Math.PI / 2, box(0.5, 0.4, 0.4, lam(0xe8c440), 0, 0.2, 0));
  block(STOCK.x1 - 0.42, -3.95, 0.8, 0.78);
  click(mop, note('Mop', "(intercom) That's Bob's mop.", "(intercom) He's never used it. He just likes knowing where it is."));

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
  prop('box-stack', 0, 0.13, 0, 1.1, 0.84, 1.0, 0.1, box(1.0, 0.7, 0.9, cartonM, 0, 0.35, 0), pallet);
  // a spare gondola shelf, now the dust-sample shelf: five specimen jars on its top shelf, one per dust factor,
  // each filled to the library's average, with a label strip on the shelf edge that says what they are
  const SAMPLE_Y = 1.21; // the model's top shelf (0.875 of its 1.37 m)
  const spare = prop('shelf-retail', -4.3, 0, STOCK.z1 - 0.3, 0.95, 1.37, 0.42, Math.PI, box(0.95, 1.37, 0.42, lam(0xe8e6de), 0, 0.685, 0));
  const sampleTag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.07), new THREE.MeshLambertMaterial({ map: fittedLabelTexture('DUST SAMPLES', 120, 18, '#ffd866', '#1b1c22', 12) }));
  sampleTag.position.set(0, SAMPLE_Y - 0.045, 0.215);
  spare.add(sampleTag);
  block(-4.3, STOCK.z1 - 0.3, 1.0, 0.48);
  click(
    spare,
    note(
      'Dust samples',
      "(intercom) Dust samples. One jar for each thing that makes your dust: quality, price, age, genre.",
      '(intercom) The last one is playing. Play a game and the jars drain.',
    ),
  );
  {
    const jars = dustJars(inventory, opts.stats?.dust ?? null);
    const glass = new THREE.MeshLambertMaterial({ color: 0xe4f4f8, transparent: true, opacity: 0.18, depthWrite: false });
    const lidM = lam(0x8a8f96);
    const dustTex = canvasTexture(16, 16, (g) => {
      px(g, '#6f6658', 0, 0, 16, 16);
      for (let i = 0; i < 50; i++) px(g, rnd() > 0.5 ? '#857b6a' : '#5a5246', Math.floor(rnd() * 16), Math.floor(rnd() * 16), 1, 1);
    });
    const JH = 0.2;
    jars.forEach((j, i) => {
      const x = -3.98 - i * 0.16; // left to right as you face the shelf
      const y = SAMPLE_Y;
      const z = STOCK.z1 - 0.42; // the front half of the shelf, clear of its back lip
      const jar = new THREE.Group();
      jar.position.set(x, y, z);
      scene.add(jar);
      const fill = Math.max(0.04, j.level) * (JH - 0.02);
      add(new THREE.CylinderGeometry(0.058, 0.058, fill, 12), lam(0xffffff, { map: dustTex }), 0, 0.005 + fill / 2, 0, 0, jar);
      add(new THREE.CylinderGeometry(0.065, 0.065, JH, 14, 1, true), glass, 0, JH / 2, 0, 0, jar);
      add(new THREE.CylinderGeometry(0.068, 0.068, 0.025, 14), lidM, 0, JH + 0.012, 0, 0, jar);
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(0.11, 0.05),
        lam(0xffffff, {
          map: canvasTexture(44, 20, (g, w, h) => {
            px(g, '#f2eedd', 0, 0, w, h);
            g.fillStyle = '#1b1c22';
            g.font = 'bold 7px monospace';
            g.fillText(j.label, 3, 9);
            if (j.value) g.fillText(j.value, 3, 17);
          }),
        }),
      );
      label.position.set(0, 0.07, -0.067);
      label.rotation.y = Math.PI;
      jar.add(label);
      click(jar, note(`Dust jar: ${j.label.replace('× ', '').toLowerCase()}`, `(intercom) ${j.line}`, i === 0 ? "(intercom) Don't open those." : '(intercom) Shake it all you want. It settles back.'));
    });
  }
  block(-3.9, -3.0, 1.25, 1.05);

  // ---- the restroom: one stall, one sink, a mirror that doesn't, and graffiti that's about you
  {
    const RW = LOO.x1 - LOO.x0;
    const RD = LOO.z1 - LOO.z0;
    const rcx = (LOO.x0 + LOO.x1) / 2;
    const rcz = (LOO.z0 + LOO.z1) / 2;
    // small square floor tile, grey grout
    const floorTex = canvasTexture(16, 16, (g) => {
      px(g, '#9a9a94', 0, 0, 16, 16);
      for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) px(g, rnd() > 0.85 ? '#d8d6cc' : '#e8e6dc', i * 4, k * 4, 3, 3);
    });
    plane(RW, RD, lam(0xffffff, { map: repeatOf(floorTex, RW / 0.4, RD / 0.4) }), rcx, 0.001, rcz).rotation.x = -Math.PI / 2;
    plane(RW, RD, lam(0xffffff, { map: ceilingTexture(RW, RD) }), rcx, H, rcz).rotation.x = Math.PI / 2;
    // walls: block above, glazed mint tile below (1.2 m), the 90s colour every restroom got
    const tileTex = canvasTexture(16, 16, (g) => {
      px(g, '#e8f0ec', 0, 0, 16, 16);
      for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) px(g, rnd() > 0.9 ? '#8fc7b6' : '#9fd3c2', i * 8, k * 8, 7, 7);
    });
    const TILE = 1.2;
    const looWall = (len: number, x: number, z: number, ry: number) => {
      plane(len, H, wallM(len, H), x, H / 2, z, ry);
      const n = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)).multiplyScalar(0.006);
      plane(len, TILE, lam(0xffffff, { map: repeatOf(tileTex, len / 0.3, TILE / 0.3) }), x + n.x, TILE / 2, z + n.z, ry);
      box(len, 0.03, 0.03, lam(0x6fb3a0), x + n.x * 3.5, TILE, z + n.z * 3.5, ry); // bullnose cap (clear of the wall's far side)
    };
    looWall(RW, rcx, LOO.z1, Math.PI); // sink wall
    looWall(RW, rcx, LOO.z0, 0); // back wall, behind the stall
    looWall(RD, LOO.x1, rcz, -Math.PI / 2); // far wall
    // the hall side, open at the door
    const hs = (z0: number, z1: number) => looWall(z0 - z1, LOO.x0 + 0.02, (z0 + z1) / 2, Math.PI / 2);
    hs(LOO.z1, LOO.door1);
    hs(LOO.door0, LOO.z0);
    plane(looW, H - DOOR.top, wallM(looW, H - DOOR.top), LOO.x0 + 0.02, (H + DOOR.top) / 2, (LOO.door0 + LOO.door1) / 2, Math.PI / 2);

    // sink on the right as you come in, with Sam's sink model; the mirror over it
    const sinkStand = new THREE.Group();
    box(0.56, 0.16, 0.42, lam(0xeeeeea), 0, 0.46, 0, 0, sinkStand);
    prop('sink', 1.75, 0.32, LOO.z1 - 0.21, 0.58, 0.54, 0.4, Math.PI, sinkStand);
    block(1.75, LOO.z1 - 0.21, 0.6, 0.42);
    // the mirror: reflections are off (for performance)
    box(0.62, 0.82, 0.03, lam(0x9aa0a6), 1.75, 1.55, LOO.z1 - 0.02);
    const mirror = plane(0.56, 0.76, new THREE.MeshBasicMaterial({ color: 0x5e6f76 }), 1.75, 1.55, LOO.z1 - 0.037, Math.PI);
    const sticky = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 0.14),
      new THREE.MeshLambertMaterial({
        map: canvasTexture(40, 36, (g, w, h) => {
          px(g, '#ffd866', 0, 0, w, h);
          g.fillStyle = '#1b1c22';
          g.font = 'bold 6px monospace';
          ['REFLECTIONS', 'DISABLED FOR', 'PERFORMANCE.', '  -MGMT'].forEach((l, i) => g.fillText(l, 2, 8 + i * 7));
        }),
      }),
    );
    sticky.position.set(1.95, 1.3, LOO.z1 - 0.041);
    sticky.rotation.set(0, Math.PI, 0.08);
    scene.add(sticky);
    click(mirror, note('Mirror', "(intercom) Mirror's been like that since the last patch.", "(intercom) Trust me, you look fine. Probably."));
    // the cleaning log, on its clipboard by the door: Clean Score, as the restroom checklist
    {
      const log = cleanLog(inventory, opts.stats?.clean ?? null);
      const paper = canvasTexture(96, 128, (g, w, h) => {
        px(g, '#f2eedd', 0, 0, w, h);
        g.fillStyle = '#c2321e';
        g.font = 'bold 7px monospace';
        g.fillText('RESTROOM CLEANING LOG', 5, 11);
        g.fillStyle = '#6a6878';
        g.font = '6px monospace';
        g.fillText('CHECK          SCORE  BY', 5, 22);
        log.rows.forEach((r, i) => {
          const yy = 34 + i * 13;
          px(g, '#b8b4a6', 4, yy + 3, w - 8, 1);
          g.fillStyle = '#1b1c22';
          g.font = 'bold 6px monospace';
          g.fillText(r.label, 5, yy);
          g.fillStyle = '#1f2a7a';
          g.font = 'bold 8px monospace';
          g.fillText(`${r.score}/${r.max}`, 56, yy);
          g.fillText(r.label === 'CONVERSION' ? 'B?' : 'B', 84, yy);
        });
        g.save();
        g.translate(10, 104);
        g.rotate(-0.08);
        g.strokeStyle = '#3a7a3a';
        g.lineWidth = 2;
        g.strokeRect(0, -9, 82, 13);
        g.fillStyle = '#3a7a3a';
        g.font = 'bold 7px monospace';
        g.fillText(log.tier, 4, 1);
        g.restore();
        g.fillStyle = '#6a6878';
        g.font = '6px monospace';
        g.fillText(`CLEAN SCORE ${log.total}${log.real ? '' : ' (EST.)'}`, 5, 122);
      });
      const cb = new THREE.Group();
      const cbStand = new THREE.Group();
      // built from its base up, like every prop (the prop sits 0.17 down so the board centres on the group)
      box(0.25, 0.34, 0.012, lam(0x8a6a42), 0, 0.17, 0, 0, cbStand);
      box(0.1, 0.03, 0.02, lam(0xb9bfc7), 0, 0.335, 0.006, 0, cbStand);
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.29), lam(0xffffff, { map: paper }));
      sheet.position.set(0, -0.015, 0.014); // just proud of the board, Sam's or the stand-in
      cb.add(sheet);
      cb.position.set(LOO.x0 + 0.03, 1.45, LOO.z1 - 0.32);
      cb.rotation.y = Math.PI / 2;
      scene.add(cb);
      prop('clipboard', 0, -0.17, 0, 0.25, 0.34, 0.02, 0, cbStand, cb);
      // click it and you lean in to read it, square on (any step backs you out)
      cb.updateWorldMatrix(true, false);
      const cbRead = { eye: cb.localToWorld(new THREE.Vector3(0, 0.0, 0.42)), look: cb.localToWorld(new THREE.Vector3(0, -0.015, 0)) };
      click(cb, {
        kind: 'note',
        label: 'Cleaning log',
        lines: [`(intercom) Lowest box: ${[...log.rows].sort((x, y) => x.score / x.max - y.score / y.max)[0].label.toLowerCase()}. Bob initialed it anyway.`],
        act: () => {
          stageApi.inspecting = cbRead;
        },
      });
    }

    // paper towels next to it
    prop('papertowel', 2.35, 1.1, LOO.z1 - 0.1, 0.32, 0.27, 0.2, Math.PI, box(0.3, 0.3, 0.18, lam(0xd8d2c0), 0, 0.15, 0));
    // a little bin under the towels
    const can = add(new THREE.CylinderGeometry(0.16, 0.14, 0.42, 10), lam(0x8a8f96), 2.35, 0.21, LOO.z1 - 0.22);
    void can;
    block(2.35, LOO.z1 - 0.22, 0.34, 0.34);

    // the stall, in the back corner: partitions up off the floor, the door hanging open
    const stall = { x0: LOO.x1 - 1.15, x1: LOO.x1, z0: LOO.z0, z1: -7.35 };
    const partM = lam(0xc8b48a);
    const sw = stall.x1 - stall.x0;
    const sd = stall.z1 - stall.z0;
    box(sw, 1.75, 0.03, partM, (stall.x0 + stall.x1) / 2, 0.3 + 1.75 / 2, stall.z1); // side panel
    box(0.03, 1.75, 0.5, partM, stall.x0, 0.3 + 1.75 / 2, stall.z0 + 0.25); // pilaster
    box(0.04, 1.95, 0.04, lam(0x9a9ca4), stall.x0, 1.95 / 2, stall.z1); // corner post
    const stallDoor = new THREE.Group();
    stallDoor.position.set(stall.x0, 0, stall.z1 - 0.02);
    stallDoor.rotation.y = 1.9; // hanging open, out into the room
    scene.add(stallDoor);
    box(0.03, 1.7, sd - 0.55, partM, 0, 0.3 + 0.85, -(sd - 0.55) / 2, 0, stallDoor);
    obstacles.push([stall.x0 - 0.03, stall.x1, stall.z1 - 0.03, stall.z1 + 0.03]);
    obstacles.push([stall.x0 - 0.03, stall.x0 + 0.03, stall.z0, stall.z0 + 0.5]);
    obstacles.push([stall.x0 - 0.78, stall.x0 + 0.02, stall.z1 - 0.05, stall.z1 + 0.3]); // the open door
    // the toilet against the far wall, the roll holder beside it
    prop('toilet', LOO.x1 - 0.38, 0, (stall.z0 + 0.5 + stall.z1) / 2 - 0.05, 0.42, 0.76, 0.74, -Math.PI / 2, box(0.42, 0.76, 0.6, lam(0xeeeeea), 0, 0.38, 0));
    block(LOO.x1 - 0.38, (stall.z0 + 0.5 + stall.z1) / 2 - 0.05, 0.74, 0.46);
    prop('seatcover', LOO.x1 - 0.045, 1.05, (stall.z0 + 0.5 + stall.z1) / 2 - 0.05, 0.38, 0.38, 0.08, -Math.PI / 2, box(0.38, 0.36, 0.06, lam(0xeeeeea), 0, 0.18, 0));
    prop('tpholder', LOO.x1 - 0.42, 0.62, stall.z0 + 0.09, 0.42, 0.36, 0.14, 0, box(0.4, 0.34, 0.12, lam(0x8a8f96), 0, 0.17, 0));
    // graffiti on the inside of the side panel: your stats in four colours of marker
    const top = [...inventory.shelved].filter((i) => !i.extra).sort((a, b) => b.playtimeMinutes - a.playtimeMinutes)[0];
    const dustiest = inventory.total ? dustGrade(inventory).dustiest[0] : undefined;
    const tags: Array<[string, string, number, number, number]> = [
      ['B WAS HERE', '#1b1c22', 10, 16, -0.08],
      [`${sealedCount} SEALED. 0 REGRETS`, '#c2321e', 22, 36, 0.04],
      ...(top ? ([[`${top.title.toUpperCase().slice(0, 16)} ${Math.round(top.playtimeMinutes / 60)}H 4EVA`, '#2b3e7a', 8, 58, -0.03]] as Array<[string, string, number, number, number]>) : []),
      [`DUST GRADE: ${grade}`, '#3a7a3a', 40, 80, 0.06],
      ...(dustiest ? ([[`${dustiest.title.split(':')[0].toUpperCase().slice(0, 14)} MISSES U`, '#7a3a6a', 14, 100, -0.05]] as Array<[string, string, number, number, number]>) : []),
      ['who reads this', '#1b1c22', 70, 118, 0.1],
      ['SAM + YOGURT', '#c2321e', 18, 136, -0.06],
    ];
    const graffiti = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 1.2),
      new THREE.MeshLambertMaterial({
        transparent: true,
        alphaTest: 0.3,
        map: canvasTexture(150, 170, (g) => {
          g.clearRect(0, 0, 150, 170);
          tags.forEach(([text, col, x, y, rot]) => {
            g.save();
            g.translate(x, y);
            g.rotate(rot);
            g.fillStyle = col;
            g.font = 'bold 9px monospace';
            g.fillText(text, 0, 0);
            g.restore();
          });
          g.strokeStyle = '#1b1c22';
          g.strokeRect(100, 140, 14, 14);
          g.beginPath();
          g.moveTo(100, 140);
          g.lineTo(114, 154);
          g.stroke();
        }),
      }),
    );
    graffiti.position.set((stall.x0 + stall.x1) / 2, 1.2, stall.z1 - 0.02);
    graffiti.rotation.y = Math.PI;
    scene.add(graffiti);
    click(graffiti, note('Stall graffiti', "(intercom) Don't read the stall.", "(intercom) It's mostly about you."));
  }

  // ---- the break room: Sam's counter, table, chairs, vending machine and appliances; a fridge built
  // here (its door is all stickies), Employee of the Month (your most played) and the schedule board
  // (your real recent play dates)
  {
    const RW = BREAK.x1 - BREAK.x0;
    const RD = BREAK.z1 - BREAK.z0;
    const rcx = (BREAK.x0 + BREAK.x1) / 2;
    const rcz = (BREAK.z0 + BREAK.z1) / 2;
    plane(RW, RD, lam(0xffffff, { map: repeatOf(vctTex, RW / 0.6, RD / 0.6) }), rcx, 0.001, rcz).rotation.x = -Math.PI / 2;
    plane(RW, RD, lam(0xffffff, { map: ceilingTexture(RW, RD) }), rcx, H, rcz).rotation.x = Math.PI / 2;
    // painted block in a tired sage, a darker band below a chair rail
    const sage = (len: number, hh: number) => lam(0xc6d4c8, { map: repeatOf(blockTex, len / 0.8, hh / 0.4) });
    const bandM = lam(0x7f978a);
    const railM = lam(0x5d6f64);
    const bw = (len: number, x: number, z: number, ry: number) => {
      plane(len, H, sage(len, H), x, H / 2, z, ry);
      const n = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
      plane(len, 0.95, bandM, x + n.x * 0.004, 0.475, z + n.z * 0.004, ry);
      box(len, 0.05, 0.025, railM, x + n.x * 0.015, 0.96, z + n.z * 0.015, ry);
      box(len, 0.1, 0.02, baseM, x + n.x * 0.012, 0.05, z + n.z * 0.012, ry);
    };
    bw(RW, rcx, BREAK.z0, 0); // counter wall
    bw(RW, rcx, BREAK.z1, Math.PI); // Employee of the Month, the schedule
    bw(RD, BREAK.x1, rcz, -Math.PI / 2); // vending machine
    // 2 cm off the hall wall, so what's mounted on the hall side can't show through
    const hs = (z0: number, z1: number) => bw(z0 - z1, BREAK.x0 + 0.02, (z0 + z1) / 2, Math.PI / 2);
    hs(BREAK.z1, BREAK.door1);
    hs(BREAK.door0, BREAK.z0);
    const bdw = BREAK.door1 - BREAK.door0;
    plane(bdw, H - DOOR.top, sage(bdw, H - DOOR.top), BREAK.x0 + 0.02, (H + DOOR.top) / 2, (BREAK.door0 + BREAK.door1) / 2, Math.PI / 2);

    // the counter along the back wall (Sam's, with its sink), and what's on it
    const TOP = 0.86; // counter-top height: the top sits at 0.69 of the model, faucet above
    const ccz = BREAK.z0 + 0.33;
    const CX = 3.36; // counter centre; its sink is at the right-hand end (clear of the fridge)
    prop('counter-break', CX, 0, ccz, 2.0, TOP / 0.69, 0.66, 0, box(2.0, TOP, 0.62, lam(0xb8b4aa), 0, TOP / 2, 0));
    block(CX, ccz, 2.0, 0.66);
    const onTop = (name: string, x: number, w: number, h: number, d: number, ry: number, line: [string, string] | null, standColor = 0xdddad0) => {
      const g = prop(name, x, TOP, ccz + 0.04, w, h, d, ry, box(w * 0.9, h, d * 0.9, lam(standColor), 0, h / 2, 0));
      if (line) click(g, note(line[0], line[1]));
      return g;
    };
    onTop('toaster', CX - 0.82, 0.3, 0.2, 0.19, Math.PI / 2, ['Toaster', "(intercom) That's Bob's toaster. Don't ask what he toasts."]);
    onTop('microwave', CX - 0.38, 0.5, 0.27, 0.34, 0, ['Microwave', '(intercom) Someone microwaved fish in there once. It remembers.']);
    onTop('coffeemaker', CX + 0.08, 0.28, 0.35, 0.26, 0, ['Coffee maker', "(intercom) It's been on since we opened. Don't touch it."], 0x2a2a2a);
    onTop('mug1', CX + 0.3, 0.135, 0.1, 0.1, -0.5, null, 0x2a2a2a);

    // the fridge: built here (Sam's models are static, and it's never opening anyway)
    // Sam's fridge (it came untextured, so it's painted appliance off-white here), never opening
    // 30% bigger than it came: a proper break-room fridge
    const FW = 0.72 * 1.3;
    const FH = 1.5 * 1.3;
    const FD = 0.7 * 1.3;
    const fx = BREAK.x1 - FW / 2 - 0.02;
    const fz = BREAK.z0 + FD / 2 + 0.02;
    const fridgeStand = new THREE.Group();
    box(FW, FH, FD, lam(0xe9e6dc), 0, FH / 2, 0, 0, fridgeStand);
    const fridge = prop('fridge', fx, 0, fz, FW, FH, FD, 0, fridgeStand, scene, false, 0xf4f0e2);
    block(fx, fz, FW + 0.02, FD + 0.02);
    const oldestSealed = [...inventory.shelved]
      .filter((i) => !i.played && !i.extra && i.releaseDate)
      .sort((a, b) => (a.releaseDate! < b.releaseDate! ? -1 : 1))[0];
    const recent = [...inventory.shelved].filter((i) => i.lastPlayed && !i.extra).sort((a, b) => (a.lastPlayed! < b.lastPlayed! ? 1 : -1));
    const stickyTex = canvasTexture(70, 160, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const st = (x: number, y: number, bg: string, lines: string[], rot: number) => {
        g.save();
        g.translate(x + 15, y + 13);
        g.rotate(rot);
        px(g, 'rgba(0,0,0,.25)', -14, -12, 30, 26);
        px(g, bg, -15, -13, 30, 26);
        g.fillStyle = '#1b1c22';
        g.font = 'bold 4px monospace';
        lines.forEach((l, i) => g.fillText(l, -13, -6 + i * 5));
        g.restore();
      };
      st(4, 6, '#ef5dff', ['DO NOT EAT', 'MY YOGURT.', '-SAM'], -0.06);
      st(36, 10, '#f2eedd', ['define', '"your"', '-B'], 0.08);
      st(6, 70, '#ffd866', oldestSealed ? ['STILL IN THE', 'WRAP SINCE', oldestSealed.releaseDate!.slice(0, 4) + ':', oldestSealed.title.split(':')[0].toUpperCase().slice(0, 11)] : ['NOTHING', 'SEALED.', 'WEIRD.'], 0.05);
      st(38, 78, '#a3f7bf', recent[0] ? ['LAST PLAYED', recent[0].title.split(':')[0].toUpperCase().slice(0, 11), shortDate(recent[0].lastPlayed!)] : ['NOBODY', 'PLAYS', 'ANYTHING'], -0.07);
      st(20, 120, '#f2eedd', ['LABEL YOUR', 'FOOD.', '-MGMT'], 0.03);
    });
    const stickies = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 1.28), new THREE.MeshLambertMaterial({ map: stickyTex, transparent: true, alphaTest: 0.3 }));
    stickies.position.set(0.02, FH / 2 + 0.02, FD / 2 + 0.008);
    fridge.add(stickies);
    click(fridge, note('Fridge', "(intercom) Don't open the fridge.", "(intercom) It's been unplugged since 2019. Bob files things in it."));

    // height marks on the wall by the door, like a kid growing up: one marker line per played game,
    // height by hours (square root, so the short ones don't all sit on the floor); the top few named.
    {
      const marks = heightMarks(inventory);
      const MH = 1.9;
      const MW = 0.85;
      const tex = canvasTexture(170, 380, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        const y = (at: number) => h - 8 - at * (h - 44);
        g.strokeStyle = '#1b1c22';
        let lastLabel = -99;
        marks.forEach((m) => {
          g.globalAlpha = m.named ? 1 : 0.7;
          g.lineWidth = m.named ? 3 : 2;
          const yy = Math.round(y(m.at)) + 0.5;
          g.beginPath();
          g.moveTo(2, yy);
          g.lineTo(m.named ? 26 : 10 + (m.item.appId % 9), yy);
          g.stroke();
          if (m.named) {
            // keep the names apart: a crowded one drops below the last
            const ly = Math.max(yy + 4, lastLabel + 11);
            lastLabel = ly;
            g.fillStyle = '#1f2a7a';
            g.font = 'bold 10px monospace';
            g.fillText(m.label, 29, ly);
          }
        });
        g.globalAlpha = 1;
        // Bob's, at the very top. It isn't a game.
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(2, 14.5);
        g.lineTo(30, 14.5);
        g.stroke();
        g.fillStyle = '#c2321e';
        g.font = 'bold 10px monospace';
        g.fillText('BOB', 33, 18);
      });
      const hm = plane(MW, MH, new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.3 }), BREAK.x0 + 0.03, MH / 2 + 0.02, BREAK.door1 + 0.1 + MW / 2, Math.PI / 2);
      const top = marks[0];
      click(
        hm,
        note(
          'Height marks',
          top ? `(intercom) ${top.item.title}: ${Math.round(top.hours)} hours. Tallest one on the wall.` : '(intercom) No marks. You never grew.',
          marks.length ? `(intercom) ${marks.filter((m) => m.hours < 1).length} of these are under an hour. They're the ones on the floor.` : "(intercom) Play something and we'll measure you.",
          "(intercom) The one at the top is Bob's. He measured himself. It's not a game.",
        ),
      );
    }

    // trash can by the counter
    prop('trashcan', 2.05, 0, BREAK.z0 + 0.3, 0.44, 0.7, 0.37, 0, box(0.42, 0.68, 0.36, lam(0xb8b0a0), 0, 0.34, 0));
    block(2.05, BREAK.z0 + 0.3, 0.46, 0.4);

    // the vending machine against the far wall
    // placed at its own proportions (never stretched), a touch taller than Bob; the PS1 vertex snap and
    // dither are turned down on it, since its big flat dark sides dented and checkered under them
    const vend = new THREE.Group();
    vend.position.set(BREAK.x1 - 0.41, 0, -2.4);
    scene.add(vend);
    const vendStand = box(1.42, 2.0, 0.78, lam(0x3a3f48), 0, 1.0, 0, 0, vend);
    void loadProp(`${import.meta.env.BASE_URL}models/props/vending.glb`, { place: { at: [0, 0], height: 2.0, rotateY: -Math.PI / 2 }, dither: false, snapRes: 640 }).then((m) => {
      if (!m || !alive) return;
      vendStand.visible = false;
      vend.add(m);
    });
    block(BREAK.x1 - 0.41, -2.4, 0.82, 1.46);
    click(vend, note('Vending machine', '(intercom) It only takes exact change.', '(intercom) Nobody has had exact change since 2004.'));

    // the water cooler, moved back here off the sales floor: front corner by Employee of the Month, facing
    // into the room, at its own proportions (0.372 x 0.285 per metre of height)
    const WC = { h: 1.25, x: BREAK.x1 - 0.27, z: BREAK.z1 - 0.21 };
    const cooler = prop('watercooler', WC.x, 0, WC.z, WC.h * 0.372, WC.h, WC.h * 0.285, Math.PI, box(0.44, WC.h, 0.34, lam(0xdcd8cc), 0, WC.h / 2, 0));
    block(WC.x, WC.z, 0.5, 0.4);
    click(cooler, note('Water cooler', '(intercom) It got moved back here. The gossip followed.', "(intercom) Nobody's changed the jug. Nobody admits to drinking from it."));

    // the table, three chairs (one left pulled out), fruit nobody eats, a mug nobody washed
    const tx = 3.1;
    const tz = -2.35;
    prop('table-break', tx, 0, tz, 0.9, 0.74, 0.9, 0, add(new THREE.CylinderGeometry(0.45, 0.45, 0.03, 16), lam(0xf2f2ee), 0, 0.73, 0));
    block(tx, tz, 0.8, 0.8);
    (
      [
        [tx, tz + 0.68, 0],
        [tx - 0.68, tz, 0],
        [tx + 0.62, tz - 0.42, 0.45],
      ] as Array<[number, number, number]>
    ).forEach(([cx, cz, off]) => {
      const ry = Math.atan2(tx - cx, tz - cz) + off;
      prop('chair', cx, 0, cz, 0.48, 0.85, 0.6, ry, box(0.44, 0.46, 0.44, lam(0xc8a46a), 0, 0.23, 0));
      block(cx, cz, 0.42, 0.42);
    });
    prop('mug2', tx - 0.28, 0.745, tz + 0.22, 0.126, 0.1, 0.087, 2.2);

    // the Unplayed Pizza, delivered: slices are sealed games by genre (aisle colours), the played
    // part of each genre already eaten down to crumbs. Sam's box: a flat box whose lid sits on its
    // own hinge node (LidHinge, at the back edge), swung open here so it stands behind the slices.
    {
      const PB = 0.44;
      const PBH = PB * (0.0485 / 0.4); // the model's own height for its width: scaled evenly, never stretched
      const LID_OPEN = -1.85; // leaning back past upright, once you've opened it
      const top = 0.745;
      const pz = new THREE.Group();
      pz.position.set(tx + 0.02, top, tz - 0.02);
      pz.rotation.y = -Math.PI / 2; // lid hinged at the far side, from the doorway
      scene.add(pz);
      const card = lam(0xc9a46a);
      const boxStand = new THREE.Group();
      box(PB, 0.004, PB, card, 0, 0.002, 0, 0, boxStand);
      [[0, -PB / 2], [0, PB / 2]].forEach(([x, z]) => box(PB, 0.045, 0.01, card, x, 0.0225, z, 0, boxStand));
      [[-PB / 2, 0], [PB / 2, 0]].forEach(([x, z]) => box(0.01, 0.045, PB, card, x, 0.0225, z, 0, boxStand));
      // the stand-in's lid, shut until you open it
      const lid = new THREE.Group();
      lid.position.set(0, 0.045, -PB / 2);
      boxStand.add(lid);
      pizza.hinges.push(lid);
      box(PB, 0.01, PB, lam(0xd8b67a), 0, 0, PB / 2, 0, lid);
      const slip = new THREE.Mesh(
        new THREE.PlaneGeometry(0.2, 0.1),
        lam(0xffffff, {
          map: canvasTexture(80, 40, (g, w, h) => {
            px(g, '#ffd866', 0, 0, w, h);
            g.fillStyle = '#1b1c22';
            g.font = 'bold 10px monospace';
            g.fillText("BOB'S.", 6, 15);
            g.fillText('DO NOT EAT.', 6, 30);
          }),
        }),
      );
      slip.position.set(0.08, -0.007, PB * 0.7);
      slip.rotation.set(Math.PI / 2, 0, 0.1);
      lid.add(slip);
      prop('pizzabox', 0, 0, 0, PB, PBH, PB, 0, boxStand, pz, false, undefined, (m) => {
        const hinge = m.getObjectByName('LidHinge');
        if (!hinge) return;
        pizza.hinges.push(hinge);
        hinge.rotation.x = LID_OPEN * ease(pizza.t);
        // Bob's slip moves onto the real lid's underside (the hinge works in the model's 0.4 m units)
        const k = 0.4 / PB;
        slip.position.set(0.08 * k, -0.004, 0.28);
        slip.scale.setScalar(k);
        hinge.add(slip);
      });
      const R0 = 0.185;
      pizza.box = pz;
      pizza.glow = new THREE.PointLight(0xffe2b0, 0, 0.9, 1.6);
      pizza.glow.position.set(0, 0.42, 0);
      pz.add(pizza.glow);
      pizza.radius = R0;
      pizza.lidOpen = LID_OPEN;
      add(new THREE.CylinderGeometry(R0, R0, 0.016, 28), lam(0xd9a54e), 0, 0.012, 0, 0, pz); // crust, on the box floor
      let a = 0;
      pizzaSlices(inventory).forEach((sl) => {
        // a point inside the slice for the pie view's label to point at
        const mid = a + sl.arc / 2;
        pizza.mids.push(new THREE.Vector3(Math.cos(mid) * R0 * 0.62, 0.024, -Math.sin(mid) * R0 * 0.62));
        const sealedArc = sl.arc * (sl.sealed / Math.max(1, sl.sealed + sl.played));
        if (sealedArc > 0.01) {
          const slice = new THREE.Mesh(new THREE.CircleGeometry(R0 - 0.018, 12, a, sealedArc), lam(sl.color));
          slice.rotation.x = -Math.PI / 2;
          slice.position.y = 0.022;
          pz.add(slice);
          // the cut between slices
          const cut = new THREE.Mesh(new THREE.PlaneGeometry(R0 - 0.02, 0.004), lam(0x8a5a2a));
          cut.rotation.set(-Math.PI / 2, 0, a);
          cut.position.set(Math.cos(a) * (R0 / 2), 0.023, -Math.sin(a) * (R0 / 2));
          pz.add(cut);
          click(slice, note(`${sl.genre} slice`, ...pizzaSliceLines(sl)));
        }
        // the eaten part: crumbs
        const eaten = sl.arc - sealedArc;
        for (let i = 0; i < Math.round(eaten * 14); i++) {
          const t = a + sealedArc + rnd() * eaten;
          const r = 0.03 + rnd() * (R0 - 0.06);
          box(0.008, 0.006, 0.008, lam(0xa07a3a), Math.cos(t) * r, 0.024, -Math.sin(t) * r, rnd() * 3, pz);
        }
        a += sl.arc;
      });
      click(pz, { kind: 'pizza' });
    }
    block(tx, tz, 0.8, 0.8);

    // Employee of the Month: your most-played game, framed. Click it to pick the game up.
    const best = [...inventory.shelved].filter((i) => !i.extra).sort((a, b) => b.playtimeMinutes - a.playtimeMinutes)[0];
    const eotm = new THREE.Group();
    eotm.position.set(4.3, 1.5, BREAK.z1 - 0.02);
    eotm.rotation.y = Math.PI;
    scene.add(eotm);
    box(0.5, 0.66, 0.03, lam(0xc9a24a), 0, 0, 0, 0, eotm);
    const eotmTex = canvasTexture(50, 66, (g, w, h) => {
      px(g, '#3a2e1c', 0, 0, w, h);
      g.fillStyle = '#ffd866';
      g.font = 'bold 5px monospace';
      g.textAlign = 'center';
      g.fillText('EMPLOYEE OF', w / 2, 7);
      g.fillText('THE MONTH', w / 2, 13);
      g.fillStyle = '#f2eedd';
      g.font = 'bold 5px monospace';
      g.fillText(best ? best.title.split(':')[0].toUpperCase().slice(0, 14) : 'NOBODY', w / 2, 56);
      g.fillStyle = '#ffd866';
      g.fillText(best ? `${Math.round(best.playtimeMinutes / 60)} HOURS` : 'VACANT', w / 2, 62);
    });
    const eotmFace = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.6), lam(0xffffff, { map: eotmTex }));
    eotmFace.position.z = 0.016;
    eotm.add(eotmFace);
    if (best) {
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.34), lam(0xffffff, { map: coverTexture(best, colorFor(best.genre), 40, 60) }));
      pic.position.set(0, 0.03, 0.018);
      eotm.add(pic);
      click(eotm, { kind: 'item', item: best });
    }

    // the schedule board: who played what, your last five play dates
    const board = new THREE.Group();
    board.position.set(2.5, 1.45, BREAK.z1 - 0.02);
    board.rotation.y = Math.PI;
    scene.add(board);
    box(1.2, 0.8, 0.025, lam(0xa9a9a9), 0, 0, 0, 0, board);
    const boardTex = canvasTexture(150, 100, (g, w, h) => {
      px(g, '#f4f4ee', 0, 0, w, h);
      g.fillStyle = '#c2321e';
      g.font = 'bold 9px monospace';
      g.fillText('SCHEDULE', 6, 13);
      g.fillStyle = '#22304f';
      g.font = '6px monospace';
      g.fillText('(WHO PLAYED WHAT)', 62, 13);
      g.font = 'bold 7px monospace';
      const rows = recent.slice(0, 5);
      if (!rows.length) g.fillText('NOBODY. EVER.', 6, 32);
      rows.forEach((it, i) => g.fillText(`${shortDate(it.lastPlayed!)}  ${it.title.split(':')[0].toUpperCase().slice(0, 22)}`, 6, 28 + i * 12));
      g.fillStyle = '#8a8f86';
      g.fillText('...', 6, 28 + rows.length * 12);
      px(g, '#c2321e', 120, 88, 14, 3); // a marker in the tray
    });
    const boardFace = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.72), lam(0xffffff, { map: boardTex }));
    boardFace.position.z = 0.014;
    board.add(boardFace);
    click(
      board,
      note(
        'Schedule',
        recent[0] ? `(intercom) Last shift: ${recent[0].title}, ${shortDate(recent[0].lastPlayed!).slice(0, 3)} ${Number(shortDate(recent[0].lastPlayed!).slice(3))}.` : '(intercom) The schedule is blank. Like your calendar.',
        "(intercom) That's the whole staff schedule. It's just you.",
      ),
    );
  }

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
  zone([LOO.x0, LOO.x1, LOO.z0, LOO.z1], [[(LOO.x0 + LOO.x1) / 2, -7.0]], 4.5, [1.25, -6.0]);
  zone([BREAK.x0, BREAK.x1, BREAK.z0, BREAK.z1], [
    [2.4, -2.9],
    [4.3, -2.9],
  ], 5, [1.3, -3.0]);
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

  const rooms: Rect[] = [
    [-hw, hw, -L, 0],
    [STOCK.x0, STOCK.x1, STOCK.z0, STOCK.z1],
    [LOO.x0, LOO.x1, LOO.z0, LOO.z1],
    [BREAK.x0, BREAK.x1, BREAK.z0, BREAK.z1],
  ];
  let clockTick = 0;

  const stageApi: HallStage = {
    inspecting: null,
    scene,
    camera: new THREE.PerspectiveCamera(), // the backroom drives its own camera
    addBob(holder) {
      holder.position.set(HALL_BOB[0], 0, HALL_BOB[1]);
      holder.rotation.y = HALL_BOB[2];
      scene.add(holder);
      if (!clickables.some((c) => c.obj === holder)) clickables.push({ obj: holder, hit: { kind: 'bob' } });
    },
    openPizza() {
      pizza.target = 1;
    },
    pizzaPoints() {
      const box = pizza.box!;
      box.updateMatrixWorld(true);
      const centre = box.localToWorld(new THREE.Vector3(0, 0.024, 0));
      // looking down from over the doorway side, the lid at the top of the picture
      const back = box.localToWorld(new THREE.Vector3(0, 0, -1)).sub(box.getWorldPosition(new THREE.Vector3())).normalize();
      const eye = centre.clone().addScaledVector(back, -0.1);
      eye.y += 0.64;
      return { centre, radius: pizza.radius, eye, up: back, slices: pizza.mids.map((m) => box.localToWorld(m.clone())) };
    },
    blocked(x, z, r) {
      const within = ([a, b, c, d]: Rect, rx: number, rz: number) => x > a + rx && x < b - rx && z > c + rz && z < d - rz;
      const inside = rooms.some((rc) => within(rc, r, r)) || swings.some((sw) => sw.open > 0.6 && within(sw.strip, 0, r));
      if (!inside) return true;
      return obstacles.some(([a, b, c, d]) => x > a - r && x < b + r && z > c - r && z < d + r);
    },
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
      lastSeen = [x, z];
      if (blackout > 0) return; // the breaker's just been flipped: everything stays off a beat
      // the side doors swing in when you come up to one (and stay open)
      swings.forEach((sw) => {
        if (Math.hypot(x - sw.x, z - sw.z) < 1.1) sw.target = 1;
      });
      zones.forEach((zn) => {
        const [a, b, c, d] = zn.rect;
        if (x >= a - 0.3 && x <= b + 0.3 && z >= c - 0.3 && z <= d + 0.3) trigger(zn);
      });
    },
    update(dt) {
      if (pizza.t !== pizza.target) {
        pizza.t = Math.min(pizza.target, pizza.t + dt * (opts.reduce ? 10 : 1.8));
        const angle = pizza.lidOpen * ease(pizza.t);
        pizza.hinges.forEach((h) => (h.rotation.x = angle));
        if (pizza.glow) pizza.glow.intensity = 0.75 * ease(pizza.t);
      }
      swings.forEach((sw) => {
        if (sw.open === sw.target) return;
        sw.open = Math.min(sw.target, sw.open + dt * (opts.reduce ? 10 : 1.6));
        sw.hinge.rotation.y = sw.open * 1.45; // swings in, away from the hall
      });
      if (blackout > 0 && (blackout -= dt) <= 0 && lastSeen) this.sense(lastSeen[0], lastSeen[1]);
      if (talking > 0) {
        talking = Math.max(0, talking - dt);
        const on = talking > 0 && (opts.reduce || Math.floor(talking * 6) % 2 === 0);
        intercomLeds.forEach((m) => (m.material = on ? ledTalk : ledLit!));
      }
      if (pressT < 1) {
        pressT = Math.min(1, pressT + dt * (opts.reduce ? 10 : 3));
        // in and back out: the paddle hinges at its top edge, toward the wall
        if (paddle) paddle.rotation.x = Math.sin(pressT * Math.PI) * 0.3;
      }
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
      alive = false;
      disposeScene(scene);
    },
  };
  return stageApi;
}
