import * as THREE from 'three';
import { disposeScene, HI_RES_LAYER, type Stage } from '../engine/pixelRenderer';
import { cardRows, mirrorReflection, playBoard, playCard, punchRow } from './hallEggs';
import { loadProp } from '../engine/props';
import { tapWater, type TapSpec } from './tapWater';
import { assetUrl } from '../engine/assets';
import { canvasTexture, coverTexture, fittedLabelTexture, px } from '../engine/textures';
import { ceilingTexture, repeatOf, trofferTexture } from '../engine/surfaces';
import { sfx, type SoundLoop } from '../engine/sfx';
import { playClip } from '../engine/placeSound';
import { seeded } from '../lib/picker';
import { dustGrade } from '../lib/dustGrade';
import type { Inventory, StoreItem } from '../data/inventory';
import { cleanLog, dustJars, heightMarks, pizzaSlices, type LibraryStats } from '../lib/libraryStats';
import type { Readable, ReadableDraw } from '../engine/readable';
import { owed, wouldSay } from '../engine/chatter';
import { speak } from '../engine/speech';
import { blockWall, checkerFloor, concreteFloor, partsKit, roomShade } from './backOfHouse';
import { ceilingVent, drain, fridgeSide, handDryer, rollDoor, safetyBoard, stallDoorHardware, stallHardware, vanityLight, wallCupboards } from './backRooms';
import { BEACH_DEPTH, BEACH_LEN, beachCorner } from './beachCorner';
import { buildPizza, PIE_R, type Pizza } from './pizza';
import { coffeeMaker, doorSwing, fileAway, fridgeInside, toaster } from './breakCounter';
import { cloneSnack, loadSnackModels, SNACK_FILES } from './snackModels';

/**
 * Behind EMPLOYEES ONLY: a perfectly normal back of house. A hall, a stockroom on the left, the break
 * room and the restroom on the right (both shut for now), and the EMERGENCY EXIT at the end, which
 * opens onto the Backlog instead of the street.
 *
 * Nothing's lit when you come in. Motion-sensor lights flicker on, one stretch at a time, as you walk.
 * Every prop that can carry the player's library does: one sealed carton per ten unopened games, the
 * games you hid behind the cage, your time card punched on the days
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
  | { kind: 'note'; label: string; lines: string[]; act?: () => void; read?: Readable }
  | { kind: 'bob' }
  /** The pizza box on the break room table: open it and look down at it as a pie chart. */
  | { kind: 'pizza' }
  /** One of its slices (pizzaSlices order), once you're looking down at it. */
  | { kind: 'pizza-slice'; slice: number }
  | null;

