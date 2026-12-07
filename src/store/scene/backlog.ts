import * as THREE from 'three';
import { disposeScene, type Stage } from '../engine/pixelRenderer';
import { canvasTexture, coverTexture, px } from '../engine/textures';
import { aisleSignTexture, carpetTexture, laminateTexture, pegboardTexture, repeatOf, wainscotTexture, wallPaintTexture } from '../engine/surfaces';
import { loadCover } from '../engine/shelfArt';
import { loadProp } from '../engine/props';
import { sfx } from '../engine/sfx';
import { seeded } from '../lib/picker';
import { dustGrade } from '../lib/dustGrade';
import type { Inventory, StoreItem } from '../data/inventory';
import { addBacklogToys, type Toy } from './backlogToys';

/**
 * The Backlog (Phase 2 Architecture):
 * Employee Hall EXIT -> Non-descript 90s Liminal Lobby (Madame Poussière + Admin Reception Window)
 * -> Funneling Entry Wedge (wide -> narrows toward the center)
 * -> Octagonal Library-Card Rotunda (walls built from stacked game-box bricks of your Steam library)
 * -> 6 Wedge-Shaped Year Rooms radiating around the Rotunda, connected in a Non-Euclidean Folded-Space
 *    Ring where the Inchworm crawls endlessly in a circle
 * -> North Planetarium Wedge & Dome (front-door EXIT).
 */
export interface BacklogOptions {
  inventory: Inventory;
  seed?: number;
  controlled?: boolean;
  maxRooms?: number;
  /** Reduced motion: readings run quicker. */
  reduce?: boolean;
}

/** [x0, x1, z0, z1] on the floor. */
type Rect = [number, number, number, number];
/** Oriented bounding box on the floor (cx, cz, halfW, halfD, rotY). */
type OBB = { cx: number; cz: number; hw: number; hd: number; cos: number; sin: number };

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
const WEDGE_H = 5.0; // ceiling height of the wedge rooms (the grand doors are 4.6 m)
const GRAND_DOOR_H = 4.6;
const GRAND_DOOR_HALF = 1.3; // half the grand doorway's width
const CZ = -BACKLOG_LOBBY_D - VESTIBULE_D - APOTHEM_OUT; // -35.4m (South Entry Wedge meets vestibule at z = -8.2!)

/** Where you enter the Backlog: inside the Liminal Lobby, centered on the emergency exit door. */
export const BACKLOG_ENTRY: [number, number] = [0, -0.95];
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
  /** The NOW SERVING screen, for the look of the room: where it hangs. */
  screen: [number, number, number];
  setDoor(open: boolean): void;
  setWindow(open: boolean): void;
  setServing(n: number): void;
  /** A ticket hanging out of the dispenser (there's one to take). */
  setTicket(out: boolean): void;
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
  /** Check in with Bob at reception: buzzes open the Rotunda Hall door (returns true on first check-in). */
  checkIn(): boolean;
  /** Whether the player has checked in with Bob at reception yet. */
  isCheckedIn(): boolean;
  /** Bob's office, the window, the ticket dispenser, the NOW SERVING screen and the waiting area. */
  reception: Reception;
  /** Update visibility & lighting for the player's current world position. */
  focus(z: number, x?: number): void;
}

