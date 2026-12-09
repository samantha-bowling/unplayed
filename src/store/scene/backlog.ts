import * as THREE from 'three';
import { disposeScene, type Stage } from '../engine/pixelRenderer';
import { canvasTexture, coverTexture, px } from '../engine/textures';
import { aisleSignTexture, carpetTexture, laminateTexture, pegboardTexture, repeatOf, wainscotTexture, wallPaintTexture } from '../engine/surfaces';
import { loadCover } from '../engine/shelfArt';
import { CRT_GLASS, loadProp } from '../engine/props';
import { sfx } from '../engine/sfx';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seeded } from '../lib/picker';
import { dustGrade } from '../lib/dustGrade';
import type { Inventory, StoreItem } from '../data/inventory';
import { addBacklogToys, type Toy } from './backlogToys';
import type { Readable } from '../engine/readable';
import { speak } from '../engine/speech';
import { moodLabel, pedestalPick, sortIntoWhyRooms, topMoodOf, WHY_ROOM_AGE, WHY_ROOMS, yearAisles, type WhyRoomId } from '../lib/backlogRooms';
import { buildOceanDome, buildRotundaCenter, type OceanDome, type RotundaCenter } from './rotundaCenter';
import { buildGreatLibrary, LIBRARY_ANTEROOM_D, type DriveFrame, type GreatLibrary, type StairStep } from './greatLibrary';
import { drawBlankEnvelope, drawPostageLabel, envelopeBackTex, envelopeFrontTex, inkMark, neonTex, poDoorTex, postmarkWallTex, scaleDialTex, sheetFor, STAMPS, stampSheetTex, WORM_STAMP, type PostageInfo } from './mailroomArt';
import { libraryCounts, type CrowdCounts } from '../data/libraryCounts';
import { cloneSnack, loadSnackModels, SNACK_FILES } from './snackModels';

/**
 * The Backlog (Phase 2 Architecture):
 * Employee Hall EXIT -> Non-descript 90s Liminal Lobby (Madame Poussière + Admin Reception Window)
 * -> Funneling Entry Wedge (wide -> narrows toward the center)
 * -> Octagonal Library-Card Rotunda (walls built from stacked game-box bricks of your Steam library)
 * -> 6 Wedge-Shaped Year Rooms radiating around the Rotunda, connected in a Non-Euclidean Folded-Space
 *    Ring where the Inchworm crawls endlessly in a circle
 * -> North: the Great Unplayed Library (greatLibrary.ts), whose back bookcase is the way out.
 */
export interface BacklogOptions {
  inventory: Inventory;
  seed?: number;
  controlled?: boolean;
  maxRooms?: number;
  /** Reduced motion: readings run quicker. */
  reduce?: boolean;
  /** The Great Unplayed Library past the north door (default on); 'sample' skips the database (previews). */
  library?: boolean | 'sample';
  /** Which games are yours, for the library (a visit passes the visitor's own; default: the inventory). */
  owns?: (appId: number) => boolean;
}

/** [x0, x1, z0, z1] on the floor. */
type Rect = [number, number, number, number];
/** Oriented bounding box on the floor (cx, cz, halfW, halfD, rotY). */
type OBB = { cx: number; cz: number; hw: number; hd: number; cos: number; sin: number; bigOnly?: boolean };

export const BACKLOG_ROOM = { w: 9, d: 11, h: 2.7 };
const ROOM = BACKLOG_ROOM;
export const BACKLOG_LOBBY_D = 6.4;
const LOBBY_W = 8.4;
const VESTIBULE_D = 1.8; // short vestibule behind the Lobby's far wall so Bob's reception office has 1.8m depth!
const HALL_DOOR_X = -1.65; // Lobby far-wall door to the Rotunda Hall (left of Bob's reception window)

// Polar Wheel Geometry (8 identical 45° sectors around (0, CZ))
// The Rotunda is grand: 24 m across the flats, marble walls 9.5 m high, then a stained-glass dome on top.
// Each year room is two "bands" deep (BAND = the old room's depth): the first band keeps the old layout
// (and the Inchworm's ring), the second gets its own shelves and the room's poster and pedestal.
const APOTHEM_IN = 12.0; // inner octagonal Rotunda flat-wall distance
const BAND = 7.6; // one band of a year room, rotunda wall to outer wall in the old (small) Backlog
const BAND_IN = 5.0; // where the old room layout's coordinates started (contents are laid out from here)
const APOTHEM_OUT = APOTHEM_IN + 2 * BAND; // 27.2: outer ring flat-wall distance
const R_IN = APOTHEM_IN / Math.cos(Math.PI / 8); // ~12.99m
const R_OUT = APOTHEM_OUT / Math.cos(Math.PI / 8); // ~29.44m
const R_RING = APOTHEM_IN - BAND_IN + 9.1; // 16.1: radial doorway & circular Inchworm ring radius (in band 0)
const RING_DOOR_HALF = 0.92; // 1.84m wide radial doorways
const ROT_H = 9.5; // marble walls; the dome rises another R_IN above them
const PIT_R = 4.6; // the round hole in the Rotunda floor (open sky below)
const RAIL_R = PIT_R + 0.45; // the brass rail round it
const ENTRY_HALL_W = 2.4; // the plain hallway from the second door to the Rotunda
// every ordinary door in the Backlog is the same size, and the door model is fitted to it exactly
const DOOR_W = 0.96;
const DOOR_H = 2.08;
/** A metal lining round an ordinary doorway cut through a thick wall (the Rotunda's), so no stone shows round the door. */
const DOOR_LINER = 0.04;
const WEDGE_H = 5.0; // ceiling height of the wedge rooms (the grand doors are 4.6 m)
const GRAND_DOOR_H = 4.6;
const GRAND_DOOR_HALF = 1.3; // half the grand doorway's width
// the grand door model's round top, measured off the model (height / door height, from the edge to the middle in
// steps of 1/20 of its width): straight sides up to the springline, then the curve
const ARCH_PROFILE = [0.713, 0.818, 0.865, 0.893, 0.923, 0.942, 0.954, 0.971, 0.984, 0.994, 1.0];
const ARCH_SPRING = GRAND_DOOR_H * ARCH_PROFILE[0];
/** The top of the grand doorway at x (-1..1 across it), with a hair of clearance over the door. */
const archTop = (u: number) => {
  const f = (1 - Math.abs(u)) * 10;
  const i = Math.min(9, Math.floor(f));
  return GRAND_DOOR_H * (ARCH_PROFILE[i] + (ARCH_PROFILE[i + 1] - ARCH_PROFILE[i]) * (f - i)) + 0.025;
};
const CZ = -BACKLOG_LOBBY_D - VESTIBULE_D - APOTHEM_OUT; // -35.4m (South Entry Wedge meets vestibule at z = -8.2!)

/** Where you enter the Backlog: inside the Liminal Lobby, centered on the emergency exit door. */
export const BACKLOG_ENTRY: [number, number] = [0, -0.95];
/** The jump bar's Rotunda stop: just inside its south wall (where the hallway from the Lobby comes in), facing across the pit. */
export const BACKLOG_ROTUNDA: [number, number] = [0, CZ + APOTHEM_IN - 1.2];
/** The jump bar's Library stop: in its anteroom, facing the arch. */
export const BACKLOG_LIBRARY: [number, number] = [0, CZ - APOTHEM_IN - 0.3 - LIBRARY_ANTEROOM_D + 2.0];
/** Bob's place in the Lobby: in the office chair behind the reception desk, facing the window. */
export const BACKLOG_BOB: [number, number] = [2.45, -BACKLOG_LOBBY_D - 1.23];

/** A seat in the Lobby's waiting area: where your eyes are sitting down, and where you stand back up. */
export interface LobbySeat {
  x: number;
  z: number;
  standX: number;
  standZ: number;
}
export type ReceptionEvent = { type: 'bell' } | { type: 'ticket' } | { type: 'seat'; seat: number };
/** Bob's reception, for the backroom to run the take-a-number routine with. */
export interface Reception {
  /** Just inside his office door, where he comes in. */
  door: [number, number];
  /** Where he stands before sitting down: the sit-down clip steps him back into the chair. */
  standAt: [number, number];
  /** The chair (his holder sits here, facing the window). */
  chair: [number, number];
  seats: LobbySeat[];
  /** The hanging CRT (it plays NOW SHOWING), for the look of the room: where it hangs. */
  screen: [number, number, number];
  setDoor(open: boolean): void;
  setWindow(open: boolean): void;
  setServing(n: number): void;
  /** A ticket hanging out of the dispenser (there's one to take). */
  setTicket(out: boolean): void;
  /** Your member file on its clipboard at the right end of the ledge (click it to read it again); null takes it away. */
  setPaperwork(read: Readable | null): void;
  /** Set by the backroom: the bell, the ticket, a seat. */
  on?: (e: ReceptionEvent) => void;
}
export const BACKLOG_PALLET: [number, number] = [0, CZ];

// 6 Year Room sector center angles (atan2(x, z - CZ)): SW, W, NW (newest->mid), NE, E, SE (mid->oldest)
const YEAR_ANGLES = [-Math.PI / 4, -Math.PI / 2, (-3 * Math.PI) / 4, (3 * Math.PI) / 4, Math.PI / 2, Math.PI / 4];

/** Bob spawn spots in world coords (1 in Rotunda + 1 inside each of the 6 year wedges). */
export const BACKLOG_BOB_SPOTS: Array<[number, number]> = [
  BACKLOG_BOB,
  ...YEAR_ANGLES.map((a): [number, number] => [Math.sin(a) * (APOTHEM_IN + 2.2), CZ + Math.cos(a) * (APOTHEM_IN + 2.2)]),
];

/**
 * Bob's beat in a room that has a machine (Sam: "he always beats you there"): the loop he walks (world x, z),
 * what he carries, where the machine is, and its run clock so he can react to it.
 */
export interface BobBeat {
  path: Array<[number, number]>;
  prop: THREE.Object3D;
  machine: [number, number];
  run(): number;
  /** What he says when you find him: what this room is (Sam: say it somewhere; Bob says it). */
  greet: string[];
}

export interface BacklogStage extends Stage {
  year: string;
  years: string[];
  bounds: Rect;
  obstacles: Rect[];
  exits: THREE.Object3D[];
  toys: Toy[];
  exitPoint: THREE.Vector2;
  /** Analytic collision for the Lobby, Rotunda, 8 Wedges, and Planetarium. */
  blocked(x: number, z: number, r: number): boolean;
  /** Non-Euclidean fold-seam check: wraps pos across the North/South fold and returns camera yaw delta (radians). */
  portal(pos: THREE.Vector3): number;
  /** Which year room index (0..N-1) the player is in, or -1 if in Lobby / Entry / Rotunda / Planetarium. */
  roomOf(x: number, z: number): number;
  /** Bob's beat in room `ri`, if that room has one. */
  bobBeat(ri: number): BobBeat | null;
  /** How big you should be here: small next to an open secret door, 1 everywhere else. */
  shrinkFor(x: number, z: number): number;
  /** Check in with Bob at reception: buzzes open the Rotunda Hall door (returns true on first check-in). */
  checkIn(): boolean;
  /** Whether the player has checked in with Bob at reception yet. */
  isCheckedIn(): boolean;
  /** Bob's office, the window, the ticket dispenser, the NOW SERVING screen and the waiting area. */
  reception: Reception;
  /** Update visibility & lighting for the player's current world position. */
  focus(z: number, x?: number): void;
  /** Set by the backroom: the hatch to the planetarium (down) or its stairs (up) was used. */
  onStairs?: (down: boolean) => void;
  /** Down in the planetarium under the Rotunda (or back up). */
  setBelow(below: boolean): void;
  /** Where the stairs put you, in world space, and the floor height there. */
  stairsTo(down: boolean): { x: number; z: number; yaw: number; floor: number };
  /** The Great Unplayed Library past the north door (null when it's off). */
  library: GreatLibrary | null;
  /** A scripted move in progress (the library walking you somewhere): where you are this frame. Moving breaks a walk. */
  drive(dt: number, interrupt: boolean): DriveFrame | null;
  /** The library's spiral stairs take your step while you're on one (null: walk as usual). */
  step(x: number, z: number, mx: number, mz: number): StairStep | null;
}

const DUST = new THREE.Color(0xa49fb2);
/** 2024 -> MMXXIV */
const roman = (n: number) => {
  const map: Array<[number, string]> = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, r] of map) while (n >= v) {
    out += r;
    n -= v;
  }
  return out;
};
const wrapAngle = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
};

export function buildBacklog(opts: BacklogOptions): BacklogStage {
  const rnd = seeded(opts.seed ?? Date.now());
  // counted games only: hidden ones stay in the stockroom, and extras aren't games
  const all = opts.inventory.counted;
  const byYear = new Map<string, StoreItem[]>();
  all.forEach((i) => {
    const y = i.releaseDate?.slice(0, 4);
    if (y) byYear.set(y, [...(byYear.get(y) ?? []), i]);
  });

  // Group into up to 6 contiguous year buckets so large libraries never skip years!
  let rawYears = [...byYear.entries()].filter(([, items]) => items.some((i) => !i.played)).map(([y]) => y);
  if (!rawYears.length) rawYears = [...byYear.keys()];
  if (!rawYears.length) rawYears = ['1997'];
  rawYears.sort((a, b) => b.localeCompare(a));

  const cap = Math.min(6, Math.max(1, opts.maxRooms ?? 6));
  const buckets: Array<{ label: string; items: StoreItem[] }> = [];
  if (rawYears.length <= cap) {
    rawYears.forEach((y) => buckets.push({ label: y, items: byYear.get(y) ?? [] }));
  } else {
    for (let i = 0; i < cap; i++) {
      const s = Math.floor((i * rawYears.length) / cap);
      const e = Math.floor(((i + 1) * rawYears.length) / cap);
      const slice = rawYears.slice(s, Math.max(s + 1, e));
      const label = slice.length > 1 ? `${slice[slice.length - 1]}-${slice[0].slice(2)}` : slice[0];
      const items = slice.flatMap((y) => byYear.get(y) ?? []);
      buckets.push({ label, items });
    }
  }
  // the year buckets still drive the orrery's rings; the six rooms sort the backlog by why it's waiting
  const whyItems = sortIntoWhyRooms(all.filter((i) => !i.played));
  const N = WHY_ROOMS.length;
  const years = WHY_ROOMS.map((r) => r.name);

  const grade = opts.inventory.total ? dustGrade(opts.inventory) : null;
  const maxFade = { A: 0.55, B: 0.65, C: 0.75, D: 0.85, F: 0.95 }[grade?.grade ?? 'C'];
  const avgDust = Math.round(grade?.average ?? 0);

  const scene = new THREE.Scene();
  const hazeCol = 0xb3aebf;
  scene.background = new THREE.Color(hazeCol);
  scene.fog = new THREE.Fog(hazeCol, 9, 28);
  const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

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
  const obbs: OBB[] = [];
  const addOBB = (cx: number, cz: number, hw: number, hd: number, ry: number, bigOnly = false) => {
    obbs.push({ cx, cz, hw, hd, cos: Math.cos(ry), sin: Math.sin(ry), bigOnly });
  };
  const exits: THREE.Object3D[] = [];
  const rooms: THREE.Group[] = [];
  const roomEras: Array<'receiving' | 'clearance' | 'archive'> = [];
  const roomGenreColors: number[] = [];
  const aisleColorByGenre = new Map(opts.inventory.aisles.map((a) => [a.genre, a.color]));
  const motes: Array<{ pts: THREE.Points; base: Float32Array }> = [];
  const staticMats: THREE.ShaderMaterial[] = [];
  /** TV static (every side door is a set full of it), animated by the stage's clock. */
  const makeStatic = () => {
    const mat = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 } },
      side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float t; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 cell = floor(vUv * vec2(48.0, 64.0));
          float n = h(cell + floor(t * 24.0) * vec2(7.13, 3.71));
          float roll = smoothstep(0.0, 0.08, abs(fract(vUv.y - t * 0.35) - 0.5));
          float scan = 0.78 + 0.22 * step(0.5, fract(vUv.y * 96.0));
          vec3 col = vec3(n) * scan * (0.55 + 0.45 * roll);
          col = mix(col, vec3(0.55, 0.62, 0.95) * n, 0.25);
          gl_FragColor = vec4(pow(col, vec3(2.2)), 1.0);
        }`,
    });
    staticMats.push(mat);
    return mat;
  };
  const spinners: THREE.Object3D[] = [];
  const flickers: Array<{ mat: THREE.MeshBasicMaterial; on: number; off: number; room: THREE.Group; phase: number; rate: number; harsh: boolean }> = [];
  const heroStands: Array<{ box: THREE.Object3D; room: THREE.Group; baseY: number; phase: number }> = [];
  const heroToys: Toy[] = [];
  /** The north door opens on the Great Unplayed Library (its own module; this file only hooks it in). */
  const LIBRARY = opts.library !== false;
  const pedestalSlots: Array<{ group: THREE.Group; fallback: THREE.Group }> = [];
  const covers = new Map<string, THREE.MeshLambertMaterial>();
  let alive = true;
  /** Sam's standard door, fitted to an ordinary doorway (DOOR_W x DOOR_H) on its hinge pivot; `dir` is the way the
   * leaf runs from the hinge (+1: +x, -1: -x). The stand-ins hide once it lands. */
  // The model's hinges are on its own x = 0 side, its handle at the far end. A door hinged on its right
  // (dir -1, swinging toward -x) gets the model mirrored, so the handle is away from the hinge there too.
  const standardDoor = (pivot: THREE.Group, dir: 1 | -1, standIns: THREE.Object3D[], tint = 0xeae4d6) =>
    loadProp(`${import.meta.env.BASE_URL}models/props/door-standard.glb`, {
      fit: { min: [0.005, 0.012, -0.035], max: [DOOR_W - 0.005, DOOR_H - 0.005, 0.035] },
      tint,
    }).then((m) => {
      if (!m || !alive) return;
      standIns.forEach((o) => (o.visible = false));
      if (dir > 0) return void pivot.add(m);
      const flip = new THREE.Group();
      flip.scale.x = -1;
      flip.add(m);
      pivot.add(flip);
    });
  const WAINSCOT = 0.95;

  // Shared geometry cache
  const boxGeos = new Map<string, THREE.BoxGeometry>();
  const planeGeos = new Map<string, THREE.PlaneGeometry>();
  const customGeos: THREE.BufferGeometry[] = [];
  const boxGeo = (w: number, h: number, d: number) => {
    const key = `${w.toFixed(3)}x${h.toFixed(3)}x${d.toFixed(3)}`;
    let g = boxGeos.get(key);
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d);
      boxGeos.set(key, g);
    }
    return g;
  };
  const planeGeo = (w: number, h: number) => {
    const key = `${w.toFixed(3)}x${h.toFixed(3)}`;
    let g = planeGeos.get(key);
    if (!g) {
      g = new THREE.PlaneGeometry(w, h);
      planeGeos.set(key, g);
    }
    return g;
  };
  const sharedFlagGeo = new THREE.ConeGeometry(0.14, 0.28, 3);
  const sharedBunnyGeo = new THREE.IcosahedronGeometry(1, 0);

  /** Builds a flat horizontal trapezoidal wedge quad (floor or ceiling) in local sector coords (+Z = outward from Rotunda). */
  const wedgeQuad = (zIn: number, zOut: number, flipDown = false) => {
    const t = Math.tan(Math.PI / 8);
    const w0 = zIn * t;
    const w1 = zOut * t;
    const g = new THREE.BufferGeometry();
    const verts = flipDown
      ? new Float32Array([-w0, 0, zIn, w0, 0, zIn, w1, 0, zOut, -w0, 0, zIn, w1, 0, zOut, -w1, 0, zOut])
      : new Float32Array([-w0, 0, zIn, w1, 0, zOut, w0, 0, zIn, -w0, 0, zIn, -w1, 0, zOut, w1, 0, zOut]);
    const uvs = flipDown
      ? new Float32Array([0.3, 0, 0.7, 0, 1, 1, 0.3, 0, 1, 1, 0, 1])
      : new Float32Array([0.3, 0, 1, 1, 0.7, 0, 0.3, 0, 0, 1, 1, 1]);
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    customGeos.push(g);
    return g;
  };
  const wedgeFloorGeo = wedgeQuad(APOTHEM_IN, APOTHEM_OUT, false);
  const wedgeCeilGeo = wedgeQuad(APOTHEM_IN, APOTHEM_OUT, true);

  const cobwebTex = canvasTexture(96, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(224,220,234,0.62)';
    g.lineWidth = 1.2;
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * (Math.PI / 2);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * w, Math.sin(a) * h);
      g.stroke();
    }
    for (let r = 16; r < w; r += 16) {
      g.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * (Math.PI / 2);
        const sag = i % 2 === 1 ? r * 0.88 : r;
        const x = Math.cos(a) * sag;
        const y = Math.sin(a) * sag;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
  });
  const cobwebMat = new THREE.MeshBasicMaterial({ map: cobwebTex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
  const hazardTex = canvasTexture(64, 16, (g, w, h) => {
    px(g, '#f2c738', 0, 0, w, h);
    g.fillStyle = '#1b1c22';
    for (let x = -16; x < w + 16; x += 16) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 8, 0);
      g.lineTo(x + 2, h);
      g.lineTo(x - 6, h);
      g.closePath();
      g.fill();
    }
  });
  hazardTex.wrapS = hazardTex.wrapT = THREE.RepeatWrapping;

  const getCoverMat = (item: StoreItem, f: number, tintHex: number) => {
    const key = `${item.appId}:${Math.round(f * 10)}`;
    let face = covers.get(key);
    if (!face) {
      const made = lam(tintHex, { map: ft(coverTexture(item, 0x6d6a7a), f) });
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
    return face;
  };

  // ============================================================================
  // 1. NON-DESCRIPT 90s LIMINAL LOBBY (z = 0 to -BACKLOG_LOBBY_D, x = -4.2..+4.2)
  // ============================================================================
  const lobby = new THREE.Group();
  scene.add(lobby);
  let checkedIn = false;
  let hallDoorTarget = 0; // 0 = closed/locked, 1 = buzzed open
  let hallDoorT = 0;
  // the vestibule's far door, into the long carpeted hall (closed until you open it)
  let hall2Pivot: THREE.Group | null = null;
  let hall2T = 0;
  let hall2Target = 0;
  let hallDoorPivot: THREE.Group | null = null;
  // Bob's reception: his office door, the sliding pane, the screen and the dispenser (built in the Lobby below)
  let bobDoorPivot: THREE.Group | null = null;
  let bobDoorT = 0;
  let bobDoorTarget = 0;
  let paneSlider: THREE.Group | null = null;
  let paneT = 0;
  let paneTarget = 0;
  const PANE_OPEN = 0.95;
  let drawServing: ((n: number) => void) | null = null;
  const lobbyTicks: Array<(dt: number, t: number) => void> = [];
  let paperwork: ((read: Readable | null) => void) | null = null;
  let ticketTongue: THREE.Object3D | null = null;
  const reception: Reception = {
    door: [3.35, -BACKLOG_LOBBY_D - 1.45],
    standAt: [BACKLOG_BOB[0], BACKLOG_BOB[1] + 0.47],
    chair: BACKLOG_BOB,
    seats: [
      { x: 1.95, z: -0.55, standX: 1.95, standZ: -1.3 },
      { x: 3.72, z: -2.45, standX: 2.95, standZ: -1.6 },
      { x: 0.88, z: -2.45, standX: 0.6, standZ: -1.6 },
      { x: 2.05, z: -3.75, standX: 1.3, standZ: -4.45 },
    ],
    screen: [-3.55, ROOM.h - 0.5, -5.75],
    setDoor: (open) => {
      bobDoorTarget = open ? 1 : 0;
      if (open) sfx.knock();
    },
    setWindow: (open) => {
      paneTarget = open ? 1 : 0;
      sfx.rustle();
    },
    setServing: (n) => drawServing?.(n),
    setTicket: (out) => {
      if (ticketTongue) ticketTongue.visible = out;
    },
    setPaperwork: (read) => paperwork?.(read),
  };
  const checkIn = () => {
    if (checkedIn) return false;
    checkedIn = true;
    hallDoorTarget = 1;
    sfx.knock();
    return true;
  };
  {
    const lAdd = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      lobby.add(m);
      return m;
    };
    const lFloorTex = canvasTexture(64, 64, (g, w, h) => {
      px(g, '#cfc6b2', 0, 0, w, h);
      for (let i = 0; i < 180; i++) {
        const c = ['#bfb59e', '#ddd5c2', '#a89f8c', '#9c927e'][i % 4];
        px(g, c, Math.floor(rnd() * w), Math.floor(rnd() * h), 2, 2);
      }
      px(g, '#b6ac98', 0, 0, w, 1);
      px(g, '#b6ac98', 0, 0, 1, h);
    });
    lFloorTex.wrapS = lFloorTex.wrapT = THREE.RepeatWrapping;
    lFloorTex.repeat.set(LOBBY_W / 0.55, BACKLOG_LOBBY_D / 0.55);

    const lWallTex = canvasTexture(64, 64, (g, w, h) => {
      px(g, '#ddd4be', 0, 0, w, h);
      for (let x = 0; x < w; x += 8) px(g, '#d5cbb4', x, 0, 2, h);
      for (let i = 0; i < 90; i++) px(g, '#cbc1aa', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
    });
    lWallTex.wrapS = lWallTex.wrapT = THREE.RepeatWrapping;
    const lPaintM = (len: number, h: number) => lam(0xffffff, { map: repeatOf(lWallTex, len / 0.9, h / 0.9) });
    const lWainsM = (len: number) => lam(0xc8b8a4, { map: repeatOf(baseWains, len / 0.4, 1) });
    const lRailM = lam(0x8e794c);

    const lf = lAdd(planeGeo(LOBBY_W, BACKLOG_LOBBY_D), lam(0xffffff, { map: lFloorTex }), 0, 0, -BACKLOG_LOBBY_D / 2);
    lf.rotation.x = -Math.PI / 2;
    const lc = lAdd(planeGeo(LOBBY_W, BACKLOG_LOBBY_D), lam(0xffffff, { map: repeatOf(baseCeil, LOBBY_W / 0.6, BACKLOG_LOBBY_D / 0.6) }), 0, ROOM.h, -BACKLOG_LOBBY_D / 2);
    lc.rotation.x = Math.PI / 2;

    const lWallSeg = (len: number, cx: number, cz: number, ry: number) => {
      if (len <= 0.01) return;
      lAdd(planeGeo(len, ROOM.h - WAINSCOT - 0.05), lPaintM(len, ROOM.h - WAINSCOT), cx, WAINSCOT + 0.05 + (ROOM.h - WAINSCOT - 0.05) / 2, cz, ry);
      lAdd(planeGeo(len, 0.05), lRailM, cx, WAINSCOT + 0.025, cz, ry);
      lAdd(planeGeo(len, WAINSCOT), lWainsM(len), cx, WAINSCOT / 2, cz, ry);
    };

    // Left & Right Lobby walls (both solid)
    lWallSeg(BACKLOG_LOBBY_D, -LOBBY_W / 2, -BACKLOG_LOBBY_D / 2, Math.PI / 2);
    lWallSeg(BACKLOG_LOBBY_D, LOBBY_W / 2, -BACKLOG_LOBBY_D / 2, -Math.PI / 2);

    // Hollow-metal door frame helper (matches hall.ts: two jambs, head, inner stop bead & casing lip)
    const jambM = lam(0x5d646c);
    const doorFrame = (x: number, z: number, ry: number, w: number, h: number, wallZ = 0) => {
      const fr = new THREE.Group();
      fr.position.set(x, 0, z);
      fr.rotation.y = ry;
      lobby.add(fr);
      const F = 0.065; // face width
      const D = 0.16; // depth through the wall
      const zz = wallZ + 0.03;
      const fBox = (bw: number, bh: number, bd: number, bx: number, by: number, bz: number) => {
        const m = new THREE.Mesh(boxGeo(bw, bh, bd), jambM);
        m.position.set(bx, by, bz);
        fr.add(m);
      };
      [-1, 1].forEach((s) => {
        fBox(F, h + F, D, s * (w / 2 + F / 2), (h + F) / 2, zz);
        fBox(0.02, h, 0.03, s * (w / 2 - 0.01), h / 2, wallZ - 0.01); // stop bead
        fBox(0.025, h + F + 0.025, 0.012, s * (w / 2 + F + 0.0125), (h + F + 0.025) / 2, zz + D / 2 - 0.006); // casing lip
      });
      fBox(w + F * 2, F, D, 0, h + F / 2, zz);
      fBox(w, 0.02, 0.03, 0, h - 0.01, wallZ - 0.01);
      fBox(w + F * 2 + 0.05, 0.025, 0.012, 0, h + F + 0.0125, zz + D / 2 - 0.006);
      return fr;
    };

    // Front wall (z = 0, behind you): real 3D emergency exit door in hollow-metal jamb + real 3D EXIT sign!
    const eDoorW = 0.96;
    const eDoorH = 2.08;
    const frontLeft = LOBBY_W / 2 - eDoorW / 2;
    lWallSeg(frontLeft, -eDoorW / 2 - frontLeft / 2, 0, Math.PI);
    lWallSeg(frontLeft, eDoorW / 2 + frontLeft / 2, 0, Math.PI);
    lAdd(planeGeo(eDoorW, ROOM.h - eDoorH), lPaintM(eDoorW, ROOM.h - eDoorH), 0, eDoorH + (ROOM.h - eDoorH) / 2, 0, Math.PI);
    doorFrame(0, 0, Math.PI, eDoorW, eDoorH, 0);
    // Clickable emergency exit door back to Employee Hall
    const exitDoorHit = lAdd(boxGeo(eDoorW, eDoorH, 0.14), new THREE.MeshBasicMaterial({ visible: false }), 0, eDoorH / 2, -0.04);
    exits.push(exitDoorHit);
    loadProp(`${import.meta.env.BASE_URL}models/props/door-emergency.glb`, { place: { at: [0, -0.025], height: eDoorH, rotateY: Math.PI }, tint: 0xeae6dc }).then((m) => {
      if (!m || !alive) return;
      lobby.add(m);
    });
    loadProp(`${import.meta.env.BASE_URL}models/props/exitsign.glb`, { place: { at: [0, -0.07], height: 0.2, y: 2.26, rotateY: Math.PI }, tint: 0xf4f4f4 }).then((m) => {
      if (!m || !alive) return;
      lobby.add(m);
    });
    const exitGlow = new THREE.PointLight(0x46ff8a, 1.5, 3.6);
    exitGlow.position.set(0, 2.18, -0.45);
    lobby.add(exitGlow);

    // Far wall (z = -BACKLOG_LOBBY_D, straight ahead):
    // Left-of-center (x = HALL_DOOR_X = -1.65): Door to the Rotunda Hall (buzz-locked until Bob checks you in!)
    // Right-of-center (x = +0.25..+2.65): Bob's Recessed Sliding-Glass Receptionist Window!
    const fz = -BACKLOG_LOBBY_D;
    const hDoorW = DOOR_W;
    const hDoorH = DOOR_H;
    const hDoorL = HALL_DOOR_X - hDoorW / 2;
    const hDoorR = HALL_DOOR_X + hDoorW / 2;
    // clear of the Archives vestibule (x = -2.4..+0.8): the office behind the glass starts at x = +0.9
    const winX0 = 1.2;
    const winX1 = 3.6;
    const winXc = (winX0 + winX1) / 2; // +2.4
    const winW = winX1 - winX0; // 2.4
    // Solid far-wall segments around the Archives door & reception window
    lWallSeg(hDoorL - -LOBBY_W / 2, (-LOBBY_W / 2 + hDoorL) / 2, fz, 0);
    lWallSeg(winX0 - hDoorR, (hDoorR + winX0) / 2, fz, 0);
    lWallSeg(LOBBY_W / 2 - winX1, (winX1 + LOBBY_W / 2) / 2, fz, 0);
    // Above the hall door & above/below the reception window
    lAdd(planeGeo(hDoorW, ROOM.h - hDoorH), lPaintM(hDoorW, ROOM.h - hDoorH), HALL_DOOR_X, hDoorH + (ROOM.h - hDoorH) / 2, fz, 0);
    lAdd(planeGeo(winW, WAINSCOT), lWainsM(winW), winXc, WAINSCOT / 2, fz, 0);
    lAdd(planeGeo(winW, ROOM.h - 2.05), lPaintM(winW, ROOM.h - 2.05), winXc, 2.05 + (ROOM.h - 2.05) / 2, fz, 0);
    // Hollow-metal jamb frame around the Archives hall door
    doorFrame(HALL_DOOR_X, fz, 0, hDoorW, hDoorH, 0);

    // Rotunda Hall Door (hinged on left jamb; swings open when Bob buzzes you in!)
    const archTex = canvasTexture(148, 26, (g, w, h) => {
      px(g, '#2e241b', 0, 0, w, h);
      g.strokeStyle = '#b89b5e';
      g.lineWidth = 2;
      g.strokeRect(2, 2, w - 4, h - 4);
      g.fillStyle = '#f2ead4';
      g.font = 'bold 11px monospace';
      g.textAlign = 'center';
      g.fillText('THE ARCHIVES', w / 2, 17);
    });
    lAdd(planeGeo(1.18, 0.2), lam(0xffffff, { map: archTex }), HALL_DOOR_X, 2.38, fz + 0.02);

    hallDoorPivot = new THREE.Group();
    hallDoorPivot.position.set(hDoorL, 0, fz);
    lobby.add(hallDoorPivot);
    const doorSlab = new THREE.Mesh(boxGeo(hDoorW - 0.02, hDoorH, 0.06), lam(0x6e543a));
    doorSlab.position.set(hDoorW / 2, hDoorH / 2, 0);
    hallDoorPivot.add(doorSlab);
    const doorKnob = new THREE.Mesh(boxGeo(0.06, 0.06, 0.14), lam(0xd9a73e));
    doorKnob.position.set(hDoorW - 0.14, 1.0, 0.04);
    hallDoorPivot.add(doorKnob);
    standardDoor(hallDoorPivot, 1, [doorSlab, doorKnob]);
    heroToys.push({
      obj: hallDoorPivot,
      hit: {
        kind: 'note',
        label: 'Archives hall door',
        lines: ['The door is buzz-locked from inside.', 'Check in with Bob at the reception window first.'],
      },
      act: () => {
        if (!checkedIn) sfx.knock();
      },
    });

    // Short Vestibule connecting Lobby Hall Door (x = -1.65, z = -6.4) to Entry Wedge Arch (x = 0, z = -8.2)
    {
      const vz0 = fz; // -6.4
      const vz1 = fz - VESTIBULE_D; // -8.2
      const vzc = (vz0 + vz1) / 2;
      const vw = 3.2; // x = -2.4..+0.8
      const vxc = -0.8;
      // the same beige floor as the Lobby: the carpet starts past the second door
      const vFloorTex = lFloorTex.clone();
      vFloorTex.repeat.set(vw / 0.55, VESTIBULE_D / 0.55);
      vFloorTex.needsUpdate = true;
      const vf = lAdd(planeGeo(vw, VESTIBULE_D), lam(0xffffff, { map: vFloorTex }), vxc, 0, vzc);
      vf.rotation.x = -Math.PI / 2;
      const vc = lAdd(planeGeo(vw, VESTIBULE_D), lam(0xffffff, { map: baseCeil }), vxc, ROOM.h, vzc);
      vc.rotation.x = Math.PI / 2;
      // Left & right vestibule walls
      lWallSeg(VESTIBULE_D, vxc - vw / 2, vzc, Math.PI / 2);
      lWallSeg(VESTIBULE_D, vxc + vw / 2, vzc, -Math.PI / 2);
      // Vestibule far wall at z = -8.2 (open at x ∈ [-0.8, +0.8] into the Funneling Entry Wedge!)
      lWallSeg(1.6, -1.6, vz1, 0);
      // The Lobby's far wall seen from the vestibule: its own faces (the Lobby's are one-sided and face the Lobby)
      lWallSeg(hDoorL - (vxc - vw / 2), (vxc - vw / 2 + hDoorL) / 2, vz0 - 0.012, Math.PI);
      lWallSeg(vxc + vw / 2 - hDoorR, (hDoorR + vxc + vw / 2) / 2, vz0 - 0.012, Math.PI);
      lAdd(planeGeo(hDoorW, ROOM.h - hDoorH), lPaintM(hDoorW, ROOM.h - hDoorH), HALL_DOOR_X, hDoorH + (ROOM.h - hDoorH) / 2, vz0 - 0.012, Math.PI);
      lAdd(planeGeo(1.6, ROOM.h - 2.15), lPaintM(1.6, ROOM.h - 2.15), 0, 2.15 + (ROOM.h - 2.15) / 2, vz1, 0);

      // The second door, at the end of the vestibule: the opening narrows to a door and a frame
      const d2W = DOOR_W;
      const d2H = DOOR_H;
      const fillM = lam(0xd6cdb9);
      [-1, 1].forEach((sd) => lAdd(boxGeo(0.8 - d2W / 2, 2.15, 0.1), fillM, sd * (d2W / 2 + (0.8 - d2W / 2) / 2), 1.075, vz1));
      lAdd(boxGeo(d2W, 2.15 - d2H, 0.1), fillM, 0, d2H + (2.15 - d2H) / 2, vz1);
      doorFrame(0, vz1, 0, d2W, d2H, 0);
      // the wall round it, papered right up to the frame (the fill above is bare board: cover it on this side)
      const vF = vz1 + 0.056;
      lWallSeg(-d2W / 2 - (vxc - vw / 2), (vxc - vw / 2 - d2W / 2) / 2, vF, 0);
      lWallSeg(vxc + vw / 2 - d2W / 2, (d2W / 2 + vxc + vw / 2) / 2, vF, 0);
      lAdd(planeGeo(d2W, ROOM.h - d2H), lPaintM(d2W, ROOM.h - d2H), 0, d2H + (ROOM.h - d2H) / 2, vF, 0);
      const pivot2 = new THREE.Group();
      pivot2.position.set(-d2W / 2, 0, vz1);
      lobby.add(pivot2);
      const slab2 = new THREE.Mesh(boxGeo(d2W - 0.02, d2H, 0.06), lam(0x6e543a));
      slab2.position.set(d2W / 2, d2H / 2, 0);
      pivot2.add(slab2);
      standardDoor(pivot2, 1, [slab2]);
      hall2Pivot = pivot2;
      heroToys.push({
        obj: pivot2,
        hit: { kind: 'note', label: 'Door', lines: [] },
        act: () => {
          hall2Target = hall2Target ? 0 : 1;
          sfx.knock();
        },
      });
    }

    // ---- Bob's reception: a recessed office behind a sliding-glass window, straight ahead on the far wall.
    // Bob isn't in it when you arrive: ring the bell and he comes in through the door at the back.
    {
      const offX0 = 0.9;
      const offX1 = 3.85;
      const offW = offX1 - offX0;
      const offXc = (offX0 + offX1) / 2;
      const offD = 1.65; // z = -6.4..-8.05 (the Entry Wedge's outer wall is at -8.2)
      const backZ = fz - offD;
      const offWallM = lam(0xc8c0ae);
      // back wall around Bob's door (x = 2.85..3.81: an ordinary door, like every other)
      const dX0 = 2.85;
      const dX1 = dX0 + DOOR_W;
      const dH = DOOR_H;
      // the office is papered like the Lobby: the same wallpaper, rail and wainscot, under its lower ceiling
      const OFF_H = 2.55;
      const offWall = (len: number, cx: number, cz: number, ry: number) => {
        if (len <= 0.01) return;
        lAdd(planeGeo(len, OFF_H - WAINSCOT - 0.05), lPaintM(len, OFF_H - WAINSCOT), cx, WAINSCOT + 0.05 + (OFF_H - WAINSCOT - 0.05) / 2, cz, ry);
        lAdd(planeGeo(len, 0.05), lRailM, cx, WAINSCOT + 0.025, cz, ry);
        lAdd(planeGeo(len, WAINSCOT), lWainsM(len), cx, WAINSCOT / 2, cz, ry);
      };
      void offWallM;
      offWall(dX0 - offX0, (offX0 + dX0) / 2, backZ, 0);
      offWall(offX1 - dX1, (dX1 + offX1) / 2, backZ, 0);
      lAdd(planeGeo(dX1 - dX0, OFF_H - dH), lPaintM(dX1 - dX0, OFF_H - dH), (dX0 + dX1) / 2, dH + (OFF_H - dH) / 2, backZ, 0);
      // a dim corridor beyond the door
      lAdd(planeGeo(dX1 - dX0, dH), new THREE.MeshBasicMaterial({ color: 0x24201a }), (dX0 + dX1) / 2, dH / 2, backZ - 0.12, 0);
      offWall(offD, offX0, fz - offD / 2, Math.PI / 2); // left office wall
      offWall(offD, offX1, fz - offD / 2, -Math.PI / 2); // right office wall
      const oFloor = lAdd(planeGeo(offW, offD), lam(0x7d7668), offXc, 0.01, fz - offD / 2);
      oFloor.rotation.x = -Math.PI / 2;
      const oCeil = lAdd(planeGeo(offW, offD), lam(0x9a9484), offXc, 2.55, fz - offD / 2);
      oCeil.rotation.x = Math.PI / 2;

      const offLight = new THREE.PointLight(0xffe4b2, 3.0, 4.2);
      offLight.position.set(winXc, 1.88, fz - 0.72);
      lobby.add(offLight);
      // Warm front fill light just inside the glass so Bob is clearly lit from the front
      const offFill = new THREE.PointLight(0xfff0d4, 2.0, 2.6);
      offFill.position.set(winXc, 1.65, fz - 0.16);
      lobby.add(offFill);

      // Bob's door: hinged on the right jamb, swings into the office
      const pivot = new THREE.Group();
      pivot.position.set(dX1, 0, backZ + 0.02);
      lobby.add(pivot);
      const slab = new THREE.Mesh(boxGeo(dX1 - dX0 - 0.02, dH, 0.05), lam(0x7a6a52));
      slab.position.set(-(dX1 - dX0) / 2, dH / 2, 0);
      pivot.add(slab);
      standardDoor(pivot, -1, [slab], 0xe6dfd0);
      bobDoorPivot = pivot;

      // Sam's office furniture (each with a code stand-in until it lands)
      const officeProp = (file: string, x: number, z: number, height: number, rotateY: number, y = 0, standIn?: THREE.Mesh) => {
        if (standIn) lobby.add(standIn);
        loadProp(`${import.meta.env.BASE_URL}models/props/${file}.glb`, { place: { at: [x, z], height, rotateY, y }, tint: 0xeee8dc }).then((m) => {
          if (!m || !alive) return;
          if (standIn) standIn.visible = false;
          lobby.add(m);
        });
      };
      const standBox = (w: number, h: number, d: number, color: number, x: number, y: number, z: number) => {
        const m = new THREE.Mesh(boxGeo(w, h, d), lam(color));
        m.position.set(x, y, z);
        return m;
      };
      // the desk's knee-hole (left of its drawer pedestal, 12 cm off its middle) lines up with Bob's chair; the PC on
      // its far-left end keeps clear of him
      const deskX = BACKLOG_BOB[0] - 0.12;
      const deskZ = fz - 0.36;
      // Bob's desk facing the window, the PC and a little plant on it
      officeProp('officedesk', deskX, deskZ, 0.74, Math.PI, 0, standBox(1.3, 0.05, 0.64, 0x7c6248, deskX, 0.72, deskZ));
      officeProp('oldpc', deskX - 0.45, deskZ - 0.02, 0.42, 2.66, 0.74, standBox(0.36, 0.3, 0.32, 0xd4ccb8, deskX - 0.45, 0.89, deskZ));
      officeProp('officechair', BACKLOG_BOB[0], BACKLOG_BOB[1] - 0.05, 1.02, 0, 0, standBox(0.55, 0.5, 0.55, 0x2a2a2e, BACKLOG_BOB[0], 0.25, BACKLOG_BOB[1]));
      // a slim filing cabinet in the front-right corner, its drawers facing into the office; the tall plant in the back corner
      {
        const cx = offX1 - 0.26;
        const cz = fz - 0.36;
        const cab = standBox(0.42, 1.15, 0.6, 0x7d8078, cx, 0.575, cz);
        lobby.add(cab);
        loadProp(`${import.meta.env.BASE_URL}models/props/filingcabinet.glb`, { fit: { min: [cx - 0.21, 0, cz - 0.3], max: [cx + 0.21, 1.15, cz + 0.3], rotateY: Math.PI }, tint: 0xeee8dc }).then((m) => {
          if (!m || !alive) return;
          cab.visible = false;
          lobby.add(m);
        });
      }
      officeProp('officeplant', offX0 + 0.45, backZ + 0.45, 1.25, 0.6);
      // the little plant lives on top of the filing cabinet
      officeProp('deskplant', offX1 - 0.26, fz - 0.4, 0.36, 0.4, 1.15);

      // Projecting laminate check-in counter ledge + brushed aluminum sliding window frame
      const alum = lam(0xb8bec6);
      lAdd(boxGeo(winW + 0.14, 0.05, 0.38), lam(0x8a6d4f), winXc, 0.945, fz + 0.08);
      obstacles.push([winX0 - 0.1, winX1 + 0.1, fz - 0.1, fz + 0.32]);
      lAdd(boxGeo(winW + 0.04, 0.04, 0.08), alum, winXc, 2.05, fz);
      lAdd(boxGeo(winW + 0.04, 0.03, 0.08), alum, winXc, 0.975, fz);
      lAdd(boxGeo(0.04, 1.1, 0.08), alum, winX0, 1.51, fz);
      lAdd(boxGeo(0.04, 1.1, 0.08), alum, winX1, 1.51, fz);

      // Two overlapping sliding panes: the right one fixed, the left one slides behind it when Bob opens up
      const glassM = new THREE.MeshLambertMaterial({ color: 0xd8ece6, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
      const paneW = winW * 0.52;
      lAdd(planeGeo(paneW, 1.04), glassM, winX1 - paneW / 2, 1.51, fz + 0.015, 0);
      lAdd(boxGeo(0.025, 1.04, 0.015), alum, winX1 - paneW, 1.51, fz + 0.015);
      const slider = new THREE.Group();
      lobby.add(slider);
      const sp = new THREE.Mesh(planeGeo(paneW, 1.04), glassM);
      sp.position.set(winX0 + paneW / 2, 1.51, fz - 0.015);
      slider.add(sp);
      const stile = new THREE.Mesh(boxGeo(0.025, 1.04, 0.015), alum);
      stile.position.set(winX0 + paneW, 1.51, fz - 0.015);
      slider.add(stile);
      const pull = new THREE.Mesh(boxGeo(0.025, 0.14, 0.02), alum);
      pull.position.set(winX0 + 0.08, 1.48, fz - 0.03);
      slider.add(pull);
      paneSlider = slider;

      // "ARCHIVES DESK · CHECK IN HERE · RING BELL FOR BOB" on the fixed pane
      const recSignTex = canvasTexture(112, 64, (g, w, h) => {
        px(g, '#f4efd8', 0, 0, w, h);
        px(g, '#283645', 0, 0, w, 18);
        g.fillStyle = '#fffdf5';
        g.font = 'bold 10px monospace';
        g.textAlign = 'center';
        g.fillText('ARCHIVES DESK', w / 2, 13);
        g.fillStyle = '#1b5e3a';
        g.font = 'bold 12px monospace';
        g.fillText('CHECK IN HERE', w / 2, 36);
        g.fillStyle = '#2b2a26';
        g.font = 'bold 9px monospace';
        g.fillText('TAKE A NUMBER', w / 2, 54);
      });
      lAdd(planeGeo(0.46, 0.26), lam(0xffffff, { map: recSignTex }), winX1 - 0.52, 1.48, fz + 0.03, 0);

      // NOW SERVING: a red LED number sign on the wall above the window, redrawn when the number moves
      lAdd(boxGeo(0.94, 0.48, 0.07), lam(0x1b1c22), winXc, 2.38, fz + 0.035);
      const servTex = canvasTexture(140, 72, () => {});
      drawServing = (n: number) => {
        const g = (servTex.image as HTMLCanvasElement).getContext('2d')!;
        const w = 140;
        const h = 72;
        px(g, '#080606', 0, 0, w, h);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#ffc24a';
        g.font = 'bold 15px monospace';
        g.fillText('NOW SERVING', w / 2, 13);
        g.fillStyle = '#ff3b2f';
        g.font = 'bold 44px monospace';
        g.fillText(String(n).padStart(2, '0'), w / 2, 48);
        // the LED grid: faint dark gaps between the dots
        for (let y = 0; y < h; y += 3) px(g, 'rgba(8,6,6,0.25)', 0, y, w, 1);
        for (let x = 0; x < w; x += 3) px(g, 'rgba(8,6,6,0.25)', x, 0, 1, h);
        servTex.needsUpdate = true;
      };
      drawServing(4);
      lAdd(planeGeo(0.86, 0.42), new THREE.MeshBasicMaterial({ map: servTex, fog: false }), winXc, 2.38, fz + 0.072, 0);

      // brass call bell on the ledge
      const bellGroup = new THREE.Group();
      bellGroup.position.set(winX0 + 0.62, 0.97, fz + 0.16);
      lobby.add(bellGroup);
      const brassM = lam(0xd9a73e);
      const bellBase = new THREE.Mesh(boxGeo(0.11, 0.02, 0.11), lam(0x222328));
      bellBase.position.y = 0.01;
      bellGroup.add(bellBase);
      const bellDome = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), brassM);
      bellDome.position.y = 0.02;
      bellGroup.add(bellDome);
      const bellPin = new THREE.Mesh(boxGeo(0.018, 0.018, 0.018), brassM);
      bellPin.position.y = 0.072;
      bellGroup.add(bellPin);

      // TAKE A NUMBER: a red dispenser at the end of the ledge, a ticket tongue out when there's one to take
      const disp = new THREE.Group();
      disp.position.set(winX0 + 0.2, 0.97, fz + 0.17);
      lobby.add(disp);
      const dispBody = new THREE.Mesh(boxGeo(0.13, 0.17, 0.1), lam(0xc0262b));
      dispBody.position.y = 0.085;
      disp.add(dispBody);
      const dispLabel = new THREE.Mesh(
        planeGeo(0.11, 0.06),
        lam(0xffffff, {
          map: canvasTexture(48, 26, (g, w, h) => {
            px(g, '#c0262b', 0, 0, w, h);
            g.fillStyle = '#fff6dc';
            g.font = 'bold 8px monospace';
            g.textAlign = 'center';
            g.fillText('TAKE A', w / 2, 10);
            g.fillText('NUMBER', w / 2, 21);
          }),
        }),
      );
      dispLabel.position.set(0, 0.12, 0.051);
      disp.add(dispLabel);
      const tongue = new THREE.Mesh(
        planeGeo(0.05, 0.07),
        lam(0xffffff, {
          map: canvasTexture(20, 28, (g, w, h) => {
            px(g, '#f6efd6', 0, 0, w, h);
            g.fillStyle = '#c0262b';
            g.font = 'bold 9px monospace';
            g.textAlign = 'center';
            g.fillText('07', w / 2, 18);
          }),
        }),
      );
      tongue.position.set(0, 0.03, 0.052);
      tongue.rotation.x = -0.5;
      tongue.visible = false;
      disp.add(tongue);
      ticketTongue = tongue;
      const dispHit = new THREE.Mesh(boxGeo(0.2, 0.26, 0.2), new THREE.MeshBasicMaterial({ visible: false }));
      dispHit.position.y = 0.11;
      disp.add(dispHit);
      heroToys.push({ obj: dispHit, hit: { kind: 'note', label: 'Take a number', lines: [] }, act: () => reception.on?.({ type: 'ticket' }) });

      // the bell and the rest of the ledge: ring for Bob
      // (stops short of the right end, where your paperwork sits once Bob's handed it over)
      const recHit = new THREE.Mesh(boxGeo(winW - 1.0, 0.28, 0.42), new THREE.MeshBasicMaterial({ visible: false }));
      recHit.position.set(winXc - 0.1, 1.04, fz + 0.14);
      lobby.add(recHit);
      heroToys.push({
        obj: recHit,
        hit: { kind: 'note', label: 'Ring the bell', lines: [] },
        act: () => {
          sfx.bell();
          reception.on?.({ type: 'bell' });
        },
      });

      // MEMBER FILE: Bob's paperwork on a clipboard, at the right end of the ledge once he's handed it over
      const clip = new THREE.Group();
      clip.position.set(winX1 - 0.32, 0.975, fz + 0.16);
      clip.rotation.y = -0.18;
      clip.visible = false;
      lobby.add(clip);
      const board = new THREE.Mesh(boxGeo(0.23, 0.012, 0.31), lam(0x8a6a42));
      board.position.y = 0.006;
      clip.add(board);
      const clamp = new THREE.Mesh(boxGeo(0.09, 0.02, 0.03), lam(0xb9bfc7));
      clamp.position.set(0, 0.016, -0.135);
      clip.add(clamp);
      let sheetMat: THREE.MeshLambertMaterial | null = null;
      const sheet = new THREE.Mesh(planeGeo(0.2, 0.27), new THREE.MeshLambertMaterial({ color: 0xf6f2e4 }));
      sheet.rotation.x = -Math.PI / 2;
      sheet.position.set(0, 0.0135, 0.01);
      clip.add(sheet);
      // registered now and only live while there's paperwork on it: the Backlog's list of things to click is
      // fixed once it's built, so a toy added later never got clicks
      const clipToy: Toy = { obj: clip, hit: { kind: 'note', label: 'Member file', lines: [] }, active: () => clip.visible };
      heroToys.push(clipToy);
      paperwork = (read) => {
        clip.visible = !!read;
        if (!read) return;
        sheetMat?.map?.dispose();
        sheetMat?.dispose();
        sheetMat = lam(0xffffff, { map: canvasTexture(read.w, read.h, read.draw) });
        sheet.material = sheetMat;
        clipToy.hit = { kind: 'note', label: 'Member file', lines: [], read };
      };

      // the waiting area's seats: sit down, and the queue moves
      reception.seats.forEach((st, i) => {
        const seatHit = new THREE.Mesh(boxGeo(0.8, 0.9, 0.8), new THREE.MeshBasicMaterial({ visible: false }));
        seatHit.position.set(st.x, 0.45, st.z);
        lobby.add(seatHit);
        heroToys.push({ obj: seatHit, hit: { kind: 'note', label: 'Have a seat', lines: [] }, act: () => reception.on?.({ type: 'seat', seat: i }) });
      });
    }

    // Two quiet warm fluorescent ceiling panels
    const lobbyTube = new THREE.MeshBasicMaterial({ color: 0xfef8e6, fog: false });
    [-2.0, -4.5].forEach((tz) => {
      const t = lAdd(planeGeo(1.4, 0.6), lobbyTube, 0, ROOM.h - 0.01, tz);
      t.rotation.x = Math.PI / 2;
    });

    // ---- LEFT WALL (x = -4.2): Vending + Madame Poussière (front-left) | Directory HIGH UP over Coffee Bar (back-left) | Hanging CRT TV!
    // Directory moved HIGH UP (y = 1.90, height = 0.96 -> bottom at 1.42m, well clear of the 0.95m wood wainscot trim!)
    const dirTex = canvasTexture(180, 200, (g, w, h) => {
      px(g, '#523b26', 0, 0, w, h);
      px(g, '#16171a', 8, 8, w - 16, h - 16);
      for (let y = 14; y < h - 12; y += 6) px(g, '#1f2126', 10, y, w - 20, 1);
      g.fillStyle = '#ffd866';
      g.font = 'bold 13px monospace';
      g.textAlign = 'center';
      g.fillText('THE ARCHIVES', w / 2, 26);
      g.fillStyle = '#d4cfc2';
      g.font = 'bold 9px monospace';
      g.fillText('ROTUNDA DIRECTORY', w / 2, 39);
      px(g, '#8e794c', 18, 46, w - 36, 2);
      g.textAlign = 'left';
      g.font = 'bold 9px monospace';
      const rows: Array<[string, string]> = [
        ['RECEPTION (BOB)', 'DESK'],
        ['MADAME POUSSIÈRE', 'LOBBY'],
        ['LIBRARY ROTUNDA', 'CENTER'],
        // each room by the numeral over its door in the Rotunda, not its game count
        ...WHY_ROOMS.map((r, idx) => [r.name.toUpperCase(), roman(idx + 1)] as [string, string]),
        // the library past the Rotunda's north door (Sam), when it's open
        ...(LIBRARY ? [['THE GREAT UNPLAYED LIBRARY', 'NORTH'] as [string, string]] : []),
        ['PLANETARIUM', 'BELOW'],
      ];
      const roomNames = new Set(WHY_ROOMS.map((r) => r.name.toUpperCase()));
      rows.forEach(([l, r], i) => {
        const yy = 60 + i * 12;
        g.font = 'bold 9px monospace';
        const room = roomNames.has(l);
        // the number column: the room's numeral in gold, like over its door
        const rw = g.measureText(r).width;
        // full names, shrunk to fit beside it rather than cut off
        let size = 9;
        while (g.measureText(l).width > w - 28 - rw - 6 && size > 6) g.font = `bold ${(size -= 0.5)}px monospace`;
        g.fillStyle = i === 0 ? '#ffd866' : i === 1 ? '#a3f7bf' : i >= rows.length - 2 ? '#5ac8fa' : '#f2efe6';
        g.fillText(l, 14, yy);
        g.font = room ? 'bold 9px serif' : 'bold 9px monospace';
        g.textAlign = 'right';
        g.fillStyle = room ? '#ffd866' : '#b9b2a0';
        g.fillText(r, w - 14, yy);
        g.textAlign = 'left';
      });
    });
    // on the far wall, between the Archives door and Bob's window
    lAdd(planeGeo(1.1, 0.96), lam(0xffffff, { map: dirTex }), (HALL_DOOR_X + DOOR_W / 2 + 1.2) / 2, 1.78, -BACKLOG_LOBBY_D + 0.015, 0);

    // The hanging CRT: the storefront's NOW SHOWING loop (the oldest sealed games, cover and title, a
    // blip of static between), without the trailers: nothing streams out back
    {
      const tvTex = canvasTexture(128, 96, () => {});
      const showQueue = all.filter((i) => !i.played).sort((a, b) => (a.releaseDate ?? '9999').localeCompare(b.releaseDate ?? '9999'));
      const showArt = new Map<number, CanvasImageSource | null>();
      let showIndex = 0;
      let showSince = 0;
      let showStatic = true;
      const drawShowing = () => {
        const g = (tvTex.image as HTMLCanvasElement).getContext('2d')!;
        const item = showQueue[showIndex % Math.max(1, showQueue.length)];
        if (showStatic || !item) {
          for (let y = 0; y < 96; y += 2) for (let x = 0; x < 128; x += 2) px(g, Math.random() > 0.5 ? '#c8d0d8' : '#2a2e36', x, y, 2, 2);
          tvTex.needsUpdate = true;
          return;
        }
        if (!showArt.has(item.appId)) {
          showArt.set(item.appId, null);
          loadCover(item, 48, 72).then((img) => {
            if (!img || !alive) return;
            showArt.set(item.appId, img);
            drawShowing();
          });
        }
        px(g, '#0b0c14', 0, 0, 128, 96);
        const art = showArt.get(item.appId);
        if (art) g.drawImage(art, 42, 13, 44, 66);
        else px(g, '#3a3644', 42, 13, 44, 66);
        px(g, '#0b0c14', 0, 80, 128, 16);
        g.fillStyle = '#ffd866';
        g.font = 'bold 8px monospace';
        g.textAlign = 'center';
        const t = item.title.toUpperCase();
        g.fillText(t.length > 22 ? t.slice(0, 21) + '…' : t, 64, 88);
        g.fillStyle = '#9fc8d8';
        g.font = '7px monospace';
        g.fillText(item.releaseDate ? `SEALED SINCE ${item.releaseDate.slice(0, 4)}` : 'STILL SEALED', 64, 95);
        g.textAlign = 'left';
        g.fillStyle = '#ff3c38';
        g.fillText('● NOW SHOWING', 4, 9);
        tvTex.needsUpdate = true;
      };
      drawShowing();
      lobbyTicks.push((_dt, t) => {
        if (!showQueue.length) return;
        if (showStatic && t - showSince > 0.35) {
          showStatic = false;
          drawShowing();
        } else if (!showStatic && t - showSince > 7) {
          showIndex++;
          showSince = t;
          showStatic = true;
          drawShowing();
        } else if (showStatic) drawShowing();
      });
      loadProp(`${import.meta.env.BASE_URL}models/props/crt.glb`, {
        place: { at: [-3.55, -5.75], height: 0.88, y: ROOM.h - 0.88, rotateY: Math.PI / 4 },
        screens: [CRT_GLASS(tvTex)],
        tint: 0xe6e0d4,
      }).then((m) => {
        if (!m || !alive) return;
        lobby.add(m);
      });
    }

    const placeLobbyProp = (file: string, x: number, z: number, height: number, rotateY = 0, y = 0, rect?: Rect) => {
      if (rect) obstacles.push(rect);
      // the vending machine's big flat dark sides dent and checker under the PS1 snap and dither: turned down on it
      const smooth = file === 'vending' ? { dither: false, snapRes: 640 } : {};
      loadProp(`${import.meta.env.BASE_URL}models/props/${file}.glb`, { place: { at: [x, z], height, rotateY, y }, tint: 0xeee8dc, ...smooth }).then((m) => {
        if (!m || !alive) return;
        if (file === 'vending') {
          // the machine is lit from inside: its own picture glows
          m.traverse((o) => {
            const mat = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
            if (!mat?.isMeshLambertMaterial) return;
            mat.emissive = new THREE.Color(0x8a8a8a);
            mat.emissiveMap = mat.map;
            mat.needsUpdate = true;
          });
        }
        lobby.add(m);
      });
    };

    // LEFT WALL: Vending Machine next to Madame Poussière (front-left) + Coffee Bar directly under the Directory (back-left)!
    placeLobbyProp('vending', -3.78, -0.92, 2.0, Math.PI / 2, 0, [-4.2, -3.36, -1.62, -0.2]);
    // and it throws a cool glow on the floor and wall in front of it
    const vendGlow = new THREE.PointLight(0xdff2ff, 2.6, 3.6);
    vendGlow.position.set(-3.05, 1.35, -0.92);
    lobby.add(vendGlow);
    // Coffee Bar directly underneath the Directory board (x = -3.72, z = -4.35)
    placeLobbyProp('lobbybar', -3.72, -4.35, 0.92, Math.PI / 2, 0, [-4.18, -3.26, -5.22, -3.48]);
    placeLobbyProp('coffeemaker', -3.68, -3.95, 0.36, Math.PI / 2 + 0.12, 0.92);
    placeLobbyProp('mug1', -3.6, -4.45, 0.11, 0.4, 0.92);
    placeLobbyProp('mug2', -3.7, -4.72, 0.11, -0.5, 0.92);

    // ---- easter eggs: the vending machine takes your quarter (mostly), the coffee bar pours, Bob approves
    {
      // the click handler copies a toy's hit, so its lines are swapped in place
      const say = (lines: string[], next: string[]) => {
        lines.length = 0;
        lines.push(...next);
      };
      const ghost = () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      const vendHit = new THREE.Mesh(new THREE.BoxGeometry(0.84, 2.0, 1.4), ghost());
      vendHit.position.set(-3.78, 1.0, -0.92);
      lobby.add(vendHit);
      let coins = 0;
      const SNACK_COLORS = [0x2ed3b7, 0xff9f43, 0xef5dff];
      const SNACK_LINES = [['Ooh! Good pick!'], ["That one's been in there since we opened! Vintage!"], ['Share? No? Fair!']];
      // three slots in the push flap at the bottom of its front (it faces into the lobby, +x), empty until something drops
      // (made up front: the Backlog's list of things to click is fixed once it's built). Each slot is a pivot on the
      // flap's lip; what drops is the next of Sam's snack models, stuck halfway out and drooping, or a coloured box
      // if the models haven't loaded
      let snackModels: (THREE.Group | null)[] = [];
      void loadSnackModels().then((m) => (snackModels = m));
      let dropped = 0;
      const tray = SNACK_COLORS.map((color, i) => {
        const snack = new THREE.Group();
        snack.position.set(-3.425, 0.34, -0.7 - i * 0.15);
        snack.rotation.z = -0.32;
        snack.visible = false;
        snack.userData.color = color;
        lobby.add(snack);
        heroToys.push({
          obj: snack,
          hit: { kind: 'note', label: 'Snack', lines: [] },
          active: () => snack.visible,
          act: () => {
            sfx.crinkle();
            snack.visible = false;
            speak(SNACK_LINES[i], 'bob');
          },
        });
        return snack;
      });
      const fillSlot = (slot: THREE.Group) => {
        slot.clear();
        const model = snackModels[dropped % SNACK_FILES.length];
        if (model) {
          const m = cloneSnack(model);
          m.rotation.y = Math.PI / 2;
          m.position.x = 0.05;
          slot.add(m);
        } else {
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.035, 0.05), new THREE.MeshLambertMaterial({ color: slot.userData.color as number }));
          box.position.set(0.06, 0.018, 0);
          slot.add(box);
        }
        dropped++;
      };
      const vendLines: string[] = [];
      heroToys.push({
        obj: vendHit,
        hit: { kind: 'note', label: 'Vending machine', lines: vendLines },
        act: () => {
          sfx.coin();
          const slot = tray.find((m) => !m.visible);
          if (++coins % 3 !== 0 || !slot) return say(vendLines, coins === 1 ? ["(intercom) That one's worse than ours."] : []);
          say(vendLines, []);
          window.setTimeout(() => {
            if (!alive) return;
            sfx.vend();
            fillSlot(slot);
            slot.visible = true;
            speak(['It worked! It never works for me!'], 'bob');
          }, 300);
        },
      });
      // the coffee bar: the nearer mug fills, it steams, and Bob is thrilled
      const potHit = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.95), ghost());
      potHit.position.set(-3.66, 0.92 + 0.25, -4.25);
      lobby.add(potHit);
      const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.032, 12), new THREE.MeshLambertMaterial({ color: 0x3a2010 }));
      coffee.rotation.x = -Math.PI / 2;
      coffee.position.set(-3.6, 0.92 + 0.02, -4.45);
      coffee.visible = false;
      lobby.add(coffee);
      const steamM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const steam = [0, 1, 2].map((i) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.06), steamM);
        m.position.set(-3.6 + (i - 1) * 0.012, 1.05, -4.45);
        m.visible = false;
        lobby.add(m);
        return m;
      });
      let pours = 0;
      let pourT = -1; // seconds into a pour; -1 when there isn't one
      const BOB_COFFEE = [
        ['Ooh! Coffee! Is that for me?', "It's for you. That's fine! That's great!"],
        ['Second cup! Look at you go!'],
        ["Third! I've never seen anyone finish the pot!", 'Nobody has ever finished the pot!'],
      ];
      heroToys.push({
        obj: potHit,
        hit: { kind: 'note', label: 'Coffee', lines: [] },
        act: () => {
          if (pourT >= 0) return;
          pourT = 0;
          sfx.pour();
          coffee.visible = true;
          coffee.position.y = 0.92 + 0.02;
          speak(BOB_COFFEE[Math.min(pours++, BOB_COFFEE.length - 1)], 'bob');
        },
      });
      lobbyTicks.push((dt) => {
        if (pourT < 0) return;
        pourT += dt;
        // the level rises over the pour, then it steams a while and you've had it
        coffee.position.y = 0.92 + 0.02 + Math.min(1, pourT / 1.3) * 0.07;
        const k = pourT < 1.3 ? 0 : Math.max(0, 1 - (pourT - 1.3) / 5);
        steamM.opacity = 0.35 * k;
        steam.forEach((m, i) => {
          m.visible = k > 0;
          m.position.y = 1.03 + (((pourT * 0.12 + i * 0.04) % 0.12) || 0);
          m.rotation.y = pourT * 0.8 + i;
        });
        if (pourT > 6.3) {
          pourT = -1;
          coffee.visible = false;
          steam.forEach((m) => (m.visible = false));
        }
      });
    }

    // RIGHT & FRONT-RIGHT CORNER: L-Shaped Waiting Lounge!
    // Potted plant in the intersecting front-right corner
    placeLobbyProp('lobbyplant', 3.65, -0.6, 1.7, -0.4, 0, [3.2, 4.15, -1.05, -0.15]);
    // Bench 1 along front-right wall + Art 1 centered directly above it
    placeLobbyProp('lobbybench', 1.95, -0.52, 0.85, Math.PI, 0, [1.05, 2.85, -0.92, -0.1]);
    placeLobbyProp('art1', 1.95, -0.06, 0.86, Math.PI, 1.48);
    // Bench 2 along right wall + Art 2 centered directly above it
    placeLobbyProp('lobbybench', 3.68, -2.45, 0.85, -Math.PI / 2, 0, [3.28, 4.15, -3.35, -1.55]);
    placeLobbyProp('art2', 4.14, -2.45, 0.86, -Math.PI / 2, 1.48);
    // Coffee Table + Newspaper surrounded by the 2 benches & 2 additional chairs
    placeLobbyProp('lobbytable', 2.05, -2.45, 0.48, 0, 0, [1.55, 2.55, -2.82, -2.08]);
    placeLobbyProp('newspaper', 2.08, -2.42, 0.045, 0.35, 0.48);
    placeLobbyProp('lobbychair', 0.88, -2.45, 0.88, Math.PI / 2 - 0.12, 0, [0.48, 1.28, -2.85, -2.05]);
    placeLobbyProp('lobbychair', 2.05, -3.72, 0.88, 0.14, 0, [1.65, 2.45, -4.12, -3.32]);
    // Spinning Magazine Rack & small wastebasket near the seating area
    placeLobbyProp('spinnerrack', 3.52, -4.55, 1.65, -0.3, 0, [3.12, 3.95, -4.95, -4.15]);
    // A full-size trash can in the back-left corner, under the hanging CRT (about counter height)
    placeLobbyProp('smalltrashcan', -3.82, -5.98, 0.85, 0.6, 0, [-4.2, -3.44, -6.4, -5.6]);
  }

  // ============================================================================
  // 2. THE GRAND ROTUNDA (centered at (0, CZ)): marble octagon, 24 m across the flats, 9.5 m walls,
  //    an ocean mosaic dome on top (apex ~22.5 m), grand double doors into each year room, a hole in the
  //    floor with the night sky underneath, an orrery of the library over it and jellyfish in the dome.
  // ============================================================================
  const rotunda = new THREE.Group();
  rotunda.position.set(0, 0, CZ);
  scene.add(rotunda);
  /** One per year room: its grand double door (closed until you open it). */
  const grandDoors: Array<{ yi: number; left: THREE.Group; right: THREE.Group | null; t: number; target: number; apply?: (e: number) => void }> = [];
  /** Light shafts falling through the stained glass (their glow breathes a little). */
  const shafts: Array<{ mat: THREE.MeshBasicMaterial; base: number; phase: number }> = [];
  /** The moving ocean overhead, and the sky, orrery and jellyfish in the middle. */
  let oceanDome: OceanDome | null = null;
  let center: RotundaCenter | null = null;
  {
    const rAdd = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      rotunda.add(m);
      return m;
    };
    const PALETTE = ['#a3f7bf', '#ef5dff', '#ffd866', '#ff3c38', '#5ac8fa', '#8a5cff', '#ff8a3c', '#2fd0b8'];
    const gold = lam(0xd9a73e);
    const goldGlow = new THREE.MeshBasicMaterial({ color: 0xffd47a, fog: false });

    // Calacatta marble: warm white with grey and gold veins (pixel scale)
    const marbleTex = canvasTexture(96, 192, (g, w, h) => {
      px(g, '#efe9dd', 0, 0, w, h);
      for (let i = 0; i < 260; i++) px(g, rnd() > 0.5 ? '#e6dfd1' : '#f6f2ea', Math.floor(rnd() * w), Math.floor(rnd() * h), 2, 2);
      // a few faint veins, one pixel wide and broken in places: grey-beige, the odd one a pale gold
      for (let v = 0; v < 5; v++) {
        let x = rnd() * w;
        let y = 0;
        const col = v % 3 === 0 ? '#e3d4b0' : v % 2 ? '#ddd7cc' : '#e5e0d6';
        while (y < h) {
          if (rnd() > 0.18) px(g, col, Math.floor(x), Math.floor(y), 1, 2);
          x = (x + (rnd() - 0.45) * 3 + w) % w;
          y += 1 + rnd() * 2;
        }
      }
    });
    const marble = (rw: number, rh: number) => lam(0xffffff, { map: repeatOf(marbleTex, rw / 2.4, rh / 4.8) });
    const darkMarble = lam(0x3b3440);

    // The floor: marble with a giant inlaid compass star and a gold ring round the sculpture
    const floorTex = canvasTexture(512, 512, (g, w, h) => {
      g.drawImage(marbleTex.image as HTMLCanvasElement, 0, 0, w, h);
      g.drawImage(marbleTex.image as HTMLCanvasElement, w / 2, 0, w / 2, h);
      const c = w / 2;
      g.strokeStyle = '#b8913e';
      g.lineWidth = 6;
      [0.47, 0.44, 0.3].forEach((r) => {
        g.beginPath();
        g.arc(c, c, w * r, 0, Math.PI * 2);
        g.stroke();
      });
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const long = i % 2 === 0;
        g.fillStyle = i % 4 === 0 ? '#2c2433' : long ? '#5b4d6a' : '#8d7aa2';
        const r0 = w * 0.3;
        const r1 = w * (long ? 0.47 : 0.4);
        const wa = long ? 0.09 : 0.06;
        g.beginPath();
        g.moveTo(c + Math.cos(a - wa) * r0, c + Math.sin(a - wa) * r0);
        g.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
        g.lineTo(c + Math.cos(a + wa) * r0, c + Math.sin(a + wa) * r0);
        g.closePath();
        g.fill();
      }
    });
    // the octagon, with a round hole in the middle (the sky is under it): a strip from the hole's edge out to
    // the octagon's, UVs as a circle's would be (so the floor's inlay lands where it always did)
    const floorGeo = new THREE.BufferGeometry();
    {
      const RO = R_IN + 0.12;
      const SEG = 64; // 8 per side, so the octagon's corners are vertices
      const fpos: number[] = [];
      const fuv: number[] = [];
      const fidx: number[] = [];
      for (let i = 0; i <= SEG; i++) {
        const th = (i / SEG) * Math.PI * 2;
        const side = Math.floor(((th + 1e-6) / (Math.PI / 4)) % 8);
        const ro = (RO * Math.cos(Math.PI / 8)) / Math.cos(th - (side + 0.5) * (Math.PI / 4));
        [ro, PIT_R].forEach((rr) => {
          const x = Math.cos(th) * rr;
          const y = Math.sin(th) * rr;
          fpos.push(x, y, 0);
          fuv.push(x / (2 * RO) + 0.5, y / (2 * RO) + 0.5);
        });
        if (i < SEG) fidx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
      }
      floorGeo.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3));
      floorGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2));
      floorGeo.setIndex(fidx);
      floorGeo.computeVertexNormals();
    }
    customGeos.push(floorGeo);
    const rFloor = rAdd(floorGeo, lam(0xffffff, { map: floorTex }), 0, 0.004, 0);
    rFloor.rotation.x = -Math.PI / 2;
    rFloor.rotation.z = Math.PI / 8;

    // ---- the eight faces: marble walls, columns, a gold cornice, doors and arches
    const faceW = 2 * APOTHEM_IN * Math.tan(Math.PI / 8); // ~9.94m
    const doorW = GRAND_DOOR_HALF * 2;
    const doorH = GRAND_DOOR_H;
    const WT = 0.3; // wall thickness
    const faceInfo: Array<{ label: string; accent: string; kind: 'arch' | 'door' | 'sealed' | 'exit'; yi: number }> = [
      { label: 'THE LOBBY', accent: '#d8ceb8', kind: 'door', yi: -2 }, // back down the hallway to the Lobby
      ...[0, 1, 2].map((i) => ({ label: years[i], accent: '#ffd866', kind: 'door' as const, yi: i })),
      // the end of the Backlog: an ordinary fire door out to the front of the store
      LIBRARY ? { label: 'THE GREAT UNPLAYED LIBRARY', accent: '#ffd866', kind: 'door' as const, yi: -3 } : { label: 'EXIT', accent: '#46ff8a', kind: 'exit' as const, yi: -3 },
      ...[3, 4, 5].map((i) => ({ label: years[i], accent: '#ffd866', kind: 'door' as const, yi: i })),
    ];
    const faceAngles = [0, -Math.PI / 4, -Math.PI / 2, (-3 * Math.PI) / 4, Math.PI, (3 * Math.PI) / 4, Math.PI / 2, Math.PI / 4];
    const doorSlots: Array<{ group: THREE.Group; left: THREE.Group; right: THREE.Group; standIns: THREE.Mesh[] }> = [];
    const columnSlots: Array<{ face: THREE.Group; x: number; z: number; standIn: THREE.Group }> = [];

    for (let fi = 0; fi < 8; fi++) {
      const info = faceInfo[fi];
      const faceG = new THREE.Group();
      faceG.rotation.y = faceAngles[fi];
      rotunda.add(faceG);
      const fAdd = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.rotation.y = ry;
        faceG.add(m);
        return m;
      };
      const wz = APOTHEM_IN + WT / 2;
      // the way in and out is an ordinary door; the year rooms get grand ones
      const small = info.yi === -2 || info.kind === 'exit';
      const oW = small ? DOOR_W + 2 * DOOR_LINER : doorW;
      const oH = small ? DOOR_H + DOOR_LINER : doorH;
      const sideW = (faceW - oW) / 2;
      // marble either side of the opening, and over it
      [-1, 1].forEach((sd) => fAdd(boxGeo(sideW, ROT_H, WT), marble(sideW, ROT_H), sd * (oW / 2 + sideW / 2), ROT_H / 2, wz));
      // a grand door's opening is the door's own shape: straight jambs up to the springline, then its round top
      const arched = info.kind === 'door' && !small;
      if (arched) {
        const sp = new THREE.Shape();
        sp.moveTo(-oW / 2, ARCH_SPRING);
        for (let k = 0; k <= 40; k++) {
          const u = (k / 40) * 2 - 1;
          sp.lineTo(u * (oW / 2), archTop(u));
        }
        sp.lineTo(oW / 2, ROT_H);
        sp.lineTo(-oW / 2, ROT_H);
        sp.closePath();
        const spandrel = new THREE.ExtrudeGeometry(sp, { depth: WT, bevelEnabled: false, curveSegments: 24 });
        customGeos.push(spandrel);
        fAdd(spandrel, marble(1, 1), 0, 0, APOTHEM_IN);
      } else fAdd(boxGeo(oW, ROT_H - oH, WT), marble(oW, ROT_H - oH), 0, oH + (ROT_H - oH) / 2, wz);
      if (info.kind === 'sealed') fAdd(boxGeo(doorW, doorH, WT), darkMarble, 0, doorH / 2, wz);
      // a dark skirting band and a gold dado rail, stopping at the opening
      const railSpans: Array<[number, number]> = info.kind === 'sealed' ? [[0, faceW]] : [-1, 1].map((sd) => [sd * (oW / 2 + sideW / 2), sideW] as [number, number]);
      railSpans.forEach(([cx, len]) => {
        fAdd(boxGeo(len, 0.32, 0.06), darkMarble, cx, 0.16, APOTHEM_IN - 0.03);
        fAdd(boxGeo(len, 0.1, 0.08), gold, cx, 1.2, APOTHEM_IN - 0.03);
      });

      // a column at the vertex (stand-in: marble shaft, gold base and capital, until Sam's column loads)
      // on the corner's bisector, 1.3 m in from the corner, square to it, so it stands clear of both walls (it used to
      // poke through the back of the wall into the rooms behind)
      const colK = 1 - 1.3 / R_IN;
      const vx = (faceW / 2) * colK;
      const vz = APOTHEM_IN * colK;
      const colR = 0.55;
      const colStand = new THREE.Group();
      faceG.add(colStand);
      [
        fAdd(new THREE.CylinderGeometry(colR, colR, ROT_H - 1.2, 16), marble(1.2, ROT_H), vx, 0.6 + (ROT_H - 1.2) / 2, vz),
        fAdd(boxGeo(1.2, 0.6, 1.2), gold, vx, 0.3, vz, Math.PI / 8),
        fAdd(boxGeo(1.3, 0.6, 1.3), gold, vx, ROT_H - 0.3, vz, Math.PI / 8),
      ].forEach((m) => colStand.add(m));
      columnSlots.push({ face: faceG, x: vx, z: vz, standIn: colStand });
      // the cornice: a gold band and a marble ledge the dome sits on
      fAdd(boxGeo(faceW, 0.5, 0.7), gold, 0, ROT_H - 0.25, APOTHEM_IN - 0.2);
      fAdd(boxGeo(faceW + 0.4, 0.25, 1.1), marble(faceW, 0.5), 0, ROT_H + 0.12, APOTHEM_IN - 0.35);

      // a gold architrave round the opening, a keystone, and the plaque over it
      if (small) {
        // an ordinary door gets a slim gold casing (the joke is the size of the wall round it)
        [-1, 1].forEach((sd) => fAdd(boxGeo(0.09, oH + 0.09, 0.08), gold, sd * (oW / 2 + 0.045), (oH + 0.09) / 2, APOTHEM_IN - 0.03));
        fAdd(boxGeo(oW + 0.18, 0.09, 0.08), gold, 0, oH + 0.045, APOTHEM_IN - 0.03);
      } else if (arched) {
        // gold architrave that follows the arch: one piece from the floor up one jamb, round the arch and down the
        // other (Sam: the jambs and the arch didn't meet), with a chamfered edge like a moulding and a plinth block
        // at each foot; on the Rotunda side, and a slimmer one on the room side
        const architrave = (wdt: number, z0: number, depth: number) => {
          const sh = new THREE.Shape();
          const ow = oW / 2 + wdt;
          sh.moveTo(-ow, 0);
          sh.lineTo(-ow, ARCH_SPRING);
          for (let k = 0; k <= 48; k++) {
            const u = (k / 48) * 2 - 1;
            sh.lineTo(u * ow, archTop(u) + wdt);
          }
          sh.lineTo(ow, 0);
          sh.lineTo(oW / 2, 0);
          for (let k = 48; k >= 0; k--) {
            const u = (k / 48) * 2 - 1;
            sh.lineTo(u * (oW / 2), archTop(u));
          }
          sh.lineTo(-oW / 2, 0);
          sh.closePath();
          const bev = Math.min(0.03, wdt * 0.15);
          const geo = new THREE.ExtrudeGeometry(sh, { depth: depth - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 1, curveSegments: 4 });
          customGeos.push(geo);
          fAdd(geo, gold, 0, 0, z0 + bev);
          // plinth blocks the jambs stand on
          [-1, 1].forEach((sd) => fAdd(boxGeo(wdt + 0.08, 0.36, depth + 0.04), gold, sd * (oW / 2 + wdt / 2), 0.18, z0 + depth / 2));
        };
        architrave(0.28, APOTHEM_IN - 0.16, 0.2);
        architrave(0.14, APOTHEM_IN + WT - 0.02, 0.1);
        // the keystone, sat into the top of the arch
        const key = fAdd(boxGeo(0.46, 0.62, 0.28), gold, 0, archTop(0) + 0.22, APOTHEM_IN - 0.12);
      } else if (info.kind !== 'sealed') {
        [-1, 1].forEach((sd) => fAdd(boxGeo(0.28, doorH + 0.3, 0.2), gold, sd * (doorW / 2 + 0.14), (doorH + 0.3) / 2, APOTHEM_IN - 0.05));
        fAdd(boxGeo(doorW + 0.56, 0.32, 0.22), gold, 0, doorH + 0.15, APOTHEM_IN - 0.05);
        const key = fAdd(boxGeo(0.5, 0.6, 0.3), gold, 0, doorH + 0.5, APOTHEM_IN - 0.08);
        key.rotation.z = Math.PI / 4;
      }
      const plqTex = canvasTexture(240, 48, (g, w, h) => {
        px(g, '#16171f', 0, 0, w, h);
        g.strokeStyle = info.accent;
        g.lineWidth = 4;
        g.strokeRect(3, 3, w - 6, h - 6);
        g.fillStyle = info.accent;
        g.font = 'bold 24px monospace';
        g.textAlign = 'center';
        g.fillText(info.label, w / 2, 32);
      });
      if (info.kind === 'door' && info.yi >= 0) {
        // the room's number, I to VI round the Rotunda, in gold Roman numerals straight over its door
        // (the banners either side carry the room's emblem and name)
        const numTex = canvasTexture(256, 104, (g, w, h) => {
          g.clearRect(0, 0, w, h);
          const t = roman(info.yi + 1);
          let size = 92;
          g.font = `bold ${size}px serif`;
          while (g.measureText(t).width > w - 20 && size > 24) g.font = `bold ${(size -= 2)}px serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.lineJoin = 'round';
          g.lineWidth = 5;
          g.strokeStyle = '#5a3c0e';
          g.strokeText(t, w / 2, h / 2 + 2);
          g.fillStyle = '#d9a73e';
          g.fillText(t, w / 2, h / 2 + 2);
          g.fillStyle = 'rgba(255, 236, 170, 0.6)';
          g.fillText(t, w / 2 - 1, h / 2);
        });
        const num = fAdd(planeGeo(2.6, 1.06), new THREE.MeshBasicMaterial({ map: numTex, transparent: true, fog: false }), 0, archTop(0) + 1.3, APOTHEM_IN - 0.04, Math.PI);
        num.renderOrder = 1;
      } else if (info.kind !== 'exit' && info.yi !== -3) fAdd(planeGeo(2.6, 0.52), new THREE.MeshBasicMaterial({ map: plqTex, fog: false }), 0, oH + (small ? 0.55 : 1.2), APOTHEM_IN - 0.06, Math.PI);
      // heraldic banners either side of each room's grand door (Sam asked for them back, without the counts or a
      // numeral): velvet in the room's colour on a gilt rod, the room's emblem, its name, a point and a tassel
      if (info.kind === 'door' && info.yi >= 0) {
        const col = new THREE.Color(PALETTE[(info.yi * 3) % PALETTE.length]);
        const deep = col.clone().lerp(new THREE.Color(0x120c18), 0.45).getStyle();
        const dark = col.clone().lerp(new THREE.Color(0x120c18), 0.72).getStyle();
        const room = WHY_ROOMS[info.yi];
        const emblem: Record<string, string> = { tried: '1×', free: '$0', mood: '☾', big: '★', friends: '♥', bin: '%' };
        const BW = 120;
        const BH = 320;
        const banTex = canvasTexture(BW, BH, (g, w, h) => {
          g.clearRect(0, 0, w, h);
          const vel = g.createLinearGradient(0, 0, w, 0);
          vel.addColorStop(0, dark);
          vel.addColorStop(0.45, deep);
          vel.addColorStop(1, dark);
          // the cloth, cut to a point at the foot
          const tip = h - 34;
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(w, 0);
          g.lineTo(w, tip);
          g.lineTo(w / 2, h);
          g.lineTo(0, tip);
          g.closePath();
          g.fillStyle = vel;
          g.fill();
          // gold border, inset, following the point
          g.strokeStyle = '#d9a73e';
          g.lineWidth = 5;
          g.beginPath();
          g.moveTo(8, 6);
          g.lineTo(w - 8, 6);
          g.lineTo(w - 8, tip - 3);
          g.lineTo(w / 2, h - 12);
          g.lineTo(8, tip - 3);
          g.closePath();
          g.stroke();
          g.textAlign = 'center';
          g.textBaseline = 'alphabetic';
          const gold = (t: string, font: string, y: number) => {
            g.font = font;
            g.fillStyle = '#4a2c0c';
            g.fillText(t, w / 2 + 1, y + 2);
            g.fillStyle = '#f3cf72';
            g.fillText(t, w / 2, y);
          };
          // no numeral at the top (Sam): the emblem leads, the numeral is over the door
          gold(emblem[room?.id ?? ''] ?? '✦', 'bold 40px serif', 72);
          px(g, '#d9a73e', w / 2 - 22, 88, 44, 3);
          // the name, in serif capitals, as many lines as it takes
          const lines = info.label.toUpperCase().split(' ').reduce<string[]>((ls, wd) => {
            const last = ls[ls.length - 1];
            if (last && `${last} ${wd}`.length <= 8) ls[ls.length - 1] = `${last} ${wd}`;
            else ls.push(wd);
            return ls;
          }, []);
          lines.slice(0, 6).forEach((l, i) => gold(l, 'bold 19px serif', 126 + i * 22));
        });
        const goldM = lam(0xd9a73e);
        [-1, 1].forEach((sd) => {
          const BWm = 1.8;
          const BHm = 4.8;
          const bTop = archTop(0) + 2.05;
          // centred between the door's gold architrave and the column's shaft as you see them from the middle of the
          // Rotunda (from 3 m out: the column stands 1.2 m proud of the wall, so it reads further out than it is)
          const archEdge = doorW / 2 + 0.28;
          const colEdge = ((vx - 0.86) * (APOTHEM_IN - 3)) / (vz - 3);
          const bx = (sd * (archEdge + colEdge)) / 2;
          const b = fAdd(planeGeo(BWm, BHm), new THREE.MeshBasicMaterial({ map: banTex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }), bx, bTop - BHm / 2, APOTHEM_IN - 0.12, Math.PI);
          b.renderOrder = 1;
          // the gilt rod and its finials, on two brackets into the wall
          const rod = fAdd(new THREE.CylinderGeometry(0.035, 0.035, BWm + 0.36, 8), goldM, bx, bTop + 0.04, APOTHEM_IN - 0.14);
          rod.rotation.z = Math.PI / 2;
          [-1, 1].forEach((e) => {
            fAdd(new THREE.SphereGeometry(0.075, 8, 6), goldM, bx + e * (BWm / 2 + 0.2), bTop + 0.04, APOTHEM_IN - 0.14);
            fAdd(boxGeo(0.05, 0.05, 0.14), goldM, bx + e * (BWm / 2 - 0.1), bTop + 0.04, APOTHEM_IN - 0.07);
          });
          // the tassel under the point
          fAdd(boxGeo(0.02, 0.14, 0.02), goldM, bx, bTop - BHm - 0.05, APOTHEM_IN - 0.12);
          const tassel = fAdd(new THREE.ConeGeometry(0.07, 0.22, 8), goldM, bx, bTop - BHm - 0.22, APOTHEM_IN - 0.12);
          tassel.rotation.x = Math.PI;
        });
      }
      // the library's door: its name in gilt over the arch, like the rooms' banners' gilt
      if (info.kind === 'door' && info.yi === -3) {
        const nameTex = canvasTexture(512, 64, (g, w, h) => {
          g.clearRect(0, 0, w, h);
          g.font = 'bold 30px serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.lineJoin = 'round';
          g.lineWidth = 5;
          g.strokeStyle = '#5a3c0e';
          g.strokeText('THE GREAT UNPLAYED LIBRARY', w / 2, h / 2 + 2, w - 12);
          g.fillStyle = '#d9a73e';
          g.fillText('THE GREAT UNPLAYED LIBRARY', w / 2, h / 2 + 2, w - 12);
        });
        const nm = fAdd(planeGeo(4.6, 0.58), new THREE.MeshBasicMaterial({ map: nameTex, transparent: true, fog: false }), 0, archTop(0) + 1.3, APOTHEM_IN - 0.04, Math.PI);
        nm.renderOrder = 1;
      }
      // the exit: a fire door in a metal-lined opening, an EXIT sign over it; click it and you're out front
      if (info.kind === 'exit') {
        const liner = lam(0x5d646c);
        [-1, 1].forEach((sd) => fAdd(boxGeo(DOOR_LINER, DOOR_H + DOOR_LINER, WT), liner, sd * (DOOR_W / 2 + DOOR_LINER / 2), (DOOR_H + DOOR_LINER) / 2, wz));
        fAdd(boxGeo(DOOR_W + 2 * DOOR_LINER, DOOR_LINER, WT), liner, 0, DOOR_H + DOOR_LINER / 2, wz);
        const exitDoor = new THREE.Group();
        exitDoor.position.set(0, 0, APOTHEM_IN + 0.06);
        exitDoor.rotation.y = Math.PI; // its push bar faces the Rotunda
        faceG.add(exitDoor);
        const slab = new THREE.Mesh(boxGeo(DOOR_W - 0.02, DOOR_H, 0.06), lam(0x4a5060));
        slab.position.set(0, DOOR_H / 2, 0);
        exitDoor.add(slab);
        loadProp(`${import.meta.env.BASE_URL}models/props/door-emergency.glb`, {
          fit: { min: [-DOOR_W / 2 + 0.005, 0.012, -0.035], max: [DOOR_W / 2 - 0.005, DOOR_H - 0.005, 0.035] },
          tint: 0xeae6dc,
        }).then((m) => {
          if (!m || !alive) return;
          slab.visible = false;
          exitDoor.add(m);
        });
        const exitTex = canvasTexture(64, 22, (g, w, h) => {
          px(g, '#0b1b0e', 0, 0, w, h);
          g.fillStyle = '#46ff8a';
          g.font = 'bold 14px monospace';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('EXIT', w / 2, h / 2 + 1);
        });
        const sign = fAdd(boxGeo(0.62, 0.22, 0.06), [lam(0x2a2d33), lam(0x2a2d33), lam(0x2a2d33), lam(0x2a2d33), new THREE.MeshBasicMaterial({ map: exitTex, fog: false }), lam(0x2a2d33)], 0, DOOR_H + 0.42, APOTHEM_IN - 0.05, Math.PI);
        const exitGlow = new THREE.PointLight(0x46ff8a, 1.4, 3.2);
        exitGlow.position.set(0, DOOR_H + 0.3, APOTHEM_IN - 0.6);
        faceG.add(exitGlow);
        heroToys.push({ obj: exitDoor, hit: { kind: 'front-exit' } });
        heroToys.push({ obj: sign, hit: { kind: 'front-exit' } });
      }
      // the way back: one ordinary door, hinged on the left, swinging into the Rotunda
      else if (small) {
        const pivot = new THREE.Group();
        // at the hallway face of the wall, in its frame, like every other ordinary door
        pivot.position.set(-DOOR_W / 2, 0, APOTHEM_IN + WT - 0.05);
        faceG.add(pivot);
        const slab = new THREE.Mesh(boxGeo(DOOR_W - 0.02, DOOR_H, 0.06), lam(0x6e543a));
        slab.position.set(DOOR_W / 2, DOOR_H / 2, 0);
        pivot.add(slab);
        standardDoor(pivot, 1, [slab]);
        const door = { yi: info.yi, left: pivot, right: null, t: 0, target: 0 };
        grandDoors.push(door);
        heroToys.push({
          obj: pivot,
          hit: { kind: 'note', label: 'Door', lines: [] },
          act: () => {
            door.target = door.target ? 0 : 1;
            sfx.knock();
          },
        });
      }
      // the grand double door (closed; click it): stand-in leaves until Sam's door model lands
      else if (info.kind === 'door') {
        const group = new THREE.Group();
        group.position.set(0, 0, APOTHEM_IN + WT / 2);
        faceG.add(group);
        const leaf = (sd: -1 | 1) => {
          const pivot = new THREE.Group();
          pivot.position.set(sd * GRAND_DOOR_HALF, 0, 0);
          group.add(pivot);
          return pivot;
        };
        const left = leaf(-1);
        const right = leaf(1);
        const wood = lam(0x4a2f1e);
        const standIns = [left, right].map((p, i) => {
          const m = new THREE.Mesh(boxGeo(GRAND_DOOR_HALF - 0.02, doorH, 0.16), wood);
          m.position.set((i === 0 ? 1 : -1) * (GRAND_DOOR_HALF / 2), doorH / 2, 0);
          p.add(m);
          return m;
        });
        const door = { yi: info.yi, left, right, t: 0, target: 0 };
        grandDoors.push(door);
        doorSlots.push({ group, left, right, standIns });
        heroToys.push({
          obj: group,
          hit: { kind: 'note', label: info.yi === -2 ? 'The Rotunda' : info.yi === -3 ? 'The library doors' : `${info.label}: the doors`, lines: [] },
          act: () => {
            door.target = door.target ? 0 : 1;
            sfx.whirr();
            window.setTimeout(() => sfx.knock(), door.target ? 900 : 700);
            // the shop's own door behind it follows: opens once the grand door's out of the way, shuts with it
            const shop = partitionDoors.find((p) => p.ri === info.yi);
            if (shop) {
              if (door.target) window.setTimeout(() => door.target && shop.open(), 1300);
              else shop.close();
            }
          },
        });
      }
    }
    // Sam's grand door, split down the middle seam into two leaves hinged at the outer edges
    const astragalM = new THREE.MeshLambertMaterial({ color: 0x3a2818 });
    if (doorSlots.length) {
      loadProp(`${import.meta.env.BASE_URL}models/props/granddoor.glb`, { place: { at: [0, 0], height: GRAND_DOOR_H, rotateY: Math.PI }, tint: 0xf0e6d6 }).then((model) => {
        if (!model || !alive) return;
        model.updateMatrixWorld(true);
        // the seam is the model's own middle
        const whole = new THREE.Box3().setFromObject(model);
        const seam = (whole.min.x + whole.max.x) / 2;
        const halves: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[] }>[] = [[], []];
        model.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const geo = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mesh.matrixWorld);
          const pos = geo.getAttribute('position') as THREE.BufferAttribute;
          const names = Object.keys(geo.attributes);
          const srcs = names.map((n) => geo.getAttribute(n) as THREE.BufferAttribute);
          // each side's vertices, every attribute flattened; triangles that cross the seam are cut along it,
          // so both leaves end in a clean straight edge instead of a ragged zigzag
          const out: number[][][] = [names.map(() => []), names.map(() => [])];
          const vert = (i: number) => srcs.map((a) => Array.from({ length: a.itemSize }, (_, c) => a.array[i * a.itemSize + c] as number));
          const lerp = (a: number[][], b: number[][], t: number) => a.map((arr, k) => arr.map((v, c) => v + (b[k][c] - v) * t));
          const emit = (side: number, poly: number[][][]) => {
            for (let k = 1; k + 1 < poly.length; k++)
              [poly[0], poly[k], poly[k + 1]].forEach((v) => v.forEach((arr, ai) => out[side][ai].push(...arr)));
          };
          for (let t = 0; t < pos.count; t += 3) {
            const tri = [vert(t), vert(t + 1), vert(t + 2)];
            const d = tri.map((v) => v[0][0] - seam);
            if (d.every((x) => x <= 1e-5)) emit(0, tri);
            else if (d.every((x) => x >= -1e-5)) emit(1, tri);
            else
              [0, 1].forEach((side) => {
                const inside = (x: number) => (side === 0 ? x <= 0 : x >= 0);
                const poly: number[][][] = [];
                for (let k = 0; k < 3; k++) {
                  const a = tri[k];
                  const b = tri[(k + 1) % 3];
                  const da = d[k];
                  const db = d[(k + 1) % 3];
                  if (inside(da)) poly.push(a);
                  if (inside(da) !== inside(db)) {
                    const cut = lerp(a, b, da / (da - db));
                    cut[0][0] = seam;
                    poly.push(cut);
                  }
                }
                if (poly.length >= 3) emit(side, poly);
              });
          }
          [0, 1].forEach((side) => {
            const part = new THREE.BufferGeometry();
            names.forEach((n, ai) => part.setAttribute(n, new THREE.BufferAttribute(new Float32Array(out[side][ai]), srcs[ai].itemSize)));
            // hinge at the leaf's outer edge
            part.translate(-seam + (side === 0 ? GRAND_DOOR_HALF : -GRAND_DOOR_HALF), 0, 0);
            customGeos.push(part);
            halves[side].push({ geo: part, mat: mesh.material });
          });
          geo.dispose();
        });
        // fit the model's width to the doorway
        const box = new THREE.Box3().setFromObject(model);
        const sx = (GRAND_DOOR_HALF * 2) / Math.max(0.01, box.max.x - box.min.x);
        doorSlots.forEach(({ left, right, standIns }) => {
          standIns.forEach((m) => (m.visible = false));
          [left, right].forEach((pivot, side) => {
            halves[side].forEach(({ geo, mat }) => {
              const m = new THREE.Mesh(geo, mat);
              m.scale.x = sx;
              m.position.x = (side === 0 ? GRAND_DOOR_HALF : -GRAND_DOOR_HALF) * (1 - sx);
              pivot.add(m);
            });
          });
          // an astragal down the meeting edge, on the right leaf, so the seam reads as made: a slim strip on each
          // face (Sam: the full-depth board looked like a thick plank when the door swung open)
          [whole.min.z, whole.max.z].forEach((fz) => {
            const astragal = new THREE.Mesh(boxGeo(0.045, GRAND_DOOR_H * ARCH_PROFILE[9] - 0.1, 0.025), astragalM);
            astragal.position.set(-GRAND_DOOR_HALF, (GRAND_DOOR_H * ARCH_PROFILE[9] - 0.1) / 2 + 0.03, fz + (fz === whole.min.z ? -0.008 : 0.008));
            right.add(astragal);
          });
        });
      });
    }

    // Sam's marble column (fluted, gold capital and base) at each corner, up to the cornice
    if (columnSlots.length) {
      loadProp(`${import.meta.env.BASE_URL}models/props/marblecolumn.glb`, { place: { at: [0, 0], height: ROT_H - 0.5 }, tint: 0xffffff }).then((model) => {
        if (!model || !alive) return;
        columnSlots.forEach(({ face, x, z, standIn }) => {
          const c = model.clone();
          c.position.x += x;
          c.position.z += z;
          c.rotation.y = Math.PI / 8;
          face.add(c);
          standIn.visible = false;
        });
      });
    }

    // ---- the dome: a pebble mosaic of moving water, seen from below. A sun at the crown, ripples of light,
    // patches of blue drifting on slow currents; the whole dome cycles shallows -> open sea -> lagoon.
    const domeR = R_IN - 0.1;
    oceanDome = buildOceanDome(domeR, 11);
    oceanDome.mesh.position.set(0, ROT_H + 0.25, 0);
    rotunda.add(oceanDome.mesh);
    const footRing = new THREE.Mesh(new THREE.TorusGeometry(domeR - 0.2, 0.2, 6, 48), gold);
    footRing.rotation.x = Math.PI / 2;
    footRing.position.y = ROT_H + 0.3;
    rotunda.add(footRing);
    customGeos.push(footRing.geometry);

    // shafts of sunlight falling through the water onto the floor
    // (they fade out on the way down, so they don't fog the view across the floor to the sky)
    const shaftFade = canvasTexture(4, 64, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.55, '#888888');
      gr.addColorStop(0.85, '#000000');
      gr.addColorStop(1, '#000000');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    shaftFade.magFilter = shaftFade.minFilter = THREE.LinearFilter;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const top = new THREE.Vector3(Math.sin(a) * 6.5, ROT_H + 8, Math.cos(a) * 6.5);
      const foot = new THREE.Vector3(Math.sin(a + 0.5) * 9.2, 0.02, Math.cos(a + 0.5) * 9.2);
      const len = top.distanceTo(foot);
      const col = new THREE.Color(['#bff7f0', '#7fd8ff', '#fff1c9', '#a3f7bf'][i % 4]);
      const mat = new THREE.MeshBasicMaterial({ color: col, alphaMap: shaftFade, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.6, len, 12, 1, true), mat);
      shaft.position.copy(top).add(foot).multiplyScalar(0.5);
      shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize());
      rotunda.add(shaft);
      customGeos.push(shaft.geometry);
      shafts.push({ mat, base: 0.1, phase: i * 1.7 });
      const poolMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const pool = rAdd(new THREE.CircleGeometry(1.7, 20), poolMat, foot.x, 0.02, foot.z);
      pool.rotation.x = -Math.PI / 2;
      customGeos.push(pool.geometry);
      shafts.push({ mat: poolMat, base: 0.22, phase: i * 1.7 + 0.4 });
    }

    // ---- the middle: a hole in the floor with the night sky underneath, the orrery over it, jellyfish above
    center = buildRotundaCenter({
      items: all,
      buckets,
      colorOf: (item) => aisleColorByGenre.get(item.genre?.trim() ?? '') ?? 0xc9b79c,
      pitR: PIT_R,
      railR: RAIL_R,
      gold,
      domeY: ROT_H + 0.25,
      domeR,
      swimR: APOTHEM_IN - 3,
      reduce: opts.reduce,
    });
    rotunda.add(center.group);
    heroToys.push(...center.toys);
    center.onStairs = (down) => stageRef.onStairs?.(down);
  }

  // ============================================================================
  // 3. FUNNELING ENTRY WEDGE (Sector 0, angle = 0° South: wide at Lobby -> narrows to Rotunda!)
  // ============================================================================
  const entryWedge = new THREE.Group();
  entryWedge.position.set(0, 0, CZ);
  scene.add(entryWedge);
  {
    const eAdd = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      entryWedge.add(m);
      return m;
    };
    // the carpet at the sales floor's scale (1.5 m a tile): the wedge's UVs span its full width and depth
    const wedgeW = 2 * APOTHEM_OUT * Math.tan(Math.PI / 8);
    const eFloor = eAdd(wedgeFloorGeo, lam(0xffffff, { map: repeatOf(baseCarpet, wedgeW / 1.5, (APOTHEM_OUT - APOTHEM_IN) / 1.5) }), 0, 0, 0);
    const eCeil = eAdd(wedgeCeilGeo, lam(0xffffff, { map: baseCeil }), 0, WEDGE_H, 0);
    void eFloor;
    void eCeil;

    // A plain office hallway down the middle of the wedge, from the second door to an ordinary door into the
    // Rotunda. (The rest of the wedge is the space round it: you only glimpse it through the year rooms'
    // folded doorways, so the hallway's walls are painted on both sides.)
    const zIn = APOTHEM_IN + 0.3; // the Rotunda wall's outer face
    const zOut = APOTHEM_OUT;
    const L = zOut - zIn;
    const zc = (zIn + zOut) / 2;
    const H = ROOM.h;
    const paintM = (w: number, h: number) => lam(0xffffff, { map: repeatOf(basePaint, w / 1.2, h / 1.5), side: THREE.DoubleSide });
    const wainsM = (w: number) => lam(0xffffff, { map: repeatOf(baseWains, w / 0.4, 1), side: THREE.DoubleSide });
    const railM = lam(0xd9a73e, { side: THREE.DoubleSide });
    const wallSeg = (len: number, cx: number, cz: number, ry: number, y0 = 0, y1 = H) => {
      if (len <= 0.01) return;
      if (y1 > WAINSCOT + 0.05) eAdd(planeGeo(len, y1 - Math.max(y0, WAINSCOT + 0.05)), paintM(len, y1 - WAINSCOT), cx, (Math.max(y0, WAINSCOT + 0.05) + y1) / 2, cz, ry);
      if (y0 < WAINSCOT) {
        eAdd(planeGeo(len, 0.05), railM, cx, WAINSCOT + 0.025, cz, ry);
        eAdd(planeGeo(len, WAINSCOT), wainsM(len), cx, WAINSCOT / 2, cz, ry);
      }
    };
    const hf = eAdd(planeGeo(ENTRY_HALL_W, L), lam(0xffffff, { map: repeatOf(baseCarpet, ENTRY_HALL_W / 1.5, L / 1.5) }), 0, 0.006, zc);
    hf.rotation.x = -Math.PI / 2;
    const hc = eAdd(planeGeo(ENTRY_HALL_W, L), lam(0xffffff, { map: repeatOf(baseCeil, ENTRY_HALL_W / 0.6, L / 0.6), side: THREE.DoubleSide }), 0, H, zc);
    hc.rotation.x = Math.PI / 2;
    // the long walls
    wallSeg(L, -ENTRY_HALL_W / 2, zc, Math.PI / 2);
    wallSeg(L, ENTRY_HALL_W / 2, zc, -Math.PI / 2);
    // the near end: painted right up to the second door's frame (in front of the vestibule's fill boards)
    [-1, 1].forEach((sd) => wallSeg(ENTRY_HALL_W / 2 - DOOR_W / 2, sd * (DOOR_W / 2 + (ENTRY_HALL_W / 2 - DOOR_W / 2) / 2), zOut - 0.056, Math.PI));
    eAdd(planeGeo(DOOR_W, H - DOOR_H), paintM(DOOR_W, H - DOOR_H), 0, DOOR_H + (H - DOOR_H) / 2, zOut - 0.056, Math.PI);
    // and the second door's frame, hallway side
    {
      const jM = lam(0x5d646c);
      const F = 0.065;
      [-1, 1].forEach((sd) => eAdd(boxGeo(F, DOOR_H + F, 0.08), jM, sd * (DOOR_W / 2 + F / 2), (DOOR_H + F) / 2, zOut - 0.09));
      eAdd(boxGeo(DOOR_W + F * 2, F, 0.08), jM, 0, DOOR_H + F / 2, zOut - 0.09);
    }
    // the far end: the back of the Rotunda wall, painted like the hall, round an ordinary door
    const dw = DOOR_W;
    const dh = DOOR_H;
    [-1, 1].forEach((sd) => wallSeg(ENTRY_HALL_W / 2 - dw / 2, sd * (dw / 2 + (ENTRY_HALL_W / 2 - dw / 2) / 2), zIn + 0.012, 0));
    eAdd(planeGeo(dw, H - dh), paintM(dw, H - dh), 0, dh + (H - dh) / 2, zIn + 0.012, 0);
    // a hollow-metal frame like the Lobby's, and a small sign over it
    {
      const jambM = lam(0x5d646c);
      const F = 0.065;
      const fz = zIn + 0.05;
      [-1, 1].forEach((sd) => {
        eAdd(boxGeo(F, dh + F, 0.1), jambM, sd * (dw / 2 + F / 2), (dh + F) / 2, fz);
        eAdd(boxGeo(0.025, dh + F + 0.025, 0.012), jambM, sd * (dw / 2 + F + 0.0125), (dh + F + 0.025) / 2, fz + 0.05);
      });
      eAdd(boxGeo(dw + F * 2, F, 0.1), jambM, 0, dh + F / 2, fz);
      // the lining through the Rotunda wall (0.3 m of marble), so you can't see stone or daylight round the door
      const wt = zIn - APOTHEM_IN;
      [-1, 1].forEach((sd) => eAdd(boxGeo(DOOR_LINER, dh + DOOR_LINER, wt), jambM, sd * (dw / 2 + DOOR_LINER / 2), (dh + DOOR_LINER) / 2, APOTHEM_IN + wt / 2));
      eAdd(boxGeo(dw + 2 * DOOR_LINER, DOOR_LINER, wt), jambM, 0, dh + DOOR_LINER / 2, APOTHEM_IN + wt / 2);
      // a stop bead on the hallway side (the door swings away from it, into the Rotunda): the model's leaf is
      // 2-3 cm narrower than its box (hinges one side, lever the other), so without it the Rotunda shows
      // down both edges and over the top. A low saddle closes the gap under the door the same way.
      const STOP = 0.04;
      const sz = zIn - 0.004;
      [-1, 1].forEach((sd) => eAdd(boxGeo(STOP, dh, 0.02), jambM, sd * (dw / 2 - STOP / 2), dh / 2, sz));
      eAdd(boxGeo(dw, STOP, 0.02), jambM, 0, dh - STOP / 2, sz);
      eAdd(boxGeo(dw, 0.016, 0.06), jambM, 0, 0.008, zIn + 0.015);

      const signTex = canvasTexture(160, 32, (g, w, h) => {
        px(g, '#16171f', 0, 0, w, h);
        g.strokeStyle = '#ffd866';
        g.lineWidth = 2;
        g.strokeRect(2, 2, w - 4, h - 4);
        g.fillStyle = '#ffd866';
        g.font = 'bold 15px monospace';
        g.textAlign = 'center';
        g.fillText('THE ROTUNDA', w / 2, 21);
      });
      eAdd(planeGeo(0.9, 0.18), new THREE.MeshBasicMaterial({ map: signTex, fog: false }), 0, dh + 0.32, zIn + 0.02);
    }
    // fluorescent panels down the middle
    const stripM = new THREE.MeshBasicMaterial({ color: 0xfff5dc, fog: false });
    for (let rz = zIn + 1.6; rz < zOut - 0.8; rz += 3.2) {
      const t = eAdd(planeGeo(0.6, 1.2), stripM, 0, H - 0.01, rz);
      t.rotation.x = Math.PI / 2;
    }
  }

  // ============================================================================
  // 4. NORTH PLANETARIUM WEDGE (Sector 4, angle = 180° North: connects Rotunda to Planetarium!)
  // ============================================================================
  const northWedge = new THREE.Group();
  northWedge.position.set(0, 0, CZ);
  northWedge.rotation.y = Math.PI;
  scene.add(northWedge);
  {
    const nAdd = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      northWedge.add(m);
      return m;
    };
    const darkFloor = new THREE.MeshBasicMaterial({ color: 0x16142a, fog: false });
    const darkWall = new THREE.MeshBasicMaterial({ color: 0x1d1a38, fog: false });
    // with the library here its anteroom and hall stand in this wedge: only the side walls stay
    if (!LIBRARY) {
      nAdd(wedgeFloorGeo, darkFloor, 0, 0, 0);
      nAdd(wedgeCeilGeo, new THREE.MeshBasicMaterial({ color: 0x0d0c1c, fog: false }), 0, WEDGE_H, 0);
    }
    const sideLen = R_OUT - R_IN;
    const midR = (R_IN + R_OUT) / 2;
    [-1, 1].forEach((sd) => {
      const a = sd * (Math.PI / 8);
      const wx = Math.sin(a) * midR;
      const wz = Math.cos(a) * midR;
      const ry = a - sd * (Math.PI / 2);
      nAdd(planeGeo(sideLen, WEDGE_H), darkWall, wx, WEDGE_H / 2, wz, ry);
      nAdd(planeGeo(sideLen, 0.06), new THREE.MeshBasicMaterial({ color: 0x5ac8fa, fog: false }), wx, WAINSCOT + 0.03, wz, ry);
    });
    // Outer North wall with 1.3m opening into the Planetarium dome passage
    const outW = 2 * APOTHEM_OUT * Math.tan(Math.PI / 8);
    const sW = (outW - 1.3) / 2;
    if (!LIBRARY) {
      [-1, 1].forEach((sd) => {
        nAdd(planeGeo(sW, WEDGE_H), darkWall, sd * (0.65 + sW / 2), WEDGE_H / 2, APOTHEM_OUT, Math.PI);
      });
      nAdd(planeGeo(1.3, WEDGE_H - 2.1), darkWall, 0, 2.1 + (WEDGE_H - 2.1) / 2, APOTHEM_OUT, Math.PI);
    }
  }

  // ============================================================================
  // 4b. THE GREAT UNPLAYED LIBRARY, past the north door: its own module (greatLibrary.ts). Its anteroom
  // runs from the Rotunda wall (outer face, APOTHEM_IN + 0.3) to the library's front wall; the hall goes on north.
  // ============================================================================
  const owned = new Set([...opts.inventory.shelved, ...opts.inventory.stockroom].map((i) => i.appId));
  const library: GreatLibrary | null = LIBRARY
    ? buildGreatLibrary({
        origin: new THREE.Vector3(0, 0, CZ - (APOTHEM_IN + 0.3) - LIBRARY_ANTEROOM_D - 0.75),
        doorOpen: () => grandDoors.find((d) => d.yi === -3)?.t ?? 0,
        owned: opts.owns ?? ((id) => owned.has(id)),
        sample: opts.library === 'sample',
        reduce: opts.reduce,
        addToy: (t) => stageRef?.toys.push(t),
      })
    : null;
  if (library) scene.add(library.group);

  // ============================================================================
  // 5. SIX WEDGE ROOMS: WHY IT'S WAITING (Sectors 1,2,3 West & 5,6,7 East)
  // Front half (APOTHEM_IN..ZM): the Stacks, five release years to an aisle, in the room's own motif.
  // A themed doorway through a partition at ZM, then the back half: the room itself and its pedestal.
  // Walkways stay clear in every room: the centre aisle (|x| < 1.1) and the cross aisle along the
  // Inchworm's ring (r = R_RING ± 0.9), where the side doors are.
  // ============================================================================
  const ZM = APOTHEM_IN + BAND; // 19.6: where the partition used to be (Sam: one room per wedge now)
  /**
   * The shop front: a wall across the room right behind the Rotunda wall (the grand doors swing out into
   * the Rotunda), with the room's own way in. Through the grand door, then through the room's entrance:
   * a themed door, or (Sam: Meow Wolf, integrated) the room's own object you walk through.
   */
  const SHOP_Z = APOTHEM_IN + 0.3 + 0.12;
  /** Each room's shop-front door: closed, it blocks the doorway. */
  const partitionDoors: Array<{ ri: number; half: number; door: { t: number; target: number }; open: () => void; close: () => void }> = [];
  /** Where you are, for things that react to you (the letterbox flap). Kept up by focus(). */
  let playerX = 0;
  let playerZ = 0;
  /** Per-room animation (the centrepiece machines), run only while the room is in view. */
  const roomTicks: Array<{ room: THREE.Object3D; tick: (dt: number, t: number) => void }> = [];
  const beats: Array<BobBeat | undefined> = [];
  /** Each door's opening (width, height), sized like the real thing (Sam): a garage door is wide and low, a club door is one leaf. */
  const DOOR_SIZE: Record<WhyRoomId, [number, number]> = {
    tried: [2.5, 2.6], // laundromat: a round hole into a drum you walk through
    free: [2.6, 2.3], // mail room: a giant letterbox, flap and all
    mood: [2.0, 3.0], // library doors, the tallest
    big: [2.4, 2.7], // barn door on a rail
    friends: [1.1, 2.2], // padded club door, one leaf
    bin: [2.7, 2.3], // single-car garage door
  };
  /** Sam's models for the rooms, loaded once each and cloned (keyed by file and tint). */
  const roomProps = new Map<string, Promise<THREE.Group | null>>();
  const roomProp = (file: string, tint: number) => {
    const key = `${file}:${tint}`;
    if (!roomProps.has(key)) roomProps.set(key, loadProp(`${import.meta.env.BASE_URL}models/props/${file}.glb`, { place: { at: [0, 0], height: 1 }, tint }));
    return roomProps.get(key)!;
  };
  const halfAt = (z: number) => z * Math.tan(Math.PI / 8);
  type Motif = {
    wall: number;
    wains: number;
    floor: [string, string];
    floorKind: 'planks' | 'check' | 'confetti';
    ceil: number;
    light: number;
    frame: number;
    shelf: number;
    sign: [string, string];
    back: { wall: number; floor: number; ceil: number; floorKind?: 'check' };
    fog: number;
  };
  const MOTIF: Record<WhyRoomId, Motif> = {
    tried: { wall: 0x8fc4bc, wains: 0x5f9a92, floor: ['#e8eef0', '#a8bcc2'], floorKind: 'check', ceil: 0xe8eeea, light: 0xe8fff8, frame: 0xdfe6e4, shelf: 0xffffff, sign: ['#ffffff', '#2a6a64'], back: { wall: 0x6d5a4a, floor: 0x4a3a30, ceil: 0xd9d0be }, fog: 0x4a6a66 },
    // Sam: Pee-wee's-Playhouse loud. Sky blue, a sunflower wainscot, a candy checkerboard floor.
    free: { wall: 0x58b4e0, wains: 0xffc93c, floor: ['#f6e7a8', '#ff7aa8'], floorKind: 'check', ceil: 0xf3e6ff, light: 0xfff6e0, frame: 0x9fb3bf, shelf: 0xdfe8ee, sign: ['#ffe14d', '#c0392b'], back: { wall: 0x5b6b72, floor: 0x3c4448, ceil: 0xcfd5d8 }, fog: 0x7aa8d0 },
    mood: { wall: 0x2f3a34, wains: 0x3a2a1c, floor: ['#3a3a42', '#2e2e35'], floorKind: 'planks', ceil: 0x2a2826, light: 0x9fffb0, frame: 0x8a6a40, shelf: 0xcfc4b0, sign: ['#2a1f12', '#e8d4a0'], back: { wall: 0x3d4a3a, floor: 0x55504a, ceil: 0xe0dcd0 }, fog: 0x1e2420 },
    big: { wall: 0x3e4a30, wains: 0x5a4428, floor: ['#6a5236', '#54412a'], floorKind: 'planks', ceil: 0x2a2620, light: 0xffb04a, frame: 0x9a7a4a, shelf: 0x8a6a3a, sign: ['#7a5a32', '#fff3d0'], back: { wall: 0x4a5a3a, floor: 0x5a4a38, ceil: 0x2a2620 }, fog: 0x24281c },
    friends: { wall: 0x2a2040, wains: 0x1e1430, floor: ['#2a1a40', '#3a2458'], floorKind: 'confetti', ceil: 0x1a1428, light: 0xff7ae0, frame: 0x1e1430, shelf: 0x2a1e40, sign: ['#140c24', '#ff7ae0'], back: { wall: 0x3e3358, floor: 0x5a4466, ceil: 0x2a2438 }, fog: 0x1c1428 },
    bin: { wall: 0xc8c0ae, wains: 0x8a8478, floor: ['#8e8c86', '#84827c'], floorKind: 'planks', ceil: 0x6a6660, light: 0xfff0c8, frame: 0xeeeeee, shelf: 0xffffff, sign: ['#c01818', '#ffffff'], back: { wall: 0xd8d6c8, floor: 0x8c8a80, ceil: 0xe8e6dc, floorKind: 'check' }, fog: 0x8a8a80 },
  };
  const MOOD_LIGHT: Record<string, number> = {
    cozy: 0xffc98a,
    spooky: 0x8a6cff,
    story: 0x9fffb0,
    friends: 0xff9fe0,
    quick: 0x5ad7ff,
    big: 0xffb04a,
    challenge: 0xff5a5a,
    adrenaline: 0xff4a3a,
    thinky: 0x8ab4ff,
  };
  const roomLook: Array<{ light: number; fog: number }> = [];
  const roomLight = WHY_ROOMS.map((r, i) => {
    const m = r.id === 'mood' ? topMoodOf(whyItems[i]) : null;
    return m ? (MOOD_LIGHT[m] ?? MOTIF[r.id].light) : MOTIF[r.id].light;
  });
  const poolTex = canvasTexture(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0.85)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.32)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
  poolTex.magFilter = THREE.LinearFilter;
  poolTex.minFilter = THREE.LinearFilter;
  /** A trapezoid of the wedge between z0 and z1, with UVs in metres (for repeating textures). */
  const zoneQuad = (z0: number, z1: number, down = false) => {
    const a = halfAt(z0);
    const b = halfAt(z1);
    const g = new THREE.BufferGeometry();
    const up = [-a, 0, z0, b, 0, z1, a, 0, z0, -a, 0, z0, -b, 0, z1, b, 0, z1];
    const dn = [-a, 0, z0, a, 0, z0, b, 0, z1, -a, 0, z0, b, 0, z1, -b, 0, z1];
    const v = new Float32Array(down ? dn : up);
    const uv = new Float32Array((v.length / 3) * 2);
    for (let i = 0; i < v.length / 3; i++) {
      uv[i * 2] = v[i * 3];
      uv[i * 2 + 1] = v[i * 3 + 2];
    }
    g.setAttribute('position', new THREE.BufferAttribute(v, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.computeVertexNormals();
    customGeos.push(g);
    return g;
  };
  const stacksFloorGeo = zoneQuad(APOTHEM_IN, ZM);
  const stacksCeilGeo = zoneQuad(APOTHEM_IN, ZM, true);
  const backFloorGeo = zoneQuad(ZM, APOTHEM_OUT);
  const backCeilGeo = zoneQuad(ZM, APOTHEM_OUT, true);
  const repeatTex = (t: THREE.CanvasTexture, perMetre: number) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(perMetre, perMetre);
    return t;
  };
  const floorTex = (m: Motif) => {
    const [a, b] = m.floor;
    if (m.floorKind === 'check')
      return repeatTex(
        canvasTexture(8, 8, (g) => {
          for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) px(g, ((i >> 2) + (j >> 2)) % 2 ? a : b, i, j, 1, 1);
        }),
        1.5,
      );
    if (m.floorKind === 'confetti')
      return repeatTex(
        canvasTexture(32, 32, (g) => {
          px(g, a, 0, 0, 32, 32);
          for (let i = 0; i < 14; i++) px(g, WR_PAL[i % WR_PAL.length], (i * 13) % 32, (i * 7 + (i >> 2) * 5) % 32, 1, 1);
        }),
        0.35,
      );
    return repeatTex(
      canvasTexture(16, 16, (g) => {
        px(g, a, 0, 0, 16, 16);
        for (let i = 0; i < 16; i += 4) px(g, b, 0, i, 16, 1);
        for (let i = 0; i < 4; i++) px(g, b, (i * 5) % 16, i * 4, 1, 4);
      }),
      0.6,
    );
  };
  const checkTex = (a: string, b: string) =>
    repeatTex(
      canvasTexture(8, 8, (g) => {
        for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) px(g, ((i >> 2) + (j >> 2)) % 2 ? a : b, i, j, 1, 1);
      }),
      1.5,
    );
  const signTex = (lines: string[], bg: string, fg: string, w = 128, h = 32, size = 13) =>
    canvasTexture(w, h, (g) => {
      px(g, bg, 0, 0, w, h);
      g.fillStyle = fg;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      lines.forEach((l, i) => {
        let s = size;
        g.font = `bold ${s}px monospace`;
        while (g.measureText(l).width > w - 6 && s > 7) g.font = `bold ${(s -= 1)}px monospace`;
        g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * (size + 2));
      });
    });
  const WR_PAL = ['#a3f7bf', '#ef5dff', '#ffd866', '#ff3c38', '#5ac8fa', '#8a5cff', '#ff8a3c', '#2fd0b8'];
  const WR_PAL_HEX = WR_PAL.map((c) => parseInt(c.slice(1), 16));
  const PALETTE_HEX = WR_PAL.map((c) => parseInt(c.slice(1), 16));
  const isFold = (a: number, b: number) => (a === 2 && b === 3) || (a === 3 && b === 2) || (a === 5 && b === 0) || (a === 0 && b === 5);
  /**
   * Secret doors (Sam): the side door between two finished rooms blends into each room, disguised as one of
   * its things, with a hole too small to walk through. Open it and you shrink to fit; walk away and you
   * grow back. The inchworm opens it as it crawls through. One entry per doorway, shared by its two faces.
   */
  const SECRET_PAIRS: Array<[WhyRoomId, WhyRoomId]> = [['tried', 'free']];
  type SecretDoor = { a: number; b: number; seam: number; x: number; z: number; t: number; target: number; until: number; swing: Array<(k: number) => void> };
  const secretDoors: SecretDoor[] = [];
  /** You're this small near an open one. */
  const SMALL = 0.2;
  /** The hole's half-width along the wall, at the ring. */
  const HOLE_HALF = 0.18;
  let clock = 0;
  const secretDoor = (a: number, b: number): SecretDoor | null => {
    const ids = [WHY_ROOMS[a]?.id, WHY_ROOMS[b]?.id];
    if (!SECRET_PAIRS.some(([p, q]) => (ids[0] === p && ids[1] === q) || (ids[0] === q && ids[1] === p)) || isFold(a, b)) return null;
    let d = secretDoors.find((sd) => (sd.a === a && sd.b === b) || (sd.a === b && sd.b === a));
    if (!d) {
      const seam = wrapAngle(YEAR_ANGLES[a] + wrapAngle(YEAR_ANGLES[b] - YEAR_ANGLES[a]) / 2);
      d = { a, b, seam, x: Math.sin(seam) * R_RING, z: CZ + Math.cos(seam) * R_RING, t: 0, target: 0, until: 0, swing: [] };
      secretDoors.push(d);
    }
    return d;
  };
  const openSecret = (d: SecretDoor) => {
    if (d.target === 0) sfx.drawer();
    d.target = 1;
    d.until = clock + 8;
  };
  const REAL_COVERS = 80; // per room: the rest are plain spines, so a huge library stays light

  const buildWhyRoom = (ri: number) => {
    const def = WHY_ROOMS[ri];
    const items = whyItems[ri];
    const mood = def.id === 'mood' ? topMoodOf(items) : null;
    const M = MOTIF[def.id];
    const age = WHY_ROOM_AGE[ri];
    const era: 'receiving' | 'clearance' | 'archive' = age < 0.25 ? 'receiving' : age < 0.75 ? 'clearance' : 'archive';
    roomEras.push(era);
    const f = maxFade * age * 0.35;
    const ang = YEAR_ANGLES[ri];
    const lightHex = mood ? (MOOD_LIGHT[mood] ?? M.light) : M.light;
    roomLook.push({ light: lightHex, fog: M.fog });
    roomGenreColors.push(lightHex);

    const room = new THREE.Group();
    room.position.set(0, 0, CZ);
    room.rotation.y = ang;
    scene.add(room);
    rooms.push(room);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const toWorld = (lx: number, lz: number): [number, number] => [lx * cosA + lz * sinA, CZ - lx * sinA + lz * cosA];
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = room) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      parent.add(m);
      return m;
    };
    const box = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = room) =>
      add(boxGeo(w, h, d), mat, x, y, z, ry, parent);
    const block = (lx: number, lz: number, hw: number, hd: number, ry = 0, bigOnly = false) => {
      const [wx, wz] = toWorld(lx, lz);
      addOBB(wx, wz, hw, hd, ang + ry, bigOnly);
    };
    const L = (hex: number, extra: THREE.MeshLambertMaterialParameters = {}) => lam(fc(hex, f), extra);
    // the mail room's walls are one giant sheet of stamps (Sam: mural B); the room's blue shows through the perforations
    const stampSheet = def.id === 'free' ? stampSheetTex('#' + new THREE.Color(M.wall).getHexString()) : null;
    /** The room's wall paint for a w x h patch: plain, or the stamp sheet sized to it. */
    const wallPaint = (w: number, h: number) => (stampSheet ? L(0xffffff, { map: sheetFor(stampSheet, w, h) }) : L(M.wall));
    const glow = (hex: number) => new THREE.MeshBasicMaterial({ color: fc(hex, f * 0.5), fog: false });
    /**
     * One of Sam's models in place of a code-built stand-in: sized to w x h x d (or to height h,
     * proportions kept, when `uniform`), bottom on y, centred on (x, z) in `parent`. The stand-in parts
     * hide once it loads; if the file never arrives they stay.
     */
    const dress = (
      file: string,
      parent: THREE.Object3D,
      size: [number, number, number],
      at: [number, number, number],
      ry = 0,
      standIn: THREE.Object3D[] = [],
      opts: { uniform?: boolean; tint?: number; onModel?: (m: THREE.Object3D) => void } = {},
    ) =>
      roomProp(file, fc(opts.tint ?? 0xeee8dc, f)).then((src) => {
        if (!src || !alive) return;
        const m = src.clone();
        const wrap = new THREE.Group();
        wrap.add(m);
        m.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(m);
        const sz = bb.getSize(new THREE.Vector3());
        const c = bb.getCenter(new THREE.Vector3());
        m.position.x -= c.x;
        m.position.z -= c.z;
        m.position.y -= bb.min.y;
        if (opts.uniform) wrap.scale.setScalar(size[1] / sz.y);
        else wrap.scale.set(size[0] / sz.x, size[1] / sz.y, size[2] / sz.z);
        wrap.position.set(...at);
        wrap.rotation.y = ry;
        parent.add(wrap);
        standIn.forEach((o) => (o.visible = false));
        opts.onModel?.(wrap);
      });
    const pool = (x: number, z: number, r: number, hex: number, strength = 0.55) => {
      const p = add(planeGeo(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: poolTex, color: hex, transparent: true, opacity: strength * (1 - f * 0.4), blending: THREE.AdditiveBlending, depthWrite: false }), x, 0.012, z);
      p.rotation.x = -Math.PI / 2;
      return p;
    };
    const caseM = L(0x3a3644);
    const coverTint = new THREE.Color(0xffffff).lerp(new THREE.Color(0xc4bdd0), f * 0.85).getHex();
    const gameBox = (item: StoreItem, x: number, y: number, z: number, ry: number, scale = 1, parent: THREE.Object3D = room) => {
      const face = getCoverMat(item, f, coverTint);
      return box(0.17 * scale, 0.24 * scale, 0.04 * scale, [caseM, caseM, caseM, caseM, face, caseM], x, y + 0.12 * scale, z, ry, parent);
    };
    const realEvery = Math.max(1, Math.ceil(items.length / REAL_COVERS));
    let placed = 0;
    const spines: Array<{ m: THREE.Matrix4; c: THREE.Color }> = [];
    const tmpO = new THREE.Object3D();
    /** One game on a shelf: a real cover for a sample, a plain spine in its aisle colour for the rest. */
    const shelveGame = (item: StoreItem, parent: THREE.Object3D, x: number, y: number, z: number, ry: number) => {
      if (placed++ % realEvery === 0) gameBox(item, x, y, z, ry, 1, parent);
      else {
        tmpO.position.set(x, y + 0.12, z);
        tmpO.rotation.set(0, ry, 0);
        tmpO.updateMatrix();
        room.updateMatrixWorld(true);
        const m = new THREE.Matrix4().copy(room.matrixWorld).invert().multiply(parent.matrixWorld).multiply(tmpO.matrix);
        spines.push({ m, c: new THREE.Color(fc(aisleColorByGenre.get(item.genre?.trim() ?? '') ?? 0x8a8494, f)) });
      }
    };

    // ---- floors, ceilings, the outer wall
    add(stacksFloorGeo, L(0xffffff, { map: floorTex(M) }), 0, 0, 0);
    add(stacksCeilGeo, L(M.ceil), 0, WEDGE_H, 0);
    // one room front to back (Sam): the Stacks' floor and ceiling run all the way
    add(backFloorGeo, L(0xffffff, { map: floorTex(M) }), 0, 0, 0);
    add(backCeilGeo, L(M.ceil), 0, WEDGE_H, 0);
    const outW = 2 * APOTHEM_OUT * Math.tan(Math.PI / 8);
    add(planeGeo(outW, WEDGE_H - WAINSCOT), L(M.wall), 0, WAINSCOT + (WEDGE_H - WAINSCOT) / 2, APOTHEM_OUT, Math.PI);
    add(planeGeo(outW, WAINSCOT), L(M.wains), 0, WAINSCOT / 2, APOTHEM_OUT, Math.PI);

    // ---- side walls: Stacks colours up to the partition, the room's beyond; a framed side door on the ring
    const rMid = ZM / Math.cos(Math.PI / 8);
    const drawRadialWall = (sd: -1 | 1) => {
      const a = sd * (Math.PI / 8);
      const ry = a - sd * (Math.PI / 2);
      const d0 = R_RING - RING_DOOR_HALF;
      const d1 = R_RING + RING_DOOR_HALF;
      const at = (r: number) => [Math.sin(a) * r, Math.cos(a) * r] as const;
      const seg = (rA: number, rB: number, wallHex: number, wainsHex: number | null) => {
        const len = rB - rA;
        const [wx, wz] = at((rA + rB) / 2);
        if (wainsHex === null) add(planeGeo(len, WEDGE_H), L(wallHex), wx, WEDGE_H / 2, wz, ry);
        else {
          add(planeGeo(len, WEDGE_H - WAINSCOT), wallHex === M.wall ? wallPaint(len, WEDGE_H - WAINSCOT) : L(wallHex), wx, WAINSCOT + (WEDGE_H - WAINSCOT) / 2, wz, ry);
          add(planeGeo(len, WAINSCOT), L(wainsHex), wx, WAINSCOT / 2, wz, ry);
        }
      };
      seg(R_IN, d0, M.wall, M.wains);
      seg(d1, rMid, M.wall, M.wains);
      seg(rMid, R_OUT, M.wall, M.wains);
      const [mx, mz] = at(R_RING);
      add(planeGeo(d1 - d0, WEDGE_H - 2.15), wallPaint(d1 - d0, WEDGE_H - 2.15), mx, 2.15 + (WEDGE_H - 2.15) / 2, mz, ry);
      // every side door is a TV set full of static (Sam): walk through and the channel changes.
      // The two that fold across the Rotunda say so under the name.
      const next = (ri + (sd < 0 ? 1 : N - 1)) % N;
      const fold = isFold(ri, next);
      const secret = secretDoor(ri, next);
      const frameM = lam(0x2a2a2e);
      const inset = (r: number, y: number, h: number, w = 0.1) => {
        const [x, z] = at(r);
        return add(boxGeo(w, h, 0.1), frameM, x - Math.cos(a) * sd * 0.05, y, z + Math.sin(a) * sd * 0.05, ry);
      };
      if (!secret) {
        inset(d0, 1.075, 2.15, 0.18);
        inset(d1, 1.075, 2.15, 0.18);
        inset(R_RING, 2.2, 0.18, d1 - d0 + 0.2);
      }
      // the room you're walking into, big enough to read from the centre aisle; no arrows (it's over the door)
      const signH = fold ? 0.5 : 0.38;
      const tex = canvasTexture(320, Math.round((320 * signH) / 2.1), (g, w, h) => {
        px(g, '#16171c', 0, 0, w, h);
        g.fillStyle = fold ? '#9fd8ff' : '#ffd27a';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const name = WHY_ROOMS[next].name.toUpperCase();
        let s = 26;
        g.font = `bold ${s}px monospace`;
        while (g.measureText(name).width > w - 14 && s > 12) g.font = `bold ${(s -= 1)}px monospace`;
        g.fillText(name, w / 2, fold ? h * 0.36 : h / 2);
        if (fold) {
          g.font = 'bold 13px monospace';
          g.fillStyle = '#c8d8e8';
          g.fillText('ACROSS THE ROTUNDA', w / 2, h * 0.76);
        }
      });
      const sgn = add(planeGeo(2.1, signH), new THREE.MeshBasicMaterial({ map: tex, fog: false }), mx - Math.cos(a) * sd * 0.07, 2.32 + signH / 2, mz + Math.sin(a) * sd * 0.07, ry);
      sgn.renderOrder = 1;
      // a secret door has no sign: it's secret
      sgn.visible = !secret;
      if (secret) {
        // the disguise, a hair further into this room than the static; local +z is into the room, x along the wall
        const W = d1 - d0;
        const H = 2.15;
        const face = new THREE.Group();
        face.position.set(mx - Math.cos(a) * sd * 0.035, 0, mz + Math.sin(a) * sd * 0.035);
        face.rotation.y = ry;
        room.add(face);
        const holed = (hole: THREE.Path, h = H) => {
          const sh = new THREE.Shape();
          sh.moveTo(-W / 2, 0);
          sh.lineTo(W / 2, 0);
          sh.lineTo(W / 2, h);
          sh.lineTo(-W / 2, h);
          sh.lineTo(-W / 2, 0);
          sh.holes.push(hole);
          return new THREE.ShapeGeometry(sh, 24);
        };
        const swing = (pivot: THREE.Object3D, max: number) => secret.swing.push((k) => (pivot.rotation.y = -k * k * (3 - 2 * k) * max));
        if (def.id === 'tried') {
          // one more of the room's own washers in the line of machines (Sam: use the existing asset so it
          // blends in), with a washer-dryer stack and a washer either side to close the gap. Its drum is full of
          // static; open its door and you shrink, crawl through the drum and out the other side.
          const MW_ = 0.68;
          const MH_ = 0.82;
          const MD_ = 0.62;
          const PY = MH_ * 0.477; // the porthole's centre, from the model's door ring
          const PR = 0.21;
          const hole = new THREE.Path();
          hole.absarc(0, PY, PR, 0, Math.PI * 2, true);
          // the wall behind, the room's own colours, with the drum's far end cut through it
          add(holed(hole, WAINSCOT), L(M.wains), 0, 0, 0, 0, face);
          add(planeGeo(W, H - WAINSCOT), L(M.wall), 0, WAINSCOT + (H - WAINSCOT) / 2, 0, 0, face);
          const onFace = (u: number, w: number): [number, number] => [face.position.x + u * Math.cos(ry) + w * Math.sin(ry), face.position.z - u * Math.sin(ry) + w * Math.cos(ry)];
          const machine = (u: number, stack: boolean, bigOnly: boolean) => {
            const h = stack ? 1.66 : MH_;
            const stand = [box(MW_, h, MD_, L(0xf2f0ea), u, h / 2, MD_ / 2, 0, face)];
            dress(stack ? 'washerdryer' : 'commercialwasher', face, [MW_, h, MD_], [u, 0, MD_ / 2], 0, stand);
            const [cx, cz] = onFace(u, MD_ / 2);
            block(cx, cz, MW_ / 2, MD_ / 2, ry, bigOnly);
          };
          machine(0, false, true);
          machine(0.74, true, false);
          machine(-0.74, false, false);
          // the drum, right through the machine to the wall: you crawl down it
          const tunnel = add(new THREE.CylinderGeometry(PR, PR, MD_ + 0.04, 18, 1, true), L(0xb8bcc2, { side: THREE.BackSide }), 0, PY, MD_ / 2, 0, face);
          tunnel.rotation.x = Math.PI / 2;
          // static where the wash should be (the tell, if you look)
          add(new THREE.CircleGeometry(PR - 0.01, 24), makeStatic(), 0, PY, MD_ - 0.02, 0, face);
          // its door: chrome rim, smoky glass, hinged on the left
          const pivot = new THREE.Group();
          pivot.position.set(-PR - 0.02, PY, MD_ + 0.02);
          face.add(pivot);
          add(new THREE.TorusGeometry(PR + 0.01, 0.03, 8, 28), L(0xdfe3e8), PR + 0.02, 0, 0, 0, pivot);
          add(new THREE.CircleGeometry(PR, 28), new THREE.MeshLambertMaterial({ color: 0x9ab8c8, transparent: true, opacity: 0.4, depthWrite: false }), PR + 0.02, 0, 0, 0, pivot);
          // and a sock caught in it
          const sock = box(0.06, 0.15, 0.02, L(0xe89ab8), PR + 0.1, -PR + 0.01, 0.015, 0, pivot);
          sock.rotation.z = 0.5;
          swing(pivot, 1.9);
          heroToys.push({ obj: pivot, hit: { kind: 'note', label: 'A washer door', lines: [] }, act: () => openSecret(secret) });
        } else if (def.id === 'free') {
          // a stretch of P.O. boxes like the back wall's, one big box at the bottom whose door is the way through
          const BW = 0.72;
          const BH = 0.62;
          const hole = new THREE.Path();
          hole.moveTo(-BW / 2, 0.0);
          hole.lineTo(-BW / 2, BH);
          hole.lineTo(BW / 2, BH);
          hole.lineTo(BW / 2, 0.0);
          hole.lineTo(-BW / 2, 0.0);
          add(holed(hole), L(0x2a1e14), 0, 0, 0, 0, face);
          const brass = L(0xd8b050);
          for (let x = -W / 2 + 0.2; x <= W / 2 - 0.15; x += 0.34)
            for (let y = 0.2; y <= H - 0.15; y += 0.26) {
              if (Math.abs(x) < BW / 2 + 0.15 && y < BH + 0.12) continue;
              box(0.3, 0.22, 0.02, brass, x, y, 0.02, 0, face);
            }
          const pivot = new THREE.Group();
          pivot.position.set(-BW / 2, BH / 2, 0.03);
          face.add(pivot);
          box(BW, BH, 0.03, L(0xe0bc5c), BW / 2, 0, 0, 0, pivot);
          add(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 14), L(0x8a6a2a), BW / 2, 0.1, 0.03, 0, pivot).rotation.set(Math.PI / 2, 0, 0);
          box(0.22, 0.05, 0.01, L(0x5a4428), BW / 2, -0.15, 0.02, 0, pivot);
          // the tell: a letter poking out over the top of the door
          const letter = box(0.26, 0.16, 0.01, L(0xffc0dc), BW / 2 + 0.1, BH / 2 + 0.04, -0.01, 0, pivot);
          letter.rotation.z = 0.15;
          swing(pivot, 1.75);
          heroToys.push({ obj: pivot, hit: { kind: 'note', label: 'A big P.O. box', lines: [] }, act: () => openSecret(secret) });
        } else {
          // any other room: its wall, with a mouse-sized door at the bottom
          const hole = new THREE.Path();
          hole.moveTo(-0.32, 0);
          hole.lineTo(-0.32, 0.45);
          hole.absarc(0, 0.45, 0.32, Math.PI, 0, true);
          hole.lineTo(0.32, 0);
          hole.lineTo(-0.32, 0);
          add(holed(hole), L(M.wall), 0, 0, 0, 0, face);
          const pivot = new THREE.Group();
          pivot.position.set(-0.32, 0, 0.03);
          face.add(pivot);
          box(0.64, 0.76, 0.03, L(0x7a5a3a), 0.32, 0.38, 0, 0, pivot);
          swing(pivot, 1.8);
          heroToys.push({ obj: pivot, hit: { kind: 'note', label: 'A very small door', lines: [] }, act: () => openSecret(secret) });
        }
      }
      {
        // a doorway full of TV static: walk through it and the channel changes
        const mat = makeStatic();
        // a hair into this room, so the two rooms' screens in one doorway don't fight
        add(planeGeo(d1 - d0, 2.15), mat, mx - Math.cos(a) * sd * 0.015, 1.075, mz + Math.sin(a) * sd * 0.015, ry);
        // the set's plastic bezel and its little red power light
        const led = add(boxGeo(0.06, 0.06, 0.04), new THREE.MeshBasicMaterial({ color: 0xff3030, fog: false }), 0, 0.25, 0, ry);
        led.visible = !secret;
        const [lx, lz] = at(d1 + 0.12);
        led.position.set(lx - Math.cos(a) * sd * 0.07, 0.3, lz + Math.sin(a) * sd * 0.07);
        // the next room's light still spills through onto this side
        if (!fold) pool(mx - sd * Math.cos(Math.PI / 8) * 0.9, mz + Math.sin(Math.PI / 8) * 0.9, 1.1, roomLight[next], 0.45);
      }
    };
    drawRadialWall(-1);
    drawRadialWall(1);

    // ---- the Stacks: each room its own floor plan, five release years to a span, newest nearest the door.
    // Every layout keeps the centre aisle (|x| < 1.1) and the side-door aisle (r = R_RING ± 0.9) clear.
    const aisles = yearAisles(items);
    const T8 = Math.tan(Math.PI / 8);
    const onRing = (x: number, z: number, pad = 0) => {
      const r = Math.hypot(x, z);
      return r > R_RING - RING_DOOR_HALF - 0.15 - pad && r < R_RING + RING_DOOR_HALF + 0.15 + pad;
    };
    /** Facing straight in from the side wall sd (local +z of a group with this rotation). */
    const inward = (sd: number) => -sd * ((3 * Math.PI) / 8);
    /** Points along side wall sd, `inset` in from it, every `pitch` metres, skipping the side-door aisle. */
    const alongWall = (sd: number, zA: number, zB: number, pitch: number, inset: number) => {
      const out: Array<[number, number]> = [];
      for (let z = zA; z <= zB + 1e-6; z += pitch * Math.cos(Math.PI / 8)) {
        const x = sd * (z * T8 - inset / Math.cos(Math.PI / 8));
        if (!onRing(x, z, 0.35)) out.push([x, z]);
      }
      return out;
    };
    type Slot = { parent: THREE.Object3D; x: number; y: number; z: number; ry: number; flat?: boolean; moving?: boolean };
    const labelOn = (parent: THREE.Object3D, text: string, x: number, y: number, z: number, ry: number, w = 0.5) => {
      const tape = signTex([text], signStyle[0], signStyle[1], 96, 22, 11);
      add(planeGeo(w, w * 0.23), new THREE.MeshBasicMaterial({ map: tape, fog: false }), x, y, z, ry, parent);
    };
    const signStyle = M.sign;
    /**
     * Fill slots in order with the aisles' games (newest first); a span label where each span starts.
     * Games that don't fit go to `overflow` as plain spines piled in the room's own containers.
     */
    const fillSlots = (slots: Slot[], label: (s: Slot, text: string) => void, overflow: Array<[number, number, number]>) => {
      let i = 0;
      const extra: StoreItem[] = [];
      aisles.forEach((a) => {
        a.items.forEach((item, k) => {
          const s = slots[i];
          if (!s) {
            extra.push(item);
            return;
          }
          if (k === 0) label(s, a.label);
          if (s.flat) {
            const m = gameBox(item, s.x, s.y, s.z, s.ry, 1, s.parent);
            m.rotation.x = -Math.PI / 2;
            m.position.y = s.y + 0.025;
          } else if (s.moving) {
            if (placed++ % realEvery === 0) gameBox(item, s.x, s.y, s.z, s.ry, 1, s.parent);
            else box(0.17, 0.24, 0.04, L(aisleColorByGenre.get(item.genre?.trim() ?? '') ?? 0x8a8494), s.x, s.y + 0.12, s.z, s.ry, s.parent);
          } else shelveGame(item, s.parent, s.x, s.y, s.z, s.ry);
          i++;
        });
      });
      pileSpines(extra, overflow);
      return i;
    };
    /** Plain spines stacked in the room's baskets, boxes and crates. */
    const pileSpines = (extra: StoreItem[], overflow: Array<[number, number, number]>) => {
      if (overflow.length)
        extra.forEach((item, k) => {
          const [ox, oy, oz] = overflow[k % overflow.length];
          const layer = Math.floor(k / overflow.length);
          if (layer > 14) return;
          tmpO.position.set(ox + ((k * 7) % 5) * 0.04 - 0.08, oy + 0.03 + layer * 0.045, oz + ((k * 3) % 4) * 0.05 - 0.08);
          tmpO.rotation.set(-Math.PI / 2, 0, (k % 7) * 0.4);
          tmpO.updateMatrix();
          spines.push({ m: tmpO.matrix.clone(), c: new THREE.Color(fc(aisleColorByGenre.get(item.genre?.trim() ?? '') ?? 0x8a8494, f)) });
        });
    };
    /**
     * Each span gets its own containers (more for bigger spans), its games spread evenly across them,
     * and a label on the first. What doesn't fit goes to the overflow piles.
     */
    const fillContainers = (containers: Slot[][], label: (s: Slot, text: string) => void, overflow: Array<[number, number, number]>) => {
      const spans = aisles.filter((a) => a.items.length);
      const share = spans.map(() => (containers.length >= spans.length ? 1 : 0));
      let spare = containers.length - share.reduce((t, c) => t + c, 0);
      const capOf = containers[0]?.length || 1;
      while (spare > 0) {
        let best = -1;
        let need = 1;
        spans.forEach((a, i) => {
          const n = a.items.length / Math.max(1, share[i] * capOf);
          if (n > need) {
            need = n;
            best = i;
          }
        });
        if (best < 0) break;
        share[best]++;
        spare--;
      }
      const extra: StoreItem[] = [];
      let ci = 0;
      spans.forEach((a, si) => {
        const mine = containers.slice(ci, ci + share[si]);
        ci += share[si];
        if (!mine.length) {
          extra.push(...a.items);
          return;
        }
        label(mine[0][0], a.label);
        const per = Math.ceil(a.items.length / mine.length);
        mine.forEach((c, k) => {
          const games = a.items.slice(k * per, (k + 1) * per);
          const fit = games.slice(0, c.length);
          extra.push(...games.slice(c.length));
          fit.forEach((item, j) => {
            const sl = c[Math.min(c.length - 1, Math.floor(((j + 0.5) * c.length) / fit.length))];
            if (sl.flat) {
              const m = gameBox(item, sl.x, sl.y, sl.z, sl.ry, 1, sl.parent);
              m.rotation.x = -Math.PI / 2;
              m.position.y = sl.y + 0.025;
            } else if (sl.moving) {
              if (placed++ % realEvery === 0) gameBox(item, sl.x, sl.y, sl.z, sl.ry, 1, sl.parent);
              else box(0.17, 0.24, 0.04, L(aisleColorByGenre.get(item.genre?.trim() ?? '') ?? 0x8a8494), sl.x, sl.y + 0.12, sl.z, sl.ry, sl.parent);
            } else shelveGame(item, sl.parent, sl.x, sl.y, sl.z, sl.ry);
          });
        });
      });
      pileSpines(extra, overflow);
    };
    const containers: Slot[][] = [];
    const group = (x: number, y: number, z: number, ry: number) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = ry;
      room.add(g);
      g.updateMatrix();
      return g;
    };
    const slots: Slot[] = [];
    const overflow: Array<[number, number, number]> = [];
    let labelFn: (s: Slot, text: string) => void = (s, t) => labelOn(s.parent, t, s.x, s.y + 0.32, s.z + 0.1, 0);
    /** A room whose machine hands over the pedestal's game: the pedestal waits empty until `reveal` is called. */
    const pedGate: { on: boolean; start?: () => void; reveal?: (item: StoreItem) => void; sink?: () => void } = { on: false };
    /** What this room is, for its split-flap board: name, the rule in a line, how many. */
    const purposeRows = (): string[] => {
      const n = items.length;
      // the rule in plain words (Sam: the names alone are ambiguous). Same rules as backlogRooms / moods:
      // friends = co-op/multiplayer/party/PvP in its top Steam tags; big = RPG/open world/grand strategy/4X in
      // its top 5; under $10 = today's list price; the right mood = every other paid game never launched
      const rule: Record<WhyRoomId, string> = {
        tried: 'PLAYED UNDER 30 MINUTES',
        free: 'FREE, NEVER OPENED',
        friends: 'MULTIPLAYER, NEVER LAUNCHED',
        big: 'RPGS, OPEN WORLDS, STRATEGY',
        bin: "CHEAP AT TODAY'S PRICES",
        mood: 'EVERYTHING ELSE UNLAUNCHED',
      };
      const count: Partial<Record<WhyRoomId, string>> = { tried: `${n} ${n === 1 ? 'LOAD' : 'LOADS'} IN THE WASH`, free: `${n} PIECES OF MAIL` };
      return [def.name, rule[def.id], count[def.id] ?? `${n} NEVER LAUNCHED`];
    };
    /**
     * A split-flap board towards the back of the room, where you look as you come in, saying what the room is (Sam loved the mail room's, wanted one in
     * every room). Blank until you first walk into the room; then it clatters over to the words, with the sound.
     */
    let board: { flapTo(rows: string[]): void; readonly seen: boolean } | null = null;
    const flapBoard = (rows: string[], at: [number, number, number], opts: { width?: number; hang?: boolean } = {}) => {
      const COLS = 28;
      const ROWS = 3;
      const CELL_W = 16;
      const CELL_H = 22;
      const cv = document.createElement('canvas');
      cv.width = COLS * CELL_W + 8;
      cv.height = ROWS * CELL_H + 8;
      const g2 = cv.getContext('2d')!;
      const tex = new THREE.CanvasTexture(cv);
      tex.magFilter = THREE.NearestFilter;
      tex.colorSpace = THREE.SRGBColorSpace;
      // centred on the board, like a station's
      const pad = (t: string) => {
        const c = t.toUpperCase().slice(0, COLS);
        const left = Math.floor((COLS - c.length) / 2);
        return (' '.repeat(left) + c).padEnd(COLS, ' ').split('');
      };
      const shown = Array.from({ length: ROWS }, () => pad(''));
      let target = shown.map((r) => r.slice());
      let settle: number[][] = shown.map((r) => r.map(() => 0));
      let clockF = 0;
      const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
      const draw = () => {
        g2.fillStyle = '#121216';
        g2.fillRect(0, 0, cv.width, cv.height);
        g2.font = 'bold 17px monospace';
        g2.textAlign = 'center';
        g2.textBaseline = 'middle';
        for (let r = 0; r < ROWS; r++)
          for (let c = 0; c < COLS; c++) {
            const x = 4 + c * CELL_W;
            const y = 4 + r * CELL_H;
            g2.fillStyle = '#26262e';
            g2.fillRect(x + 1, y + 1, CELL_W - 2, CELL_H - 2);
            g2.fillStyle = '#0c0c10';
            g2.fillRect(x + 1, y + CELL_H / 2, CELL_W - 2, 1);
            g2.fillStyle = r === 0 ? '#ffe14d' : '#f4f0e4';
            g2.fillText(shown[r][c], x + CELL_W / 2, y + CELL_H / 2 + 1);
          }
        tex.needsUpdate = true;
      };
      draw();
      const BW = opts.width ?? 4.3;
      const g = group(at[0], at[1], at[2], Math.PI);
      box(BW + 0.14, BW * (cv.height / cv.width) + 0.14, 0.1, L(0x1c1c22), 0, 0, -0.06, 0, g);
      add(planeGeo(BW, BW * (cv.height / cv.width)), new THREE.MeshBasicMaterial({ map: tex, fog: false }), 0, 0, 0, 0, g);
      if (opts.hang !== false) [-BW * 0.4, BW * 0.4].forEach((x) => box(0.03, WEDGE_H - at[1] - 0.4, 0.03, L(0x3a3a3a), x, (WEDGE_H - at[1]) / 2 + 0.2, -0.06, 0, g));
      const flapTo = (next: string[]) => {
        target = next.map(pad);
        // each cell spins a while, left to right, then lands
        let last = 0;
        settle = target.map((row, r) =>
          row.map((_, c) => {
            const s0 = clockF + 0.25 + c * 0.04 + r * 0.12 + rnd() * 0.25;
            last = Math.max(last, s0);
            return s0;
          }),
        );
        if (seen) sfx.flaps(last - clockF);
      };
      let seen = false;
      roomTicks.push({
        room,
        tick: (dt) => {
          clockF += Math.min(dt, 0.1);
          // the first time you're in the room (not just seeing it through a door), it turns over
          if (!seen && roomOf(playerX, playerZ) === ri) {
            seen = true;
            flapTo(rows);
          }
          let moving = false;
          for (let r = 0; r < ROWS; r++)
            for (let c = 0; c < COLS; c++) {
              if (shown[r][c] === target[r][c]) continue;
              moving = true;
              shown[r][c] = clockF >= settle[r][c] ? target[r][c] : CHARS[Math.floor(rnd() * CHARS.length)];
            }
          if (moving) draw();
        },
      });
      board = {
        flapTo,
        get seen() {
          return seen;
        },
      };
      return board;
    };

    if (def.id === 'tried') {
      // LAUNDROMAT: washers down both walls, and THE SPIN CYCLE (Sam: big, obnoxious, Rube Goldberg).
      // A washer three storeys tall at the back, and a dry-cleaner's garment conveyor that never ends:
      // it climbs out of the drum, crosses the room overhead, dives into the bays and back up, loops
      // the back corners and feeds the drum again. Every game in the room hangs on it in a garment bag.
      const white = L(0xf2f2ee);
      const grey = L(0x8a9094);
      const clothes = [0x5aa0d8, 0xd8604a, 0xe8c84a, 0x6ab87a, 0xb07ad8, 0xe89ab8];
      // the wall machines: a washer-dryer stack every third spot, washers between, all mid-cycle
      let wk = 0;
      [-1, 1].forEach((sd) => {
        alongWall(sd, SHOP_Z + 1.3, 26.4, 0.74, 0.36).forEach(([x, z]) => {
          const g = group(x, 0, z, inward(sd));
          const stack = wk++ % 3 === 1;
          const h = stack ? 1.66 : 0.82;
          const stand = [box(0.68, h, 0.62, white, 0, h / 2, 0, 0, g), box(0.66, 0.1, 0.04, grey, 0, h - 0.06, 0.32, 0, g)];
          dress(stack ? 'washerdryer' : 'commercialwasher', g, [0.68, h, 0.62], [0, 0, 0], 0, stand);
          block(x, z, 0.36, 0.34, inward(sd));
        });
      });
      // two folding counters with baskets of wash, clear of the conveyor's dives
      [
        [-2.6, 18.0],
        [2.6, 18.0],
      ].forEach(([x, z]) => {
        const stand = [box(1.4, 0.04, 0.7, L(0xdcd8cc), x, 0.76, z), ...[-0.6, 0.6].map((dx) => box(0.04, 0.76, 0.6, L(0x9a9ea2), x + dx, 0.38, z))];
        dress('foldingtable', room, [1.5, 0.76, 0.7], [x, 0, z], 0, stand);
        block(x, z, 0.76, 0.37);
        const basket = box(0.5, 0.26, 0.36, L(0x5aa0d8), x - 0.3, 0.92, z);
        dress('laundrybasket', room, [0.4, 0.42, 0.38], [x - 0.3, 0.76, z], 0.4, [basket], { uniform: true });
        // a folded pile beside it
        [0x5aa0d8, 0xe89ab8, 0xe8c84a].forEach((c, k) => box(0.34, 0.06, 0.26, L(c), x + 0.4, 0.79 + k * 0.06, z + 0.05, k * 0.2));
      });
      // laundry carts left wherever, Sam's model
      ([
        [2.3, 22.1, 0.5],
        [-5.0, 21.4, -0.3],
        [5.0, 20.7, 1.9],
      ] as Array<[number, number, number]>).forEach(([x, z, ry]) => {
        const stand = box(0.86, 0.85, 0.68, L(0x9aa0a8), x, 0.42, z, ry);
        dress('laundrycart', room, [0.86, 0.85, 0.68], [x, 0, z], ry, [stand], { uniform: true });
        block(x, z, 0.45, 0.36, ry);
        // somebody's wash, still in it
        [0x6ab87a, 0xd8604a].forEach((c, k) => box(0.3, 0.1, 0.24, L(c), x + (k - 0.5) * 0.2, 0.82, z, ry + k));
      });
      // a row of plastic chairs facing the big machine, for the wait
      [-1.95, -2.6, -3.25, -3.9].forEach((x, k) => {
        const stand = box(0.46, 0.85, 0.5, L([0xe8604a, 0xe8c84a, 0x5aa0d8, 0x6ab87a][k]), x, 0.42, 14.0);
        dress('chair', room, [0.48, 0.85, 0.6], [x, 0, 14.0], 0, [stand], { uniform: true, tint: [0xff9a8a, 0xffe08a, 0x9ac8ff, 0xa8e8b0][k] });
      });
      block(-2.92, 14.0, 1.32, 0.32);
      // a spill by the big machine: the sign and the mop
      dress('wetfloor', room, [0.34, 0.62, 0.28], [-2.4, 0, 22.5], 0.5, [], { uniform: true });
      dress('mop', room, [0.62, 1.25, 0.64], [-3.1, 0, 23.1], -0.4, [], { uniform: true });
      block(-2.75, 22.8, 0.75, 0.5);
      {
        const puddle = add(new THREE.CircleGeometry(0.7, 20), new THREE.MeshLambertMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.45, depthWrite: false }), -2.0, 0.008, 22.1);
        puddle.rotation.x = -Math.PI / 2;
        puddle.scale.set(1.3, 0.8, 1);
      }
      // LOST SOCKS: a bin of odd ones, spilling over (no sign: it's obvious)
      {
        const stand = box(0.48, 0.75, 0.4, L(0x8a9aa8), 4.0, 0.37, 13.9);
        dress('smalltrashcan', room, [0.48, 0.75, 0.4], [4.0, 0, 13.9], 0, [stand], { uniform: true, tint: 0x9ad0ff });
        for (let k = 0; k < 9; k++) {
          const sk = box(0.09, 0.05, 0.24, L(clothes[k % clothes.length]), 4.0 + (rnd() - 0.5) * 0.36, 0.77 + rnd() * 0.08, 13.9 + (rnd() - 0.5) * 0.28, rnd() * 6);
          sk.rotation.x = (rnd() - 0.5) * 0.8;
        }
        [0, 1, 2].forEach((k) => box(0.09, 0.04, 0.24, L(clothes[(k + 3) % clothes.length]), 3.3 + k * 0.25, 0.02, 14.15 + (k % 2) * 0.15, k * 1.3));
        block(4.0, 13.9, 0.3, 0.26);
      }

      // ---- the drum: Sam's washer, 4.6 m tall, at the back
      const MZ = 24.4;
      // Sam's washer at its own proportions (measured: 0.592 x 0.763 x 0.422), 4.6 m tall
      const MH = 4.6;
      const MW = (MH * 0.592) / 0.763;
      const MD = (MH * 0.422) / 0.763;
      const megaStand = box(MW, MH, MD, white, 0, MH / 2, MZ);
      // its front, porthole and all, faces you as you come in
      dress('commercialwasher', room, [MW, MH, MD], [0, 0, MZ], Math.PI, [megaStand], { uniform: true });
      const FZ = MZ - MD / 2;
      block(0, MZ, MW / 2 + 0.05, MD / 2 + 0.05);
      // the porthole, from the model's own door ring (centre at 0.477 of its height, about 1.2 m across here);
      // the door recess goes a metre back, so the tumble sits inside it, behind glass at the ring
      // (Sam: the glass and the wash sat low in the ring; up 15 cm to centre them)
      const portY = MH * 0.51;
      const portX = 0;
      const portR = 0.95;
      const drum = new THREE.Group();
      drum.position.set(portX, portY, FZ + 0.4);
      room.add(drum);
      add(new THREE.CircleGeometry(portR * 1.15, 40), L(0x1c2428), portX, portY, FZ + 0.75, Math.PI);
      add(new THREE.CircleGeometry(portR, 40), new THREE.MeshLambertMaterial({ color: 0xbfe0f0, transparent: true, opacity: 0.22, depthWrite: false }), portX, portY, FZ + 0.03, Math.PI);

      // ---- an LED ticker round the room's walls: the room's own numbers, scrolling (Sam: instead of text on the machine)
      const byMin = [...items].sort((a, b) => b.playtimeMinutes - a.playtimeMinutes);
      const byYear = items.filter((it) => it.releaseDate).sort((a, b) => (a.releaseDate! < b.releaseDate! ? -1 : 1));
      const short = (t: string) => (t.length > 26 ? t.slice(0, 25) + '.' : t).toUpperCase();
      const avg = items.length ? Math.round(items.reduce((t, it) => t + Math.max(1, Math.min(29, it.playtimeMinutes)), 0) / items.length) : 0;
      const ticker = [
        // what the room is (Sam: say it somewhere; the room's own display says it first)
        'TRIED IT ONCE: PLAYED UNDER 30 MIN, NEVER WENT BACK',
        `${items.length} ${items.length === 1 ? 'LOAD' : 'LOADS'} IN THE WASH`,
        `AVERAGE CYCLE ${avg} OF 30 MIN`,
        ...(byMin.length ? [`LONGEST CYCLE: ${short(byMin[0].title)} ${byMin[0].playtimeMinutes} MIN`, `SHORTEST: ${short(byMin[byMin.length - 1].title)} ${byMin[byMin.length - 1].playtimeMinutes} MIN`] : []),
        ...(byYear.length ? [`OLDEST LOAD: ${short(byYear[0].title)} (${byYear[0].releaseDate!.slice(0, 4)})`] : []),
        'PLEASE REMOVE YOUR GAMES PROMPTLY',
        'NOT RESPONSIBLE FOR LOST SAVES',
      ].join('   *   ') + '   *   ';
      const TH = 32;
      const tickCanvas = document.createElement('canvas');
      const tg = tickCanvas.getContext('2d')!;
      tg.font = 'bold 22px monospace';
      tickCanvas.width = Math.min(4096, Math.ceil(tg.measureText(ticker).width) + 8);
      tickCanvas.height = TH;
      tg.fillStyle = '#08090a';
      tg.fillRect(0, 0, tickCanvas.width, TH);
      tg.font = 'bold 22px monospace';
      tg.fillStyle = '#ff9a3c';
      tg.textBaseline = 'middle';
      tg.fillText(ticker, 4, TH / 2 + 1);
      // the dot-matrix grid over it
      tg.fillStyle = 'rgba(0,0,0,0.45)';
      for (let x = 0; x < tickCanvas.width; x += 3) tg.fillRect(x, 0, 1, TH);
      for (let y = 0; y < TH; y += 3) tg.fillRect(0, y, tickCanvas.width, 1);
      const STRIP_H = 0.32;
      const mPerTile = (tickCanvas.width / TH) * STRIP_H;
      const strips: THREE.Texture[] = [];
      const strip = (len: number, x: number, z: number, ry: number) => {
        const tex = new THREE.CanvasTexture(tickCanvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.magFilter = THREE.NearestFilter;
        tex.repeat.set(len / mPerTile, 1);
        strips.push(tex);
        add(planeGeo(len, STRIP_H), new THREE.MeshBasicMaterial({ map: tex, fog: false }), x, 3.6, z, ry);
        box(len + 0.06, STRIP_H + 0.06, 0.03, L(0x2a2d30), x - Math.sin(ry) * 0.02, 3.6, z - Math.cos(ry) * 0.02, ry);
      };
      [-1, 1].forEach((sd) => {
        const a = sd * (Math.PI / 8);
        const r0 = (SHOP_Z + 0.4) / Math.cos(Math.PI / 8);
        const r1 = APOTHEM_OUT / Math.cos(Math.PI / 8) - 0.4;
        const rm = (r0 + r1) / 2;
        strip(r1 - r0, Math.sin(a) * rm - Math.cos(a) * sd * 0.05, Math.cos(a) * rm + Math.sin(a) * sd * 0.05, a - sd * (Math.PI / 2));
      });
      strip(2 * halfAt(APOTHEM_OUT) - 0.8, 0, APOTHEM_OUT - 0.05, Math.PI);
      roomTicks.push({ room, tick: (_dt, t) => strips.forEach((tx) => (tx.offset.x = (t * 0.5) / mPerTile)) });

      // ---- the conveyor: a closed loop of rail, overhead except where it dives into the side bays
      const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      const rail = new THREE.CatmullRomCurve3(
        [
          V(0, 4.25, MZ + 0.35), V(-0.5, 4.25, MZ - 0.3), V(-1.5, 4.85, MZ - 0.5), V(-2.6, 4.5, 21.3), V(-4.2, 3.2, 20.6), V(-4.5, 2.05, 19.8), V(-4.3, 2.05, 18.9),
          V(-4.0, 3.6, 18.2), V(-5.6, 4.5, 16.6), V(-4.4, 4.6, 14.7), V(4.4, 4.6, 14.7), V(5.6, 4.5, 16.6), V(4.0, 3.6, 18.2),
          V(4.3, 2.05, 18.9), V(4.5, 2.05, 19.8), V(4.2, 3.2, 20.6), V(5.6, 3.0, 22.8), V(6.2, 2.1, 24.2), V(5.4, 2.05, 25.8),
          V(3.4, 3.6, 26.4), V(3.0, 4.6, 23.0), V(2.4, 4.3, 19.4), V(-2.4, 3.9, 17.6), V(2.2, 3.9, 16.2), V(-1.0, 4.6, 15.4),
          V(-1.6, 4.7, 18.6), V(-5.0, 4.3, 22.8), V(-6.0, 2.1, 24.0), V(-5.4, 2.05, 25.6), V(-3.4, 3.4, 26.4), V(-1.2, 4.6, 26.4), V(0, 4.85, MZ + MD / 2 + 0.4),
        ],
        true,
        'centripetal',
      );
      const railLen = rail.getLength();
      // hatches in the washer's top where the rail dives in and climbs out, rubber flaps round them
      {
        const probe = rail.getSpacedPoints(2400);
        const flapM = L(0x2a2a2e);
        for (let i = 1; i < probe.length; i++) {
          const a = probe[i - 1];
          const b = probe[i];
          if ((a.y - MH) * (b.y - MH) > 0 || Math.abs(b.x) > MW / 2 || Math.abs(b.z - MZ) > MD / 2) continue;
          const hatch = add(planeGeo(0.95, 0.95), L(0x0c0e10), b.x, MH + 0.012, b.z);
          hatch.rotation.x = -Math.PI / 2;
          [-1, 1].forEach((sd) => {
            box(0.95, 0.06, 0.08, flapM, b.x, MH + 0.03, b.z + sd * 0.5);
            box(0.08, 0.06, 0.95, flapM, b.x + sd * 0.5, MH + 0.03, b.z);
          });
        }
      }
      add(new THREE.TubeGeometry(rail, 900, 0.035, 6, true), L(0x6a7076), 0, 0, 0);
      const rodM = L(0x555a5e);
      for (let i = 0; i < Math.floor(railLen / 1.3); i++) {
        const p = rail.getPointAt(i / Math.floor(railLen / 1.3));
        const h = WEDGE_H - p.y;
        if (h > 0.12) box(0.025, h, 0.025, rodM, p.x, p.y + h / 2, p.z);
      }
      // the bags: every game, spread round the loop; empty hangers between
      const pitch = 0.45;
      const hooks = Math.max(1, Math.floor(railLen / pitch));
      const onRail = Math.min(items.length, hooks);
      const every = onRail ? hooks / onRail : Infinity;
      const hangerM = L(0x333333);
      const tagM = L(0xfff3c4);
      const fillerM = new THREE.MeshLambertMaterial({ color: fc(0xe8eef0, f), transparent: true, opacity: 0.55 });
      type Hanger = { g: THREE.Group; s: number };
      const hangers: Hanger[] = [];
      let gi = 0;
      for (let k = 0; k < hooks; k++) {
        const g = new THREE.Group();
        room.add(g);
        box(0.03, 0.16, 0.03, hangerM, 0, -0.08, 0, 0, g);
        box(0.44, 0.025, 0.025, hangerM, 0, -0.17, 0, 0, g);
        const isGame = gi < onRail && k >= Math.round(gi * every);
        if (isGame) {
          const item = items[gi++];
          const col = fc(aisleColorByGenre.get(item.genre?.trim() ?? '') ?? 0x8a8494, f);
          const bag = box(0.44, 0.95, 0.12, new THREE.MeshLambertMaterial({ color: col, transparent: true, opacity: 0.82 }), 0, -0.66, 0, 0, g);
          // a real cover behind the plastic for a sample; the paper ticket on every bag
          if (placed++ % realEvery === 0) [-1, 1].forEach((sd) => add(planeGeo(0.24, 0.34), getCoverMat(item, f, coverTint), 0, -0.6, sd * 0.065, sd > 0 ? 0 : Math.PI, g));
          box(0.14, 0.1, 0.13, tagM, 0.12, -0.3, 0, 0, g);
          heroToys.push({ obj: bag, hit: { kind: 'item', item } });
        } else if (k % 3 !== 2) {
          // everyone else's dry cleaning in plain plastic (not games: no colour, no cover), so the rail is always busy
          box(0.42, 0.8, 0.1, fillerM, 0, -0.58, 0, 0, g);
        }
        hangers.push({ g, s: (k / hooks) * railLen });
      }
      // games that don't fit on the rail tumble in the drum
      items.slice(onRail, onRail + 40).forEach((item, i) => {
        const m = gameBox(item, (rnd() - 0.5) * portR * 1.2, (rnd() - 0.5) * portR * 1.2, (rnd() - 0.5) * 0.16, rnd() * 6, 1, drum);
        m.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
        void i;
      });
      for (let i = 0; i < 14; i++) {
        const sock = box(0.18, 0.08, 0.3, L(clothes[i % clothes.length]), (rnd() - 0.5) * portR * 1.3, (rnd() - 0.5) * portR * 1.3, (rnd() - 0.5) * 0.16, 0, drum);
        sock.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
      }
      // the rail, sampled once: moving a bag is a lookup, not a curve solve
      const SAMPLES = 1600;
      const railPts = rail.getSpacedPoints(SAMPLES);
      const at = (s: number, out: THREE.Vector3) => {
        const u = ((((s / railLen) % 1) + 1) % 1) * SAMPLES;
        const i = Math.floor(u);
        return out.copy(railPts[i]).lerp(railPts[(i + 1) % SAMPLES], u - i);
      };

      // ---- the ceiling joins in (Sam: option C): short clotheslines strung wherever the rail leaves room,
      // socks pegged along them. They barely stir between loads and swing like mad while one runs.
      const lines: Array<{ a: THREE.Vector3; b: THREE.Vector3 }> = [];
      // the split-flap board is the big washer's own display, over its door (Sam: at the back, where you look
      // as you come in; over the way in it was easy to walk under and miss)
      const railNear = rail.getSpacedPoints(900);
      flapBoard(purposeRows(), [0, portY + portR + 0.68, FZ - 0.07], { width: 3.1, hang: false });
      {
        const clear = (p: THREE.Vector3) =>
          railNear.every((q) => q.distanceToSquared(p) > 0.55 * 0.55) && !(Math.abs(p.x) < MW / 2 + 0.4 && Math.abs(p.z - MZ) < MD / 2 + 0.4);
        const q = new THREE.Vector3();
        for (let tries = 0; tries < 1500 && lines.length < 14; tries++) {
          const z = 13.6 + rnd() * 12.6;
          const hw = halfAt(z) - 0.35;
          const len = 2 + rnd() * 2.6;
          const ang = rnd() * Math.PI;
          const cx = (rnd() * 2 - 1) * hw;
          const a = new THREE.Vector3(cx - (Math.cos(ang) * len) / 2, 4.88, z - (Math.sin(ang) * len) / 2);
          const b = new THREE.Vector3(cx + (Math.cos(ang) * len) / 2, 4.88, z + (Math.sin(ang) * len) / 2);
          if (Math.abs(a.x) > halfAt(a.z) - 0.3 || Math.abs(b.x) > halfAt(b.z) - 0.3 || a.z < 13.4 || b.z > 26.8) continue;
          let ok = true;
          // the line sags a little and the socks hang 0.4 below it: keep all of that clear of the rail
          for (let k = 0; k <= 12 && ok; k++) {
            q.lerpVectors(a, b, k / 12);
            q.y -= Math.sin((k / 12) * Math.PI) * 0.12;
            ok = clear(q) && clear(q.clone().setY(q.y - 0.4));
          }
          if (!ok || lines.some((o) => o.a.clone().add(o.b).multiplyScalar(0.5).distanceTo(q.lerpVectors(a, b, 0.5)) < 1.6)) continue;
          lines.push({ a, b });
        }
      }
      const lineM = L(0x4a4a52);
      const socks: Array<{ x: number; y: number; z: number; yaw: number; ph: number }> = [];
      lines.forEach(({ a, b }) => {
        const n = 6;
        for (let k = 0; k < n; k++) {
          // a sagging line in short straight pieces
          const u0 = k / n;
          const u1 = (k + 1) / n;
          const p0s = a.clone().lerp(b, u0).setY(4.88 - Math.sin(u0 * Math.PI) * 0.12);
          const p1s = a.clone().lerp(b, u1).setY(4.88 - Math.sin(u1 * Math.PI) * 0.12);
          const seg = add(boxGeo(0.03, 0.03, p0s.distanceTo(p1s)), lineM, (p0s.x + p1s.x) / 2, (p0s.y + p1s.y) / 2, (p0s.z + p1s.z) / 2);
          seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), p1s.clone().sub(p0s).normalize());
        }
        const count = Math.floor(a.distanceTo(b) / 0.34);
        for (let k = 1; k < count; k++) {
          const u = k / count;
          const p = a.clone().lerp(b, u);
          socks.push({ x: p.x, y: 4.88 - Math.sin(u * Math.PI) * 0.12, z: p.z, yaw: Math.atan2(b.x - a.x, b.z - a.z), ph: rnd() * 6.28 });
        }
      });
      // a sock: leg and foot in one, pegged at the top (the origin), hanging down
      const sockGeo = (() => {
        const leg = new THREE.BoxGeometry(0.09, 0.26, 0.04).translate(0, -0.15, 0);
        const foot = new THREE.BoxGeometry(0.09, 0.08, 0.04).translate(0.05, -0.29, 0);
        return mergeGeometries([leg, foot]) ?? leg;
      })();
      const sockInst = new THREE.InstancedMesh(sockGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), Math.max(1, socks.length));
      socks.forEach((_, i) => sockInst.setColorAt(i, new THREE.Color(fc(clothes[i % clothes.length], f))));
      sockInst.frustumCulled = false;
      room.add(sockInst);
      const pegInst = new THREE.InstancedMesh(boxGeo(0.035, 0.09, 0.045), L(0xd8a860), Math.max(1, socks.length));
      socks.forEach((sk, i) => {
        tmpO.position.set(sk.x, sk.y + 0.01, sk.z);
        tmpO.rotation.set(0, sk.yaw, 0);
        tmpO.updateMatrix();
        pegInst.setMatrixAt(i, tmpO.matrix);
      });
      room.add(pegInst);
      const swingSocks = (amt: number, t: number) => {
        socks.forEach((sk, i) => {
          tmpO.position.set(sk.x, sk.y, sk.z);
          // swing across the line, with a twist
          tmpO.rotation.set(Math.sin(t * (2.2 + amt * 4) + sk.ph) * (0.06 + amt * 0.9), sk.yaw + Math.PI / 2 + Math.sin(t * 1.3 + sk.ph) * amt * 0.6, 0, 'YXZ');
          tmpO.updateMatrix();
          sockInst.setMatrixAt(i, tmpO.matrix);
        });
        sockInst.instanceMatrix.needsUpdate = true;
      };

      // ---- a load: click the big washer (or the empty pedestal). It shudders, the drum winds up, the rail
      // races, the socks swing, and when it spins down the game it's washed turns up on the pedestal.
      const washerHit = add(boxGeo(MW, MH, MD), new THREE.MeshBasicMaterial({ visible: false }), 0, MH / 2, MZ);
      const RUN = 9.4;
      const TOP = 2.4;
      let runT = -1;
      // after the first load/run the room never quite stops (Sam): it ticks over at an idle speed
      let everRun = false;
      let railS = 0;
      let drumA = 0;
      let drumW = 0.5;
      let given: StoreItem | undefined;
      const startRun = () => {
        if (runT >= 0) return;
        runT = 0;
        pedGate.sink?.();
        sfx.knock();
        sfx.whirr();
      };
      heroToys.push({ obj: washerHit, hit: { kind: 'note', label: 'Start a load', lines: [] }, act: startRun });
      pedGate.on = true;
      pedGate.start = startRun;
      const railSpeed = (r: number) => (r < 1.2 ? 0 : r < 2.6 ? ((r - 1.2) / 1.4) * TOP : r < 7.4 ? TOP : r < 8.6 ? ((8.6 - r) / 1.2) * TOP : 0);
      // Bob's beat: a loop round the front of the room, a laundry basket balanced on his head
      {
        const prop = new THREE.Group();
        dress('laundrybasket', prop, [0.56, 0.34, 0.42], [0, 1.84, 0], 0, [], { uniform: true });
        [0x5aa0d8, 0xe89ab8, 0xe8c84a].forEach((c, k) => {
          const sk = box(0.16, 0.07, 0.26, L(c), -0.12 + k * 0.12, 2.12, (k - 1) * 0.06, k * 0.7, prop);
          sk.rotation.x = 0.4 - k * 0.3;
        });
        beats[ri] = {
          path: ([[-3.0, 15.2], [3.0, 15.2], [4.6, 18.2], [2.0, 19.6], [-2.0, 19.6], [-4.6, 18.2]] as Array<[number, number]>).map(([x, z]) => toWorld(x, z)),
          prop,
          machine: toWorld(0, MZ),
          run: () => runT,
          greet: [
            "The laundromat! Everything in here, you played once. Under half an hour. Then never again!",
            `${items.length} ${items.length === 1 ? 'load' : 'loads'} in! A few minutes each, then left in the machine. Happens to the best of us!`,
            'Start a load on the big one. Something always comes out!',
          ],
        };
      }
      const p0 = new THREE.Vector3();
      const p1 = new THREE.Vector3();
      roomTicks.push({
        room,
        tick: (dt, t) => {
          const d0 = Math.min(dt, 0.1);
          const r = runT;
          if (r >= 0) {
            runT += d0;
            if (r < 1.2 && runT >= 1.2) sfx.rumble();
            if (r < 8.6 && runT >= 8.6) sfx.thump();
            if (r < 9.0 && runT >= 9.0) {
              const others = items.filter((it) => it !== given);
              given = given === undefined ? (pedestalPick(def.id, items, mood) ?? items[0]) : (others[Math.floor(rnd() * others.length)] ?? given);
              if (given) pedGate.reveal?.(given);
              sfx.land();
            }
            if (runT >= RUN) {
              runT = -1;
              everRun = true;
            }
          }
          const v = Math.max(everRun ? 0.35 : 0, r >= 0 ? railSpeed(r) : 0);
          const amt = v / TOP;
          railS += v * d0;
          // the drum idles round slowly; a load winds it right up
          drumW += ((everRun ? 1.6 : 0.5) + (r >= 0 && r < 8.6 ? Math.min(1, r / 2) * 8 : 0) - drumW) * Math.min(1, d0 * 1.2);
          drumA += drumW * d0;
          drum.rotation.z = drumA;
          swingSocks(amt, t);
          for (const h of hangers) {
            const s = h.s + railS;
            at(s, p0);
            at(s + 0.05, p1);
            h.g.position.copy(p0);
            h.g.rotation.set(0, Math.atan2(p1.x - p0.x, p1.z - p0.z) + Math.PI / 2, Math.sin(t * 2.6 + h.s * 3) * (0.05 + amt * 0.25));
          }
        },
      });
      roomTicks[roomTicks.length - 1].tick(0, 0);
    } else if (def.id === 'free') {
      // MAIL ROOM: pigeonholes down both walls, and THE SORTING MACHINE (Sam: big, obnoxious, Rube
      // Goldberg). Every freebie is a piece of mail. It drops from the pneumatic tubes into a hopper,
      // switchbacks along a belt at waist height, climbs to the ceiling, crosses the whole room over your
      // head, gets franked by a stamp press, and spirals down a chute three storeys tall into RETURN TO
      // SENDER, where the tubes suck it back up to the start.
      const wood = L(0x8a6a4a);
      const CAB = 1.92;
      const PITCH = (CAB - 0.08) / 6;
      const envM = L(0xf3ead2);
      const envGeo = boxGeo(0.24, 0.16, 0.02);
      const filed: THREE.Matrix4[] = [];
      // ---- P.O. boxes (Sam, 2026-12-09: every room gets a machine, a way to browse, a toy and a readout).
      // Each of the room's games gets a cubby in the pigeonholes with a painted door and a brass number (its
      // place on the Great Library's shelves, once the library has counted it). Open a door, the game slides
      // half out, take it. A to Z, from the cabinets nearest the way in, chest height first, the two walls taking
      // turns, so a small room's boxes are easy to find and a big one's run on down the walls.
      const CAB_Z = [16.8, 18.65, 20.5, 22.35, 24.2];
      const ROW_PREF = [2, 3, 1, 4];
      const COL_PREF = [1, 4, 2, 3, 0, 5];
      const slotsInOrder: Array<[number, number]> = []; // [cabinet, cubby]
      CAB_Z.forEach((_, zi) => ROW_PREF.forEach((r) => COL_PREF.forEach((c) => [0, 1].forEach((si) => slotsInOrder.push([si * CAB_Z.length + zi, r * 6 + c])))));
      const boxed = [...items].sort((a, b) => a.title.localeCompare(b.title)).slice(0, slotsInOrder.length);
      const doorAt = new Map<number, number>(); // cabinet * 100 + cubby -> index in boxed
      boxed.forEach((_, i) => doorAt.set(slotsInOrder[i][0] * 100 + slotsInOrder[i][1], i));
      const DOOR_HEX = ['#ff9ad0', '#7af0d8', '#ffd23f', '#b48cff', '#9ae8ff'];
      const poBoxes: Array<{ pivot: THREE.Object3D; game: THREE.Object3D; z0: number; t: number; open: boolean; since: number; label: (no: string) => void; hit: { label: string }; item: StoreItem }> = [];
      const cab = (x: number, z: number, ry: number, ci: number) => {
        const g = group(x, 0, z, ry);
        const stand: THREE.Object3D[] = [box(CAB + 0.02, CAB, 0.04, L(0x5a4430), 0, CAB / 2, -0.19, 0, g)];
        for (let c = 0; c <= 6; c++) stand.push(box(0.03, CAB, 0.4, wood, -CAB / 2 + 0.04 + c * PITCH, CAB / 2, 0, 0, g));
        for (let r = 0; r <= 6; r++) stand.push(box(CAB, 0.03, 0.4, wood, 0, 0.04 + r * PITCH, 0, 0, g));
        dress('pigeonholecabinet', g, [CAB, CAB, 0.4], [0, 0, 0], 0, stand);
        block(x, z, CAB / 2 + 0.02, 0.22, ry);
        // undelivered post in the cubbies
        room.updateMatrixWorld(true);
        const inv = new THREE.Matrix4().copy(room.matrixWorld).invert().multiply(g.matrixWorld);
        for (let r = 0; r < 6; r++)
          for (let c = 0; c < 6; c++) {
            const bi = doorAt.get(ci * 100 + r * 6 + c);
            if (bi !== undefined) {
              const item = boxed[bi];
              const D = PITCH - 0.03;
              const cx = -CAB / 2 + 0.04 + (c + 0.5) * PITCH;
              const art = poDoorTex(DOOR_HEX[bi % DOOR_HEX.length]);
              art.number(String(bi + 1));
              const painted = L(new THREE.Color(DOOR_HEX[bi % DOOR_HEX.length]).getHex());
              // hinged on its left edge, on the cubby's front
              const pivot = new THREE.Group();
              pivot.position.set(cx - D / 2, 0.04 + r * PITCH + 0.015 + D / 2, 0.215);
              g.add(pivot);
              const door = box(D, D, 0.015, [painted, painted, painted, painted, new THREE.MeshLambertMaterial({ map: art.tex }), painted], D / 2, 0, 0, 0, pivot);
              const game = gameBox(item, cx, 0.04 + r * PITCH + 0.015, 0, 0, 1, g);
              const hit = { kind: 'note' as const, label: `P.O. box ${bi + 1}`, lines: [] as string[] };
              const b = { pivot, game, z0: 0, t: 0, open: false, since: 0, label: art.number, hit, item };
              poBoxes.push(b);
              heroToys.push({
                obj: door,
                hit,
                act: () => {
                  b.open = !b.open;
                  b.since = 0;
                  if (b.open) sfx.drawer();
                  else sfx.knock();
                },
              });
              heroToys.push({ obj: game, hit: { kind: 'item', item }, active: () => b.t > 0.8 });
              continue;
            }
            if (rnd() < 0.45) {
              tmpO.position.set(-CAB / 2 + 0.04 + (c + 0.5) * PITCH, 0.13 + r * PITCH, 0.05);
              tmpO.rotation.set(0, 0, (rnd() - 0.5) * 0.3);
              tmpO.updateMatrix();
              filed.push(new THREE.Matrix4().copy(inv).multiply(tmpO.matrix));
            }
          }
      };
      [-1, 1].forEach((sd, si) => CAB_Z.forEach((z, zi) => cab(sd * (z * T8 - 0.22 / Math.cos(Math.PI / 8)), z, inward(sd), si * CAB_Z.length + zi)));
      roomTicks.push({
        room,
        tick: (dt) => {
          const d = Math.min(dt, 0.1);
          poBoxes.forEach((b) => {
            if (b.open && (b.since += d) > 20) b.open = false; // it shuts itself after a while
            b.t = Math.max(0, Math.min(1, b.t + (b.open ? d : -d) / 0.45));
            const e = b.t * b.t * (3 - 2 * b.t);
            b.pivot.rotation.y = -1.9 * e;
            // the game slides half out once the door's out of the way
            b.game.position.z = b.z0 + 0.22 * Math.max(0, (e - 0.4) / 0.6);
          });
        },
      });
      // a pair of drop boxes by the way in
      // the drop boxes start the machine: post a letter and the whole room runs, then a game turns up on the pedestal
      // eight drop boxes, four either side of the door, each painted its own colour (Sam). Her model (one box of
      // her pair) has its arch on the sides (Sam's photo of a real one: the arch is the side profile), and its +x
      // face is the front (the top of it is set back for the chute), so it's turned a quarter to face the room.
      // Its texture is dark navy, so each one's texture is repainted in its colour, keeping the shading.
      const dropBoxes = group(0, 0, 0, 0);
      {
        const DZ = SHOP_Z + 0.12 + 0.31;
        const paint = (wrap: THREE.Object3D, hex: number) =>
          wrap.traverse((o) => {
            const mesh = o as THREE.Mesh;
            const src = mesh.isMesh ? (mesh.material as THREE.MeshLambertMaterial) : null;
            const img = src?.map?.image as CanvasImageSource & { width: number; height: number } | undefined;
            if (!src || !img) return;
            const cv = document.createElement('canvas');
            cv.width = img.width;
            cv.height = img.height;
            const g = cv.getContext('2d')!;
            g.drawImage(img, 0, 0);
            const d = g.getImageData(0, 0, cv.width, cv.height);
            let mean = 0;
            for (let i = 0; i < d.data.length; i += 4) mean += d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11;
            mean = Math.max(1, mean / (d.data.length / 4));
            // the swatch in sRGB, as the texture is (THREE.Color would hand back linear values)
            const c = { r: ((hex >> 16) & 255) / 255, g: ((hex >> 8) & 255) / 255, b: (hex & 255) / 255 };
            for (let i = 0; i < d.data.length; i += 4) {
              const lum = (d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11) / mean;
              const k = Math.min(1.2, Math.max(0.45, 0.95 + 0.3 * (lum - 1)));
              d.data[i] = Math.min(255, c.r * 255 * k);
              d.data[i + 1] = Math.min(255, c.g * 255 * k);
              d.data[i + 2] = Math.min(255, c.b * 255 * k);
            }
            g.putImageData(d, 0, 0);
            const tex = new THREE.CanvasTexture(cv);
            tex.flipY = src.map!.flipY;
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.magFilter = src.map!.magFilter;
            tex.minFilter = THREE.NearestFilter;
            tex.generateMipmaps = false;
            const m = src.clone();
            m.map = tex;
            mesh.material = m;
          });
        const colours = [0xff8ac6, 0xffd23f, 0x6fe0c4, 0xb48cff, 0xff7a5a, 0x5ab8f0, 0xa8e05a, 0xffa040];
        [-3.9, -3.25, -2.6, -1.95, 1.95, 2.6, 3.25, 3.9].forEach((x, k) => {
          const stand = box(0.5, 1.15, 0.58, L(colours[k]), x, 0.575, DZ, 0, dropBoxes);
          dress('dropbox', dropBoxes, [0.58, 1.15, 0.5], [x, 0, DZ], -Math.PI / 2, [stand], { uniform: true, onModel: (w) => paint(w, colours[k]) });
          add(boxGeo(0.56, 1.25, 0.64), new THREE.MeshBasicMaterial({ visible: false }), x, 0.62, DZ, 0, dropBoxes);
        });
        [-1, 1].forEach((sd) => block(sd * 2.925, DZ, 1.25, 0.3));
      }
      pedGate.on = true;
      // the mail worm (Sam's) has burst through the front wall over the drop boxes, and the postmark's
      // cancellation lines sweep out of its hole right across the wall over the door (Sam: front wall mural C,
      // the stamps stay on the sides)
      {
        const WX = -3.75;
        // the worm and its hole sit 0.4 m lower than the mural's lines start (Sam), still clear of the drop boxes
        const WY = 1.95;
        const WZ = SHOP_Z + 0.12;
        const ragged = (cx: number, cy: number, rx: number, ry: number, n: number, jag: number) => {
          const sh = new THREE.Shape();
          for (let i = 0; i <= n; i++) {
            const a = (i / n) * Math.PI * 2;
            const k = 1 + (i % 2 ? -jag : jag * 0.4) + (rnd() - 0.5) * jag;
            const x = cx + Math.cos(a) * rx * k;
            const y = cy + Math.sin(a) * ry * k;
            if (i === 0) sh.moveTo(x, y);
            else sh.lineTo(x, y);
          }
          return new THREE.ShapeGeometry(sh);
        };
        // broken plaster round the hole, then the dark inside
        add(ragged(WX, WY + 0.8, 1.15, 0.95, 26, 0.14), L(0xfff0d8), 0, 0, WZ + 0.004);
        add(ragged(WX, WY + 0.8, 1.0, 0.82, 22, 0.1), L(0x2a1e14), 0, 0, WZ + 0.008);
        const stand = box(1.6, 1.4, 0.6, L(0xff7ac8), WX, WY + 0.7, WZ + 0.32, 0);
        // pushed into the wall and its foot tipped back so it sits flush, bursting out rather than hanging off it
        // (Sam: its bottom was floating; clipping into the wall is fine)
        dress('mailworm', room, [1.79, 1.6, 0.67], [WX, WY, WZ + 0.14], 0, [stand], { uniform: true, onModel: (w) => (w.rotation.x = 0.14) });
        // the front wall's mural (Sam: C, postmark swoosh), one canvas over the whole wall with the door cut out
        const fw = halfAt(SHOP_Z) * 2;
        const T = 0.16;
        const wallShape = new THREE.Shape();
        wallShape.moveTo(-fw / 2, 0);
        wallShape.lineTo(fw / 2, 0);
        wallShape.lineTo(fw / 2, WEDGE_H);
        wallShape.lineTo(-fw / 2, WEDGE_H);
        wallShape.closePath();
        const doorHole = new THREE.Path();
        const dw = DOOR_SIZE.free[0] / 2 + T;
        const dh = DOOR_SIZE.free[1] + T;
        doorHole.moveTo(-dw, 0);
        doorHole.lineTo(-dw, dh);
        doorHole.lineTo(dw, dh);
        doorHole.lineTo(dw, 0);
        doorHole.closePath();
        wallShape.holes.push(doorHole);
        const mural = postmarkWallTex(fw, WEDGE_H, WX, WY + 1.2, dw, dh);
        // ShapeGeometry's UVs are its x, y in metres: map x -fw/2..fw/2 and y 0..H onto the canvas
        mural.repeat.set(1 / fw, 1 / WEDGE_H);
        mural.offset.set(0.5, 0);
        add(new THREE.ShapeGeometry(wallShape), L(0xffffff, { map: mural }), 0, 0, WZ + 0.002);
      }
      // rolling mail carts (the return cart, painted for the post), loaded
      ([
        [5.2, 18.6, -1.4, 0xffb0d8],
        [1.1, 17.9, 0.2, 0x9ae8ff],
      ] as Array<[number, number, number, number]>).forEach(([x, z, ry, tint]) => {
        const stand = box(0.8, 1.0, 0.43, L(tint), x, 0.5, z, ry);
        dress('returncart', room, [0.8, 1.0, 0.43], [x, 0, z], ry, [stand], { uniform: true, tint });
        block(x, z, 0.42, 0.24, ry);
      });
      // sorting tables, piled with bundles of letters (Sam's models); the left end of one holds the postal
      // scale, the other the rubber stamps (below)
      const tables: THREE.Group[] = [];
      ([
        [-4.9, 17.6, 0.15],
        [4.9, 19.7, -0.1],
      ] as Array<[number, number, number]>).forEach(([x, z, ry]) => {
        const g = group(x, 0, z, ry);
        const stand = [box(1.5, 0.04, 0.7, L(0xdcd8cc), 0, 0.76, 0, 0, g)];
        dress('foldingtable', g, [1.5, 0.76, 0.7], [0, 0, 0], 0, stand);
        dress('bundleofletters', g, [0.6, 0.17, 0.38], [0.4, 0.76, 0.05], -0.5, [], { uniform: true });
        dress('bundleofletters', g, [0.6, 0.17, 0.38], [0.35, 0.93, 0.0], 1.2, [], { uniform: true });
        block(x, z, 0.78, 0.37, ry);
        tables.push(g);
      });
      // parcels and mail sacks heaped in the back corners, in Pee-wee colours (no grey boxes)
      ([
        [-8.9, 25.9, 0xff9ad0],
        [8.9, 25.9, 0x9ae8ff],
      ] as Array<[number, number, number]>).forEach(([x, z, tint], k) => {
        dress('box-stack', room, [1.44, 1.1, 1.44], [x, 0, z], k * 0.6, [], { uniform: true, tint });
        dress('box', room, [0.69, 0.5, 0.67], [x + (x < 0 ? 1.2 : -1.2), 0, z + 0.4], 0.4, [], { uniform: true, tint: k ? 0xffe14d : 0xb48cff });
        [0, 1, 2].forEach((j) => {
          const sack = add(new THREE.SphereGeometry(0.3, 8, 6), L(0xb08a5a), x + (x < 0 ? 0.9 : -0.9) + j * 0.25, 0.26, z - 0.9 + j * 0.15);
          sack.scale.set(1, 0.85, 0.8);
        });
        block(x, z, 0.8, 0.8);
        block(x + (x < 0 ? 1.0 : -1.0), z - 0.4, 0.7, 0.9);
      });

      // ---- everyone's numbers (Sam, 2026-12-09: the store front is yours, the library everyone's, the rooms in
      // between: your games, measured against every member's). Looked up once; until the library has counted
      // (or offline) the scale says so.
      let crowd: CrowdCounts | null = null;
      const byTitle = [...items].sort((a, b) => a.title.localeCompare(b.title));
      const postage = (item: StoreItem): PostageInfo => {
        const c = crowd?.get(item.appId);
        const rare = !!c && c.members === null;
        const most = c?.most ?? null;
        return {
          title: item.title,
          room: `ROOM ${roman(ri + 1)} · ${WHY_ROOMS[ri].name.toUpperCase()}`,
          hours: `${Math.floor(item.playtimeMinutes / 60)} HRS`,
          delivered: c ? (rare ? 'A RARE ONE (UNDER 5)' : `ABOUT ${c.members!.toLocaleString('en-US')} MEMBERS`) : 'NOT COUNTED YET',
          opened: most === 'opened' ? 'MOST OF THEM' : most === 'unopened' ? "MOST HAVEN'T EITHER" : most === 'split' ? 'ABOUT HALF' : c ? 'TOO FEW TO SAY' : '—',
          shelf: c ? `${c.section.toUpperCase()} · NO. ${c.pos.toLocaleString('en-US')}` : '—',
          footer: !c
            ? "The library counts everyone's copies once a day. This one isn't on its shelves yet."
            : rare
              ? 'Only a handful of members own this one.'
              : most === 'opened'
                ? "Most of the members who own it have played it. This one's still in its envelope."
                : most === 'unopened'
                  ? "Most members who own it haven't started it either. You're in good company."
                  : most === 'split'
                    ? 'About half the members who own it have played it.'
                    : 'Not enough members own it to say what most of them did.',
        };
      };

      // ---- the postal scale, on the first sorting table: weigh a parcel and a postage label prints
      {
        // turned to face the way in, so the dial and the label read as you walk up
        const t = new THREE.Group();
        t.rotation.y = Math.PI;
        tables[0].add(t);
        const pinkM = L(0xff7ac8);
        const steelM = L(0xd8dde0);
        const X = 0.3;
        const Y = 0.76;
        box(0.34, 0.05, 0.26, pinkM, X, Y + 0.025, 0.02, 0, t);
        box(0.04, 0.05, 0.04, steelM, X, Y + 0.075, 0.02, 0, t);
        const plat = new THREE.Group();
        plat.position.set(X, Y + 0.105, 0.02);
        t.add(plat);
        box(0.3, 0.014, 0.22, steelM, 0, 0, 0, 0, plat);
        // the dial, standing at the back
        box(0.36, 0.4, 0.05, pinkM, X, Y + 0.2, -0.19, 0, t);
        add(planeGeo(0.32, 0.32), new THREE.MeshBasicMaterial({ map: scaleDialTex() }), X, Y + 0.24, -0.164, 0, t);
        const needle = new THREE.Group();
        needle.position.set(X, Y + 0.24, -0.162);
        t.add(needle);
        box(0.01, 0.13, 0.003, new THREE.MeshBasicMaterial({ color: 0xe0306f }), 0, 0.065, 0, 0, needle);
        box(0.026, 0.026, 0.004, new THREE.MeshBasicMaterial({ color: 0x1b1c22 }), 0, 0, 0.001, 0, needle);
        needle.rotation.z = Math.PI / 2;
        // the label printer beside it, and the label it prints (lying on the table, sliding out the front)
        const PX = 0.04;
        box(0.12, 0.08, 0.12, L(0x1f3f8a), PX, Y + 0.04, -0.06, 0, t);
        const labelCv = document.createElement('canvas');
        labelCv.width = 100;
        labelCv.height = 115;
        const labelTex = new THREE.CanvasTexture(labelCv);
        labelTex.colorSpace = THREE.SRGBColorSpace;
        const label = add(planeGeo(0.14, 0.161), new THREE.MeshBasicMaterial({ map: labelTex }), PX, Y + 0.05, -0.06, 0, t);
        label.rotation.x = -1.1;
        label.visible = false;
        // the parcel on the platform, and a little pile waiting beside the bundles
        const kraft = L(0xc79a5b);
        const twine = L(0xf3ead2);
        const parcel = new THREE.Group();
        plat.add(parcel);
        box(0.15, 0.09, 0.11, kraft, 0, 0.052, 0, 0, parcel);
        box(0.152, 0.092, 0.012, twine, 0, 0.052, 0, 0, parcel);
        box(0.012, 0.092, 0.112, twine, 0, 0.052, 0, 0, parcel);
        parcel.visible = false;
        const pile = new THREE.Group();
        pile.position.set(0.6, Y, 0.0);
        t.add(pile);
        box(0.16, 0.1, 0.12, kraft, 0, 0.05, 0, 0.2, pile);
        box(0.13, 0.08, 0.1, kraft, 0.02, 0.14, 0, -0.15, pile);
        let k = -1;
        let wt = -1;
        let swing = Math.PI / 2;
        let swingV = 0;
        let aim = Math.PI / 2;
        let printed: Readable | null = null;
        const labelHit = { kind: 'note' as const, label: 'Postage label', lines: [] as string[], read: undefined as Readable | undefined };
        const weigh = () => {
          if (!byTitle.length || (wt >= 0 && wt < 1.4)) return;
          k = (k + 1) % byTitle.length;
          wt = 0;
          label.visible = false;
          labelHit.read = undefined;
          parcel.visible = true;
          sfx.basket();
        };
        const target = () => {
          const c = crowd?.get(byTitle[k].appId);
          const m = c ? (c.members ?? 2) : 0;
          return Math.PI / 2 - (Math.min(m, 400) / 400) * Math.PI;
        };
        [pile, plat].forEach((obj) => heroToys.push({ obj, hit: { kind: 'note', label: 'Weigh a parcel', lines: [] }, act: weigh }));
        heroToys.push({ obj: label, hit: labelHit, active: () => label.visible && !!labelHit.read });
        roomTicks.push({
          room,
          tick: (dt) => {
            const d = Math.min(dt, 0.1);
            // the needle's a spring: it overshoots and settles
            swingV += ((aim - swing) * 60 - swingV * 7) * d;
            swing += swingV * d;
            needle.rotation.z = swing;
            if (wt < 0) return;
            const was = wt;
            wt += d;
            // the parcel drops onto the platform, the platform dips, the needle goes
            parcel.position.y = Math.max(0, 0.25 * (1 - wt / 0.25));
            plat.position.y = Y + 0.105 - (wt > 0.25 ? 0.012 * Math.exp(-(wt - 0.25) * 6) : 0);
            if (was < 0.25 && wt >= 0.25) {
              aim = target();
              sfx.thump();
            }
            if (was < 0.6 && wt >= 0.6) {
              const info = postage(byTitle[k]);
              const g2 = labelCv.getContext('2d')!;
              drawPostageLabel(g2, labelCv.width, labelCv.height, info);
              labelTex.needsUpdate = true;
              printed = { title: 'Postage label', w: 300, h: 345, draw: (g, w, h) => drawPostageLabel(g, w, h, info) };
              label.visible = true;
              sfx.printer(6);
            }
            // out of the printer's front, onto the table
            if (wt >= 0.6) label.position.z = -0.06 + 0.12 * Math.min(1, (wt - 0.6) / 0.8);
            if (was < 1.4 && wt >= 1.4) labelHit.read = printed ?? undefined;
          },
        });
      }

      // ---- the rubber stamps, on the other sorting table: stamp the envelope; every fifth stamp it takes off
      {
        // turned so the rack is at the far side and the envelope reads the right way up from the way in
        const t = new THREE.Group();
        t.rotation.y = Math.PI;
        tables[1].add(t);
        const Y = 0.76;
        const EX = 0.3;
        const EZ = 0.06;
        const EW = 0.44;
        const ED = 0.28;
        const envCv = document.createElement('canvas');
        envCv.width = 192;
        envCv.height = 124;
        const eg = envCv.getContext('2d')!;
        drawBlankEnvelope(eg, envCv.width, envCv.height);
        const envTex = new THREE.CanvasTexture(envCv);
        envTex.colorSpace = THREE.SRGBColorSpace;
        envTex.magFilter = THREE.NearestFilter;
        const env = add(planeGeo(EW, ED), new THREE.MeshLambertMaterial({ map: envTex }), EX, Y + 0.004, EZ, 0, t);
        env.rotation.x = -Math.PI / 2;
        // the rack, along the back edge, four stamps standing in it
        box(0.38, 0.04, 0.08, L(0x8a6a4a), EX, Y + 0.02, -0.25, 0, t);
        const stamps = STAMPS.map((s, i) => {
          const sg = new THREE.Group();
          const home = new THREE.Vector3(EX - 0.135 + i * 0.09, Y + 0.04, -0.25);
          sg.position.copy(home);
          t.add(sg);
          box(0.07, 0.022, 0.045, L(new THREE.Color(s.ink).getHex()), 0, 0.011, 0, 0, sg);
          box(0.075, 0.012, 0.05, L(0x6a4a2a), 0, 0.028, 0, 0, sg);
          add(new THREE.CylinderGeometry(0.014, 0.018, 0.07, 8), L(0x8a5a3a), 0, 0.069, 0, 0, sg);
          add(new THREE.SphereGeometry(0.024, 8, 6), L(0x5a3a2a), 0, 0.11, 0, 0, sg);
          return { sg, home };
        });
        let next = 0;
        let on = 0;
        let st = -1;
        let cur = 0;
        let flyT = -1;
        const spot = new THREE.Vector3();
        let spotRot = 0;
        const stampIt = () => {
          if (st >= 0 || flyT >= 0) return;
          cur = next;
          next = (next + 1) % STAMPS.length;
          st = 0;
          spot.set(EX + (rnd() - 0.5) * (EW - 0.12), Y + 0.004, EZ + (rnd() - 0.5) * (ED - 0.08));
          spotRot = (rnd() - 0.5) * 0.5;
        };
        [env, ...stamps.map((s) => s.sg)].forEach((obj) => heroToys.push({ obj, hit: { kind: 'note', label: 'Stamp it', lines: [] }, act: stampIt }));
        const lerp3 = (a: THREE.Vector3, b: THREE.Vector3, k: number, out: THREE.Object3D) => out.position.copy(a).lerp(b, k * k * (3 - 2 * k));
        const up = new THREE.Vector3();
        const over = new THREE.Vector3();
        roomTicks.push({
          room,
          tick: (dt) => {
            const d = Math.min(dt, 0.1);
            if (st >= 0) {
              const { sg, home } = stamps[cur];
              const was = st;
              st += d;
              up.copy(home).setY(home.y + 0.1);
              over.copy(spot).setY(spot.y + 0.1);
              if (st < 0.15) lerp3(home, up, st / 0.15, sg);
              else if (st < 0.4) lerp3(up, over, (st - 0.15) / 0.25, sg);
              else if (st < 0.5) lerp3(over, spot, (st - 0.4) / 0.1, sg);
              else if (st < 0.62) sg.position.copy(spot);
              else if (st < 0.8) lerp3(spot, over, (st - 0.62) / 0.18, sg);
              else lerp3(over, home, Math.min(1, (st - 0.8) / 0.3), sg);
              sg.rotation.y = st > 0.15 && st < 0.8 ? spotRot : 0;
              sg.scale.y = st >= 0.5 && st < 0.62 ? 0.82 : 1;
              if (was < 0.5 && st >= 0.5) {
                // ink: the stamp's spot on the envelope, in the canvas's pixels (its top is the table's back)
                const cx = ((spot.x - EX) / EW + 0.5) * envCv.width;
                const cy = ((spot.z - EZ) / ED + 0.5) * envCv.height;
                inkMark(eg, cur, cx, cy, -spotRot);
                envTex.needsUpdate = true;
                sfx.thump();
                on++;
              }
              if (st >= 1.1) {
                st = -1;
                sg.position.copy(home);
                if (on >= 5) {
                  flyT = 0;
                  sfx.whirr();
                }
              }
            }
            if (flyT >= 0) {
              // up it goes, spinning, off to join the planes; a fresh one drops onto the table
              flyT += d;
              if (flyT < 1.2) {
                env.position.set(EX + flyT * 0.4, Y + 0.004 + flyT * flyT * 1.6, EZ);
                env.rotation.z = flyT * 5;
                env.scale.setScalar(1 - flyT * 0.6);
              } else {
                on = 0;
                drawBlankEnvelope(eg, envCv.width, envCv.height);
                envTex.needsUpdate = true;
                const k2 = Math.min(1, (flyT - 1.2) / 0.3);
                env.rotation.z = 0;
                env.scale.setScalar(1);
                env.position.set(EX, Y + 0.004 + 0.2 * (1 - k2), EZ);
                if (k2 >= 1) flyT = -1;
              }
            }
          },
        });
      }

      // ---- the hopper the tubes drop into
      const HX = -4.4;
      const HZ = 20.0;
      const steel = L(0x5f6a72);
      // the hungry hopper: a red funnel with googly eyes, mouth open for the post
      const hopper = group(0, 0, 0, 0);
      box(1.2, 1.1, 1.2, L(0xe8453c), HX, 0.55, HZ, 0, hopper);
      add(new THREE.CylinderGeometry(0.85, 0.35, 0.7, 12, 1, true), L(0xffc93c, { side: THREE.DoubleSide }), HX, 1.45, HZ, 0, hopper);
      block(HX, HZ, 0.62, 0.62);
      const googly = (x: number, y: number, z: number, r: number, ry: number) => {
        const eye = group(x, y, z, ry);
        hopper.add(eye);
        add(new THREE.SphereGeometry(r, 12, 8), L(0xffffff), 0, 0, 0, 0, eye);
        const pupil = add(new THREE.SphereGeometry(r * 0.45, 10, 6), L(0x111111), 0, -r * 0.2, r * 0.7, 0, eye);
        return pupil;
      };
      const pupils = [googly(HX - 0.25, 0.78, HZ - 0.62, 0.17, Math.PI), googly(HX + 0.25, 0.78, HZ - 0.62, 0.17, Math.PI)];
      box(0.6, 0.12, 0.02, L(0x2a0a0a), HX, 0.42, HZ - 0.61, 0, hopper);
      // ---- the belt, as one smooth line that never crosses itself (Sam: no overlaps, no sharp zigzags):
      // round-ended switchbacks at waist height on the left, a climb along the left wall, a long arc over
      // the front of the room, down the right wall into matching switchbacks, up a lift, and one wide
      // swoop over the middle into the top of the chute
      const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      const serp = (sd: number, rev: boolean) => {
        // four runs between |x| 2.8 and 5.3, joined by half-round turns (2.8 leaves a way past the chute)
        const pts: THREE.Vector3[] = [];
        const zs = [20.75, 21.6, 22.45, 23.3];
        zs.forEach((z, k) => {
          const inner = 2.8;
          const outer = k === 0 ? 3.8 : 5.3;
          const out = k % 2 === 0;
          const [a, b] = out ? [outer, inner] : [inner, outer];
          pts.push(V(sd * a, 1.0, z), V(sd * b, 1.0, z));
          if (k < zs.length - 1) {
            const tx = out ? inner : outer;
            const r = (zs[k + 1] - z) / 2;
            pts.push(V(sd * (tx + (out ? -r * 0.9 : r * 0.9)), 1.0, z + r));
          }
        });
        return rev ? pts.reverse() : pts;
      };
      const route = [
        ...serp(-1, false),
        V(-6.0, 1.15, 23.5), V(-6.6, 1.9, 22.4), V(-6.8, 3.1, 20.8), V(-6.7, 4.1, 19.0), V(-6.3, 4.3, 17.0), V(-5.3, 4.32, 15.2),
        V(-3.0, 4.36, 14.2), V(0, 4.4, 13.9), V(3.0, 4.36, 14.2),
        V(5.3, 4.32, 15.2), V(6.3, 4.3, 17.0), V(6.7, 4.1, 19.0), V(6.8, 3.1, 20.8), V(6.6, 1.9, 22.4), V(6.0, 1.15, 23.5),
        ...serp(1, true),
        V(4.1, 1.05, 20.75), V(4.45, 1.6, 20.75), V(4.5, 3.4, 20.75), V(4.25, 4.2, 20.5),
        V(2.6, 4.15, 18.4), V(-0.5, 4.0, 17.1), V(-2.9, 4.05, 18.6), V(-2.6, 4.25, 21.0), V(-1.2, 4.35, 22.9), V(0.6, 4.4, 23.9),
      ];
      const beltPts = route;
      // the chute: a helix three storeys tall, back of the room
      const CX = 0.7;
      const CZ0 = 23.8;
      const CR = 1.3;
      const TURNS = 3.2;
      const helixPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 160; i++) {
        const u = i / 160;
        const a = Math.PI / 2 - TURNS * Math.PI * 2 + u * Math.PI * 2 * TURNS;
        helixPts.push(V(CX + Math.cos(a) * CR, 4.35 - u * 3.45, CZ0 + Math.sin(a) * CR));
      }
      beltPts.push(helixPts[0].clone().setY(4.4));
      const beltPath = new THREE.CatmullRomCurve3(beltPts, false, 'centripetal', 0.5);
      const beltLen = beltPath.getLength();
      /** Above this the post rides in hanging pouches instead of on the belt. */
      const HIGH = 3.2;
      // drawn as one continuous surface swept along the curve (Sam: the short pieces left gaps on the bends and
      // the lift): the belt and its side rails where it's low, a single overhead rail where the post hangs.
      // The frame keeps the belt level across the runs; up the steep lift, where "level" stops meaning
      // anything, it carries the last frame along instead (no twist, no flip).
      const NS = Math.ceil(beltLen / 0.04);
      const sP: THREE.Vector3[] = [];
      const sR: THREE.Vector3[] = [];
      const sU: THREE.Vector3[] = [];
      {
        const tv0 = new THREE.Vector3();
        const up = new THREE.Vector3(0, 1, 0);
        let r = new THREE.Vector3(1, 0, 0);
        for (let k = 0; k <= NS; k++) {
          const u = k / NS;
          const p = beltPath.getPointAt(u);
          beltPath.getTangentAt(u, tv0).normalize();
          // carried over from the last step, made square to the new tangent
          const carried = r.clone().sub(tv0.clone().multiplyScalar(tv0.dot(r))).normalize();
          const level = tv0.clone().cross(up);
          const lw = level.length();
          if (k === 0) r = level.normalize();
          else {
            level.normalize();
            if (level.dot(carried) < 0) level.negate();
            const w = Math.min(1, Math.max(0, (lw - 0.15) / 0.35));
            r = carried.multiplyScalar(1 - w).add(level.multiplyScalar(w)).normalize();
          }
          sP.push(p);
          sR.push(r.clone());
          // r = t x up on the level, so r x t is up there, and turns smoothly with r everywhere else
          sU.push(r.clone().cross(tv0).normalize());
        }
      }
      /** A closed profile (across, up; metres) swept from sample a to sample b. */
      const sweep = (a: number, b: number, prof: Array<[number, number]>) => {
        const n = prof.length;
        const pos: number[] = [];
        const idx: number[] = [];
        for (let k = a; k <= b; k++)
          prof.forEach(([x, y]) => {
            const p = sP[k];
            pos.push(p.x + sR[k].x * x + sU[k].x * y, p.y + sR[k].y * x + sU[k].y * y, p.z + sR[k].z * x + sU[k].z * y);
          });
        for (let k = 0; k < b - a; k++)
          for (let e = 0; e < n; e++) {
            const i0 = k * n + e;
            const i1 = k * n + ((e + 1) % n);
            idx.push(i0, i0 + n, i1, i1, i0 + n, i1 + n);
          }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        return g;
      };
      const rect = (cx: number, cy: number, w: number, h: number): Array<[number, number]> => [
        [cx - w / 2, cy - h / 2],
        [cx + w / 2, cy - h / 2],
        [cx + w / 2, cy + h / 2],
        [cx - w / 2, cy + h / 2],
      ];
      // the runs: low (belt and rails) and high (overhead rail), overlapping a step where they meet
      const runs: Array<{ high: boolean; a: number; b: number }> = [];
      for (let k = 0; k <= NS; k++) {
        const high = sP[k].y > HIGH;
        const last = runs[runs.length - 1];
        if (last && last.high === high) last.b = k;
        else runs.push({ high, a: Math.max(0, k - 1), b: k });
      }
      const beltM = L(0xffd23f, { side: THREE.DoubleSide });
      const railM = L(0xe8453c, { side: THREE.DoubleSide });
      runs.forEach(({ high, a, b }) => {
        if (b - a < 1) return;
        if (high) add(sweep(a, b, rect(0, 0.05, 0.12, 0.14)), railM, 0, 0, 0);
        else {
          add(sweep(a, b, rect(0, 0, 0.62, 0.06)), beltM, 0, 0, 0);
          [-1, 1].forEach((sd) => add(sweep(a, b, rect(sd * 0.33, 0.06, 0.04, 0.16)), railM, 0, 0, 0));
        }
      });
      // legs to the floor where it's low, rods to the ceiling where it's high; the low runs are in the way
      {
        const tv0 = new THREE.Vector3();
        let lastSupport = -9;
        let lastBlock = -9;
        for (let s0 = 0; s0 <= beltLen; s0 += 0.1) {
          const u = s0 / beltLen;
          const p = beltPath.getPointAt(u);
          beltPath.getTangentAt(u, tv0);
          if (s0 - lastSupport > 1.2) {
            lastSupport = s0;
            if (p.y < 2.2) box(0.06, p.y - 0.03, 0.06, steel, p.x, (p.y - 0.03) / 2, p.z);
            else box(0.03, WEDGE_H - p.y, 0.03, steel, p.x, (WEDGE_H + p.y) / 2, p.z);
          }
          if (p.y < 2.2 && s0 - lastBlock > 0.5) {
            lastBlock = s0;
            block(p.x, p.z, 0.36, 0.36, Math.atan2(tv0.x, tv0.z));
          }
        }
      }
      // the stamp press over the middle of the front arc, hammering
      const press = group(0, 4.4, 13.9, Math.PI / 2);
      [-0.45, 0.45].forEach((x) => box(0.12, 0.7, 0.12, L(0x7a4ad8), x, 0.35, 0, 0, press));
      box(1.1, 0.14, 0.5, L(0x7a4ad8), 0, 0.72, 0, 0, press);
      const ram = box(0.6, 0.28, 0.4, L(0xff7aa8), 0, 0.45, 0, 0, press);
      // the chute itself, see-through, on a mast
      const helix = new THREE.CatmullRomCurve3(helixPts);
      add(new THREE.TubeGeometry(helix, 320, 0.32, 10, false), new THREE.MeshLambertMaterial({ color: 0xff9ad0, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0);
      box(0.14, WEDGE_H, 0.14, steel, CX, WEDGE_H / 2, CZ0);
      // round, near enough: four crossed bars, so there's a way past it on the left
      [0, 1, 2, 3].forEach((k) => block(CX, CZ0, CR + 0.32, 0.67, (k * Math.PI) / 4));
      // RETURN TO SENDER, where the chute lets out
      const end = helixPts[helixPts.length - 1];
      const out = new THREE.Vector3(end.x - CX, 0, end.z - CZ0).normalize();
      const BX = end.x + out.x * 0.9;
      const BZ = end.z + out.z * 0.9;
      const binRy = Math.atan2(out.x, out.z);
      box(1.8, 0.8, 1.2, L(0x2e7ad8), BX, 0.4, BZ, binRy);
      block(BX, BZ, 0.95, 0.65, binRy);
      const binSign = group(BX, 0, BZ, binRy);
      // two big neons floating in front of the P.O. boxes either side of the chute (Sam: really big):
      // RETURN TO SENDER in pink script on the right as you face the wall, FIRST CLASS in electric blue on the left
      {
        const NZ = APOTHEM_OUT - 0.42;
        const neon = (tex: THREE.Texture, x: number, y: number, w: number, h: number, glowHex: number) => {
          const m = add(planeGeo(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), x, y, NZ, Math.PI);
          m.renderOrder = 2;
          // a clear backing and rods to the wall
          add(planeGeo(w - 0.3, h * 0.7), new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.06 }), x, y, NZ + 0.02, Math.PI);
          [-0.4, 0, 0.4].forEach((f0) => box(0.035, 0.035, 0.36, steel, x + f0 * w, y + h * 0.25, APOTHEM_OUT - 0.24));
          pool(x, NZ - 1.4, w * 0.35, glowHex, 0.4);
        };
        const rts = neonTex('Return to Sender', "'Cedarville Cursive', 'Brush Script MT', 'Segoe Script', cursive", { glow: '#ff3fa4', tube: '#ff9ad0', core: '#fff0f8' }, 1024, 346);
        // nearer the middle and a size up (Sam), its inner end just behind the chute
        neon(rts, -5.6, 2.95, 9.0, 3.04, 0xff7ac8);
        const fc0 = neonTex('FIRST CLASS', "'Space Grotesk', 'Arial Black', sans-serif", { glow: '#1fb8ff', tube: '#7ae0ff', core: '#effcff' }, 1024, 260);
        neon(fc0, 6.4, 3.05, 8.0, 2.03, 0x5ac8fa);
      }
      for (let i = 0; i < 30; i++) {
        tmpO.position.set((rnd() - 0.5) * 1.5, 0.82 + rnd() * 0.15, (rnd() - 0.5) * 0.9);
        tmpO.rotation.set(Math.PI / 2 + (rnd() - 0.5) * 0.4, 0, rnd() * 6);
        tmpO.updateMatrix();
        filed.push(new THREE.Matrix4().copy(binSign.matrix).multiply(tmpO.matrix));
      }
      // ---- the back wall: floor to ceiling post-office boxes, every door shut until you post a letter. Then
      // they burst open in a wave from the chute outwards, flap while the machine runs, and fling their post
      // across the room into the hopper and the bin; they slam shut in a wave as it winds down.
      /** Called from the machine's tick with the run's clock (`r` < 0 between runs). */
      let poTick: (r: number, t: number) => void = () => {};
      {
        const BWZ = APOTHEM_OUT - 0.06;
        const half = halfAt(APOTHEM_OUT) - 0.5;
        const DW = 0.3;
        const DH = 0.22;
        const boxes: Array<{ x: number; y: number; open: number; shut: number; wide: number; phase: number; rate: number }> = [];
        for (let x = -half; x <= half; x += DW + 0.04)
          for (let y = 0.35; y <= WEDGE_H - 0.5; y += DH + 0.04) {
            // floor to ceiling, edge to edge (Sam: a uniform wall); the bin stands clear of the doors' swing
            const d = Math.hypot(x - CX, (y - 2.2) * 1.4);
            boxes.push({ x, y, open: 1.5 + d * 0.11 + rnd() * 0.35, shut: 8.35 + (10 - Math.min(10, d)) * 0.03 + rnd() * 0.12, wide: 1.0 + rnd() * 0.9, phase: rnd() * 6.28, rate: 6 + rnd() * 6 });
            // post waiting behind about a third of the doors
            if (rnd() < 0.33) {
              tmpO.position.set(x, y, BWZ + 0.015);
              tmpO.rotation.set(0, 0, (rnd() - 0.5) * 0.4);
              tmpO.updateMatrix();
              filed.push(tmpO.matrix.clone());
            }
          }
        const doorInst = new THREE.InstancedMesh(boxGeo(1, 1, 1), L(0xd8b050), boxes.length);
        doorInst.frustumCulled = false;
        room.add(doorInst);
        const setDoor = (i: number, ang: number) => {
          const b = boxes[i];
          // hinged on the left edge; positive angles swing it out into the room
          tmpO.position.set(b.x - DW / 2 + (Math.cos(ang) * DW) / 2, b.y, BWZ - (Math.sin(ang) * DW) / 2);
          tmpO.rotation.set(0, ang, 0);
          tmpO.scale.set(DW, DH, 0.015);
          tmpO.updateMatrix();
          doorInst.setMatrixAt(i, tmpO.matrix);
        };
        boxes.forEach((_, i) => setDoor(i, 0));
        tmpO.scale.set(1, 1, 1);
        // the dark wall behind them shows in the gaps, like the boxes' insides
        add(planeGeo(half * 2 + 0.4, WEDGE_H - 0.5), L(0x2a1e14), 0, (WEDGE_H - 0.5) / 2 + 0.2, BWZ + 0.03, Math.PI);

        // the post that flies: pastel envelopes thrown out of open boxes on looping arcs into the hopper or the bin
        const FLY = 200;
        const flyInst = new THREE.InstancedMesh(envGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), FLY);
        const pastel = [0xf3ead2, 0xffc0dc, 0xb8f5e6, 0xfff09a, 0xd8c8ff].map((c) => new THREE.Color(fc(c, f)));
        const hopperMouth = new THREE.Vector3(HX, 1.85, HZ);
        const flights = Array.from({ length: FLY }, (_, k) => {
          const from = boxes[Math.floor(rnd() * boxes.length)];
          const toBin = rnd() < 0.35;
          const loop = new THREE.Vector3((rnd() - 0.5) * 11, 2.0 + rnd() * 2.6, 13.5 + rnd() * 7);
          const p0 = new THREE.Vector3(from.x, from.y, BWZ - 0.2);
          const p1 = new THREE.Vector3(from.x + (rnd() - 0.5) * 3, from.y + 0.8 + rnd() * 1.6, BWZ - 2.5 - rnd() * 3);
          const p3 = toBin ? new THREE.Vector3(BX + (rnd() - 0.5) * 1.0, 0.9, BZ + (rnd() - 0.5) * 0.6) : hopperMouth.clone();
          flyInst.setColorAt(k, pastel[k % pastel.length]);
          return {
            curve: new THREE.CubicBezierCurve3(p0, p1, loop, p3),
            toBin,
            at: Math.max(from.open + 0.15, 1.9 + rnd() * 4.6),
            dur: 1.5 + rnd() * 1.3,
            spin: new THREE.Vector3((rnd() - 0.5) * 14, (rnd() - 0.5) * 10, (rnd() - 0.5) * 14),
          };
        });
        const hide = new THREE.Matrix4().makeScale(0, 0, 0);
        for (let k = 0; k < FLY; k++) flyInst.setMatrixAt(k, hide);
        // it starts with every piece hidden, so its bounds would be empty: never cull it
        flyInst.frustumCulled = false;
        room.add(flyInst);
        const fp = new THREE.Vector3();
        let wasRunning = false;
        poTick = (r, t) => {
          if (r < 0 && !wasRunning) return;
          wasRunning = r >= 0;
          for (let i = 0; i < boxes.length; i++) {
            const b = boxes[i];
            const k = r < 0 ? 0 : Math.min(1, Math.max(0, (r - b.open) / 0.18)) * (1 - Math.min(1, Math.max(0, (r - b.shut) / 0.1)));
            setDoor(i, k > 0 ? k * (b.wide + Math.sin(t * b.rate + b.phase) * 0.3) : 0);
          }
          doorInst.instanceMatrix.needsUpdate = true;
          for (let k = 0; k < FLY; k++) {
            const fl = flights[k];
            const u = r < 0 ? -1 : (r - fl.at) / fl.dur;
            if (u < 0 || u > 1) {
              flyInst.setMatrixAt(k, hide);
              continue;
            }
            fl.curve.getPoint(u, fp);
            tmpO.position.copy(fp);
            tmpO.rotation.set(fl.spin.x * u, fl.spin.y * u, fl.spin.z * u);
            tmpO.scale.setScalar(2.4);
            tmpO.updateMatrix();
            flyInst.setMatrixAt(k, tmpO.matrix);
          }
          tmpO.scale.set(1, 1, 1);
          flyInst.instanceMatrix.needsUpdate = true;
        };
      }
      const envInst = new THREE.InstancedMesh(envGeo, envM, filed.length);
      filed.forEach((m, i) => envInst.setMatrixAt(i, m));
      room.add(envInst);
      // ---- the pneumatic tubes: from the bin, up, the long way round the ceiling, down into the hopper
      const tubeM = new THREE.MeshLambertMaterial({ color: 0x7af0d8, transparent: true, opacity: 0.4, depthWrite: false });
      const capM = L(0xff9a3c);
      // tubes keep to the ceiling (above the belt's highest run) and the walls, so nothing passes through anything
      const tubes = [
        [V(BX - 0.4, 0.8, BZ), V(BX - 0.4, 4.6, BZ + 0.3), V(-1.5, 4.85, 26.0), V(-4.6, 4.85, 24.6), V(HX, 4.85, 21.6), V(HX, 4.6, HZ), V(HX, 1.75, HZ)],
        [V(BX + 0.4, 0.8, BZ), V(BX + 0.4, 4.6, BZ + 0.3), V(5.0, 4.85, 25.8), V(7.6, 4.85, 21.0), V(7.0, 4.85, 15.8), V(3.6, 4.9, 13.2), V(-3.6, 4.9, 13.2), V(-6.0, 4.85, 15.4), V(-5.4, 4.85, 18.4), V(HX + 0.25, 4.6, HZ), V(HX + 0.25, 1.75, HZ)],
      ].map((pts) => new THREE.CatmullRomCurve3(pts, false, 'centripetal'));
      const caps: Array<{ m: THREE.Mesh; c: THREE.CatmullRomCurve3; u: number; v: number }> = [];
      tubes.forEach((c, k) => {
        add(new THREE.TubeGeometry(c, 240, 0.12, 8, false), tubeM, 0, 0, 0);
        for (let i = 0; i < 5; i++) caps.push({ m: add(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 8), capM, 0, 0, 0), c, u: i / 5 + k * 0.1, v: 3.4 / c.getLength() });
      });

      // ---- the ceiling joins in (Sam: option C): paper planes hang on wires wherever the belt and the tubes
      // leave room, round a ceiling fan whose blades are giant airmail envelopes. They drift between runs;
      // when the machine runs the fan winds up and the planes spin and swing on their wires.
      /** Called from the machine's tick: run clock, belt speed (m/s), time, frame time. */
      let ceilTick: (r: number, v: number, t: number, dt: number) => void = () => {};
      {
        const near: THREE.Vector3[] = [...beltPath.getSpacedPoints(700), ...helixPts, ...tubes.flatMap((c) => c.getSpacedPoints(160))];
        const FAN = new THREE.Vector3(1.5, 4.66, 20.0);
        const FAN_R = 1.35;
        const clear = (p: THREE.Vector3) => near.every((q) => q.distanceToSquared(p) > 0.8 * 0.8) && Math.hypot(p.x - FAN.x, p.z - FAN.z) > FAN_R + 0.6 && Math.hypot(p.x - CX, p.z - CZ0) > CR + 0.6;
        // a dart folded from one sheet: two wings meeting along the keel, nose at +z
        const planeGeo3 = new THREE.BufferGeometry();
        planeGeo3.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.32, -0.22, 0.02, -0.22, 0, -0.06, -0.2, 0, 0, 0.32, 0, -0.06, -0.2, 0.22, 0.02, -0.22], 3));
        planeGeo3.computeVertexNormals();
        const planes: Array<{ x: number; y: number; z: number; yaw: number; ph: number; spin: number; a: number }> = [];
        for (let tries = 0; tries < 900 && planes.length < 40; tries++) {
          const z = 13.4 + rnd() * 13;
          const hw = halfAt(z) - 0.7;
          const p = new THREE.Vector3((rnd() * 2 - 1) * hw, 4.15 + rnd() * 0.55, z);
          if (!clear(p) || planes.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 0.9) || (Math.abs(p.z - 21.6) < 0.9 && Math.abs(p.x) < 2.0)) continue;
          planes.push({ x: p.x, y: p.y, z: p.z, yaw: rnd() * 6.28, ph: rnd() * 6.28, spin: (rnd() < 0.5 ? -1 : 1) * (2 + rnd() * 3), a: 0 });
        }
        const planeInst = new THREE.InstancedMesh(planeGeo3, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x6a6a6a, side: THREE.DoubleSide }), planes.length);
        const wireInst = new THREE.InstancedMesh(boxGeo(1, 1, 1), L(0x3a3a3a), planes.length + 1);
        const tints = [0xffffff, 0xffb0d0, 0xa8f0dc, 0xfff08a, 0xd0c0ff, 0xffc898].map((c) => new THREE.Color(c));
        planes.forEach((pl, i) => {
          planeInst.setColorAt(i, tints[i % tints.length]);
          tmpO.position.set(pl.x, (WEDGE_H + pl.y) / 2, pl.z);
          tmpO.rotation.set(0, 0, 0);
          tmpO.scale.set(0.012, WEDGE_H - pl.y, 0.012);
          tmpO.updateMatrix();
          wireInst.setMatrixAt(i, tmpO.matrix);
        });
        // the fan's down-rod
        tmpO.position.set(FAN.x, (WEDGE_H + FAN.y) / 2, FAN.z);
        tmpO.scale.set(0.06, WEDGE_H - FAN.y, 0.06);
        tmpO.updateMatrix();
        wireInst.setMatrixAt(planes.length, tmpO.matrix);
        tmpO.scale.set(1, 1, 1);
        room.add(wireInst);
        planeInst.frustumCulled = false;
        room.add(planeInst);
        // the fan: a hub and five envelope blades with airmail borders and a stamp
        const airmail = canvasTexture(64, 40, (g, w, h) => {
          px(g, '#f6eedc', 0, 0, w, h);
          for (let i = -h; i < w + h; i += 8) {
            g.fillStyle = (i / 8) % 2 === 0 ? '#d9343a' : '#2f5fb8';
            g.beginPath();
            g.moveTo(i, 0);
            g.lineTo(i + 4, 0);
            g.lineTo(i + 4 - 3, 3);
            g.lineTo(i - 3, 3);
            g.fill();
            g.beginPath();
            g.moveTo(i, h - 3);
            g.lineTo(i + 4, h - 3);
            g.lineTo(i + 4 - 3, h);
            g.lineTo(i - 3, h);
            g.fill();
          }
          px(g, '#ff7aa8', w - 15, 7, 9, 11);
          px(g, '#ffe14d', w - 13, 9, 5, 7);
          px(g, '#8a8494', 10, 20, 22, 2);
          px(g, '#8a8494', 10, 25, 28, 2);
          px(g, '#8a8494', 10, 30, 18, 2);
        });
        const fan = group(FAN.x, FAN.y, FAN.z, 0);
        add(new THREE.CylinderGeometry(0.26, 0.2, 0.3, 12), L(0x7a4ad8), 0, 0, 0, 0, fan);
        const bladeM = new THREE.MeshLambertMaterial({ map: airmail, side: THREE.DoubleSide });
        for (let k = 0; k < 5; k++) {
          const arm = new THREE.Group();
          arm.rotation.y = (k / 5) * Math.PI * 2;
          fan.add(arm);
          const blade = add(new THREE.PlaneGeometry(1.05, 0.62), bladeM, 0, -0.05, 0, 0, arm);
          blade.position.set(0, -0.06, 0.82);
          blade.rotation.set(-Math.PI / 2 + 0.22, 0, 0);
        }
        let fanA = 0;
        let fanW = 0.35;
        ceilTick = (r, v, t, dt) => {
          const run = Math.min(1, v / TOP + (r >= 0 && r < 2.2 ? r / 2.2 : 0) * 0.3);
          fanW += (0.35 + run * 9 - fanW) * Math.min(1, dt * 1.5);
          fanA += fanW * dt;
          fan.rotation.y = fanA;
          for (let i = 0; i < planes.length; i++) {
            const pl = planes[i];
            // drift on the wire between runs; spin and swing hard while it runs
            const swing = 0.08 + run * 0.5;
            pl.a += run * pl.spin * dt;
            tmpO.position.set(pl.x, pl.y, pl.z);
            tmpO.rotation.set(Math.sin(t * 1.7 + pl.ph) * swing, pl.yaw + Math.sin(t * 0.4 + pl.ph) * 0.3 + pl.a, Math.sin(t * 2.3 + pl.ph) * swing * 1.4, 'YXZ');
            tmpO.scale.setScalar(1.05);
            tmpO.updateMatrix();
            planeInst.setMatrixAt(i, tmpO.matrix);
          }
          tmpO.scale.set(1, 1, 1);
          planeInst.instanceMatrix.needsUpdate = true;
        };
      }

      // ---- the post: every game a piece of mail standing on edge; plain envelopes between
      const SAMPLES = 1400;
      const pathPts = [...beltPath.getSpacedPoints(SAMPLES), ...helix.getSpacedPoints(Math.round((SAMPLES * helix.getLength()) / beltLen))];
      const pathLen: number[] = [0];
      for (let i = 1; i < pathPts.length; i++) pathLen.push(pathLen[i - 1] + pathPts[i].distanceTo(pathPts[i - 1]));
      const total = pathLen[pathLen.length - 1];
      const slot = 0.38;
      const slots = Math.max(1, Math.floor(total / slot));
      const onBelt = Math.min(items.length, slots);
      const every = onBelt ? slots / onBelt : Infinity;
      const mail: Array<{ m: THREE.Object3D; pouch: THREE.Object3D; s: number }> = [];
      const pouchMs = [0xff9ad0, 0x7af0d8, 0xffd23f, 0xb48cff].map((c) => new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: 0.7 }));
      const hookM = L(0x333333);
      let gi = 0;
      for (let k = 0; k < slots; k++) {
        const g = new THREE.Group();
        room.add(g);
        // the pouch it hangs in on the overhead run (hidden on the belt and in the chute)
        const pouch = new THREE.Group();
        g.add(pouch);
        box(0.02, 0.55, 0.02, hookM, 0, 0.62, 0, 0, pouch);
        const pouchM = pouchMs[k % pouchMs.length];
        [-1, 1].forEach((sd) => box(0.34, 0.26, 0.012, pouchM, 0, 0.1, sd * 0.05, 0, pouch));
        box(0.34, 0.012, 0.11, pouchM, 0, -0.03, 0, 0, pouch);
        pouch.visible = false;
        if (gi < onBelt && k >= Math.round(gi * every)) {
          const item = items[gi++];
          const m =
            placed++ % realEvery === 0
              ? gameBox(item, 0, 0.03, 0, 0, 1.15, g)
              : box(0.2, 0.28, 0.045, L(aisleColorByGenre.get(item.genre?.trim() ?? '') ?? 0x8a8494), 0, 0.17, 0, 0, g);
          heroToys.push({ obj: m, hit: { kind: 'item', item } });
        } else {
          box(0.3, 0.2, 0.012, envM, 0, 0.13, 0, 0, g);
          box(0.06, 0.06, 0.014, L(PALETTE_HEX[k % PALETTE_HEX.length]), 0.1, 0.18, 0, 0, g);
        }
        mail.push({ m: g, pouch, s: (k / slots) * total });
      }
      // everything the belt can't carry waits in the bin
      items.slice(onBelt, onBelt + 24).forEach((item, i) => {
        const m = gameBox(item, (rnd() - 0.5) * 1.4, 0.82, (rnd() - 0.5) * 0.8, rnd() * 6, 1, binSign);
        m.rotation.x = -Math.PI / 2;
        m.position.y = 0.84 + i * 0.01;
      });
      const along = (s: number, out: THREE.Vector3, ahead: THREE.Vector3) => {
        const d = ((s % total) + total) % total;
        let lo = 0;
        let hi = pathLen.length - 1;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (pathLen[mid] <= d) lo = mid;
          else hi = mid;
        }
        const k = (d - pathLen[lo]) / Math.max(1e-6, pathLen[hi] - pathLen[lo]);
        out.copy(pathPts[lo]).lerp(pathPts[hi], k);
        ahead.copy(pathPts[hi]);
      };
      const q0 = new THREE.Vector3();
      const q1 = new THREE.Vector3();
      const UP = new THREE.Vector3(0, 1, 0);
      // one run: the tubes whoosh (0-1.4 s), the hopper gulps (1.4-2.2), the belt races (2.2-8.6), the bin thumps
      // and the pedestal pops (9.0). Between runs the machine stands still and only the eyes move.
      const RUN = 9.4;
      const TOP = 2.6;
      let runT = -1;
      // after the first load/run the room never quite stops (Sam): it ticks over at an idle speed
      let everRun = false;
      let shift = 0;
      let capShift = 0;
      let pressT = 0;
      let given: StoreItem | undefined;
      const binBase = binSign.position.y;
      // the room's split-flap board (see flapBoard): FREE, NEVER OPENED / how many. It flaps to NOW SORTING
      // while a run goes, and then names what it sent you.
      const shortT = (t: string) => t.replace(/[^\x20-\x7e]/g, '').toUpperCase();
      // narrower than the others, so the belt's last bend past its end (x −2.3 here) clears it
      const mailRows = purposeRows();
      const mailBoard = flapBoard(mailRows, [0, 3.6, 21.6], { width: 3.2 });
      libraryCounts(items.map((i) => i.appId)).then((counts) => {
        if (!counts.size) return;
        crowd = counts;
        poBoxes.forEach((b) => {
          const c = counts.get(b.item.appId);
          if (!c) return;
          const no = c.pos.toLocaleString('en-US');
          b.label(no);
          b.hit.label = `P.O. box ${no}`;
        });
        // the board's last line: how your mail compares with everyone's copies
        let opened = 0;
        let unopened = 0;
        items.forEach((i) => {
          const m = counts.get(i.appId)?.most;
          if (m === 'opened') opened++;
          else if (m === 'unopened') unopened++;
        });
        if (!opened && !unopened) return;
        const n = items.length;
        const line =
          opened >= unopened
            ? `MOST MEMBERS OPENED ${opened} OF ${n}`.length <= 28
              ? `MOST MEMBERS OPENED ${opened} OF ${n}`
              : `MEMBERS OPENED ${opened} OF ${n}`
            : `${unopened} OF ${n} UNOPENED BY MOST`;
        mailRows[2] = line;
        if (mailBoard.seen) mailBoard.flapTo(mailRows);
      });
      let lastRunFlap = -1;
      const tickFlaps = (r: number) => {
        if (r >= 0 && lastRunFlap < 0) mailBoard.flapTo([WHY_ROOMS[ri].name, 'NOW SORTING. STAND BY', `${items.length} PIECES OF MAIL`]);
        if (r >= 9.0 && lastRunFlap < 9.0 && given) mailBoard.flapTo([WHY_ROOMS[ri].name, 'FREE, NEVER OPENED', `OUT: ${shortT(given.title)}`]);
        lastRunFlap = r;
      };
      const startRun = () => {
        if (runT >= 0) return;
        runT = 0;
        pedGate.sink?.();
        sfx.rustle();
        sfx.whirr();
      };
      heroToys.push({ obj: dropBoxes, hit: { kind: 'note', label: 'Post a letter', lines: [] }, act: startRun });
      pedGate.start = startRun;
      // Bob's beat: round the front of the room with a sack of post over his shoulder
      {
        const prop = new THREE.Group();
        const sack = add(new THREE.SphereGeometry(0.3, 10, 8), L(0xb08a5a), 0.05, 1.28, -0.26, 0, prop);
        sack.scale.set(1, 1.35, 0.85);
        add(new THREE.CylinderGeometry(0.09, 0.16, 0.14, 8), L(0x8a6a42), 0.05, 1.72, -0.26, 0, prop);
        [0xf3ead2, 0xffc0dc, 0xb8f5e6].forEach((c, k) => {
          const e = box(0.2, 0.14, 0.012, L(c), 0.02 + (k - 1) * 0.06, 1.84, -0.26 + (k - 1) * 0.03, 0, prop);
          e.rotation.z = (k - 1) * 0.4;
        });
        // the strap across his chest
        const strap = box(0.05, 0.62, 0.02, L(0x5a4428), -0.02, 1.28, 0.14, 0, prop);
        strap.rotation.z = 0.55;
        beats[ri] = {
          path: ([[-3.4, 15.2], [0, 14.6], [3.4, 15.2], [3.6, 18.4], [0.8, 19.0], [-2.0, 18.8], [-3.2, 17.4]] as Array<[number, number]>).map(([x, z]) => toWorld(x, z)),
          prop,
          machine: toWorld(HX, HZ),
          run: () => runT,
          greet: [
            "The mail room! Every game in here was free, and nobody's opened a single one!",
            `${items.length} pieces of free mail. Never launched. Still sealed. I sort it anyway!`,
            'Push the big button. Go on. It does a whole thing!',
          ],
        };
      }
      const beltSpeed = (r: number) => (r < 2.2 ? 0 : r < 3.4 ? ((r - 2.2) / 1.2) * TOP : r < 7.4 ? TOP : r < 8.6 ? ((8.6 - r) / 1.2) * TOP : 0);
      roomTicks.push({
        room,
        tick: (dt, t) => {
          const d0 = Math.min(dt, 0.1);
          const r = runT;
          if (r >= 0) {
            runT += d0;
            if (r < 1.4 && runT >= 1.4) sfx.thump();
            if (r < 2.2 && runT >= 2.2) sfx.rumble();
            if (r < 8.6 && runT >= 8.6) sfx.thump();
            if (r < 9.0 && runT >= 9.0) {
              // the first run hands over the room's own pick, each run after that another of its games
              const others = items.filter((it) => it !== given);
              given = given === undefined ? (pedestalPick(def.id, items, mood) ?? items[0]) : (others[Math.floor(rnd() * others.length)] ?? given);
              if (given) pedGate.reveal?.(given);
              sfx.land();
            }
            if (runT >= RUN) {
              runT = -1;
              everRun = true;
            }
          }
          const v = Math.max(everRun ? 0.5 : 0, r >= 0 ? beltSpeed(r) : 0);
          shift += v * d0;
          capShift += (r >= 0 && r < 2.2 ? 9 : v > 0 ? 1 : 0) * d0;
          if (v > 0) pressT += d0 * (1 + v);
          ram.position.y = 0.45 - Math.max(0, Math.sin(pressT * 4)) * 0.3;
          tickFlaps(r);
          // the hopper shakes as the post lands in it; the eyes roll while the machine runs
          hopper.position.x = r >= 1.4 && r < 2.4 ? Math.sin((r - 1.4) * 40) * 0.05 * (2.4 - r) : 0;
          binSign.position.y = binBase + (r >= 8.6 && r < 9.0 ? Math.sin(((r - 8.6) / 0.4) * Math.PI) * 0.08 : 0);
          poTick(r, t);
          ceilTick(r, v, t, d0);
          pupils.forEach((pp, i) => {
            if (r >= 1.4 && r < 8.6) {
              const a = t * (9 + i * 2);
              pp.position.set(Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0.12);
            } else pp.position.set(Math.sin(t * 1.3 + i) * 0.05, -0.03 + Math.cos(t * 0.9) * 0.03, 0.12);
          });
          caps.forEach((c) => {
            const u = (((c.u + capShift * c.v) % 1) + 1) % 1;
            c.m.position.copy(c.c.getPointAt(u));
            c.c.getTangentAt(u, q1);
            c.m.quaternion.setFromUnitVectors(UP, q1);
          });
          for (const mm of mail) {
            const d = (((mm.s + shift) % total) + total) % total;
            along(d, q0, q1);
            const hanging = d < beltLen && q0.y > HIGH;
            mm.pouch.visible = hanging;
            mm.m.position.set(q0.x, hanging ? q0.y - 0.72 : q0.y + 0.03, q0.z);
            mm.m.rotation.set(0, Math.atan2(q1.x - q0.x, q1.z - q0.z) + Math.PI / 2, 0);
          }
        },
      });
      roomTicks[roomTicks.length - 1].tick(0, 0);
    } else if (def.id === 'mood') {
      // READING ROOM: curved shelves that follow the Rotunda; each curve is a span
      const oak = L(0x6a4a2a);
      const shelfM = L(0xcfc4b0);
      // Sam's bookcase, two back to back in each unit; the shelf heights are the model's own
      const BW = 1.0;
      const BH = 2.0;
      const TIERS = [0.065, 0.19, 0.315, 0.44, 0.565, 0.69].map((t) => t * BH);
      [17.75, 18.95, 20.15].forEach((r) => {
        const aMin = Math.asin(1.25 / r);
        const aMax = Math.PI / 8 - Math.asin(0.6 / r);
        const step = (BW + 0.06) / r;
        [-1, 1].forEach((sd) => {
          for (let a = aMin + step / 2; a < aMax; a += step) {
            const ang2 = sd * a;
            const x = Math.sin(ang2) * r;
            const z = Math.cos(ang2) * r;
            const g = group(x, 0, z, ang2);
            const stand: THREE.Object3D[] = [box(BW, BH, 0.04, oak, 0, BH / 2, 0, 0, g)];
            [-1, 1].forEach((sx) => stand.push(box(0.05, BH, 0.44, oak, (sx * (BW - 0.05)) / 2, BH / 2, 0, 0, g)));
            const mine: Slot[] = [];
            containers.push(mine);
            TIERS.forEach((y) => {
              stand.push(box(BW - 0.1, 0.025, 0.44, shelfM, 0, y - 0.0125, 0, 0, g));
              [-1, 1].forEach((face) => {
                for (let c = 0; c < 4; c++) mine.push({ parent: g, x: -0.27 + c * 0.18, y: y + 0.005, z: face * 0.13, ry: face > 0 ? 0 : Math.PI });
              });
            });
            [-1, 1].forEach((face) => dress('bookcase', g, [BW, BH, 0.22], [0, 0, face * 0.11], face > 0 ? 0 : Math.PI, face > 0 ? stand : []));
            block(x, z, BW / 2 + 0.02, 0.23, ang2);
          }
        });
      });
      labelFn = (s, t) => labelOn(s.parent, t, 0, BH + 0.1, s.z > 0 ? 0.22 : -0.22, s.z > 0 ? 0 : Math.PI, 0.55);
      // a card catalogue against the back wall, a rolling ladder on the back curve
      box(0.9, 1.3, 0.5, L(0x8a6238), -4.6, 0.65, APOTHEM_OUT - 0.32);
      block(-4.6, APOTHEM_OUT - 0.32, 0.46, 0.26);
      const lad = box(0.45, 2.3, 0.05, L(0x9a7a4a), 2.6, 1.15, 18.5, 0.15);
      lad.rotation.x = -0.18;
      overflow.push([-4.6, 1.32, APOTHEM_OUT - 0.32]);
    } else if (def.id === 'big') {
      // OUTFITTER: gear stacks set at angles so the sides read as switchbacks; each stack a trail stop
      const crate = L(0x8a6a3a);
      const ropeM = L(0xc8a46a);
      [
        [-2.2, 20.5, 0.5],
        [-4.0, 21.3, -0.4],
        [2.2, 20.5, -0.5],
        [4.0, 21.3, 0.4],
        [-2.2, 17.8, 0.55],
        [-4.0, 18.6, -0.4],
        [2.2, 17.8, -0.55],
        [4.0, 18.6, 0.4],
      ].forEach(([x, z, ry]) => {
        const g = group(x, 0, z, ry);
        const mine: Slot[] = [];
        containers.push(mine);
        for (let t = 0; t < 4; t++) {
          const y = 0.3 + t * 0.42;
          box(1.4, 0.03, 0.62, L(0xb08a5a), 0, y, 0, 0, g);
          for (let c = 0; c <= 2; c++) box(0.03, 0.38, 0.6, crate, -0.7 + c * 0.7, y + 0.2, 0, 0, g);
          [-1, 1].forEach((face) => {
            box(1.4, 0.03, 0.03, ropeM, 0, y + 0.03, face * 0.31, 0, g);
            for (let c = 0; c < 6; c++) mine.push({ parent: g, x: -0.6 + c * 0.24, y: y + 0.015, z: face * 0.18, ry: face > 0 ? 0 : Math.PI });
          });
        }
        box(1.4, 0.18, 0.62, crate, 0, 0.09, 0, 0, g);
        block(x, z, 0.72, 0.33, ry);
        overflow.push([x, 1.98, z]);
      });
      // trail markers on stakes at each stack's end
      labelFn = (s, t) => {
        if (!(s.parent instanceof THREE.Group)) return;
        const g = s.parent;
        box(0.05, 1.1, 0.05, L(0x6b4a2a), 0.78, 0.55, 0, 0, g);
        labelOn(g, t, 0.82, 1.15, 0, Math.PI / 2, 0.5);
        labelOn(g, t, 0.74, 1.15, 0, -Math.PI / 2, 0.5);
      };
      // a tent pitched in the back corner, a gear wall on the other side
      // Sam's canvas tent, pitched along the partition in the corner
      const tx = halfAt(17.75) - 1.12;
      const tent = add(new THREE.ConeGeometry(0.9, 1.3, 4), L(0x5a6a3a), tx, 0.65, 18.6, Math.PI / 4);
      tent.scale.set(1.2, 1, 1.0);
      dress('tent', room, [1.88, 1.15, 1.64], [tx, 0, 18.6], 0, [tent], { uniform: true });
      block(tx, 18.6, 0.95, 0.82);
      for (let i = 0; i < 6; i++) box(0.18, 0.3, 0.12, L([0x2e6fa8, 0x6b8f3a, 0xd8a840][i % 3]), -(halfAt(18.0 + i * 0.25) - 0.12), 1.4 + (i % 2) * 0.4, 18.0 + i * 0.25, -Math.PI / 8);
    } else if (def.id === 'friends') {
      // PARTY: spinner racks that slowly turn, a booth in the back corner
      const rack = L(0x2a1e40);
      [
        [-2.2, 20.6],
        [2.2, 20.6],
        [-4.2, 21.3],
        [4.2, 21.3],
        [-2.3, 18.1],
        [2.3, 18.1],
        [-4.4, 18.3],
        [4.4, 18.3],
      ].forEach(([x, z], k) => {
        const base = group(x, 0, z, 0);
        const g = new THREE.Group();
        base.add(g);
        g.rotation.y = k * 0.7;
        spinners.push(g);
        add(new THREE.CylinderGeometry(0.42, 0.46, 0.1, 12), rack, 0, 0.05, 0, 0, base);
        box(0.14, 1.95, 0.14, rack, 0, 1.0, 0, 0, g);
        const mine: Slot[] = [];
        containers.push(mine);
        for (let row = 0; row < 5; row++)
          for (let c = 0; c < 2; c++)
            for (let face = 0; face < 4; face++) {
              const a = (face * Math.PI) / 2;
              const lx = -0.1 + c * 0.2;
              const lz = 0.18;
              mine.push({ parent: g, x: Math.cos(a) * lx + Math.sin(a) * lz, y: 0.3 + row * 0.33, z: -Math.sin(a) * lx + Math.cos(a) * lz, ry: a, moving: true });
            }
        for (let face = 0; face < 4; face++) {
          const a = (face * Math.PI) / 2;
          // a wire panel on each face, glowing edges top and bottom
          box(0.46, 1.72, 0.02, L(0x3a2a58), Math.sin(a) * 0.12, 1.07, Math.cos(a) * 0.12, a, g);
          [0.2, 1.95].forEach((y) => box(0.46, 0.025, 0.025, glow(face % 2 ? 0xff4fd8 : 0x4cc9f0), Math.sin(a) * 0.13, y, Math.cos(a) * 0.13, a, g));
        }
        block(x, z, 0.42, 0.42);
      });
      // the span's years on a crossed sign over the rack, held still while the rack turns under it
      labelFn = (s, t) => {
        const sgn = signTex([t], signStyle[0], signStyle[1], 96, 22, 11);
        const m = new THREE.MeshBasicMaterial({ map: sgn, fog: false, side: THREE.DoubleSide });
        const still = s.parent.parent ?? s.parent;
        add(planeGeo(0.5, 0.12), m, 0, 2.1, 0, 0, still);
        add(planeGeo(0.5, 0.12), m, 0, 2.1, 0, Math.PI / 2, still);
      };
      // the booth, curved round a little table, in the back-left corner
      const bx = -(halfAt(18.6) - 1.3);
      for (let i = 0; i < 5; i++) {
        const a = -0.2 + i * 0.55;
        box(0.62, 0.45, 0.55, L(0xd63384), bx + Math.cos(a) * 0.95, 0.22, 18.6 + Math.sin(a) * 0.6 - 0.1, -a);
      }
      add(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 14), L(0x222228), bx, 0.72, 18.5);
      block(bx, 18.6, 1.1, 0.75);
      overflow.push([bx, 0.75, 18.5]);
      // Sam's mirror ball over the crossing, turning slowly
      const ball = add(new THREE.IcosahedronGeometry(0.28, 1), glow(0xe8e8f4), 0, WEDGE_H - 0.6, 16.1);
      spinners.push(ball);
      dress('discoball', room, [0.6, 1.05, 0.6], [0, WEDGE_H - 1.05, 16.1], 0, [ball], { uniform: true, tint: 0xffffff, onModel: (m) => spinners.push(m) });
    } else {
      // GARAGE SALE: folding tables in loose rows, boxes marked ALL $5, a clothes rail of games in sleeves
      const tables: Array<[number, number, number]> = [
        [-2.4, 20.6, 0.08],
        [2.4, 20.6, -0.08],
        [-2.5, 18.0, -0.1],
        [2.5, 18.0, 0.1],
        [-4.7, 18.5, 0.25],
        [4.7, 18.5, -0.25],
      ];
      tables.forEach(([x, z, ry]) => {
        const g = group(x, 0, z, ry);
        const stand = [box(1.6, 0.04, 0.72, L(0xe8e2d0), 0, 0.74, 0, 0, g)];
        [-0.7, 0.7].forEach((dx) => stand.push(box(0.04, 0.74, 0.62, L(0x8a8478), dx, 0.37, 0, 0, g)));
        dress('foldingtable', g, [1.6, 0.76, 0.72], [0, 0, 0], 0, stand);
        block(x, z, 0.82, 0.38, ry);
        const mine: Slot[] = [];
        for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) mine.push({ parent: g, x: -0.62 + c * 0.25, y: 0.76, z: -0.16 + r * 0.32, ry: 0, flat: true });
        containers.push(mine);
      });
      // a hand-lettered card folded on the table's aisle end, facing both ways down the room
      labelFn = (s, t) => {
        const card = new THREE.MeshBasicMaterial({ map: signTex([t], '#efe3c0', '#c0392b', 96, 28, 13), fog: false, side: THREE.DoubleSide });
        const end = s.parent.position.x < 0 ? 0.62 : -0.62;
        [-1, 1].forEach((sz) => {
          const m = add(planeGeo(0.34, 0.12), card, end, 0.83, sz * 0.025, sz > 0 ? 0 : Math.PI, s.parent);
          m.rotation.x = sz * -0.22;
        });
      };
      // cardboard boxes on the floor: ALL $5
      [
        [-4.6, 20.3],
        [4.6, 20.3],
        [-1.6, 18.9],
        [1.6, 18.9],
      ].forEach(([x, z], k) => {
        box(0.6, 0.36, 0.45, L(0xc89a62), x, 0.18, z, k * 0.3);
        add(planeGeo(0.36, 0.14), new THREE.MeshBasicMaterial({ map: signTex(['ALL $5'], '#c89a62', '#1b1b1b', 64, 24, 12), fog: false }), x, 0.24, z - 0.23, Math.PI + k * 0.3);
        block(x, z, 0.32, 0.25, k * 0.3);
        overflow.push([x, 0.2, z]);
      });
      // a clothes rail along the wall, games hanging in sleeves
      const rz = 17.9;
      const rx = halfAt(rz) - 0.5;
      const rail = group(-rx, 0, rz, -Math.PI / 8);
      box(0.03, 0.03, 1.6, L(0x9a9ea2), 0, 1.55, 0, 0, rail);
      [-0.78, 0.78].forEach((dz) => box(0.03, 1.55, 0.03, L(0x9a9ea2), 0, 0.78, dz, 0, rail));
      const railSlots: Slot[] = [];
      for (let c = 0; c < 7; c++) railSlots.push({ parent: rail, x: 0.03, y: 1.2, z: -0.66 + c * 0.22, ry: Math.PI / 2 });
      containers.push(railSlots);
      block(-rx, rz, 0.15, 0.8, -Math.PI / 8);
      for (let i = 0; i < 9; i++) {
        const fl = add(sharedFlagGeo, glow(i % 2 ? 0xe02020 : 0xffe14d), -3.2 + i * 0.8, 4.4, 15.6);
        fl.rotation.x = Math.PI;
      }
    }
    if (containers.length) fillContainers(containers, labelFn, overflow);
    else if (slots.length) fillSlots(slots, labelFn, overflow);
    void signStyle;
    if (!items.length) {
      const pt = signTex(['NOTHING WAITING HERE.', 'NICE.'], '#16171f', '#ffd866', 192, 40, 13);
      add(planeGeo(1.9, 0.4), new THREE.MeshBasicMaterial({ map: pt, fog: false }), 0, 2.2, 15.2, Math.PI);
    }

    // ---- the Stacks' lights: lamps over the aisles with pools of light under them
    [
      [-2.4, 17.6],
      [2.4, 17.6],
      [0, 15.4],
      [-2.4, 20.6],
      [2.4, 20.6],
      [-4.2, 20.6],
      [4.2, 20.6],
    ].forEach(([x, z]) => {
      if (def.id === 'tried') box(1.2, 0.06, 0.22, glow(0xf0fff4), x, WEDGE_H - 0.04, z, Math.atan2(x, z));
      else if (def.id === 'big') {
        box(0.18, 0.26, 0.18, glow(0xffd27a), x, WEDGE_H - 1.1, z);
        box(0.012, 0.9, 0.012, L(0x222222), x, WEDGE_H - 0.5, z);
      } else if (def.id === 'friends') box(0.3, 0.06, 0.3, glow(lightHex), x, WEDGE_H - 0.05, z);
      else {
        box(0.42, 0.1, 0.42, glow(lightHex), x, WEDGE_H - 0.55, z);
        box(0.012, 0.5, 0.012, L(0x222222), x, WEDGE_H - 0.25, z);
      }
      pool(x, z, 1.5, lightHex, def.id === 'tried' ? 0.25 : 0.5);
    });
    if (def.id === 'friends')
      [-1, 1].forEach((sd) => {
        for (let i = 0; i < 16; i++) {
          const z = APOTHEM_IN + 0.5 + i * 0.45;
          box(0.07, 0.07, 0.07, glow(PALETTE_HEX[i % PALETTE_HEX.length]), sd * (halfAt(z) - 0.15), WEDGE_H - 0.4 - Math.sin(i) * 0.15, z);
        }
      });

    // ---- the Stacks' motif props, off the walkways
    if (def.id === 'big') {
      // trail signpost at the corner of the crossing, trailhead posts at the door
      const sx = -1.25;
      const sz = 14.9;
      box(0.1, 2.0, 0.1, L(0x6b4a2a), sx, 1.0, sz);
      block(sx, sz, 0.08, 0.08);
      // trail words only (the side doors already name the rooms): one board points on to the door, one back
      const arrow = (txt: string, y: number, ry: number) => {
        const m = new THREE.MeshBasicMaterial({ map: signTex([txt], '#7a5a32', '#fff3d0', 96, 20, 11), fog: false });
        const b = box(0.5, 0.12, 0.03, [L(0x7a5a32), L(0x7a5a32), L(0x7a5a32), L(0x7a5a32), m, m], sx, y, sz, ry);
        b.translateX(0.24);
      };
      arrow('TRAILHEAD', 1.7, -Math.PI / 2);
      arrow('BASE CAMP', 1.5, Math.PI / 2);
      [-1, 1].forEach((sd) => {
        box(0.1, 0.9, 0.1, L(0x7a5a32), sd * 1.35, 0.45, SHOP_Z + 0.45);
        box(0.04, 0.04, 0.7, L(0xc8a46a), sd * 1.35, 0.82, SHOP_Z + 0.75);
        block(sd * 1.35, SHOP_Z + 0.45, 0.08, 0.08);
      });
    }

    // ---- the shop front: a wall across the room just inside the grand door, the room's own door in it.
    // Its Rotunda side is the shop's face (in the room's sign colour), seen through the open grand door.
    const wHalf = halfAt(SHOP_Z);
    const [OPEN_W, OPEN_H] = DOOR_SIZE[def.id];
    const sideW = wHalf - OPEN_W / 2;
    const shopHex = new THREE.Color(signStyle[0]).getHex();
    const wallM = L(M.wall);
    // the mail room's face is its own blue, so the letter door sits on it plain
    const shopM = L(def.id === 'free' ? M.wall : shopHex);
    // the front wall stays the room's plain paint (the mail room's stamps are on the side walls only, Sam)
    const partFace = [wallM, wallM, wallM, wallM, wallM, shopM];
    [-1, 1].forEach((sd) => {
      box(sideW, WEDGE_H, 0.24, partFace, sd * (OPEN_W / 2 + sideW / 2), WEDGE_H / 2, SHOP_Z);
      block(sd * (OPEN_W / 2 + sideW / 2), SHOP_Z, sideW / 2, 0.14);
    });
    box(OPEN_W, WEDGE_H - OPEN_H, 0.24, partFace, 0, OPEN_H + (WEDGE_H - OPEN_H) / 2, SHOP_Z);
    // ---- the arch over the room's door, seen from the Rotunda through the grand doorway: each room fills it with
    // its own art (Sam picked B): the laundromat a giant porthole full of suds, the mail room a giant stamp; the
    // rooms still to come their colours and their banner's emblem for now
    {
      const w = GRAND_DOOR_HALF + 0.22;
      const yb = def.id === 'tried' ? 2.66 : def.id === 'free' ? OPEN_H + 0.2 : Math.min(ARCH_SPRING, OPEN_H + 0.95);
      const top = (u: number) => archTop(u) + 0.12;
      const yt = top(0);
      const sh = new THREE.Shape();
      sh.moveTo(-w, yb);
      sh.lineTo(-w, ARCH_SPRING);
      for (let k = 0; k <= 40; k++) {
        const u = (k / 40) * 2 - 1;
        sh.lineTo(u * w, Math.max(yb, top(u)));
      }
      sh.lineTo(w, yb);
      sh.closePath();
      const CW = 256;
      const CH = Math.round((CW * (yt - yb)) / (2 * w));
      const cx = (x: number) => ((x + w) / (2 * w)) * CW;
      const cy = (y: number) => CH - ((y - yb) / (yt - yb)) * CH;
      /** The arch's outline in canvas pixels, inset by `m` metres. */
      const archPath = (g: CanvasRenderingContext2D, m: number) => {
        g.beginPath();
        g.moveTo(cx(-w + m), cy(yb));
        g.lineTo(cx(-w + m), cy(Math.max(yb, ARCH_SPRING - m)));
        for (let k = 0; k <= 40; k++) {
          const u = (k / 40) * 2 - 1;
          g.lineTo(cx(u * (w - m)), cy(Math.max(yb, top(u) - m)));
        }
        g.lineTo(cx(w - m), cy(yb));
        g.closePath();
      };
      const art = canvasTexture(CW, CH, (g, cw, ch) => {
        if (def.id === 'free') {
          // a giant stamp cut to the arch: white paper, perforated edge, a pastel picture of the mail worm
          px(g, '#' + new THREE.Color(M.wall).getHexString(), 0, 0, cw, ch);
          g.fillStyle = '#ffffff';
          archPath(g, 0.06);
          g.fill();
          // the perforations: holes round the paper's edge
          g.fillStyle = '#' + new THREE.Color(M.wall).getHexString();
          for (let k = 0; k <= 30; k++) {
            const u = (k / 30) * 2 - 1;
            g.beginPath();
            g.arc(cx(u * (w - 0.06)), cy(Math.max(yb, top(u) - 0.06)), 4, 0, Math.PI * 2);
            g.fill();
          }
          for (let y = yb + 0.05; y < ARCH_SPRING; y += 0.1)
            [-1, 1].forEach((sd) => {
              g.beginPath();
              g.arc(cx(sd * (w - 0.06)), cy(y), 4, 0, Math.PI * 2);
              g.fill();
            });
          // the picture: the mail worm off the mail room's own stamp sheet, drawn big, with its value
          const worm = WORM_STAMP();
          g.fillStyle = worm.bg;
          archPath(g, 0.2);
          g.fill();
          const sz = ch * 0.72;
          worm.draw(g, cw / 2 - sz / 2, cy(yt - 0.2) + 2, sz, sz);
          g.fillStyle = '#1f3f8a';
          g.font = 'bold 22px monospace';
          g.textAlign = 'right';
          g.textBaseline = 'alphabetic';
          g.fillText(worm.value, cx(w - 0.32), cy(yb + 0.12));
        } else if (def.id === 'tried') {
          // a giant porthole full of suds: a chrome ring, the glass, a tumbling sock, bubbles drifting out
          px(g, '#' + new THREE.Color(M.wall).getHexString(), 0, 0, cw, ch);
          const px0 = cw / 2;
          const py0 = cy(yb + (yt - yb) * 0.5);
          const r = Math.min(cw * 0.36, ch * 0.44);
          g.fillStyle = '#d8dde0';
          g.beginPath();
          g.arc(px0, py0, r, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = '#9aa4aa';
          g.beginPath();
          g.arc(px0, py0, r * 0.86, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = '#8fd8e8';
          g.beginPath();
          g.arc(px0, py0, r * 0.78, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = 'rgba(255,255,255,0.85)';
          for (let i = 0; i < 26; i++) {
            const a = rnd() * Math.PI * 2;
            const d = rnd() * r * 0.7;
            g.beginPath();
            g.arc(px0 + Math.cos(a) * d, py0 + Math.sin(a) * d * 0.9 + r * 0.25, 3 + rnd() * 7, 0, Math.PI * 2);
            g.fill();
          }
          // the sock
          g.fillStyle = '#ff7ac8';
          g.save();
          g.translate(px0 - r * 0.15, py0 - r * 0.1);
          g.rotate(-0.6);
          g.fillRect(-6, -r * 0.35, 12, r * 0.45);
          g.fillRect(-6, 0, r * 0.3, 12);
          g.restore();
          g.fillStyle = 'rgba(255,255,255,0.45)';
          g.beginPath();
          g.ellipse(px0 - r * 0.35, py0 - r * 0.35, r * 0.18, r * 0.08, -0.7, 0, Math.PI * 2);
          g.fill();
          // bubbles drifting out round it
          g.strokeStyle = 'rgba(255,255,255,0.9)';
          g.lineWidth = 2;
          for (let i = 0; i < 14; i++) {
            const bx = rnd() * cw;
            const by = rnd() * ch;
            if (Math.hypot(bx - px0, by - py0) < r + 6) continue;
            g.beginPath();
            g.arc(bx, by, 4 + rnd() * 8, 0, Math.PI * 2);
            g.stroke();
          }
        } else {
          // the rooms still to come: their colours, a gold rule round the arch, their banner's emblem
          const emblem: Record<string, string> = { mood: '☾', big: '★', friends: '♥', bin: '%' };
          px(g, signStyle[0], 0, 0, cw, ch);
          g.strokeStyle = '#d9a73e';
          g.lineWidth = 4;
          archPath(g, 0.1);
          g.stroke();
          g.fillStyle = signStyle[1];
          g.font = `bold ${Math.round(ch * 0.5)}px serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(emblem[def.id] ?? '✦', cw / 2, cy(yb + (yt - yb) * 0.45));
        }
      });
      art.repeat.set(1 / (2 * w), 1 / (yt - yb));
      art.offset.set(0.5, -yb / (yt - yb));
      // faces the Rotunda, just proud of the shop front
      add(new THREE.ShapeGeometry(sh, 4), new THREE.MeshBasicMaterial({ map: art, fog: false }), 0, 0, SHOP_Z - 0.13, Math.PI);
    }
    // and on the room's side, the way back
    const backTex = signTex(['BACK TO THE ROTUNDA'], signStyle[0], signStyle[1], 192, 24, 13);
    add(planeGeo(1.6, 0.2), new THREE.MeshBasicMaterial({ map: backTex, fog: false }), 0, OPEN_H + 0.38, SHOP_Z + 0.13, 0);
    // the room's own door (Sam: the Rotunda keeps its uniform grand doors). It opens a beat after the
    // grand door, its own way, with its own sound; click it from either side too.
    if (def.id === 'tried') {
      // Meow Wolf, laundromat: a round hole in the shop front and the drum of a washer you walk through,
      // turning slowly round you, its glass door swung open where you step out into the room
      const R = 1.2;
      const CY = 1.28;
      const LEN = 1.0;
      const plate = new THREE.Shape();
      plate.moveTo(-OPEN_W / 2, 0);
      plate.lineTo(OPEN_W / 2, 0);
      plate.lineTo(OPEN_W / 2, OPEN_H);
      plate.lineTo(-OPEN_W / 2, OPEN_H);
      plate.closePath();
      const hole = new THREE.Path();
      hole.absarc(0, CY, R, 0, Math.PI * 2, true);
      plate.holes.push(hole);
      add(new THREE.ShapeGeometry(plate, 40), L(shopHex, { side: THREE.DoubleSide }), 0, 0, SHOP_Z);
      const chrome = L(0xd8dde0);
      [-0.13, 0.13].forEach((dz) => add(new THREE.TorusGeometry(R + 0.04, 0.09, 10, 48), chrome, 0, CY, SHOP_Z + dz));
      const perf = canvasTexture(32, 32, (g, w, h) => {
        px(g, '#b8c0c4', 0, 0, w, h);
        g.fillStyle = '#5a6268';
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) g.fillRect(3 + i * 8, 3 + j * 8, 3, 3);
      });
      perf.wrapS = perf.wrapT = THREE.RepeatWrapping;
      perf.repeat.set(10, 3);
      const drumT = new THREE.Group();
      drumT.position.set(0, CY, SHOP_Z + 0.12 + LEN / 2);
      drumT.rotation.x = Math.PI / 2;
      room.add(drumT);
      const inner = new THREE.Mesh(new THREE.CylinderGeometry(R, R, LEN, 32, 1, true), L(0xffffff, { map: perf, side: THREE.BackSide }));
      drumT.add(inner);
      // the paddles inside the drum turn with it
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const paddle = new THREE.Mesh(boxGeo(0.16, LEN * 0.9, 0.18), L(0xc8d0d4));
        paddle.position.set(Math.cos(a) * (R - 0.08), 0, Math.sin(a) * (R - 0.08));
        paddle.rotation.y = -a;
        inner.add(paddle);
      }
      drumT.add(new THREE.Mesh(new THREE.CylinderGeometry(R + 0.06, R + 0.06, LEN, 32, 1, true), L(0xf2f2ee)));
      add(new THREE.TorusGeometry(R + 0.03, 0.1, 10, 48), chrome, 0, CY, SHOP_Z + 0.12 + LEN);
      // its door, glass in a chrome ring, swung wide open against the drum
      const hinge = group(-(R + 0.05), CY, SHOP_Z + 0.12 + LEN, -2.0);
      add(new THREE.TorusGeometry(R * 0.92, 0.12, 10, 40), chrome, R * 0.92, 0, 0.06, 0, hinge);
      add(new THREE.CircleGeometry(R * 0.92, 40), new THREE.MeshLambertMaterial({ color: 0xbfe0f0, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }), R * 0.92, 0, 0.06, 0, hinge);
      // the drum comes out through the front of a big washer cabinet, washers stacked either side of it
      // along the shop front, so the way in is one machine in a wall of machines
      const CW = 2 * R + 0.8;
      const CH = CY + R + 0.95;
      const FRONT = SHOP_Z + 0.12 + LEN;
      const cab = new THREE.Shape();
      cab.moveTo(-CW / 2, 0);
      cab.lineTo(CW / 2, 0);
      cab.lineTo(CW / 2, CH);
      cab.lineTo(-CW / 2, CH);
      cab.closePath();
      const cabHole = new THREE.Path();
      cabHole.absarc(0, CY, R, 0, Math.PI * 2, true);
      cab.holes.push(cabHole);
      const cabM = L(0xf2f2ee);
      add(new THREE.ShapeGeometry(cab, 40), cabM, 0, 0, FRONT);
      [-1, 1].forEach((sd) => box(0.06, CH, LEN, cabM, sd * (CW / 2 - 0.03), CH / 2, SHOP_Z + 0.12 + LEN / 2));
      box(CW, 0.06, LEN, cabM, 0, CH - 0.03, SHOP_Z + 0.12 + LEN / 2);
      box(CW - 0.2, 0.42, 0.08, L(0x8a9094), 0, CH - 0.32, FRONT + 0.04);
      add(planeGeo(0.9, 0.22), new THREE.MeshBasicMaterial({ map: signTex(['DOOR OPEN'], '#101418', '#46ff8a', 96, 22, 13), fog: false }), -0.45, CH - 0.32, FRONT + 0.085);
      [0.5, 0.95].forEach((x) => {
        const knob = add(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 14), L(0x2a2d30), x, CH - 0.32, FRONT + 0.1);
        knob.rotation.x = Math.PI / 2;
      });
      [-1, 1].forEach((sd) => block(sd * (CW / 2), SHOP_Z + 0.12 + LEN / 2, 0.08, LEN / 2));
      for (let x = CW / 2 + 0.38; x < halfAt(SHOP_Z + 0.5) - 0.45; x += 0.72)
        [-1, 1].forEach((sd) => {
          const g = group(sd * x, 0, SHOP_Z + 0.12 + 0.32, 0);
          const stand = [box(0.68, 1.66, 0.62, L(0xf2f2ee), 0, 0.83, 0, 0, g)];
          dress('washerdryer', g, [0.68, 1.66, 0.62], [0, 0, 0], 0, stand);
          block(sd * x, SHOP_Z + 0.44, 0.36, 0.33);
        });
      roomTicks.push({ room, tick: (_dt, t) => (inner.rotation.y = t * 0.45) });
    } else if (def.id === 'free') {
      // Meow Wolf, mail room: the shop front is a giant letterbox and its flap is a letter (Sam: make the door
      // look like a letter). Addressed and stamped on the Rotunda side, sealed on the room side; it lifts as you
      // come up to it and you walk in through the slot like a letter. Navy jambs, nothing else round it (Sam: less busy).
      const brass = L(0x1f3f8a);
      const T = 0.16;
      box(OPEN_W + 2 * T, T, 0.34, brass, 0, OPEN_H + T / 2, SHOP_Z);
      box(OPEN_W + 2 * T, 0.06, 0.34, brass, 0, 0.03, SHOP_Z);
      [-1, 1].forEach((sd) => box(T, OPEN_H + T, 0.34, brass, sd * (OPEN_W / 2 + T / 2), (OPEN_H + T) / 2, SHOP_Z));
      const flapPivot = group(0, OPEN_H, SHOP_Z + 0.16, 0);
      {
        const paper = L(0xfbf6ea);
        const front = envelopeFrontTex(def.name.toUpperCase(), roman(ri + 1));
        box(OPEN_W - 0.04, OPEN_H - 0.04, 0.05, [paper, paper, paper, paper, L(0xffffff, { map: envelopeBackTex() }), L(0xffffff, { map: front })], 0, -(OPEN_H - 0.04) / 2, 0, 0, flapPivot);
      }
      let flapT = 0;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      roomTicks.push({
        room,
        tick: (dt, t) => {
          const dz = playerZ - CZ;
          const lx = playerX * ca - dz * sa;
          const lz = playerX * sa + dz * ca;
          const near = Math.hypot(lx, lz - SHOP_Z) < 2.8 && Math.abs(lx) < 2.4 ? 1 : 0;
          flapT += (near - flapT) * Math.min(1, dt * (near ? 3.5 : 1.8));
          // it folds right up against the wall over the slot, out of your way
          flapPivot.rotation.x = -flapT * 2.95 - Math.sin(t * 2.2) * 0.04 * (1 - flapT);
        },
      });
    } else {
      const group = new THREE.Group();
      group.position.set(0, 0, SHOP_Z);
      room.add(group);
      const SP = OPEN_H;
      const W2 = OPEN_W / 2;
      const gAdd = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent: THREE.Object3D = group, ry = 0) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.rotation.y = ry;
        parent.add(m);
        return m;
      };
      const gBox = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent: THREE.Object3D = group) => gAdd(boxGeo(w, h, d), mat, x, y, z, parent);
      const bright = (hex: number) => new THREE.MeshBasicMaterial({ color: fc(hex, f * 0.4), fog: false });
      // the door's own sign, right over the door on the Stacks side (the gold plate is above it)
      const word = (lines: string[], bg: string, fg: string, w: number, h: number, size = 20) => {
        const tex = canvasTexture(256, Math.round((256 * h) / w), (g, cw, ch) => {
          if (bg === 'clear') g.clearRect(0, 0, cw, ch);
          else px(g, bg, 0, 0, cw, ch);
          g.fillStyle = fg;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.font = `bold ${size}px monospace`;
          lines.forEach((l, i) => g.fillText(l, cw / 2, ch / 2 + (i - (lines.length - 1) / 2) * (size + 3)));
        });
        return gAdd(planeGeo(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: bg === 'clear', fog: false }), 0, SP + 0.1 + h / 2, -0.135, group, Math.PI);
      };
      const pivot = (sd: -1 | 1) => {
        const p = new THREE.Group();
        p.position.set(sd * W2, 0, 0);
        group.add(p);
        return p;
      };
      let left: THREE.Group = pivot(-1);
      let right: THREE.Group | null = pivot(1);
      let apply: ((e: number) => void) | undefined;
      let sound = () => sfx.knock();
      const leafW = W2 + 0.012; // the leaves overlap a hair at the seam, so a click dead centre lands
      if (def.id === 'mood') {
        // library doors: dark oak, leaded glass up top, brass push plates
        word(['QUIET, PLEASE'], '#2a1f12', '#e8d4a0', 1.5, 0.24, 22);
        [left, right].forEach((p, i) => {
          const dx = i === 0 ? leafW / 2 : -leafW / 2;
          gBox(leafW, SP - 0.02, 0.12, L(0x5a3a22), dx, SP / 2, 0, p);
          const pane = (leafW - 0.24) / 3;
          for (let a = 0; a < 3; a++)
            for (let b = 0; b < 3; b++)
              gBox(pane - 0.03, pane - 0.03, 0.02, new THREE.MeshBasicMaterial({ color: (a + b) % 2 ? lightHex : 0xd8b050, transparent: true, opacity: 0.7, fog: false }), dx + (a - 1) * pane, SP - 0.22 - pane / 2 - b * pane, -0.065, p);
          gBox(0.1, 0.45, 0.02, bright(0xd8b050), dx + (i === 0 ? 1 : -1) * (leafW / 2 - 0.14), 1.1, -0.07, p);
        });
        sound = () => {
          sfx.whirr();
          window.setTimeout(() => sfx.knock(), 700);
        };
      } else if (def.id === 'friends') {
        // a padded club door, one leaf, neon down its edge, a round window
        word(['PARTY'], 'clear', '#ff4fd8', 1.4, 0.36, 40);
        right = null;
        const lw = W2 * 2 - 0.02;
        gBox(lw, SP - 0.02, 0.14, L(0x3a1e4a), lw / 2, SP / 2, 0, left);
        const cols = Math.max(2, Math.round((lw - 0.3) / 0.3) + 1);
        for (let a = 0; a < cols; a++) for (let b = 0; b < 6; b++) gBox(0.05, 0.05, 0.02, L(0x24122e), 0.15 + (a * (lw - 0.3)) / (cols - 1), 0.3 + b * 0.34, -0.08, left);
        gBox(0.04, SP - 0.1, 0.04, bright(0xff4fd8), lw - 0.03, SP / 2, -0.07, left);
        gBox(lw, 0.04, 0.04, bright(0x4cc9f0), lw / 2, SP - 0.05, -0.07, left);
        gAdd(new THREE.CircleGeometry(0.16, 20), bright(0x4cc9f0), lw / 2, 1.6, -0.08, left, Math.PI);
        sound = () => [0, 0.28, 0.56, 0.84].forEach((at) => window.setTimeout(() => sfx.thump(), at * 1000));
      } else if (def.id === 'big') {
        // a barn door on a rail, rolling aside on the room's side
        word(['TRAILHEAD ->'], '#7a5a32', '#fff3d0', 1.5, 0.28, 22);
        gBox(W2 * 4.4, 0.08, 0.08, L(0x2a2a2a), W2 * 1.2, SP + 0.12, 0.24);
        right = null;
        const slab = new THREE.Group();
        group.add(slab);
        gBox(W2 * 2 + 0.1, SP, 0.08, L(0x9a6a3a), 0, SP / 2, 0.18, slab);
        const planks = Math.floor((W2 * 2) / 0.26);
        for (let i = 0; i < planks; i++) gBox(0.02, SP, 0.09, L(0x6a4a2a), -W2 + 0.13 + i * 0.26, SP / 2, 0.18, slab);
        [-1, 1].forEach((sd) => {
          const brace = gBox(0.14, Math.hypot(W2 * 2, SP) - 0.25, 0.1, L(0x6a4a2a), 0, SP / 2, 0.15, slab);
          brace.rotation.z = sd * Math.atan2(W2 * 2, SP);
        });
        [-0.9, 0.9].forEach((x) => gAdd(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 10), L(0x333333), x, SP + 0.08, 0.24, slab).rotateX(Math.PI / 2));
        left = slab;
        apply = (e) => (slab.position.x = e * (W2 * 2 + 0.2));
        sound = () => {
          sfx.rumble();
          window.setTimeout(() => sfx.knock(), 1100);
        };
      } else {
        // a roller shutter (mail room) or a roll-up garage door (garage sale): rolls up into its coil
        const garage = def.id === 'bin';
        if (garage) word(['YARD SALE'], '#f5e6c8', '#c0392b', 1.3, 0.34, 30).rotation.z = -0.06;
        else word(['CLAIMS  -  WINDOW 3'], '#2a4a5a', '#eef4f8', 1.9, 0.28, 20);
        const coil = gAdd(new THREE.CylinderGeometry(0.15, 0.15, W2 * 2, 12), L(garage ? 0xd8d0bc : 0x9aa0a4), 0, SP - 0.12, -0.16);
        coil.rotation.z = Math.PI / 2;
        right = null;
        const roll = new THREE.Group();
        roll.position.y = SP - 0.12;
        group.add(roll);
        const step = garage ? 0.5 : 0.11;
        for (let y = 0; y < SP - 0.1; y += step) {
          gBox(W2 * 2 - 0.02, step - 0.015, 0.05, L(garage ? 0xe8e2d0 : 0xb4b2a9), 0, -y - step / 2, -0.04, roll);
          if (garage) gBox(W2 * 2 - 0.1, 0.02, 0.06, L(0xb4b2a9), 0, -y - step + 0.01, -0.04, roll);
        }
        gBox(0.4, 0.05, 0.08, L(0x5f5e5a), 0, -(SP - 0.2), -0.07, roll);
        left = roll;
        apply = (e) => roll.scale.set(1, Math.max(0.04, 1 - e * 0.96), 1);
        sound = () => (garage ? sfx.garage() : sfx.shutter());
      }
      if (!apply) {
        // swing doors open into the room
        const swing = def.id === 'friends' ? 1.5 : 1.42;
        const l = left;
        const r = right;
        apply = (e) => {
          l.rotation.y = -e * swing;
          if (r) r.rotation.y = e * swing;
        };
      }
      const door = { yi: 100 + ri, left, right, t: 0, target: 0, apply };
      grandDoors.push(door);
      const set = (to: number) => {
        if (door.target === to) return;
        door.target = to;
        sound();
      };
      partitionDoors.push({ ri, half: W2, door, open: () => set(1), close: () => set(0) });
      heroToys.push({
        obj: group,
        hit: { kind: 'note', label: `${def.name}: the door`, lines: [] },
        act: () => set(door.target ? 0 : 1),
      });
    }

    // ---- the room
    const B = (x: number, z: number) => [x, z] as const;
    const sceneLight = (x: number, z: number, hex = lightHex, r = 2.4) => pool(x, z, r, hex, 0.45);
    const pile = (x: number, z: number, from: StoreItem[], n: number, ry = 0) => {
      from.slice(0, n).forEach((it, i) => {
        const m = gameBox(it, x, 0, z, ry + (rnd() - 0.5) * 0.5);
        m.rotation.x = -Math.PI / 2;
        m.position.y = 0.025 + i * 0.045;
      });
    };
    const couch = (x: number, z: number, hex: number, w = 2.6) => {
      box(w, 0.45, 0.9, L(hex), x, 0.22, z);
      box(w, 0.6, 0.2, L(hex), x, 0.6, z - 0.4);
      [-1, 1].forEach((sd) => box(0.2, 0.6, 0.9, L(hex), x + sd * (w / 2), 0.35, z));
      block(x, z, w / 2 + 0.1, 0.5);
    };
    const screen = (x: number, y: number, z: number, w: number, h: number, tex: THREE.Texture) => {
      box(w + 0.1, h + 0.1, 0.08, L(0x111111), x, y, z);
      add(planeGeo(w, h), new THREE.MeshBasicMaterial({ map: tex, fog: false }), x, y, z - 0.045, Math.PI);
      pool(x, z - 1.2, 1.6, 0x9fd8ff, 0.35);
    };
    const wallSign = (lines: string[], bg: string, fg: string, w: number, h: number, y: number) =>
      add(planeGeo(w, h), new THREE.MeshBasicMaterial({ map: signTex(lines, bg, fg, 256, Math.round((256 * h) / w), 18), fog: false }), 0, y, APOTHEM_OUT - 0.05, Math.PI);
    let ped = B(2.8, 22.6);
    switch (def.id) {
      case 'tried': {
        // the back of the laundromat is the Spin Cycle's drum; warm light, and the pedestal out front
        sceneLight(-3.6, 22.0, 0xffb86b, 2.2);
        sceneLight(0, 21.6, 0xe8fff8, 2.6);
        ped = B(0, 21.0);
        break;
      }
      case 'bin': {
        [B(-2.6, 22.2), B(2.6, 22.2), B(-1.3, 25.1), B(1.6, 25.3)].forEach(([x, z], k) => {
          box(1.6, 0.8, 1.0, L(0xb0b6bc, { wireframe: true }), x, 0.4, z);
          box(1.6, 0.02, 1.0, L(0x777777), x, 0.05, z);
          block(x, z, 0.82, 0.52);
          items.slice(k * 12, k * 12 + 12).forEach((it, i) => {
            const m = gameBox(it, x + (rnd() - 0.5) * 1.3, 0.45 + rnd() * 0.25, z + (rnd() - 0.5) * 0.7, rnd() * 3);
            m.rotation.z = (rnd() - 0.5) * 1.2;
            void i;
          });
        });
        wallSign(['EVERYTHING UNDER $10'], '#ffe14d', '#c01818', 3.2, 0.6, 3.6);
        box(3, 0.06, 0.3, glow(0xf0fff4), 0, WEDGE_H - 0.04, 23.5);
        sceneLight(0, 23.5, 0xf0fff4, 3.2);
        ped = B(0, 23.6);
        break;
      }
      case 'free': {
        // the back wall is P.O. boxes all the way across (Sam: no lockers, no signs on it); RETURN TO SENDER is a
        // neon in front of them (built with the machine)
        sceneLight(0, 24.0, 0xfff1c4, 2.8);
        ped = B(0, 20.3);
        break;
      }
      case 'friends': {
        couch(0, 24.2, 0x3a6ea5, 3.4);
        screen(
          0,
          1.5,
          26.95,
          1.9,
          1.05,
          canvasTexture(64, 36, (g, w, h) => {
            px(g, '#101020', 0, 0, w, h);
            ['#3cff8a', '#222233', '#222233', '#222233'].forEach((c, i) => px(g, c, (i % 2) * 33 + 1, Math.floor(i / 2) * 18 + 1, 30, 16));
            g.fillStyle = '#9aa0b0';
            g.font = '6px monospace';
            ['', 'PRESS START', 'PRESS START', 'PRESS START'].forEach((t, i) => g.fillText(t, (i % 2) * 33 + 3, Math.floor(i / 2) * 18 + 11));
          }),
        );
        box(1.8, 0.6, 0.5, L(0x222228), 0, 0.3, 26.7);
        block(0, 26.7, 0.9, 0.25);
        [-1.2, -0.4, 0.4, 1.2].forEach((x, i) => box(0.18, 0.05, 0.1, L([0x222222, 0xffffff, 0xd63031, 0x0984e3][i]), x, 0.5, 23.95));
        box(1.4, 0.4, 0.7, L(0x3a2a22), 0, 0.2, 22.8);
        block(0, 22.8, 0.7, 0.35);
        box(0.5, 0.05, 0.5, L(0xd9a066), -0.3, 0.43, 22.8, 0.2);
        box(0.14, 0.02, 0.26, glow(0x9fd8ff), 0.45, 0.42, 22.7, 0.3);
        add(planeGeo(0.8, 0.16), new THREE.MeshBasicMaterial({ map: signTex(['anyone on tonight?'], '#0b1b2b', '#cfe8ff', 128, 24, 11), fog: false }), 0.45, 1.05, 22.6, Math.PI);
        pile(2.0, 23.4, items.slice(1), 6, 0.2);
        sceneLight(0, 24.5, 0xff9fe0, 3.0);
        ped = B(-3.0, 22.0);
        break;
      }
      case 'mood': {
        for (let i = 0; i < 6; i++) {
          const x = -2.5 + i * 1.0;
          box(0.6, 0.45, 0.55, L(0x2f6f8f), x, 0.25, 21.4);
          box(0.6, 0.55, 0.1, L(0x2f6f8f), x, 0.7, 21.65);
        }
        block(0, 21.5, 3.0, 0.35);
        box(1.4, 0.4, 0.6, L(0x6b4a33), 0, 0.2, 23.0);
        block(0, 23.0, 0.7, 0.3);
        pile(0, 23.0, items.slice(1), 6);
        box(0.5, 1.2, 0.4, L(0xd63031), 3.6, 0.6, 25.0, -0.4);
        box(0.3, 0.12, 0.02, glow(0xffffff), 3.53, 1.0, 24.8, -0.4);
        block(3.6, 25.0, 0.25, 0.2, -0.4);
        // the waiting room's ticket board, big enough to read from the doorway
        add(
          planeGeo(2.2, 1.0),
          new THREE.MeshBasicMaterial({
            map: canvasTexture(176, 80, (g, w, h) => {
              px(g, '#111111', 0, 0, w, h);
              g.fillStyle = '#ff4d4d';
              g.textAlign = 'center';
              g.textBaseline = 'middle';
              g.font = 'bold 16px monospace';
              g.fillText('NOW SERVING', w / 2, 15);
              g.font = 'bold 46px monospace';
              g.fillText('07', w / 2, 52);
            }),
            fog: false,
          }),
          0,
          3.4,
          APOTHEM_OUT - 0.05,
          Math.PI,
        );
        // dressed by its top mood
        if (mood === 'story' || mood === 'thinky' || mood === 'spooky') {
          box(1.8, 1.2, 0.03, L(0xb08a5a), -2.6, 2.3, APOTHEM_OUT - 0.04);
          for (let i = 0; i < 7; i++) add(planeGeo(0.2, 0.26), glow(0xf5efe0), -3.3 + (i % 4) * 0.45, 2.0 + Math.floor(i / 4) * 0.5, APOTHEM_OUT - 0.06, Math.PI);
          for (let i = 0; i < 4; i++) {
            const ln = add(planeGeo(0.9, 0.015), glow(0xd62828), -2.7 + (i % 2) * 0.3, 2.15 + i * 0.18, APOTHEM_OUT - 0.07, Math.PI);
            ln.rotation.z = i % 2 ? 0.5 : -0.4;
          }
          box(0.9, 0.75, 0.5, L(0x4a3424), 2.6, 0.38, 26.5);
          box(0.3, 0.12, 0.2, glow(mood === 'spooky' ? 0x8a6cff : 0x3cbf6a), 2.6, 1.05, 26.5);
          block(2.6, 26.5, 0.45, 0.25);
        } else if (mood === 'adrenaline' || mood === 'challenge' || mood === 'quick') {
          [-1, 1].forEach((sd) => {
            box(0.7, 1.2, 0.6, L(0x111111), sd * 3.0, 0.6, 26.4);
            block(sd * 3.0, 26.4, 0.35, 0.3);
          });
          add(
            planeGeo(2.0, 1.0),
            new THREE.MeshBasicMaterial({
              map: canvasTexture(16, 8, (g) => {
                for (let i = 0; i < 16; i++) for (let j = 0; j < 8; j++) px(g, (i + j) % 2 ? '#111111' : '#eeeeee', i, j, 1, 1);
              }),
              fog: false,
            }),
            -2.4,
            2.6,
            APOTHEM_OUT - 0.05,
            Math.PI,
          );
        } else {
          // cozy and the rest: a rug, a lamp, a plant
          const rug = add(planeGeo(2.4, 1.6), L(0xb8644a), 0, 0.014, 24.6);
          rug.rotation.x = -Math.PI / 2;
          box(0.35, 0.35, 0.35, glow(0xffd59a), -3.2, 1.7, 25.6);
          box(0.4, 0.5, 0.4, L(0x6b4a33), 3.0, 0.25, 26.2);
          box(0.5, 0.6, 0.5, L(0x3d7a3a), 3.0, 0.8, 26.2);
          block(3.0, 26.2, 0.25, 0.25);
        }
        sceneLight(0, 23.8, lightHex, 3.0);
        ped = B(-3.6, 24.4);
        break;
      }
      case 'big': {
        add(
          planeGeo(3.4, 2.0),
          L(0xffffff, {
            map: canvasTexture(32, 20, (g) => {
              px(g, '#d8c79a', 0, 0, 32, 20);
              px(g, '#7fae7a', 3, 3, 9, 6);
              px(g, '#7fae7a', 18, 9, 10, 8);
              px(g, '#6fa3c8', 12, 2, 6, 5);
              [
                [6, 5],
                [22, 12],
                [14, 4],
                [26, 15],
              ].forEach(([x, y]) => px(g, '#c84a3a', x, y, 1, 1));
            }),
          }),
          0,
          2.4,
          APOTHEM_OUT - 0.04,
          Math.PI,
        );
        box(0.6, 0.8, 0.35, L(0x8a5a2a), 2.8, 0.4, 24.6, -0.3);
        box(0.5, 0.3, 0.3, L(0x6b8f3a), 2.8, 0.95, 24.6, -0.3);
        const bag = add(new THREE.CylinderGeometry(0.18, 0.18, 0.7, 10), L(0x2e6fa8), 2.8, 1.25, 24.6);
        bag.rotation.z = Math.PI / 2;
        block(2.8, 24.6, 0.35, 0.25, -0.3);
        [-0.15, 0.15].forEach((dx) => box(0.14, 0.25, 0.32, L(0x5a3a1a), -1.6 + dx, 0.12, 22.4, 0.2));
        add(
          planeGeo(0.6, 0.75),
          new THREE.MeshBasicMaterial({
            map: canvasTexture(14, 16, (g) => {
              px(g, '#ffffff', 0, 0, 14, 16);
              px(g, '#c02020', 0, 0, 14, 3);
              for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) px(g, '#cccccc', 1 + i * 2.6, 5 + j * 2.6, 2, 2);
              g.strokeStyle = '#d62828';
              g.strokeRect(11, 13, 3, 2);
            }),
            fog: false,
          }),
          -halfAt(23.5) + 0.06,
          2.2,
          23.5,
          Math.PI / 2 - Math.PI / 8,
        );
        box(0.3, 0.45, 0.3, L(0x333333), -1.0, 0.22, 25.8);
        box(0.18, 0.2, 0.18, glow(0xffd27a), -1.0, 0.55, 25.8);
        block(-1.0, 25.8, 0.15, 0.15);
        pile(1.2, 25.9, items.slice(1), 5, 0.3);
        sceneLight(-1.0, 25.6, 0xffc06b, 2.4);
        ped = B(0.6, 23.0);
        break;
      }
    }
    // every room says what it is on its split-flap board (the laundromat and mail room hang their own)
    if (!board) flapBoard(purposeRows(), [0, 3.45, 21.0]);
    // a room with nothing in it gets a plaque and no pedestal
    const pick = pedestalPick(def.id, items, mood);
    if (pick) {
      const [hx, hz] = ped;
      block(hx, hz, 0.32, 0.32, 0);
      const trimCol = new THREE.Color(lightHex).lerp(DUST, f * 0.45).getHex();
      const trimGlow = new THREE.MeshBasicMaterial({ color: trimCol, fog: false });
      const standGroup = new THREE.Group();
      standGroup.position.set(hx, 0, hz);
      standGroup.rotation.y = Math.PI;
      room.add(standGroup);
      const fallback = new THREE.Group();
      standGroup.add(fallback);
      const plinth = L(0x262430);
      [
        [boxGeo(0.48, 0.08, 0.48), 0.04],
        [boxGeo(0.38, 0.82, 0.38), 0.49],
      ].forEach(([geo, y]) => {
        const m = new THREE.Mesh(geo as THREE.BufferGeometry, plinth);
        m.position.y = y as number;
        fallback.add(m);
      });
      pedestalSlots.push({ group: standGroup, fallback });
      const trim = new THREE.Mesh(boxGeo(0.42, 0.025, 0.42), trimGlow);
      trim.position.y = 0.945;
      standGroup.add(trim);
      const why =
        def.id === 'tried'
          ? `${pick.playtimeMinutes} MIN IN`
          : def.id === 'free'
            ? 'FREE'
            : def.id === 'bin'
              ? `$${((pick.priceCents ?? 0) / 100).toFixed(2)}`
              : def.id === 'friends'
                ? 'BRING FRIENDS'
                : def.id === 'big'
                  ? 'WAITED LONGEST'
                  : moodLabel(mood);
      const badgeTex = canvasTexture(96, 64, (g, w, h) => {
        px(g, '#16171f', 0, 0, w, h);
        const c = '#' + new THREE.Color(trimCol).getHexString();
        g.strokeStyle = c;
        g.lineWidth = 4;
        g.strokeRect(3, 3, w - 6, h - 6);
        g.fillStyle = c;
        g.font = 'bold 11px monospace';
        g.textAlign = 'center';
        g.fillText('RESCUE ME', w / 2, 19);
        g.fillStyle = '#f4f0e4';
        g.font = 'bold 10px monospace';
        g.fillText(why.slice(0, 15), w / 2, 36);
        g.fillStyle = '#ffd866';
        g.font = 'bold 9px monospace';
        g.fillText('CLICK TO PICK', w / 2, 53);
      });
      const badge = new THREE.Mesh(planeGeo(0.3, 0.2), new THREE.MeshBasicMaterial({ map: badgeTex }));
      badge.position.set(0, 0.56, 0.215);
      standGroup.add(badge);
      const heroBox = gameBox(pick, 0, 0, 0, 0, 1.85, standGroup);
      heroBox.position.set(0, 1.24, 0);
      const stand = { box: heroBox, room, baseY: 1.24, phase: ri * 1.3 };
      heroStands.push(stand);
      const hit: { kind: 'item'; item: StoreItem } = { kind: 'item', item: pick };
      if (pedGate.on) {
        // empty until the room's machine has run; each run swaps in the game it hands over and pops it up
        heroBox.visible = false;
        badge.visible = false;
        // the empty pedestal starts the machine too, so nobody is stuck wondering
        const pedToy: (typeof heroToys)[number] = { obj: standGroup, hit: { kind: 'note', label: 'Post a letter', lines: [] }, act: () => pedGate.start?.() };
        let popT = -1;
        // Sam's big green button, full size on the floor beside the pedestal (Sam: not on the pedestal): press it
        // and the room runs. It stays for every run after the first.
        const pedButton = group(hx + 1.05, 0, hz - 0.4, -0.35);
        const cap = new THREE.Group();
        pedButton.add(cap);
        const capStand = box(0.9, 0.7, 0.85, L(0x7a7e88), 0, 0.35, 0, 0, cap);
        dress('bigbutton', cap, [1.0, 0.75, 0.9], [0, 0, 0], 0, [capStand], { uniform: true });
        block(hx + 1.05, hz - 0.4, 0.52, 0.48, -0.35);
        let pushT = -1;
        heroToys.push({
          obj: pedButton,
          hit: { kind: 'note', label: 'The button', lines: [] },
          act: () => {
            pushT = 0;
            sfx.blip();
            pedGate.start?.();
          },
        });
        roomTicks.push({
          room,
          tick: (dt) => {
            if (pushT < 0) return;
            pushT += Math.min(dt, 0.1);
            // pressed in, and back up
            cap.scale.y = 1 - Math.sin(Math.min(1, pushT / 0.35) * Math.PI) * 0.18;
            if (pushT > 0.35) {
              cap.scale.y = 1;
              pushT = -1;
            }
          },
        });
        // the game on the pedestal sinks into it when a run starts, so the next one pops out new (Sam: a new
        // title each press), with a burst of confetti
        let sinkT = -1;
        pedGate.sink = () => {
          if (stand.box.visible) sinkT = 0;
        };
        const confetti = new THREE.Group();
        confetti.position.set(0, 1.0, 0);
        standGroup.add(confetti);
        const bits = Array.from({ length: 28 }, (_, k) => {
          const m = new THREE.Mesh(boxGeo(0.05, 0.05, 0.008), new THREE.MeshBasicMaterial({ color: [0xff7ac8, 0x7af0d8, 0xffd23f, 0xb48cff, 0xff9a5a][k % 5], side: THREE.DoubleSide }));
          m.visible = false;
          confetti.add(m);
          return { m, v: new THREE.Vector3(), spin: new THREE.Vector3() };
        });
        let burstT = -1;
        const burst = () => {
          burstT = 0;
          bits.forEach((b) => {
            const a = rnd() * Math.PI * 2;
            const sp = 0.8 + rnd() * 1.2;
            b.v.set(Math.cos(a) * sp, 2.6 + rnd() * 1.8, Math.sin(a) * sp);
            b.spin.set(rnd() * 12, rnd() * 12, rnd() * 12);
            b.m.position.set(0, 0.3, 0);
            b.m.visible = true;
          });
        };
        roomTicks.push({
          room,
          tick: (dt) => {
            const d = Math.min(dt, 0.1);
            if (sinkT >= 0) {
              sinkT = Math.min(1, sinkT + d / 0.45);
              stand.baseY = 1.24 - 0.3 * sinkT;
              stand.box.scale.setScalar(Math.max(0.05, 1 - sinkT));
              if (sinkT >= 1) {
                stand.box.visible = false;
                badge.visible = false;
                sinkT = -1;
              }
            }
            if (burstT >= 0) {
              burstT += d;
              bits.forEach((b) => {
                b.v.y -= 6 * d;
                b.v.multiplyScalar(1 - 0.6 * d);
                b.m.position.addScaledVector(b.v, d);
                b.m.rotation.x += b.spin.x * d;
                b.m.rotation.y += b.spin.y * d;
                if (b.m.position.y < -0.98) b.m.visible = false;
              });
              if (burstT > 2.2) {
                bits.forEach((b) => (b.m.visible = false));
                burstT = -1;
              }
            }
          },
        });
        pedGate.reveal = (item) => {
          sinkT = -1;
          burst();
          if (item !== hit.item) {
            const next = gameBox(item, 0, 0, 0, 0, 1.85, standGroup);
            next.position.copy(stand.box.position);
            standGroup.remove(stand.box);
            stand.box = next;
            hit.item = item;
          }
          stand.box.visible = true;
          badge.visible = true;
          pedToy.hit = hit;
          pedToy.act = undefined;
          popT = 0;
        };
        roomTicks.push({
          room,
          tick: (dt) => {
            if (popT < 0) return;
            popT = Math.min(1, popT + dt / 0.55);
            // out of the plinth with a little overshoot
            const k = popT;
            const ease = 1 - Math.pow(1 - k, 3) + Math.sin(k * Math.PI) * 0.18;
            stand.baseY = 0.95 + 0.29 * ease;
            stand.box.scale.setScalar(Math.max(0.05, Math.min(1.08, ease)));
            if (popT >= 1) {
              stand.baseY = 1.24;
              stand.box.scale.setScalar(1);
              popT = -1;
            }
          },
        });
        heroToys.push(pedToy);
      } else heroToys.push({ obj: standGroup, hit });
      pool(hx, hz, 1.2, trimCol, 0.6);
    }

    // the plain spines, one draw call for the room
    if (spines.length) {
      const inst = new THREE.InstancedMesh(boxGeo(0.17, 0.24, 0.04), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), spines.length);
      spines.forEach(({ m, c }, i) => {
        inst.setMatrixAt(i, m);
        inst.setColorAt(i, c);
      });
      room.add(inst);
    }

    // dust: cobwebs and motes in the rooms games have waited longest in
    if (era === 'archive')
      [-1, 1].forEach((sd) => add(planeGeo(0.68, 0.68), cobwebMat, sd * (halfAt(APOTHEM_OUT) - 0.4), WEDGE_H - 0.34, APOTHEM_OUT - 0.04, Math.PI));
    const nMotes = Math.floor((0.15 + f) * 140);
    if (nMotes > 0) {
      const p = new Float32Array(nMotes * 3);
      for (let i = 0; i < nMotes; i++) {
        const mz = APOTHEM_IN + 0.5 + rnd() * (APOTHEM_OUT - APOTHEM_IN - 1.0);
        const maxW = mz * Math.tan(Math.PI / 8) - 0.4;
        p[i * 3] = (rnd() - 0.5) * 2 * maxW;
        p[i * 3 + 1] = 0.3 + rnd() * (WEDGE_H - 0.5);
        p[i * 3 + 2] = mz;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(p.slice(), 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xe6e1ee, size: 0.014, transparent: true, opacity: 0.55, depthWrite: false }));
      room.add(pts);
      motes.push({ pts, base: p });
    }

  };

  for (let i = 0; i < N; i++) buildWhyRoom(i);
  if (pedestalSlots.length) {
    loadProp(`${import.meta.env.BASE_URL}models/props/pedestal.glb`, { place: { at: [0, 0], height: 0.94 }, tint: 0xf4f0e8 }).then((model) => {
      if (!model || !alive) return;
      pedestalSlots.forEach(({ group, fallback }, idx) => {
        fallback.visible = false;
        group.add(idx === 0 ? model : model.clone());
      });
    });
  }

  // Toys: Circular Non-Euclidean Inchworm + Madame Poussière in Lobby + North Planetarium Dome!
  const toyBox = addBacklogToys({
    inventory: opts.inventory,
    rooms,
    roomDepth: ROOM.d,
    fade: (ri) => maxFade * (WHY_ROOM_AGE[ri] ?? 0) * 0.35,
    dusty: fc,
    rnd,
    obstacles,
    zOffset: -BACKLOG_LOBBY_D,
    lane: { x: 0, z0: CZ + APOTHEM_IN, z1: CZ - APOTHEM_OUT },
    ring: { cx: 0, cz: CZ, r: R_RING, sectorAngles: YEAR_ANGLES.slice(0, N) },
    // at a secret door the inchworm shrinks to fit too, and threads through the hole
    squeeze: (x: number, z: number) => {
      let k = 0;
      for (const d of secretDoors) {
        const dd = Math.hypot(x - d.x, z - d.z);
        k = Math.max(k, Math.min(1, Math.max(0, (1.3 - dd) / 0.7)));
      }
      return k;
    },
    squeezeY: 0.39,
    planetariumAt: { backZ: CZ - APOTHEM_OUT, doorX: 0 },
    noPlanetarium: true,
    reduce: opts.reduce,
    fortunePlacement: {
      parent: lobby,
      x: -3.62,
      z: -2.18,
      ry: Math.PI / 2,
      blockRect: [-4.15, -3.12, -2.72, -1.64],
    },
  });

  // ============================================================================
  // 6. ANALYTIC POLAR COLLISION, NON-EUCLIDEAN SPACE-FOLD PORTAL & LIGHTING
  // ============================================================================
  const roomOf = (x: number, z: number): number => {
    if (z > -BACKLOG_LOBBY_D) return -1;
    const dx = x;
    const dz = z - CZ;
    const dist = Math.hypot(dx, dz);
    if (dist < APOTHEM_IN || dist > R_OUT) return -1;
    const ang = Math.atan2(dx, dz);
    for (let i = 0; i < N; i++) {
      if (Math.abs(wrapAngle(ang - YEAR_ANGLES[i])) <= Math.PI / 8 + 0.01) return i;
    }
    return -1;
  };

  const blocked = (x: number, z: number, r: number): boolean => {
    // down in the planetarium under the Rotunda: its own walls, nothing else
    if (center?.isBelow()) return center.blocked(x, z - CZ, r);
    // the library and its anteroom answer for themselves
    if (library?.claims(x, z)) return library.blocked(x, z, r);
    // 1. Axis-aligned prop obstacles (Lobby props, Madame Poussière, Inchworm foot, Planetarium walls)
    for (let i = 0; i < obstacles.length; i++) {
      const [x0, x1, z0, z1] = obstacles[i];
      if (x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1) return true;
    }
    // 2. Oriented prop obstacles (angled gondolas, pallets, Hero pedestals)
    for (let i = 0; i < obbs.length; i++) {
      const o = obbs[i];
      // a secret door's machine: shrunk, you go in through its door
      if (o.bigOnly && r < 0.1) continue;
      const dx = x - o.cx;
      const dz = z - o.cz;
      const lx = dx * o.cos - dz * o.sin;
      const lz = dx * o.sin + dz * o.cos;
      if (Math.abs(lx) < o.hw + r && Math.abs(lz) < o.hd + r) return true;
    }
    // 2b. a room's own shop-front door, while it's shut
    for (const pd of partitionDoors) {
      if (pd.door.t >= 0.5) continue;
      const a = YEAR_ANGLES[pd.ri];
      const dz = z - CZ;
      const lx = x * Math.cos(a) - dz * Math.sin(a);
      const lz = x * Math.sin(a) + dz * Math.cos(a);
      if (Math.abs(lx) < pd.half + r && Math.abs(lz - SHOP_Z) < 0.14 + r && lz > APOTHEM_IN) return true;
    }
    // 3. Liminal Lobby bounds (z >= -BACKLOG_LOBBY_D)
    if (z > -BACKLOG_LOBBY_D - 0.08) {
      if (Math.abs(x) > LOBBY_W / 2 - r) return true;
      if (z > -r && Math.abs(x - BACKLOG_ENTRY[0]) > 0.5) return true;
      if (z < -BACKLOG_LOBBY_D + r) {
        // Must check in with Bob before the Archives Hall door unlocks!
        if (!checkedIn || Math.abs(x - HALL_DOOR_X) > 0.56) return true;
      }
      return false;
    }
    // 3b. Short Vestibule connecting Lobby Hall Door (z = -6.4) to Entry Wedge Arch (z = -8.2)
    if (z > -BACKLOG_LOBBY_D - VESTIBULE_D - 0.06) {
      if (x < -2.4 + r || x > 0.8 - r) return true;
      // the second door: only through its frame, and only once it's open
      if (z < -BACKLOG_LOBBY_D - VESTIBULE_D + r && (Math.abs(x) > 0.42 || hall2T < 0.5)) return true;
      return false;
    }
    // 4. Planetarium Dome beyond North outer wall (z < CZ - APOTHEM_OUT)
    if (z < CZ - APOTHEM_OUT - 0.05) return false;

    // 5. Octagonal Wheel Polar Walls around (0, CZ)
    const dx = x;
    const dz = z - CZ;
    const dist = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, dz);
    const sector = Math.round(ang / (Math.PI / 4)); // -4..+4
    const localAng = wrapAngle(ang - sector * (Math.PI / 4));
    const apothemDist = dist * Math.cos(localAng);

    // Outer octagonal ring wall (open only at the South hallway)
    if (apothemDist > APOTHEM_OUT - r) {
      const isSouthArch = sector === 0 && Math.abs(x) < 0.42 && hall2T >= 0.5;
      if (!isSouthArch) return true;
    }

    // the hallway to the Rotunda: its two long walls
    if (sector === 0 && apothemDist > APOTHEM_IN + 0.3 && Math.abs(x) > ENTRY_HALL_W / 2 - r) return true;
    // the hatch, when it's open
    if (center?.blocked(x, z - CZ, r)) return true;
    // the hole in the floor: you walk round the rail
    if (dist < RAIL_R + 0.12 + r) return true;
    // Inner Rotunda octagonal wall: through a doorway only, and a grand door only once it's open
    if (Math.abs(apothemDist - APOTHEM_IN - 0.15) < 0.2 + r) {
      if (Math.abs(localAng) >= (sector === 0 ? 0.42 : GRAND_DOOR_HALF - 0.12) / APOTHEM_IN) return true;
      // the north door is the exit (it doesn't open, it lets you out: click), or the library's door
      if (Math.abs(sector) === 4 && !library) return true;
      {
        const yi = sector === 0 ? -2 : Math.abs(sector) === 4 ? -3 : YEAR_ANGLES.findIndex((ya) => Math.abs(wrapAngle(ya - sector * (Math.PI / 4))) < 0.01);
        const door = grandDoors.find((d) => d.yi === yi);
        if (!door || door.t < 0.5) return true;
      }
    }

    // Radial dividing walls between sectors (at localAng = ±π/8)
    if (apothemDist > APOTHEM_IN + 0.1) {
      const seamAngDist = Math.PI / 8 - Math.abs(localAng);
      const perpToSeam = dist * Math.sin(Math.max(0, seamAngDist));
      if (perpToSeam < 0.08 + r) {
        const inRingDoor = dist > R_RING - RING_DOOR_HALF + r && dist < R_RING + RING_DOOR_HALF - r;
        // Entry Wedge (0) and Planetarium Wedge (±4) keep solid side walls from inside; Year Wedges have open ring doorways!
        const isYearRoom = sector !== 0 && Math.abs(sector) !== 4;
        const seamAng = sector * (Math.PI / 4) + Math.sign(localAng || 1) * (Math.PI / 8);
        const secret = secretDoors.find((d) => Math.abs(wrapAngle(d.seam - seamAng)) < 0.02);
        if (secret) {
          // a secret door: only through its hole, only while it's open, and only if you're small enough
          if (!(isYearRoom && secret.t > 0.6 && r < 0.1 && Math.abs(dist - R_RING) < HOLE_HALF - r)) return true;
        } else if (!(isYearRoom && inRingDoor)) return true;
      }
    }
    return false;
  };

  /**
   * Non-Euclidean Folded-Space Portal:
   * Stepping through Room 2 (NW, -135°) North doorway folds 45° straight into Room 3 (NE, +135°), skipping the Planetarium!
   * Stepping through Room 5 (SE, +45°) South doorway folds 45° straight into Room 0 (SW, -45°), skipping the Entry Wedge!
   */
  let portalCooldown = 0;
  const portal = (pos: THREE.Vector3): number => {
    if (portalCooldown > 0 || N < 4) return 0;
    const dx = pos.x;
    const dz = pos.z - CZ;
    const dist = Math.hypot(dx, dz);
    if (dist < R_RING - RING_DOOR_HALF || dist > R_RING + RING_DOOR_HALF) return 0;
    const ang = Math.atan2(dx, dz);
    let rot = 0;
    // Crossing the seam into the North Planetarium wedge from a year room (a thin band at ±157.5° -> fold 45°
    // across North). Only the band at the seam: walking straight up the middle of the wedge (|ang| near 180°)
    // must not fold, or the Planetarium can never be reached.
    if (ang < (-7 * Math.PI) / 8 + 0.03 && ang > (-7 * Math.PI) / 8 - 0.08) rot = -Math.PI / 4 - 0.08;
    else if (ang > (7 * Math.PI) / 8 - 0.03 && ang < (7 * Math.PI) / 8 + 0.08) rot = Math.PI / 4 + 0.08;
    // Crossing into South Entry fold band (|ang| < 22.5° from a year room -> fold 45° across South!)
    else if (ang > -Math.PI / 8 - 0.03 && ang < -Math.PI / 8 + 0.08) rot = Math.PI / 4 + 0.08;
    else if (ang < Math.PI / 8 + 0.03 && ang > Math.PI / 8 - 0.08) rot = -Math.PI / 4 - 0.08;

    if (rot !== 0) {
      const nextAng = wrapAngle(ang + rot);
      pos.x = Math.sin(nextAng) * dist;
      pos.z = CZ + Math.cos(nextAng) * dist;
      portalCooldown = 0.6;
      return -rot;
    }
    return 0;
  };

  // Lighting: Ambient + 3 dynamic ceiling pool lights (Lobby / Rotunda / Current Wedge)
  scene.add(new THREE.AmbientLight(0xfff6e8, 1.25));
  const lobbyPool = new THREE.PointLight(0xf6edd8, 7.5, 12);
  lobbyPool.position.set(0, ROOM.h - 0.3, -BACKLOG_LOBBY_D / 2);
  scene.add(lobbyPool);
  const rotundaPool = new THREE.PointLight(0xffeec8, 34, 46, 1);
  rotundaPool.position.set(0, ROT_H + 4, CZ);
  scene.add(rotundaPool);
  // light through the water: four sea-coloured lamps high in the dome
  ['#7fd8ff', '#4fd1d9', '#fff1c9', '#a3f7bf'].forEach((c, i) => {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const l = new THREE.PointLight(c, 14, 30, 1);
    l.position.set(Math.sin(a) * 7, ROT_H + 3, CZ + Math.cos(a) * 7);
    scene.add(l);
  });
  const wedgePool = new THREE.PointLight(0xfff4e0, 14, 26, 1);
  wedgePool.position.set(0, WEDGE_H - 0.3, CZ + APOTHEM_IN + 4);
  scene.add(wedgePool);

  let shown = -99;
  const focus = (z: number, x = 0) => {
    playerX = x;
    playerZ = z;
    const at = roomOf(x, z);
    const inLobby = z > -BACKLOG_LOBBY_D - 2.5;
    lobby.visible = inLobby || z > CZ + 2;
    entryWedge.visible = z > CZ - 2;
    northWedge.visible = z < CZ + 4;
    rotunda.visible = z < -2;
    // Keep current wedge + adjacent wedges visible for seamless doorway views
    rooms.forEach((r, i) => {
      r.visible = at < 0 ? true : Math.abs(i - at) <= 1 || (at === 0 && i === N - 1) || (at === N - 1 && i === 0);
    });
    // in the library: its own fog and light; past the anteroom the Rotunda and the rooms are out of sight
    if (library?.focus(x, z, { fog: scene.fog as THREE.Fog, background: scene.background as THREE.Color, pool: wedgePool })) {
      const deep = z < CZ - APOTHEM_IN - LIBRARY_ANTEROOM_D - 10; // past the desk
      rotunda.visible = !deep;
      lobby.visible = entryWedge.visible = false;
      if (deep) rooms.forEach((r) => (r.visible = false));
      shown = -98; // walking back out sets the Rotunda's fog again
      return;
    }
    if (at === shown) return;
    shown = at;
    toyBox.focus(Math.max(0, at));
    const fh = at < 0 ? 0.12 : maxFade * WHY_ROOM_AGE[at] * 0.35;
    const fog = scene.fog as THREE.Fog;
    // the rotunda and its halls see a long way; the year rooms get dustier the deeper they are
    fog.near = at < 0 ? 30 : 14 - fh * 6;
    fog.far = at < 0 ? 120 : 46 - fh * 16;
    if (at >= 0) {
      const a = YEAR_ANGLES[at];
      const gCol = new THREE.Color(roomGenreColors[at] ?? 0xef5dff);
      wedgePool.intensity = 10;
      wedgePool.color.setHex(0xfff4e0).lerp(new THREE.Color(0xe9e4f2), fh).lerp(gCol, 0.35);
      fog.color.setHex(roomLook[at]?.fog ?? hazeCol);
      (scene.background as THREE.Color).copy(fog.color);
      wedgePool.position.set(Math.sin(a) * (APOTHEM_IN + BAND), WEDGE_H - 0.3, CZ + Math.cos(a) * (APOTHEM_IN + BAND));
    } else {
      fog.color.setHex(hazeCol);
      (scene.background as THREE.Color).setHex(hazeCol);
      wedgePool.intensity = 8;
      wedgePool.color.setHex(0xfff2dc);
      wedgePool.position.set(0, WEDGE_H - 0.3, CZ + APOTHEM_IN + 7);
    }
  };
  focus(BACKLOG_ENTRY[1], BACKLOG_ENTRY[0]);

  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 140);
  camera.position.set(BACKLOG_ENTRY[0], 1.6, BACKLOG_ENTRY[1]);
  camera.lookAt(0, 1.35, -BACKLOG_LOBBY_D);

  const stageRef: BacklogStage = {
    scene,
    camera,
    year: years[0],
    years,
    bounds: [-R_OUT - 1, R_OUT + 1, CZ - APOTHEM_OUT - toyBox.extraDepth, 0],
    exitPoint: library ? library.exitPoint : toyBox.exitPoint,
    obstacles,
    exits,
    toys: [...toyBox.toys, ...heroToys], // the library adds its own as its shelves go up (addToy)
    library,
    drive: (dt, interrupt) => library?.drive(dt, interrupt) ?? null,
    step: (x, z, mx, mz) => library?.step(x, z, mx, mz) ?? null,
    blocked,
    portal,
    roomOf,
    bobBeat: (ri: number) => beats[ri] ?? null,
    shrinkFor(x: number, z: number) {
      for (const d of secretDoors) {
        if (d.t > 0.6 && Math.hypot(x - d.x, z - d.z) < 2.2) {
          // you're at it: it stays open while you are
          d.until = Math.max(d.until, clock + 1.5);
          return SMALL;
        }
      }
      return 1;
    },
    checkIn,
    isCheckedIn: () => checkedIn,
    reception,
    focus,
    setBelow(b: boolean) {
      center?.setBelow(b);
    },
    stairsTo(down: boolean) {
      const at = center?.stairsTo(down) ?? { x: 0, z: 0, yaw: 0, floor: 0 };
      return { ...at, z: at.z + CZ };
    },
    update(dt, t) {
      if (portalCooldown > 0) portalCooldown = Math.max(0, portalCooldown - dt);
      lobbyTicks.forEach((tick) => tick(dt, t));
      if (hallDoorPivot && hallDoorT !== hallDoorTarget) {
        hallDoorT = Math.min(1, hallDoorT + dt * 2.2);
        const e = hallDoorT * hallDoorT * (3 - 2 * hallDoorT);
        hallDoorPivot.rotation.y = e * Math.PI * 0.52;
      }
      if (hall2Pivot && hall2T !== hall2Target) {
        hall2T = hall2Target > hall2T ? Math.min(1, hall2T + dt * 2.2) : Math.max(0, hall2T - dt * 2.2);
        hall2Pivot.rotation.y = hall2T * hall2T * (3 - 2 * hall2T) * Math.PI * 0.52;
      }
      for (const d of grandDoors) {
        if (d.t === d.target) continue;
        if (d.apply) {
          // shutters roll, barn doors slide: their own motion, a touch quicker than the heavy doors
          d.t = d.target > d.t ? Math.min(1, d.t + dt * 0.9) : Math.max(0, d.t - dt * 0.9);
          d.apply(d.t * d.t * (3 - 2 * d.t));
          continue;
        }
        if (!d.right) {
          // an ordinary door: quick, into the Rotunda
          d.t = d.target > d.t ? Math.min(1, d.t + dt * 2.2) : Math.max(0, d.t - dt * 2.2);
          d.left.rotation.y = d.t * d.t * (3 - 2 * d.t) * Math.PI * 0.52;
          continue;
        }
        // heavy doors: slow to start, slow to stop, out into the Rotunda (the room's own entrance is right behind)
        d.t = d.target > d.t ? Math.min(1, d.t + dt * 0.7) : Math.max(0, d.t - dt * 0.8);
        const e = d.t * d.t * (3 - 2 * d.t) * 1.42;
        d.left.rotation.y = e;
        d.right.rotation.y = -e;
      }
      if (rotunda.visible) {
        shafts.forEach((sh) => (sh.mat.opacity = sh.base * (0.75 + 0.25 * Math.sin(t * 0.7 + sh.phase))));
        oceanDome?.update(t);
        center?.update(dt, t);
      }
      if (bobDoorPivot && bobDoorT !== bobDoorTarget) {
        bobDoorT = bobDoorTarget > bobDoorT ? Math.min(1, bobDoorT + dt * 1.8) : Math.max(0, bobDoorT - dt * 1.4);
        bobDoorPivot.rotation.y = bobDoorT * bobDoorT * (3 - 2 * bobDoorT) * 1.45;
      }
      if (paneSlider && paneT !== paneTarget) {
        paneT = paneTarget > paneT ? Math.min(1, paneT + dt * 1.6) : Math.max(0, paneT - dt * 1.6);
        paneSlider.position.x = paneT * paneT * (3 - 2 * paneT) * PANE_OPEN;
      }
      toyBox.update(dt, t);
      library?.update(dt, t);
      clock = t;
      for (const d of secretDoors) {
        // the inchworm lets itself through
        if (toyBox.wormNear(d.x, d.z, 1.6)) {
          if (d.target === 0) sfx.drawer();
          d.target = 1;
          d.until = Math.max(d.until, t + 1.2);
        }
        if (t > d.until) d.target = 0;
        if (d.t !== d.target) {
          d.t = d.target > d.t ? Math.min(1, d.t + dt * 2.2) : Math.max(0, d.t - dt * 1.6);
          d.swing.forEach((f) => f(d.t));
        }
      }
      if (!opts.controlled) {
        const sway = Math.sin(t * 0.2) * 0.25;
        camera.lookAt(sway * 2.5, 1.35, -BACKLOG_LOBBY_D);
      }
      for (let i = 0; i < heroStands.length; i++) {
        const hs = heroStands[i];
        if (!hs.room.visible) continue;
        hs.box.rotation.y = t * 0.75 + hs.phase;
        hs.box.position.y = hs.baseY + Math.sin(t * 2.1 + hs.phase) * 0.035;
      }
      for (let i = 0; i < flickers.length; i++) {
        const fl = flickers[i];
        if (!fl.room.visible) continue;
        const wave = Math.sin(t * fl.rate + fl.phase) * Math.sin(t * (fl.rate * 2.37) + fl.phase * 1.7);
        const dim = fl.harsh ? wave > 0.35 : wave > 0.72;
        fl.mat.color.setHex(dim ? fl.off : fl.on);
      }
      if (shown >= 0 && roomEras[shown] === 'archive') {
        const pulse = Math.sin(t * 7.5) * Math.sin(t * 17.3) > 0.62 ? 0.68 : 1;
        wedgePool.intensity = 10 * pulse;
      }
      staticMats.forEach((m) => (m.uniforms.t.value = t));
      for (const rt of roomTicks) if (rt.room.visible) rt.tick(dt, t);
      spinners.forEach((m) => {
        if (m.parent?.parent?.visible ?? m.parent?.visible) m.rotation.y += 0.004;
      });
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
      sharedFlagGeo.dispose();
      sharedBunnyGeo.dispose();
      boxGeos.forEach((g) => g.dispose());
      planeGeos.forEach((g) => g.dispose());
      customGeos.forEach((g) => g.dispose());
      oceanDome?.dispose();
      center?.dispose();
      library?.dispose();
      disposeScene(scene);
    },
  };
  return stageRef;
}
