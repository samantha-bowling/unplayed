import * as THREE from 'three';
import { BACK_LEDGES, buildShelfEnd, CASE_ON_LEDGE, END, LEDGES, type EndSide } from './shelfEnds';
import { SPINE_KINDS, SPINE_LIFT, GLASS_SHINE, STORE_MOOD, buildLot, floorShade, spineGeometry, spineTexture, windowSpill } from './storeDetail';
import type { BacklogStage } from './backlog';
import type { FortuneStep } from './backlogToys';
import { playClip, stopPlaceSound, updatePlaceSound, walkedOn } from '../engine/placeSound';
import { walkStep, type WalkInput } from '../engine/walk';
import type { FoundFigure } from './moonSet';
import { disposeScene, HI_RES_LAYER, hiResUniforms, type Stage } from '../engine/pixelRenderer';
import { drawCard as drawCardArt, H as CARD_H, SIGNATURE_FONT, W as CARD_W } from '../ui/cardArt';
import type { Membership } from '../lib/membership';
import { canvasTexture, coverTexture, fittedLabelTexture, hex, labelTexture, px } from '../engine/textures';
import {
  aisleSignTexture,
  arcadeSideTexture,
  bargainBinTexture,
  cardboardSignTexture,
  marqueeTexture,
  tableSkirtTexture,
  carpetTexture,
  ceilingTexture,
  counterFrontTexture,
  counterTopTexture,
  laminateTexture,
  pegboardTexture,
  priceRailTexture,
  repeatOf,
  trofferTexture,
  wainscotTexture,
  wallPaintTexture,
  wornPathTexture,
} from '../engine/surfaces';
import { loadCover } from '../engine/shelfArt';
import { phaseFor, prefersReducedMotion, type Phase } from '../engine/timeOfDay';
import type { Aisle, Inventory, StoreItem } from '../data/inventory';
import { aisleCount } from '../data/inventory';
import { createClerk, type ClerkClip } from './clerkRig';
import { createTape } from '../engine/tape';
import { createTrailerPlayer, trailerCount, trailersFor } from '../engine/trailers';
import { createBackroom, type BackArea } from './backroom';
import type { LibraryControls } from './greatLibrary';
import { owed } from '../engine/chatter';
import { createMiles, whereabouts, type Step } from './miles';
import { createNavGrid, type NavGrid, type Pt } from '../engine/nav';
import { gradeCardTexture } from '../engine/gradeCard';
import { sfx } from '../engine/sfx';
import { assetUrl } from '../engine/assets';
import type { DustGrade } from '../lib/dustGrade';
import { releaseTag, topOfList, WISH_COLOR, wishAsItem, type StoreWishlist, type Wish } from '../data/wishlist';
import { possessive } from '../lib/visit';
import type { AttractTables } from '../lib/arcade';
import { neonOpenTexture, neonWordTexture, standoffs } from '../engine/neon';
import { CRT_GLASS, loadProp } from '../engine/props';
import type { Readable } from '../engine/readable';
import { applyPS1Material } from '../engine/ps1Material';
import { dressGuideRack, type GuideRack } from './guideRack';
import { ShelfArt } from '../engine/shelfArt';
import { seeded } from '../lib/picker';
import { lifetimeReceipt } from '../lib/receipt';
import type { LibraryStats } from '../lib/libraryStats';
import { cloneSnack, loadSnackModels } from './snackModels';

/**
 * The store interior: a tight 12 x 14 m rental store, first person, Pixel 3D.
 * Every shelved game is a box on a genre gondola (InstancedMesh). Played games get a
 * yellow sticker, dusty games go gray, hidden games are in the stockroom.
 */

export type ViewName = 'entrance' | 'counter' | 'aisles' | 'back';

export type InteriorHit =
  | { kind: 'item'; item: StoreItem }
  | { kind: 'wish'; wish: Wish }
  | { kind: 'wishlist' }
  | { kind: 'counter' }
  | { kind: 'stockroom' }
  | { kind: 'clerk' }
  | { kind: 'bargain' }
  | { kind: 'overdue' }
  | { kind: 'openbox' }
  | { kind: 'kiosk' }
  | { kind: 'pos' }
  | { kind: 'printer' }
  | { kind: 'grade' }
  | { kind: 'lights' }
  | { kind: 'card' }
  | { kind: 'photo' }
  /** The TV cart: lean in and flip through trailers, or watch the infomercial if that's what's on. */
  | { kind: 'tv'; tape: boolean }
  | { kind: 'egg'; egg: EggId }
  | { kind: 'backlog-exit' }
  // back of house (scene/hall): the door out to the sales floor, the emergency exit, and things with a line
  | { kind: 'hall-door' }
  | { kind: 'emergency-exit' }
  | { kind: 'note'; label: string; lines: string[]; act?: () => void; read?: Readable }
  // Madame Poussière: fortune teller cabinet in the Backlog
  | { kind: 'fortune'; act?: () => FortuneStep | void }
  // the Backlog's coin-op viewer: the store shows the sky (the Genre Galaxy)
  | { kind: 'telescope' }
  // ...and its planetarium's EXIT, which lets you out at the front of the store
  | { kind: 'front-exit' }
  // the Great Unplayed Library: a spine (its shelf place), SAM at the desk, the directory board
  | { kind: 'lib-book'; pos: number; label: string }
  | { kind: 'lib-sam' }
  | { kind: 'lib-directory' }
  // the break room's pizza box: open it and lean over it (the store shows the pie chart)
  | { kind: 'pizza' }
  | { kind: 'pizza-slice'; slice: number }
  /** A new member's first delivery: their Steam library on a pallet inside the door. */
  | { kind: 'delivery' }
  // the arcade: DUST DYNASTY (the dust leaderboard) or CLEAN SWEEP (the clean one); the store plays it
  | { kind: 'arcade'; which: 'dust' | 'clean' }
  | null;

/** Little things to poke at in the front of the store. */
export type EggId = 'door' | 'open-sign' | 'window' | 'ficus' | 'corner-tv' | 'camera' | 'baskets' | 'bob' | 'spinner' | 'shop-bell' | 'snacks';
/** What a poke did, for SAM's line: e.g. the channel the corner TV landed on. */
export type PokeResult = { channel?: string; off?: boolean } | void;

export type AskResult = 'near' | 'far' | 'stockroom' | 'missing';

export interface InteriorOptions {
  inventory: Inventory;
  staffPicks: StoreItem[];
  posters: StoreItem[];
  arrivals: StoreItem[];
  /** Owned games on sale, biggest discount first. Can be updated later with setBargains. */
  bargains?: Array<{ item: StoreItem; discountPercent: number }>;
  /** The member's Steam wishlist (WISHLISTS rack, COMING SOON wall). Can be updated later with setWishlist. */
  wishlist?: StoreWishlist;
  /** Started, then not touched in 6+ months, oldest first: pinned behind the counter. */
  overdue?: StoreItem[];
  /** Played under an hour: the Open Box table. */
  openBox?: StoreItem[];
  /** The library's dust grade, for the inspection card by the door. */
  dustGrade?: DustGrade;
  /** Hold the store at one time of day; otherwise it follows the player's clock. */
  phase?: Phase | 'auto';
  onSay?: (lines: string[]) => void;
  onView?: (view: ViewName | 'ask') => void;
  /** A quick cut to black and back (going through the stockroom door); the swap happens mid-blink. */
  onBlink?: () => void;
  /** Get a freshly built scene ready to draw (shaders compiled, textures uploaded) before it's shown, so walking
   * into the Backlog doesn't stutter as it all happens on the first frames. */
  warm?: (scene: THREE.Scene, camera: THREE.Camera) => void;
  /** The same for a few things, a step at a time (PixelRenderer.prepare). */
  prepare?: (roots: THREE.Object3D[], scene: THREE.Scene, camera: THREE.Camera) => Generator<void>;
  /** Moved between the sales floor, the back hall and the Backlog (the jump bar follows). */
  onArea?: (area: 'floor' | BackArea) => void;
  /** A new member's Steam library, still on the pallet: the shipping label's name. */
  delivery?: { shipTo: string };
  /**
   * Someone else's store (a visit): the bargain bin is roped off, and with `backlog` off the EMPLOYEES ONLY
   * door says STAFF ONLY TODAY. The WISHLISTS rack is on hold, unless they turned their Gift list on:
   * then `gift` is their name and the rack is <NAME>'S GIFT LIST (board GiftList), top of their list first.
   */
  visitor?: { backlog: boolean; owns?: (appId: number) => boolean; gift?: string };
  /** False while the Backlog rooms are still being built: the back hall's EMERGENCY EXIT stays shut. */
  backlogOpen?: boolean;
}

/** What arrange mode works on: the Backlog, its camera, and where you were standing. */
export interface ArrangeTarget {
  camera: THREE.PerspectiveCamera;
  backlog: BacklogStage;
  eye: () => { x: number; y: number; z: number; yaw: number; pitch: number };
  setEditing: (on: boolean, at?: { x: number; z: number }) => void;
}

export interface InteriorStage extends Stage {
  /** Arrange mode's handle on the Backlog, while you're in it (null anywhere else). */
  arrangeTarget(): ArrangeTarget | null;
  setView(view: ViewName): void;
  /** SAM points at a nearby game (it lights up) or walks you to a far one. */
  askFor(item: StoreItem): AskResult;
  /** Light up a game where it sits, without SAM (picked from the shelf). */
  spotlight(item: StoreItem | null): void;
  hit(ndc: THREE.Vector2): InteriorHit;
  look(dx: number, dy: number): void;
  /** Scroll/pinch zoom: positive zooms in. Narrows the field of view; resets on scripted camera moves. */
  zoom(amount: number): void;
  key(code: string, down: boolean): void;
  /** A controller's left stick, each axis -1..1 (y down = walk back); 0, 0 when it's let go. */
  stick(x: number, y: number): void;
  colorFor(genre: string): number;
  /** Play one of SAM's reaction clips (no-op on the stand-in). */
  react(clip: ClerkClip): void;
  setBargains(deals: Array<{ item: StoreItem; discountPercent: number }>): void;
  /** Restock the WISHLISTS rack and the COMING SOON wall in place. */
  setWishlist(list: StoreWishlist): void;
  /** The member's card, shown in the stand on the counter (null: keep the blank one). */
  setMembership(m: Membership | null): void;
  /** When the player's Steam account was made (null: not known, or someone else's store). */
  setSteamSince(iso: string | null): void;
  /** You're carrying a box (one of yours, or one off the wishlist rack): the security towers notice. */
  setCarrying(on: boolean): void;
  /** Play an easter egg's in-world bit (a flicker, a sway, a channel change). */
  poke(egg: EggId): PokeResult;
  /** The Great Unplayed Library's controls while you're in the Backlog (null elsewhere). */
  library(): LibraryControls | null;
  /** Back of house: blink to one of the area's stops (BACK_STOPS). */
  jumpBack(stop: string): void;
  /** The high score tables the two cabinets show between plays (DUST DYNASTY's, and CLEAN SWEEP's when there is one). */
  setHighScores(tables: AttractTables): void;
  /** A low-gravity hop, if you're on the planetarium's moon set (nothing anywhere else). */
  hop(): void;
  /** Put down whatever's in your hand, back of house. True if there was something. */
  putDown(): boolean;
  /** You're bouncing on something: A (or space) jumps, whatever you're looking at. */
  bouncing(): boolean;
  /** The constellations found through the planetarium's viewer, to hang on its wall, and how many there are. */
  setFound(found: FoundFigure[], total: number): void;
  /** Clean score and dust factors, as they load (the back of house reads them when you go back). */
  setStats(stats: LibraryStats): void;
  /** Put this game on the TV (its trailer, next). */
  showOnTv(item: StoreItem | null): void;
  /** Watching the TV cart (leaned in): trailers run their full length and you flip between them. */
  watchTv(on: boolean): void;
  /** Flip the TV to the next (1) or previous (-1) game with a trailer. */
  flipTv(dir: 1 | -1): void;
  /** What the TV cart has on now (null: the infomercial). */
  tvNow(): StoreItem | null;
  /** Does the TV have any games to flip through? */
  tvHasGames(): boolean;
  /** The infomercial is up over the TV, with sound: the TV itself holds still, and goes on to a trailer afterward. */
  watchTape(on: boolean): void;
  /** Closing time: lights out, SAM's gone home, and the unplayed titles drift through the dark aisles. */
  setClosed(closed: boolean): void;
  /** Lean in to the kiosk's screen (the catalog takes over the window), or back out with null. */
  lean(target: 'kiosk' | 'photo' | 'tv' | 'arcade-dust' | 'arcade-clean' | null): void;
  /** In the break room: open the pizza box and lean over it, or stand back up. */
  pizza(open: boolean): void;
  /** Pick up a slice (pizzaSlices order) while you're leaning over it: who says what about it, or null if it's already up. */
  pickSlice(slice: number): { who: 'sam' | 'bob'; lines: string[] } | null;
  /** Raise the slice being pointed at (null: none). */
  pointSlice(slice: number | null): void;
  /** Zip the counter's dot-matrix printer head and advance its green-bar paper. */
  printReceipt(): void;
  /** The delivery pallet unpacks as the import lands: the share of cartons still on it, 0..1. */
  setDelivery(left: number): void;
  /** Where the pie sits on screen (NDC: its center, a point on its rim, a point in each slice) while you're leaning over it. */
  pizzaAnchors(): { center: [number, number]; rim: [number, number]; slices: Array<[number, number]> } | null;
  /** Through EMPLOYEES ONLY into the Backlog (Bob's room), or back out to the sales floor. */
  /** In through EMPLOYEES ONLY, to the hall. */
  enterBacklog(): void;
  /** Back out to the sales floor from anywhere behind EMPLOYEES ONLY. */
  leaveBacklog(): void;
  /** Out the planetarium's EXIT: in again at the front door. */
  exitToFront(): void;
  /** The doors back there: the emergency exit (hall to Backlog), the Backlog's EXIT (back to the hall). */
  door(which: 'emergency-exit' | 'backlog-exit'): void;
  readonly inBacklog: boolean;
}

interface Slot {
  item: StoreItem;
  pos: THREE.Vector3;
  side: 1 | -1;
  aisleX: number;
  faceOut: boolean;
  instance: number;
  matrix: THREE.Matrix4;
}

/** One shelf position: a game (first facing or an extra one) or null for blank stock. Index = col * SHELVES + shelf (0 = floor). */
type Cell = { item: StoreItem; primary: boolean } | null;
const MAX_FACINGS = 3;
/** Shelves from most to least visible: eye level first, the floor shelf last. */
const SHELF_PRIORITY = [3, 4, 2, 5, 1, 0];
/** The games you've sunk time into get extra facings, like a store's bestsellers. */
const facingsFor = (item: StoreItem) => (item.playtimeMinutes >= 1000 ? 3 : item.playtimeMinutes >= 200 ? 2 : 1);

/** Dense (spine-out) sides: packed from the front, top shelf down, as before. */
function packedPlan(items: StoreItem[], cols: number): Cell[] {
  const plan: Cell[] = new Array(cols * SHELVES).fill(null);
  items.forEach((item, n) => {
    const c = Math.floor(n / SHELVES) * SHELVES + (SHELVES - 1 - (n % SHELVES));
    if (c < plan.length) plan[c] = { item, primary: true };
  });
  return plan;
}

/**
 * Face-out sides: the games run the full length of the gondola at eye level, with blank stock between and
 * above/below, instead of bunching at the front. Most-played games get 2-3 side-by-side facings.
 */
function spreadPlan(items: StoreItem[], cols: number): Cell[] {
  const plan: Cell[] = new Array(cols * SHELVES).fill(null);
  const cap = cols * SHELVES;
  const units = items.map((item) => ({ item, k: facingsFor(item) }));
  let total = units.reduce((t, u) => t + u.k, 0);
  // too many facings for the shelf: trim the extras, biggest first
  while (total > cap && units.some((u) => u.k > 1)) {
    units.reduce((a, b) => (b.k > a.k ? b : a)).k--;
    total--;
  }
  // leave about a quarter of each row blank, so the games read as spread out, not packed
  let rows = Math.min(SHELVES, Math.max(2, Math.ceil(total / Math.max(1, Math.round(cols * 0.75)))));
  while (rows < SHELVES && rows * cols < total) rows++;
  const rowUnits: Array<typeof units> = Array.from({ length: SHELVES }, () => []);
  const fill = new Array(SHELVES).fill(0);
  let r = 0;
  let left = total;
  units.forEach((u) => {
    const quota = Math.ceil(left / Math.max(1, rows - r));
    if (r < rows - 1 && fill[r] > 0 && fill[r] + u.k > quota) {
      left -= fill[r];
      r++;
    }
    let row = r;
    // the planned row is full: use the next row in priority order with room
    while (row < SHELVES && fill[row] + u.k > cols) row++;
    if (row >= SHELVES) return; // no room anywhere (only past the trim above)
    rowUnits[row].push(u);
    fill[row] += u.k;
  });
  rowUnits.forEach((list, row) => {
    if (!list.length) return;
    const shelf = SHELF_PRIORITY[row];
    const gaps = cols - fill[row];
    // spread the gaps evenly before, between and after the games
    let col = 0;
    list.forEach((u, i) => {
      col += Math.floor(((i + 1) * gaps) / (list.length + 1)) - Math.floor((i * gaps) / (list.length + 1));
      for (let f = 0; f < u.k; f++) plan[(col + f) * SHELVES + shelf] = { item: u.item, primary: f === 0 };
      col += u.k;
    });
  });
  return plan;
}

const W = 12;
const H = 3.2;
const EYE = 1.6;
const GONDOLA_X = [-4.1, -1.5, 1.1, 3.7];
const Z0 = -5.2;
const MAX_LEN = 7.2;
const SHELVES = 6;
const FACE_STEP = 0.2;
const SPINE_STEP = 0.045;
const SAM_HOME = new THREE.Vector3(4.9, 0, -2.7);
const SAM_FACING = -Math.PI / 2 - 0.3;

/** The sidewalk, as the lot outside is drawn (storeDetail.ts): a step down from the floor. */
const OUT_Y = -0.15;

/** Jump-to views; the back view follows the back wall, wherever the library puts it. */
const viewsFor = (D: number): Record<ViewName, { p: [number, number, number]; t: [number, number, number] }> => ({
  entrance: { p: [0, EYE, -0.6], t: [0.3, 1.3, -8] },
  counter: { p: [2.2, EYE, -2.4], t: [4.9, 1.35, -2.7] },
  aisles: { p: [-2.8, EYE, -4.4], t: [-2.8, 1.1, -11] },
  back: { p: [-0.4, EYE, -D + 3.0], t: [-0.4, 1.25, -D] }, // just past the last shelf in a small store
});

/** Behind the last shelf: room for the back-wall cluster (TV, bin, arcade) plus a walkway. */
const BACK_ZONE = 3.0;
const MIN_DEPTH = 10;
const MAX_DEPTH = 17; // a 3,000-game library still keeps its full back zone (and its cross aisle)
/**
 * Cross aisle: once the longest gondola run passes SPLIT_OVER, every run that reaches past the store's
 * break point (half the longest run) splits there, with CROSS meters between the two halves (about 1.1 m of
 * clear walkway between the end caps), lined up across the store like a real cross aisle.
 */
const SPLIT_OVER = 4.4;
const CROSS = 1.4;

const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

/** Sam's prop models (public/models/props), pre-optimized; see engine/props.ts. */
const PROP_URL = {
  counter: `${import.meta.env.BASE_URL}models/props/counter.glb`,
  kiosk: `${import.meta.env.BASE_URL}models/props/kiosk.glb`,
  tvcart: `${import.meta.env.BASE_URL}models/props/tvcart.glb`,
  ficus: `${import.meta.env.BASE_URL}models/props/ficus.glb`,
  monstera: `${import.meta.env.BASE_URL}models/props/monstera.glb`,
  returncart: `${import.meta.env.BASE_URL}models/props/returncart.glb`,
  indoorreturn: `${import.meta.env.BASE_URL}models/props/indoorreturn.glb`,
  baskets: `${import.meta.env.BASE_URL}models/props/baskets.glb`,
  gumball: `${import.meta.env.BASE_URL}models/props/gumball.glb`,
  arcade1: `${import.meta.env.BASE_URL}models/props/arcade1.glb`,
  arcade2: `${import.meta.env.BASE_URL}models/props/arcade2.glb`,
  crt: `${import.meta.env.BASE_URL}models/props/crt.glb`,
  snacks: `${import.meta.env.BASE_URL}models/props/snackdisplay.glb`,
  hightop: `${import.meta.env.BASE_URL}models/props/table.glb`,
  camera: `${import.meta.env.BASE_URL}models/props/camera.glb`,
  pos: `${import.meta.env.BASE_URL}models/props/pos.glb`,
  spinner: `${import.meta.env.BASE_URL}models/props/spinnerrack.glb`,
  floormat: `${import.meta.env.BASE_URL}models/props/floormat.glb`,
  dotmatrix: `${import.meta.env.BASE_URL}models/props/dotmatrix.glb`,
  eastower: `${import.meta.env.BASE_URL}models/props/eastower.glb`,
  securitygate: `${import.meta.env.BASE_URL}models/props/securitygate.glb`,
};