const DUST = new THREE.Color(0xa49fb2);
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
  const N = buckets.length;
  const years = buckets.map((b) => b.label);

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
  const addOBB = (cx: number, cz: number, hw: number, hd: number, ry: number) => {
    obbs.push({ cx, cz, hw, hd, cos: Math.cos(ry), sin: Math.sin(ry) });
  };
  const exits: THREE.Object3D[] = [];
  const rooms: THREE.Group[] = [];
  const roomEras: Array<'receiving' | 'clearance' | 'archive'> = [];
  const roomGenreColors: number[] = [];
  const aisleColorByGenre = new Map(opts.inventory.aisles.map((a) => [a.genre, a.color]));
  const motes: Array<{ pts: THREE.Points; base: Float32Array }> = [];
  const flickers: Array<{ mat: THREE.MeshBasicMaterial; on: number; off: number; room: THREE.Group; phase: number; rate: number; harsh: boolean }> = [];
  const heroStands: Array<{ box: THREE.Object3D; room: THREE.Group; baseY: number; phase: number }> = [];
  const heroToys: Toy[] = [];
  const pedestalSlots: Array<{ group: THREE.Group; fallback: THREE.Group }> = [];
  const covers = new Map<string, THREE.MeshLambertMaterial>();
  let alive = true;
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
    const hDoorW = 0.96;
    const hDoorH = 2.08;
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
    loadProp(`${import.meta.env.BASE_URL}models/props/door-standard.glb`, { place: { at: [hDoorW / 2, 0.015], height: hDoorH, rotateY: 0 }, tint: 0xeae4d6 }).then((m) => {
      if (!m || !alive || !hallDoorPivot) return;
      doorSlab.visible = false;
      doorKnob.visible = false;
      hallDoorPivot.add(m);
    });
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
      const d2W = 0.96;
      const d2H = 2.08;
      const fillM = lam(0xd6cdb9);
      [-1, 1].forEach((sd) => lAdd(boxGeo(0.8 - d2W / 2, 2.15, 0.1), fillM, sd * (d2W / 2 + (0.8 - d2W / 2) / 2), 1.075, vz1));
      lAdd(boxGeo(d2W, 2.15 - d2H, 0.1), fillM, 0, d2H + (2.15 - d2H) / 2, vz1);
      doorFrame(0, vz1, 0, d2W, d2H, 0);
      const pivot2 = new THREE.Group();
      pivot2.position.set(-d2W / 2, 0, vz1);
      lobby.add(pivot2);
      const slab2 = new THREE.Mesh(boxGeo(d2W - 0.02, d2H, 0.06), lam(0x6e543a));
      slab2.position.set(d2W / 2, d2H / 2, 0);
      pivot2.add(slab2);
      loadProp(`${import.meta.env.BASE_URL}models/props/door-standard.glb`, { place: { at: [d2W / 2, 0.015], height: d2H, rotateY: 0 }, tint: 0xeae4d6 }).then((m) => {
        if (!m || !alive) return;
        slab2.visible = false;
        pivot2.add(m);
      });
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
      // back wall around Bob's door (x = 2.92..3.78)
      const dX0 = 2.92;
      const dX1 = 3.78;
      const dH = 2.05;
      lAdd(planeGeo(dX0 - offX0, 2.55), offWallM, (offX0 + dX0) / 2, 1.275, backZ, 0);
      lAdd(planeGeo(offX1 - dX1, 2.55), offWallM, (dX1 + offX1) / 2, 1.275, backZ, 0);
      lAdd(planeGeo(dX1 - dX0, 2.55 - dH), offWallM, (dX0 + dX1) / 2, dH + (2.55 - dH) / 2, backZ, 0);
      // a dim corridor beyond the door
      lAdd(planeGeo(dX1 - dX0, dH), new THREE.MeshBasicMaterial({ color: 0x24201a }), (dX0 + dX1) / 2, dH / 2, backZ - 0.12, 0);
      lAdd(planeGeo(offD, 2.55), offWallM, offX0, 1.275, fz - offD / 2, Math.PI / 2); // left office wall
      lAdd(planeGeo(offD, 2.55), offWallM, offX1, 1.275, fz - offD / 2, -Math.PI / 2); // right office wall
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
      loadProp(`${import.meta.env.BASE_URL}models/props/door-standard.glb`, { place: { at: [-(dX1 - dX0) / 2, 0], height: dH, rotateY: 0 }, tint: 0xe6dfd0 }).then((m) => {
        if (!m || !alive) return;
        slab.visible = false;
        pivot.add(m);
      });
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
      const deskX = BACKLOG_BOB[0];
      const deskZ = fz - 0.36;
      officeProp('officedesk', deskX, deskZ, 0.74, Math.PI, 0, standBox(1.3, 0.05, 0.64, 0x7c6248, deskX, 0.72, deskZ));
      officeProp('oldpc', deskX - 0.48, deskZ - 0.02, 0.42, 2.66, 0.74, standBox(0.36, 0.3, 0.32, 0xd4ccb8, deskX - 0.48, 0.89, deskZ));
      officeProp('deskplant', deskX + 0.5, deskZ + 0.12, 0.36, 0.4, 0.74);
      officeProp('officechair', BACKLOG_BOB[0], BACKLOG_BOB[1] - 0.05, 1.02, 0, 0, standBox(0.55, 0.5, 0.55, 0x2a2a2e, BACKLOG_BOB[0], 0.25, BACKLOG_BOB[1]));
      // the filing cabinet against the left wall, the tall plant in the corner behind it
      officeProp('filingcabinet', offX0 + 0.47, fz - 0.36, 1.3, Math.PI / 2, 0, standBox(0.9, 1.3, 0.56, 0x7d8078, offX0 + 0.47, 0.65, fz - 0.36));
      officeProp('officeplant', offX0 + 0.45, backZ + 0.45, 1.25, 0.6);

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
        g.fillText('RING BELL FOR BOB', w / 2, 54);
      });
      lAdd(planeGeo(0.46, 0.26), lam(0xffffff, { map: recSignTex }), winX1 - 0.52, 1.48, fz + 0.03, 0);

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
      const recHit = new THREE.Mesh(boxGeo(winW - 0.4, 0.28, 0.42), new THREE.MeshBasicMaterial({ visible: false }));
      recHit.position.set(winXc + 0.2, 1.04, fz + 0.14);
      lobby.add(recHit);
      heroToys.push({
        obj: recHit,
        hit: { kind: 'note', label: 'Ring the bell', lines: [] },
        act: () => {
          sfx.bell();
          reception.on?.({ type: 'bell' });
        },
      });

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
        ['MADAME POUSSIERE', 'LOBBY'],
        ['LIBRARY ROTUNDA', 'CENTER'],
        ...years.map((y, idx) => [`WEDGE ${y}`, idx === 0 ? 'RECV' : idx < Math.ceil(N * 0.65) ? 'CLRN' : 'VAULT'] as [string, string]),
        ['PLANETARIUM', 'NORTH'],
      ];
      rows.slice(0, 9).forEach(([l, r], i) => {
        const yy = 62 + i * 14.5;
        g.fillStyle = i === 0 ? '#ffd866' : i === 1 ? '#a3f7bf' : i === rows.length - 1 ? '#5ac8fa' : '#f2efe6';
        g.fillText(l, 14, yy);
        g.textAlign = 'right';
        g.fillStyle = '#b9b2a0';
        g.fillText(r, w - 14, yy);
        g.textAlign = 'left';
      });
    });
    lAdd(planeGeo(1.1, 0.96), lam(0xffffff, { map: dirTex }), -LOBBY_W / 2 + 0.02, 1.9, -4.35, Math.PI / 2);

    // Real Hanging Corner CRT TV (using the exact store crt.glb ceiling mount + decal screen config!)
    {
      const tvTex = canvasTexture(128, 96, () => {});
      // NOW SERVING: Bob's queue, redrawn when the number moves
      drawServing = (n: number) => {
        const g = (tvTex.image as HTMLCanvasElement).getContext('2d')!;
        const w = 128;
        const h = 96;
        px(g, '#0c2330', 0, 0, w, h);
        for (let y = 0; y < h; y += 3) px(g, 'rgba(90,200,250,0.08)', 0, y, w, 1);
        g.fillStyle = '#5ac8fa';
        g.font = 'bold 11px monospace';
        g.textAlign = 'center';
        g.fillText('NOW SERVING', w / 2, 24);
        g.fillStyle = '#ffd866';
        g.font = 'bold 28px monospace';
        g.fillText(`#${String(n).padStart(3, '0')}`, w / 2, 56);
        g.fillStyle = '#a3f7bf';
        g.font = 'bold 8.5px monospace';
        g.fillText('PLEASE BE SEATED', w / 2, 80);
        tvTex.needsUpdate = true;
      };
      drawServing(4);
      loadProp(`${import.meta.env.BASE_URL}models/props/crt.glb`, {
        place: { at: [-3.55, -5.75], height: 0.88, y: ROOM.h - 0.88, rotateY: Math.PI / 4 },
        screens: [{ center: [0.035, 0.595, 0.495], size: [0.75, 0.58], texture: tvTex, decal: 0.14 }],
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
        lobby.add(m);
      });
    };

    // LEFT WALL: Vending Machine next to Madame Poussière (front-left) + Coffee Bar directly under the Directory (back-left)!
    placeLobbyProp('vending', -3.78, -0.92, 2.0, Math.PI / 2, 0, [-4.2, -3.36, -1.62, -0.2]);
    // Coffee Bar directly underneath the Directory board (x = -3.72, z = -4.35)
    placeLobbyProp('lobbybar', -3.72, -4.35, 0.92, Math.PI / 2, 0, [-4.18, -3.26, -5.22, -3.48]);
    placeLobbyProp('coffeemaker', -3.68, -3.95, 0.36, Math.PI / 2 + 0.12, 0.92);
    placeLobbyProp('mug1', -3.6, -4.45, 0.11, 0.4, 0.92);
    placeLobbyProp('mug2', -3.7, -4.72, 0.11, -0.5, 0.92);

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
    // A full-size trash can in the back-left corner, under the NOW SERVING screen (about counter height)
    placeLobbyProp('smalltrashcan', -3.82, -5.98, 0.85, 0.6, 0, [-4.2, -3.44, -6.4, -5.6]);
  }

  // ============================================================================
  // 2. THE GRAND ROTUNDA (centered at (0, CZ)): marble octagon, 24 m across the flats, 9.5 m walls,
  //    a stained-glass dome on top (apex ~22.5 m), grand double doors into each year room, and in the
  //    middle a castle built out of the library: one box per game, nothing left over.
  // ============================================================================
  const rotunda = new THREE.Group();
  rotunda.position.set(0, 0, CZ);
  scene.add(rotunda);
  /** One per year room: its grand double door (closed until you open it). */
  const grandDoors: Array<{ yi: number; left: THREE.Group; right: THREE.Group; t: number; target: number }> = [];
  /** Light shafts falling through the stained glass (their glow breathes a little). */
  const shafts: Array<{ mat: THREE.MeshBasicMaterial; base: number; phase: number }> = [];
  /** The sculpture's crown (spins) and its footprint radius (you walk round it). */
  let crownBox: THREE.Object3D | null = null;
  let sculptR = 0;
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
      for (let v = 0; v < 7; v++) {
        let x = rnd() * w;
        let y = 0;
        const col = v % 3 === 0 ? '#c9a868' : v % 2 ? '#9d978d' : '#b9b2a6';
        while (y < h) {
          px(g, col, Math.floor(x), Math.floor(y), v % 3 === 0 ? 1 : 2, 2);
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
    const rFloor = rAdd(new THREE.CircleGeometry(R_IN + 0.12, 8), lam(0xffffff, { map: floorTex }), 0, 0.004, 0);
    rFloor.rotation.x = -Math.PI / 2;
    rFloor.rotation.z = Math.PI / 8;

    // ---- the eight faces: marble walls, columns, a gold cornice, doors and arches
    const faceW = 2 * APOTHEM_IN * Math.tan(Math.PI / 8); // ~9.94m
    const doorW = GRAND_DOOR_HALF * 2;
    const doorH = GRAND_DOOR_H;
    const WT = 0.3; // wall thickness
    const faceInfo: Array<{ label: string; accent: string; kind: 'arch' | 'door' | 'sealed'; yi: number }> = [
      { label: 'THE WAY OUT', accent: '#d8ceb8', kind: 'door', yi: -2 }, // the last door from the long hall
      ...[0, 1, 2].map((i) => ({ label: years[i] ?? 'SEALED', accent: years[i] ? '#ffd866' : '#6c6878', kind: (i < N ? 'door' : 'sealed') as 'door' | 'sealed', yi: i })),
      { label: 'PLANETARIUM', accent: '#5ac8fa', kind: 'arch', yi: -1 },
      ...[3, 4, 5].map((i) => ({ label: years[i] ?? 'SEALED', accent: years[i] ? '#ffd866' : '#6c6878', kind: (i < N ? 'door' : 'sealed') as 'door' | 'sealed', yi: i })),
    ];
    const faceAngles = [0, -Math.PI / 4, -Math.PI / 2, (-3 * Math.PI) / 4, Math.PI, (3 * Math.PI) / 4, Math.PI / 2, Math.PI / 4];
    const doorSlots: Array<{ group: THREE.Group; left: THREE.Group; right: THREE.Group; standIns: THREE.Mesh[] }> = [];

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
      const sideW = (faceW - doorW) / 2;
      // marble either side of the opening, and over it
      [-1, 1].forEach((sd) => fAdd(boxGeo(sideW, ROT_H, WT), marble(sideW, ROT_H), sd * (doorW / 2 + sideW / 2), ROT_H / 2, wz));
      fAdd(boxGeo(doorW, ROT_H - doorH, WT), marble(doorW, ROT_H - doorH), 0, doorH + (ROT_H - doorH) / 2, wz);
      if (info.kind === 'sealed') fAdd(boxGeo(doorW, doorH, WT), darkMarble, 0, doorH / 2, wz);
      // a dark skirting band and a gold dado rail, stopping at the opening
      const railSpans: Array<[number, number]> = info.kind === 'sealed' ? [[0, faceW]] : [-1, 1].map((sd) => [sd * (doorW / 2 + sideW / 2), sideW] as [number, number]);
      railSpans.forEach(([cx, len]) => {
        fAdd(boxGeo(len, 0.32, 0.06), darkMarble, cx, 0.16, APOTHEM_IN - 0.03);
        fAdd(boxGeo(len, 0.1, 0.08), gold, cx, 1.2, APOTHEM_IN - 0.03);
      });

      // a column at the vertex: marble shaft, gold base and capital
      const vx = faceW / 2;
      const colR = 0.55;
      fAdd(new THREE.CylinderGeometry(colR, colR, ROT_H - 1.2, 16), marble(1.2, ROT_H), vx, 0.6 + (ROT_H - 1.2) / 2, APOTHEM_IN - 0.25);
      fAdd(boxGeo(1.4, 0.6, 1.4), gold, vx, 0.3, APOTHEM_IN - 0.25, Math.PI / 8);
      fAdd(boxGeo(1.5, 0.6, 1.5), gold, vx, ROT_H - 0.3, APOTHEM_IN - 0.25, Math.PI / 8);
      // the cornice: a gold band and a marble ledge the dome sits on
      fAdd(boxGeo(faceW, 0.5, 0.7), gold, 0, ROT_H - 0.25, APOTHEM_IN - 0.2);
      fAdd(boxGeo(faceW + 0.4, 0.25, 1.1), marble(faceW, 0.5), 0, ROT_H + 0.12, APOTHEM_IN - 0.35);

      // a gold architrave round the opening, a keystone, and the plaque over it
      if (info.kind !== 'sealed') {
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
      fAdd(planeGeo(2.6, 0.52), new THREE.MeshBasicMaterial({ map: plqTex, fog: false }), 0, doorH + 1.2, APOTHEM_IN - 0.06, Math.PI);
      if (info.yi === -2) {
        const outTex = canvasTexture(240, 48, (g, w, h) => {
          px(g, '#16171f', 0, 0, w, h);
          g.strokeStyle = '#ffd866';
          g.lineWidth = 4;
          g.strokeRect(3, 3, w - 6, h - 6);
          g.fillStyle = '#ffd866';
          g.font = 'bold 24px monospace';
          g.textAlign = 'center';
          g.fillText('THE ROTUNDA', w / 2, 32);
        });
        fAdd(planeGeo(2.6, 0.52), new THREE.MeshBasicMaterial({ map: outTex, fog: false }), 0, doorH + 0.25, APOTHEM_IN + WT + 0.02);
        // gold trim round the door on the hall side too
        [-1, 1].forEach((sd) => fAdd(boxGeo(0.24, doorH, 0.12), gold, sd * (doorW / 2 + 0.12), doorH / 2, APOTHEM_IN + WT + 0.04));
      }

      // tall hanging banners on the faces with rooms behind them
      if (info.kind === 'door' && info.yi >= 0) {
        const col = PALETTE[(info.yi * 3) % PALETTE.length];
        const banTex = canvasTexture(48, 144, (g, w, h) => {
          px(g, col, 0, 0, w, h);
          px(g, '#16171f', 4, 4, w - 8, h - 30);
          g.fillStyle = col;
          g.font = 'bold 13px monospace';
          g.textAlign = 'center';
          (info.label.length > 4 ? info.label.split(/[-–]/) : [info.label]).forEach((t, i) => g.fillText(t.trim(), w / 2, 40 + i * 18));
          g.font = 'bold 9px monospace';
          g.fillText('SEALED', w / 2, 92);
          // a swallowtail at the bottom
          g.clearRect(w / 2 - 6, h - 14, 12, 14);
        });
        [-1, 1].forEach((sd) => {
          const b = fAdd(planeGeo(1.2, 3.6), new THREE.MeshBasicMaterial({ map: banTex, transparent: true, side: THREE.DoubleSide }), sd * (doorW / 2 + 1.9), ROT_H - 2.4, APOTHEM_IN - 0.08, Math.PI);
          b.renderOrder = 1;
          fAdd(boxGeo(1.5, 0.08, 0.08), gold, sd * (doorW / 2 + 1.9), ROT_H - 0.58, APOTHEM_IN - 0.1);
        });
      }

      // the grand double door (closed; click it): stand-in leaves until Sam's door model lands
      if (info.kind === 'door') {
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
          hit: { kind: 'note', label: info.yi === -2 ? 'The Rotunda' : `${info.label}: the doors`, lines: [] },
          act: () => {
            door.target = door.target ? 0 : 1;
            sfx.whirr();
            window.setTimeout(() => sfx.knock(), door.target ? 900 : 700);
          },
        });
      }
    }
    // Sam's grand door, split down the middle seam into two leaves hinged at the outer edges
    if (doorSlots.length) {
      loadProp(`${import.meta.env.BASE_URL}models/props/granddoor.glb`, { place: { at: [0, 0], height: GRAND_DOOR_H, rotateY: Math.PI }, tint: 0xf0e6d6 }).then((model) => {
        if (!model || !alive) return;
        model.updateMatrixWorld(true);
        const halves: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[] }>[] = [[], []];
        model.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const geo = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mesh.matrixWorld);
          const pos = geo.getAttribute('position') as THREE.BufferAttribute;
          const names = Object.keys(geo.attributes);
          const keep: number[][] = [[], []];
          for (let t = 0; t < pos.count; t += 3) {
            const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3;
            keep[cx < 0 ? 0 : 1].push(t, t + 1, t + 2);
          }
          [0, 1].forEach((side) => {
            const part = new THREE.BufferGeometry();
            names.forEach((n) => {
              const src = geo.getAttribute(n) as THREE.BufferAttribute;
              const arr = new Float32Array(keep[side].length * src.itemSize);
              keep[side].forEach((vi, k) => {
                for (let c = 0; c < src.itemSize; c++) arr[k * src.itemSize + c] = src.array[vi * src.itemSize + c] as number;
              });
              part.setAttribute(n, new THREE.BufferAttribute(arr, src.itemSize));
            });
            // hinge at the leaf's outer edge
            part.translate(side === 0 ? GRAND_DOOR_HALF : -GRAND_DOOR_HALF, 0, 0);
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
        });
      });
    }

    // ---- the dome: an abstract glass mosaic of happiness. A sun bursting out of the crown, rays of warm
    // colour swirling down, blossoms and confetti scattered through it, all in little tesserae with warm grout.
    const glassTex = canvasTexture(1024, 512, (g, w, h) => {
      const HAPPY = ['#ffd866', '#ffb84a', '#ff8a5c', '#ff6b8b', '#ef5dff', '#a3f7bf', '#7fd8ff', '#fff1c9'];
      const grout = '#4a2f2a';
      px(g, grout, 0, 0, w, h);
      // blossoms: little flowers of colour in the field (u, v, radius in v units)
      const blossoms = Array.from({ length: 34 }, () => ({ u: rnd(), v: 0.28 + rnd() * 0.64, r: 0.035 + rnd() * 0.04, c: Math.floor(rnd() * 3) }));
      const ribbonAt = (u: number) => 0.62 + Math.sin(u * Math.PI * 2 * 5) * 0.05;
      const colorAt = (u: number, v: number): string => {
        // the sun at the crown: white-hot to gold
        if (v < 0.09) return v < 0.05 ? '#fffbe8' : '#ffe7a0';
        if (v < 0.13) return rnd() < 0.5 ? '#ffd866' : '#ffb84a';
        // blossoms: petals round a golden middle
        for (const b of blossoms) {
          let du = Math.abs(u - b.u);
          du = Math.min(du, 1 - du) * Math.max(0.3, Math.sin(v * Math.PI * 0.5)) * 2.6;
          const d = Math.hypot(du, v - b.v);
          if (d < b.r) {
            if (d < b.r * 0.35) return '#ffd866';
            const petal = Math.atan2(v - b.v, du) * 5;
            return Math.cos(petal) > -0.2 ? ['#ff6b8b', '#ef5dff', '#ff8a5c'][b.c] : '#fff1c9';
          }
        }
        // a rainbow ribbon waving round the dome
        const rb = v - ribbonAt(u);
        if (Math.abs(rb) < 0.045) return ['#ff6b8b', '#ffb84a', '#ffd866', '#a3f7bf', '#7fd8ff', '#ef5dff'][Math.min(5, Math.floor((rb + 0.045) / 0.015))];
        // rays swirling out of the sun: alternating warm bands, cooler near the foot of the dome
        const swirl = u * 12 + v * 2.6;
        const band = Math.floor(swirl) % 6;
        const warm = ['#ffd866', '#ffb84a', '#ff8a5c', '#ffd866', '#ff6b8b', '#fff1c9'];
        const cool = ['#a3f7bf', '#7fd8ff', '#ffd866', '#a3f7bf', '#ef5dff', '#fff1c9'];
        const pal = v < 0.55 ? warm : cool;
        // confetti: a few odd tiles
        if (rnd() < 0.04) return HAPPY[Math.floor(rnd() * HAPPY.length)];
        return pal[(band + 6) % 6];
      };
      // tesserae: rows of little tiles, fewer per row near the crown so they stay roughly square
      const rows = 46;
      for (let r = 0; r < rows; r++) {
        const v0 = r / rows;
        const v1 = (r + 1) / rows;
        const vm = (v0 + v1) / 2;
        const cols = Math.max(6, Math.round(180 * Math.sin(vm * Math.PI * 0.5)));
        const off = rnd();
        for (let c = 0; c < cols; c++) {
          const u0 = (c + off) / cols;
          const u1 = (c + off + 1) / cols;
          const um = ((u0 + u1) / 2) % 1;
          g.fillStyle = colorAt(um, vm);
          g.globalAlpha = 0.82 + rnd() * 0.18;
          const x0 = (u0 % 1) * w;
          const tw = (u1 - u0) * w;
          const y0 = v0 * h;
          const th = (v1 - v0) * h;
          const jx = (rnd() - 0.5) * 1.2;
          const jy = (rnd() - 0.5) * 1.2;
          g.fillRect(x0 + 1 + jx, y0 + 1 + jy, Math.max(1, tw - 2), Math.max(1, th - 2));
          // tiles crossing the seam wrap round
          if (x0 + tw > w) g.fillRect(x0 + 1 - w + jx, y0 + 1 + jy, Math.max(1, tw - 2), Math.max(1, th - 2));
        }
      }
      g.globalAlpha = 1;
      // a gold ring where the dome meets the cornice
      g.fillStyle = '#d9a73e';
      g.fillRect(0, h - 8, w, 8);
    });
    const domeR = R_IN - 0.1;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(domeR, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: glassTex, side: THREE.BackSide, fog: false }),
    );
    dome.position.set(0, ROT_H + 0.25, 0);
    rotunda.add(dome);
    customGeos.push(dome.geometry);
    // gold ribs down the dome, a ring at its foot, and a lantern at the top
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 16; k++) {
        const p = (k / 16) * (Math.PI / 2);
        pts.push(new THREE.Vector3(Math.sin(a) * Math.sin(p) * (domeR - 0.15), ROT_H + 0.25 + Math.cos(p) * (domeR - 0.15), Math.cos(a) * Math.sin(p) * (domeR - 0.15)));
      }
      const rib = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.09, 5), gold);
      rotunda.add(rib);
      customGeos.push(rib.geometry);
    }
    const footRing = new THREE.Mesh(new THREE.TorusGeometry(domeR - 0.2, 0.2, 6, 48), gold);
    footRing.rotation.x = Math.PI / 2;
    footRing.position.y = ROT_H + 0.3;
    rotunda.add(footRing);
    customGeos.push(footRing.geometry);
    const apex = ROT_H + 0.25 + domeR;
    const lantern = rAdd(new THREE.CylinderGeometry(1.1, 1.3, 0.8, 16), goldGlow, 0, apex - 0.55, 0);
    customGeos.push(lantern.geometry);

    // shafts of coloured light falling through the glass onto the floor
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const top = new THREE.Vector3(Math.sin(a) * 6.5, ROT_H + 8, Math.cos(a) * 6.5);
      const foot = new THREE.Vector3(Math.sin(a + 0.5) * 9.2, 0.02, Math.cos(a + 0.5) * 9.2);
      const len = top.distanceTo(foot);
      const col = new THREE.Color(PALETTE[i % PALETTE.length]);
      const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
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

    // ---- the sculpture: a castle made of the library. One box per game: the keep spirals up into a
    // spire (crowned with the game you've played most), the top genres each get a turret.
    {
      const items = [...all].sort((a, b) => (a.genre ?? '').localeCompare(b.genre ?? '') || a.title.localeCompare(b.title));
      const n = Math.max(1, items.length);
      const S = Math.max(2.0, Math.min(5.5, 6 - n / 60)); // fewer games, bigger boxes (a small library still towers)
      const bw = 0.17 * S;
      const bh = 0.24 * S;
      const bd = 0.05 * S;
      const PLINTH_H = 1.9; // the castle stands on a two-tier marble drum
      const caseMat = lam(0x2b2934);
      const genreCount = new Map<string, StoreItem[]>();
      items.forEach((i) => {
        const gk = i.genre?.trim() || 'Other';
        genreCount.set(gk, [...(genreCount.get(gk) ?? []), i]);
      });
      const top4 = n >= 32 ? [...genreCount.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 4) : [];
      const turretCap = Math.max(6, Math.round(n * 0.12));
      const inTurret = new Set<StoreItem>();
      const turretItems = top4.map(([gk, list]) => {
        const take = list.slice(0, turretCap);
        take.forEach((i) => inTurret.add(i));
        return { genre: gk, items: take };
      });
      const crownItem = [...items].sort((a, b) => b.playtimeMinutes - a.playtimeMinutes)[0];
      const keepItems = items.filter((i) => !inTurret.has(i) && i !== crownItem);
      // cover art for the first few hundred; the rest are coloured boxes in one instanced mesh
      let plateMesh: THREE.Mesh | null = null;
      const MAX_COVERS = 420;
      let covered = 0;
      const plain: Array<{ m: THREE.Matrix4; c: THREE.Color }> = [];
      const placeBox = (item: StoreItem, x: number, y: number, z: number, ry: number, tiltX = 0) => {
        if (covered < MAX_COVERS) {
          covered++;
          const face = getCoverMat(item, 0, 0xffffff);
          const m = rAdd(boxGeo(bw, bh, bd), [caseMat, caseMat, caseMat, caseMat, face, caseMat], x, y, z, ry);
          m.rotation.x = tiltX;
          heroToys.push({ obj: m, hit: { kind: 'item', item } });
          return;
        }
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, ry, 0, 'YXZ'));
        plain.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)), c: new THREE.Color(aisleColorByGenre.get(item.genre?.trim() ?? '') ?? 0xc9b79c) });
      };

      // the keep: a helix of boxes, tightening into a spire for its last quarter
      const nk = Math.max(1, keepItems.length);
      const perTurn = Math.max(9, Math.ceil((nk * bh * 1.04) / 13));
      const rk = Math.max(1.5, (perTurn * (bw + 0.03)) / (Math.PI * 2));
      const rise = (bh * 1.04) / perTurn;
      keepItems.forEach((item, i) => {
        const t = i / nk;
        const taper = t > 0.72 ? 1 - 0.78 * ((t - 0.72) / 0.28) : 1;
        const r = rk * taper;
        const th = (i * Math.PI * 2) / perTurn;
        placeBox(item, Math.sin(th) * r, PLINTH_H + bh / 2 + i * rise, Math.cos(th) * r, th);
      });
      const keepTop = PLINTH_H + bh + nk * rise;
      // a dark core so the spiral reads as a solid tower
      const coreH = PLINTH_H + nk * rise * 0.72;
      const core = rAdd(new THREE.CylinderGeometry(rk - bd, rk - bd, coreH, 20), lam(0x1c1a22), 0, coreH / 2, 0);
      customGeos.push(core.geometry);
      // the crown: the game you've played the most, huge, turning, haloed, on a gold needle
      if (crownItem) {
        const needle = rAdd(new THREE.CylinderGeometry(0.05, 0.12, apex - 2 - keepTop, 6), gold, 0, keepTop + (apex - 2 - keepTop) / 2, 0);
        customGeos.push(needle.geometry);
        const face = getCoverMat(crownItem, 0, 0xffffff);
        const cb = rAdd(boxGeo(bw * 2.4, bh * 2.4, bd * 2.4), [caseMat, caseMat, caseMat, caseMat, face, face], 0, keepTop + bh * 1.6, 0);
        crownBox = cb;
        heroToys.push({ obj: cb, hit: { kind: 'item', item: crownItem } });
        const halo = rAdd(new THREE.TorusGeometry(bh * 1.8, 0.08, 6, 32), goldGlow, 0, keepTop + bh * 1.6, 0);
        customGeos.push(halo.geometry);
        const crownLight = new THREE.PointLight(0xffe2a0, 18, 14, 1.2);
        crownLight.position.set(0, keepTop + bh * 1.6, 0);
        rotunda.add(crownLight);
        // a plate on the plinth: the one you actually played
        const plate = canvasTexture(256, 40, (g, w, h) => {
          px(g, '#1b1720', 0, 0, w, h);
          g.strokeStyle = '#d9a73e';
          g.lineWidth = 3;
          g.strokeRect(2, 2, w - 4, h - 4);
          g.fillStyle = '#ffd866';
          g.font = 'bold 13px monospace';
          g.textAlign = 'center';
          g.fillText('ON TOP: THE ONE YOU ACTUALLY PLAYED', w / 2, 17);
          g.fillStyle = '#f2eee4';
          g.font = 'bold 12px monospace';
          g.fillText(crownItem.title.toUpperCase().slice(0, 30), w / 2, 33);
        });
        plateMesh = rAdd(planeGeo(2.4, 0.38), new THREE.MeshBasicMaterial({ map: plate }), 0, 0.4, 0);
      }
      // the turrets, one per top genre, on the diagonals
      const rt = rk + 2.4;
      turretItems.forEach(({ genre, items: tItems }, ti) => {
        const a = Math.PI / 4 + (ti * Math.PI) / 2;
        const cx = Math.sin(a) * rt;
        const cz = Math.cos(a) * rt;
        const m = 6;
        const tr = Math.max(0.55, (m * (bw + 0.03)) / (Math.PI * 2));
        tItems.forEach((item, i) => {
          const row = Math.floor(i / m);
          const th = ((i % m) + (row % 2) * 0.5) * ((Math.PI * 2) / m);
          placeBox(item, cx + Math.sin(th) * tr, PLINTH_H + bh / 2 + row * bh * 1.04, cz + Math.cos(th) * tr, th);
        });
        const th = PLINTH_H + Math.ceil(tItems.length / m) * bh * 1.04;
        const col = aisleColorByGenre.get(genre) ?? 0xef5dff;
        const tCore = rAdd(new THREE.CylinderGeometry(tr - bd, tr - bd, th, 12), lam(0x1c1a22), cx, th / 2, cz);
        customGeos.push(tCore.geometry);
        const roof = rAdd(new THREE.ConeGeometry(tr + 0.25, tr * 2.6, 12), lam(col), cx, th + tr * 1.3, cz);
        customGeos.push(roof.geometry);
        const fin = rAdd(new THREE.SphereGeometry(0.14, 8, 6), gold, cx, th + tr * 2.6 + 0.1, cz);
        customGeos.push(fin.geometry);
        const pole = rAdd(new THREE.CylinderGeometry(0.025, 0.025, 1.4, 4), gold, cx, th + tr * 2.6 + 0.8, cz);
        customGeos.push(pole.geometry);
        const flagTex = canvasTexture(96, 32, (g, w, h) => {
          px(g, '#' + new THREE.Color(col).getHexString(), 0, 0, w, h);
          g.fillStyle = '#16171f';
          g.font = 'bold 12px monospace';
          g.textAlign = 'center';
          g.fillText(genre.toUpperCase().slice(0, 12), w / 2, 20);
        });
        const flag = rAdd(planeGeo(0.9, 0.3), new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide }), cx + 0.45, th + tr * 2.6 + 1.3, cz, a);
        void flag;
      });
      if (plain.length) {
        const inst = new THREE.InstancedMesh(boxGeo(bw, bh, bd), lam(0xffffff), plain.length);
        plain.forEach((p, i) => {
          inst.setMatrixAt(i, p.m);
          inst.setColorAt(i, p.c);
        });
        rotunda.add(inst);
      }
      // the plinth: marble drum, gold lip, the count carved round it
      sculptR = Math.max(rk + 1.5, turretItems.length ? rt + 2.2 : 0, 5);
      if (plateMesh) (plateMesh as THREE.Mesh).position.z = sculptR + 0.27;
      const carve = canvasTexture(1024, 32, (g, w, h) => {
        px(g, '#e9e2d4', 0, 0, w, h);
        g.fillStyle = '#7c6a4a';
        g.font = 'bold 16px monospace';
        g.textAlign = 'center';
        const sealedN = all.filter((i) => !i.played).length;
        for (let i = 0; i < 4; i++) g.fillText(`HERE STAND ${all.length} GAMES · ${sealedN} STILL SEALED ·`, ((i + 0.5) / 4) * w, 22);
      });
      const LOW_H = 0.7;
      const upperR = sculptR - 0.9;
      const plinth = rAdd(new THREE.CylinderGeometry(sculptR, sculptR + 0.25, LOW_H, 48), [lam(0xffffff, { map: carve }), marble(sculptR, sculptR), darkMarble], 0, LOW_H / 2, 0);
      customGeos.push(plinth.geometry);
      const upper = rAdd(new THREE.CylinderGeometry(upperR, upperR + 0.1, PLINTH_H - LOW_H, 48), [marble(upperR * 2, 1.2), marble(upperR, upperR), darkMarble], 0, LOW_H + (PLINTH_H - LOW_H) / 2, 0);
      customGeos.push(upper.geometry);
      [
        [sculptR, LOW_H],
        [upperR, PLINTH_H],
      ].forEach(([rr, yy]) => {
        const lip = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.08, 4, 64), gold);
        lip.rotation.x = Math.PI / 2;
        lip.position.y = yy;
        rotunda.add(lip);
        customGeos.push(lip.geometry);
      });
    }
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
    const eFloor = eAdd(wedgeFloorGeo, lam(0xffffff, { map: baseCarpet }), 0, 0, 0);
    const eCeil = eAdd(wedgeCeilGeo, lam(0xffffff, { map: baseCeil }), 0, WEDGE_H, 0);
    void eFloor;
    void eCeil;

    // Converging side walls along ±22.5° from APOTHEM_IN to APOTHEM_OUT
    const sideLen = R_OUT - R_IN;
    const midR = (R_IN + R_OUT) / 2;
    [-1, 1].forEach((sd) => {
      const a = sd * (Math.PI / 8);
      const wx = Math.sin(a) * midR;
      const wz = Math.cos(a) * midR;
      const ry = a - sd * (Math.PI / 2); // faces inward into the Entry Wedge
      eAdd(planeGeo(sideLen, WEDGE_H - WAINSCOT - 0.06), lam(0xffffff, { map: repeatOf(basePaint, sideLen / 1.2, 1.5) }), wx, WAINSCOT + 0.06 + (WEDGE_H - WAINSCOT - 0.06) / 2, wz, ry);
      eAdd(planeGeo(sideLen, 0.06), lam(0xd9a73e), wx, WAINSCOT + 0.03, wz, ry);
      eAdd(planeGeo(sideLen, WAINSCOT), lam(0xffffff, { map: repeatOf(baseWains, sideLen / 0.4, 1) }), wx, WAINSCOT / 2, wz, ry);
    });
    // Outer South wall (z = APOTHEM_OUT, flush with Lobby far wall!) with centered 1.6m opening
    const outW = 2 * APOTHEM_OUT * Math.tan(Math.PI / 8);
    const sW = (outW - 1.6) / 2;
    [-1, 1].forEach((sd) => {
      const cx = sd * (0.8 + sW / 2);
      eAdd(planeGeo(sW, WEDGE_H - WAINSCOT - 0.06), lam(0xffffff, { map: repeatOf(basePaint, sW / 1.2, 1.5) }), cx, WAINSCOT + 0.06 + (WEDGE_H - WAINSCOT - 0.06) / 2, APOTHEM_OUT, Math.PI);
      eAdd(planeGeo(sW, 0.06), lam(0xd9a73e), cx, WAINSCOT + 0.03, APOTHEM_OUT, Math.PI);
      eAdd(planeGeo(sW, WAINSCOT), lam(0xffffff, { map: repeatOf(baseWains, sW / 0.4, 1) }), cx, WAINSCOT / 2, APOTHEM_OUT, Math.PI);
    });
    eAdd(planeGeo(1.6, WEDGE_H - 2.15), lam(0xffffff, { map: repeatOf(basePaint, 1.3, 0.5) }), 0, 2.15 + (WEDGE_H - 2.15) / 2, APOTHEM_OUT, Math.PI);

    // Recessed perspective-guiding ceiling light strips funneling your gaze toward the Rotunda!
    const stripM = new THREE.MeshBasicMaterial({ color: 0xfff5dc, fog: false });
    [APOTHEM_IN + 2.5, APOTHEM_IN + 6, APOTHEM_IN + 9.5, APOTHEM_IN + 13].forEach((rz) => {
      const t = eAdd(planeGeo(1.2, 0.45), stripM, 0, WEDGE_H - 0.01, rz);
      t.rotation.x = Math.PI / 2;
    });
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
    nAdd(wedgeFloorGeo, darkFloor, 0, 0, 0);
    nAdd(wedgeCeilGeo, new THREE.MeshBasicMaterial({ color: 0x0d0c1c, fog: false }), 0, WEDGE_H, 0);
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
    [-1, 1].forEach((sd) => {
      nAdd(planeGeo(sW, WEDGE_H), darkWall, sd * (0.65 + sW / 2), WEDGE_H / 2, APOTHEM_OUT, Math.PI);
    });
    nAdd(planeGeo(1.3, WEDGE_H - 2.1), darkWall, 0, 2.1 + (WEDGE_H - 2.1) / 2, APOTHEM_OUT, Math.PI);
  }

  // ============================================================================
  // 5. SIX WEDGE-SHAPED YEAR ROOMS (Sectors 1,2,3 West & 5,6,7 East)
  // ============================================================================
  const buildYearWedge = (ri: number) => {
    const bucket = buckets[ri];
    const year = bucket.label;
    const ang = YEAR_ANGLES[ri];
    const depth = N > 1 ? ri / (N - 1) : 0;
    const era: 'receiving' | 'clearance' | 'archive' = depth < 0.25 ? 'receiving' : depth < 0.65 ? 'clearance' : 'archive';
    roomEras.push(era);
    const f = N > 1 ? (maxFade * ri) / (N - 1) : 0;

    const room = new THREE.Group();
    room.position.set(0, 0, CZ);
    room.rotation.y = ang;
    scene.add(room);
    rooms.push(room);

    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    /** Transform wedge-local (lx, lz) into world (wx, wz) for collision & Bob/pedestal placement. */
    const toWorld = (lx: number, lz: number): [number, number] => [lx * cosA + lz * sinA, CZ - lx * sinA + lz * cosA];

    // what's built goes into `into`: the room itself for its walls, or one of its bands (shifted out by zShift)
    let into: THREE.Object3D = room;
    let zShift = 0;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      into.add(m);
      return m;
    };
    const box = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0) =>
      add(boxGeo(w, h, d), mat, x, y, z, ry);
    const blockLocal = (lx: number, lz: number, hw: number, hd: number, ry = 0) => {
      const [wx, wz] = toWorld(lx, lz + zShift);
      addOBB(wx, wz, hw, hd, ang + ry);
    };

    const bought = bucket.items;
    const sealed = bought.filter((i) => !i.played);
    const stock = sealed.length ? sealed : all.filter((i) => !i.played).slice(0, 24);
    if (!stock.length) stock.push(...all.slice(0, 24));

    const genreCounts = new Map<string, number>();
    (sealed.length ? sealed : bought).forEach((item) => {
      const g = item.genre?.trim();
      if (g) genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
    });
    const topGenre = [...genreCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Mixed';
    const genreHex = aisleColorByGenre.get(topGenre) ?? 0xef5dff;
    const genreCol = new THREE.Color(genreHex);
    const genreTintAmt = 0.28 * (1 - f * 0.35);
    roomGenreColors.push(genreHex);

    const paint = ft(basePaint, f);
    const wains = ft(baseWains, f);
    const stripeM = lam(fc(genreHex, f * 0.85));
    const paintM = (len: number, h: number) => lam(0xffffff, { map: repeatOf(paint, len / 1.2, h / 1.2) });

    // Wedge floor & ceiling
    add(wedgeFloorGeo, lam(0xffffff, { map: ft(baseCarpet, f) }), 0, 0, 0);
    add(wedgeCeilGeo, lam(0xffffff, { map: ft(baseCeil, f) }), 0, WEDGE_H, 0);

    // Outer faceted wall (z = APOTHEM_OUT, width ~10.44m, facing inward = Math.PI)
    const outW = 2 * APOTHEM_OUT * Math.tan(Math.PI / 8);
    add(planeGeo(outW, WEDGE_H - WAINSCOT - 0.06), paintM(outW, WEDGE_H - WAINSCOT), 0, WAINSCOT + 0.06 + (WEDGE_H - WAINSCOT - 0.06) / 2, APOTHEM_OUT, Math.PI);
    add(planeGeo(outW, 0.06), stripeM, 0, WAINSCOT + 0.03, APOTHEM_OUT, Math.PI);
    add(planeGeo(outW, WAINSCOT), lam(0xffffff, { map: repeatOf(wains, outW / 0.4, 1) }), 0, WAINSCOT / 2, APOTHEM_OUT, Math.PI);

    // Radial side walls along ±22.5°, each with an open Ring Doorway at r ∈ [R_RING - RING_DOOR_HALF, R_RING + RING_DOOR_HALF]
    const drawRadialWall = (sd: -1 | 1) => {
      const a = sd * (Math.PI / 8);
      const ry = a - sd * (Math.PI / 2);
      const d0 = R_RING - RING_DOOR_HALF;
      const d1 = R_RING + RING_DOOR_HALF;
      const seg = (rA: number, rB: number) => {
        const len = rB - rA;
        const rm = (rA + rB) / 2;
        const wx = Math.sin(a) * rm;
        const wz = Math.cos(a) * rm;
        add(planeGeo(len, WEDGE_H - WAINSCOT - 0.06), paintM(len, WEDGE_H - WAINSCOT), wx, WAINSCOT + 0.06 + (WEDGE_H - WAINSCOT - 0.06) / 2, wz, ry);
        add(planeGeo(len, 0.06), stripeM, wx, WAINSCOT + 0.03, wz, ry);
        add(planeGeo(len, WAINSCOT), lam(0xffffff, { map: repeatOf(wains, len / 0.4, 1) }), wx, WAINSCOT / 2, wz, ry);
      };
      seg(R_IN, d0);
      seg(d1, R_OUT);
      // Header over the radial doorway
      const mx = Math.sin(a) * R_RING;
      const mz = Math.cos(a) * R_RING;
      add(planeGeo(d1 - d0, WEDGE_H - 2.15), paintM(d1 - d0, WEDGE_H - 2.15), mx, 2.15 + (WEDGE_H - 2.15) / 2, mz, ry);
      // Neighbor year sign above the radial doorway (including non-Euclidean folded neighbors!)
      const nextIdx = (ri + (sd < 0 ? 1 : N - 1)) % N;
      const nt = canvasTexture(72, 18, (g, w, h) => {
        px(g, '#b08a58', 0, 0, w, h);
        g.fillStyle = '#1b1c22';
        g.font = 'bold 11px monospace';
        g.textAlign = 'center';
        g.fillText(`${years[nextIdx]} >`, w / 2, 13);
      });
      add(planeGeo(0.74, 0.2), lam(fc(0xffffff, f), { map: nt }), mx - Math.cos(a) * sd * 0.04, 2.34, mz + Math.sin(a) * sd * 0.04, ry);
    };
    drawRadialWall(-1);
    drawRadialWall(1);

    // One band of the room: the old room's layout (laid out from BAND_IN), built twice, the second further out
    const fill = (band: number) => {
    // Ceiling troffers (era-specific flicker)
    const tubeOnHex = new THREE.Color(0xfffbf0).lerp(new THREE.Color(0xe9e4f2), f).lerp(genreCol, genreTintAmt * 0.65).getHex();
    const tubeOffHex = fc(0xb8b4a0, f);
    const tubeOn = new THREE.MeshBasicMaterial({ color: tubeOnHex, fog: false });
    const tubeOff = new THREE.MeshBasicMaterial({ color: tubeOffHex });
    const deadChance = era === 'receiving' ? 0.04 : era === 'clearance' ? 0.16 + f * 0.2 : 0.32 + f * 0.35;
    let flickCount = 0;
    const maxFlick = era === 'receiving' ? 0 : era === 'clearance' ? 1 : 2;
    [
      [0, 6.8],
      [-1.8, 10.6],
      [1.8, 10.6],
    ].forEach(([tx, tz]) => {
      let mat: THREE.MeshBasicMaterial;
      if (rnd() < deadChance) mat = tubeOff;
      else if (flickCount < maxFlick && rnd() < (era === 'archive' ? 0.45 : 0.25)) {
        flickCount++;
        mat = new THREE.MeshBasicMaterial({ color: tubeOnHex, fog: false });
        flickers.push({ mat, on: tubeOnHex, off: tubeOffHex, room, phase: rnd() * 20, rate: era === 'archive' ? 7.5 : 3.2, harsh: era === 'archive' });
      } else mat = tubeOn;
      const t = add(planeGeo(1.2, 0.55), mat, tx, WEDGE_H - 0.01, tz);
      t.rotation.x = Math.PI / 2;
    });
    if (era === 'archive') {
      const hole = add(planeGeo(0.62, 0.62), new THREE.MeshBasicMaterial({ color: 0x0c0b12 }), 1.2, WEDGE_H - 0.004, 8.2);
      hole.rotation.x = Math.PI / 2;
      const ajar = box(0.6, 0.025, 0.6, lam(fc(0xcac4b2, f)), 1.26, WEDGE_H - 0.03, 8.26, 0.28);
      ajar.rotation.z = 0.16;
    }

    // Stock helpers
    const caseM = lam(fc(0x3a3644, f));
    const coverTint = new THREE.Color(0xffffff).lerp(new THREE.Color(0xc4bdd0), f * 0.85).getHex();
    const gameBox = (item: StoreItem, x: number, y: number, z: number, ry: number, scale = 1) => {
      const face = getCoverMat(item, f, coverTint);
      return box(0.17 * scale, 0.24 * scale, 0.04 * scale, [caseM, caseM, caseM, caseM, face, caseM], x, y + 0.12 * scale, z, ry);
    };
    const cartonTex = canvasTexture(32, 24, (g, w) => {
      px(g, '#b08a58', 0, 0, w, 24);
      px(g, '#c8a46a', 0, 10, w, 4);
      g.fillStyle = '#3a2614';
      g.font = 'bold 8px monospace';
      g.fillText(year.slice(0, 4), 6, 22);
    });
    const cartonM = lam(fc(0xffffff, f * 0.8), { map: ft(cartonTex, f) });
    const carton = (x: number, y: number, z: number, ry: number) => box(0.5, 0.36, 0.4, cartonM, x, y + 0.18, z, ry);

    // Era-specific wedge shelving (keeps r ∈ [8.1, 10.1] radial ring completely clear for the Inchworm!)
    const peg = ft(basePeg, f);
    const lamTex = ft(baseLam, f);
    let k = 0;
    const placeGondola = (gx: number, gz: number, ry = 0, tiers = 5, L = 2.1) => {
      const H = 0.2 + tiers * 0.36 - 0.1;
      const g = new THREE.Group();
      g.position.set(gx, 0, gz);
      g.rotation.y = ry;
      into.add(g);
      const gMesh = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, rY = 0) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.rotation.y = rY;
        g.add(m);
        return m;
      };
      gMesh(boxGeo(0.5, H, L), lam(0xffffff, { map: repeatOf(peg, L / 0.5, H / 0.5) }), 0, H / 2, 0);
      gMesh(boxGeo(0.92, H + 0.05, 0.06), lam(fc(0x5d5a68, f)), 0, (H + 0.05) / 2, L / 2 + 0.03);
      blockLocal(gx, gz, 0.48, L / 2 + 0.06, ry);
      // Data-driven density: sparse years leave more empty pegboard!
      const emptyChance = Math.min(0.82, Math.max(0.1 + f * 0.3, 1 - sealed.length / 18));
      for (let sh = 0; sh < tiers; sh++) {
        const y = 0.2 + sh * 0.36;
        gMesh(boxGeo(0.9, 0.03, L), lam(0xffffff, { map: repeatOf(lamTex, 1, L / 0.6) }), 0, y, 0);
        [-1, 1].forEach((side) => {
          for (let b = 0; b < 9; b++) {
            if (rnd() < emptyChance) continue;
            const item = stock[k++ % stock.length];
            const bz = -L / 2 + 0.15 + b * 0.22;
            const m = gameBox(item, 0, 0, 0, side > 0 ? Math.PI / 2 : -Math.PI / 2);
            into.remove(m);
            m.position.set(side * 0.4, y + 0.015 + 0.12, bz);
            g.add(m);
          }
        });
      }
      return g;
    };

    // Hanging genre-tinted Aisle Sign inside the wedge
    const signHex = '#' + genreCol.getHexString();
    if (band === 0) {
    const signM = new THREE.MeshBasicMaterial({ map: ft(aisleSignTexture(`AISLE ${year}`, signHex), f * 0.85) });
    const sign = add(planeGeo(1.15, 0.42), signM, 0, 2.24, 7.2, Math.PI);
    // its back, so it reads the right way round from deeper in the room too
    const signBack = new THREE.Mesh(planeGeo(1.15, 0.42), signM);
    signBack.rotation.y = Math.PI;
    sign.add(signBack);
    sign.rotation.z = f * 0.12 * (ri % 2 === 0 ? 1 : -1);
    [-0.42, 0.42].forEach((dx) => box(0.012, WEDGE_H - 2.45, 0.012, lam(0x8a8794), dx, (2.45 + WEDGE_H) / 2, 7.2));
    }

    if (era === 'receiving') {
      // Open Staging Wedge: single right-side shelf + angled shrink-wrapped staging pallet + overhead pennants
      placeGondola(2.4, 11.1, 0.32, 5, 2.0);
      const sx = -2.3;
      const sz = 11.1;
      const sry = -0.25;
      blockLocal(sx, sz, 0.6, 0.55, sry);
      box(1.1, 0.12, 1.0, lam(fc(0x9a7a52, f)), sx, 0.06, sz, sry);
      for (let i = 0; i < 2; i++) {
        carton(sx - 0.24, 0.12 + i * 0.36, sz, sry);
        carton(sx + 0.26, 0.12 + i * 0.36, sz, sry + 0.08);
      }
      box(1.12, 0.76, 0.86, new THREE.MeshLambertMaterial({ color: 0xe8f0f4, transparent: true, opacity: 0.3, depthWrite: false }), sx, 0.5, sz, sry);
      // Pennant banner strung across the wedge
      box(4.6, 0.012, 0.012, lam(0x2a2a30), 0, 2.42, 6.4);
      const cols = [0x46ff8a, 0xffd866, 0xef5dff, 0x5ad7ff];
      for (let i = 0; i < 9; i++) {
        const flag = add(sharedFlagGeo, lam(fc(cols[i % cols.length], f)), -2.0 + i * 0.5, 2.27, 6.4);
        flag.rotation.x = Math.PI;
      }
    } else if (era === 'clearance') {
      // Chevron-angled clearance islands flanking the outer bay + Bargain Dump Bin
      placeGondola(-2.5, 11.0, -0.35, 5, 2.0);
      placeGondola(2.5, 11.0, 0.35, 5, 2.0);
      const bx = -1.6;
      const bz = 7.3;
      blockLocal(bx, bz, 0.48, 0.36, 0.2);
      const binCarton = lam(fc(0xb08a58, f));
      const binRim = lam(fc(0xc92a2a, f));
      box(0.92, 0.58, 0.04, binCarton, bx, 0.29, bz + 0.32);
      box(0.92, 0.58, 0.04, binCarton, bx, 0.29, bz - 0.32);
      box(0.04, 0.58, 0.64, binCarton, bx - 0.44, 0.29, bz);
      box(0.04, 0.58, 0.64, binCarton, bx + 0.44, 0.29, bz);
      box(0.96, 0.06, 0.68, binRim, bx, 0.59, bz);
      box(0.86, 0.36, 0.58, lam(fc(0x524538, f)), bx, 0.2, bz);
      for (let i = 0; i < 6; i++) {
        const m = gameBox(stock[k++ % stock.length], bx - 0.25 + (i % 3) * 0.24, 0.44, bz - 0.1 + Math.floor(i / 3) * 0.22, (rnd() - 0.5) * 1.4, 1.15);
        m.rotation.x = -0.55;
      }
      const saleTex = canvasTexture(96, 56, (g, w, h) => {
        px(g, '#ffd866', 0, 0, w, h);
        px(g, '#c92a2a', 0, 0, w, 20);
        g.fillStyle = '#fffdf5';
        g.font = 'bold 12px monospace';
        g.textAlign = 'center';
        g.fillText('CLEARANCE', w / 2, 14);
        g.fillStyle = '#c92a2a';
        g.font = 'bold 18px monospace';
        g.fillText('80% OFF!', w / 2, 39);
        g.fillStyle = '#1b1c22';
        g.font = 'bold 9px monospace';
        g.fillText(`ALL ${year}`, w / 2, 51);
      });
      add(planeGeo(0.76, 0.44), lam(fc(0xffffff, f * 0.6), { map: ft(saleTex, f * 0.7), side: THREE.DoubleSide }), 1.8, 2.24, 7.6, Math.PI);
    } else {
      // Archive Vault: taller 6-tier radial stacks + concrete pilasters + steel ceiling beam + cobwebs + dust bunnies
      placeGondola(-2.45, 11.0, -0.22, 6, 2.1);
      placeGondola(2.45, 11.0, 0.22, 6, 2.1);
      const concrete = lam(fc(0x8a8690, f));
      const steelBeam = lam(fc(0x4a4852, f));
      box(0.32, WEDGE_H, 0.32, concrete, -3.9, WEDGE_H / 2, 12.2);
      box(0.32, WEDGE_H, 0.32, concrete, 3.9, WEDGE_H / 2, 12.2);
      box(6.4, 0.24, 0.22, steelBeam, 0, WEDGE_H - 0.12, 10.6);
      // Corner cobwebs & dust bunnies
      [-4.6, 4.6].forEach((wx) => {
        add(planeGeo(0.68, 0.68), cobwebMat, wx, WEDGE_H - 0.34, APOTHEM_OUT - 0.04 - zShift, Math.PI);
      });
      const bunnyMat = lam(fc(0xb8b2c4, f));
      [
        [-3.2, 12.2],
        [3.3, 12.2],
        [-1.8, 12.3],
      ].forEach(([dx, dz]) => {
        for (let p = 0; p < 3; p++) {
          const r = 0.045 + rnd() * 0.035;
          const puff = add(sharedBunnyGeo, bunnyMat, dx + (rnd() - 0.5) * 0.14, r * 0.7, dz + (rnd() - 0.5) * 0.14);
          puff.scale.setScalar(r);
        }
      });
    }

    // the outer band only: the room's poster on the far wall and its rescue pedestal
    if (band === 1) {
    // CLASS OF {year} Poster on the outer wall
    const unopenedCents = sealed.reduce((t, i) => t + (i.priceCents ?? 0), 0);
    const oldest = [...sealed].filter((i) => i.releaseDate).sort((a, b) => a.releaseDate!.localeCompare(b.releaseDate!))[0];
    const crown =
      [...sealed].filter((i) => i.metacritic).sort((a, b) => (b.metacritic ?? 0) - (a.metacritic ?? 0))[0] ??
      oldest ??
      stock[0];
    {
      const posterTex = canvasTexture(160, 210, (g, w, h) => {
        const bg = era === 'receiving' ? '#132436' : era === 'clearance' ? '#fff2b8' : '#e5ddc4';
        const border = era === 'receiving' ? '#46ff8a' : era === 'clearance' ? '#c92a2a' : '#5e5648';
        const headCol = era === 'receiving' ? '#ffd866' : era === 'clearance' ? '#c92a2a' : '#2f2b26';
        const bodyCol = era === 'receiving' ? '#f4f0e4' : '#1f1d1a';
        px(g, bg, 0, 0, w, h);
        g.strokeStyle = border;
        g.lineWidth = 6;
        g.strokeRect(5, 5, w - 10, h - 10);
        g.fillStyle = border;
        g.fillRect(10, 12, w - 20, 22);
        g.fillStyle = era === 'receiving' ? '#0e1b28' : '#fffdf5';
        g.font = 'bold 11px monospace';
        g.textAlign = 'center';
        g.fillText(era === 'receiving' ? 'NEW ARRIVALS' : era === 'clearance' ? 'CLEARANCE ANNEX' : 'ARCHIVE VAULT', w / 2, 27);
        g.fillStyle = headCol;
        g.font = year.length > 4 ? 'bold 22px monospace' : 'bold 34px monospace';
        g.fillText(year, w / 2, 68);
        g.fillStyle = bodyCol;
        g.font = 'bold 10px monospace';
        g.fillText(`TOP: ${topGenre.toUpperCase().slice(0, 14)}`, w / 2, 96);
        g.fillText(`${sealed.length} SEALED / ${bought.length} TOTAL`, w / 2, 116);
        g.fillText(`$${Math.round(unopenedCents / 100)} UNOPENED`, w / 2, 136);
        g.fillStyle = headCol;
        g.font = 'bold 9px monospace';
        g.fillText(era === 'archive' ? 'OLDEST RELIC:' : 'CROWN JEWEL:', w / 2, 166);
        g.fillStyle = bodyCol;
        g.font = 'bold 10px monospace';
        g.fillText((crown?.title.split(':')[0] ?? 'MYSTERY BOX').toUpperCase().slice(0, 17), w / 2, 184);
      });
      const poster = add(planeGeo(0.95, 1.24), lam(fc(0xffffff, f * 0.65), { map: ft(posterTex, f * 0.8) }), 1.25, 1.58, APOTHEM_OUT - 0.02 - zShift, Math.PI);
      if (era === 'archive') poster.rotation.z = 0.08;
    }

    // Calacatta Marble Hero Rescue Display Pedestal at the outer focal center of the wedge (z = 11.4, facing Rotunda!)
    if (crown) {
      const hx = 0;
      const hz = 11.4;
      blockLocal(hx, hz, 0.32, 0.32, 0);
      const plinth = lam(fc(0x262430, f * 0.7));
      const trimCol = new THREE.Color(genreHex).lerp(DUST, f * 0.45).getHex();
      const trimGlow = new THREE.MeshBasicMaterial({ color: trimCol, fog: false });
      const standGroup = new THREE.Group();
      standGroup.position.set(hx, 0, hz);
      standGroup.rotation.y = Math.PI; // faces inward toward the Rotunda doorway
      into.add(standGroup);

      const fallback = new THREE.Group();
      standGroup.add(fallback);
      const fbPart = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        fallback.add(m);
      };
      fbPart(boxGeo(0.48, 0.08, 0.48), plinth, 0, 0.04, 0);
      fbPart(boxGeo(0.38, 0.82, 0.38), plinth, 0, 0.49, 0);
      fbPart(boxGeo(0.4, 0.03, 0.4), lam(fc(0x4b1d2f, f * 0.6)), 0, 0.945, 0);
      pedestalSlots.push({ group: standGroup, fallback });

      const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        standGroup.add(m);
      };
      part(boxGeo(0.42, 0.025, 0.42), trimGlow, 0, 0.945, 0);
      const badgeTex = canvasTexture(96, 64, (g, w, h) => {
        px(g, '#16171f', 0, 0, w, h);
        g.strokeStyle = '#' + new THREE.Color(trimCol).getHexString();
        g.lineWidth = 4;
        g.strokeRect(3, 3, w - 6, h - 6);
        g.fillStyle = '#' + new THREE.Color(trimCol).getHexString();
        g.font = 'bold 11px monospace';
        g.textAlign = 'center';
        g.fillText('RESCUE ME', w / 2, 19);
        g.fillStyle = '#f4f0e4';
        g.font = 'bold 10px monospace';
        g.fillText(crown.metacritic ? `SCORE ${crown.metacritic}` : era === 'archive' ? 'OLDEST SEALED' : `TOP ${year.slice(0, 4)}`, w / 2, 36);
        g.fillStyle = '#ffd866';
        g.font = 'bold 9px monospace';
        g.fillText('CLICK TO PICK', w / 2, 53);
      });
      part(planeGeo(0.3, 0.2), new THREE.MeshBasicMaterial({ map: badgeTex }), 0, 0.56, 0.215);

      const heroBox = gameBox(crown, 0, 0, 0, 0, 1.85);
      into.remove(heroBox);
      heroBox.position.set(0, 1.24, 0);
      standGroup.add(heroBox);
      heroStands.push({ box: heroBox, room, baseY: 1.24, phase: ri * 1.3 });
      heroToys.push({ obj: standGroup, hit: { kind: 'item', item: crown } });
    }
    }

    };
    for (let band = 0; band < 2; band++) {
      const g = new THREE.Group();
      zShift = APOTHEM_IN - BAND_IN + band * BAND;
      g.position.z = zShift;
      room.add(g);
      into = g;
      fill(band);
    }
    into = room;
    zShift = 0;

    // Floating dust motes inside the wedge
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

  for (let i = 0; i < N; i++) buildYearWedge(i);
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
    fade: (ri) => (N > 1 ? (maxFade * ri) / (N - 1) : 0),
    dusty: fc,
    rnd,
    obstacles,
    zOffset: -BACKLOG_LOBBY_D,
    lane: { x: 0, z0: CZ + APOTHEM_IN, z1: CZ - APOTHEM_OUT },
    ring: { cx: 0, cz: CZ, r: R_RING, sectorAngles: YEAR_ANGLES.slice(0, N) },
    planetariumAt: { backZ: CZ - APOTHEM_OUT, doorX: 0 },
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
    // 1. Axis-aligned prop obstacles (Lobby props, Madame Poussière, Inchworm foot, Planetarium walls)
    for (let i = 0; i < obstacles.length; i++) {
      const [x0, x1, z0, z1] = obstacles[i];
      if (x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1) return true;
    }
    // 2. Oriented prop obstacles (angled gondolas, pallets, Hero pedestals)
    for (let i = 0; i < obbs.length; i++) {
      const o = obbs[i];
      const dx = x - o.cx;
      const dz = z - o.cz;
      const lx = dx * o.cos - dz * o.sin;
      const lz = dx * o.sin + dz * o.cos;
      if (Math.abs(lx) < o.hw + r && Math.abs(lz) < o.hd + r) return true;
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

    // Outer octagonal ring wall (open only at South Lobby arch & North Planetarium arch)
    if (apothemDist > APOTHEM_OUT - r) {
      const isSouthArch = sector === 0 && Math.abs(x) < 0.42 && hall2T >= 0.5;
      const isNorthArch = Math.abs(sector) === 4 && Math.abs(x) < 0.62;
      if (!isSouthArch && !isNorthArch) return true;
    }

    // the sculpture: walk round it
    if (dist < sculptR + r) return true;
    // Inner Rotunda octagonal wall: through a doorway only, and a grand door only once it's open
    if (Math.abs(apothemDist - APOTHEM_IN - 0.15) < 0.2 + r) {
      if (Math.abs(localAng) >= (GRAND_DOOR_HALF - 0.12) / APOTHEM_IN) return true;
      if (Math.abs(sector) !== 4) {
        const yi = sector === 0 ? -2 : YEAR_ANGLES.findIndex((ya) => Math.abs(wrapAngle(ya - sector * (Math.PI / 4))) < 0.01);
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
        if (!(isYearRoom && inRingDoor)) return true;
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
  const lobbyPool = new THREE.PointLight(0xf6edd8, 5.5, 11);
  lobbyPool.position.set(0, ROOM.h - 0.3, -BACKLOG_LOBBY_D / 2);
  scene.add(lobbyPool);
  const rotundaPool = new THREE.PointLight(0xffeec8, 34, 46, 1);
  rotundaPool.position.set(0, ROT_H + 4, CZ);
  scene.add(rotundaPool);
  // light through the stained glass: four coloured lamps high in the dome
  ['#ef5dff', '#5ac8fa', '#ffd866', '#a3f7bf'].forEach((c, i) => {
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
    if (at === shown) return;
    shown = at;
    toyBox.focus(Math.max(0, at));
    const fh = at < 0 ? 0.12 : N > 1 ? (maxFade * at) / (N - 1) : 0;
    const fog = scene.fog as THREE.Fog;
    // the rotunda and its halls see a long way; the year rooms get dustier the deeper they are
    fog.near = at < 0 ? 30 : 14 - fh * 6;
    fog.far = at < 0 ? 120 : 46 - fh * 16;
    if (at >= 0) {
      const a = YEAR_ANGLES[at];
      const gCol = new THREE.Color(roomGenreColors[at] ?? 0xef5dff);
      wedgePool.intensity = 14;
      wedgePool.color.setHex(0xfff4e0).lerp(new THREE.Color(0xe9e4f2), fh).lerp(gCol, 0.28 * (1 - fh * 0.35));
      wedgePool.position.set(Math.sin(a) * (APOTHEM_IN + BAND), WEDGE_H - 0.3, CZ + Math.cos(a) * (APOTHEM_IN + BAND));
    } else {
      wedgePool.intensity = 8;
      wedgePool.color.setHex(0xfff2dc);
      wedgePool.position.set(0, WEDGE_H - 0.3, CZ + APOTHEM_IN + 7);
    }
  };
  focus(BACKLOG_ENTRY[1], BACKLOG_ENTRY[0]);

  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 140);
  camera.position.set(BACKLOG_ENTRY[0], 1.6, BACKLOG_ENTRY[1]);
  camera.lookAt(0, 1.35, -BACKLOG_LOBBY_D);

  return {
    scene,
    camera,
    year: years[0],
    years,
    bounds: [-R_OUT - 1, R_OUT + 1, CZ - APOTHEM_OUT - toyBox.extraDepth, 0],
    exitPoint: toyBox.exitPoint,
    obstacles,
    exits,
    toys: [...toyBox.toys, ...heroToys],
    blocked,
    portal,
    roomOf,
    checkIn,
    isCheckedIn: () => checkedIn,
    reception,
    focus,
    update(dt, t) {
      if (portalCooldown > 0) portalCooldown = Math.max(0, portalCooldown - dt);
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
        // heavy doors: slow to start, slow to stop
        d.t = d.target > d.t ? Math.min(1, d.t + dt * 0.7) : Math.max(0, d.t - dt * 0.8);
        const e = d.t * d.t * (3 - 2 * d.t) * 1.42;
        // into the room they lead to; the entrance swings into the rotunda
        const sgn = d.yi === -2 ? -1 : 1;
        d.left.rotation.y = -e * sgn;
        d.right.rotation.y = e * sgn;
      }
      if (crownBox) crownBox.rotation.y = t * 0.6;
      if (rotunda.visible) shafts.forEach((sh) => (sh.mat.opacity = sh.base * (0.75 + 0.25 * Math.sin(t * 0.7 + sh.phase))));
      if (bobDoorPivot && bobDoorT !== bobDoorTarget) {
        bobDoorT = bobDoorTarget > bobDoorT ? Math.min(1, bobDoorT + dt * 1.8) : Math.max(0, bobDoorT - dt * 1.4);
        bobDoorPivot.rotation.y = bobDoorT * bobDoorT * (3 - 2 * bobDoorT) * 1.45;
      }
      if (paneSlider && paneT !== paneTarget) {
        paneT = paneTarget > paneT ? Math.min(1, paneT + dt * 1.6) : Math.max(0, paneT - dt * 1.6);
        paneSlider.position.x = paneT * paneT * (3 - 2 * paneT) * PANE_OPEN;
      }
      toyBox.update(dt, t);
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
        wedgePool.intensity = 14 * pulse;
      }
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
      disposeScene(scene);
    },
  };
}