export const HALL = { half: 0.9, len: 10, h: 2.6 };
export const STOCK = { x0: -6.4, x1: -HALL.half, z0: -6.6, z1: -0.6 };
/** The break room, off the right of the hall by the way in; click its door to open it. */
export const BREAK = { x0: HALL.half, x1: 5.3, z0: -5.25, z1: -0.6, door0: -4.05, door1: -3.15 };
/** The restroom, off the right of the hall; click its door to open it. */
export const LOO = { x0: HALL.half, x1: 4.4, z0: -8.7, z1: -5.4, door0: -7.45, door1: -6.55 };
/** The stockroom doorway: an opening in the hall's left wall. */
const DOOR = { z0: -2.95, z1: -1.75, top: 2.1 };
/** Just inside the door from the sales floor, facing down the hall (yaw 0 = facing -z). */
export const HALL_ENTRY = { x: 0, z: -0.7, yaw: 0 };
/** Back in through the emergency exit, from the Backlog: by the door, facing up the hall. */
export const HALL_FROM_EXIT = { x: 0, z: -9.2, yaw: Math.PI };
/** Where Bob spends his break: by the vending machine, on his phone (x, z, facing). */
/** Bob on his break: sitting at the table, in the chair on the near side, facing the pizza box (x, z, facing). */
export const HALL_BOB: [number, number, number] = [3.1, -2.35 + 0.68, Math.PI];
/** The jump bar's stops back here: just inside each doorway (so its lights catch you), facing in. */
export const HALL_STOPS = {
  hall: HALL_ENTRY,
  break: { x: BREAK.x0 + 0.6, z: (BREAK.door0 + BREAK.door1) / 2, yaw: Math.PI / 2 },
  restroom: { x: LOO.x0 + 0.6, z: (LOO.door0 + LOO.door1) / 2, yaw: Math.PI / 2 },
  stockroom: { x: STOCK.x1 - 0.6, z: (DOOR.z0 + DOOR.z1) / 2, yaw: -Math.PI / 2 },
};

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
  /** Pick a slice up: it lifts and drops back. False if it's already in the air. */
  liftSlice(slice: number): boolean;
  /** Raise the slice being pointed at a little (null: none). */
  pointSlice(slice: number | null): void;
  /**
   * The pie, for the overhead view: its center and rim radius, where to look down from, and a point
   * on each slice (in pizzaSlices order), all in world space.
   */
  pizzaPoints(): { center: THREE.Vector3; radius: number; eye: THREE.Vector3; up: THREE.Vector3; slices: THREE.Vector3[] };
  /** Something you clicked to read up close (the cleaning log): where to lean in to. Cleared when you step away. */
  inspecting: { eye: THREE.Vector3; look: THREE.Vector3 } | null;
  /** Turn off anything left running back here (taps, the microwave): you've gone through a door. */
  quiet(): void;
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
  // a visit to a member who keeps playtime private: no hours, no dates, and no saying nobody's played
  const secret = inventory.playtimeHidden;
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

  // ---- easter eggs: one-off animations (each runs until it returns false), and things left running (a tap,
  // the microwave) that get quieter the further you walk off and stop when you leave the back of house
  const anims: Array<(dt: number) => boolean> = [];
  const cleanups: Array<() => void> = [];
  type Running = { at: THREE.Vector3; snd: SoundLoop; off: () => void };
  const running = new Set<Running>();
  const quietAll = () => [...running].forEach((r) => r.off());
  /** A click that runs `act` and says whatever it hands back (often nothing: the egg speaks for itself). */
  const egg = (obj: THREE.Object3D, label: string, act: () => string[] | void) => {
    const hit = {
      kind: 'note' as const,
      label,
      lines: [] as string[],
      act: () => {
        hit.lines = act() || [];
        if (hit.lines.some((l) => l.startsWith('(intercom)'))) talking = Math.max(talking, 1.2 + 1.3 * hit.lines.length); // the LED blinks
      },
    };
    clickables.push({ obj, hit });
    return hit;
  };
  /** A tap on a sink model's group `g`: click it on, click it off. `only`: the part of it that's the sink, if it's more than that. */
  const tap = (g: THREE.Object3D, spec: TapSpec, label: string, lines: string[][], only: THREE.Object3D = g) => {
    const water = tapWater(spec, opts.reduce);
    g.add(water.group);
    let on: Running | null = null;
    let wet = false; // still running, or still draining
    let turns = 0;
    return egg(only, label, () => {
      sfx.tick(0.45); // the handle
      if (on) {
        on.off();
        sfx.drain();
        return;
      }
      const at = g.getWorldPosition(new THREE.Vector3());
      const snd = sfx.water();
      water.turn(true);
      const me: Running = {
        at,
        snd,
        off: () => {
          snd.stop();
          water.turn(false);
          running.delete(me);
          on = null;
        },
      };
      on = me;
      running.add(me);
      if (!wet) {
        wet = true;
        anims.push((dt) => (wet = water.step(dt)));
      }
      return lines[turns++ % lines.length];
    });
  };
  /** A sheet of paper (a towel, a square of toilet roll) dropping from `from` to the floor and staying there. */
  const sheetM = new THREE.MeshLambertMaterial({ color: 0xf4f1e6, side: THREE.DoubleSide });
  const sheetGeo = new THREE.PlaneGeometry(1, 1);
  const dropSheet = (from: THREE.Vector3, w: number, h: number) => {
    const s = new THREE.Mesh(sheetGeo, sheetM);
    s.scale.set(w, h, 1);
    s.position.copy(from);
    const spin = (rnd() - 0.5) * 2;
    const drift = new THREE.Vector3((rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3);
    scene.add(s);
    let t = 0;
    anims.push((dt) => {
      t += dt;
      s.position.y = Math.max(0.004, s.position.y - dt * (opts.reduce ? 4 : 0.9));
      if (s.position.y > 0.004) {
        // flutters down, then lies flat
        s.position.addScaledVector(drift, dt);
        s.rotation.set(Math.sin(t * 5) * 0.5, spin * t, Math.cos(t * 4) * 0.4);
        return true;
      }
      s.rotation.set(-Math.PI / 2, 0, spin);
      return false;
    });
  };
  // the break room's pizza box: its lid (the stand-in's and the model's) opens when you click it, and stays open
  const ease = (t: number) => t * t * (3 - 2 * t);
  const pizza = {
    t: 0,
    target: 0,
    lidOpen: -1.85,
    pie: null as Pizza | null,
    box: null as THREE.Object3D | null,
    hinges: [] as THREE.Object3D[],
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
      // a model that came without a texture: give this use its own color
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
  // the hall: cream over teal, a stripe in the store's pink to follow, and years of carts along the bottom
  const hallPaint = blockWall(HALL.h, { base: '#d9d2ba', band: '#4f8580', bandH: 1.0, stripe: '#d85ac8', scuffs: 16, stains: 1, seed: 11 });
  const hallM = (len: number, h = HALL.h) => lam(0xffffff, { map: hallPaint(len, h) });
  // the stockroom: nobody painted it
  const stockPaint = blockWall(HALL.h, { base: '#9c9890', scuffs: 10, stains: 4, seed: 23 });
  const stockM = (len: number, h = HALL.h) => lam(0xffffff, { map: stockPaint(len, h) });
  const baseM = lam(0x2a2c2e); // rubber cove base along every wall

  // ---- the hall
  const L = HALL.len;
  const H = HALL.h;
  const hw = HALL.half;
  plane(hw * 2, L, lam(0xffffff, { map: checkerFloor(hw * 2, L, { a: '#dcd4bc', b: '#6d8f8b', tile: 0.3, seed: 5, odd: '#c98a5a', wear: [[hw, 1.2, 1.1], [hw, 3, 1.2], [hw, 5, 1.2], [hw, 7, 1.2], [hw, 9, 1.1]] }) }), 0, 0, -L / 2).rotation.x = -Math.PI / 2;
  const hallCeil = plane(hw * 2, L, lam(0xffffff, { map: ceilingTexture(hw * 2, L) }), 0, H, -L / 2);
  hallCeil.rotation.x = Math.PI / 2;
  // right wall (time clock, break room), open at the restroom door
  const rightSeg = (z0: number, z1: number) => {
    const len = z0 - z1;
    plane(len, H, hallM(len, H), hw, H / 2, (z0 + z1) / 2, -Math.PI / 2);
    box(0.02, 0.1, len, baseM, hw - 0.01, 0.05, (z0 + z1) / 2);
  };
  rightSeg(0, BREAK.door1);
  rightSeg(BREAK.door0, LOO.door1);
  rightSeg(LOO.door0, -L);
  const looW = LOO.door1 - LOO.door0;
  [BREAK, LOO].forEach((r) => plane(r.door1 - r.door0, H - DOOR.top, hallM(r.door1 - r.door0, H - DOOR.top), hw, (H + DOOR.top) / 2, (r.door0 + r.door1) / 2, -Math.PI / 2));
  // left wall: open where the stockroom door is
  const leftSeg = (z0: number, z1: number) => {
    const len = z0 - z1;
    plane(len, H, hallM(len, H), -hw, H / 2, (z0 + z1) / 2, Math.PI / 2);
    box(0.02, 0.1, len, baseM, -hw + 0.01, 0.05, (z0 + z1) / 2);
  };
  leftSeg(0, DOOR.z1);
  leftSeg(DOOR.z0, -L);
  const doorW = DOOR.z1 - DOOR.z0;
  plane(doorW, H - DOOR.top, hallM(doorW, H - DOOR.top), -hw, (H + DOOR.top) / 2, (DOOR.z0 + DOOR.z1) / 2, Math.PI / 2);
  // end wall and the wall you came in through
  plane(hw * 2, H, hallM(hw * 2, H), 0, H / 2, -L, 0);
  plane(hw * 2, H, hallM(hw * 2, H), 0, H / 2, 0, Math.PI);

  // ---- the stockroom
  const SW = STOCK.x1 - STOCK.x0;
  const SD = STOCK.z1 - STOCK.z0;
  const scx = (STOCK.x0 + STOCK.x1) / 2;
  const scz = (STOCK.z0 + STOCK.z1) / 2;
  plane(SW, SD, lam(0xffffff, { map: concreteFloor(SW, SD, [[1.55, 2.6, 3.4, 5.0]]) }), scx, 0.001, scz).rotation.x = -Math.PI / 2;
  // no ceiling tiles in here: the deck, its joists, and what runs along them
  const deckTex = canvasTexture(16, 8, (g) => {
    px(g, '#4a4d52', 0, 0, 16, 8);
    px(g, '#5c6066', 0, 0, 6, 8);
    px(g, '#383a3f', 7, 0, 2, 8);
  });
  plane(SW, SD, lam(0xffffff, { map: repeatOf(deckTex, SW / 0.3, 1) }), scx, H, scz).rotation.x = Math.PI / 2;
  {
    const k = partsKit();
    for (let z = STOCK.z0 + 0.7; z < STOCK.z1; z += 1.1) {
      // an open-web joist: a bar top and bottom and a zigzag between
      k.box(SW, 0.025, 0.06, 0x6b4a40, scx, H - 0.02, z);
      k.box(SW, 0.025, 0.06, 0x6b4a40, scx, H - 0.17, z);
      for (let x = STOCK.x0 + 0.12, i = 0; x < STOCK.x1 - 0.1; x += 0.24, i++) k.put(new THREE.BoxGeometry(0.018, 0.27, 0.018), 0x7a564a, x + 0.12, H - 0.095, z, 0, 0, i % 2 ? 1.0 : -1.0);
    }
    // a duct down the side, its seams, and two registers
    k.put(new THREE.CylinderGeometry(0.17, 0.17, SD, 14, 1, true), 0xb4b8bf, STOCK.x0 + 1.0, H - 0.34, scz, Math.PI / 2);
    for (let z = STOCK.z0 + 0.5; z < STOCK.z1; z += 1) k.put(new THREE.TorusGeometry(0.173, 0.01, 5, 14), 0x8b8f97, STOCK.x0 + 1.0, H - 0.34, z);
    k.pipe([[STOCK.x1 - 0.12, H - 0.24, STOCK.z0], [STOCK.x1 - 0.12, H - 0.24, STOCK.z1]], 0.03, 0xb23a2c);
    scene.add(k.done({ side: THREE.DoubleSide }));
  }
  plane(SW, H, stockM(SW, H), scx, H / 2, STOCK.z0, 0);
  plane(SW, H, stockM(SW, H), scx, H / 2, STOCK.z1, Math.PI);
  plane(SD, H, stockM(SD, H), STOCK.x0, H / 2, scz, Math.PI / 2);
  // the stockroom side of the hall wall, open at the door
  const stockSeg = (z0: number, z1: number) => plane(z0 - z1, H, stockM(z0 - z1, H), STOCK.x1, H / 2, (z0 + z1) / 2, -Math.PI / 2);
  stockSeg(STOCK.z1, DOOR.z1);
  stockSeg(DOOR.z0, STOCK.z0);
  plane(doorW, H - DOOR.top, stockM(doorW, H - DOOR.top), STOCK.x1, (H + DOOR.top) / 2, (DOOR.z0 + DOOR.z1) / 2, -Math.PI / 2);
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
  // no STOCKROOM sign over the frame: the door says it (Sam)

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
  // the break room, restroom, and stockroom: doors that swing inward when you
  // click them (Sam: never by themselves) and shut on another click, on a hinge at the far edge, inside a hollow-metal frame that stays put
  type Swing = { hinge: THREE.Group; open: number; target: number; strip: Rect };
  const swings: Swing[] = [];
  /** Click to open, click to shut. SAM's line, if there is one, is only for the first time you open it. */
  const clickSwing = (obj: THREE.Object3D, sw: Swing, label: string, ...lines: string[]) => {
    egg(obj, label, () => {
      // not on your own toes: it stays open while you're standing in the doorway
      const [a, b, c, d] = sw.strip;
      if (sw.target && lastSeen && lastSeen[0] > a - 0.3 && lastSeen[0] < b + 0.3 && lastSeen[1] > c && lastSeen[1] < d) return;
      sw.target = sw.target ? 0 : 1;
      playClip('door', 0.8);
      const say = lines;
      lines = [];
      if (say.length) talking = Math.max(talking, 1.2 + 1.3 * say.length);
      return say;
    });
  };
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
    const sw: Swing = { hinge, open: 0, target: 0, strip: [hw - 0.3, hw + 0.3, z0, z1] };
    swings.push(sw);
    return { door, sw };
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
    const sw: Swing = { hinge, open: 0, target: 0, strip: [STOCK.x1 - 0.3, -hw + 0.3, DOOR.z0, DOOR.z1] };
    swings.push(sw);
    clickSwing(stockSlab, sw, 'Stockroom');
  }
  const { door: breakDoor, sw: breakSwing } = rightDoor(BREAK.door0, BREAK.door1);
  signOn(breakDoor, 'BREAK ROOM', 1.62);
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.14), new THREE.MeshLambertMaterial({ map: fittedLabelTexture('BACK IN 15', 64, 40, '#ffd866', '#1b1c22', 12) }));
  tag.position.set(-0.3, 1.18, 0.06);
  tag.rotation.z = 0.06;
  breakDoor.add(tag);
  clickSwing(breakDoor, breakSwing, 'Break room', '(intercom) It says back in 15.', "(intercom) It's said that since 2019.");
  const { door: loo, sw: looSwing } = rightDoor(LOO.door0, LOO.door1);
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
  clickSwing(loo, looSwing, 'Restroom', "(intercom) It's not out of order.", "(intercom) The sign's for Bob.");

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
  box(0.02, 0.025, 0.12, lam(0x2a2a2a), hw - 0.065, 1.29, -1.25); // the card slot, on the bottom edge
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
      rows.forEach((r, i) => {
        g.fillStyle = r.includes(':') ? '#c2321e' : '#4a3a8a'; // today's punches are in red
        g.fillText(r, w / 2, 16 + i * 7, w - 1);
      });
    });
  const rack = box(0.04, 0.4, 0.42, lam(0x8a8f96), hw - 0.02, 1.05, -1.25);
  const cards = [
    ['SAM', ['IN', 'IN', 'IN', 'IN', 'IN'], '#f2eedd'],
    ['BOB', ['?'], '#f2eedd'],
    ['YOU', secret ? ['PRIVATE'] : plays.length ? plays : ['-'], '#a3f7bf'],
  ].map(([name, rows, bg], i) => {
    const c = plane(0.1, 0.2, lam(0xffffff, { map: cardTex(name as string, rows as string[], bg as string) }), hw - 0.045, 1.1, -1.39 + i * 0.13, -Math.PI / 2);
    c.rotation.z = (rnd() - 0.5) * 0.06;
    return c;
  });
  // your card goes up into the clock and comes back stamped: in, then out, then in again
  {
    const yours = cards[2];
    const punches: string[] = [];
    let busy = false;
    let n = 0;
    const punch = egg(clockBody, 'Time clock', () => {
      if (busy) return ["(intercom) One at a time. There's one of you."];
      busy = true;
      const turn = n++;
      anims.push(
        playCard(
          yours,
          { y: 1.42, z: -1.25 },
          () => {
            punches.push(punchRow(turn, new Date()));
            const mat = yours.material as THREE.MeshLambertMaterial;
            mat.map?.dispose();
            mat.map = cardTex('YOU', cardRows(punches, secret ? ['PRIVATE'] : plays), '#a3f7bf');
          },
          opts.reduce,
          () => (busy = false),
        ),
      );
      if (turn % 2) return owed(['(intercom) Clocked out. Good shift.', secret ? '(intercom) The rest of that card is private.' : recentDays ? `(intercom) ${recentDays} game${recentDays === 1 ? '' : 's'} this month. Bob's says "?".` : '(intercom) Bob’s card says "?". Yours says less.']);
      if (turn) return owed(["(intercom) Back in. That still isn't playing."]);
      return ['(intercom) Clocked in. That counts as standing here.', secret ? '(intercom) The rest of that card is private.' : plays.length ? `(intercom) Last time you played was ${plays[0].slice(0, 3)} ${Number(plays[0].slice(3))}.` : '(intercom) Your card was blank before that.'];
    });
    [rack, ...cards].forEach((o) => click(o, punch));
  }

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
  const drawCork: ReadableDraw = (g, w, h) => {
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
    slip(7, 5, 50, 33, '#f2eedd', ['LOST:', 'MOTIVATION.', 'IF FOUND,', 'KEEP IT.']);
    slip(63, 9, 50, 26, '#ffd866', ['DUST GRADE', 'THIS MONTH:', `   ${grade}`]);
    slip(10, 42, 100, 30, '#ef5dff', ['STAFF: DO NOT OPEN THE', 'EMERGENCY EXIT. -MGMT', "(it's fine -B)"]);
  };
  const corkTex = canvasTexture(120, 80, drawCork);
  const notes = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.72), lam(0xffffff, { map: corkTex, transparent: true, alphaTest: 0.3 }));
  notes.position.set(0, 0.42, 0.04);
  corkboard.add(notes);
  click(corkboard, {
    kind: 'note',
    label: 'Corkboard',
    lines: [`(intercom) Dust grade's a ${grade} this month.`, "(intercom) Ignore Bob's note. Don't ignore mine."],
    read: { title: 'Corkboard', w: 120, h: 80, draw: drawCork, backing: '#b88a5a' },
  });

  // ---- the other notice board: staff notices nobody reads
  const bbStand = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.72), lam(0xb88a5a));
  bbStand.position.set(0, 0.36, 0.03);
  click(
    prop('bulletinboard', hw - 0.035, 1.05, -5.3, 1.1, 0.72, 0.05, -Math.PI / 2, bbStand),
    note('Staff notices', "(intercom) Staff notices. Nobody's read them. Including me.", "(intercom) There's a birthday card for a Gary. We don't have a Gary."),
  );

  // ---- the wet-floor sign that's been up since 2019 (Sam's)
  const sign = prop('wetfloor', 0.5, 0, -8.5, 0.34, 0.62, 0.28, 0.5);
  block(0.5, -8.5, 0.34, 0.3);
  click(sign, note('Wet floor sign', "(intercom) It's not wet.", "(intercom) It's been up so long it's load-bearing now."));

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
  IC_LINES.forEach(owed); // it's an intercom: press it and you get an answer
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
      brkHit.lines = owed(BRK_LINES[Math.min(flips++, BRK_LINES.length - 1)]);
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
    ["(intercom) That's not soap. It's been in there since the last inventory."],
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

  // ---- the break room's motivational poster (Sam's), framed on the wall past the door (Bob's vacation has its old spot)
  {
    const PW = 0.5;
    const PH = PW * (1200 / 896);
    const frame = box(0.02, PH + 0.06, PW + 0.06, lam(0x1b1c22), BREAK.x0 + 0.032, 1.55, -4.68);
    const face = plane(PW, PH, lam(0xffffff), BREAK.x0 + 0.044, 1.55, -4.68, Math.PI / 2);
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
  // two of them stand on the wall shared with the store; the far wall is kept clear for the receiving door
  const back = shelving(STEEL, 'shelf-steel', -2.5, STOCK.z1 - 0.25, 2.3, Math.PI);
  const side = shelving(STEEL, 'shelf-steel', STOCK.x0 + 0.25, -3.4, 2.3, Math.PI / 2);
  const wire = shelving(WIRE, 'shelf-wire', -5.36, STOCK.z1 - 0.26, 0.95, Math.PI);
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
  // the sealed cartons, each with its ten games (the box cutter opens them)
  const sealedCartons: Array<{ g: THREE.Group; items: StoreItem[]; slot: Slot }> = [];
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
    sealedCartons.push({ g: c, items: last ? sealedItems.slice(k * 10) : sealedItems.slice(k * 10, k * 10 + 10), slot: slots[k] });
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
  // more clutter on the floor: an open box in the far corner past the receiving door (by the cage it shut off the way
  // round the pallet)
  prop('box-open', -5.88, 0, -6.12, 0.55, 0.4, 0.55, 0.3, box(0.55, 0.4, 0.55, cartonM, 0, 0.2, 0));
  block(-5.88, -6.12, 0.6, 0.6);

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

  // the box cutter on the floor by the pallet that nobody owns. Pick it up, then click a SEALED carton: it slices
  // the tape, one of the games inside rises out to look at (click it), and a while later it goes back in
  const cutter = box(0.15, 0.03, 0.04, lam(0xe8c440), -3.0, 0.015, -2.35, 0.7);
  // it's tiny: a bigger, invisible target round it so it can be clicked from standing
  box(0.4, 0.12, 0.3, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), 0, 0.03, 0, 0, cutter);
  let cutterHeld = false;
  egg(cutter, 'Box cutter', () => {
    cutterHeld = true;
    cutter.visible = false;
    sfx.tick(0.7);
    return ["(intercom) That's not my box cutter.", sealedCartons.length ? '(intercom) Fine. Open a carton. Put it back after.' : "(intercom) There's nothing sealed to open. Congratulations?"];
  });
  let opened = 0;
  sealedCartons.forEach((sc) => {
    const entry = clickables.find((c) => c.obj === sc.g);
    if (!entry || entry.hit.kind !== 'note') return;
    const plain = entry.hit;
    let out: THREE.Mesh | null = null;
    const sliced: typeof plain = {
      ...plain,
      act: () => {
        plain.act?.();
        if (!cutterHeld || out || !sc.items.length) return;
        // slice: the tape goes, a game comes up out of it
        sfx.slice();
        const item = sc.items[opened++ % sc.items.length];
        const tapes: THREE.Object3D[] = [];
        sc.g.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === tapeM && tapes.push(o));
        tapes.forEach((o) => (o.visible = false));
        // it slides out of the carton's front toward you (the shelf above is too close to come out the top)
        const fx = Math.sin(sc.slot.ry);
        const fz = Math.cos(sc.slot.ry);
        const cy = sc.slot.y + 0.14;
        const it = add(caseGeo, [lam(0x1b1c22), lam(0x1b1c22), lam(0x1b1c22), lam(0x1b1c22), lam(0xffffff, { map: coverTexture(item, colorFor(item.genre), 40, 60) }), lam(0x1b1c22)], sc.slot.x, cy, sc.slot.z, sc.slot.ry);
        out = it;
        clickables.push({ obj: it, hit: { kind: 'item', item } });
        let t = 0;
        anims.push((dt) => {
          t += dt;
          // out over a second, holds there ~25 s, then back into the carton and the tape's back on
          const k = Math.min(1, t / (opts.reduce ? 0.1 : 1)) * (t < 26 ? 1 : Math.max(0, 1 - (t - 26)));
          const reach = k * (sc.slot.d / 2 + 0.16);
          it.position.set(sc.slot.x + fx * reach, cy, sc.slot.z + fz * reach);
          if (!opts.reduce) it.rotation.y = sc.slot.ry + Math.sin(t * 1.3) * 0.25 * k;
          if (t < 27) return true;
          scene.remove(it);
          (it.material as THREE.Material[]).forEach((m) => m.dispose());
          clickables.splice(clickables.findIndex((c) => c.obj === it), 1);
          tapes.forEach((o) => (o.visible = true));
          out = null;
          return false;
        });
        sliced.lines = owed([`(intercom) ${item.title}. Sealed since ${item.releaseDate ? item.releaseDate.slice(0, 4) : 'forever'}.`, "(intercom) Look all you want. It's going back in the box."]);
      },
    };
    // until you've got the cutter (or once it's open), the carton says what it always said
    const act = sliced.act!;
    sliced.act = () => {
      sliced.lines = plain.lines;
      act();
    };
    entry.hit = sliced;
  });

  // ---- RETURNS: your demos, soundtracks, test servers and software, on a wire rack by the side wall. They're
  // yours, so they're shelved, but they never count (src/lib/library-rules); the log on the rack says what each is
  {
    const extras = [...inventory.shelved, ...inventory.stockroom].filter((i) => i.extra).sort((a, b) => a.title.localeCompare(b.title));
    const kindOf = (title: string) =>
      /soundtrack|\bost\b/i.test(title) ? 'SOUNDTRACK' : /\bdemo\b/i.test(title) ? 'DEMO' : /server/i.test(title) ? 'SERVER' : /playtest|\btest\b/i.test(title) ? 'PLAYTEST' : /\bsdk\b/i.test(title) ? 'SDK' : 'SOFTWARE';
    const RX = STOCK.x0 + 0.26;
    const RZ = -1.72;
    const rack = shelving(WIRE, 'shelf-wire', RX, RZ, 0.95, Math.PI / 2);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.14), new THREE.MeshLambertMaterial({ map: fittedLabelTexture('RETURNS', 140, 28, '#c2321e', '#f6f3ea', 20) }));
    sign.position.set(STOCK.x0 + 0.03, 2.12, RZ);
    sign.rotation.y = Math.PI / 2;
    scene.add(sign);
    // face out, three to a shelf, cover to the room (+x)
    extras.slice(0, 9).forEach((item, i) => {
      const lvl = rack[[1, 2, 0][Math.floor(i / 3)]];
      const m = add(
        caseGeo,
        [lam(0x1b1c22), lam(0x1b1c22), lam(0x1b1c22), lam(0x1b1c22), lam(0xffffff, { map: coverTexture(item, 0xc9b79c, 40, 60) }), lam(0x1b1c22)],
        RX + 0.06,
        lvl.y + 0.13,
        RZ - 0.3 + (i % 3) * 0.3,
        Math.PI / 2,
      );
      m.rotation.x = -0.1;
      click(m, { kind: 'item', item });
    });
    const drawReturns: ReadableDraw = (g, w, h) => {
      px(g, '#f6f2e4', 0, 0, w, h);
      g.fillStyle = '#c2321e';
      g.font = 'bold 9px monospace';
      g.textAlign = 'center';
      g.fillText('RETURNS LOG', w / 2, 12);
      g.fillStyle = '#6a6878';
      g.font = 'bold 5px monospace';
      g.fillText("YOURS. SHELVED. NOT COUNTED.", w / 2, 20);
      px(g, '#1b1c22', 6, 24, w - 12, 1);
      g.textAlign = 'left';
      g.font = 'bold 5px monospace';
      const rows = extras.slice(0, 17);
      rows.forEach((item, i) => {
        const y = 32 + i * 6.5;
        g.fillStyle = '#1b1c22';
        g.fillText(item.title.toUpperCase().slice(0, 21), 6, y);
        g.fillStyle = '#2b3e7a';
        g.textAlign = 'right';
        g.fillText(kindOf(item.title), w - 6, y);
        g.textAlign = 'left';
      });
      g.fillStyle = '#6a6878';
      if (!extras.length) {
        g.textAlign = 'center';
        g.fillText('NOTHING RETURNED.', w / 2, 40);
        g.fillText('EVERYTHING HERE IS A GAME.', w / 2, 48);
      } else if (extras.length > rows.length) g.fillText(`+${extras.length - rows.length} MORE IN THE BACK`, 6, 32 + rows.length * 6.5);
    };
    const logRead: Readable = { title: 'Returns log', w: 96, h: 150, draw: drawReturns };
    const board = prop('clipboard', STOCK.x0 + 0.02, 1.35, RZ + 0.62, 0.22, 0.3, 0.03, Math.PI / 2, box(0.22, 0.3, 0.02, lam(0x8a6a44), 0, 0.15, 0));
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.24), new THREE.MeshLambertMaterial({ map: canvasTexture(96, 150, drawReturns) }));
    sheet.position.set(0, 0.14, 0.02);
    board.add(sheet);
    click(board, {
      kind: 'note',
      label: 'Returns log',
      lines: extras.length ? [`(intercom) ${extras.length} returns. Demos, soundtracks, a server nobody runs.`, "(intercom) They're yours. They just don't count."] : ['(intercom) No returns.'],
      read: logRead,
    });
    obstacles.push([STOCK.x0, STOCK.x0 + 0.5, RZ - 0.55, RZ + 0.55]);
  }

  // ---- the receiving door, on the far wall: the one that could have outdoors behind it (the near one is the sales
  // floor). It lines up with the pallet. It hasn't had a delivery in years. It rolls
  // up as far as it sticks, somebody back there looks at you, and it comes back down
  {
    const roll = rollDoor(1.7, 2.0);
    const DX = -4.2; // clear of the duct overhead on one side and the cage on the other
    roll.group.position.set(DX, 0, STOCK.z0 + 0.002);
    scene.add(roll.group);
    [-1, 1].forEach((sd) => block(DX + sd * 1.05, STOCK.z0 + 0.16, 0.16, 0.18));
    let busy = false;
    let visits = 0;
    egg(roll.group, 'Receiving door', () => {
      if (busy) return ["(intercom) It's thinking about it."];
      busy = true;
      sfx.garage();
      let t = 0;
      let down = false;
      anims.push((dt) => {
        t += dt;
        const up = Math.min(1, t / 1.1);
        const shut = Math.max(0, Math.min(1, (t - 4.6) / 0.8));
        // it judders on the way up and drops the last bit
        const k = Math.max(0, up - shut * shut);
        roll.open(opts.reduce ? k : Math.max(0, k + (up < 1 ? Math.sin(t * 38) * 0.012 : 0)));
        const awake = t > 1.5 && t < 4.5;
        const blink = Math.abs(t - 2.4) < 0.07 || Math.abs(t - 3.7) < 0.07;
        roll.eyes(awake && !blink ? 1 : 0, t < 2.4 ? 0 : t < 3.2 ? -1 : 1);
        if (shut > 0 && !down) {
          down = true;
          sfx.rumble();
        }
        if (shut < 1) return true;
        sfx.thump();
        busy = false;
        return false;
      });
      return [["(intercom) That's Receiving. We don't open it.", '(intercom) They know why.'], ['(intercom) They live there now.'], ["(intercom) Don't feed them."]][Math.min(2, visits++)];
    });
  }
  // ---- the safety board over the spare shelf: days since you last played anything (your real library)
  {
    // games only: a demo or a soundtrack doesn't reset it (the time clock and the schedule skip those too)
    const played = Math.max(0, ...inventory.counted.map((i) => (i.lastPlayed ? Date.parse(i.lastPlayed) || 0 : 0)));
    const since = played ? Math.max(0, Math.floor((Date.now() - played) / 864e5)) : null;
    const safety = safetyBoard(since);
    safety.group.position.set(-4.3, 1.92, STOCK.z1 - 0.03);
    safety.group.rotation.y = Math.PI;
    scene.add(safety.group);
    // it takes a click for somebody finally playing something, and then it checks
    const lines = [
      ['(intercom) Wait. Did you play something?', "(intercom) No. Didn't think so."],
      [since === null ? '(intercom) Nobody has ever played anything. Very safe.' : since < 14 ? '(intercom) We had a good streak going.' : "(intercom) That's a record. Nobody's proud of it.", '(intercom) Bob does the numbers. He takes it seriously.'],
    ];
    if (secret) lines.splice(0, 2, ["(intercom) That number's private.", "(intercom) Bob knows. Bob won't say."]);
    if (since === 0) lines[0] = ['(intercom) You played today. It keeps trying to forget.'];
    let busy = false;
    let n = 0;
    egg(safety.group, 'Safety board', () => {
      if (busy) return ["(intercom) It's counting."];
      busy = true;
      const run = playBoard(since, safety.show, opts.reduce);
      anims.push((dt) => (busy = run(dt)));
      return lines[n++ % lines.length];
    });
  }

  // ---- Sam's mop and bucket, parked against the wall between the doorway and the cage
  const mop = prop('mop', STOCK.x1 - 0.42, 0, -3.95, 0.74, 1.5, 0.77, -Math.PI / 2, box(0.5, 0.4, 0.4, lam(0xe8c440), 0, 0.2, 0));
  block(STOCK.x1 - 0.42, -3.95, 0.8, 0.78);
  click(mop, note('Mop', "(intercom) That's Bob's mop.", "(intercom) He's never used it. He just likes knowing where it is."));

  // ---- a pallet in the middle
  const pallet = new THREE.Group();
  pallet.position.set(-3.9, 0, -3.0);
  pallet.rotation.y = 0.08;
  scene.add(pallet);
  const woodM = lam(0xa8845a);
  [-0.5, 0, 0.5].forEach((x) => box(0.1, 0.1, 1.0, woodM, x, 0.05, 0, 0, pallet));
  [-0.42, 0, 0.42].forEach((z) => box(1.2, 0.03, 0.12, woodM, 0, 0.115, z, 0, pallet));
  prop('box-stack', 0, 0.13, 0, 1.1, 0.84, 1.0, 0.1, box(1.0, 0.7, 0.9, cartonM, 0, 0.35, 0), pallet);

  // ---- the pallet jack (Sam's), forks under the pallet from the front: pump the handle and the pallet comes up;
  // once more and it drops. It's one piece, so a pump rocks the whole jack a little.
  {
    const jack = new THREE.Group();
    jack.position.copy(pallet.position);
    jack.rotation.y = pallet.rotation.y;
    scene.add(jack);
    // the model's forks point down its -x; turned so they run in under the pallet (-z), body and handle out front.
    // Scaled from 1.9 long to 1.6 (a real one), evenly
    const JK = 1.6 / 1.9;
    const jackModel = prop('palletjack', 0, 0, 0.3, 1.9 * JK, 1.772 * JK, 0.962 * JK, -Math.PI / 2, box(0.56, 0.2, 0.3, lam(0xc2321e), 0, 0.1, 0.5), jack);
    block(pallet.position.x, pallet.position.z + 0.95, 0.75, 0.55);
    const LIFT = [0, 0.03, 0.06, 0.09];
    let notch = 0;
    let lift = 0;
    let pumpT = 1;
    egg(jackModel, 'Pallet jack', () => {
      pumpT = 0;
      if (notch < LIFT.length - 1) {
        notch++;
        sfx.pump();
        return notch === 1 ? ["(intercom) You're not certified for that."] : notch === LIFT.length - 1 ? ["(intercom) That's as high as it goes.", '(intercom) Put it down gently.'] : [];
      }
      notch = 0;
      sfx.thump();
      return ['(intercom) ...That was not gently.'];
    });
    anims.push((dt) => {
      const to = LIFT[notch];
      lift += (to - lift) * Math.min(1, dt * (notch === 0 ? 14 : 5));
      pallet.position.y = lift;
      // each pump rocks it on its wheels
      if (pumpT < 1) {
        pumpT = Math.min(1, pumpT + dt * 3);
        if (!opts.reduce) jack.rotation.x = Math.sin(pumpT * Math.PI) * 0.025;
      }
      return true;
    });
  }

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
    // small square floor tile, gray grout
    const floorTex = canvasTexture(16, 16, (g) => {
      px(g, '#9a9a94', 0, 0, 16, 16);
      for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) px(g, rnd() > 0.85 ? '#d8d6cc' : '#e8e6dc', i * 4, k * 4, 3, 3);
    });
    plane(RW, RD, lam(0xffffff, { map: repeatOf(floorTex, RW / 0.4, RD / 0.4) }), rcx, 0.001, rcz).rotation.x = -Math.PI / 2;
    plane(RW, RD, lam(0xffffff, { map: ceilingTexture(RW, RD) }), rcx, H, rcz).rotation.x = Math.PI / 2;
    // walls: block above, glazed mint tile below (1.2 m), the 90s color every restroom got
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
    const looSink = prop('sink', 1.75, 0.32, LOO.z1 - 0.21, 0.58, 0.54, 0.4, Math.PI, sinkStand);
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
    const back = mirrorReflection(scene, { x: 1.75, y: 1.55, z: LOO.z1 - 0.038, w: 0.56, h: 0.76 });
    back.group.position.z = 0.001;
    mirror.add(back.group);
    cleanups.push(back.dispose);
    const says = [
      ["(intercom) That's you. Your textures never loaded.", '(intercom) You look fine. Probably.'],
      ["(intercom) Turn that off. You're dropping frames."],
      ["(intercom) Mirror's been like that since the last patch."],
    ];
    let busy = false;
    let looks = 0;
    egg(mirror, 'Mirror', () => {
      if (busy) return ["(intercom) Clicking it more won't help."];
      busy = true;
      anims.push(back.play(opts.reduce, () => (busy = false)));
      return says[looks++ % says.length];
    });
    // the cleaning log, on its clipboard by the door: Clean Score, as the restroom checklist
    {
      const log = cleanLog(inventory, opts.stats?.clean ?? null);
      const drawLog: ReadableDraw = (g, w, h) => {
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
          g.fillText(r.label === 'PROPER SESSIONS' ? 'SESSIONS' : r.label, 5, yy);
          g.fillStyle = '#1f2a7a';
          g.font = 'bold 8px monospace';
          // private playtime: only OPENED (played or sealed) is known
          g.fillText(`${secret && r.label !== 'OPENED' ? '--' : r.score}/${r.max}`, 56, yy);
          g.fillText(r.label === 'OPENED' ? 'B?' : 'B', 84, yy);
        });
        g.save();
        g.translate(10, 104);
        g.rotate(-0.08);
        g.strokeStyle = '#3a7a3a';
        g.lineWidth = 2;
        g.strokeRect(0, -9, 82, 13);
        g.fillStyle = '#3a7a3a';
        g.font = 'bold 7px monospace';
        g.fillText(secret ? 'PRIVATE' : log.tier, 4, 1);
        g.restore();
        g.fillStyle = '#6a6878';
        g.font = '6px monospace';
        g.fillText(secret ? 'CLEAN SCORE --' : `CLEAN SCORE ${log.total}${log.real ? '' : ' (EST.)'}`, 5, 122);
      };
      const paper = canvasTexture(96, 128, drawLog);
      const cb = new THREE.Group();
      const cbStand = new THREE.Group();
      // built from its base up, like every prop (the prop sits 0.17 down so the board centers on the group)
      box(0.25, 0.34, 0.012, lam(0x8a6a42), 0, 0.17, 0, 0, cbStand);
      box(0.1, 0.03, 0.02, lam(0xb9bfc7), 0, 0.335, 0.006, 0, cbStand);
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.29), lam(0xffffff, { map: paper }));
      sheet.position.set(0, -0.015, 0.014); // just proud of the board, Sam's or the stand-in
      cb.add(sheet);
      cb.position.set(LOO.x0 + 0.03, 1.45, LOO.z1 - 0.32);
      cb.rotation.y = Math.PI / 2;
      scene.add(cb);
      prop('clipboard', 0, -0.17, 0, 0.25, 0.34, 0.02, 0, cbStand, cb);
      // click it and you pick it up: the log comes up in front of you, big enough to read
      const cbRead: Readable = { title: 'Restroom cleaning log', w: 96, h: 128, draw: drawLog };
      click(cb, {
        kind: 'note',
        label: 'Cleaning log',
        lines: [secret ? '(intercom) Half of that is private. Bob initialed it anyway.' : `(intercom) Lowest box: ${[...log.rows].sort((x, y) => x.score / x.max - y.score / y.max)[0].label.toLowerCase()}. Bob initialed it anyway.`],
        read: cbRead,
      });
    }

    // three globes over the mirror, a hand dryer past the towels, a drain and a vent that's never been cleaned
    const vanity = vanityLight();
    vanity.group.position.set(1.75, 2.08, LOO.z1 - 0.004);
    vanity.group.rotation.y = Math.PI;
    scene.add(vanity.group);
    const dryer = handDryer();
    dryer.position.set(2.95, 1.3, LOO.z1 - 0.004);
    dryer.rotation.y = Math.PI;
    scene.add(dryer);
    let drying = 0;
    egg(dryer, 'Hand dryer', () => {
      if (drying > 0) return [];
      drying = 2.6;
      const snd = sfx.hum();
      const x0 = dryer.position.x;
      anims.push((dt) => {
        drying -= dt;
        if (!opts.reduce) dryer.position.x = x0 + Math.sin(drying * 90) * 0.0016;
        if (drying > 0) return true;
        dryer.position.x = x0;
        snd.stop();
        return false;
      });
      return ['(intercom) Cold air. Just like management.'];
    });
    const dr = drain();
    dr.position.set(2.35, 0.004, -7.1);
    scene.add(dr);
    const vent = ceilingVent();
    vent.position.set(3.3, H - 0.006, -6.2);
    scene.add(vent);

    // paper towels next to it
    const towels = prop('papertowel', 2.35, 1.1, LOO.z1 - 0.1, 0.32, 0.27, 0.2, Math.PI, box(0.3, 0.3, 0.18, lam(0xd8d2c0), 0, 0.15, 0));
    // a little bin under the towels: Sam's trash can (the break room's), smaller; the cylinder stands in until it loads
    const canStand = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.42, 10), lam(0x8a8f96));
    canStand.position.y = 0.21;
    prop('trashcan', 2.35, 0, LOO.z1 - 0.22, 0.33, 0.52, 0.28, Math.PI, canStand);
    block(2.35, LOO.z1 - 0.22, 0.36, 0.32);
    // a bank of staff lockers on the far wall, straight ahead as you come in (Sam's)
    const LOCKERS = { x: LOO.x1 - 0.21, z: -6.4, w: 0.86, h: 1.8, d: 0.37 };
    const lockers = prop('lockers', LOCKERS.x, 0, LOCKERS.z, LOCKERS.w, LOCKERS.h, LOCKERS.d, -Math.PI / 2, box(LOCKERS.w, LOCKERS.h, LOCKERS.d, lam(0x6f7f8a), 0, LOCKERS.h / 2, 0));
    click(lockers, note('Staff lockers', "(intercom) Staff lockers. In the restroom. Don't ask.", "(intercom) Bob's is the one that won't shut."));
    block(LOCKERS.x, LOCKERS.z, LOCKERS.d + 0.04, LOCKERS.w + 0.04);

    // the stall, in the back corner: partitions up off the floor, the door hanging open
    const stall = { x0: LOO.x1 - 1.15, x1: LOO.x1, z0: LOO.z0, z1: -7.35 };
    // speckled laminate, scratched where people have waited
    const partTex = canvasTexture(96, 96, (g, w, h) => {
      px(g, '#c8b48a', 0, 0, w, h);
      for (let i = 0; i < 1100; i++) px(g, ['#b8a276', '#d8c69e', '#a89468', '#cfbb92'][Math.floor(rnd() * 4)], Math.floor(rnd() * w), Math.floor(rnd() * h), 1 + Math.floor(rnd() * 2), 1);
      for (let i = 0; i < 9; i++) px(g, 'rgba(90,72,44,.4)', rnd() * w, rnd() * h, 3 + rnd() * 9, 1);
    });
    const partM = lam(0xffffff, { map: partTex });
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
    stallDoor.add(stallDoorHardware(sd - 0.55));
    scene.add(stallHardware(stall));
    obstacles.push([stall.x0 - 0.03, stall.x1, stall.z1 - 0.03, stall.z1 + 0.03]);
    obstacles.push([stall.x0 - 0.03, stall.x0 + 0.03, stall.z0, stall.z0 + 0.5]);
    obstacles.push([stall.x0 - 0.78, stall.x0 + 0.02, stall.z1 - 0.05, stall.z1 + 0.3]); // the open door
    // the toilet against the far wall, the roll holder beside it
    const toilet = prop('toilet', LOO.x1 - 0.38, 0, (stall.z0 + 0.5 + stall.z1) / 2 - 0.05, 0.42, 0.76, 0.74, -Math.PI / 2, box(0.42, 0.76, 0.6, lam(0xeeeeea), 0, 0.38, 0));
    block(LOO.x1 - 0.38, (stall.z0 + 0.5 + stall.z1) / 2 - 0.05, 0.74, 0.46);
    prop('seatcover', LOO.x1 - 0.045, 1.05, (stall.z0 + 0.5 + stall.z1) / 2 - 0.05, 0.38, 0.38, 0.08, -Math.PI / 2, box(0.38, 0.36, 0.06, lam(0xeeeeea), 0, 0.18, 0));
    const roll = prop('tpholder', LOO.x1 - 0.42, 0.62, stall.z0 + 0.09, 0.42, 0.36, 0.14, 0, box(0.4, 0.34, 0.12, lam(0x8a8f96), 0, 0.17, 0));
    // graffiti on the inside of the side panel: your stats in four colors of marker
    const top = [...inventory.shelved].filter((i) => !i.extra).sort((a, b) => b.playtimeMinutes - a.playtimeMinutes)[0];
    const dustiest = inventory.total ? dustGrade(inventory).dustiest[0] : undefined;
    const tags: Array<[string, string, number, number, number]> = [
      ['B WAS HERE', '#1b1c22', 10, 16, -0.08],
      [`${sealedCount} SEALED. 0 REGRETS`, '#c2321e', 22, 36, 0.04],
      ...(top && !secret ? ([[`${top.title.toUpperCase().slice(0, 16)} ${Math.round(top.playtimeMinutes / 60)}H 4EVA`, '#2b3e7a', 8, 58, -0.03]] as Array<[string, string, number, number, number]>) : []),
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

    // ---- easter eggs: the tap runs, the toilet flushes, the paper runs out
    tap(looSink, { spout: [0.01, 0.47, -0.072], floor: 0.292, pool: { x: 0, z: 0.02, rx: 0.17, rz: 0.115, rise: 0.05, square: 0.35 } }, 'Sink', [["(intercom) Turn it off when you're done.", '(intercom) The water bill comes out of my yogurt budget.'], [], ['(intercom) Still running.'], []]);
    let flushes = 0;
    let flushT = 9;
    anims.push((dt) => ((flushT += dt), true));
    const FLUSH_LINES = [['(intercom) Did you just flush?'], [], ["(intercom) It's never flushed that well for me."], [], ["(intercom) It's a toilet, not a fidget toy."], []];
    egg(toilet, 'Toilet', () => {
      if (flushT < 2.6) return; // still refilling
      flushT = 0;
      sfx.flush();
      // a shudder through the plumbing
      if (!opts.reduce) {
        const z0 = toilet.rotation.z;
        let t = 0;
        anims.push((dt) => {
          t += dt;
          toilet.rotation.z = z0 + Math.sin(t * 60) * 0.006 * Math.max(0, 1 - t / 0.9);
          if (t < 0.9) return true;
          toilet.rotation.z = z0;
          return false;
        });
      }
      return FLUSH_LINES[flushes++ % FLUSH_LINES.length];
    });
    let pulled = 0;
    egg(towels, 'Paper towels', () => {
      if (pulled >= 6) {
        sfx.tick(0.6);
        return pulled++ === 6 ? owed(["(intercom) That was the last one.", "(intercom) There's a box in the stockroom. There is not a box in the stockroom."]) : [];
      }
      pulled++;
      sfx.tear();
      dropSheet(towels.localToWorld(new THREE.Vector3(0, -0.02, 0.32)), 0.2, 0.24);
      return pulled === 3 ? ['(intercom) One is enough. One is always enough.'] : [];
    });
    // the roll: each pull lets out more, the fourth tears it off and that's the last of it. The paper comes out
    // where the model's own tail hangs: under the left end of the housing (y 0.078), edge-on to the wall
    // (a sheet in its y-z plane, 9.6 cm across, centered at z -0.007), measured from tpholder.glb at this fit
    const ROLL = { x: -0.151, y: 0.078, z: -0.007, w: 0.096 };
    const strip = new THREE.Mesh(sheetGeo, sheetM);
    strip.position.set(ROLL.x, ROLL.y, ROLL.z);
    strip.rotation.y = Math.PI / 2;
    strip.visible = false;
    roll.add(strip);
    let squares = 0;
    egg(roll, 'Toilet roll', () => {
      if (squares >= 4) {
        sfx.spin();
        return squares++ === 4 ? owed(["(intercom) That's the last roll.", '(intercom) There is no other roll.']) : [];
      }
      squares++;
      sfx.tear();
      if (squares < 4) {
        const len = 0.08 + 0.07 * squares;
        strip.visible = true;
        strip.scale.set(ROLL.w, len, 1);
        strip.position.y = ROLL.y - len / 2;
        return [];
      }
      strip.visible = false;
      dropSheet(roll.localToWorld(new THREE.Vector3(ROLL.x, ROLL.y - 0.2, ROLL.z)), ROLL.w, 0.3);
      return [];
    });
  }

  // ---- the break room: Sam's counter, table, chairs, vending machine and appliances; a fridge built
  // here (its door is all stickies), Employee of the Month (your most played) and the schedule board
  // (your real recent play dates)
  {
    const RW = BREAK.x1 - BREAK.x0;
    const RD = BREAK.z1 - BREAK.z0;
    const rcx = (BREAK.x0 + BREAK.x1) / 2;
    const rcz = (BREAK.z0 + BREAK.z1) / 2;
    plane(RW, RD, lam(0xffffff, { map: checkerFloor(RW, RD, { a: '#cdbf9c', b: '#a8875c', tile: 0.45, seed: 9, wear: [[0.6, 1.6, 1], [2.3, 1.4, 1.5], [2.5, 0.9, 1.3]] }) }), rcx, 0.001, rcz).rotation.x = -Math.PI / 2;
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
    const CX = 3.36; // counter center; its sink is at the right-hand end (clear of the fridge)
    const counter = prop('counter-break', CX, 0, ccz, 2.0, TOP / 0.69, 0.66, 0, box(2.0, TOP, 0.62, lam(0xb8b4aa), 0, TOP / 2, 0));
    block(CX, ccz, 2.0, 0.66);
    const onTop = (name: string, x: number, w: number, h: number, d: number, ry: number, line: [string, string] | null, standColor = 0xdddad0) => {
      const g = prop(name, x, TOP, ccz + 0.04, w, h, d, ry, box(w * 0.9, h, d * 0.9, lam(standColor), 0, h / 2, 0));
      if (line) click(g, note(line[0], line[1]));
      return g;
    };
    const toasterProp = onTop('toaster', CX - 0.82, 0.3, 0.2, 0.19, Math.PI / 2, null);
    const microwave = onTop('microwave', CX - 0.38, 0.5, 0.27, 0.34, 0, null);
    const coffeeProp = onTop('coffeemaker', CX + 0.08, 0.28, 0.35, 0.26, 0, null, 0x2a2a2a);
    onTop('mug1', CX + 0.3, 0.135, 0.1, 0.1, -0.5, null, 0x2a2a2a);

    // the toaster: two of your sealed games, lightly toasted. They stay in it, and a click on one opens it
    {
      const toast = toaster();
      toasterProp.add(toast.group);
      const sealed = inventory.shelved.filter((i) => !i.played && !i.extra);
      const loaf = sealed.length ? sealed : inventory.shelved;
      const onPlate = toast.slices.map((obj) => {
        const hit = { kind: 'item' as const, item: loaf[0] };
        if (loaf.length) clickables.push({ obj, hit });
        return hit;
      });
      let busy = false;
      let rounds = 0;
      let next = loaf.length ? Math.floor(rnd() * loaf.length) : 0;
      egg(toasterProp, 'Toaster', () => {
        if (busy) return ["(intercom) It'll pop when it pops."];
        if (!loaf.length) return ["(intercom) That's Bob's toaster. Nothing to toast."];
        busy = true;
        const pair = [0, 1].slice(0, loaf.length).map((i) => loaf[(next + i * Math.ceil(loaf.length / 2)) % loaf.length]);
        next = (next + 1) % loaf.length;
        const round = rounds++;
        const run = toast.play(
          pair.map((item) => coverTexture(item, colorFor(item.genre), 40, 60)),
          opts.reduce,
          () => {
            pair.forEach((item, i) => (onPlate[i].item = item));
            const name = pair[0].title;
            const done = [[`(intercom) ${name}. Lightly toasted.`], [`(intercom) ${name}. Golden brown. Still sealed.`], [`(intercom) That's one way to warm up to ${name}.`]][round % 3];
            if (wouldSay('Toast', done)) speak(done, 'sam');
            talking = Math.max(talking, 2.5);
          },
        );
        anims.push((dt) => (busy = run(dt)));
        return round ? [] : ["(intercom) That's Bob's toaster. Don't ask what he toasts."];
      });
    }

    // the coffee maker: it overflows, and it stays that way until somebody wipes it up
    {
      const coffee = coffeeMaker({ edge: 0.28, floor: TOP });
      coffeeProp.add(coffee.group);
      let state: 'ready' | 'busy' | 'spilt' = 'ready';
      let pots = 0;
      const hit = egg(coffeeProp, 'Coffee maker', () => {
        if (state === 'busy') return ["(intercom) It doesn't have an off."];
        const spilt = state === 'spilt';
        state = 'busy';
        const run = spilt
          ? coffee.wipe(opts.reduce)
          : coffee.brew(opts.reduce, () => {
              const again = [pots > 1 ? '(intercom) Again.' : "(intercom) I said don't touch it."];
              if (wouldSay('Coffee', again)) speak(again, 'sam');
              talking = Math.max(talking, 2.5);
            });
        anims.push((dt) => {
          const on = run(dt);
          if (!on) {
            state = spilt ? 'ready' : 'spilt';
            hit.label = spilt ? 'Coffee maker' : 'Wipe up the coffee';
          }
          return on;
        });
        if (spilt) return [pots > 1 ? '(intercom) You missed a spot. You missed 2019.' : '(intercom) That was the last paper towel.'];
        return pots++ ? ['(intercom) You know what it does now.'] : ["(intercom) It's been on since we opened. Don't touch it."];
      });
    }

    // ---- easter eggs: the counter's tap, and the microwave (it runs, it dings, it remembers the fish)
    // (the counter's one piece with its sink, so the sink's a box round the basin and the faucet: clicking the drawers,
    // or the spilt coffee, used to turn the water on)
    const basin = box(0.56, 0.5, 0.5, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), 0.68, 0.95, 0, 0, counter);
    basin.renderOrder = -1;
    tap(counter, { spout: [0.671, 1.105, -0.071], floor: 0.704, pool: { x: 0.66, z: 0, rx: 0.2, rz: 0.19, rise: 0.055, square: 0.8 } }, 'Sink', [["(intercom) Bob's mug is in there. Don't wash it.", "(intercom) It's a science project."], [], ['(intercom) Off. Off. Turn it off.'], []], basin);
    // lit from the top right through the door's mesh, on an empty turntable (fitted to microwave.glb's own window)
    const glowTex = canvasTexture(96, 64, (g, w, h) => {
      const lamp = g.createRadialGradient(w * 0.7, h * 0.2, 2, w * 0.5, h * 0.5, w * 0.62);
      lamp.addColorStop(0, '#ffe7a8');
      lamp.addColorStop(0.45, '#c98a35');
      lamp.addColorStop(1, '#2c1708');
      g.fillStyle = lamp;
      g.fillRect(0, 0, w, h);
      const plate = (ry: number, y: number, c: string) => {
        g.fillStyle = c;
        g.beginPath();
        g.ellipse(w / 2, y, w * 0.36, ry, 0, 0, Math.PI * 2);
        g.fill();
      };
      plate(8, h * 0.8, '#5a3512');
      plate(7, h * 0.77, '#e0b468');
      plate(4.5, h * 0.775, '#c4944a');
      for (let y = 0; y < h; y += 3) for (let x = (y / 3) % 2 ? 1 : 0; x < w; x += 3) px(g, 'rgba(20,10,4,.4)', x, y, 1, 1);
    });
    const glowM = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, depthWrite: false });
    const mwGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.246, 0.162), glowM);
    mwGlow.position.set(-0.075, 0.139, 0.173);
    mwGlow.visible = false;
    microwave.add(mwGlow);
    let mwClock: HTMLCanvasElement | null = null;
    const mwTex = canvasTexture(32, 12, (g, w, h) => {
      mwClock = g.canvas as HTMLCanvasElement;
      px(g, '#0c140e', 0, 0, w, h);
    });
    const mwDisplay = new THREE.Mesh(new THREE.PlaneGeometry(0.043, 0.02), new THREE.MeshBasicMaterial({ map: mwTex }));
    mwDisplay.position.set(0.131, 0.222, 0.173); // over the model's own clock
    microwave.add(mwDisplay);
    const showTime = (sec: number | null) => {
      const g = mwClock?.getContext('2d');
      if (!g) return;
      px(g, '#0c140e', 0, 0, 32, 12);
      g.fillStyle = '#6dff8a';
      g.font = 'bold 9px monospace';
      g.textAlign = 'center';
      g.fillText(sec === null ? 'END' : `0:${String(sec).padStart(2, '0')}`, 16, 9);
      mwTex.needsUpdate = true;
    };
    let mwRun: Running | null = null;
    let mwUses = 0;
    const MW_DONE = [
      ['(intercom) Was that the microwave?', "(intercom) If that was fish, I'm telling Bob."],
      ["(intercom) There's nothing in it. You microwaved nothing.", '(intercom) Bold.'],
      ['(intercom) It still smells like fish.'],
    ];
    egg(microwave, 'Microwave', () => {
      if (mwRun) {
        // opened before the ding
        mwRun.off();
        sfx.knock();
        return ["(intercom) Don't open it before it dings.", "(intercom) That's how the fish happened."];
      }
      sfx.blip();
      const snd = sfx.hum();
      const at = microwave.getWorldPosition(new THREE.Vector3());
      mwGlow.visible = true;
      const me: Running = {
        at,
        snd,
        off: () => {
          snd.stop();
          mwGlow.visible = false;
          glowM.opacity = 0;
          showTime(null);
          running.delete(me);
          mwRun = null;
        },
      };
      mwRun = me;
      running.add(me);
      const RUN = 8;
      let t = 0;
      let shown = -1;
      anims.push((dt) => {
        if (mwRun !== me) return false;
        t += dt;
        glowM.opacity = 0.9 + (opts.reduce ? 0 : Math.sin(t * 9) * 0.06);
        const left = Math.max(0, Math.ceil(RUN - t));
        if (left !== shown) showTime((shown = left));
        if (t < RUN) return true;
        me.off();
        sfx.ding();
        // the intercom has opinions once it's done
        const done = MW_DONE[Math.min(mwUses++, MW_DONE.length - 1)];
        if (wouldSay('Microwave, done', done)) speak(done, 'sam');
        talking = Math.max(talking, 3);
        return false;
      });
      return [];
    });

    // Bob's vacation, in the corner by the door (Sam: keep the room uncrowded, so it stays inside BEACH_DEPTH).
    // Try the lounger, or look at the picture too long, and for a moment you're there
    {
      const beach = beachCorner();
      beach.group.position.set(BREAK.x0 + 0.02, 0, BREAK.z1);
      scene.add(beach.group);
      block(BREAK.x0 + 0.02 + (BEACH_DEPTH - 0.1) / 2, BREAK.z1 - BEACH_LEN / 2, BEACH_DEPTH - 0.1, BEACH_LEN - 0.08);
      let away = false;
      let trips = 0;
      const go = () => {
        if (away) return [];
        away = true;
        sfx.surf();
        let t = 0;
        anims.push((dt) => {
          t += dt;
          beach.shine(Math.min(1, t / 0.9) * Math.max(0, Math.min(1, (6.2 - t) / 1.6)));
          away = t < 6.2;
          return away;
        });
        return [
          ["(intercom) That's Bob's vacation.", '(intercom) He has eleven minutes left of it.'],
          ['(intercom) The sand was a request. From Bob. To Bob.'],
          ["(intercom) You have games at home, you know. It's like a beach. Inside."],
        ][trips++ % 3];
      };
      egg(beach.lounger, 'Vacation', go);
      egg(beach.mural, 'Vacation', go);
    }

    // wall cupboards over the counter. One won't shut; push it and it comes back
    const cup = wallCupboards(1.9, 4);
    cup.group.position.set(CX, 1.5, BREAK.z0 + 0.004);
    scene.add(cup.group);
    let swinging = false;
    egg(cup.door, 'Cupboard', () => {
      if (swinging) return [];
      swinging = true;
      sfx.tick(0.5);
      let t = 0;
      let landed = false;
      const REST = 0.704 - 1.5 + 0.012; // the bottom of the sink it hangs over, from the cupboard's foot
      const FALL = Math.sqrt((cup.lip.y - REST) / 4.9);
      anims.push((dt) => {
        t += dt;
        // shut, a beat, and it swings back open
        const k = t < 0.22 ? 1 - t / 0.22 : t < 1.5 ? 0 : ease(Math.min(1, (t - 1.5) / 1.1));
        cup.door.rotation.y = cup.hinge * 0.5 * k;
        // and a packet slides out as it opens, drops in the sink, and is never seen again
        const f = t - 1.9;
        cup.loose.visible = !opts.reduce && f > 0 && f < 3;
        if (cup.loose.visible) {
          const out = Math.min(1, f / 0.3);
          const fall = Math.max(0, Math.min(f, 0.3 + FALL) - 0.3);
          cup.loose.position.set(cup.lip.x, Math.max(REST, cup.lip.y - 4.9 * fall * fall), cup.lip.z + out * 0.07 + fall * 0.12);
          cup.loose.rotation.set(fall * 9 * (f < 0.3 + FALL ? 1 : 0), 0.5 + fall * 3, 0);
          if (!landed && f >= 0.3 + FALL) {
            landed = true;
            sfx.tick(0.35);
          }
        }
        swinging = t < 4.9;
        return swinging;
      });
      return ["(intercom) That one doesn't close.", '(intercom) Yes, those are all ketchup.'];
    });

    // Sam's fridge (it came untextured, so it's painted appliance off-white here). The model is one piece, so its
    // lower door is cut off and hung on a hinge once it loads: inside is where Bob files your sealed games
    // 30% bigger than it came: a proper break-room fridge
    const FW = 0.72 * 1.3;
    const FH = 1.5 * 1.3;
    const FD = 0.7 * 1.3;
    const fx = BREAK.x1 - FW / 2 - 0.02;
    const fz = BREAK.z0 + FD / 2 + 0.02;
    const fridgeStand = new THREE.Group();
    box(FW, FH, FD, lam(0xe9e6dc), 0, FH / 2, 0, 0, fridgeStand);
    const cold = fridgeInside(fileAway(inventory.shelved.filter((i) => !i.played && !i.extra).map((i) => i.title)));
    const fridge = prop('fridge', fx, 0, fz, FW, FH, FD, 0, fridgeStand, scene, false, 0xf4f0e2, (m) => cold.fit(m, fridge));
    fridge.add(...cold.parts);
    // two things nobody remembers putting in there
    prop('garage-gardengnome', ...cold.spots.gnome, 0.13, 0.28, 0.12, -0.35, undefined, cold.inside);
    prop('party-cake', ...cold.spots.cake, 0.25, 0.2, 0.25, 0.3, undefined, cold.inside);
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
      st(38, 78, '#a3f7bf', recent[0] ? ['LAST PLAYED', recent[0].title.split(':')[0].toUpperCase().slice(0, 11), shortDate(recent[0].lastPlayed!)] : secret ? ['LAST PLAYED:', 'NONE OF', 'YOUR', 'BUSINESS'] : ['NOBODY', 'PLAYS', 'ANYTHING'], -0.07);
      st(20, 120, '#f2eedd', ['LABEL YOUR', 'FOOD.', '-MGMT'], 0.03);
    });
    // the notes above the gap are on the freezer; the ones below go with the door
    const stickyM = new THREE.MeshLambertMaterial({ map: stickyTex, transparent: true, alphaTest: 0.3 });
    const NOTES = { y0: FH / 2 + 0.02 - 0.64, h: 1.28 };
    const noteAt = (y0: number, y1: number, parent: THREE.Object3D) => {
      const geo = new THREE.PlaneGeometry(0.56, y1 - y0);
      const uv = geo.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setY(i, (y0 + uv.getY(i) * (y1 - y0) - NOTES.y0) / NOTES.h);
      const m = new THREE.Mesh(geo, stickyM);
      m.position.set(0.02, (y0 + y1) / 2, FD / 2 + 0.008).sub(parent.position);
      parent.add(m);
    };
    const freezer = new THREE.Group();
    fridge.add(freezer);
    noteAt(cold.seam, NOTES.y0 + NOTES.h, freezer);
    noteAt(NOTES.y0, cold.seam, cold.door);
    const side = fridgeSide(FD * 0.92, FH * 0.8);
    side.position.set(-FW / 2 - 0.012, FH * 0.56, -0.055); // on the side of the body, clear of the door
    side.scale.x = 0.92;
    side.rotation.y = -Math.PI / 2;
    fridge.add(side);
    {
      const hinge = cold.door.getWorldPosition(new THREE.Vector3());
      let at = 0;
      let want = 0;
      let angle = 0;
      let left = 0;
      let moving = false;
      let visits = 0;
      const swing = (to: 0 | 1) => {
        want = to;
        playClip('fridge', 1, to ? [0, 1.2] : [1.24, 2.15]);
        if (moving) return;
        moving = true;
        anims.push((dt) => {
          if (want && at >= 1) {
            // it doesn't stay open: the floor isn't level
            if ((left -= dt) <= 0) swing(0);
            return true;
          }
          at = Math.max(0, Math.min(1, at + (want ? 1 : -1) * dt * (opts.reduce ? 10 : want ? 1.5 : 2.6)));
          cold.open(ease(at), angle);
          moving = want === 1 || at > 0;
          return moving;
        });
      };
      egg(fridge, 'Fridge', () => {
        if (want) {
          swing(0);
          return [];
        }
        if (!cold.ready()) return ["(intercom) Don't open the fridge."];
        if (!at) angle = doorSwing(hinge, lastSeen);
        left = 14;
        swing(1);
        return [
          ["(intercom) Don't open the fridge.", '(intercom) Bob files your sealed games in there. So they keep.'],
          ["(intercom) It's been unplugged for years. Don't ask about the light."],
          ["(intercom) The yogurt's mine. Leave it. It's been through enough."],
          ['(intercom) The gnome was here when we got the fridge.', "(intercom) We don't discuss the gnome."],
          ["(intercom) That's Bob's birthday cake. From 2019.", "(intercom) He's saving it."],
        ][visits++ % 5];
      });
      // the bottles on the door
      const KETCHUP = [['(intercom) Bob says you can never have too much ketchup.', '(intercom) He says it a lot.'], ["(intercom) They're in order. Don't ask what order."], ["(intercom) That's twelve bottles. Ten are ketchup."], []];
      let squeezing = false;
      let squeezes = 0;
      cold.bottles.forEach((b, i) =>
        egg(b, i === 4 ? 'Blue ketchup?' : i === 9 ? 'Not ketchup' : 'Ketchup', () => {
          if (squeezing) return [];
          squeezing = true;
          left = Math.max(left, 6); // it stays open while you're at it
          sfx.squirt();
          const run = cold.squeeze(i, opts.reduce);
          anims.push((dt) => (squeezing = run(dt)));
          if (i === 4) return ["(intercom) That one's not ketchup. It gives you mana. We don't know what for."];
          if (i === 9) return ["(intercom) That's mustard. Bob calls it yellow ketchup."];
          return KETCHUP[squeezes++ % KETCHUP.length];
        }),
      );
    }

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
          top ? `(intercom) ${top.item.title}: ${Math.round(top.hours)} hours. Tallest one on the wall.` : secret ? '(intercom) Somebody painted over the marks.' : '(intercom) No marks. You never grew.',
          marks.length ? `(intercom) ${marks.filter((m) => m.hours < 1).length} of these are under an hour. They're the ones on the floor.` : secret ? '(intercom) They keep their hours to themselves.' : "(intercom) Play something and we'll measure you.",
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
    // ---- easter egg: it takes your quarter, mostly. Every third one, something drops into the tray (click it to take it)
    let coins = 0;
    const tray: THREE.Object3D[] = [];
    const SNACK_COLORS = [0xff3c38, 0xffd866, 0x5ac8fa, 0xef5dff, 0x2ed3b7];
    // Sam's snack models, in the order the machine drops them (a colored box stands in for any that didn't load)
    let snackModels: (THREE.Group | null)[] = [];
    void loadSnackModels().then((m) => (snackModels = m));
    let dropped = 0;
    // the bottom lip of the push flap, on the machine's front face
    const FLAP_X = -0.355;
    const FLAP_Y = 0.34;
    const EAT = [
      ['(intercom) It ate your quarter.', '(intercom) It does that.'],
      ['(intercom) Exact change. I told you.'],
      [],
    ];
    egg(vend, 'Vending machine', () => {
      sfx.coin();
      if (++coins % 3 !== 0 || tray.length >= 3) return EAT[(coins - 1) % EAT.length];
      window.setTimeout(() => {
        if (!alive) return;
        sfx.vend();
        // a snack in the tray at the bottom of its front (the front faces into the room, -x)
        const model = snackModels[dropped % SNACK_FILES.length];
        const slotZ = -0.2 + tray.length * 0.11;
        let snack: THREE.Object3D;
        if (model) {
          // Sam's snack, stuck halfway out of the push flap and drooping toward you
          snack = new THREE.Group();
          snack.position.set(FLAP_X, FLAP_Y, -0.22 + tray.length * 0.15);
          snack.rotation.z = 0.32;
          const s = cloneSnack(model);
          s.rotation.y = Math.PI / 2;
          s.position.x = -0.05;
          snack.add(s);
          vend.add(snack);
        } else snack = box(0.05, 0.035, 0.13, lam(SNACK_COLORS[dropped % SNACK_COLORS.length]), -0.45, 0.37, slotZ, 0, vend);
        dropped++;
        tray.push(snack);
        egg(snack, 'Snack', () => {
          sfx.crinkle();
          snack.visible = false;
          tray.splice(tray.indexOf(snack), 1);
          return [['(intercom) Best before 2004.'], ["(intercom) That's Bob's. He'll pretend it isn't."], ["(intercom) Don't eat that in the restroom."]][coins % 3];
        });
      }, 300);
      return owed(['(intercom) Wait. It worked?', '(intercom) Nobody tell Bob.']);
    });

    // the water cooler, moved back here off the sales floor: front corner by Employee of the Month, turned to
    // face the middle of the room (not the vending machine), at its own proportions (0.372 x 0.285 per meter of
    // height). Stood a touch off both walls so its corners clear them at the angle.
    const WC = { h: 1.25, x: BREAK.x1 - 0.34, z: BREAK.z1 - 0.3 };
    const wcFace = Math.atan2((BREAK.x0 + BREAK.x1) / 2 - WC.x, (BREAK.z0 + BREAK.z1) / 2 - WC.z);
    const cooler = prop('watercooler', WC.x, 0, WC.z, WC.h * 0.372, WC.h, WC.h * 0.285, wcFace, box(0.44, WC.h, 0.34, lam(0xdcd8cc), 0, WC.h / 2, 0));
    block(WC.x, WC.z, 0.5, 0.5);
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

    // the Unplayed Pizza, delivered (pizza.ts bakes it). Sam's box: a flat box whose lid sits on its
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
      pizza.box = pz;
      pizza.glow = new THREE.PointLight(0xffe2b0, 0, 0.9, 1.6);
      pizza.glow.position.set(0, 0.42, 0);
      pz.add(pizza.glow);
      pizza.lidOpen = LID_OPEN;
      const pie = buildPizza({
        slices: pizzaSlices(inventory),
        reduce: opts.reduce,
        seed: inventory.owned * 11 + 5,
        onDrop: () => sfx.plop(),
      });
      pizza.pie = pie;
      pz.add(pie.group);
      pie.parts.forEach((objs, slice) => objs.forEach((o) => click(o, { kind: 'pizza-slice', slice })));
      click(pz, { kind: 'pizza' });
    }
    block(tx, tz, 0.8, 0.8);

    // Employee of the Month: your most-played game, framed. Click it to pick the game up.
    const best = secret ? undefined : [...inventory.shelved].filter((i) => !i.extra).sort((a, b) => b.playtimeMinutes - a.playtimeMinutes)[0];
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
      g.fillText(best ? best.title.split(':')[0].toUpperCase().slice(0, 14) : secret ? 'NAME WITHHELD' : 'NOBODY', w / 2, 56);
      g.fillStyle = '#ffd866';
      g.fillText(best ? `${Math.round(best.playtimeMinutes / 60)} HOURS` : secret ? 'PRIVATE' : 'VACANT', w / 2, 62);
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
      if (!rows.length) g.fillText(secret ? 'PRIVATE.' : 'NOBODY. EVER.', 6, 32);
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
        recent[0] ? `(intercom) Last shift: ${recent[0].title}, ${shortDate(recent[0].lastPlayed!).slice(0, 3)} ${Number(shortDate(recent[0].lastPlayed!).slice(3))}.` : secret ? '(intercom) The schedule is private this month.' : '(intercom) The schedule is blank. Like your calendar.',
        secret ? "(intercom) Don't ask." : "(intercom) That's the whole staff schedule. It's just you.",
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
  const zone = (rect: Rect, at: Array<[number, number]>, full: number, sensorAt: [number, number], drop = 0) => {
    const tubes = at.map(([x, z]) => {
      const t = drop ? plane(0.24, 1.2, offM, x, H - drop, z) : plane(0.6, 1.2, offM, x, H - 0.005, z);
      t.rotation.x = Math.PI / 2;
      if (drop) {
        // a shop light on two chains, in place of a panel in a ceiling that isn't there
        const k = partsKit();
        k.box(0.12, 0.05, 1.24, 0xd9dadd, x, H - drop + 0.075, z);
        [-1, 1].forEach((s) => {
          k.put(new THREE.BoxGeometry(0.15, 0.008, 1.24), 0xf0f0ea, x + s * 0.12, H - drop + 0.045, z, 0, 0, s * -0.42);
          k.box(0.008, drop - 0.1, 0.008, 0x8b8f97, x, H - drop / 2 + 0.05, z + s * 0.5);
        });
        scene.add(k.done());
      }
      return t;
    });
    const lights = at.map(([x, z]) => {
      const l = new THREE.PointLight(0xf2f4e8, 0, 6.5, 1.4);
      l.position.set(x, H - 0.3 - drop * 0.8, z);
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
  ], 6.5, [-1.3, -2.5], 0.32);
  // ---- along the top of the hall: conduit to the sensors, a water line that sweats, the sprinklers
  {
    const k = partsKit();
    k.pipe([[-hw + 0.07, 0.0, -9.62], [-hw + 0.07, H - 0.12, -9.62], [-hw + 0.07, H - 0.12, 0]], 0.036, 0xc9c2ac);
    k.pipe([[-hw + 0.15, H - 0.09, -L], [-hw + 0.15, H - 0.09, 0]], 0.018, 0x9aa0a8);
    k.pipe([[-hw + 0.03, 1.78, -4.6], [-hw + 0.03, H - 0.05, -4.6], [-hw + 0.15, H - 0.05, -4.6]], 0.016, 0x9aa0a8); // down to the breakers
    k.pipe([[hw - 0.11, H - 0.1, -L], [hw - 0.11, H - 0.1, 0]], 0.026, 0xb23a2c);
    for (let z = -0.7; z > -L; z -= 1.55) {
      k.box(0.16, 0.014, 0.03, 0x6a6e75, -hw + 0.09, H - 0.055, z);
      k.box(0.05, 0.05, 0.02, 0x6a6e75, -hw + 0.07, H - 0.12, z);
      k.box(0.014, 0.07, 0.03, 0x6a6e75, hw - 0.11, H - 0.04, z);
    }
    [-2.4, -5.9, -9.2].forEach((z) => {
      k.put(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 6), 0xc8b070, hw - 0.11, H - 0.15, z);
      k.put(new THREE.CylinderGeometry(0.028, 0.028, 0.006, 10), 0xc8b070, hw - 0.11, H - 0.18, z);
    });
    [-3.35, -6.75].forEach((z) => k.box(0.1, 0.1, 0.06, 0x9aa0a8, -hw + 0.15, H - 0.09, z));
    // corner guards on the stockroom doorway side, chewed up by the pallet jack
    k.pipe([[-hw + 0.07, 0.02, -9.62], [-hw + 0.07, 0.1, -9.62]], 0.06, 0xa8a08a);
    scene.add(k.done());
  }
  ([[-hw, hw, -L, 0], [STOCK.x0, STOCK.x1, STOCK.z0, STOCK.z1], [LOO.x0, LOO.x1, LOO.z0, LOO.z1], [BREAK.x0, BREAK.x1, BREAK.z0, BREAK.z1]] as Rect[]).forEach((rc, i) => scene.add(roomShade(rc, obstacles, i ? 0.4 : 0.26)));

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
      if (pizza.target === 1) return;
      pizza.target = 1;
      pizza.pie?.puff(); // seven years of dust
    },
    liftSlice: (slice) => pizza.pie?.lift(slice) ?? false,
    pointSlice: (slice) => pizza.pie?.point(slice),
    pizzaPoints() {
      const box = pizza.box!;
      box.updateMatrixWorld(true);
      const center = box.localToWorld(new THREE.Vector3(0, 0.024, 0));
      // looking down from over the doorway side, the lid at the top of the picture
      const back = box.localToWorld(new THREE.Vector3(0, 0, -1)).sub(box.getWorldPosition(new THREE.Vector3())).normalize();
      const eye = center.clone().addScaledVector(back, -0.07);
      eye.y += 0.47;
      return { center, radius: PIE_R, eye, up: back, slices: (pizza.pie?.mids ?? []).map((m) => box.localToWorld(m.clone())) };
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
      zones.forEach((zn) => {
        const [a, b, c, d] = zn.rect;
        if (x >= a - 0.3 && x <= b + 0.3 && z >= c - 0.3 && z <= d + 0.3) trigger(zn);
      });
    },
    update(dt) {
      // easter eggs: one-off animations, and running things getting quieter the further off you are
      for (let i = anims.length - 1; i >= 0; i--) if (!anims[i](dt)) anims.splice(i, 1);
      if (lastSeen) {
        const [px0, pz0] = lastSeen;
        running.forEach((r) => r.snd.level(Math.max(0, Math.min(1, 1.15 - Math.hypot(px0 - r.at.x, pz0 - r.at.z) / 5))));
      }
      pizza.pie?.update(dt);
      if (pizza.t !== pizza.target) {
        pizza.t = Math.min(pizza.target, pizza.t + dt * (opts.reduce ? 10 : 1.8));
        const angle = pizza.lidOpen * ease(pizza.t);
        pizza.hinges.forEach((h) => (h.rotation.x = angle));
        if (pizza.glow) pizza.glow.intensity = 0.4 * ease(pizza.t);
      }
      swings.forEach((sw) => {
        if (sw.open === sw.target) return;
        const step = dt * (opts.reduce ? 10 : 1.6);
        sw.open = sw.target > sw.open ? Math.min(1, sw.open + step) : Math.max(0, sw.open - step);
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
    quiet() {
      quietAll();
    },
    dispose() {
      alive = false;
      quietAll();
      cleanups.forEach((f) => f());
      disposeScene(scene);
      sheetGeo.dispose();
      sheetM.dispose();
    },
  };
  return stageApi;
}