export function buildInterior(opts: InteriorOptions): InteriorStage {
  const { inventory } = opts;
  const say = (lines: string[]) => opts.onSay?.(lines);
  // every row, hidden and extras too, so hiding a game doesn't reshuffle the store
  const rnd = seeded(inventory.owned * 31 + [...inventory.shelved, ...inventory.stockroom].filter((i) => i.played).length + 11);
  const reduce = prefersReducedMotion();

  // ---- gondola layout first: the room's depth follows it
  const pairs: Array<[Aisle, Aisle | null]> = [];
  for (let i = 0; i < inventory.aisles.length && pairs.length < GONDOLA_X.length; i += 2) pairs.push([inventory.aisles[i], inventory.aisles[i + 1] ?? null]);
  const sideLayout = (n: number) => {
    const cols = Math.ceil(n / SHELVES);
    const faceLen = cols * FACE_STEP + 0.1;
    if (faceLen <= MAX_LEN) return { faceOut: true, step: FACE_STEP, len: Math.max(1.6, Math.ceil(faceLen * 2) / 2), cap: n };
    const step = Math.max(SPINE_STEP, (MAX_LEN - 0.1) / cols);
    return { faceOut: false, step, len: MAX_LEN, cap: SHELVES * Math.floor((MAX_LEN - 0.1) / step) };
  };
  const longestShelf = Math.max(0, ...pairs.flatMap(([a, b]) => [a, b].filter((x): x is Aisle => !!x).map((x) => sideLayout(x.items.length).len)));
  // the cross aisle's near edge, in meters of shelf from the front (Z0); Infinity = no cross aisle
  const SPLIT_U = longestShelf > SPLIT_OVER ? Math.round(longestShelf) / 2 : Infinity;
  /** A gondola run, cut by the cross aisle when it reaches past it. u = meters of shelf from the front end. */
  const runOf = (L: number) => {
    const split = L > SPLIT_U + 0.25;
    const zAt = (u: number) => Z0 - u - (split && u > SPLIT_U ? CROSS : 0);
    const len = L + (split ? CROSS : 0); // front end cap to back end cap
    // shelf segments as [near, far] distances from Z0; a box centered within 0.1 of the cut stays on its side
    const segs: Array<[number, number]> = split ? [[0, SPLIT_U + 0.1], [SPLIT_U + CROSS - 0.1, len]] : [[0, L]];
    return { split, zAt, len, segs };
  };
  const longest = runOf(longestShelf).len;
  // A small library gets a small store: the back wall sits BACK_ZONE behind the last shelf.
  const D = Math.min(MAX_DEPTH, Math.max(MIN_DEPTH, -Z0 + longest + 0.1 + BACK_ZONE));
  const VIEWS = viewsFor(D);
  // the reshelf cart, on the right wall just past the counter (where it always stood). The back-right spot by
  // the ficus (z ≈ −D + 1.5, 1.3 m of wall) is kept clear for the WISHLISTS rack: it's the one place on that
  // wall you can see from the back aisle without the gondolas in the way.
  const CART = { z: -6.0 };

  const scene = new THREE.Scene();
  const BG = 0x1a1626;
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 9, 28); // the back of the store falls off a little

  const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
  const glow = (color: number) => new THREE.MeshBasicMaterial({ color });
  const add = <T extends THREE.Material | THREE.Material[]>(geo: THREE.BufferGeometry, mat: T, x: number, y: number, z: number, ry = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    scene.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, ry);
  const sign = (text: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, ry: number, size: number) =>
    add(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: labelTexture(text, size, bg, fg) }), x, y, z, ry);

  const aisleColor = new Map<string, number>(inventory.aisles.map((a) => [a.genre, a.color]));
  function colorFor(genre: string) {
    return aisleColor.get(genre) ?? 0xc9b79c;
  }

  // obstacles the player can't walk through: [minX, maxX, minZ, maxZ]
  const blocks: Array<[number, number, number, number]> = [];
  const block = (cx: number, cz: number, w: number, d: number) => blocks.push([cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2]);

  // ---- room: confetti carpet, drop ceiling, paneled walls (painted textures: engine/surfaces)
  add(new THREE.PlaneGeometry(W, D), lam(0xffffff, { map: carpetTexture(W, D) }), 0, 0, -D / 2).rotation.x = -Math.PI / 2;
  // the worn track customers walk: door to counter, plus dynamic per-genre aisle wear
  // driven by your actual playtime (most-played aisles wear threadbare; untouched ones gather dust bunnies)
  const wornTex = wornPathTexture();
  const wornM = lam(0xffffff, { map: wornTex, transparent: true, depthWrite: false });
  const track = (x0: number, z0: number, x1: number, z1: number, w: number, mat: THREE.Material = wornM) => {
    const m = add(new THREE.PlaneGeometry(w, Math.hypot(x1 - x0, z1 - z0)), mat, (x0 + x1) / 2, 0.004, (z0 + z1) / 2);
    m.rotation.order = 'YXZ';
    m.rotation.set(-Math.PI / 2, Math.atan2(-(x1 - x0), -(z1 - z0)), 0);
  };
  track(0, -0.2, 3.1, -2.6, 1.1);
  // Dynamic carpet wear per genre aisle (playtimeMinutes -> opacity & path width; zero-playtime -> dust bunnies)
  const aislePlaytime = pairs.flatMap(([a, b], k) => {
    const x = GONDOLA_X[k];
    const sides: Array<[Aisle, 1 | -1]> = b ? [[a, 1], [b, -1]] : [[a, -1]];
    const L = runOf(Math.max(...sides.map(([aisle]) => sideLayout(aisle.items.length).len))).len;
    return sides.map(([aisle, s]) => ({
      aisle,
      x: x + s * 0.88,
      edgeX: x + s * 0.54,
      L,
      mins: aisle.items.reduce((t, i) => t + i.playtimeMinutes, 0),
    }));
  });
  const maxAisleMins = Math.max(0, ...aislePlaytime.map((a) => a.mins));
  if (maxAisleMins > 0) {
    const dustM = lam(0x7e7a86);
    const dustGeo = new THREE.IcosahedronGeometry(0.042, 0);
    aislePlaytime.forEach(({ x, edgeX, L, mins }) => {
      const ratio = mins / maxAisleMins;
      if (ratio >= 0.06) {
        const mat = lam(0xffffff, {
          map: wornTex,
          transparent: true,
          opacity: 0.18 + ratio * 0.82,
          depthWrite: false,
        });
        track(x, Z0 + 0.55, x, Z0 - L - 0.35, 0.48 + ratio * 0.52, mat);
      } else {
        // Untouched aisle: a couple of dust bunnies tucked along the gondola kick-plate
        for (let i = 0; i < 3; i++) {
          const b = add(dustGeo, dustM, edgeX + (rnd() - 0.5) * 0.14, 0.025, Z0 - 0.3 - rnd() * (L - 0.5), rnd() * Math.PI);
          b.scale.set(0.8 + rnd() * 0.7, 0.5 + rnd() * 0.3, 0.8 + rnd() * 0.7);
        }
      }
    });
  } else {
    // Fallback when no playtime is logged yet
    track(-0.1, -0.2, -0.2, -(D - 2.5), 1.0);
  }
  // Sam's WELCOME TO UNPLAYED rubber entrance mat, just inside the front glass doors: 2 m wide (the model is
  // 1.5 x 0.9, scaled evenly), its front edge right up against the threshold so there's no gap at the door
  // (sits at y = 0.005 so it clears the worn-path plane at 0.004, snapRes: 0 avoids floor z-fighting)
  const MAT = { w: 2.0, edge: -0.04 };
  const matScale = MAT.w / 1.5;
  loadProp(PROP_URL.floormat, { place: { at: [0, MAT.edge - (0.9 * matScale) / 2], height: 0.011 * matScale, rotateY: 0, y: 0.005 }, snapRes: 0 }).then((model) => {
    if (!model) return;
    if (!alive) return disposeScene(model);
    scene.add(model);
  });

  const ceiling = add(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ map: ceilingTexture(W, D), color: 0xb0aa9c }), 0, H, -D / 2);
  ceiling.rotation.x = Math.PI / 2;

  const paint = wallPaintTexture();
  const wainscot = wainscotTexture();
  const wall = (w: number, h: number, d: number, x: number, y: number, z: number) => box(w, h, d, lam(0xffffff, { map: repeatOf(paint, Math.max(w, d) / 2, h / 2) }), x, y, z);
  const WAIN = 0.98;
  const panel = (len: number, x: number, z: number, ry: number) => add(new THREE.PlaneGeometry(len, WAIN), lam(0xffffff, { map: repeatOf(wainscot, len / 0.6, 1) }), x, WAIN / 2, z, ry);
  // the back wall, open where EMPLOYEES ONLY is (x 3.8 to 4.8), so the door swings into a real hallway
  const EMP = { x0: 3.8, x1: 4.8, top: 2.1 };
  wall(EMP.x0 + W / 2, H, 0.2, (EMP.x0 - W / 2) / 2, H / 2, -D);
  wall(W / 2 - EMP.x1, H, 0.2, (EMP.x1 + W / 2) / 2, H / 2, -D);
  wall(EMP.x1 - EMP.x0, H - EMP.top, 0.2, (EMP.x0 + EMP.x1) / 2, (H + EMP.top) / 2, -D);
  wall(0.2, H, D, -W / 2, H / 2, -D / 2);
  wall(0.2, H, D, W / 2, H / 2, -D / 2);
  // front wall: store windows either side of the door, matching the storefront outside
  // (glass from x 1.6 to the side wall, sill 0.3 m, header from 2.7 m)
  const WIN = { x0: 1.6, y0: 0.3, y1: 2.7 };
  const winW = W / 2 - 0.1 - WIN.x0;
  const winX = WIN.x0 + winW / 2;
  // the doorway matches the storefront's door outside: 1.9 m of glass in a frame 2.08 wide, 2.77 tall
  const DOORWAY = { half: 1.04, top: 2.77 };
  [-1, 1].forEach((s) => {
    wall(WIN.x0 - DOORWAY.half, H, 0.2, s * (DOORWAY.half + (WIN.x0 - DOORWAY.half) / 2), H / 2, 0.1); // pillar beside the door
    wall(winW + 0.1, WIN.y0, 0.2, s * winX, WIN.y0 / 2, 0.1); // sill
    wall(winW + 0.1, H - WIN.y1, 0.2, s * winX, (H + WIN.y1) / 2, 0.1); // header
  });
  wall(DOORWAY.half * 2, H - DOORWAY.top, 0.2, 0, (H + DOORWAY.top) / 2, 0.1); // over the door
  panel(EMP.x0 - (-W / 2 + 0.1), (EMP.x0 + (-W / 2 + 0.1)) / 2, -D + 0.105, 0);
  panel(W / 2 - 0.1 - EMP.x1, (EMP.x1 + W / 2 - 0.1) / 2, -D + 0.105, 0);
  panel(D, -W / 2 + 0.105, -D / 2, Math.PI / 2);
  panel(D, W / 2 - 0.105, -D / 2, -Math.PI / 2);
  // magenta chair rail on top of the paneling
  const stripe = lam(0xef5dff);
  [-W / 2 + 0.11, W / 2 - 0.11].forEach((x) => box(0.02, 0.14, D, stripe, x, 1.05, -D / 2));
  box(EMP.x0 + W / 2, 0.14, 0.02, stripe, (EMP.x0 - W / 2) / 2, 1.05, -D + 0.11);
  box(W / 2 - EMP.x1, 0.14, 0.02, stripe, (EMP.x1 + W / 2) / 2, 1.05, -D + 0.11);

  // daylight through the front door follows the player's clock
  // the lot outside, seen through the windows and the door; repainted when the time of day changes
  const clockPhase = () => (opts.phase && opts.phase !== 'auto' ? opts.phase : phaseFor());
  let outsidePhase = clockPhase();
  const lot = buildLot();
  lot.paint(outsidePhase);
  scene.add(lot.group);
  const spill = windowSpill([[-WIN.x0 - winW, -WIN.x0], [-0.95, 0.95], [WIN.x0, WIN.x0 + winW]]);
  scene.add(...spill.meshes);
  const skyClock = window.setInterval(() => {
    const p = clockPhase();
    if (p === outsidePhase) return;
    outsidePhase = p;
    lot.paint(p);
    glassM.color.set(GLASS_SHINE[p]);
    lightStore();
  }, 60_000);
  // glass, frames, and what's taped to the windows: poster backs, the vinyl lettering and the
  // OPEN sign, all seen from behind (mirrored), where the storefront has them
  const frameM = lam(0x3b3848);
  const glassM = new THREE.MeshBasicMaterial({ color: 0x9fc8d8, transparent: true, opacity: 0.1, depthWrite: false });
  glassM.color.set(GLASS_SHINE[outsidePhase]);
  const windowPanes: THREE.Object3D[] = [];
  [-1, 1].forEach((s) => {
    const pane = add(new THREE.PlaneGeometry(winW, WIN.y1 - WIN.y0), glassM, s * winX, (WIN.y0 + WIN.y1) / 2, 0.0, Math.PI);
    windowPanes.push(pane);
    box(winW, 0.06, 0.08, frameM, s * winX, WIN.y0 + 0.03, -0.02);
    box(winW, 0.06, 0.08, frameM, s * winX, WIN.y1 - 0.03, -0.02);
    box(0.06, WIN.y1 - WIN.y0, 0.08, frameM, s * (WIN.x0 + 0.03), (WIN.y0 + WIN.y1) / 2, -0.02);
    box(0.06, WIN.y1 - WIN.y0, 0.08, frameM, s * winX, (WIN.y0 + WIN.y1) / 2, -0.02); // mullion
  });
  // the glass door, from inside, lined up with the storefront: a frame (jambs, header, threshold) and two
  // leaves, each with stiles, a top rail, a kick plate and a chrome push bar on standoffs
  const doorGlass = add(new THREE.PlaneGeometry(0.95, 2.6), glassM, 0.475, 1.3, 0.03, Math.PI);
  const jambD = 0.16;
  [-1, 1].forEach((s) => box(0.12, DOORWAY.top, jambD, frameM, s * 0.98, DOORWAY.top / 2, 0.06)); // jambs, flush with the pillars
  box(2.08, 0.14, jambD, frameM, 0, DOORWAY.top - 0.07, 0.06); // header
  box(1.9, 0.02, 0.2, lam(0x8a8894), 0, 0.01, 0.06); // threshold
  const chromeM = lam(0xd7d9de);
  const boxIn = box;
  const kickM = lam(0x9a9ca4);
  // the left leaf hangs on a hinge, for a customer who lets himself in (Miles, below)
  const catLeaf = new THREE.Group();
  catLeaf.position.set(-0.92, 0, 0.015);
  scene.add(catLeaf);
  const catGlass = add(new THREE.PlaneGeometry(0.95, 2.6), glassM, -0.475, 1.3, 0.03, Math.PI);
  catLeaf.attach(catGlass);
  [-1, 1].forEach((s) => {
    const cx = s * 0.47; // leaf center
    const box = (...a: Parameters<typeof boxIn>) => {
      const part = boxIn(...a);
      if (s < 0) catLeaf.attach(part);
      return part;
    };
    box(0.05, 2.58, 0.05, frameM, s * 0.025, 1.3, 0.015); // meeting stile
    box(0.05, 2.58, 0.05, frameM, s * 0.895, 1.3, 0.015); // hinge stile
    box(0.92, 0.07, 0.05, frameM, cx, 2.565, 0.015); // top rail
    box(0.92, 0.22, 0.05, kickM, cx, 0.12, 0.012); // kick plate
    box(0.62, 0.04, 0.04, chromeM, cx, 1.05, -0.07); // push bar
    [-0.26, 0.26].forEach((dx) => box(0.03, 0.03, 0.07, chromeM, cx + dx, 1.05, -0.03)); // its standoffs
  });
  const posterBack = lam(0xd8d4c8);
  [-5.4, -4.4, 4.4, 5.4].forEach((x) => add(new THREE.PlaneGeometry(0.75, 1.05), posterBack, x, 1.35, -0.015, Math.PI));
  const vinyl = (text: string, color: string, x: number) =>
    add(
      new THREE.PlaneGeometry(4.2, 0.32),
      new THREE.MeshBasicMaterial({
        transparent: true,
        alphaTest: 0.5,
        map: canvasTexture(256, 20, (g, w, h) => {
          g.clearRect(0, 0, w, h);
          g.translate(w, 0);
          g.scale(-1, 1); // read from inside, the lettering is backwards
          g.fillStyle = color;
          g.font = 'bold 14px monospace';
          g.textAlign = 'center';
          g.fillText(text, w / 2, 15);
        }),
      }),
      x,
      2.42,
      -0.012,
      Math.PI,
    );
  vinyl('NOW RENTING · PC GAMES', '#ef5dff', -3.9);
  vinyl('NEW ARRIVALS WEEKLY', '#2b1e4a', 3.9);
  const openBack = neonOpenTexture();
  openBack.repeat.x = -1; // the back of the sign
  openBack.offset.x = 1;
  openBack.wrapS = THREE.RepeatWrapping;
  const openSign = add(new THREE.PlaneGeometry(1.3, 0.57), new THREE.MeshBasicMaterial({ map: openBack, transparent: true, depthWrite: false }), -2.3, 1.8, -0.03, Math.PI);

  // fluorescent troffers set into the grid; one tube at the back is on its way out
  const trofferOn = new THREE.MeshBasicMaterial({ map: trofferTexture(), fog: false });
  const trofferDim = new THREE.MeshBasicMaterial({ map: trofferTexture(true) });
  const trofferOff = new THREE.MeshBasicMaterial({ color: 0x2a2a30 });
  let flicker: THREE.Mesh | null = null;
  const troffers: THREE.Mesh[] = [];
  for (let z = -2; z > -D + 1; z -= 3.5)
    for (let x = -3.5; x <= 3.5; x += 3.5) {
      const t = add(new THREE.PlaneGeometry(1.2, 0.6), trofferOn, x, H - 0.005, z);
      t.rotation.x = Math.PI / 2;
      troffers.push(t);
      if (x === 3.5 && z === -9) flicker = t;
    }
  // flat fill plus pools of light under the front and middle troffers; the back falls off
  const amb = new THREE.AmbientLight(0xd6cfc2, 0.85);
  const hemi = new THREE.HemisphereLight(0xf4f1e2, 0x1f2340, 0.55);
  scene.add(amb, hemi);
  const top = new THREE.DirectionalLight(0xf4f1e2, 0.75);
  top.position.set(2, 10, 3);
  scene.add(top);
  const ceilingLights: THREE.PointLight[] = [];
  for (const [x, z] of [[-3.5, -2], [0, -2], [3.5, -2], [-3.5, -5.5], [0, -5.5], [3.5, -5.5], [0, -9]]) {
    const l = new THREE.PointLight(0xf6f2e4, 5, 7, 1.5);
    l.position.set(x, H - 0.35, z);
    scene.add(l);
    ceilingLights.push(l);
  }
  let flickerT = 2;
  /** The store's light for the hour: cool and even by day, low sun at dusk, warm pools under the tubes at night. */
  const lightStore = () => {
    const m = STORE_MOOD[outsidePhase];
    amb.color.set(m.amb[0]);
    top.color.set(m.top[0]);
    ceilingLights.forEach((l) => {
      l.color.set(m.lights[0]);
      l.intensity = m.lights[1];
    });
    amb.intensity = closed ? 0.1 : m.amb[1];
    hemi.intensity = closed ? 0.06 : m.hemi;
    top.intensity = closed ? 0.05 : m.top[1];
    ceiling.material.color.set(m.ceiling).multiplyScalar(closed ? 0.22 : 1);
    spill.set(m.spill[0], m.spill[1], m.reach);
  };

  // ---- clickable things
  const clickables: Array<{ obj: THREE.Object3D; hit: Exclude<InteriorHit, null> }> = [];

  // ---- posters, by wall: the New Arrivals wall (left) gets your newest releases, the back wall your
  // oldest, and SAM's wall (right, behind the counter) your most-played. Each gets a little plate:
  // the year, how long it's been, or the hours. Invented posters fill any gaps.
  const dated = inventory.shelved.filter((i) => !i.extra && i.releaseDate && (i.capsuleUrl || i.coverUrl));
  const byDate = [...dated].sort((a, b) => (a.releaseDate! < b.releaseDate! ? -1 : 1));
  const taken = new Set<number>();
  const take = (list: StoreItem[], n: number) => {
    const out: StoreItem[] = [];
    for (const i of list) {
      if (out.length >= n) break;
      if (taken.has(i.appId)) continue;
      taken.add(i.appId);
      out.push(i);
    }
    return out;
  };
  // Side walls fill up as the store gets deeper: posters spaced evenly along a stretch of wall, one per
  // ~1.45 m, two at least, six at most. Left: past New Arrivals + COMING SOON to the arcade corner. Right:
  // from the first-location photo (z −4.3) to the WISHLISTS clipboard (the rack is centered on −D + 1.5, 1.26 long; its clipboard hangs just in front).
  const spread = (a: number, b: number, w: number, n: number) => {
    const gap = (Math.abs(b - a) - n * w) / (n + 1);
    return Array.from({ length: n }, (_, i) => a + Math.sign(b - a) * (gap * (i + 1) + w * (i + 0.5)));
  };
  const wallCount = (a: number, b: number) => Math.min(6, Math.max(2, Math.floor(Math.abs(b - a) / 1.45)));
  const LEFT_RUN: [number, number] = [-5.85, -D + 1.1];
  const RIGHT_RUN: [number, number] = [-4.73, -D + 2.55];
  const LEFT_POSTERS = spread(...LEFT_RUN, 0.8, wallCount(...LEFT_RUN));
  const RIGHT_POSTERS = spread(...RIGHT_RUN, 0.8, wallCount(...RIGHT_RUN));
  const mostPlayed = take(opts.posters.filter((i) => i.playtimeMinutes > 0), RIGHT_POSTERS.length);
  const newest = take([...byDate].reverse(), LEFT_POSTERS.length);
  const oldest = take(byDate, 3);
  const yearOf = (i: StoreItem) => i.releaseDate!.slice(0, 4);
  // back wall: three CLASSIC posters spaced evenly between the arcade cabinets (right edge −3.78) and the
  // decal (left edge 0.7), hung higher than the side walls' so their plates clear the TV cart (1.55 m)
  const BACK_POSTERS = ((x0: number, x1: number, w: number) => {
    const gap = (x1 - x0 - 3 * w) / 4;
    return [0, 1, 2].map((i) => x0 + gap * (i + 1) + w * (i + 0.5));
  })(-3.78, 0.7, 0.8);
  type PosterSpot = { at: [number, number, number, number]; item?: StoreItem; plate: (i: StoreItem) => string; tint: string };
  const POSTER_SPOTS: PosterSpot[] = [
    ...LEFT_POSTERS.map((z, i) => ({ at: [-W / 2 + 0.12, 1.95, z, Math.PI / 2] as [number, number, number, number], item: newest[i], plate: (it: StoreItem) => `NEW · ${yearOf(it)}`, tint: '#a3f7bf' })),
    ...BACK_POSTERS.map((x, i) => ({ at: [x, 2.3, -D + 0.12, 0] as [number, number, number, number], item: oldest[i], plate: (it: StoreItem) => `CLASSIC · ${yearOf(it)}`, tint: '#ffd866' })),
    ...RIGHT_POSTERS.map((z, i) => ({ at: [W / 2 - 0.12, 1.95, z, -Math.PI / 2] as [number, number, number, number], item: mostPlayed[i], plate: (it: StoreItem) => (it.playtimeHidden ? 'PLAYED' : `${Math.round(it.playtimeMinutes / 60)} HRS LOGGED`), tint: '#ef5dff' })),
  ];
  const fallbackPosters = inventedPosters();
  POSTER_SPOTS.forEach(({ at: [x, y, z, ry], item, plate, tint }, i) => {
    const frame = box(0.8, 1.1, 0.03, lam(0x1b1c22), x - Math.sin(ry) * 0.01, y, z - Math.cos(ry) * 0.01, ry);
    frame.renderOrder = 0;
    const map = item ? coverTexture(item, colorFor(item.genre), 48, 72) : fallbackPosters[i % fallbackPosters.length];
    const m = add(new THREE.PlaneGeometry(0.7, 1.04), lam(0xffffff, { map }), x + Math.sin(ry) * 0.01, y, z + Math.cos(ry) * 0.01, ry);
    if (!item) return;
    clickables.push({ obj: m, hit: { kind: 'item', item } });
    // the plate under the frame says why it's on this wall
    sign(plate(item), 0.7, 0.12, tint, '#0b0c0b', x + Math.sin(ry) * 0.02, y - 0.66, z + Math.cos(ry) * 0.02, ry, 22);
  });


  // ---- genre gondolas
  const shelfCount = pairs.reduce((s, [a, b]) => s + a.items.length + (b?.items.length ?? 0), 0);
  const boxGeo = new THREE.BoxGeometry(0.17, 0.24, 0.04);
  // own geometry: it carries per-instance art attributes the featured box mustn't share
  const inst = new THREE.InstancedMesh(boxGeo.clone(), lam(0xffffff), Math.max(1, shelfCount * MAX_FACINGS));
  const stick = new THREE.InstancedMesh(new THREE.BoxGeometry(0.045, 0.045, 0.045), glow(0xffd866), Math.max(1, shelfCount * MAX_FACINGS));
  scene.add(inst, stick);
  const slots = new Map<number, Slot>();
  const byInstance: Slot[] = [];
  const mtx = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();
  const col = new THREE.Color();
  const gray = new THREE.Color(0x8a8794);
  let bi = 0;
  let si = 0;
  // Blank stock: plain cases behind each face-out game and in the gaps, so the shelves read stocked.
  // Not clickable and no cover art; only your games carry art.
  const blankMats: THREE.Matrix4[] = [];
  const blankCols: THREE.Color[] = [];
  const CASE_COLS = [0x24212c, 0x2e2a36, 0x3a3644, 0x4a4656, 0x8c867a];
  const blank = (m: THREE.Matrix4, c: THREE.Color) => {
    blankMats.push(m.clone());
    blankCols.push(c.clone());
  };
  // gondolas: pegboard backs, laminate shelves with price rails, laminate end caps
  const peg = pegboardTexture();
  const shelfLam = laminateTexture();
  const rail = priceRailTexture();
  const endKickM = lam(0x4a4752);
  const bandM = lam(0xb4b0a6);
  const uprightM = lam(0xffffff, { map: laminateTexture('#dcd8cb') });
  const chainM = lam(0x8a8794);

  pairs.forEach(([a, b], k) => {
    const x = GONDOLA_X[k];
    const sides: Array<[Aisle, 1 | -1]> = b ? [[a, 1], [b, -1]] : [[a, -1]];
    const layouts = sides.map(([aisle]) => sideLayout(aisle.items.length));
    const run = runOf(Math.max(...layouts.map((l) => l.len)));
    const L = run.len;
    // each segment of the run (two when the cross aisle cuts it): pegboard, shelves, price rails, end caps
    run.segs.forEach(([u0, u1]) => {
      const sl = u1 - u0;
      const zc = Z0 - (u0 + u1) / 2;
      box(0.5, 2.1, sl, lam(0xffffff, { map: repeatOf(peg, sl / 0.5, 2.1 / 0.5) }), x, 1.05, zc);
      const shelfM = lam(0xffffff, { map: repeatOf(shelfLam, 1, sl / 0.6) });
      const railM = lam(0xffffff, { map: repeatOf(rail, sl / 0.4, 1) });
      for (let s = 0; s < SHELVES; s++) {
        const y = 0.2 + s * 0.33;
        box(0.9, 0.03, sl, shelfM, x, y, zc);
        box(0.006, 0.045, sl, railM, x + 0.452, y - 0.005, zc);
        box(0.006, 0.045, sl, railM, x - 0.452, y - 0.005, zc);
      }
      box(0.92, 2.15, 0.06, uprightM, x, 1.07, Z0 - u0 + 0.03);
      box(0.92, 2.15, 0.06, uprightM, x, 1.07, Z0 - u1 - 0.03);
      // a dark kick band and a gray top band on every end
      sides.forEach(([, s]) => {
        const half = b ? 0.45 : 0.9;
        const cx = b ? x + s * 0.23 : x;
        [Z0 - u0 + 0.065, Z0 - u1 - 0.065].forEach((z) => {
          box(half, 0.14, 0.012, endKickM, cx, 0.09, z);
          box(half, 0.06, 0.012, bandM, cx, 2.1, z);
        });
      });
      block(x, zc, 0.95, sl + 0.1);
    });
    // the end facing the door: slatwall and ledges, with each aisle's most-played games facing out
    const halves: EndSide[] = sides.map(([, s]) => ({ x: b ? s * 0.23 : 0, w: b ? 0.46 : 0.92 }));
    const rankedOf = (aisle: Aisle) => aisle.items.filter((i) => i.played).sort((p, q) => q.playtimeMinutes - p.playtimeMinutes);
    const front = buildShelfEnd({ sides: halves, ledges: LEDGES, header: (h) => (rankedOf(sides[halves.indexOf(h)][0]).length ? 'MOST PLAYED' : 'STILL SEALED') });
    front.position.set(x, 0, Z0 + 0.06);
    scene.add(front);
    block(x, Z0 + 0.15, 0.95, 0.24);
    sides.forEach(([aisle], j) => {
      const across = b ? 2 : 4;
      const ranked = rankedOf(aisle);
      const top = (ranked.length ? ranked : aisle.items).slice(0, across * LEDGES.length);
      const looks = new Map<StoreItem, THREE.Material>();
      const side = lam(0x2e2a36);
      // a short list fills the ledges the way a store would: another copy of the same game
      if (top.length)
        for (let q = 0; q < across * LEDGES.length; q++) {
          const item = top[q % top.length];
          if (!looks.has(item)) looks.set(item, lam(0xffffff, { map: coverTexture(item, aisle.color) }));
          const face = looks.get(item)!;
          const y = LEDGES[LEDGES.length - 1 - Math.floor(q / across)] + CASE_ON_LEDGE.up;
          const m = box(0.17, 0.24, 0.04, [side, side, side, side, face, side], x + halves[j].x + ((q % across) - (across - 1) / 2) * 0.205, y, Z0 + 0.06 + CASE_ON_LEDGE.out);
          m.rotation.x = CASE_ON_LEDGE.lean;
          clickables.push({ obj: m, hit: { kind: 'item', item } });
        }
    });

    // the end facing the back wall: the same slatwall, an inventory card per aisle, and spare stock on two ledges
    block(x, Z0 - L - 0.12, 0.95, 0.2);
    const rear = buildShelfEnd({ sides: halves.map((h) => ({ ...h, x: -h.x })), ledges: BACK_LEDGES });
    rear.position.set(x, 0, Z0 - L - 0.06);
    rear.rotation.y = Math.PI;
    scene.add(rear);
    sides.forEach(([aisle, s], j) => {
      BACK_LEDGES.forEach((y) => {
        const n = b ? 8 : 16;
        for (let q = 0; q < n; q++) {
          if (rnd() < 0.12) continue;
          const m = new THREE.Matrix4().makeRotationY(Math.PI / 2).multiply(tmp.makeRotationZ((rnd() - 0.5) * 0.03));
          m.setPosition(x + halves[j].x + (q - (n - 1) / 2) * 0.046, y + 0.135, Z0 - L - 0.06 - END.deep - 0.058);
          blank(m, new THREE.Color(CASE_COLS[Math.floor(rnd() * CASE_COLS.length)]));
        }
      });
      const dustiest = [...aisle.items].filter((i) => !i.extra).sort((p, q) => (q.dustScore ?? 0) - (p.dustScore ?? 0))[0];
      const tex = canvasTexture(72, 96, (g, w, h) => {
        px(g, '#f2eedd', 0, 0, w, h);
        px(g, '#4a4752', 0, 0, w, 18);
        g.fillStyle = '#f6f3ea';
        g.font = 'bold 9px monospace';
        g.textAlign = 'center';
        g.fillText(aisle.genre.toUpperCase().slice(0, 12), w / 2, 12);
        g.fillStyle = '#0b0c0b';
        g.font = 'bold 22px monospace';
        g.fillText(String(aisleCount(aisle)), w / 2, 46);
        g.font = '7px monospace';
        g.fillText('TITLES', w / 2, 56);
        if (dustiest) {
          px(g, '#1b1c22', 6, 64, w - 12, 1);
          g.fillText('DUSTIEST', w / 2, 74);
          g.font = 'bold 7px monospace';
          g.fillText(dustiest.title.toUpperCase().slice(0, 14), w / 2, 84);
        }
      });
      const cx = b ? x + s * 0.23 : x;
      add(new THREE.PlaneGeometry(0.36, 0.48), lam(0xffffff, { map: tex }), cx, 1.58, Z0 - L - 0.066 - END.deep, Math.PI);
    });
    // nothing on top of the gondolas: overstock lives in the stockroom (Sam)

    sides.forEach(([aisle, s], j) => {
      const lay = layouts[j];
      const base = new THREE.Color(aisle.color);
      // columns fill the shelf itself: L also counts the cross aisle, which zAt() adds back when placing
      const shelfLen = L - (run.split ? CROSS : 0);
      const cols = lay.faceOut ? Math.floor((shelfLen - 0.2) / lay.step) + 1 : Math.floor((shelfLen - 0.15) / lay.step) + 1;
      const plan = lay.faceOut ? spreadPlan(aisle.items, cols) : packedPlan(aisle.items.slice(0, lay.cap), cols);
      const spineRot = new THREE.Matrix4().makeRotationY(s > 0 ? 0 : Math.PI);
      plan.forEach((cell, c) => {
        const shelf = c % SHELVES;
        const colIdx = Math.floor(c / SHELVES);
        const by = 0.2 + shelf * 0.33 + 0.135;
        if (!cell) {
          // blank stock: a few plain spines, or now and then a bare gap
          const cz = run.zAt(0.1 + colIdx * lay.step);
          const k = lay.faceOut ? (rnd() < 0.2 ? 0 : 2 + Math.floor(rnd() * 3)) : rnd() < 0.25 ? 0 : 1;
          for (let q = 0; q < k; q++) {
            const m = spineRot.clone().multiply(tmp.makeRotationZ((rnd() - 0.5) * 0.03));
            m.setPosition(x + s * 0.36, by, cz + (q - (k - 1) / 2) * 0.046);
            const cc = new THREE.Color(CASE_COLS[Math.floor(rnd() * CASE_COLS.length)]);
            if (rnd() < 0.2) cc.copy(base).multiplyScalar(0.4).lerp(new THREE.Color(0x2e2a36), 0.4);
            blank(m, cc.lerp(gray, rnd() * 0.15));
          }
          return;
        }
        const { item, primary } = cell;
        const bz = run.zAt(0.1 + colIdx * lay.step) - (lay.faceOut ? 0 : 0.02);
        const bx = x + s * (lay.faceOut ? 0.4 : 0.36);
        const jitter = (rnd() - 0.5) * (lay.faceOut ? 0.06 : 0.02);
        if (lay.faceOut) mtx.makeRotationY(s > 0 ? Math.PI / 2 : -Math.PI / 2);
        else mtx.makeRotationY(s > 0 ? 0 : Math.PI);
        tmp.makeRotationZ(jitter);
        mtx.multiply(tmp);
        mtx.setPosition(bx, by, bz);
        inst.setMatrixAt(bi, mtx);
        col.copy(base).offsetHSL((rnd() - 0.5) * 0.06, 0, (rnd() - 0.5) * 0.16).lerp(gray, item.dust * 0.55);
        inst.setColorAt(bi, col);
        if (lay.faceOut) {
          // 1-3 blank copies behind it, a touch darker; more for the games you actually play
          const copies = 1 + (item.played ? 1 : 0) + (rnd() < 0.5 ? 1 : 0);
          for (let k = 1; k <= copies; k++) {
            const back = mtx.clone();
            back.multiply(tmp.makeRotationZ((rnd() - 0.5) * 0.05));
            back.setPosition(x + s * (0.4 - k * 0.043), by - 0.004 * k, bz + (rnd() - 0.5) * 0.012);
            blank(back, col.clone().multiplyScalar(0.62 - k * 0.08));
          }
        }
        const slot: Slot = { item, pos: new THREE.Vector3(bx, by, bz), side: s, aisleX: x + s * 1.3, faceOut: lay.faceOut, instance: bi, matrix: mtx.clone() };
        // extra facings click through to the same game; SAM points at the first one
        if (primary) slots.set(item.appId, slot);
        byInstance[bi] = slot;
        if (item.played) {
          // sticker on the face (face-out) or the spine top (spine-out)
          tmp.makeTranslation(lay.faceOut ? 0.05 : 0.08, 0.08, lay.faceOut ? 0.02 : 0);
          // spines are thin: a small dot there, or a dense aisle turns into a yellow stripe
          if (!lay.faceOut) tmp.multiply(new THREE.Matrix4().makeScale(0.55, 0.55, 0.55));
          stick.setMatrixAt(si++, mtx.clone().multiply(tmp));
        }
        bi++;
      });
      const sx = x + s * 0.46;
      // two faces back to back, so the sign reads (not mirrored) from the door and from the back of the store
      const signM = new THREE.MeshBasicMaterial({ map: aisleSignTexture(aisle.genre.toUpperCase(), hex(base.getHex())) });
      add(new THREE.PlaneGeometry(0.9, 0.34), signM, sx, 2.45, Z0 + 0.085);
      add(new THREE.PlaneGeometry(0.9, 0.34), signM, sx, 2.45, Z0 + 0.075, Math.PI);
      // hung from the ceiling grid on two chains
      [-0.36, 0.36].forEach((dx) => box(0.012, H - 2.62, 0.012, chainM, sx + dx, (2.62 + H) / 2, Z0 + 0.07));
    });
  });
  inst.count = bi;
  stick.count = si;
  inst.instanceMatrix.needsUpdate = true;
  stick.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  if (blankMats.length) {
    // six printed designs, dealt out in turn, so no two neighbors match
    const print = lam(0xffffff, { map: spineTexture() });
    for (let k = 0; k < SPINE_KINDS; k++) {
      const mine = blankMats.map((_, i) => i).filter((i) => (i * 5 + Math.floor(i / 7)) % SPINE_KINDS === k);
      if (!mine.length) continue;
      const blanks = new THREE.InstancedMesh(spineGeometry(k), print, mine.length);
      mine.forEach((i, n) => {
        blanks.setMatrixAt(n, blankMats[i]);
        blanks.setColorAt(n, blankCols[i].multiplyScalar(SPINE_LIFT));
      });
      blanks.computeBoundingSphere();
      scene.add(blanks);
    }
  }
  const shelfArt = new ShelfArt(inst, byInstance.filter(Boolean));

  // ---- new arrivals wall (left wall): newest releases, real box art, five across and tight. It sits back
  // from the front (NA.z is its center) so the spinner rack fits in front of it, by the monstera
  // A slim pegboard (10 cm, hung on the wall), so the left aisle keeps its width
  const NA = { z: -3.25, face: -W / 2 + 0.2 };
  box(0.1, 2.0, 2.2, lam(0xffffff, { map: repeatOf(peg, 2.2 / 0.5, 2.0 / 0.5) }), NA.face - 0.05, 1.0, NA.z);
  block(NA.face - 0.05, NA.z, 0.2, 2.3);
  sign('NEW ARRIVALS', 2.0, 0.36, '#a3f7bf', '#0b0c0b', NA.face + 0.005, 2.35, NA.z, Math.PI / 2, 26);
  const ARRIVAL_COLORS = [0xef5dff, 0xffd866, 0xa3f7bf, 0x5ac8fa, 0xff9f43, 0x9b8cff, 0xff3c38];
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 5; c++) {
      const item = opts.arrivals[r * 5 + c];
      const side = lam(ARRIVAL_COLORS[(r * 3 + c) % 7]);
      const face = item ? lam(0xffffff, { map: coverTexture(item, colorFor(item.genre)) }) : side;
      // +x face (index 0) shows the cover toward the room
      const m = box(0.05, 0.34, 0.25, [face, side, side, side, side, side], NA.face + 0.03, 0.65 + r * 0.52, NA.z + 0.8 - c * 0.4);
      if (item) clickables.push({ obj: m, hit: { kind: 'item', item } });
    }

  // ---- counter, CRT (the Picker), neon, leaderboard, security cam
  // painted laminate on the customer-facing sides (box faces: +x, -x, +y, -y, +z, -z)
  const ctrM = lam(0x45395a);
  const runFront = lam(0xffffff, { map: counterFrontTexture(3.0, true) });
  const returnFront = lam(0xffffff, { map: counterFrontTexture(1.9, false) });
  const endFront = lam(0xffffff, { map: counterFrontTexture(0.8, false) });
  const topM = lam(0xffffff, { map: counterTopTexture() });
  const counterParts = [
    box(0.8, 1.05, 3.0, [ctrM, runFront, ctrM, ctrM, endFront, ctrM], 3.9, 0.525, -2.6),
    box(0.9, 0.06, 3.1, topM, 3.9, 1.08, -2.6),
    box(1.9, 1.05, 0.8, [ctrM, ctrM, ctrM, ctrM, ctrM, returnFront], 4.85, 0.525, -4.0),
    box(2.0, 0.06, 0.9, topM, 4.85, 1.08, -4.0),
  ];
  block(3.9, -2.6, 0.9, 3.1);
  block(4.95, -2.4, 2.2, 3.6); // behind the counter is staff only
  const staffOnly = blocks[blocks.length - 1]; // ...except for SAM, whose walk grid leaves it out
  // Sam's counter model replaces the code-built one once it loads; the boxes stay as click and
  // walk proxies (hidden, still hit by the raycaster) and as the stand-in if the file is missing
  let alive = true;
  // a quarter turn lines its L up with the store's: long run facing the aisles, return at the back
  loadProp(PROP_URL.counter, { fit: { min: [3.45, 0, -4.45], max: [5.85, 1.11, -1.05], rotateY: Math.PI / 2 } }).then((model) => {
    if (!model) return;
    if (!alive) return disposeScene(model);
    counterParts.forEach((m) => (m.visible = false));
    scene.add(model);
    scene.traverse((o) => (o as THREE.Light).isLight && o.layers.enable(HI_RES_LAYER));
  });

  // things that tick: live CRT screens on the props
  const screenTicks: Array<(t: number) => void> = [];
  let signPokes = 0;
  // ---- closing time: the names of everything still sealed, drifting through the aisles in the dark
  let closed = false;
  const unlitColors = new Map<THREE.MeshBasicMaterial, THREE.Color>();
  const drift = new THREE.Group();
  scene.add(drift);
  type Ghost = { s: THREE.Sprite; age: number; life: number; v: THREE.Vector3 };
  const ghosts: Ghost[] = [];
  const sealedTitles = opts.inventory.shelved.filter((i) => !i.played && !i.extra).map((i) => i.title);
  const ghostColors = ['#a3f7bf', '#ef5dff', '#ffd866', '#9fc8d8'];
  const placeGhost = (g: Ghost) => {
    // anywhere in the store but right in your face
    do g.s.position.set((Math.random() - 0.5) * 10, 0.5 + Math.random() * 2, -0.8 - Math.random() * (D - 2));
    while (g.s.position.distanceTo(pos) < 3);
    g.v.set((Math.random() - 0.5) * 0.12, 0.04 + Math.random() * 0.08, (Math.random() - 0.5) * 0.12);
    g.age = 0;
    g.life = 7 + Math.random() * 6;
  };
  const makeGhost = (title: string, i: number) => {
    const color = ghostColors[i % ghostColors.length];
    const text = title.length > 28 ? title.slice(0, 27) + '…' : title;
    const tex = canvasTexture(256, 32, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.font = '22px monospace';
      g.textAlign = 'center';
      g.shadowColor = color;
      g.shadowBlur = 8;
      g.fillStyle = color;
      g.fillText(text.toUpperCase(), w / 2, 23);
    });
    tex.magFilter = THREE.LinearFilter;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    s.scale.set(1.6, 0.2, 1);
    s.layers.set(HI_RES_LAYER);
    const ghost: Ghost = { s, age: 0, life: 1, v: new THREE.Vector3() };
    placeGhost(ghost);
    ghost.age = Math.random() * ghost.life; // start mid-drift, not all at once
    drift.add(s);
    ghosts.push(ghost);
  };
  const setClosed = (on: boolean) => {
    if (on === closed) return;
    closed = on;
    // unlit materials (signs, the ceiling, posters) don't care about the lights, so dim them by hand;
    // neon (transparent, no depth write) stays on, like it would
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!m || Array.isArray(m) || !(m instanceof THREE.MeshBasicMaterial) || (m.transparent && !m.depthWrite) || o.name === 'screen' || o.userData.outside) return;
      if (on) {
        if (!unlitColors.has(m)) unlitColors.set(m, m.color.clone());
        m.color.copy(unlitColors.get(m)!).multiplyScalar(0.22);
      }
    });
    // every one of them, in the scene or not: the ceiling tubes' lit picture is off its hook while you're closed
    if (!on) unlitColors.forEach((c, m) => m.color.copy(c));
    lightStore();
    ceilingLights.forEach((l) => (l.visible = !on));
    troffers.forEach((t) => (t.material = on ? trofferOff : trofferOn));
    // the exit sign of it all: one tube by the door stays on, dim
    if (on && troffers[1]) troffers[1].material = trofferDim;
    if (on) {
      // a fresh 24 every time you close up
      ghosts.splice(0).forEach((g) => {
        g.s.material.map?.dispose();
        g.s.material.dispose();
        drift.remove(g.s);
      });
      [...sealedTitles].sort(() => Math.random() - 0.5).slice(0, 24).forEach(makeGhost);
    }
    drift.visible = on;
    samLeaves(on);
  };
  // ---- SAM clocks out through the front door when you close up, and comes back in when you reopen
  const DOOR_IN: Pt = [0, -0.45];
  type Trip = { pts: THREE.Vector3[]; i: number; done: () => void };
  let trip: Trip | null = null;
  let samGone = false;
  const walkSam = (to: Pt, done: () => void) => {
    const route = samNav().path([sam.position.x, sam.position.z], to);
    if (!route) return done();
    trip = { pts: route.slice(1).map(([x, z]) => new THREE.Vector3(x, 0, z)), i: 0, done };
    clerk.setMode('walk');
  };
  const goneFromView = () => {
    samGone = true;
    sam.visible = false;
    sam.position.set(0, -50, 0); // out of the room, so clicks in the dark don't find her
  };
  const samLeaves = (leaving: boolean) => {
    wander = null;
    clerk.pointAt(null);
    // reduced motion, or the stand-in: no walk, she's just gone (or back)
    if (reduce || !clerk.loaded) {
      trip = null;
      if (leaving) goneFromView();
      else {
        sam.visible = true;
        samGone = false;
        resetSam();
      }
      return;
    }
    if (leaving) {
      walkSam(DOOR_IN, () => {
        sfx.bell();
        goneFromView();
      });
    } else if (samGone) {
      // back in through the door, bell and all, and over to the counter
      samGone = false;
      sam.position.set(DOOR_IN[0], 0, DOOR_IN[1]);
      sam.visible = true;
      sfx.bell();
      walkSam([SAM_HOME.x, SAM_HOME.z], resetSam);
    } else {
      // reopened before she got out: she turns round and goes back
      walkSam([SAM_HOME.x, SAM_HOME.z], resetSam);
    }
  };
  const updateTrip = (dt: number) => {
    if (!trip) return;
    const t = trip;
    if (stepSam(t.pts[t.i], dt) && ++t.i >= t.pts.length) {
      trip = null;
      t.done();
    }
  };
  const updateGhosts = (dt: number) => {
    if (!closed) return;
    ghosts.forEach((g) => {
      g.age += dt;
      if (g.age > g.life) placeGhost(g);
      g.s.position.addScaledVector(g.v, dt);
      const k = g.age / g.life;
      // and fade out of the way as you walk up to one
      const near = Math.min(1, Math.max(0, (g.s.position.distanceTo(pos) - 1.2) / 1.5));
      (g.s.material as THREE.SpriteMaterial).opacity = (reduce ? 0.7 : Math.min(1, k * 4, (1 - k) * 4)) * 0.85 * near;
    });
  };
  let leanFrom: { p: THREE.Vector3; t: THREE.Vector3 } | null = null;
  /** Short one-off animations (easter eggs): each runs until it returns false. */
  const anims: Array<(dt: number) => boolean> = [];
  const eggs = new Map<EggId, THREE.Object3D>();
  const egg = (obj: THREE.Object3D, id: EggId) => {
    eggs.set(id, obj);
    clickables.push({ obj, hit: { kind: 'egg', egg: id } });
  };
  /** A wobble about the object's current pose: yaw sway or a hop, decaying over `dur` seconds. */
  const wobble = (obj: THREE.Object3D, kind: 'sway' | 'hop' | 'pan', dur: number) => {
    if (reduce) return;
    const ry = obj.rotation.y;
    const y = obj.position.y;
    const rz = obj.rotation.z;
    let t = 0;
    anims.push((dt) => {
      t += dt;
      const k = Math.min(1, t / dur);
      const fall = 1 - k;
      if (kind === 'sway') obj.rotation.z = rz + Math.sin(t * 22) * 0.06 * fall;
      if (kind === 'hop') obj.position.y = y + Math.abs(Math.sin(t * 18)) * 0.05 * fall;
      if (kind === 'pan') obj.rotation.y = ry + Math.sin(k * Math.PI * 2) * 0.45;
      if (k >= 1) {
        obj.rotation.y = ry;
        obj.rotation.z = rz;
        obj.position.y = y;
        return false;
      }
      return true;
    });
  };
  // the dust inspection card, framed on the pillar left of the door, facing in
  if (opts.dustGrade) {
    // hung by someone in a hurry: a little low, a little left, a few degrees off
    const frame = box(0.32, 0.42, 0.03, lam(0x3b3848), -1.44, 1.42, -0.03);
    frame.rotation.z = -0.07;
    const gradeCard = add(new THREE.PlaneGeometry(0.28, 0.373), new THREE.MeshBasicMaterial({ map: gradeCardTexture(opts.dustGrade), color: 0xe8e4d8 }), -1.44, 1.42, -0.05, Math.PI);
    gradeCard.rotation.z = 0.07;
    clickables.push({ obj: gradeCard, hit: { kind: 'grade' } });
  }
  // the light switch, on the pillar right of the door: closing time (the store's zen mode)
  const plate = box(0.09, 0.14, 0.015, lam(0xe8e2d0), 1.43, 1.25, -0.01);
  const toggle = box(0.025, 0.045, 0.02, lam(0xf6f3ea), 1.43, 1.265, -0.025);
  clickables.push({ obj: plate, hit: { kind: 'lights' } }, { obj: toggle, hit: { kind: 'lights' } });
  egg(doorGlass, 'door');
  egg(catGlass, 'door');
  // ---- the shop bell: brass, on a sprung bracket off the inside of the door header. Click it and it rings
  const brass = lam(0xc9a03c, { side: THREE.DoubleSide });
  box(0.012, 0.012, 0.1, brass, 0.72, DOORWAY.top - 0.09, -0.06); // the bracket
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0.72, DOORWAY.top - 0.09, -0.11);
  scene.add(bellPivot);
  // (add() puts things in the scene at local coordinates; moving them onto the pivot keeps those)
  bellPivot.add(box(0.006, 0.03, 0.006, brass, 0, -0.015, 0));
  bellPivot.add(add(new THREE.CylinderGeometry(0.013, 0.038, 0.055, 12, 1, true), brass, 0, -0.055, 0));
  bellPivot.add(add(new THREE.SphereGeometry(0.008, 8, 6), lam(0x8a6a24), 0, -0.084, 0));
  // a bigger, invisible target than the bell itself, so it's clickable from the floor
  const bellHit = add(new THREE.BoxGeometry(0.16, 0.18, 0.16), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), 0, -0.05, 0);
  bellPivot.add(bellHit);
  egg(bellHit, 'shop-bell');
  const ringBell = () => {
    if (reduce) return;
    let t = 0;
    anims.push((dt) => {
      t += dt;
      bellPivot.rotation.x = Math.sin(t * 16) * 0.5 * Math.exp(-t * 2.2);
      if (t < 2) return true;
      bellPivot.rotation.x = 0;
      return false;
    });
  };
  egg(openSign, 'open-sign');
  windowPanes.forEach((p) => clickables.push({ obj: p, hit: { kind: 'egg', egg: 'window' } }));

  // ---- catalog kiosk: click it and you lean in to its screen, then the full-screen catalog takes over (ui/Catalog). Against the front wall
  // between the ficus and the returns drop, facing into the store: it needs an outlet.
  const KIOSK = { x: -3.3, z: -0.5 };
  // the kiosk faces into the store (-z); until the model says otherwise, its glass is about here
  const kioskGlass = { at: new THREE.Vector3(KIOSK.x + 0.13, 1.17, KIOSK.z - 0.16), normal: new THREE.Vector3(0, 0, -1) };
  block(KIOSK.x, KIOSK.z, 0.95, 0.95);
  const kioskScreen = canvasTexture(128, 96, () => {});
  const drawKiosk = (cursor: boolean) => {
    const g = (kioskScreen.image as HTMLCanvasElement).getContext('2d')!;
    px(g, '#06140b', 0, 0, 128, 96);
    g.fillStyle = '#7dff9a';
    g.font = 'bold 10px monospace';
    g.fillText('UNPLAYED CATALOG', 8, 18);
    px(g, '#2f8a4a', 8, 23, 112, 1);
    g.font = '9px monospace';
    g.fillText(`${inventory.total} TITLES ON FILE`, 8, 38);
    g.fillText(`${inventory.total - inventory.playedCount} NEVER CHECKED OUT`, 8, 50);
    g.fillText('> FIND A GAME', 8, 72);
    if (cursor) px(g, '#7dff9a', 86, 64, 6, 9);
    kioskScreen.needsUpdate = true;
  };
  drawKiosk(true);
  loadProp(PROP_URL.kiosk, {
    place: { at: [KIOSK.x, KIOSK.z], height: 1.4, rotateY: Math.PI },
    screens: [{ center: [-0.169, 1.594, 0.2], size: [0.525, 0.368], texture: kioskScreen, corner: 0.012, decal: 0.12 }],
  }).then((model) => {
    if (!model) return;
    if (!alive) return disposeScene(model);
    scene.add(model);
    clickables.push({ obj: model, hit: { kind: 'kiosk' } });
    // where to lean in to: the glass's center and the way it faces
    const glass = model.getObjectByName('screen-anchor') ?? model.getObjectByName('screen');
    if (glass) {
      model.updateMatrixWorld(true);
      glass.getWorldPosition(kioskGlass.at);
      kioskGlass.normal.set(0, 0, 1).applyQuaternion(glass.getWorldQuaternion(new THREE.Quaternion()));
    }
    let last = -1;
    screenTicks.push((t) => {
      const on = Math.floor(t * 2) % 2 === 0;
      if (+on !== last) drawKiosk(on);
      last = +on;
    });
  });
  const kioskGlow = new THREE.PointLight(0x7dff9a, 0.3, 1.2);
  kioskGlow.position.set(KIOSK.x + 0.17, 1.45, KIOSK.z - 0.6);
  scene.add(kioskGlow);

  // ---- TV cart at the end of the middle aisle: an attract loop of your sealed games, oldest first.
  // A burst of static, the game's title card, then its Steam trailer, muted, drawn onto the screen a
  // frame at a time (so it gets the CRT's pixels); no trailer, or no way to reach one, and the card
  // just holds a little longer. Pick a game up and the TV puts that one on.
  // The loop favors your unopened games that have a trailer, oldest first: it looks a few games ahead and
  // skips the ones Steam has no trailer for. Click the cart to lean in and flip through them yourself.
  // The store's own infomercial is on first, and comes back around between trailers; click it to watch the
  // whole thing with sound.
  const TV = { x: -0.2, z: -D + 0.55 };
  block(TV.x, TV.z, 1.1, 0.8);
  /** Where you lean in to watch: the middle of the tube and the way it faces. */
  const tvView = { at: new THREE.Vector3(TV.x, 1.27, TV.z + 0.27), normal: new THREE.Vector3(0, 0, 1) };
  const TVW = 128;
  const TVH = 96;
  const tvScreen = canvasTexture(TVW, TVH, () => {});
  const tvG = (tvScreen.image as HTMLCanvasElement).getContext('2d')!;
  const sealedOldest = opts.inventory.shelved
    .filter((i) => !i.extra && !i.played)
    .sort((a, b) => (a.releaseDate ?? '9999').localeCompare(b.releaseDate ?? '9999'));
  const tvQueue = sealedOldest.length ? sealedOldest : opts.posters;
  // what we know about each game's trailers: true (has one), false (none); unknown until looked up
  const tvHas = new Map<number, boolean>();
  let tvReached = false; // has a lookup ever come back (offline, or in a sandboxed preview, it never does)
  let tvSkip = true; // games without a trailer flash by; off once trailers turn out not to play here
  let tvNone = 0; // how many are known to have none: once it's all of them, the cards just take their time
  const knowTv = (appId: number, has: boolean) => {
    if (!has && tvHas.get(appId) !== false) tvNone++;
    tvHas.set(appId, has);
  };
  const lookAhead = (from: number, n = 8) => {
    for (let k = 0; k < Math.min(n, tvQueue.length); k++) {
      const it = tvQueue[(from + k) % tvQueue.length];
      if (tvHas.has(it.appId)) continue;
      void trailerCount(it.appId).then((n) => {
        if (n === null) return;
        tvReached = true;
        knowTv(it.appId, n > 0);
      });
    }
  };
  /** The next index in dir that isn't known to have no trailer (or just the next, if none are known to). */
  const stepTv = (from: number, dir: 1 | -1) => {
    const n = Math.max(1, tvQueue.length);
    for (let k = 1; k <= n; k++) {
      const i = (((from + dir * k) % n) + n) % n;
      if (tvHas.get(tvQueue[i]?.appId) !== false) return i;
    }
    return (((from + dir) % n) + n) % n;
  };
  let tvWatching = false;
  const tvArt = new Map<number, CanvasImageSource>();
  const artFor = (item: StoreItem) => {
    if (!tvArt.has(item.appId)) {
      tvArt.set(item.appId, null as unknown as CanvasImageSource); // asked
      loadCover(item, 48, 72).then((img) => img && tvArt.set(item.appId, img));
    }
    return tvArt.get(item.appId) ?? null;
  };
  const drawStatic = () => {
    for (let y = 0; y < TVH; y += 2) for (let x = 0; x < TVW; x += 2) px(tvG, Math.random() > 0.5 ? '#c8d0d8' : '#2a2e36', x, y, 2, 2);
    tvScreen.needsUpdate = true;
  };
  const drawCard = (item: StoreItem, label: string) => {
    px(tvG, '#0b0c14', 0, 0, TVW, TVH);
    const art = artFor(item);
    if (art) tvG.drawImage(art, 42, 13, 44, 66);
    else px(tvG, hex(colorFor(item.genre)), 42, 13, 44, 66);
    px(tvG, '#0b0c14', 0, 80, TVW, 16);
    tvG.fillStyle = '#ffd866';
    tvG.font = 'bold 8px monospace';
    tvG.textAlign = 'center';
    const t = item.title.toUpperCase();
    tvG.fillText(t.length > 22 ? t.slice(0, 21) + '…' : t, 64, 88);
    tvG.fillStyle = '#9fc8d8';
    tvG.font = '7px monospace';
    tvG.fillText(label, 64, 95);
    tvG.textAlign = 'left';
    tvG.fillStyle = '#ff3c38';
    tvG.fillText('● NOW SHOWING', 4, 9);
    tvScreen.needsUpdate = true;
  };
  const sealedLabel = (item: StoreItem) =>
    item.played ? (item.playtimeHidden ? 'PLAYED' : `${Math.max(1, Math.round(item.playtimeMinutes / 60))} HRS LOGGED`) : item.releaseDate ? `SEALED SINCE ${item.releaseDate.slice(0, 4)}` : 'STILL SEALED';
  // the trailer's frame, letterboxed into the 4:3 tube, with the title along the bottom
  const drawFrame = (v: HTMLVideoElement, item: StoreItem) => {
    const vw = v.videoWidth || 16;
    const vh = v.videoHeight || 9;
    const fh = Math.round((TVW * vh) / vw);
    px(tvG, '#000000', 0, 0, TVW, TVH);
    tvG.drawImage(v, 0, Math.round((TVH - 12 - fh) / 2), TVW, fh);
    for (let y = 1; y < TVH; y += 2) px(tvG, 'rgba(0,0,0,0.18)', 0, y, TVW, 1);
    px(tvG, '#0b0c14', 0, TVH - 12, TVW, 12);
    tvG.fillStyle = '#ffd866';
    tvG.font = 'bold 7px monospace';
    tvG.textAlign = 'center';
    const t = item.title.toUpperCase();
    tvG.fillText(t.length > 24 ? t.slice(0, 23) + '…' : t, 64, TVH - 3);
    tvG.textAlign = 'left';
    tvScreen.needsUpdate = true;
  };
  const trailer = createTrailerPlayer();
  // the loop: static, card (while the trailer list loads), trailer (up to 40 s, a picked-up game's
  // up to 90 s), next
  let tvIndex = -1; // the first step lands on 0
  let tvItem: StoreItem | null = null; // null: the infomercial
  let tvPhase: 'static' | 'card' | 'starting' | 'video' = 'static';
  const tape = createTape();
  const TAPE_TURN = 40; // seconds on, like a trailer's
  const TAPE_EVERY = 150; // seconds of trailers before it comes back around
  let tapeOff = 0; // when it last went off
  let tapeHeld = false; // someone's watching it with sound, over the TV
  let tvSince = 0;
  let tvClock = 0;
  let tvRequested: StoreItem | null = null; // picked up: play this next
  let tvRequestedNow = false;
  let tvFailed = false;
  let tvClickable: (typeof clickables)[number] | null = null; // once the cart's in; what a click does follows what's on
  // the tape's label: before its first frame, and all there is with reduced motion
  const drawTapeCard = () => {
    px(tvG, '#1c2a86', 0, 0, TVW, TVH);
    tvG.textAlign = 'center';
    tvG.fillStyle = '#f6f3ea';
    tvG.font = 'bold 8px monospace';
    tvG.fillText('AS SEEN ON TV', 64, 26);
    tvG.fillStyle = '#ffd866';
    tvG.font = 'bold 20px monospace';
    tvG.fillText('UNPLAYED', 64, 52);
    tvG.fillStyle = '#f6f3ea';
    tvG.font = 'bold 8px monospace';
    tvG.fillText('THE INFOMERCIAL', 64, 70);
    tvG.textAlign = 'left';
    tvScreen.needsUpdate = true;
  };
  // the store draws more often than a video has something new: only repaint the tube when there's a new frame
  let tvShown = -1;
  const freshFrame = (v: HTMLVideoElement, fps: number) => {
    const frame = Math.floor(v.currentTime * fps);
    if (frame === tvShown) return false;
    tvShown = frame;
    return true;
  };
  const drawTape = (v: HTMLVideoElement) => {
    tvG.drawImage(v, 0, 0, TVW, TVH);
    for (let y = 1; y < TVH; y += 2) px(tvG, 'rgba(0,0,0,0.18)', 0, y, TVW, 1);
    tvScreen.needsUpdate = true;
  };
  const nextTv = (dir: 1 | -1 = 1) => {
    trailer.stop();
    if (!tvItem) {
      tape.pause();
      tapeOff = tvClock;
    }
    if (tvRequested) {
      tvItem = tvRequested;
      tvRequestedNow = true;
      tvRequested = null;
    } else if (!tvQueue.length || (tvItem && !tvWatching && !tape.failed && tvClock - tapeOff > TAPE_EVERY)) {
      tvRequestedNow = false;
      tvItem = null;
    } else {
      tvRequestedNow = false;
      tvIndex = stepTv(tvIndex, dir);
      tvItem = tvQueue[tvIndex] ?? null;
      lookAhead(tvIndex);
    }
    tvPhase = 'static';
    tvShown = -1;
    tvSince = tvClock;
    tvFailed = false;
    if (tvClickable) tvClickable.hit = { kind: 'tv', tape: !tvItem };
  };
  lookAhead(0, 12);
  const showOnTv = (item: StoreItem | null) => {
    if (!item || item.appId === tvItem?.appId) return;
    tvRequested = item;
    if (tvPhase !== 'static') nextTv();
  };
  drawTapeCard();
  loadProp(PROP_URL.tvcart, {
    place: { at: [TV.x, TV.z], height: 1.55 },
    // measured off the model's own glass (front-on render of its texture): covers the baked cyan to the bezel,
    // and the projector sits mid-glass so the curved rim is inside it
    screens: [{ center: [-0.009, 1.566, 0.21], size: [0.766, 0.532], texture: tvScreen, decal: 0.12, corner: 0.05 }],
  }).then((model) => {
    if (!model) return;
    if (!alive) return disposeScene(model);
    scene.add(model);
    tvClickable = { obj: model, hit: { kind: 'tv', tape: !tvItem } };
    clickables.push(tvClickable);
    screenTicks.push((t) => {
      tvClock = t;
      if (tapeHeld) return;
      const item = tvItem;
      const age = t - tvSince;
      // off the sales floor (out back, or outside): no trailer streaming to an empty room
      if (backroom.active) {
        if (trailer.video) trailer.stop();
        if (!item) tape.pause();
        if (tvPhase === 'video' || tvPhase === 'starting') tvPhase = 'card';
        return;
      }
      if (tvPhase === 'static') {
        if (reduce || age > 0.35) {
          tvPhase = 'card';
          tvSince = t;
          if (item) drawCard(item, sealedLabel(item));
          else drawTapeCard();
        } else drawStatic();
        return;
      }
      if (!item) {
        // the infomercial: its card until the tape rolls
        if (tvPhase === 'card' && !reduce && !tape.failed) {
          tape.play();
          tvPhase = 'video';
        }
        if (tvPhase === 'video' && tape.failed) {
          tvPhase = 'card';
          drawTapeCard();
        }
        if (tvPhase === 'video' && tape.video && freshFrame(tape.video, 15)) drawTape(tape.video);
        if (tvQueue.length && age > (tvPhase === 'video' ? TAPE_TURN : 6)) nextTv();
        return;
      }
      if (tvPhase === 'card') {
        drawCard(item, sealedLabel(item)); // repaint as the cover arrives
        // reduced motion: cards only, no video
        if (!reduce && !tvFailed && age > 2.2) {
          tvPhase = 'starting';
          tvSince = t;
          void trailerCount(item.appId).then(async (n) => {
            if (n !== null) {
              tvReached = true;
              knowTv(item.appId, n > 0);
            }
            const list = n ? await trailersFor(item.appId) : [];
            if (tvItem !== item || tvPhase !== 'starting') return;
            const ok = list.length > 0 && (await trailer.play(list[0].hls));
            if (list.length && !ok) tvSkip = false; // it has one but it won't play here: let the card sit
            if (tvItem !== item || tvPhase !== 'starting') return trailer.stop();
            if (ok) {
              tvPhase = 'video';
              tvSince = tvClock;
            } else {
              tvFailed = true;
              tvPhase = 'card';
            }
          });
        } else if (age > (tvFailed ? (tvSkip && tvReached && tvNone < tvQueue.length ? 0.6 : 4) : 6)) nextTv();
        return;
      }
      if (tvPhase === 'starting') {
        if (age > 12) {
          trailer.stop();
          tvFailed = true;
          tvPhase = 'card';
        }
        return;
      }
      // video
      const v = trailer.video;
      if (!v || v.ended || age > (tvRequestedNow || tvWatching ? 90 : 40)) return nextTv();
      if (v.readyState >= 2 && freshFrame(v, 30)) drawFrame(v, item);
    });
  });
  const tvGlow = new THREE.PointLight(0x9ad8ff, 1.6, 3.2);
  tvGlow.position.set(TV.x, 1.6, TV.z + 0.7);
  scene.add(tvGlow);

  // ---- set dressing: decoration only (no click), each with its footprint blocked
  const dress = (
    url: string,
    x: number,
    z: number,
    height: number,
    rotateY: number,
    foot: [number, number] | null,
    onLoad?: (m: THREE.Object3D) => void,
    look: { tint?: number; dither?: boolean } = {},
  ) => {
    if (foot) block(x, z, foot[0], foot[1]);
    loadProp(url, { place: { at: [x, z], height, rotateY }, ...look }).then((model) => {
      if (!model) return;
      if (!alive) return disposeScene(model);
      scene.add(model);
      onLoad?.(model);
    });
  };
  // front-left, stepped out of the corner so it has room between the window gate and New Arrivals:
  // Sam's monstera, wide and low, its long side along the front wall
  // (full brightness, no dither: dark leaves in a dim corner otherwise read as one green smudge)
  dress(PROP_URL.monstera, -4.6, -1.2, 1.1, 0.12, [1.4, 0.8], (m) => egg(m, 'ficus'), { tint: 0xffffff, dither: false });
  dress(PROP_URL.ficus, 5.4, -D + 0.45, 1.6, -0.6, [0.7, 0.6]); // back-right, past the stockroom door
  // flush to the right wall just past the counter, under the near most-played poster; its RETURNS sign is on
  // the end facing the counter, so leave a gap to read it
  dress(PROP_URL.returncart, W / 2 - 0.35, CART.z, 1.05, -Math.PI / 2, [0.5, 0.9]);
  dress(PROP_URL.baskets, 1.55, -0.38, 0.45, Math.PI / 2 + 0.15, [0.4, 0.5], (m) => egg(m, 'baskets')); // by the door, turned sideways between the tower and Staff Picks

  // ---- security (Sam's models): an anti-theft pedestal either side of the doors, just inside and in line
  // with the door frame (the mat runs between them), broad faces turned to each other; nothing in here has a tag on it.
  [-1, 1].forEach((s) => dress(PROP_URL.eastower, s * 1.15, -0.45, 1.7, (s * -Math.PI) / 2, [0.28, 0.5]));
  // ...except they still go off: walk between them carrying a box and the lamps on top flash
  const easOff = lam(0x3a1212);
  const easOn = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  const easLamps = [-1, 1].map((s) => box(0.05, 0.035, 0.26, easOff, s * 1.15, 1.715, -0.45));
  const GATE_Z = -0.45;
  let carrying = false;
  let gateZ = 0; // where you were last frame, to catch you crossing the line
  let alarmT = 0;
  let alarms = 0;
  const ALARM_LINES = [
    ['Beep beep.', "Nothing in here has a tag. They go off when they feel like it."],
    ["You can't steal your own games.", 'People have tried. Mostly in the RPG aisle.'],
    ["The towers think you're a flight risk.", "They're not wrong."],
  ];
  const soundAlarm = () => {
    alarmT = 3;
    sfx.alarm();
    clerk.react('shake-annoyed');
    say(ALARM_LINES[Math.min(alarms++, ALARM_LINES.length - 1)]);
    let t = 0;
    anims.push((dt) => {
      t += dt;
      const on = t < 1.1 && Math.floor(t * 6) % 2 === 0;
      easLamps.forEach((l) => (l.material = on ? easOn : easOff));
      return t < 1.1;
    });
  };
  // and a folding scissor gate stowed at the far end of each window, floor to the top of the glass (WIN.y1),
  // hinge side to the side wall, ready to be dragged across at closing (the right-hand model's hinges are on
  // its right, so the left one is mirrored). Scaled evenly, it's 0.505 wide and 0.194 deep per meter of height.
  const GATE = { h: WIN.y1, w: WIN.y1 * 0.505, d: WIN.y1 * 0.194 };
  [-1, 1].forEach((s) =>
    dress(PROP_URL.securitygate, s * (W / 2 - 0.12 - GATE.w / 2), -0.08 - GATE.d / 2, GATE.h, Math.PI, [GATE.w + 0.04, GATE.d + 0.04], (m) => {
      if (s < 0) m.scale.x *= -1;
    }),
  );

  // ---- the spinner rack in front of New Arrivals (Sam's): strategy guides for the games you quit inside
  // an hour (the Open Box table's games), over Sam's own invented covers. Click a guide for its game;
  // anywhere else on the rack gives it a spin.
  const RACK = { x: -5.38, z: -1.85 }; // in front of New Arrivals, between it and the monstera
  block(RACK.x, RACK.z, 0.45, 0.45);
  const rackStandIn = [
    box(0.03, 1.4, 0.03, lam(0x2a2a2a), RACK.x, 0.7, RACK.z),
    ...[0.48, 0.84, 1.2].map((y, i) => box(0.3, 0.3, 0.3, lam([0xef5dff, 0xffd866, 0xa3f7bf][i]), RACK.x, y, RACK.z)),
  ];
  let guideRack: GuideRack | null = null;
  let rackSpin = 0;
  // turned a quarter so its first face (your first guides) looks into the room
  loadProp(PROP_URL.spinner, { place: { at: [RACK.x, RACK.z], height: 1.46, rotateY: Math.PI / 2 } }).then((model) => {
    if (!model) return;
    if (!alive) return disposeScene(model);
    rackStandIn.forEach((m) => (m.visible = false));
    scene.add(model);
    guideRack = dressGuideRack(model, opts.openBox ?? [], (it) => colorFor(it.genre));
    guideRack.pockets.forEach(({ obj, item }) => item && clickables.push({ obj, hit: { kind: 'item', item } }));
    egg(model, 'spinner');
  });
  const spinRack = (car: THREE.Object3D) => {
    if (reduce) {
      car.rotation.y += Math.PI / 2; // a quarter turn, no spin
      return;
    }
    const turning = rackSpin > 0;
    rackSpin = Math.min(9, rackSpin + 5);
    if (turning) return; // already going: just faster
    anims.push((dt) => {
      car.rotation.y += rackSpin * dt;
      rackSpin *= Math.exp(-dt * 1.1);
      if (rackSpin > 0.05) return true;
      rackSpin = 0;
      return false;
    });
  };
  dress(PROP_URL.hightop, -3.1, -D + 0.55, 1.05, 0, [0.8, 0.8]); // beside the arcade cabinets
  dress(PROP_URL.gumball, -2.4, -D + 0.45, 1.2, 0.3, [0.5, 0.5]); // right beside the high-top
  // a TV hung from the ceiling on the left wall, just past the stowed security gate (it used to hang in the
  // corner, through the gate's top) and over the monstera, angled into the store: same loop as the cart
  // Click it to change the channel: 3 mirrors the attract loop, the rest are about your library.
  const cornerTv = canvasTexture(128, 96, () => {});
  const shelvedGames = opts.inventory.shelved.filter((i) => !i.extra);
  const playedN = shelvedGames.filter((i) => i.played).length;
  const dustiest = [...shelvedGames].sort((a, b) => b.dust - a.dust)[0];
  const hoursLogged = Math.round(shelvedGames.reduce((t, i) => t + i.playtimeMinutes, 0) / 60);
  const CHANNELS = ['NOW SHOWING', 'DUST REPORT', 'SPORTS', 'WEATHER', 'NO SIGNAL'] as const;
  const CH_NUM = ['03', '04', '06', '08', '13'];
  let channel = 0;
  let osd = 0; // seconds the channel number stays up
  let tvStatic = 0;
  const drawCorner = () => {
    const g = (cornerTv.image as HTMLCanvasElement).getContext('2d')!;
    const name = CHANNELS[channel];
    if (tvStatic > 0 || name === 'NO SIGNAL') {
      for (let y = 0; y < 96; y += 2) for (let x = 0; x < 128; x += 2) px(g, Math.random() > 0.5 ? '#c8d0d8' : '#2a2e36', x, y, 2, 2);
      if (name === 'NO SIGNAL' && tvStatic <= 0) {
        px(g, '#0b0c14', 30, 40, 68, 14);
        g.fillStyle = '#f6f3ea';
        g.font = 'bold 8px monospace';
        g.textAlign = 'center';
        g.fillText('NO SIGNAL', 64, 50);
      }
    } else if (name === 'NOW SHOWING') {
      g.drawImage(tvScreen.image as HTMLCanvasElement, 0, 0);
    } else {
      px(g, name === 'DUST REPORT' ? '#2b1e4a' : name === 'SPORTS' ? '#0f3d2a' : '#123a6b', 0, 0, 128, 96);
      g.textAlign = 'center';
      g.fillStyle = '#ffd866';
      g.font = 'bold 9px monospace';
      g.fillText(name, 64, 14);
      g.font = '8px monospace';
      g.fillStyle = '#f6f3ea';
      const line = (t: string, y: number, color = '#f6f3ea') => {
        g.fillStyle = color;
        g.fillText(t.length > 24 ? t.slice(0, 23) + '…' : t, 64, y);
      };
      if (name === 'DUST REPORT' && dustiest) {
        line('DUSTIEST ON THE SHELF:', 32, '#9fc8d8');
        line(dustiest.title.toUpperCase(), 46);
        line(dustiest.lastPlayed ? `LAST PLAYED ${dustiest.lastPlayed.slice(0, 4)}` : dustiest.played ? 'PLAYED' : 'STILL SEALED', 60, '#ff9f43');
        px(g, '#f6f3ea', 24, 70, 80, 8);
        px(g, '#ff3c38', 25, 71, Math.round(78 * Math.max(0.15, dustiest.dust)), 6);
      } else if (name === 'SPORTS') {
        line('YOU', 36, '#9fc8d8');
        line('BACKLOG', 62, '#ff9f43');
        g.font = 'bold 14px monospace';
        line(String(playedN), 50);
        line(String(shelvedGames.length - playedN), 78);
      } else if (name === 'WEATHER') {
        line('LOCAL FORECAST', 30, '#9fc8d8');
        line(`${outsidePhase.toUpperCase()} · DUSTY`, 46);
        line('100% CHANCE OF', 62);
        line(opts.inventory.playtimeHidden ? 'MORE DUST' : `${hoursLogged} MORE HRS`, 74, '#ffd866');
      }
    }
    if (osd > 0) {
      g.textAlign = 'right';
      g.font = 'bold 10px monospace';
      g.fillStyle = '#2ed3b7';
      g.fillText(`CH ${CH_NUM[channel]}`, 122, 12);
    }
    cornerTv.needsUpdate = true;
  };
  // painted only when it has something new: static, the channel number, a new picture on the cart, the time of day
  let cornerShown = '';
  screenTicks.push(() => {
    const moving = tvStatic > 0 || osd > 0 || CHANNELS[channel] === 'NO SIGNAL';
    const now = moving ? '' : `${channel} ${outsidePhase} ${CHANNELS[channel] === 'NOW SHOWING' ? tvScreen.version : ''}`;
    if (!moving && now === cornerShown) return;
    cornerShown = now;
    drawCorner();
  });
  loadProp(PROP_URL.crt, {
    place: { at: [-5.45, -1.35], height: 1.0, y: H - 1.0, rotateY: 2.1 },
    screens: [CRT_GLASS(cornerTv)],
  }).then((model) => {
    if (!model) return;
    if (!alive) return disposeScene(model);
    scene.add(model);
    egg(model, 'corner-tv');
  });
  // ---- the member's own card on the counter, customer side, in a little clear stand (opens your membership
  // card). Drawn by the same cardArt as the card view, at full screen resolution so its name and photo read
  // (setMembership); until the membership's in, the stand holds a blank card in the house colors.
  const cardCanvas = document.createElement('canvas');
  cardCanvas.width = CARD_W;
  cardCanvas.height = CARD_H;
  const cardTex = new THREE.CanvasTexture(cardCanvas);
  cardTex.colorSpace = THREE.SRGBColorSpace;
  cardTex.anisotropy = 4;
  {
    const g = cardCanvas.getContext('2d')!;
    g.fillStyle = '#1b1430';
    g.fillRect(0, 0, CARD_W, CARD_H);
    g.fillStyle = '#a3f7bf';
    g.font = '52px VT323, monospace';
    g.fillText('UNPLAYED', 34, 70);
  }
  const cardMat = new THREE.MeshBasicMaterial({ map: cardTex, toneMapped: false });
  // drawn after the low-res pass: hidden wherever the scene is in front of it, and its rounded corners cut
  const uCorner = { value: new THREE.Vector2(22 / (CARD_W / 2), 22 / (CARD_H / 2)) };
  cardMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, hiResUniforms, { uCorner });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCardUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvCardUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCardUv;\nuniform sampler2D uSceneDepth;\nuniform vec2 uScreen;\nuniform vec2 uCorner;')
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
if (gl_FragCoord.z > texture2D(uSceneDepth, gl_FragCoord.xy / uScreen).r + 0.00002) discard;
vec2 k = (abs(vCardUv - 0.5) * 2.0 - (1.0 - uCorner)) / uCorner;
if (k.x > 0.0 && k.y > 0.0 && dot(k, k) > 1.0) discard;`,
      );
  };
  cardMat.customProgramCacheKey = () => 'counter-card';
  const tent = new THREE.Group(); // the stand and its card (the counter's click target keeps the old name)
  const CW = 0.15;
  const CH = (CW * CARD_H) / CARD_W;
  const memberCard = new THREE.Mesh(new THREE.PlaneGeometry(CW, CH), cardMat);
  memberCard.position.set(0, 0.012 + CH / 2 * Math.cos(0.26), -Math.sin(0.26) * CH / 2);
  memberCard.rotation.x = -0.26; // leaning back in the stand
  memberCard.layers.set(HI_RES_LAYER);
  tent.add(memberCard);
  // a stand-in for the same card in the low-res pass, so it has depth there (and shows if the hi-res pass is off)
  const cardBack = new THREE.Mesh(new THREE.PlaneGeometry(CW, CH), lam(0x1b1430, { side: THREE.DoubleSide }));
  cardBack.position.copy(memberCard.position).add(new THREE.Vector3(0, 0.0012 * Math.sin(0.26), -0.0012 * Math.cos(0.26)));
  cardBack.rotation.x = -0.26;
  tent.add(cardBack);
  // the clear acrylic stand: a foot and a lip the card rests in
  const acrylic = lam(0xd8eef0, { transparent: true, opacity: 0.45 });
  tent.add(box(CW + 0.02, 0.006, 0.06, acrylic, 0, 0.003, -0.012));
  tent.add(box(CW + 0.02, 0.014, 0.004, acrylic, 0, 0.01, 0.012));
  tent.position.set(3.66, 1.11, -3.3); // customer side of the counter, just up from the POS
  tent.rotation.y = 0.35 - Math.PI / 2; // facing the customer
  scene.add(tent);
  clickables.push({ obj: tent, hit: { kind: 'card' } });
  let cardPhotoUrl: string | null | undefined;
  let cardPhoto: HTMLImageElement | null = null;
  let cardMember: Membership | null = null;
  const drawMemberCard = () => {
    if (!cardMember || !alive) return;
    drawCardArt(cardCanvas.getContext('2d')!, cardMember, 'front', cardPhoto);
    cardTex.needsUpdate = true;
  };
  const setMembership = (m: Membership | null) => {
    cardMember = m;
    if (!m) return;
    if (m.photoUrl !== cardPhotoUrl) {
      cardPhotoUrl = m.photoUrl;
      cardPhoto = null;
      if (m.photoUrl) {
        // Steam's image servers send CORS headers, so the avatar can go on the canvas (as in the card view)
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (cardPhotoUrl !== m.photoUrl) return;
          cardPhoto = img;
          drawMemberCard();
        };
        img.src = m.photoUrl;
      }
    }
    drawMemberCard();
    // the card's fonts: redraw once they're in (a canvas doesn't ask for them itself)
    document.fonts?.ready.then(drawMemberCard);
    document.fonts?.load(`30px ${SIGNATURE_FONT}`).then(drawMemberCard, () => undefined);
  };

  // ---- a new member's delivery: their library, boxed on a pallet just inside the door. The cartons
  // come off as the import lands (setDelivery); the shelves fill in one go when it's done.
  const cartons: THREE.Mesh[] = [];
  if (opts.delivery) {
    const pallet = new THREE.Group();
    const wood = lam(0xa8864f);
    const slat = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood);
      m.position.set(x, y, z);
      pallet.add(m);
    };
    [-0.48, 0, 0.48].forEach((x) => slat(0.1, 0.09, 0.9, x, 0.045, 0));
    [-0.38, -0.13, 0.13, 0.38].forEach((z) => slat(1.06, 0.025, 0.16, 0, 0.1, z));
    const cardboard = canvasTexture(32, 32, (g, w, h) => {
      px(g, '#b9925e', 0, 0, w, h);
      for (let i = 0; i < 40; i++) px(g, i % 2 ? '#a9824f' : '#c49d68', (i * 13) % w, (i * 7) % h, 2, 1);
      px(g, '#d9c08f', 0, h / 2 - 2, w, 4); // packing tape
    });
    const boxM = lam(0xffffff, { map: cardboard });
    const label = canvasTexture(128, 64, (g, w, h) => {
      px(g, '#f6f3ea', 0, 0, w, h);
      g.fillStyle = '#1b1430';
      g.font = 'bold 9px monospace';
      g.fillText('SHIP TO:', 6, 13);
      g.font = 'bold 13px monospace';
      g.fillText(opts.delivery!.shipTo.slice(0, 14).toUpperCase(), 6, 30);
      g.font = 'bold 9px monospace';
      g.fillText('VIA STEAM · FRAGILE', 6, 44);
      for (let x = 6; x < w - 6; x += 3) if ((x * 7) % 5 < 3) px(g, '#1b1430', x, 50, 2, 9);
    });
    // three layers of cartons, a little uneven; the top layer is just the front row, with the label
    const spots: Array<[number, number, number]> = [];
    for (let layer = 0; layer < 3; layer++)
      for (let i = layer === 2 ? 2 : 0; i < 4; i++) spots.push([(i % 2) - 0.5, layer, Math.floor(i / 2) - 0.5]);
    spots.forEach(([cx, layer, cz], i) => {
      const s = 0.44 + ((i * 7) % 3) * 0.02;
      const faces = [boxM, boxM, boxM, boxM, boxM, boxM];
      if (layer === 2 && cx < 0) faces[4] = lam(0xffffff, { map: label });
      const m = new THREE.Mesh(new THREE.BoxGeometry(s, 0.32, s), faces);
      m.position.set(cx * 0.5, 0.29 + layer * 0.33, cz * 0.44);
      m.rotation.y = (((i * 37) % 7) - 3) * 0.02;
      pallet.add(m);
      cartons.push(m);
    });
    pallet.position.set(-1.0, 0, -4.1);
    pallet.rotation.y = 0.18;
    scene.add(pallet);
    clickables.push({ obj: pallet, hit: { kind: 'delivery' } });
    block(-1.0, -4.1, 1.15, 1.0);
  }
  let cartonsShown = cartons.length;
  const setDelivery = (left: number) => {
    const want = left <= 0 ? 0 : Math.max(1, Math.ceil(Math.min(1, left) * cartons.length));
    // take them off the top: the last ones stacked go first
    while (cartonsShown > want) {
      const m = cartons[--cartonsShown];
      let t = 0;
      const s0 = m.scale.x;
      if (reduce) {
        m.visible = false;
        continue;
      }
      anims.push((dt) => {
        t += dt;
        const k = Math.max(0, 1 - t / 0.3);
        m.scale.setScalar(s0 * k);
        m.position.y += dt * 0.6;
        if (k > 0) return true;
        m.visible = false;
        return false;
      });
    }
  };
  // the counter itself is the click target (the Picker); on top: just the POS and the snack rack
  counterParts.forEach((obj) => clickables.push({ obj, hit: { kind: 'counter' } }));
  // register, service bell and a candy rack
  const beige = lam(0xd8d0b8);
  const register = [
    box(0.28, 0.12, 0.3, beige, 3.78, 1.17, -3.4),
    box(0.16, 0.08, 0.22, beige, 3.82, 1.27, -3.4, 0),
    add(new THREE.PlaneGeometry(0.12, 0.04), glow(0x2ed3b7), 3.633, 1.2, -3.4, -Math.PI / 2),
  ];
  register[1].rotation.z = 0.35;
  // Sam's point-of-sale station (monitor, keyboard, drawer, printer, scanner) replaces the
  // code-built register: in the corner of the counter's L, facing the front-right corner of the room
  loadProp(PROP_URL.pos, { place: { at: [3.95, -3.95], height: 0.5, y: 1.11, rotateY: 0.46 } }).then((model) => {
    if (!model) return;
    if (!alive) return disposeScene(model);
    register.forEach((m) => (m.visible = false));
    scene.add(model);
    clickables.push({ obj: model, hit: { kind: 'pos' } });
  });
  // Sam's 90s dot-matrix printer on the counter return beside the POS:
  // prints your live lifetime receipt onto green-bar tractor-feed paper; PrintHead & PaperSheet animate on click
  let printHead: THREE.Object3D | null = null;
  let printHeadBase: THREE.Vector3 | null = null;
  let paperSheet: THREE.Object3D | null = null;
  let paperSheetBase: THREE.Vector3 | null = null;
  let printing = false;
  const printReceipt = () => {
    if (printing || reduce || !printHead || !printHeadBase || !paperSheet || !paperSheetBase) return;
    printing = true;
    const head = printHead;
    const h0 = printHeadBase;
    const paper = paperSheet;
    const p0 = paperSheetBase;
    const ang = (18 * Math.PI) / 180;
    const dy = Math.cos(ang);
    const dz = -Math.sin(ang);
    let t = 0;
    anims.push((dt) => {
      t += dt;
      let hx = -0.115;
      let step = 0;
      if (t < 0.45) { hx = -0.115 + (t / 0.45) * 0.23; step = 0; }
      else if (t < 0.55) { hx = 0.115; step = ((t - 0.45) / 0.1) * 0.014; }
      else if (t < 1.0) { hx = 0.115 - ((t - 0.55) / 0.45) * 0.23; step = 0.014; }
      else if (t < 1.1) { hx = -0.115; step = 0.014 + ((t - 1.0) / 0.1) * 0.014; }
      else if (t < 1.55) { hx = -0.115 + ((t - 1.1) / 0.45) * 0.23; step = 0.028; }
      else if (t < 1.65) { hx = 0.115; step = 0.028 + ((t - 1.55) / 0.1) * 0.014; }
      else if (t < 2.1) { hx = 0.115 - ((t - 1.65) / 0.45) * 0.23; step = 0.042; }
      else if (t < 2.4) { hx = -0.115; step = 0.042 * (1 - (t - 2.1) / 0.3); }
      else {
        head.position.copy(h0);
        paper.position.copy(p0);
        printing = false;
        return false;
      }
      head.position.set(hx, h0.y, h0.z);
      paper.position.set(p0.x, p0.y + step * dy, p0.z + step * dz);
      return true;
    });
  };
  const receiptPaperTex = canvasTexture(256, 256, (g, w, h) => {
    px(g, '#f4f2ea', 0, 0, w, h);
    const sw = 20;
    for (let r = 0; r < 16; r++) if (r % 2 === 1) px(g, '#daecdc', sw + 2, r * 16, w - sw * 2 - 4, 16);
    for (let y = 8; y < h; y += 16) {
      px(g, '#484a4e', 7, y - 3, 6, 6);
      px(g, '#484a4e', w - 13, y - 3, 6, 6);
    }
    g.fillStyle = '#24262c';
    g.font = 'bold 8px monospace';
    g.fillText('UNPLAYED · BACKLOG AUDIT', sw + 6, 14);
    px(g, '#24262c', sw + 6, 18, w - sw * 2 - 12, 1);
    const rLines = lifetimeReceipt(inventory).filter((l) => l.label.trim()).slice(0, 14);
    g.font = '7px monospace';
    rLines.forEach((l, i) => {
      const yy = 30 + i * 15;
      g.fillStyle = l.note ? '#6a6c74' : '#24262c';
      g.fillText(l.label.slice(0, 22), sw + 6, yy);
      if (l.value) {
        g.textAlign = 'right';
        g.fillText(l.value.slice(0, 12), w - sw - 6, yy);
        g.textAlign = 'left';
      }
    });
  });
  receiptPaperTex.flipY = false;
  loadProp(PROP_URL.dotmatrix, { place: { at: [4.85, -4.02], height: 0.35, y: 1.11, rotateY: 0 } }).then((model) => {
    if (!model) return;
    if (!alive) return disposeScene(model);
    printHead = model.getObjectByName('PrintHead') ?? null;
    paperSheet = model.getObjectByName('PaperSheet') ?? null;
    if (printHead) printHeadBase = printHead.position.clone();
    if (paperSheet) {
      paperSheetBase = paperSheet.position.clone();
      paperSheet.traverse((o) => {
        const m = o as THREE.Mesh;
        const mat = m.material as THREE.MeshLambertMaterial | undefined;
        if (m.isMesh && mat && mat.name === 'Mat_GreenBarPaper') {
          mat.map?.dispose();
          mat.map = receiptPaperTex;
          mat.needsUpdate = true;
        }
      });
    }
    scene.add(model);
    clickables.push({ obj: model, hit: { kind: 'printer' } });
  });
  const candyTex = canvasTexture(16, 14, (g, w) => {
    px(g, '#2a2a2a', 0, 0, w, 14);
    const bars = ['#ff3c38', '#ffd866', '#5ac8fa', '#ef5dff', '#ff9f43', '#2ed3b7', '#f6f3ea'];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) px(g, bars[(r * 4 + c * 3) % bars.length], 1 + c * 4, 1 + r * 4 + (c % 2), 3, 3);
  });
  // Sam's snack rack, countertop size, toward the door end of the counter: in from the edge with counter
  // all round it, its front (model +Z) turned to face you where you stand at the POS to check out
  // (the candy box stands in)
  const CHECKOUT = { x: 2.9, z: -3.4 }; // the customer's side of the counter, in front of the POS
  const SNACKS = { x: 3.92, z: -1.6, ry: 0 };
  SNACKS.ry = Math.atan2(CHECKOUT.x - SNACKS.x, CHECKOUT.z - SNACKS.z);
  const candyBox = box(0.12, 0.24, 0.3, [lam(0x2a2a2a), lam(0xffffff, { map: candyTex }), lam(0x2a2a2a), lam(0x2a2a2a), lam(0x2a2a2a), lam(0x2a2a2a)], SNACKS.x, 1.23, SNACKS.z, SNACKS.ry + Math.PI / 2);
  egg(candyBox, 'snacks');
  // Its texture was cut to 128px offline and it takes extra vertex wobble here, so the generator's
  // nonsense labels read as color only.
  loadProp(PROP_URL.snacks, { place: { at: [SNACKS.x, SNACKS.z], height: 0.5, rotateY: SNACKS.ry, y: 1.11 }, snapRes: 160, tint: 0xb0a79c }).then((model) => {
    if (!model) return;
    if (!alive) return disposeScene(model);
    candyBox.visible = false;
    egg(model, 'snacks');
    scene.add(model);
  });
  // stocked with Sam's own snacks (the rack's texture stock is nonsense color): one kind per shelf, lying on
  // it label up and side to side like the rack's own stock, two across, the bars a few rows deep. In the rack's
  // own frame, meters: x across, y up from the counter top, z toward the customer. Shelf tops measured from
  // snackdisplay.glb at 0.5 m; each shelf dips toward the customer.
  const RACK_TILT = 0.25;
  const RACK_STOCK: { file: number; y: number; zs: number[] }[] = [
    { file: 3, y: 0.07, zs: [0.045] }, // cookies (the bottom shelf sits further forward)
    { file: 1, y: 0.15, zs: [-0.02] }, // chips
    { file: 0, y: 0.25, zs: [-0.07, -0.025, 0.02] }, // milk chocolate
    { file: 2, y: 0.355, zs: [-0.07, -0.025, 0.02] }, // dark chocolate
    { file: 0, y: 0.485, zs: [-0.06, -0.015] }, // milk chocolate again (the top shelf is narrower)
  ];
  void loadSnackModels(0.13).then((models) => {
    if (!alive) return models.forEach((m) => m && disposeScene(m));
    const stock = new THREE.Group();
    stock.position.set(SNACKS.x, 1.11, SNACKS.z);
    stock.rotation.y = SNACKS.ry;
    for (const shelf of RACK_STOCK) {
      const model = models[shelf.file];
      if (!model) continue;
      const tray = new THREE.Group();
      tray.position.set(0, shelf.y, 0);
      tray.rotation.x = RACK_TILT;
      for (const z of shelf.zs)
        for (const x of [-0.07, 0.07]) {
          const s = cloneSnack(model);
          s.rotation.y = -Math.PI / 2; // long side across, label the right way up for the customer
          s.position.set(x, 0, z);
          tray.add(s);
        }
      stock.add(tray);
    }
    if (!stock.children.length) return;
    egg(stock, 'snacks');
    scene.add(stock);
  });
  // the UNPLAYED neon behind SAM: bare magenta tube held off the wall on standoffs (engine/neon)
  const neonSign = new THREE.Group();
  neonSign.position.set(W / 2 - 0.1, 2.45, -2.6);
  neonSign.rotation.y = -Math.PI / 2;
  scene.add(neonSign);
  const neonGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(2.9, 0.725),
    new THREE.MeshBasicMaterial({ map: neonWordTexture('UNPLAYED', { color: 'rgba(239,93,255,0.95)', core: '#ffe2ff', width: 11 }), transparent: true, depthWrite: false }),
  );
  neonGlass.position.z = 0.07;
  neonSign.add(neonGlass);
  standoffs(neonSign, [-1.1, -0.37, 0.37, 1.1], -0.2, 0.07, lam(0x2a2430));
  // close to the wall, so the tube washes the paint behind it pink
  const neonL = new THREE.PointLight(0xef5dff, 3.5, 4);
  neonL.position.set(5.55, 2.45, -2.6);
  scene.add(neonL);
  // ---- overdue board behind the counter: games you started and haven't come back to
  const late = opts.overdue ?? [];
  // Sam's corkboard; the header and the slips are pinned on a clear sheet in front of it
  const boardTex = canvasTexture(160, 112, (g, w) => {
    g.clearRect(0, 0, w, 112);
    px(g, '#d7392f', 30, 6, 100, 16);
    g.fillStyle = '#ffd866';
    g.font = 'bold 12px monospace';
    g.textAlign = 'center';
    g.fillText(late.length ? 'OVERDUE' : 'NO LATE FEES', 80, 18);
    if (!late.length) {
      g.fillStyle = '#1b1c22';
      g.font = '9px monospace';
      g.fillText('...suspicious.', 80, 62);
    }
  });
  // ---- "Our first location": the v1 site, framed on the wall behind the counter. Click to lean in and look;
  // SAM offers the way there (/v1/index.html, the exact path: /v1/ alone may route to the live app).
  const PHOTO = { x: W / 2 - 0.11, y: 1.62, z: -4.3 };
  const photo = new THREE.Group();
  photo.position.set(PHOTO.x, PHOTO.y, PHOTO.z);
  photo.rotation.set(0, -Math.PI / 2, 0.025); // hung a touch crooked, like everything else here
  scene.add(photo);
  const photoFrameM = lam(0x3a2a1c);
  ([[0.86, 0.05, 0, 0.27], [0.86, 0.05, 0, -0.27], [0.05, 0.59, -0.405, 0], [0.05, 0.59, 0.405, 0]] as const).forEach(([w, h, x, y]) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), photoFrameM);
    bar.position.set(x, y, 0.02);
    photo.add(bar);
  });
  const photoMat = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.49), lam(0xf2eedd));
  photoMat.position.z = 0.004;
  photo.add(photoMat);
  const printM = new THREE.MeshBasicMaterial({ color: 0x8a8a8a }); // a gray card until the print loads
  const print = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.36), printM);
  print.position.set(0, 0.025, 0.008);
  photo.add(print);
  new THREE.TextureLoader().load(assetUrl(`${import.meta.env.BASE_URL}textures/v1-first-location.png`), (t) => {
    if (!alive) return t.dispose();
    t.colorSpace = THREE.SRGBColorSpace;
    printM.map = t;
    printM.color.set(0xe2ded2); // a little sun-faded
    printM.needsUpdate = true;
  });
  const plaque = sign('OUR FIRST LOCATION', 0.34, 0.045, '#c9a24a', '#1b1c22', 0, 0, 0, 0, 12);
  photo.add(plaque);
  plaque.position.set(0, -0.2, 0.01);
  clickables.push({ obj: photo, hit: { kind: 'photo' } });
  const photoView = { at: new THREE.Vector3(PHOTO.x - 0.03, PHOTO.y + 0.02, PHOTO.z), normal: new THREE.Vector3(-1, 0, 0) };

  const BOARD = { x: W / 2 - 0.1, y: 1.65, z: -2.0, w: 1.1, h: 0.76 }; // between the window gate and the photo; clear of the chair rail below and the neon above
  const corkStand = add(
    new THREE.PlaneGeometry(BOARD.w, BOARD.h),
    lam(0xffffff, {
      map: canvasTexture(60, 42, (g, w, h) => {
        px(g, '#3b2a1f', 0, 0, w, h);
        px(g, '#b8865a', 2, 2, w - 4, h - 4);
      }),
    }),
    BOARD.x - 0.02,
    BOARD.y,
    BOARD.z,
    -Math.PI / 2,
  );
  loadProp(`${import.meta.env.BASE_URL}models/props/corkboard.glb`, { fit: { min: [BOARD.x - 0.03, BOARD.y - BOARD.h / 2, BOARD.z - BOARD.w / 2], max: [BOARD.x + 0.01, BOARD.y + BOARD.h / 2, BOARD.z + BOARD.w / 2], rotateY: -Math.PI / 2 } }).then((model) => {
    if (!model) return;
    if (!alive) return disposeScene(model);
    scene.add(model);
    corkStand.visible = false;
  });
  const board = add(new THREE.PlaneGeometry(BOARD.w * 0.94, BOARD.h * 0.92), new THREE.MeshLambertMaterial({ map: boardTex, transparent: true, alphaTest: 0.3 }), BOARD.x - 0.045, BOARD.y, BOARD.z, -Math.PI / 2);
  clickables.push({ obj: board, hit: { kind: 'overdue' } });
  // up to 4 pink slips, each with the game's cover, title and how long it's been
  late.slice(0, 4).forEach((item, i) => {
    const sx = 8 + (i % 2) * 76;
    const sy = 28 + Math.floor(i / 2) * 42;
    const g = (boardTex.image as HTMLCanvasElement).getContext('2d')!;
    const slip = () => {
      g.save();
      g.translate(sx + 36, sy + 19);
      g.rotate(((i * 7) % 5 - 2) * 0.03);
      px(g, '#ffd1f0', -36, -19, 72, 38);
      px(g, '#ef5dff', -36, -19, 72, 3);
      g.fillStyle = '#d7392f';
      g.beginPath();
      g.arc(0, -17, 2.5, 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.fillStyle = '#1b1c22';
      g.textAlign = 'left';
      g.font = 'bold 7px monospace';
      const t = item.title.toUpperCase();
      g.fillText(t.length > 11 ? t.slice(0, 10) + '…' : t, sx + 26, sy + 14);
      g.font = '6px monospace';
      g.fillText('LAST SEEN', sx + 26, sy + 26);
      const d = new Date(item.lastPlayed!);
      g.fillText(d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }).toUpperCase(), sx + 26, sy + 34);
    };
    slip();
    boardTex.needsUpdate = true;
    loadCover(item, 18, 27).then((img) => {
      if (!img) return;
      g.drawImage(img, sx + 4, sy + 8, 18, 27);
      if ('close' in img) (img as ImageBitmap).close();
      boardTex.needsUpdate = true;
    });
  });
  // security camera up in the front right-hand corner, on a little corner bracket over the stowed security
  // gate, looking out across the floor. Sam's model: lens toward -x, wall plate facing +x (the cable hangs off
  // the back); its plate goes on the bracket's face, which faces into the room along the corner's bisector.
  // The gate's top is at WIN.y1 (it fills x 4.52..5.88, z -0.08..-0.6), so the camera sits clear above it,
  // a little smaller than it was on the header (Sam).
  const CAM = { y: WIN.y1 + 0.06, h: 0.22 };
  const camPlate = 0.17 * (CAM.h / 0.36); // origin-to-plate distance at this scale
  const CORNER = { x: W / 2 - 0.1, z: 0 }; // the side wall's and the header's inner faces
  const BRACKET = 0.2; // a square post set into the corner at 45deg: its face is BRACKET wide, BRACKET / 2 out
  const camYaw = -Math.PI / 4; // model +x (plate) -> (cos, -sin): into the corner; lens -> out across the floor
  const plateN = { x: Math.cos(camYaw), z: -Math.sin(camYaw) };
  const plateAt = { x: CORNER.x - plateN.x * (BRACKET / 2), z: CORNER.z - plateN.z * (BRACKET / 2) };
  const camAt: [number, number] = [plateAt.x - plateN.x * (camPlate - 0.005), plateAt.z - plateN.z * (camPlate - 0.005)];
  box(BRACKET, CAM.h + 0.06, BRACKET, lam(0x4a4f55), CORNER.x, CAM.y + (CAM.h + 0.06) / 2 - 0.02, CORNER.z, Math.PI / 4);
  const camBox = box(0.22, 0.16, 0.25, lam(0x2a2a2a), camAt[0], CAM.y + 0.1, camAt[1], camYaw);
  const camLens = add(new THREE.PlaneGeometry(0.14, 0.1), glow(0x5f7a73), camAt[0] - plateN.x * 0.13, CAM.y + 0.1, camAt[1] - plateN.z * 0.13, camYaw - Math.PI / 2);
  loadProp(PROP_URL.camera, { place: { at: camAt, height: CAM.h, y: CAM.y, rotateY: camYaw } }).then((model) => {
    if (!model) return;
    if (!alive) return disposeScene(model);
    camBox.visible = camLens.visible = false;
    scene.add(model);
    egg(model, 'camera');
  });

  // ---- staff picks endcap (the Picker, in the world), against the front wall by the counter
  // far enough from the counter's front end that SAM fits between them on her way out
  const SP = 2.3;
  box(1.0, 1.5, 0.4, uprightM, SP, 0.75, -0.55);
  block(SP, -0.55, 1.1, 0.5);
  sign('STAFF PICKS', 1.0, 0.24, '#ef5dff', '#0b0c0b', SP, 1.68, -0.76, Math.PI, 18);
  [0xffd866, 0x2ed3b7, 0xff3c38].forEach((c, i) => {
    const item = opts.staffPicks[i];
    const side = lam(c);
    const face = item ? lam(0xffffff, { map: coverTexture(item, colorFor(item.genre)) }) : side;
    // -z face (index 5) faces the room
    const m = box(0.24, 0.34, 0.05, [side, side, side, side, side, face], SP + 0.3 - i * 0.3, 1.1, -0.78);
    if (item) clickables.push({ obj: m, hit: { kind: 'item', item } });
  });
  // the picks are the Hidden Gems: players loved them (Steam reviews), nobody here opened them
  const card = canvasTexture(56, 24, (g) => {
    px(g, '#f6f3ea', 0, 0, 56, 24);
    g.fillStyle = '#1b1c22';
    g.font = '6px monospace';
    g.fillText('"players loved', 2, 8);
    g.fillText(' these. you', 2, 15);
    g.fillText(' didnt open em" -S', 2, 22);
  });
  add(new THREE.PlaneGeometry(0.46, 0.2), new THREE.MeshBasicMaterial({ map: card }), SP, 0.7, -0.77, Math.PI);

  // ---- bargain bin: owned games on sale right now (get-sales), decorative until that loads.
  // Against the back wall beside the TV; red-painted plywood, stenciled on the side facing the door.
  const BIN = { x: 1.7, z: -D + 0.55 };
  const binRed = lam(0xc8342b);
  const binBody = box(1.2, 0.65, 0.8, [binRed, binRed, binRed, binRed, lam(0xffffff, { map: bargainBinTexture() }), binRed], BIN.x, 0.33, BIN.z);
  clickables.push({ obj: binBody, hit: { kind: 'bargain' } });
  block(BIN.x, BIN.z, 1.3, 0.9);
  const bin = new THREE.Group();
  scene.add(bin);
  // sign on a post at the back of the bin, so it doesn't hide the boxes
  box(0.05, 0.75, 0.05, lam(0x3b3848), BIN.x, 0.95, BIN.z - 0.38);
  const binSign = sign('BARGAIN BIN', 1.1, 0.22, '#ffd866', '#d7392f', BIN.x, 1.38, BIN.z - 0.34, 0, 18);
  // a visit: two brass posts and a red rope across the front, INVENTORY DAY hanging off it
  if (opts.visitor) {
    const brass = lam(0xc9a24a);
    const ropeZ = BIN.z + 0.62;
    [-0.72, 0.72].forEach((dx) => {
      add(new THREE.CylinderGeometry(0.025, 0.025, 0.86, 10), brass, BIN.x + dx, 0.43, ropeZ);
      add(new THREE.CylinderGeometry(0.1, 0.12, 0.03, 14), brass, BIN.x + dx, 0.015, ropeZ);
      add(new THREE.SphereGeometry(0.04, 10, 8), brass, BIN.x + dx, 0.88, ropeZ);
    });
    const rope = add(new THREE.CylinderGeometry(0.018, 0.018, 1.44, 8), lam(0xb0242a), BIN.x, 0.8, ropeZ);
    rope.rotation.z = Math.PI / 2;
    sign('INVENTORY DAY', 0.5, 0.14, '#f6f3ea', '#b0242a', BIN.x, 0.68, ropeZ + 0.02, 0, 12);
    block(BIN.x, ropeZ, 1.5, 0.12);
  }
  const binColors = [lam(0x8a8794), lam(0x9a8f7a), lam(0x7d8a8a)];
  const binRnd = seeded(inventory.owned + 5);
  const clearBin = () => {
    bin.children.slice().forEach((c) => {
      bin.remove(c);
      const i = clickables.findIndex((k) => k.obj === c);
      if (i >= 0) clickables.splice(i, 1);
      c.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        // shared cover textures live in the cover cache; only free per-box tag textures
        (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []).forEach((mat) => {
          if (o.name === 'tag') (mat as THREE.MeshBasicMaterial).map?.dispose();
          if (!binColors.includes(mat as THREE.MeshLambertMaterial)) mat.dispose();
        });
      });
    });
  };
  const setBargains = (deals: Array<{ item: StoreItem; discountPercent: number }>) => {
    clearBin();
    const shown = deals.slice(0, 15);
    for (let i = 0; i < 15; i++) {
      const deal = shown[i];
      const x = BIN.x - 0.45 + (i % 5) * 0.22 + (binRnd() - 0.5) * 0.05;
      const z = BIN.z + 0.25 - Math.floor(i / 5) * 0.22 + (binRnd() - 0.5) * 0.05;
      const y = 0.68 + binRnd() * 0.06;
      if (!deal) {
        if (shown.length) continue; // a stocked bin only holds real deals
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.24, 0.04), binColors[i % 3]);
        b.position.set(x, y, z);
        b.rotation.set(binRnd() - 0.5, binRnd() * 3, binRnd() - 0.5);
        bin.add(b);
        continue;
      }
      const side = lam(colorFor(deal.item.genre));
      const face = lam(0xffffff, { map: coverTexture(deal.item, colorFor(deal.item.genre)) });
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.24, 0.04), [side, side, side, side, face, side]);
      // tossed in face-up, cover toward the ceiling, at a random spin
      b.rotation.order = 'YXZ';
      b.rotation.set(-Math.PI / 2 + (binRnd() - 0.5) * 0.5, binRnd() * Math.PI * 2, (binRnd() - 0.5) * 0.3);
      b.position.set(x, y + 0.02, z);
      const tag = new THREE.Mesh(
        new THREE.PlaneGeometry(0.1, 0.055),
        new THREE.MeshBasicMaterial({ map: labelTexture(`-${deal.discountPercent}%`, 14, '#d7392f', '#ffd866') }),
      );
      tag.name = 'tag';
      tag.position.set(0.04, 0.08, 0.022);
      tag.rotation.z = -0.25;
      b.add(tag);
      bin.add(b);
      clickables.push({ obj: b, hit: { kind: 'item', item: deal.item } });
    }
    binSign.material.map?.dispose();
    binSign.material.map = deals.length
      ? canvasTexture(176, 52, (g, w, h) => {
          px(g, '#ffd866', 0, 0, w, h);
          g.fillStyle = '#d7392f';
          g.textAlign = 'center';
          g.font = 'bold 18px monospace';
          g.fillText('BARGAIN BIN', w / 2, 20);
          g.font = 'bold 13px monospace';
          g.fillText(`${deals.length} YOU OWN, ON SALE`, w / 2, 42);
        })
      : labelTexture('BARGAIN BIN', 18, '#ffd866', '#d7392f');
    binSign.material.needsUpdate = true;
    binSign.scale.set(deals.length ? 1.25 : 1, deals.length ? 1.9 : 1, 1);
    binSign.position.y = deals.length ? 1.48 : 1.38;
  };
  setBargains(opts.bargains ?? []);

  // ---- the member's Steam wishlist (get-wishlist): COMING SOON on the left wall, WISHLISTS on the right.
  // The fixtures are built once; what's on them restocks in place when the list arrives (setWishlist).
  const wishDark = lam(0x2a2730);
  const wishStock = new THREE.Group();
  scene.add(wishStock);
  const inStock = <T extends THREE.Object3D>(o: T) => (wishStock.add(o), o);
  const wishFace = (w: Wish, side: number) => {
    const m: THREE.Material[] = [wishDark, wishDark, wishDark, wishDark, wishDark, wishDark];
    m[side] = lam(0xffffff, { map: coverTexture(wishAsItem(w), WISH_COLOR) });
    return m;
  };
  // a label made for this restock (its texture is freed with it), not one of the room's own signs
  const stockSign = (text: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, ry: number, size: number) => {
    const s = inStock(sign(text, w, h, bg, fg, x, y, z, ry, size));
    s.name = 'tag';
    return s;
  };
  const clickWish = (obj: THREE.Object3D, wish: Wish) => clickables.push({ obj, hit: { kind: 'wish', wish } });

  // COMING SOON: a slim pegboard continuing New Arrivals down the left wall, soonest first, nine face out
  const CS = { z0: NA.z - 1.1, z1: NA.z - 2.5 };
  const csx = -W / 2 + 0.2;
  const csz = (CS.z0 + CS.z1) / 2;
  const cslen = CS.z0 - CS.z1;
  box(0.1, 2.0, cslen, lam(0xffffff, { map: repeatOf(peg, cslen / 0.5, 2.0 / 0.5) }), csx - 0.05, 1.0, csz);
  box(0.12, 2.0, 0.04, wishDark, csx - 0.04, 1.0, CS.z0);
  block(csx - 0.05, csz, 0.2, cslen);
  sign('COMING SOON', 1.35, 0.36, '#9b8cff', '#0b0c0b', csx + 0.005, 2.35, csz, Math.PI / 2, 26);

  // WISHLISTS: back of the right wall by the ficus, four shelves. Newest adds face out, then the deepest
  // sales face out, then the rest spine out, newest first. The clipboard on the end has the whole list.
  const OH = { x: W / 2 - 0.26, z: -D + 1.5 };
  const lamM = lam(0xffffff, { map: laminateTexture('#3a3644') });
  box(0.04, 1.9, 1.2, lamM, W / 2 - 0.12, 0.95, OH.z);
  [-0.6, 0.6].forEach((dz) => box(0.32, 1.9, 0.04, lamM, OH.x, 0.95, OH.z + dz));
  box(0.32, 0.04, 1.24, lamM, OH.x, 1.9, OH.z);
  block(OH.x, OH.z, 0.36, 1.26);
  const GIFT = opts.visitor?.gift;
  if (GIFT) {
    // ROSA'S GIFT LIST, in mint; a long name is cut so the sign still reads
    const who = GIFT.trim().length > 14 ? GIFT.trim().slice(0, 14).trimEnd() : GIFT;
    add(
      new THREE.PlaneGeometry(1.3, 0.26),
      new THREE.MeshBasicMaterial({ map: fittedLabelTexture(`${possessive(who)} GIFT LIST`, 260, 52, '#a3f7bf', '#0b0c0b', 30) }),
      OH.x - 0.17, 2.12, OH.z, -Math.PI / 2,
    );
  } else sign('WISHLISTS', 1.2, 0.26, '#ef5dff', '#0b0c0b', OH.x - 0.17, 2.12, OH.z, -Math.PI / 2, 22);
  const BOARDS = [1.4, 0.96, 0.52, 0.08];
  BOARDS.forEach((y) => box(0.3, 0.03, 1.16, wishDark, OH.x, y - 0.015, OH.z));
  const SPINE_COLS = ['#2e2a36', '#3d2c4a', '#1f3a3d', '#4a2d2d', '#2d3a4a', '#3a3a2a', '#24323a', '#402a3a'];
  const SPINES_PER_SHELF = 19;

  const clearWishes = () => {
    wishStock.children.slice().forEach((c) => {
      wishStock.remove(c);
      const i = clickables.findIndex((k) => k.obj === c);
      if (i >= 0) clickables.splice(i, 1);
      c.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []).forEach((mat) => {
          // cover textures are shared through the cover cache; labels and spines were made for this restock
          if (o.name === 'tag') (mat as THREE.MeshBasicMaterial).map?.dispose();
          if (mat !== wishDark) mat.dispose();
        });
      });
    });
  };

  const setWishlist = (list: StoreWishlist) => {
    clearWishes();
    const { out, soon } = list;

    // COMING SOON: 3 x 3, a date tag under each (red when it's out inside a week)
    soon.slice(0, 9).forEach((w, k) => {
      const r = Math.floor(k / 3);
      const c = k % 3;
      const z = CS.z0 - 0.27 - c * 0.43;
      const y = 1.55 - r * 0.52;
      clickWish(inStock(box(0.05, 0.34, 0.25, wishFace(w, 0), csx + 0.03, y, z)), w);
      const tag = releaseTag(w);
      stockSign(tag.text, 0.34, 0.07, tag.urgent ? '#d7392f' : '#9b8cff', tag.urgent ? '#ffd866' : '#0b0c0b', csx + 0.06, y - 0.22, z, Math.PI / 2, 12);
    });
    if (!soon.length) {
      const card = stockSign(list.available ? 'NOTHING ANNOUNCED' : 'YOUR WISHLIST, SOON', 0.9, 0.12, '#f6f3ea', '#0b0c0b', csx + 0.01, 1.3, csz, Math.PI / 2, 14);
      clickables.push({
        obj: card,
        hit: {
          kind: 'note',
          label: 'Coming soon',
          lines: GIFT
            ? [`Nothing on ${GIFT}'s list is still waiting to come out.`]
            : list.available
              ? ['Nothing on your wishlist is still waiting to come out.']
              : ['Games you wishlisted on Steam that aren’t out yet go up here.', 'Members only. And your wishlist has to be public.'],
        },
      });
    }

    // WISHLISTS rack
    const onSale = out.filter((w) => w.price.discountPercent > 0);
    stockSign(
      list.available ? `${list.total - soon.length} TITLES · ${onSale.length} ON SALE` : 'MEMBERS ONLY',
      1.2, 0.1, '#0b0c0b', '#ef5dff', OH.x - 0.17, 1.955, OH.z, -Math.PI / 2, 12,
    );
    // a gift list leads with what they ranked highest; your own rack, with what you added last
    const newest = (GIFT ? topOfList(out) : out).slice(0, 4);
    const deals = onSale.filter((w) => !newest.includes(w)).sort((p, q) => q.price.discountPercent - p.price.discountPercent).slice(0, 4);
    // no sales on: the second shelf takes the next four newest
    const second = deals.length ? deals : out.slice(4, 8);
    const rest = out.filter((w) => !newest.includes(w) && !second.includes(w));
    const talker = (text: string, y: number) => stockSign(text, 0.62, 0.06, '#f6f3ea', '#0b0c0b', W / 2 - 0.145, y + 0.385, OH.z - 0.27, -Math.PI / 2, 11);
    const faceRow = (row: Wish[], y: number) =>
      row.forEach((w, i) => {
        const dz = (i - 1.5) * 0.29;
        clickWish(inStock(box(0.05, 0.34, 0.25, wishFace(w, 1), OH.x - 0.02, y + 0.172, OH.z + dz)), w);
        // the price sticker on the case: red with the discount when it's on sale
        const sale = w.price.discountPercent > 0;
        const price = w.price.status === 'free' ? 'FREE' : w.price.finalCents == null ? '—' : `$${(w.price.finalCents / 100).toFixed(2)}`;
        if (sale) stockSign(`-${w.price.discountPercent}% ${price}`, 0.17, 0.045, '#d7392f', '#f6f3ea', OH.x - 0.048, y + 0.3, OH.z + dz + 0.035, -Math.PI / 2, 11);
        else stockSign(price, 0.1, 0.04, '#ffd866', '#0b0c0b', OH.x - 0.048, y + 0.3, OH.z + dz + 0.06, -Math.PI / 2, 11);
      });
    if (newest.length) talker(GIFT ? 'TOP OF THEIR LIST' : 'NEW ON YOUR LIST', BOARDS[0]);
    if (second.length) talker(deals.length ? 'ON SALE NOW' : 'ALSO NEW', BOARDS[1]);
    if (rest.length) talker(GIFT ? 'THE REST OF THE LIST' : 'THE REST · NEWEST FIRST', BOARDS[2]);
    faceRow(newest, BOARDS[0]);
    faceRow(second, BOARDS[1]);
    const spineTex = (w: Wish, i: number) =>
      canvasTexture(14, 96, (g, sw, sh) => {
        px(g, SPINE_COLS[i % SPINE_COLS.length], 0, 0, sw, sh);
        px(g, '#f2eedd', 0, 0, sw, 6);
        if (w.price.discountPercent > 0) px(g, '#d7392f', 3, 9, 8, 8);
        g.save();
        g.translate(sw / 2 + 3, sh - 4);
        g.rotate(-Math.PI / 2);
        g.fillStyle = '#f2eedd';
        g.font = 'bold 9px monospace';
        g.fillText(w.title.toUpperCase().slice(0, 13), 0, 0);
        g.restore();
      });
    // two shelves of spines; past that, the clipboard has them
    [rest.slice(0, SPINES_PER_SHELF), rest.slice(SPINES_PER_SHELF, SPINES_PER_SHELF * 2)].forEach((row, s) => {
      const y = BOARDS[2 + s];
      row.forEach((w, i) => {
        const z = OH.z - 0.555 + i * 0.056;
        const spine = inStock(box(0.25, 0.34, 0.05, [wishDark, lam(0xffffff, { map: spineTex(w, i + s * 7) }), wishDark, wishDark, wishDark, wishDark], OH.x, y + 0.17, z));
        spine.name = 'tag';
        clickWish(spine, w);
      });
      if (row.length) inStock(box(0.16, 0.22, 0.01, lam(0x8a8794), OH.x + 0.03, y + 0.11, OH.z - 0.555 + row.length * 0.056 - 0.02));
    });

    // THE LIST: a clipboard with the whole wishlist (opens the full list)
    const shown = out.length + soon.length;
    const clip = canvasTexture(60, 84, (g, cw) => {
      px(g, '#8a6a44', 0, 0, cw, 84);
      px(g, '#f6f3ea', 4, 10, cw - 8, 70);
      px(g, '#9a9aa2', 18, 2, cw - 36, 10);
      g.fillStyle = '#0b0c0b';
      g.textAlign = 'center';
      g.font = 'bold 9px monospace';
      g.fillText(GIFT ? 'GIFT LIST' : 'THE LIST', cw / 2, 22);
      g.font = 'bold 7px monospace';
      g.fillText(list.available ? `${list.total} TITLES` : 'MEMBERS', cw / 2, 31);
      g.textAlign = 'left';
      g.font = '6px monospace';
      [...out, ...soon].slice(0, 7).forEach((w, i) => g.fillText(w.title.toUpperCase().slice(0, 12), 7, 42 + i * 6.5));
    });
    // on a nail on the wall beside the rack, facing the room, so you see it with the shelves
    const board = inStock(box(0.012, 0.28, 0.2, [wishDark, lam(0xffffff, { map: clip }), wishDark, wishDark, wishDark, wishDark], W / 2 - 0.125, 1.3, OH.z + 0.86));
    board.name = 'tag';
    if (shown) clickables.push({ obj: board, hit: { kind: 'wishlist' } });
    else
      clickables.push({
        obj: board,
        hit: {
          kind: 'note',
          label: 'The list',
          lines: GIFT
            ? [`Nothing on ${GIFT}'s list right now.`, 'Or Steam is keeping it private. Ask them.']
            : list.available
            ? ['Your Steam wishlist is empty. Or private.', 'Set it to public on Steam and this rack fills itself.']
            : ['Members get their Steam wishlist stocked here.', 'What’s out on the rack, what isn’t on the wall across the way.'],
        },
      });
  };
  setWishlist(opts.wishlist ?? { out: [], soon: [], total: 0, available: false });
  // a visit: the rack's on hold (a tag across the front shelves), and the clipboard says so too
  if (opts.visitor && !GIFT) {
    sign('HOLD FOR STAFF', 0.9, 0.2, '#ffd866', '#0b0c0b', OH.x - 0.18, 1.18, OH.z, -Math.PI / 2, 16);
    const hold = box(0.02, 0.5, 1.16, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), OH.x - 0.16, 1.0, OH.z);
    clickables.push({ obj: hold, hit: { kind: 'wishlist' } });
  }
  // the returns drop by the door: Sam's box (it says RETURN on it), the code-built one stands in until it loads
  const dropParts = [
    box(0.8, 0.95, 0.45, lam(0x5a5f6b), -1.9, 0.48, -0.4),
    box(0.45, 0.05, 0.06, lam(0x0b0b0b), -1.9, 0.8, -0.63),
    sign('RETURNS', 0.7, 0.16, '#ffd866', '#0b0c0b', -1.9, 1.08, -0.64, 0, 18),
  ];
  block(-1.9, -0.4, 0.9, 0.55);
  loadProp(PROP_URL.indoorreturn, { place: { at: [-1.9, -0.4], height: 1.1, rotateY: Math.PI } }).then((model) => {
    if (!model) return;
    if (!alive) return disposeScene(model);
    dropParts.forEach((m) => m && (m.visible = false));
    scene.add(model);
  });

  // ---- Open Box: opened, then put down within the hour. Like new.
  const ob = opts.openBox ?? [];
  if (ob.length) {
    // a skirted merch table with a hand-lettered sign
    const table = box(1.3, 0.7, 0.7, lam(0xffffff, { map: repeatOf(tableSkirtTexture('#2a8f80', '#1f6e63'), 3, 1) }), 0.6, 0.35, -3.4);
    box(1.34, 0.04, 0.74, lam(0xa3f7bf), 0.6, 0.72, -3.4);
    box(1.2, 0.22, 0.3, lam(0x3a3f4a), 0.6, 0.85, -3.55); // riser for the back row
    clickables.push({ obj: table, hit: { kind: 'openbox' } });
    block(0.6, -3.4, 1.4, 0.8);
    box(0.05, 0.9, 0.05, lam(0x3b3848), 0.6, 1.2, -3.72);
    add(
      new THREE.PlaneGeometry(1.1, 0.3),
      new THREE.MeshBasicMaterial({ map: cardboardSignTexture(['OPEN BOX', 'LIKE NEW!']) }),
      0.6,
      1.62,
      -3.69,
    );
    ob.slice(0, 8).forEach((item, i) => {
      const back = i >= 4;
      const x = 0.6 - 0.45 + (i % 4) * 0.3;
      const y = back ? 0.96 + 0.12 : 0.74 + 0.12;
      const z = back ? -3.55 : -3.25;
      const side = lam(colorFor(item.genre));
      const face = lam(0xffffff, { map: coverTexture(item, colorFor(item.genre)) });
      const b = box(0.17, 0.24, 0.04, [side, side, side, side, face, side], x, y, z);
      b.rotation.x = -0.12;
      const tag = new THREE.Mesh(
        new THREE.PlaneGeometry(0.1, 0.05),
        new THREE.MeshBasicMaterial({ map: labelTexture(`${item.playtimeMinutes} MIN`, 12, '#a3f7bf', '#0b0c0b') }),
      );
      tag.position.set(-0.03, -0.08, 0.022);
      tag.rotation.z = 0.2;
      b.add(tag);
      clickables.push({ obj: b, hit: { kind: 'item', item } });
    });
  }

  // ---- back wall: stockroom, arcade corner, the store pet
  // hinged on its left edge so it can open a crack onto the dark behind it (the Backlog)
  // behind it: the start of the back hallway, lights off (the motion sensors are further in), so it
  // reads as somewhere real when the door swings open, not a painted-black hole
  {
    const hx = (EMP.x0 + EMP.x1) / 2;
    const len = 3.2;
    const hzc = -D - 0.1 - len / 2;
    const dark = (c: number) => new THREE.MeshBasicMaterial({ color: c });
    const blk = canvasTexture(32, 16, (g, w, h) => {
      px(g, '#3a3c38', 0, 0, w, h);
      g.fillStyle = '#2c2e2a';
      g.fillRect(0, 7, w, 1);
      g.fillRect(0, 15, w, 1);
      g.fillRect(15, 0, 1, 8);
      g.fillRect(31, 0, 1, 8);
      g.fillRect(7, 8, 1, 8);
      g.fillRect(23, 8, 1, 8);
    });
    const hallWall = (l: number, x: number, z: number, ry: number) => add(new THREE.PlaneGeometry(l, H), new THREE.MeshBasicMaterial({ map: repeatOf(blk, l / 0.8, H / 0.4) }), x, H / 2, z, ry);
    add(new THREE.PlaneGeometry(1.8, len), dark(0x2e2c27), hx, 0.002, hzc).rotation.x = -Math.PI / 2;
    add(new THREE.PlaneGeometry(1.8, len), dark(0x1e201e), hx, H, hzc).rotation.x = Math.PI / 2;
    hallWall(len, hx - 0.9, hzc, Math.PI / 2);
    hallWall(len, hx + 0.9, hzc, -Math.PI / 2);
    hallWall(1.8, hx, -D - 0.1 - len, 0);
    // the reveal through the wall's thickness
    [EMP.x0, EMP.x1].forEach((x, i) => add(new THREE.PlaneGeometry(0.2, EMP.top), dark(0x2a2c28), x, EMP.top / 2, -D, i ? -Math.PI / 2 : Math.PI / 2));
    // a sliver of the time clock's red at the far end, so it's clearly a place
    add(new THREE.PlaneGeometry(0.14, 0.05), dark(0x8a1a18), hx + 0.88, 1.53, -D - 1.25, -Math.PI / 2);
  }
  // its frame: hollow-metal jambs and head wrapping the wall, with a stop and a casing lip
  {
    const frameM = lam(0x5d646c);
    // snug to the door: a slim face, and deep enough to wrap the whole wall
    const F = 0.045;
    const z0 = -D - 0.1;
    const z1 = -D + 0.16;
    const dz = z1 - z0;
    const cz = (z0 + z1) / 2;
    [-1, 1].forEach((s) => {
      box(F, 2.1 + F, dz, frameM, 4.3 + s * (0.5 + F / 2), (2.1 + F) / 2, cz);
      box(0.015, 2.1 + F + 0.015, 0.01, frameM, 4.3 + s * (0.5 + F + 0.0075), (2.1 + F + 0.015) / 2, z1 - 0.005);
    });
    box(1.0 + F * 2, F, dz, frameM, 4.3, 2.1 + F / 2, cz);
    box(1.0 + F * 2 + 0.03, 0.015, 0.01, frameM, 4.3, 2.1 + F + 0.0075, z1 - 0.005);
  }
  const doorHinge = new THREE.Group();
  doorHinge.position.set(3.8, 0, -D + 0.1); // the door sits in the frame, just behind its face
  scene.add(doorHinge);
  const stockDoor = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.1, 0.08), lam(0x5a5f6b));
  stockDoor.position.set(0.5, 1.05, 0);
  doorHinge.add(stockDoor);
  clickables.push({ obj: stockDoor, hit: { kind: 'stockroom' } });
  stockDoor.updateWorldMatrix(true, false);
  stockDoor.attach(sign('EMPLOYEES ONLY', 0.9, 0.18, '#f6f3ea', '#0b0c0b', 4.3, 1.65, -D + 0.15, 0, 16));
  // Sam's door model (its own EMPLOYEES ONLY sign printed on); the code slab stays as the click target
  const ourSign = stockDoor.children[0];
  // a visit with the Backlog switched off: taped on below, and it stays put whichever door is showing
  if (opts.visitor && !opts.visitor.backlog) stockDoor.attach(sign('STAFF ONLY TODAY', 0.7, 0.16, '#d7392f', '#f6f3ea', 4.3, 1.32, -D + 0.165, 0, 14));
  loadProp(`${import.meta.env.BASE_URL}models/props/door-employee.glb`, { fit: { min: [0, 0, -0.045], max: [1.0, 2.1, 0.045] } }).then((model) => {
    if (!model) return;
    if (!alive) return disposeScene(model);
    doorHinge.add(model);
    (stockDoor.material as THREE.Material).visible = false;
    if (ourSign) ourSign.visible = false;
  });
  const highScores: AttractTables = { dust: { title: 'HIGH SCORES', rows: [], you: null }, clean: null };
  // Arcade cabinets: Sam's models with live marquees and attract-mode screens. DUST DYNASTY plays the
  // dust leaderboard, CLEAN SWEEP the clean one: click either and the store leans you in to play it.
  // The code-built cabinets stand in until (or if) a model doesn't load.
  // screen angles measured off the models (proptools/screenplane.mjs): an area-weighted normal of the glass
  const CABINETS = [
    { which: 'clean', x: -5.2, color: 0xa3f7bf, title: 'CLEAN SWEEP', url: PROP_URL.arcade2, marquee: { center: [0, 1.785, 0.152], size: [0.56, 0.19] }, screen: { center: [0, 1.291, 0.038], size: [0.5, 0.375], tilt: -0.5, corner: 0.022 } },
    { which: 'dust', x: -4.2, color: 0xef5dff, title: 'DUST DYNASTY', url: PROP_URL.arcade1, marquee: { center: [0, 1.78, 0.225], size: [0.61, 0.17] }, screen: { center: [0, 1.2627, 0.099], size: [0.548, 0.408], tilt: -0.37, corner: 0.028 } },
  ] as const;
  /** Where you lean in to play each cabinet: just in front of its screen. */
  const arcadeView = Object.fromEntries(CABINETS.map((cab) => [cab.which, { at: new THREE.Vector3(cab.x, 1.27, -D + 0.75), normal: new THREE.Vector3(0, 0, 1) }])) as Record<'dust' | 'clean', { at: THREE.Vector3; normal: THREE.Vector3 }>;
  CABINETS.forEach((cab, k) => {
    const { x, color: c, title, which } = cab;
    const standIn = new THREE.Group();
    scene.add(standIn);
    clickables.push({ obj: standIn, hit: { kind: 'arcade', which } });
    const body = lam(0x1b1c22);
    const art = lam(0xffffff, { map: arcadeSideTexture(hex(c)) });
    const part = (m: THREE.Mesh) => standIn.add(m);
    part(box(0.8, 1.8, 0.7, [art, art, body, body, body, body], x, 0.9, -D + 0.8));
    part(box(0.62, 0.48, 0.02, glow(c), x, 1.35, -D + 1.16));
    const lit = glow(c);
    part(box(0.8, 0.22, 0.72, [lit, lit, lit, lit, new THREE.MeshBasicMaterial({ map: marqueeTexture(title, hex(c)) }), lit], x, 1.92, -D + 0.8));
    block(x, -D + 0.6, 0.85, 0.95);
    const l = new THREE.PointLight(c, 2, 3);
    l.position.set(x, 1.4, -D + 1.6);
    scene.add(l);

    // attract mode: title, a sprite, INSERT COIN blinking; six seconds in fifteen on the high score table
    const attract = canvasTexture(96, 72, () => {});
    const drawAttract = (t: number) => {
      const g = (attract.image as HTMLCanvasElement).getContext('2d')!;
      px(g, '#07060d', 0, 0, 96, 72);
      const table = which === 'dust' ? highScores.dust : highScores.clean;
      if (table && table.rows.length && t % 15 > 9) {
        g.fillStyle = hex(c);
        g.font = 'bold 8px monospace';
        g.textAlign = 'center';
        g.fillText(table.title, 48, 11);
        g.font = '7px monospace';
        const line = (r: { name: string; score: string }, i: number, y: number, color: string) => {
          g.fillStyle = color;
          g.textAlign = 'left';
          g.fillText(`${i ? `${i} ` : ''}${r.name.slice(0, 9)}`, 6, y);
          g.textAlign = 'right';
          g.fillText(r.score, 90, y);
        };
        table.rows.slice(0, 4).forEach((r, i) => line(r, i + 1, 24 + i * 10, i === 0 ? '#ffd866' : '#f6f3ea'));
        if (table.you && Math.floor(t * 2) % 2 === 0) line(table.you, 0, 67, '#a3f7bf');
        attract.needsUpdate = true;
        return;
      }
      for (let i = 0; i < 18; i++) px(g, '#2a2650', (i * 37 + Math.floor(t * 20)) % 96, (i * 23) % 40, 1, 1); // stars
      g.fillStyle = hex(c);
      g.font = 'bold 10px monospace';
      g.textAlign = 'center';
      g.fillText(title.split(' ')[0], 48, 16);
      g.fillText(title.split(' ').slice(1).join(' '), 48, 28);
      const sx = Math.floor((t * 30 + k * 40) % 120) - 12;
      if (which === 'clean') {
        // a broom sweeping a trail of dust off the screen
        px(g, '#ffd866', sx + 6, 36, 2, 12); px(g, '#ff9f43', sx + 2, 47, 10, 4); // handle, bristles
        for (let d = 1; d < 5; d++) px(g, '#8e88a8', sx + 12 + d * 5, 49 - (d % 2), 2, 2); // dust, swept ahead
      } else {
        // a crown on a rising pile of dust
        px(g, '#8e88a8', sx - 2, 46, 16, 5); px(g, '#a49fb2', sx + 1, 43, 10, 3);
        px(g, '#ffd866', sx + 1, 38, 10, 4); px(g, '#ffd866', sx + 1, 35, 2, 3); px(g, '#ffd866', sx + 5, 35, 2, 3); px(g, '#ffd866', sx + 9, 35, 2, 3);
        for (let d = 1; d < 4; d++) px(g, 'rgba(164,159,178,' + (0.7 - d * 0.18) + ')', sx + 4 + ((d * 7) % 6), 34 - d * 4, 2, 2); // dust rising
      }
      px(g, '#3a3650', 0, 52, 96, 1);
      if (Math.floor(t * 1.6) % 2 === 0) {
        g.fillStyle = '#f6f3ea';
        g.font = '8px monospace';
        g.fillText('INSERT COIN', 48, 66);
      }
      attract.needsUpdate = true;
    };
    drawAttract(0);
    const marqueeTex = marqueeTexture(title, hex(c));
    loadProp(cab.url, {
      place: { at: [x, -D + 0.55], height: 1.8 },
      screens: [
        { center: [...cab.marquee.center], size: [...cab.marquee.size], texture: marqueeTex, scanlines: false },
        { center: [...cab.screen.center], size: [...cab.screen.size], texture: attract, tilt: cab.screen.tilt, corner: cab.screen.corner, decal: 0.12 },
      ],
    }).then((model) => {
      if (!model) return;
      if (!alive) return disposeScene(model);
      standIn.visible = false;
      scene.add(model);
      clickables.push({ obj: model, hit: { kind: 'arcade', which } });
      let last = -1;
      screenTicks.push((t) => {
        const f = Math.floor(t * 8); // 8 fps, like the real thing
        if (f !== last) drawAttract(t);
        last = f;
      });
    });
  });

  // Sam's PC GAMES ARE GOOD FOR YOU! as cut vinyl lettering: just the letters (no backing), a faint sheen,
  // on the back wall over the bargain bin. It gets the props' PS1 treatment (hard texels,
  // vertex snap, dither) and their warm dim, and it's lit like the paint it's stuck to, so it dims at closing.
  const SLOGAN = { x: 1.7, y: 2.4, w: 2.0, aspect: 651 / 1024 }; // over the bargain bin (BIN.x); its bottom clears the bin's sign at its biggest (top ~1.69)
  const slogan: THREE.Mesh = add(new THREE.PlaneGeometry(SLOGAN.w, SLOGAN.w * SLOGAN.aspect), new THREE.MeshBasicMaterial({ visible: false }), SLOGAN.x, SLOGAN.y, -D + 0.105);
  new THREE.TextureLoader().load(assetUrl(`${import.meta.env.BASE_URL}textures/pc-games-decal.png`), (t) => {
    if (!alive) return t.dispose();
    (slogan.material as THREE.Material).dispose();
    slogan.material = new THREE.MeshStandardMaterial({ map: t });
    applyPS1Material(slogan, { snapRes: 220, dither: true, scanlines: false, flat: true });
    const m = slogan.material as THREE.MeshLambertMaterial;
    m.color.set(0xd4cdc2);
    m.side = THREE.FrontSide;
    m.alphaTest = 0.5;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.needsUpdate = true;
  });
  const worm = new THREE.Group();
  [0xffd866, 0x2ed3b7, 0xff9f43, 0xff3c38, 0xef5dff].forEach((c, i) => {
    const seg = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07 + i * 0.004, 0), lam(c));
    seg.position.set(0, i === 2 ? 0.06 : 0, -i * 0.1);
    worm.add(seg);
  });
  worm.position.set(GONDOLA_X[0] - 0.05, 2.17, -5.6);
  if (pairs.length) scene.add(worm);

  // ---- SAM
  const clerk = createClerk();
  const sam = clerk.holder;
  scene.add(sam);
  clickables.push({ obj: sam, hit: { kind: 'clerk' } });

  // ---- highlight for asked-for / picked games
  const hl = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffd866, transparent: true, opacity: 0.55, depthWrite: false }));
  hl.visible = false;
  scene.add(hl);
  const arrow = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), glow(0xffd866));
  arrow.visible = false;
  scene.add(arrow);
  const hlLight = new THREE.PointLight(0xffd866, 0, 2.5);
  scene.add(hlLight);
  // the asked-for box swaps to a real-art copy
  const featuredSide = lam(0xffffff);
  const featuredFace = lam(0xffffff);
  const featured = new THREE.Mesh(boxGeo, [featuredSide, featuredSide, featuredSide, featuredSide, featuredFace, featuredSide]);
  featured.matrixAutoUpdate = false;
  featured.visible = false;
  scene.add(featured);
  let hiddenInstance: Slot | null = null;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);

  const restoreInstance = () => {
    if (!hiddenInstance) return;
    inst.setMatrixAt(hiddenInstance.instance, hiddenInstance.matrix);
    inst.instanceMatrix.needsUpdate = true;
    hiddenInstance = null;
    featured.visible = false;
  };
  const featuredPos = new THREE.Vector3();
  const light = (slot: Slot) => {
    restoreInstance();
    hiddenInstance = slot;
    inst.setMatrixAt(slot.instance, zero);
    inst.instanceMatrix.needsUpdate = true;
    featuredSide.color.setHex(colorFor(slot.item.genre));
    featuredFace.map = coverTexture(slot.item, colorFor(slot.item.genre));
    featuredFace.needsUpdate = true;
    // pulled forward and turned face-out, so spine-out games show their cover too
    const gondolaX = slot.aisleX - slot.side * 1.3;
    featuredPos.set(gondolaX + slot.side * (slot.faceOut ? 0.5 : 0.42), slot.pos.y, slot.pos.z);
    const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), slot.side > 0 ? Math.PI / 2 : -Math.PI / 2);
    featured.matrix.compose(featuredPos, rot, new THREE.Vector3(1, 1, 1));
    featured.visible = true;
    hl.matrix.compose(featuredPos, rot, new THREE.Vector3(0.25, 0.31, 0.1));
    hl.matrixAutoUpdate = false;
    hl.visible = true;
    arrow.visible = true;
    hlLight.position.set(featuredPos.x + slot.side * 0.5, slot.pos.y + 0.3, slot.pos.z);
    hlLight.intensity = 3;
  };
  const unlight = () => {
    restoreInstance();
    hl.visible = arrow.visible = false;
    hlLight.intensity = 0;
  };

  // ---- Miles, in off the street: he keeps you company for a while, lets himself out, and turns up again later
  const miles = createMiles(reduce, undefined, () => sfx.swipe());
  scene.add(miles.group);
  const milesHit = add(new THREE.BoxGeometry(0.75, 0.66, 0.75), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), 0, -5, 0);
  const MILES_LINES = [
    ["That's Miles.", 'He works here about as much as I do.'],
    ['He has seniority.', "And better hair. I've made my peace with it."],
    ['Careful.', 'You start petting him and then you live here.'],
    ["He's never finished a game either.", 'Just walks across the keyboard and leaves.'],
  ];
  const MILES_ENOUGH = [owed(['He warned you.', "That's what the ears were."]), owed(["He's done being pet.", 'I get it.']), []];
  let milesPets = 0;
  let milesTold = 0;
  const milesToy = {
    obj: milesHit,
    hit: {
      kind: 'note' as const,
      label: 'Miles',
      lines: [] as string[],
      act: () => {
        const took = miles.adore(camera.position);
        // she introduces him once, and has a word when he's had enough. The rest is between you and the cat
        milesHitNote.lines = [];
        if (took === 'purr') {
          milesHitNote.lines = MILES_LINES[milesPets++ % MILES_LINES.length];
          playClip('meow', 0.8);
        } else if (took === 'enough') {
          sfx.hiss();
          milesHitNote.lines = MILES_ENOUGH[Math.min(milesTold++, MILES_ENOUGH.length - 1)];
        }
      },
    },
  };
  const milesHitNote = milesToy.hit;
  clickables.push(milesToy);
  /** His places: in the sun under the window, by the counter (on the customers' side), and down the aisles. */
  const MILES_SPOTS: Array<{ at: Pt; how: 'sit' | 'lie'; face: number }> = [
    { at: [-2.45, -1.05], how: 'lie', face: 0.9 },
    { at: [2.75, -2.2], how: 'sit', face: Math.PI / 2 },
    { at: [-2.8, -5.6], how: 'lie', face: 0.4 },
    { at: [-0.2, -6.4], how: 'sit', face: 0 },
    { at: [2.4, -5.4], how: 'lie', face: -0.5 },
    { at: [0.95, -1.75], how: 'sit', face: Math.PI + 0.6 },
  ];
  const DOOR_X = -0.36; // his way through, between the open leaf and the shut one
  let milesNav: NavGrid | null = null;
  let milesSpot = -1;
  let milesVisits = 0; // spots he's tried since he came in
  let milesAway = whereabouts.inside ? 0 : 9; // seconds until he follows you in
  let catDoor = 0;
  let catDoorTo = 0;
  const milesPath = (from: Pt, to: Pt): Step[] | null => {
    milesNav ??= createNavGrid([-W / 2, W / 2, -D, 0], blocks.filter((b) => b !== staffOnly), 0.25);
    return milesNav.path(from, to)?.slice(1).map((p) => ({ go: p })) ?? null;
  };
  const milesTo = (i: number, from: Pt): Step[] => {
    const spot = MILES_SPOTS[i];
    const way = milesPath(from, spot.at);
    if (!way) return [];
    milesSpot = i;
    milesVisits++;
    const secs = 18 + Math.random() * 22;
    return [...way, { rest: 'sit', secs: 3, face: spot.face }, { rest: spot.how, secs }];
  };
  const milesElsewhere = () => (milesSpot + 1 + Math.floor(Math.random() * (MILES_SPOTS.length - 1))) % MILES_SPOTS.length;
  const catFlap = (open: boolean) => {
    catDoorTo = open ? 1 : 0;
    if (open) {
      sfx.bell();
      ringBell();
    }
  };
  if (whereabouts.inside) {
    const spot = MILES_SPOTS[0];
    milesSpot = 0;
    miles.place(spot.at[0], 0, spot.at[1], spot.face, 'lie');
  } else miles.group.visible = false;
  const updateMiles = (dt: number, t: number) => {
    catDoor += (catDoorTo - catDoor) * Math.min(1, dt * (catDoorTo ? 4 : 2.2));
    catLeaf.rotation.y = catDoor * 1.33;
    if (!miles.group.visible) {
      if (reduce || (milesAway -= dt) > 0) return;
      // up the walk, a word with the door, and in
      miles.place(-3.2, OUT_Y, 1.1, Math.PI / 2, 'sit', OUT_Y);
      miles.group.visible = true;
      milesVisits = 0;
      whereabouts.inside = true;
      miles.plan([{ go: [-0.5, 1.0] }, { go: [DOOR_X, 0.55] }, { rest: 'sit', secs: 1.6, face: Math.PI }, { then: () => catFlap(true) }, { go: [DOOR_X, -1.45] }, { then: () => catFlap(false) }]);
    }
    if (miles.idle && !reduce) {
      const here: Pt = [miles.at.x, miles.at.z];
      const home = milesVisits > 5 ? milesPath(here, [DOOR_X, -1.5]) : null;
      if (home)
        miles.plan([
          ...home,
          { go: [DOOR_X, -1.5] },
          { rest: 'sit', secs: 2.4, face: 0 },
          { then: () => catFlap(true) },
          { go: [DOOR_X, 0.7] },
          { then: () => ((whereabouts.inside = false), catFlap(false)) },
          { go: [-3.4, 1.2] },
          {
            then: () => {
              miles.group.visible = false;
              milesAway = 60 + Math.random() * 60;
            },
          },
        ]);
      else miles.plan(milesTo(milesElsewhere(), here));
    }
    // SAM's coming through: he gives way, she wouldn't
    if (sam.visible && miles.resting && !miles.idle && (wander || trip) && Math.hypot(sam.position.x - miles.at.x, sam.position.z - miles.at.z) < 1.1) miles.moveAlong();
    // the sidewalk's a step down from the carpet
    if (miles.resting || miles.at.z > -0.3) miles.at.y += ((miles.at.z > 0.12 ? OUT_Y : 0) - miles.at.y) * Math.min(1, dt * 10);
    miles.setGround(miles.at.z > 0.12 ? OUT_Y : 0);
    miles.update(dt, t);
    milesHit.position.set(miles.at.x, miles.at.y + 0.3, miles.at.z);
  };

  scene.add(floorShade(W, D, blocks));
  lightStore();

  // ---- camera
  const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 110); // as far as the sky over the lot
  // zoom: 1 = normal, up to ZOOM_MAX; eased, applied to whichever camera is live
  const ZOOM_MAX = 1.8;
  let zoomT = 1;
  let zoomNow = 1;
  const pos = new THREE.Vector3(...VIEWS.entrance.p);
  const lookAt = new THREE.Vector3(...VIEWS.entrance.t);
  const tPos = pos.clone();
  const tLook = lookAt.clone();
  let yawOff = 0;
  let pitchOff = 0;
  // how far up and down you can look, in radians: with a dot to aim, what's at your feet or overhead has to reach it
  const LOOK_UP = 1.1;
  const LOOK_DOWN = 1.2;
  // the view's own heading, eased toward the look target by angle (the short way round), so a move to
  // something behind you turns to it instead of swinging the look point through the room
  let viewYaw = NaN;
  let viewPitch = 0;
  /** Drop the drag-look offset into the heading, so clearing it doesn't jump the view. */
  const settleLook = () => {
    viewYaw += yawOff;
    viewPitch += pitchOff;
    yawOff = pitchOff = 0;
  };

  type Ask = { slot: Slot; kind: 'near' | 'far'; path?: THREE.Vector3[]; seg: number; u: number; done: boolean; follow: boolean; wait?: number };
  let ask: Ask | null = null;
  // how far you stood from the lit box once SAM was done steering (or you took over); null until then
  let askReach: number | null = null;

  let samYaw = SAM_FACING;
  // ---- SAM's rounds: every minute or two she leaves the counter, does one small thing somewhere
  // up front, and wanders back. Routes go out through the gap at the counter's front end.
  type Round = { at: Pt; face: number; clip: ClerkClip; lines: string[] };
  const ROUNDS: Round[] = [
    { at: [SP, -1.3], face: 0, clip: 'thoughtful', lines: ['Fixing Staff Picks.', 'Nobody reads these.'] },
    { at: [0.3, -1.0], face: 0, clip: 'look-away', lines: ["Just checking it's still out there."] },
    { at: [-1.9, -1.2], face: 0, clip: 'sigh', lines: ['Somebody returned something. Weird.'] },
    { at: [-3.3, -1.5], face: 0, clip: 'shake-annoyed', lines: ['Rebooting the kiosk. Percussively.'] },
    { at: [0.6, -2.6], face: Math.PI, clip: 'dismiss', lines: ['Open box. Opened, closed, ignored.'] },
    { at: [4.85, CART.z], face: Math.PI / 2, clip: 'thoughtful', lines: ['Reshelving. Allegedly.'] },
  ];
  // Her walk grid: every blocker in the store (not the staff-only zone, that's hers) plus the counter's
  // real footprint, grown by her half-width. Built on her first round, once every prop has registered.
  const SAM_RADIUS = 0.26;
  let nav: NavGrid | null = null;
  const samNav = () =>
    (nav ??= createNavGrid(
      [-W / 2, W / 2, -D, 0],
      [...blocks.filter((b) => b !== staffOnly), [3.45, 4.35, -4.45, -1.05], [3.9, 5.85, -4.45, -3.55]],
      SAM_RADIUS,
    ));
  const pathLength = (pts: Pt[]) => pts.reduce((t, p, i) => (i ? t + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
  type Wander = { round: Round; pts: THREE.Vector3[]; i: number; stage: 'out' | 'there' | 'back'; wait: number; reacted: boolean };
  let wander: Wander | null = null;
  let nextRound = 30 + Math.random() * 30;
  const resetSam = () => {
    sam.position.copy(SAM_HOME);
    samYaw = SAM_FACING;
    wander = null;
    clerk.setMode('counter');
    clerk.pointAt(null);
  };
  resetSam();
  const startRound = () => {
    const round = ROUNDS[Math.floor(Math.random() * ROUNDS.length)];
    const route = samNav().path([sam.position.x, sam.position.z], round.at);
    // no way there, or the only way is a trek round the back of the store: skip it this time
    if (!route || pathLength(route) > 16) {
      nextRound = 10;
      return;
    }
    wander = { round, pts: route.slice(1).map(([x, z]) => new THREE.Vector3(x, 0, z)), i: 0, stage: 'out', wait: 0, reacted: false };
    clerk.setMode('walk');
  };
  /** Walk her toward pts[i]; true when she gets there. */
  const stepSam = (target: THREE.Vector3, dt: number) => {
    const d = target.clone().sub(sam.position).setY(0);
    const len = d.length();
    const step = clerk.walkSpeed * dt;
    if (len <= step) {
      sam.position.set(target.x, 0, target.z);
      return true;
    }
    sam.position.addScaledVector(d, step / len);
    samYaw = Math.atan2(d.x, d.z);
    return false;
  };
  const updateWander = (dt: number) => {
    if (!wander) {
      // only when nothing's going on: no ask in progress, the real model in, and you're not at the counter
      const atCounter = pos.x > 1.8 && pos.z > -4.6;
      if (!reduce && !ask && clerk.loaded && !atCounter && (nextRound -= dt) <= 0) startRound();
      return;
    }
    const w = wander;
    if (w.stage === 'out' && stepSam(w.pts[w.i], dt) && ++w.i >= w.pts.length) {
      w.stage = 'there';
      w.wait = 4 + Math.random() * 3;
      clerk.setMode('stand');
      samYaw = w.round.face;
    } else if (w.stage === 'there') {
      w.wait -= dt;
      if (!w.reacted && w.wait < 3.4) {
        w.reacted = true;
        clerk.react(w.round.clip);
        if (pos.distanceTo(sam.position) < 7 && Math.random() < 0.5) say(w.round.lines);
      }
      if (w.wait <= 0) {
        const route = samNav().path([sam.position.x, sam.position.z], [SAM_HOME.x, SAM_HOME.z]);
        w.stage = 'back';
        w.pts = [...(route ?? []).slice(1).map(([x, z]) => new THREE.Vector3(x, 0, z)), SAM_HOME.clone()];
        w.i = 0;
        clerk.setMode('walk');
      }
    } else if (w.stage === 'back' && stepSam(w.pts[w.i], dt) && ++w.i >= w.pts.length) {
      resetSam();
      nextRound = 50 + Math.random() * 60;
    }
  };

  // ---- behind EMPLOYEES ONLY (scene/backroom): the hall and stockroom (scene/hall), and past the
  // emergency exit, the Backlog, Bob's room. The store keeps running underneath; while you're back
  // there this stage hands the renderer that scene and camera.
  const keys = new Set<string>();
  const walk: WalkInput = { keys, stick: { x: 0, y: 0 } }; // a controller's left stick lands in walk.stick
  const stats: LibraryStats = { clean: null, dust: null };
  const backroom = createBackroom({
    onArea: (a) => opts.onArea?.(a),
    backlogOpen: opts.backlogOpen,
    // a visitor's own games, not the host's: the library's "in your library" and SAM's picks are about them
    owns: opts.visitor ? (opts.visitor.owns ?? (() => false)) : undefined,
    inventory,
    stats,
    sam,
    clerk,
    walk,
    closed: () => closed,
    reduce,
    onLeave: () => leaveBacklog(),
    onExitFront: () => exitToFront(),
    warm: (sc, cam) => opts.warm?.(sc, cam),
    prepare: opts.prepare,
    blink: (then) => {
      opts.onBlink?.();
      window.setTimeout(() => {
        if (!alive) return;
        keys.clear();
        then();
        backroom.camera.aspect = camera.aspect;
        backroom.camera.updateProjectionMatrix();
      }, 200);
    },
    returnSam: () => {
      scene.add(sam);
      resetSam();
    },
  });
  let doorSwing = 0; // 0 shut .. 1 open a crack
  let doorTarget = 0;
  let swapping = false;
  const enterBacklog = () => {
    if (backroom.active || swapping) return;
    swapping = true;
    ask = null;
    unlight();
    doorTarget = 1;
    window.setTimeout(() => {
      opts.onBlink?.();
      window.setTimeout(() => {
        swapping = false;
        if (!alive) return;
        keys.clear();
        backroom.camera.aspect = camera.aspect;
        backroom.camera.updateProjectionMatrix();
        backroom.enter();
        doorTarget = 0;
        doorSwing = 0;
      }, 200);
    }, 450);
  };
  /** Back out onto the sales floor, just outside the door, facing into the store. */
  const leaveBacklog = () => {
    if (!backroom.active || swapping) return;
    swapping = true;
    opts.onBlink?.();
    window.setTimeout(() => {
      swapping = false;
      if (!alive) return;
      keys.clear();
      backroom.leave();
      opts.onArea?.('floor');
      // out past the gondola's end, looking up the right-hand aisle toward the counter
      tPos.set(4.7, EYE, -D + 1.0);
      tLook.set(5.0, 1.4, -D + 5);
      pos.copy(tPos);
      lookAt.copy(tLook);
      yawOff = pitchOff = 0;
      viewYaw = NaN; // a cut, not a turn
      doorSwing = 0.7;
      doorTarget = 0;
    }, 200);
  };

  /** Out the Backlog's last door and in at the front of the store, the bell going, SAM unimpressed. */
  const exitToFront = () => {
    if (!backroom.active || swapping) return;
    swapping = true;
    opts.onBlink?.();
    window.setTimeout(() => {
      swapping = false;
      if (!alive) return;
      keys.clear();
      backroom.leave();
      opts.onArea?.('floor');
      const v = VIEWS.entrance;
      tPos.set(...v.p);
      tLook.set(...v.t);
      pos.copy(tPos).setZ(tPos.z + 0.5); // a step outside the door, then in
      lookAt.copy(tLook);
      yawOff = pitchOff = 0;
      viewYaw = NaN;
      sfx.bell();
      if (!closed) {
        clerk.react('look-away');
        say([pick(['...How did you get out there?', "Welcome to Unplayed. Again.", "That door doesn't go there.", "I'm not asking."])]);
      }
    }, 200);
  };

  /** She turns partway toward it (she's not getting up) and aims her arm. */
  const point = (target: THREE.Vector3) => {
    const toward = Math.atan2(target.x - sam.position.x, target.z - sam.position.z);
    let d = toward - SAM_FACING;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    samYaw = SAM_FACING + d * 0.6;
    clerk.pointAt(target);
  };

  const setView = (k: ViewName) => {
    const v = VIEWS[k];
    zoomT = 1;
    ask = null;
    resetSam();
    unlight();
    tPos.set(...v.p);
    tLook.set(...v.t);
    settleLook();
    opts.onView?.(k);
  };

  const NEAR_LINES = (t: string) => [[`…${t}? It's right there.`, "The glowing one. You're welcome."], [`${t}. Literally next to you.`, 'I pointed. That counts as customer service.']];
  const FAR_LINES = (t: string, n: number) => [
    [`*sigh* ${t}. Aisle ${n}.`, "I'm not walking you there. Follow the glowing thing."],
    [`${t}? Aisle ${n}. Way back.`, "I'd take you, but I'm on the clock. Barely."],
    [`Oh, ${t}. Nobody asks for that one. Aisle ${n}.`, 'Go on. I believe in you. Kind of.'],
  ];
  const ARRIVE_LINES = ["(from the counter) Yeah, that one. Don't make it weird.", '(from the counter) Found it? Due date: whenever.', "(from the counter) Enjoy. Or don't. Whatever."];
  const aisleNumber = (slot: Slot) => inventory.aisles.findIndex((a) => a.genre === slot.item.genre) + 1;

  /**
   * The route for a far ask: out to the walkway in front of the gondolas, across, then down the aisle
   * to a couple of steps from the box. Every stop is kept out of the walk-blocking boxes (the outer
   * aisles run past the New Arrivals rack and the counter), or the player lands inside one and can't move.
   */
  const walkPath = (slot: Slot, from: THREE.Vector3): THREE.Vector3[] => {
    const WALK_Z = -4.5;
    const ax = Math.max(-5.45, Math.min(5.45, slot.aisleX + slot.side * 0.35));
    // on the walkway: slide toward the middle of the store until clear
    let lx = ax;
    for (let i = 0; i < 40 && blocked(lx, WALK_Z); i++) lx -= Math.sign(ax) * 0.05;
    // at the box: step further down the aisle until clear
    let ez = Math.min(WALK_Z, slot.pos.z + 1.6);
    for (let i = 0; i < 40 && blocked(ax, ez); i++) ez -= 0.05;
    const end = blocked(ax, ez) ? new THREE.Vector3(lx, EYE, ez) : new THREE.Vector3(ax, EYE, ez);
    let fx = from.x;
    for (let i = 0; i < 40 && blocked(fx, WALK_Z); i++) fx -= Math.sign(fx || 1) * 0.05;
    const path = [from];
    if (fx !== from.x) path.push(new THREE.Vector3(fx, EYE, from.z));
    path.push(new THREE.Vector3(fx, EYE, WALK_Z), new THREE.Vector3(lx, EYE, WALK_Z));
    if (lx !== end.x) path.push(new THREE.Vector3(lx, EYE, ez));
    path.push(end);
    return path.filter((p, i) => i === 0 || p.distanceToSquared(path[i - 1]) > 1e-6);
  };

  const askFor = (item: StoreItem): AskResult => {
    if (item.hidden) {
      say([`${item.title}? That's in the stockroom.`, "You hid it. Employees only. I'm not going back there."]);
      return 'stockroom';
    }
    const slot = slots.get(item.appId);
    if (!slot) {
      say([`${item.title}… it's in the back somewhere.`, 'We ran out of shelf. That one\'s on you.']);
      return 'missing';
    }
    resetSam();
    settleLook();
    zoomT = 1;
    light(slot);
    askReach = null;
    opts.onView?.('ask');
    // Near = the aisle facing the counter, close to the front: SAM can just point.
    if (Math.abs(slot.aisleX - 2.4) < 0.01 && slot.pos.z > Z0 - 2.2) {
      // beat 1: look at SAM pointing; beat 2 (in update): turn to the lit box
      tPos.set(2.2, EYE, -1.9);
      tLook.set(SAM_HOME.x, 1.55, SAM_HOME.z);
      ask = { slot, kind: 'near', seg: 0, u: 0, done: true, follow: true, wait: 1.4 };
      point(featuredPos);
      clerk.react('acknowledge');
      say(pick(NEAR_LINES(item.title)));
      return 'near';
    }
    // She stays behind the counter and points; the player gets walked there.
    // Route along the open walkway in front of the gondolas (z -4.5): straight out of whatever aisle
    // or spot you're in, across, then down the right aisle to a couple of steps from the box.
    const path = walkPath(slot, pos.clone().setY(EYE));
    ask = { slot, kind: 'far', path, seg: 0, u: 0, done: false, follow: true, wait: 1.2 };
    point(new THREE.Vector3(slot.aisleX, 1.7, -5.2));
    clerk.react('dismiss');
    say(pick(FAR_LINES(item.title, aisleNumber(slot))));
    return 'far';
  };

  // the game SAM walked you to stops glowing once you're done with it: put back, or left behind
  const dropAsk = () => {
    if (!ask) return;
    ask = null;
    askReach = null;
    clerk.pointAt(null);
    unlight();
  };

  const spotlight = (item: StoreItem | null) => {
    if (!item) {
      // putting a box back clears the glow, including one SAM led you to (it used to stay lit)
      if (ask) dropAsk();
      else unlight();
      return;
    }
    const slot = slots.get(item.appId);
    if (slot) light(slot);
  };

  // ---- input
  const raycaster = new THREE.Raycaster();
  raycaster.far = 9;
  raycaster.layers.enableAll(); // SAM's model lives on the full-resolution layer

  const hit = (ndc: THREE.Vector2): InteriorHit => {
    raycaster.setFromCamera(ndc, camera);
    const targets: THREE.Object3D[] = [inst, ...clickables.map((c) => c.obj)];
    if (featured.visible) targets.push(featured);
    const hits = raycaster.intersectObjects(targets, true);
    for (const h of hits) {
      if (h.object === featured && hiddenInstance) return { kind: 'item', item: hiddenInstance.item };
      if (h.object === inst && h.instanceId !== undefined) {
        const slot = byInstance[h.instanceId];
        if (slot && slot !== hiddenInstance) return { kind: 'item', item: slot.item };
        continue;
      }
      let o: THREE.Object3D | null = h.object;
      while (o) {
        const c = clickables.find((k) => k.obj === o);
        if (c) return c.hit;
        o = o.parent;
      }
    }
    return null;
  };

  // ---- loop helpers
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const R = 0.25;
  const blocked = (x: number, z: number) => blocks.some(([a, b, c, d]) => x > a - R && x < b + R && z > c - R && z < d + R);

  // lights reach the full-resolution layer (SAM) too
  scene.traverse((o) => {
    if ((o as THREE.Light).isLight) o.layers.enable(HI_RES_LAYER);
  });

  return {
    get scene() {
      return backroom.scene ?? scene;
    },
    get camera() {
      return backroom.active ? backroom.camera : camera;
    },
    get inBacklog() {
      return backroom.active;
    },
    arrangeTarget() {
      const backlog = backroom.backlog;
      return backlog ? { camera: backroom.camera, backlog, eye: backroom.eye, setEditing: backroom.setEditing } : null;
    },
    enterBacklog,
    leaveBacklog,
    exitToFront,
    door(which) {
      if (which === 'emergency-exit') backroom.toBacklog();
      else backroom.fromBacklog();
    },
    colorFor,
    react: (clip: ClerkClip) => clerk.react(clip),
    setBargains,
    setWishlist,
    setMembership: (m) => {
      setMembership(m);
      backroom.setMember(m);
    },
    setCarrying(on: boolean) {
      carrying = on;
    },
    setView: (v: ViewName) => {
      if (backroom.active) leaveBacklog();
      setView(v);
    },
    setClosed,
    showOnTv,
    watchTv(on: boolean) {
      tvWatching = on;
    },
    flipTv(dir: 1 | -1) {
      tvRequested = null;
      nextTv(dir);
    },
    tvNow: () => tvItem,
    tvHasGames: () => tvQueue.length > 0,
    watchTape(on: boolean) {
      if (on === tapeHeld) return;
      tapeHeld = on;
      if (on) {
        trailer.stop();
        tape.pause();
      } else {
        tvClock = performance.now() / 1000; // the store (and this clock) stood still meanwhile
        tapeOff = tvClock;
        nextTv();
      }
    },
    setStats(next) {
      Object.assign(stats, next);
    },
    hop: () => {
      if (backroom.active) backroom.hop();
    },
    putDown: () => backroom.active && backroom.putDown(),
    bouncing: () => backroom.active && backroom.bouncing(),
    setFound: (found, total) => backroom.setFound(found, total),
    setSteamSince: (iso) => backroom.setSteamSince(iso),
    setHighScores(tables) {
      highScores.dust = tables.dust;
      highScores.clean = tables.clean;
    },
    pizza(open) {
      if (open) zoomT = 1;
      backroom.pizza(open);
    },
    printReceipt,
    setDelivery,
    pickSlice: (slice) => (backroom.active ? backroom.pickSlice(slice) : null),
    pointSlice: (slice) => backroom.pointSlice(slice),
    pizzaAnchors: () => (backroom.active ? backroom.pizzaAnchors() : null),
    lean(target) {
      zoomT = 1;
      if (target) {
        // up close to the kiosk glass, the framed photo behind the counter, or a cabinet's screen
        const v = target === 'kiosk' ? kioskGlass : target === 'photo' ? photoView : target === 'tv' ? tvView : arcadeView[target === 'arcade-dust' ? 'dust' : 'clean'];
        if (!leanFrom) leanFrom = { p: tPos.clone(), t: tLook.clone() };
        ask = null;
        settleLook();
        tPos.copy(v.at).addScaledVector(v.normal, target === 'kiosk' ? 0.42 : target === 'photo' ? 0.72 : target === 'tv' ? 0.85 : 0.62).setY(v.at.y + 0.04);
        tLook.copy(v.at);
      } else if (leanFrom) {
        tPos.copy(leanFrom.p);
        tLook.copy(leanFrom.t);
        leanFrom = null;
      }
    },
    jumpBack(stop: string) {
      backroom.jump(stop);
    },
    library: () => backroom.library(),
    poke(id: EggId): PokeResult {
      if (id === 'bob') return backroom.pokeBob();
      const obj = eggs.get(id);
      if (id === 'ficus' && obj) wobble(obj, 'sway', 1.2);
      if (id === 'baskets' && obj) wobble(obj, 'hop', 0.6);
      if (id === 'camera' && obj) wobble(obj, 'pan', 1.6);
      if (id === 'spinner' && guideRack?.carousel) spinRack(guideRack.carousel);
      if (id === 'shop-bell') ringBell();
      if (id === 'snacks' && obj) wobble(obj, 'hop', 0.4);
      if (id === 'corner-tv') {
        channel = (channel + 1) % CHANNELS.length;
        osd = 2.2;
        tvStatic = reduce ? 0 : 0.25;
        return { channel: CHANNELS[channel] };
      }
      if (id === 'open-sign') {
        // a stutter; every third poke it gives up for a few seconds
        signPokes++;
        const dies = signPokes % 3 === 0;
        let t = 0;
        anims.push((dt) => {
          t += dt;
          const dark = dies ? t < 4 : t < 0.5 && Math.sin(t * 60) > 0;
          openSign.visible = !dark;
          if (dies ? t >= 4 : t >= 0.5) {
            openSign.visible = true;
            return false;
          }
          return true;
        });
        return { off: dies };
      }
    },
    askFor: (item: StoreItem) => {
      if (backroom.active) leaveBacklog();
      return askFor(item);
    },
    spotlight,
    hit(ndc) {
      if (!backroom.active) return hit(ndc);
      const h = backroom.hit(ndc);
      return h?.kind === 'bob' ? { kind: 'egg', egg: 'bob' } : h;
    },
    look(dx, dy) {
      // finer aim when zoomed in
      const z = zoomNow;
      if (backroom.active) return backroom.look(dx / z, dy / z);
      yawOff += (dx / z) * 0.004; // drag right, look right
      pitchOff = Math.max(-LOOK_DOWN - (viewPitch || 0), Math.min(LOOK_UP - (viewPitch || 0), pitchOff - (dy / z) * 0.003));
    },
    zoom(amount) {
      zoomT = Math.max(1, Math.min(ZOOM_MAX, zoomT * Math.exp(amount)));
    },
    key(code, down) {
      if (down) keys.add(code);
      else keys.delete(code);
    },
    stick(x, y) {
      walk.stick.x = x;
      walk.stick.y = y;
    },
    update(dt, t) {
      // ease the zoom and set the live camera's field of view
      if (Math.abs(zoomT - zoomNow) > 1e-3) {
        zoomNow += (zoomT - zoomNow) * (reduce ? 1 : Math.min(1, dt * 12));
        if (Math.abs(zoomT - zoomNow) <= 1e-3) zoomNow = zoomT;
        camera.fov = 68 / zoomNow;
        camera.updateProjectionMatrix();
        backroom.camera.fov = 70 / zoomNow;
        backroom.camera.updateProjectionMatrix();
      }
      // the stockroom door: swings open a crack when you go through, eases shut behind you
      doorSwing += (doorTarget - doorSwing) * Math.min(1, dt * (doorTarget ? 5 : 2.5));
      doorHinge.rotation.y = doorSwing * 0.9;
      if (backroom.active) {
        backroom.update(dt, t);
        clerk.update(dt, t);
        return;
      }
      if (osd > 0) osd -= dt;
      if (tvStatic > 0) tvStatic -= dt;
      for (let i = anims.length - 1; i >= 0; i--) if (!anims[i](dt)) anims.splice(i, 1);
      screenTicks.forEach((tick) => tick(t));
      // the dying tube: mostly on, then a stutter every few seconds
      if (flicker && !closed && !reduce && (flickerT -= dt) <= 0) {
        const wasOn = flicker.material === trofferOn;
        flicker.material = wasOn ? trofferDim : trofferOn;
        flickerT = wasOn ? 0.04 + Math.random() * 0.1 : Math.random() < 0.6 ? 0.05 + Math.random() * 0.12 : 3 + Math.random() * 6;
      }
      // walking the player to a far game (after a beat to watch SAM point)
      if (ask && ask.kind === 'far' && !ask.done && ask.path) {
        if (ask.wait !== undefined && ask.wait > 0) {
          ask.wait -= dt;
          tLook.set(SAM_HOME.x, 1.5, SAM_HOME.z);
        } else if (ask.follow) {
          const a = ask.path[ask.seg];
          const b = ask.path[ask.seg + 1];
          ask.u += (dt * 2.2) / Math.max(0.01, a.distanceTo(b));
          if (ask.u >= 1) {
            ask.u = 0;
            ask.seg++;
          }
          if (ask.seg >= ask.path.length - 1) {
            ask.done = true;
            tPos.copy(ask.path[ask.path.length - 1]);
            tLook.copy(featuredPos).setY(featuredPos.y * 0.6 + 0.5);
            settleLook();
            clerk.pointAt(null);
            say([pick(ARRIVE_LINES)]);
          } else {
            const p = a.clone().lerp(b, ask.u);
            tPos.copy(p);
            // look where we're heading until the last leg, then at the box
            if (ask.seg === ask.path.length - 2) tLook.copy(featuredPos).setY(1.2);
            else tLook.set(b.x, 1.3, b.z - 2);
          }
        }
      }
      if (ask && ask.kind === 'near' && ask.wait !== undefined && ask.wait > 0) {
        ask.wait -= dt;
        if (ask.wait <= 0 && ask.follow) {
          tPos.set(2.6, EYE, -4.2);
          tLook.copy(featuredPos).setY(featuredPos.y * 0.6 + 0.5);
          settleLook();
        }
      }
      // walked off (or took over mid-walk and went elsewhere): the lit box and its marker go out. Measured
      // from where you stood once SAM stopped steering, so the near case (pointing from the counter) stays lit
      if (ask && hl.visible) {
        const settled = !ask.follow || (ask.done && !(ask.wait !== undefined && ask.wait > 0) && pos.distanceToSquared(tPos) < 0.04);
        if (settled) {
          const d = Math.hypot(pos.x - featuredPos.x, pos.z - featuredPos.z);
          if (askReach === null) askReach = d;
          else if (d > Math.max(askReach, 1.5) + LEAVE_LIT) dropAsk();
        }
      }
      if (hl.visible) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 6);
        (hl.material as THREE.MeshBasicMaterial).opacity = 0.25 + pulse * 0.35;
        arrow.position.set(featuredPos.x, featuredPos.y + 0.38 + pulse * 0.06, featuredPos.z);
        arrow.rotation.y = t * 3;
      }
      updateGhosts(dt);
      updateTrip(dt);
      if (!closed && !trip) updateWander(dt);
      // turn the short way round
      const dYaw = Math.atan2(Math.sin(samYaw - sam.rotation.y), Math.cos(samYaw - sam.rotation.y));
      sam.rotation.y += dYaw * Math.min(1, dt * (wander ? 8 : 5));
      clerk.update(dt, t);
      updateMiles(dt, t);

      // free walking
      dir.subVectors(tLook, tPos);
      dir.y = 0;
      dir.normalize().applyAxisAngle(up, -yawOff); // match the view's yaw direction
      fwd.copy(dir);
      right.set(-fwd.z, 0, fwd.x);
      const sp = 2.8 * dt;
      const move = walkStep(walk, fwd, right, sp);
      const moved = move.lengthSq() > 0;
      if (moved) {
        if (ask) ask.follow = false;
        tPos.y = EYE;
        const nx = Math.max(-5.5, Math.min(5.5, tPos.x + move.x));
        const nz = Math.max(-(D - 0.6), Math.min(-0.4, tPos.z + move.z));
        const ox = tPos.x;
        const oz = tPos.z;
        // already inside a blocked box (a scripted move put you there): let any step out
        const stuck = blocked(tPos.x, tPos.z);
        if (stuck || !blocked(nx, oz)) tPos.x = nx;
        if (stuck || !blocked(tPos.x, nz)) tPos.z = nz;
        tLook.x += tPos.x - ox;
        tLook.z += tPos.z - oz;
      }
      const k = moved ? 1 : 1 - Math.pow(0.01, dt);
      const [wasX, wasZ] = [pos.x, pos.z];
      pos.lerp(tPos, k);
      updatePlaceSound('floor', dt);
      if (!reduce) lot.update(dt);
      walkedOn(moved ? Math.hypot(pos.x - wasX, pos.z - wasZ) : 0, 'carpet', dt);
      // the security towers: carrying a box across the line between them
      if (alarmT > 0) alarmT -= dt;
      if (carrying && !closed && alarmT <= 0 && Math.abs(pos.x) < 1.05 && (gateZ - GATE_Z) * (pos.z - GATE_Z) < 0) soundAlarm();
      gateZ = pos.z;
      lookAt.lerp(tLook, k);
      camera.position.copy(pos);
      dir.subVectors(tLook, pos);
      const wantYaw = Math.atan2(dir.x, -dir.z);
      const wantPitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
      if (Number.isNaN(viewYaw)) {
        viewYaw = wantYaw;
        viewPitch = wantPitch;
      }
      viewYaw += Math.atan2(Math.sin(wantYaw - viewYaw), Math.cos(wantYaw - viewYaw)) * k;
      viewPitch += (wantPitch - viewPitch) * k;
      const yaw = viewYaw + yawOff;
      const pitch = viewPitch + pitchOff;
      camera.lookAt(pos.x + Math.sin(yaw) * Math.cos(pitch), pos.y + Math.sin(pitch), pos.z - Math.cos(yaw) * Math.cos(pitch));
      shelfArt.update(camera.position, t * 1000);
    },
    dispose() {
      lot.dispose();
      trailer.dispose();
      tape.dispose();
      window.clearInterval(skyClock);
      stopPlaceSound();
      shelfArt.dispose();
      guideRack?.dispose();
      receiptPaperTex.dispose();
      backroom.dispose();
      clerk.dispose();
      alive = false;
      disposeScene(scene);
    },
  };
}

/** How much further (m) than where you ended up you can wander from a game SAM walked you to before it stops glowing. */
const LEAVE_LIT = 1.5;

/** Invented posters for empty walls (no real game art). */
function inventedPosters(): THREE.CanvasTexture[] {
  const P: Array<[string, string, string, string, (g: CanvasRenderingContext2D) => void]> = [
    ['DUST|KNIGHT', 'NOW RENTING', '#2b1e4a', '#ffd866', (g) => { px(g, '#c9d1c9', 22, 22, 4, 26); px(g, '#ffd866', 18, 44, 12, 3); px(g, '#8a5a2b', 22, 47, 4, 8); px(g, '#ef5dff', 8, 58, 32, 2); }],
    ['BACKLOG|BLASTER', '8 PLAYER LAN', '#0e2a3a', '#a3f7bf', (g) => { px(g, '#a3f7bf', 20, 30, 8, 14); px(g, '#ef5dff', 14, 40, 20, 4); px(g, '#ffd866', 22, 46, 4, 6); }],
    ['TUTORIAL|ISLAND', 'NEVER FINISHED', '#1d4e5a', '#ffd866', (g) => { px(g, '#e9c46a', 10, 46, 28, 6); px(g, '#8a5a2b', 22, 30, 3, 16); px(g, '#2ed3b7', 14, 26, 20, 5); px(g, '#5ac8fa', 0, 52, 48, 8); }],
    ["SALE|SEASON '97", '90% OFF. 0% PLAYED', '#5a1420', '#f6f3ea', (g) => { px(g, '#ffd866', 14, 26, 20, 16); px(g, '#5a1420', 18, 30, 12, 2); px(g, '#f6f3ea', 22, 44, 4, 8); }],
    ['THE LONG|LOAD', 'PLEASE WAIT', '#22223a', '#9b8cff', (g) => { px(g, '#9b8cff', 16, 24, 16, 3); px(g, '#9b8cff', 16, 50, 16, 3); px(g, '#ffd866', 20, 30, 8, 6); px(g, '#ffd866', 20, 42, 8, 6); }],
    ['INCHWORM|ODYSSEY', 'MEASURE YOUR SHAME', '#173a22', '#a3f7bf', (g) => { ['#5ac8fa', '#ef5dff', '#ff3c38', '#ff9f43', '#2ed3b7', '#ffd866'].forEach((c, i) => px(g, c, 6 + i * 6, 40 - (i === 2 || i === 3 ? 6 : 0), 6, 6)); }],
  ];
  return P.map(([title, sub, bg, fg, draw]) =>
    canvasTexture(48, 68, (g, w, h) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,.25)';
      for (let i = 0; i < h; i += 4) g.fillRect(0, i, w, 1);
      draw(g);
      g.fillStyle = fg;
      g.font = 'bold 7px monospace';
      g.textAlign = 'center';
      title.split('|').forEach((l, i) => g.fillText(l, w / 2, 9 + i * 8));
      g.font = '5px monospace';
      g.fillText(sub, w / 2, h - 4);
    }),
  );
}
