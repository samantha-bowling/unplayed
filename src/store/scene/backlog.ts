import * as THREE from 'three';
import { areaShown, inReach } from './reach';
import { disposeScene, type Stage } from '../engine/pixelRenderer';
import { canvasTexture, coverTexture, px } from '../engine/textures';
import { aisleSignTexture, carpetTexture, laminateTexture, pegboardTexture, repeatOf, wainscotTexture, wallPaintTexture } from '../engine/surfaces';
import { loadCover } from '../engine/shelfArt';
import { CRT_GLASS, loadProp } from '../engine/props';
import { hushed, sfx } from '../engine/sfx';
import type { SoundSpot } from '../engine/roomSound';
import { seeded } from '../lib/picker';
import { dustGrade } from '../lib/dustGrade';
import type { Inventory, StoreItem } from '../data/inventory';
import { addBacklogToys, type Toy } from './backlogToys';
import type { Readable } from '../engine/readable';
import { speak } from '../engine/speech';
import { moodLabel, pedestalPick, sortIntoWhyRooms, topMoodOf, WHY_ROOM_AGE, WHY_ROOMS, yearAisles, type WhyRoomId } from '../lib/backlogRooms';
import { buildLaundryGate } from './rooms/laundryGate';
import { buildYardGate } from './rooms/yardGate';
import { buildStarter } from './rooms/starters';
import { bays, hallTrim } from './longHall';
import { bobGallery } from './bobGallery';
import { roomShade } from './backOfHouse';
import { ticketDispenser } from './ticketDispenser';
import { beadMaze, fishTank, lobbyFloor, lobbyLights, lobbyMoldings, loungeRug, magazines, tankNotice, wallClock } from './lobbyDetail';
import { sunPools, type SunPool } from './sunPools';
import type { Membership } from '../lib/membership';
import { memberPortrait } from './memberPortrait';
import { libraryStatue, STATUE_R } from './libraryStatue';
import { bannerCloth, bannerHardware, bannerTexture, faceBrass, type BannerCloth } from './rotundaBrass';
import { oceanDomeSteps, rotundaCenterSteps, type OceanDome, type RotundaCenter } from './rotundaCenter';
import { playClip, type Place, type Surface } from '../engine/placeSound';
import { buildGreatLibrary, LIBRARY_ANTEROOM_D, type DriveFrame, type GreatLibrary, type StairStep } from './greatLibrary';
import { sheetFor, STAMP_TILE } from './mailroomArt';
import { PARTY, PARTY_HEX, PARTY_PAINT } from './partyArt';
import type { FoundFigure } from './moonSet';
import { beadStrandTex, entryWallTex, MOOD_BAND_Y, MOOD_PIT, MOOD_PIT_FLOOR, SEVENTIES, WALNUT_TILE, walnutSlatsTex } from './moodArt';
import { CAMP, CAMPSITE, STARS_TILE, starsTex } from './campArt';
import { gateLeaf, paintGateFront } from './rooms/campGate';
import { BOX_MINT, buildMailGate } from './rooms/mailGate';
import { parcelDrop } from './rooms/parcelDrop';
import { buildMoodPorch } from './rooms/moodPorch';
import { PLAYER_BASE } from './rooms/moodPlayer';
import { mailCeilTex, mailFloorTex, mailWallTex, poWallTex } from './rooms/mailPaint';
import { glassTex, LAUNDRY_WALL_TILE, laundryCeilTex, laundryFloorTex, laundryWallTex } from './laundryArt';
import { partyFloorTex, partyWallTex, PARTY_WALL_TILE } from './rooms/partyWalls';
import { lostFound } from './rooms/lostFound';
import { buildFortPortal } from './rooms/partyFort';
import { buildPresentPortal } from './rooms/partyPortals';
import { buildCakeFront, forkHandle, sliceTex } from './rooms/partyCake';
import { FOREST_FOOT, FOREST_TILE, forestEntryTex, forestWallTex } from './campForest';
import { FENCE_TILE, fenceTex, GARAGE, gardenFrontTex, SKY_TILE, SKY_ZENITH, skyTex, streetWallTex, STICKERS, YARD, YARD_HEX } from './garageArt';
import type { OwnDoor, RoomKit, RoomWalk, Slot } from './rooms/kit';
import { buildLaundromat } from './rooms/laundromat';
import { buildMailRoom } from './rooms/mailroom';
import { buildMoodRoom } from './rooms/moodRoom';
import { buildBigWeekend } from './rooms/bigWeekend';
import { buildFriendsRoom } from './rooms/friendsRoom';
import { buildUnderTen } from './rooms/underTen';
import { createLightPool } from '../engine/lightPool';
import { finish, runUntil } from '../engine/steps';
import { createArrangeRegistry, type ArrangeRegistry, type FloorBox } from './arrange/registry';
import { parseLayout, type RoomLayout } from './arrange/layout';

/** Sam's layouts for the rooms (arrange mode), committed: rooms/layouts/<roomId>.json. */
const LAYOUTS = import.meta.glob('./rooms/layouts/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;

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
  /** When the player's Steam account was made, once it's known (the party room's cake). */
  steamSince?: () => string | null;
  /** Get things ready to draw (shaders, textures) a little at a time: PixelRenderer.prepare. */
  prepare?: (roots: THREE.Object3D[], scene: THREE.Scene) => Generator<void>;
}

/** [x0, x1, z0, z1] on the floor. */
type Rect = [number, number, number, number];
/** Oriented bounding box on the floor (cx, cz, halfW, halfD, rotY). */
type OBB = FloorBox;

export const BACKLOG_ROOM = { w: 9, d: 11, h: 2.7 };
const ROOM = BACKLOG_ROOM;
export const BACKLOG_LOBBY_D = 6.4;
const LOBBY_W = 8.4;
const VESTIBULE_D = 1.8; // short vestibule behind the Lobby's far wall so Bob's reception office has 1.8m depth!
/** How far a wall stops short of the opening, behind a door's metal frame: ending level with it, its edge glints through. */
const TUCK = 0.03;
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
/** How far out each room's back wall is: the campground goes further than the rest (there's nothing behind it to run into). */
const outOf = (ri: number) => (WHY_ROOMS[ri]?.id === 'big' ? APOTHEM_OUT + CAMPSITE.deeper : APOTHEM_OUT);
const FAR_OUT = APOTHEM_OUT + CAMPSITE.deeper;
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
/** Gilt letters for the Rotunda's marble: each line's words, size and middle. */
const giltSign = (lines: Array<[text: string, size: number, y: number]>, cw: number, ch: number) =>
  canvasTexture(cw, ch, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    lines.forEach(([t, size, y]) => {
      g.font = `bold ${size}px Georgia, serif`;
      g.lineWidth = 6;
      g.strokeStyle = '#5a3c0e';
      g.strokeText(t, w / 2, y, w - 12);
      g.fillStyle = '#e2b04a';
      g.fillText(t, w / 2, y, w - 12);
    });
  });
const CZ = -BACKLOG_LOBBY_D - VESTIBULE_D - APOTHEM_OUT; // -35.4m (South Entry Wedge meets vestibule at z = -8.2!)

/** Where you enter the Backlog: inside the Liminal Lobby, centered on the emergency exit door. */
export const BACKLOG_ENTRY: [number, number] = [0, -0.95];
/** The jump bar's Rotunda stop: just inside its south wall (where the hallway from the Lobby comes in), facing across the pit. */
/** What the floor's made of out here, and which space it is: the Lobby, the long carpeted hall, the Rotunda, the library. */
export const backlogSpace = (z: number): { place: Place; surface: Surface } => {
  if (z > -BACKLOG_LOBBY_D) return { place: 'lobby', surface: 'vinyl' };
  if (z > CZ + APOTHEM_IN) return { place: 'lobby', surface: 'carpet' };
  if (z > CZ - APOTHEM_IN) return { place: 'rotunda', surface: 'marble' };
  const past = CZ - APOTHEM_IN - 0.3 - LIBRARY_ANTEROOM_D;
  return { place: 'library', surface: z > past ? 'marble' : 'wood' };
};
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
  /** Slide the reception window open or shut (`now`: there already, no slide and no sound). */
  setWindow(open: boolean, now?: boolean): void;
  setServing(n: number): void;
  /** A ticket hanging out of the dispenser (there's one to take). */
  setTicket(out: boolean): void;
  /** Your member file on its clipboard at the right end of the ledge (click it to read it again); null takes it away. */
  setPaperwork(read: Readable | null): void;
  /** Set by the backroom: the bell, the ticket, a seat. */
  on?: (e: ReceptionEvent) => void;
}
// 6 Year Room sector center angles (atan2(x, z - CZ)): SW, W, NW (newest->mid), NE, E, SE (mid->oldest)
const YEAR_ANGLES = [-Math.PI / 4, -Math.PI / 2, (-3 * Math.PI) / 4, (3 * Math.PI) / 4, Math.PI / 2, Math.PI / 4];

/**
 * Bob's beat in a room that has a machine (Sam: "he always beats you there"): the loop he walks (world x, z),
 * what he carries, where the machine is, and its run clock so he can react to it.
 */
export interface BobBeat {
  path: Array<[number, number]>;
  prop: THREE.Object3D;
  machine: [number, number];
  run(): number;
  /** Something's up (a marshmallow's on fire): he runs his rounds in a panic till it's over. */
  fuss?(): boolean;
  /** Somewhere he sits down for a while between rounds: where, and which way it faces (as it's arranged now); told as he sits and as he gets up. */
  rest?: { at(): { x: number; z: number; yaw: number }; sat(down: boolean): void };
  /** What he says when you find him: what this room is (Sam: say it somewhere; Bob says it). */
  greet: string[];
}

export interface Moonwalk {
  floor(x: number, z: number): number;
  tread(x: number, z: number, yaw: number): void;
  land(x: number, z: number): void;
  /** The set's own terms (x ahead of you off the stairs, y over its floor, z to the right), turned into the world's, in place. */
  toWorld(p: THREE.Vector3): THREE.Vector3;
  nudgeEarth(): void;
}

export interface BacklogStage extends Stage {
  /** The rooms' things that arrange mode moves (Sam's layouts). */
  arrange: ArrangeRegistry;
  /** Put a room back as its code built it, then a layout on top (arrange mode; a host's newer saves). */
  applyLayout(roomId: string, layout: RoomLayout): Promise<void>;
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
  portal(pos: THREE.Vector3, r?: number): number;
  /** Which year room index (0..N-1) the player is in, or -1 if in Lobby / Entry / Rotunda / Planetarium. */
  roomOf(x: number, z: number): number;
  /** Bob's beat in room `ri`, if that room has one. */
  bobBeat(ri: number): BobBeat | null;
  /** The room whose doors are opening but don't show you anything yet, or -1. */
  openingRoom(): number;
  /** Room `ri`'s front way in: just inside it, just outside in the Rotunda, and out of sight beside the doors; is it open? */
  doorway(ri: number): { inside: [number, number]; outside: [number, number]; aside: [number, number]; open: boolean };
  /** Is a wall of one of the six rooms, or its shut front doors, between two spots? (Furniture doesn't count.) */
  wallBetween(ax: number, az: number, bx: number, bz: number): boolean;
  /** Can `obj`, hit at (px, pz), be clicked by someone at (ax, az)? Nothing in a themed room can from outside it. */
  inReach(ax: number, az: number, px: number, pz: number, obj: THREE.Object3D): boolean;
  /** Which room Bob's in (-1: none), for the things in it he has a word about. */
  setBobRoom(ri: number): void;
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
  /** The things in the rooms that make a sound (engine/roomSound), where they are now. */
  soundSpots: SoundSpot[];
  /** Set by the backroom: the hatch to the planetarium (down) or its stairs (up) was used. */
  onStairs?: (down: boolean) => void;
  /** Down in the planetarium under the Rotunda (or back up). */
  setBelow(below: boolean): void;
  /** Down on the planetarium's moon set (null anywhere else): the ground under you, and the marks you leave on it. */
  moonwalk(): Moonwalk | null;
  /** The constellations found through the viewer: they're hung on the planetarium's wall. */
  setFound(found: FoundFigure[], total: number): void;
  /** Whose library this is, for the portrait over the Lobby's door. */
  setMember(m: Membership | null): void;
  /** Where the stairs put you, in world space, and the floor height there. */
  stairsTo(down: boolean): { x: number; z: number; yaw: number; floor: number };
  /** The Great Unplayed Library past the north door (null when it's off). */
  library: GreatLibrary | null;
  /** A scripted move in progress (the library walking you somewhere): where you are this frame. Moving breaks a walk. */
  drive(dt: number, interrupt: boolean, step: THREE.Vector3): DriveFrame | null;
  /** Off whatever ride you're on, and out of any toy that's holding your view (the jump bar). */
  letGo(): void;
  /** The space bar: true if whatever ride you're on used it. */
  hop(): boolean;
  /** Is the space bar spoken for: you're bouncing on something? */
  bouncing(): boolean;
  /** The view's set for this frame, from room `ri`: whatever you're carrying in there goes with it. */
  carry(camera: THREE.Camera, ri: number, dt: number): void;
  /** Put down whatever's in your hand (a right click). True if there was something. */
  putDown(): boolean;
  /** The library's spiral stairs take your step while you're on one (null: walk as usual). */
  step(x: number, z: number, mx: number, mz: number, r?: number): StairStep | null;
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
  return finish(backlogSteps(opts));
}

/** The same, a step at a time: the back hall gets on with it while you walk to the emergency exit. */
export function* backlogSteps(opts: BacklogOptions): Generator<void, BacklogStage> {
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
    const o: OBB = { cx, cz, hw, hd, cos: Math.cos(ry), sin: Math.sin(ry), bigOnly };
    obbs.push(o);
    return o;
  };
  /** The rooms' things that arrange mode can move (Sam's layouts). */
  const arrange: ArrangeRegistry = createArrangeRegistry({
    addBox: (b) => obbs.push(b),
    removeBox: (b) => {
      const i = obbs.indexOf(b);
      if (i >= 0) obbs.splice(i, 1);
    },
  });
  const exits: THREE.Object3D[] = [];
  const rooms: THREE.Group[] = [];
  const roomEras: Array<'receiving' | 'clearance' | 'archive'> = []; // (these three by room, filled in as each is built)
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
  /** Everything you can click: the stage's own list, so a room built later adds to it like any other. */
  const heroToys: Toy[] = [];
  /** The north door opens on the Great Unplayed Library (its own module; this file only hooks it in). */
  const LIBRARY = opts.library !== false;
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

  yield;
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
    setWindow: (open, now = false) => {
      const want = open ? 1 : 0;
      // only a window that actually moves makes a sound (Sam: it slid shut, silently, as you walked in, and you
      // heard it anyway); `now` puts it there without the slide
      if (now) {
        paneT = want;
        if (paneSlider) paneSlider.position.x = want * PANE_OPEN;
      } else if (want !== paneTarget) sfx.rustle();
      paneTarget = want;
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
    const lWallTex = canvasTexture(64, 64, (g, w, h) => {
      px(g, '#ddd4be', 0, 0, w, h);
      for (let x = 0; x < w; x += 8) px(g, '#d5cbb4', x, 0, 2, h);
      for (let i = 0; i < 90; i++) px(g, '#cbc1aa', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
    });
    lWallTex.wrapS = lWallTex.wrapT = THREE.RepeatWrapping;
    const lPaintM = (len: number, h: number) => lam(0xffffff, { map: repeatOf(lWallTex, len / 0.9, h / 0.9) });
    const lWainsM = (len: number) => lam(0xc8b8a4, { map: repeatOf(baseWains, len / 0.4, 1) });
    const lRailM = lam(0x8e794c);

    // vinyl tile, worn from the front door to the window, the Archives door and the coffee
    lobby.add(
      lobbyFloor([-LOBBY_W / 2, LOBBY_W / 2, -BACKLOG_LOBBY_D, 0], {
        seed: 31,
        border: true,
        paths: [
          [[0, 0], [0.1, -2.6], [0.6, -4.9], [2.1, -5.9]],
          [[0, 0], [-0.3, -1.4], [-0.35, -4.3], [HALL_DOOR_X, -BACKLOG_LOBBY_D]],
          [[-0.2, -0.9], [-2.4, -1.9], [-3.0, -4.3]],
        ],
      }),
    );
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
    lWallSeg(hDoorL - TUCK - -LOBBY_W / 2, (-LOBBY_W / 2 + hDoorL - TUCK) / 2, fz, 0);
    lWallSeg(winX0 - hDoorR - TUCK, (hDoorR + TUCK + winX0) / 2, fz, 0);
    lWallSeg(LOBBY_W / 2 - winX1, (winX1 + LOBBY_W / 2) / 2, fz, 0);
    // Above the hall door & above/below the reception window
    lAdd(planeGeo(hDoorW + 2 * TUCK, ROOM.h - hDoorH - TUCK), lPaintM(hDoorW, ROOM.h - hDoorH), HALL_DOOR_X, (hDoorH + TUCK + ROOM.h) / 2, fz, 0);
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
      lobby.add(lobbyFloor([vxc - vw / 2, vxc + vw / 2, vz1, vz0], { seed: 32, paths: [[[HALL_DOOR_X, vz0], [-1.2, vzc], [0, vz1]]] }));
      const vc = lAdd(planeGeo(vw, VESTIBULE_D), lam(0xffffff, { map: baseCeil }), vxc, ROOM.h, vzc);
      vc.rotation.x = Math.PI / 2;
      // Left & right vestibule walls
      lWallSeg(VESTIBULE_D, vxc - vw / 2, vzc, Math.PI / 2);
      lWallSeg(VESTIBULE_D, vxc + vw / 2, vzc, -Math.PI / 2);
      // Vestibule far wall at z = -8.2 (open at x ∈ [-0.8, +0.8] into the Funneling Entry Wedge!)
      lWallSeg(1.6, -1.6, vz1, 0);
      // The Lobby's far wall seen from the vestibule: its own faces (the Lobby's are one-sided and face the Lobby)
      lWallSeg(hDoorL - TUCK - (vxc - vw / 2), (vxc - vw / 2 + hDoorL - TUCK) / 2, vz0 - 0.012, Math.PI);
      lWallSeg(vxc + vw / 2 - hDoorR - TUCK, (hDoorR + TUCK + vxc + vw / 2) / 2, vz0 - 0.012, Math.PI);
      lAdd(planeGeo(hDoorW + 2 * TUCK, ROOM.h - hDoorH - TUCK), lPaintM(hDoorW, ROOM.h - hDoorH), HALL_DOOR_X, (hDoorH + TUCK + ROOM.h) / 2, vz0 - 0.012, Math.PI);
      lAdd(planeGeo(1.6, ROOM.h - 2.15), lPaintM(1.6, ROOM.h - 2.15), 0, 2.15 + (ROOM.h - 2.15) / 2, vz1, 0);

      // The second door, at the end of the vestibule: the opening narrows to a door and a frame
      const d2W = DOOR_W;
      const d2H = DOOR_H;
      const fillM = lam(0xd6cdb9);
      // (set back behind the metal frame: flush with the opening it flickered through the jambs)
      [-1, 1].forEach((sd) => lAdd(boxGeo(0.8 - d2W / 2 - TUCK, 2.15, 0.1), fillM, sd * (d2W / 2 + TUCK + (0.8 - d2W / 2 - TUCK) / 2), 1.075, vz1));
      lAdd(boxGeo(d2W + 2 * TUCK, 2.15 - d2H - TUCK, 0.1), fillM, 0, d2H + TUCK + (2.15 - d2H - TUCK) / 2, vz1);
      doorFrame(0, vz1, 0, d2W, d2H, 0);
      // the wall round it, papered right up to the frame (the fill above is bare board: cover it on this side)
      const vF = vz1 + 0.056;
      lWallSeg(-d2W / 2 - TUCK - (vxc - vw / 2), (vxc - vw / 2 - d2W / 2 - TUCK) / 2, vF, 0);
      lWallSeg(vxc + vw / 2 - d2W / 2 - TUCK, (d2W / 2 + TUCK + vxc + vw / 2) / 2, vF, 0);
      lAdd(planeGeo(d2W + 2 * TUCK, ROOM.h - d2H - TUCK), lPaintM(d2W, ROOM.h - d2H), 0, (d2H + TUCK + ROOM.h) / 2, vF, 0);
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

    yield;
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
      offWall(dX0 - TUCK - offX0, (offX0 + dX0 - TUCK) / 2, backZ, 0);
      offWall(offX1 - dX1 - TUCK, (dX1 + TUCK + offX1) / 2, backZ, 0);
      lAdd(planeGeo(dX1 - dX0 + 2 * TUCK, OFF_H - dH - TUCK), lPaintM(dX1 - dX0, OFF_H - dH), (dX0 + dX1) / 2, (dH + TUCK + OFF_H) / 2, backZ, 0);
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
      // its frame, like the hall door's: jambs, head, stop bead and casing, so the opening's edges don't show past
      // the door into the dark behind it
      doorFrame((dX0 + dX1) / 2, backZ, 0, dX1 - dX0, dH, 0);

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

      // TAKE A NUMBER: the red dispenser at the end of the ledge, its ticket out when there's one to take
      const { group: disp, ticket } = ticketDispenser('07');
      disp.position.set(winX0 + 0.2, 0.97, fz + 0.14);
      disp.rotation.y = 0.62; // its cheek to the way in, its beak to the window's middle
      lobby.add(disp);
      ticketTongue = ticket;
      const dispHit = new THREE.Mesh(boxGeo(0.2, 0.42, 0.24), new THREE.MeshBasicMaterial({ visible: false }));
      dispHit.position.set(0, 0.21, 0.03);
      disp.add(dispHit);
      heroToys.push({ obj: dispHit, hit: { kind: 'note', label: 'Take a number', lines: [] }, act: () => (playClip('paper', 0.7), reception.on?.({ type: 'ticket' })) });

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

    // Two quiet warm fluorescent ceiling panels, and moldings round the room
    lobby.add(lobbyLights([[0, -2.0], [0, -4.5]], ROOM.h));
    {
      const X = LOBBY_W / 2;
      const F = 0.07; // the door frames' faces
      const trim = { base: false, rail: false };
      lobby.add(
        lobbyMoldings(
          [
            { from: [-X, 0], to: [-X, fz], into: [1, 0] },
            { from: [X, 0], to: [X, fz], into: [-1, 0] },
            { from: [-X, 0], to: [-eDoorW / 2 - F, 0], into: [0, -1] },
            { from: [eDoorW / 2 + F, 0], to: [X, 0], into: [0, -1] },
            { from: [-eDoorW / 2 - F, 0], to: [eDoorW / 2 + F, 0], into: [0, -1], ...trim },
            { from: [-X, fz], to: [hDoorL - F, fz], into: [0, 1] },
            { from: [hDoorL - F, fz], to: [hDoorR + F, fz], into: [0, 1], ...trim },
            { from: [hDoorR + F, fz], to: [winX0 - F, fz], into: [0, 1] },
            { from: [winX0 - F, fz], to: [winX1 + F, fz], into: [0, 1], rail: false },
            { from: [winX1 + F, fz], to: [X, fz], into: [0, 1] },
          ],
          ROOM.h,
          WAINSCOT + 0.025,
        ),
      );
    }

    yield;
    // ---- LEFT WALL (x = -4.2): Madame Poussière (front) | fish tank | Coffee Bar (back) | Hanging CRT TV!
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
      loadProp(`${import.meta.env.BASE_URL}models/props/${file}.glb`, { place: { at: [x, z], height, rotateY, y }, tint: 0xeee8dc }).then((m) => {
        if (!m || !alive) return;
        lobby.add(m);
      });
    };

    // LEFT WALL, from the front door: Madame Poussière, the fish tank (further down), the Coffee Bar
    // Coffee Bar directly underneath the Directory board (x = -3.72, z = -4.35)
    placeLobbyProp('lobbybar', -3.72, -4.35, 0.92, Math.PI / 2, 0, [-4.18, -3.26, -5.22, -3.48]);
    placeLobbyProp('coffeemaker', -3.68, -3.95, 0.36, Math.PI / 2 + 0.12, 0.92);
    placeLobbyProp('mug2', -3.6, -4.45, 0.11, 0.9, 0.92); // white, both: a black one vanished on the dark counter (Sam)
    placeLobbyProp('mug2', -3.7, -4.72, 0.11, -0.5, 0.92);

    yield;
    // ---- easter egg: the coffee bar pours, Bob approves
    {
      const ghost = () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      // the coffee bar: the nearer mug fills, it steams, and Bob is thrilled
      const potHit = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.95), ghost());
      potHit.position.set(-3.66, 0.92 + 0.25, -4.25);
      lobby.add(potHit);
      const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.032, 12), new THREE.MeshLambertMaterial({ color: 0x3a2010 }));
      coffee.rotation.x = -Math.PI / 2;
      // the middle of the cup itself: the model is centered with its handle
      const CUP = [-3.613, -4.433];
      coffee.position.set(CUP[0], 0.92 + 0.02, CUP[1]);
      coffee.visible = false;
      lobby.add(coffee);
      const steamM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const steam = [0, 1, 2].map((i) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.06), steamM);
        m.position.set(CUP[0] + (i - 1) * 0.012, 1.05, CUP[1]);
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
    // Coffee Table surrounded by the 2 benches & 2 additional chairs
    placeLobbyProp('lobbytable', 2.05, -2.45, 0.48, 0, 0, [1.55, 2.55, -2.82, -2.08]);
    placeLobbyProp('lobbychair', 0.88, -2.45, 0.88, Math.PI / 2 - 0.12, 0, [0.48, 1.28, -2.85, -2.05]);
    placeLobbyProp('lobbychair', 2.05, -3.72, 0.88, 0.14, 0, [1.65, 2.45, -4.12, -3.32]);
    // Spinning Magazine Rack & small wastebasket near the seating area
    placeLobbyProp('spinnerrack', 3.52, -4.55, 1.65, -0.3, 0, [3.12, 3.95, -4.95, -4.15]);
    // A full-size trash can in the back-left corner, under the hanging CRT (about counter height)
    placeLobbyProp('smalltrashcan', -3.82, -5.98, 0.85, 0.6, 0, [-4.2, -3.44, -6.4, -5.6]);

    yield;
    // ---- something to do while you wait: a tank of fish named after your games, a bead maze, magazines, a clock
    {
      const put = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0) => {
        o.position.set(x, y, z);
        o.rotation.y = ry;
        lobby.add(o);
        return o;
      };
      put(loungeRug(2.75, 3.1), 2.1, 0.008, -2.3);

      const tank = fishTank();
      // against the left wall (Sam: in the middle of the room it was in the way)
      const TX = -LOBBY_W / 2 + 0.32;
      const TZ = -2.45;
      put(tank.group, TX, 0, TZ);
      const [a, b, c, d] = tank.foot;
      obstacles.push([a + TX, b + TX, c + TZ, d + TZ]);
      // its hood light on the wall and the floor in front
      const tankGlow = new THREE.PointLight(0xa8e8ff, 2.4, 3.6);
      tankGlow.position.set(TX + 0.75, 1.5, TZ);
      lobby.add(tankGlow);
      const notice = put(tankNotice(), -LOBBY_W / 2 + 0.002, 1.93, TZ, Math.PI / 2);
      const noticeLines: string[] = [];
      heroToys.push({
        obj: notice,
        hit: { kind: 'note', label: 'Notice', lines: noticeLines },
        act: () => {
          sfx.knock();
          noticeLines.length = 0;
          noticeLines.push('(intercom) You tapped the sign.', '(intercom) Nobody ever taps the sign.');
        },
      });
      const named = all.filter((i) => !i.played && !i.extra && i.title.length < 26).slice(0, 6);
      let meals = 0;
      heroToys.push({
        obj: tank.group,
        hit: { kind: 'note', label: 'Feed the fish', lines: [] },
        act: () => {
          if (!tank.feed()) return;
          sfx.bubbles();
          const g = named[meals % Math.max(1, named.length)];
          meals++;
          speak(g ? [`That one's named ${g.title}!`, meals % 2 ? "Nobody's ever played with him! I feed him, though!" : 'She does one lap an hour! Very relaxing!'] : ["They're all named Bob!", 'It was easier!'], 'bob');
        },
      });

      const maze = beadMaze();
      put(maze.group, 2.32, 0.48, -2.52, 0.3);
      heroToys.push({
        obj: maze.group,
        hit: { kind: 'note', label: 'Bead maze', lines: [] },
        act: () => {
          if (maze.push()) sfx.beads();
        },
      });

      const mags = put(magazines(), 1.76, 0.482, -2.36, 0.2);
      const magLines: string[] = [];
      let issue = 0;
      heroToys.push({
        obj: mags,
        hit: { kind: 'note', label: 'Magazines', lines: magLines },
        act: () => {
          playClip('paper', 0.6);
          magLines.length = 0;
          magLines.push(['Modern Queue. The cover story is about chairs.', 'Waiting, the winter issue. You put it down. You pick it up again.', 'Carpet. The Loud Issue. This one is on page 12.'][issue++ % 3]);
        },
      });

      const wallTime = wallClock();
      put(wallTime.group, LOBBY_W / 2 - 0.004, 2.12, -4.55, -Math.PI / 2);
      const clockLines: string[] = [];
      heroToys.push({
        obj: wallTime.group,
        hit: { kind: 'note', label: 'Clock', lines: clockLines },
        act: () => {
          if (!opts.reduce) wallTime.hurry();
          sfx.ratchet();
          clockLines.length = 0;
          clockLines.push("(intercom) That's the wait time. All of it.");
        },
      });
      lobbyTicks.push((dt, t) => {
        if (playerZ < -BACKLOG_LOBBY_D - 2) return;
        tank.update(dt, t);
        maze.update(dt);
        wallTime.update(dt);
      });
    }
    // shade under all of it (the furniture's footprints, as you'd bump into them)
    lobby.add(roomShade([-LOBBY_W / 2, LOBBY_W / 2, -BACKLOG_LOBBY_D, 0], obstacles.filter(([, , z0]) => z0 > -BACKLOG_LOBBY_D - 0.05)));
  }

  yield;
  // ============================================================================
  // 2. THE GRAND ROTUNDA (centered at (0, CZ)): marble octagon, 24 m across the flats, 9.5 m walls,
  //    an ocean mosaic dome on top (apex ~22.5 m), grand double doors into each year room, a hole in the
  //    floor with the night sky underneath, an orrery of the library over it and jellyfish in the dome.
  // ============================================================================
  const rotunda = new THREE.Group();
  rotunda.position.set(0, 0, CZ);
  scene.add(rotunda);
  /** One per year room: its grand double door (closed until you open it). */
  const grandDoors: Array<{ yi: number; left?: THREE.Group; right?: THREE.Group | null; t: number; target: number; apply?: (e: number) => void }> = [];
  const grandDoorSound = (open: number) => {
    sfx.whirr();
    window.setTimeout(() => sfx.knock(), open ? 900 : 700);
  };
  /**
   * A room has two sets of doors, the Rotunda's grand ones and its own just behind them, and they only ever move on a
   * click (Sam, 2026-12-23). Going in takes two, so its own door gets seen: the grand ones first, then that. From the
   * inside one click opens both, and one on either shuts both.
   */
  const clickRoomDoors = (ri: number, from: 'grand' | 'own') => {
    if (roomFailed[ri]) return sfx.knock();
    const grand = grandDoors.find((d) => d.yi === ri);
    const own = partitionDoors.find((d) => d.ri === ri);
    const open = (from === 'grand' ? grand?.target : own?.door.target) === 1 ? 0 : 1;
    if (grand && grand.target !== open) {
      grand.target = open;
      grandDoorSound(open);
    }
    if (!open) own?.close();
    else if (from === 'own' || roomOf(playerX, playerZ) === ri) own?.open();
  };
  /** Light shafts falling through the stained glass (their glow breathes a little). */
  const shafts: Array<{ mat: THREE.MeshBasicMaterial; base: number; phase: number }> = [];
  /** Where they land. */
  let pools: ReturnType<typeof sunPools> | null = null;
  /** The moving ocean overhead, and the sky, orrery and jellyfish in the middle. */
  let oceanDome: OceanDome | null = null;
  let center: RotundaCenter | null = null;
  let statue: ReturnType<typeof libraryStatue> | null = null;
  let portrait: ReturnType<typeof memberPortrait> | null = null;
  /** The banners' cloth stirring (null with reduced motion). */
  let stirBanners: ((t: number) => void) | null = null;
  {
    const rAdd = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      rotunda.add(m);
      return m;
    };
    const PALETTE = ['#a3f7bf', '#ef5dff', '#ffd866', '#ff3c38', '#5ac8fa', '#8a5cff', '#ff8a3c', '#2fd0b8'];
    // polished brass: a picture of what a gold ball catches in here (daylight off the dome above, the dark floor below,
    // a hot line where they meet), so it glints as you walk by. It needs no lamps
    const gold = new THREE.MeshMatcapMaterial({
      fog: false,
      matcap: canvasTexture(64, 64, (g, w, h) => {
        const sky = g.createLinearGradient(0, 0, 0, h);
        [
          [0, '#ffdc80'],
          [0.3, '#e2ae44'],
          [0.47, '#dba033'],
          [0.52, '#fff0b8'],
          [0.58, '#bd8226'],
          [0.8, '#80521a'],
          [1, '#94641f'],
        ].forEach(([k, c]) => sky.addColorStop(k as number, c as string));
        g.fillStyle = sky;
        g.fillRect(0, 0, w, h);
        const hot = g.createRadialGradient(22, 16, 0, 22, 16, 15);
        hot.addColorStop(0, 'rgba(255,252,232,1)');
        hot.addColorStop(0.45, 'rgba(255,240,184,0.55)');
        hot.addColorStop(1, 'rgba(255,240,184,0)');
        g.fillStyle = hot;
        g.fillRect(0, 0, w, h);
      }),
    });
    const goldGlow = new THREE.MeshBasicMaterial({ color: 0xffd47a, fog: false });

    // Calacatta marble: warm white with gray and gold veins (pixel scale)
    const marbleTex = canvasTexture(96, 192, (g, w, h) => {
      px(g, '#efe9dd', 0, 0, w, h);
      for (let i = 0; i < 260; i++) px(g, rnd() > 0.5 ? '#e6dfd1' : '#f6f2ea', Math.floor(rnd() * w), Math.floor(rnd() * h), 2, 2);
      // a few faint veins, one pixel wide and broken in places: gray-beige, the odd one a pale gold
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
    // toned down: in here it takes six lamps at once, and at full white its veins and the floor's inlay burn out
    const MARBLE_TONE = 0xcec7c5;
    const marble = (rw: number, rh: number) => lam(MARBLE_TONE, { map: repeatOf(marbleTex, rw / 2.4, rh / 4.8) });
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
    const rFloor = rAdd(floorGeo, lam(MARBLE_TONE, { map: floorTex }), 0, 0.004, 0);
    rFloor.rotation.x = -Math.PI / 2;
    rFloor.rotation.z = Math.PI / 8;

    // where things meet the floor: a soft shadow along the walls, round each column and under the rail. One see-through
    // sheet over the marble (square to the room, so its picture's a plan)
    {
      const RO = R_IN + 0.12;
      const shadeTex = canvasTexture(256, 256, (g, w) => {
        const m = w / (2 * RO);
        const at = (v: number) => (v + RO) * m;
        const side = APOTHEM_IN * Math.tan(Math.PI / 8);
        for (let i = 0; i < 8; i++) {
          g.save();
          g.translate(at(0), at(0));
          g.rotate((i * Math.PI) / 4);
          const wall = g.createLinearGradient(0, (APOTHEM_IN - 1.5) * m, 0, APOTHEM_IN * m);
          wall.addColorStop(0, 'rgba(28,18,34,0)');
          wall.addColorStop(0.6, 'rgba(28,18,34,0.3)');
          wall.addColorStop(1, 'rgba(28,18,34,0.8)');
          g.fillStyle = wall;
          g.fillRect(-side * m, (APOTHEM_IN - 1.5) * m, side * 2 * m, 1.6 * m);
          const k = 1 - 1.3 / R_IN;
          const [cx, cy] = [side * k * m, APOTHEM_IN * k * m];
          const col = g.createRadialGradient(cx, cy, 0.5 * m, cx, cy, 1.35 * m);
          col.addColorStop(0, 'rgba(28,18,34,0.92)');
          col.addColorStop(1, 'rgba(28,18,34,0)');
          g.fillStyle = col;
          g.fillRect(cx - 1.4 * m, cy - 1.4 * m, 2.8 * m, 2.8 * m);
          g.restore();
        }
        g.strokeStyle = 'rgba(28,18,34,0.55)';
        g.lineWidth = 0.22 * m;
        g.beginPath();
        g.arc(at(0), at(0), RAIL_R * m, 0, Math.PI * 2);
        g.stroke();
        // nothing over the hole
        g.globalCompositeOperation = 'destination-out';
        g.beginPath();
        g.arc(at(0), at(0), PIT_R * m, 0, Math.PI * 2);
        g.fill();
      });
      const sheet = new THREE.PlaneGeometry(2 * RO, 2 * RO);
      customGeos.push(sheet);
      const shade = rAdd(sheet, new THREE.MeshBasicMaterial({ map: shadeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0, 0.016, 0);
      shade.rotation.x = -Math.PI / 2;
      shade.raycast = () => undefined;
    }
    // and up under the cornice, where the wall loses the light
    const eaveTex = canvasTexture(4, 32, (g, w, h) => {
      for (let y = 0; y < h; y++) px(g, `rgba(40,26,40,${(0.42 * (1 - y / h) ** 1.8).toFixed(3)})`, 0, y, w, 1);
    });
    const eaveM = new THREE.MeshBasicMaterial({ map: eaveTex, transparent: true, depthWrite: false });

    yield;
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
    const bannerG: BannerCloth = bannerCloth();
    const bannerIron = bannerHardware();
    customGeos.push(bannerG.geo, bannerIron);
    stirBanners = opts.reduce ? null : bannerG.stir;
    const doorSlots: Array<{ group: THREE.Group; left: THREE.Group; right: THREE.Group; standIns: THREE.Mesh[] }> = [];
    const columnSlots: Array<{ face: THREE.Group; x: number; z: number; standIn: THREE.Group }> = [];

    for (let fi = 0; fi < 8; fi++) {
      yield;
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
      const trim = faceBrass({ faceW, spans: railSpans, wallZ: APOTHEM_IN, top: ROT_H, arch: arched ? archTop(0) : undefined });
      customGeos.push(trim);
      fAdd(trim, gold, 0, 0, 0);
      fAdd(planeGeo(faceW, 1.1), eaveM, 0, ROT_H - 1.05, APOTHEM_IN - 0.012, Math.PI).raycast = () => undefined;
      fAdd(boxGeo(faceW + 0.4, 0.25, 1.1), marble(faceW, 0.5), 0, ROT_H + 0.12, APOTHEM_IN - 0.35);

      // a gold architrave round the opening, a keystone, and the plaque over it
      if (small) {
        // an ordinary door gets a slim gold casing (the joke is the size of the wall round it)
        [-1, 1].forEach((sd) => fAdd(boxGeo(0.09, oH + 0.09, 0.08), gold, sd * (oW / 2 + 0.045), (oH + 0.09) / 2, APOTHEM_IN - 0.03));
        fAdd(boxGeo(oW + 0.18, 0.09, 0.08), gold, 0, oH + 0.045, APOTHEM_IN - 0.03);
      } else if (arched) {
        // gold architrave that follows the arch: one piece from the floor up one jamb, round the arch and down the
        // other (Sam: the jambs and the arch didn't meet), with a chamfered edge like a molding and a plinth block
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
      } else if (info.kind !== 'sealed') {
        [-1, 1].forEach((sd) => fAdd(boxGeo(0.28, doorH + 0.3, 0.2), gold, sd * (doorW / 2 + 0.14), (doorH + 0.3) / 2, APOTHEM_IN - 0.05));
        fAdd(boxGeo(doorW + 0.56, 0.32, 0.22), gold, 0, doorH + 0.15, APOTHEM_IN - 0.05);
        const key = fAdd(boxGeo(0.5, 0.6, 0.3), gold, 0, doorH + 0.5, APOTHEM_IN - 0.08);
        key.rotation.z = Math.PI / 4;
      }
      const plqTex = canvasTexture(240, 48, (g, w, h) => {
        px(g, '#16171f', 0, 0, w, h);
        g.fillStyle = info.accent;
        g.font = 'bold 26px monospace';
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
      } else if (info.yi === -2) {
        // the way back to the Lobby: gilt letters on the marble, like the library's across the room, and over them
        // the portrait of whoever's library this is
        const lm = fAdd(planeGeo(3.4, 0.68), new THREE.MeshBasicMaterial({ map: giltSign([['THE LOBBY', 72, 50]], 480, 96), transparent: true, fog: false }), 0, oH + 0.56, APOTHEM_IN - 0.04, Math.PI);
        lm.renderOrder = 1;
        portrait = memberPortrait({ y: oH + 1.08, sealed: all.filter((i) => !i.played).length, reduce: !!opts.reduce });
        const wall = new THREE.Group();
        wall.position.z = APOTHEM_IN;
        wall.rotation.y = Math.PI;
        wall.add(portrait.group);
        faceG.add(wall);
        heroToys.push(portrait.toy);
      } else if (info.kind !== 'exit' && info.yi !== -3) {
        fAdd(planeGeo(2.6, 0.52), new THREE.MeshBasicMaterial({ map: plqTex, fog: false }), 0, oH + 1.2, APOTHEM_IN - 0.06, Math.PI);
      }
      // heraldic banners either side of each room's grand door (Sam asked for them back, without the counts or a
      // numeral): velvet in the room's color, its arms and its name, hung on turned brass (rotundaBrass.ts)
      if (info.kind === 'door' && info.yi >= 0) {
        const banTex = bannerTexture(WHY_ROOMS[info.yi].id, info.label, new THREE.Color(PALETTE[(info.yi * 3) % PALETTE.length]));
        const cloth = new THREE.MeshBasicMaterial({ map: banTex, vertexColors: true, side: THREE.DoubleSide });
        [-1, 1].forEach((sd) => {
          const bTop = archTop(0) + 2.05;
          // centered between the door's gold architrave and the column's shaft as you see them from the middle of the
          // Rotunda (from 3 m out: the column stands 1.2 m proud of the wall, so it reads further out than it is)
          const archEdge = doorW / 2 + 0.28;
          const colEdge = ((vx - 0.86) * (APOTHEM_IN - 3)) / (vz - 3);
          const bx = (sd * (archEdge + colEdge)) / 2;
          fAdd(bannerG.geo, cloth, bx, bTop, APOTHEM_IN - 0.16);
          fAdd(bannerIron, gold, bx, bTop, APOTHEM_IN - 0.16);
        });
      }
      // the library's door: its name in gilt over the arch, like the rooms' banners' gilt
      if (info.kind === 'door' && info.yi === -3) {
        const nameTex = giltSign([['THE GREAT UNPLAYED', 36, 34], ['LIBRARY', 66, 88]], 512, 128);
        const nm = fAdd(planeGeo(4.9, 1.225), new THREE.MeshBasicMaterial({ map: nameTex, transparent: true, fog: false }), 0, archTop(0) + 1.5, APOTHEM_IN - 0.04, Math.PI);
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
            if (info.yi >= 0) return clickRoomDoors(info.yi, 'grand');
            door.target = door.target ? 0 : 1;
            grandDoorSound(door.target);
          },
        });
      }
    }
    yield;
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
        // how deep the right leaf is right at its meeting edge: low down, under the handles (which stand proud
        // of the face and would push the strips out into the air)
        const edgeZ = { min: Infinity, max: -Infinity };
        halves[1].forEach(({ geo }) => {
          const p = geo.getAttribute('position') as THREE.BufferAttribute;
          for (let i = 0; i < p.count; i++)
            if (p.getX(i) < -GRAND_DOOR_HALF + 0.08 && p.getY(i) > 0.25 && p.getY(i) < 0.75) {
              edgeZ.min = Math.min(edgeZ.min, p.getZ(i));
              edgeZ.max = Math.max(edgeZ.max, p.getZ(i));
            }
        });
        if (!Number.isFinite(edgeZ.min)) Object.assign(edgeZ, { min: whole.min.z, max: whole.max.z });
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
          // face (Sam: the full-depth board looked like a thick plank when the door swung open). The strips sit on
          // the leaf's own faces at that edge, not at the model's overall depth (its frame is deeper than the leaf),
          // or they hang off the leaf in mid-air once it swings open (Sam: "lingering pieces")
          [edgeZ.min, edgeZ.max].forEach((fz, k) => {
            const astragal = new THREE.Mesh(boxGeo(0.045, GRAND_DOOR_H * ARCH_PROFILE[9] - 0.1, 0.025), astragalM);
            astragal.position.set(-GRAND_DOOR_HALF + 0.03, (GRAND_DOOR_H * ARCH_PROFILE[9] - 0.1) / 2 + 0.03, fz + (k === 0 ? -0.012 : 0.012));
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

    yield;
    // ---- the dome: a pebble mosaic of moving water, seen from below. A sun at the crown, ripples of light,
    // patches of blue drifting on slow currents; the whole dome cycles shallows -> open sea -> lagoon.
    const domeR = R_IN - 0.1;
    oceanDome = yield* oceanDomeSteps(domeR, 11);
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
    const feet: SunPool[] = [];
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
      feet.push({ x: foot.x, z: foot.z, color: col, phase: i * 1.7 + 0.4 });
    }
    pools = sunPools(feet, !!opts.reduce);
    rotunda.add(pools.mesh);

    yield;
    // ---- the middle: a hole in the floor with the night sky underneath, the orrery over it, jellyfish above
    center = yield* rotundaCenterSteps({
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
      addToy: (t) => heroToys.push(t),
    });
    rotunda.add(center.group);
    heroToys.push(...center.toys);
    center.onStairs = (down) => stageRef.onStairs?.(down);

    // Sam's statue, right of the library's door (north, so your right is +x), midway to the column
    const thinker = libraryStatue({ x: 2.66, z: -(APOTHEM_IN - 0.85), sealed: all.filter((i) => !i.played), gold });
    rotunda.add(thinker.group);
    heroToys.push(thinker.toy);
    addOBB(2.66, CZ - (APOTHEM_IN - 0.85), STATUE_R, STATUE_R, 0);
    statue = thinker;
  }

  yield;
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
    {
      const LH = { w: ENTRY_HALL_W, h: H, zIn: zIn + 0.02, zOut: zOut - 0.06, wainscot: WAINSCOT };
      const at = bays(LH, 6);
      const hung = hallTrim(LH, at);
      // Employee of the Year, back to the first one: a click takes the picture again
      const gallery = bobGallery(LH, at, `${import.meta.env.BASE_URL}textures/bob-portrait.png`, opts.reduce);
      hung.add(gallery.group);
      gallery.pictures.forEach((p) => {
        const lines: string[] = [];
        heroToys.push({
          obj: p.obj,
          hit: { kind: 'note', label: p.label, lines },
          act: () => {
            sfx.photo();
            const { who, lines: said } = p.press();
            lines.length = 0;
            if (who === 'bob') speak(said, 'bob');
            else lines.push(...said);
          },
        });
      });
      lobbyTicks.push((dt) => gallery.update(dt, playerX, playerZ - CZ));
      entryWedge.add(hung);
    }
    // the near end: painted right up to the second door's frame (in front of the vestibule's fill boards)
    [-1, 1].forEach((sd) => wallSeg(ENTRY_HALL_W / 2 - DOOR_W / 2 - TUCK, sd * (DOOR_W / 2 + TUCK + ENTRY_HALL_W / 2) / 2, zOut - 0.056, Math.PI));
    eAdd(planeGeo(DOOR_W + 2 * TUCK, H - DOOR_H - TUCK), paintM(DOOR_W, H - DOOR_H), 0, (DOOR_H + TUCK + H) / 2, zOut - 0.056, Math.PI);
    // and the second door's frame, hallway side
    {
      const jM = lam(0x5d646c);
      const F = 0.065;
      // (tucked 2 cm into the Lobby side's frame, a hair behind its face: edge to edge, light showed through the seam)
      const IN = 0.002;
      [-1, 1].forEach((sd) => eAdd(boxGeo(F, DOOR_H + F, 0.1), jM, sd * (DOOR_W / 2 + IN + F / 2), (DOOR_H + F) / 2, zOut - 0.08));
      eAdd(boxGeo(DOOR_W + F * 2, F, 0.1), jM, 0, DOOR_H + IN + F / 2, zOut - 0.08);
    }
    // the far end: the back of the Rotunda wall, painted like the hall, round an ordinary door
    const dw = DOOR_W;
    const dh = DOOR_H;
    [-1, 1].forEach((sd) => wallSeg(ENTRY_HALL_W / 2 - dw / 2 - TUCK, sd * (dw / 2 + TUCK + ENTRY_HALL_W / 2) / 2, zIn + 0.012, 0));
    eAdd(planeGeo(dw + 2 * TUCK, H - dh - TUCK), paintM(dw, H - dh), 0, (dh + TUCK + H) / 2, zIn + 0.012, 0);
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

  yield;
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

  yield;
  // ============================================================================
  // 4b. THE GREAT UNPLAYED LIBRARY, past the north door: its own module (greatLibrary.ts). Its anteroom
  // runs from the Rotunda wall (outer face, APOTHEM_IN + 0.3) to the library's front wall; the hall goes on north.
  // ============================================================================
  const owned = new Set([...opts.inventory.shelved, ...opts.inventory.stockroom].map((i) => i.appId));
  const library: GreatLibrary | null = LIBRARY
    ? buildGreatLibrary({
        origin: new THREE.Vector3(0, 0, CZ - (APOTHEM_IN + 0.3) - LIBRARY_ANTEROOM_D - 0.75),
        doorOpen: () => grandDoors.find((d) => d.yi === -3)?.t ?? 0,
        doorTop: archTop,
        owned: opts.owns ?? ((id) => owned.has(id)),
        sample: opts.library === 'sample',
        reduce: opts.reduce,
        addToy: (t) => heroToys.push(t), // (it can land before the stage is finished)
      })
    : null;
  if (library) scene.add(library.group);

  yield;
  // ============================================================================
  // 5. SIX WEDGE ROOMS: WHY IT'S WAITING (Sectors 1,2,3 West & 5,6,7 East)
  // Front half (APOTHEM_IN..ZM): the Stacks, five release years to an aisle, in the room's own motif.
  // A themed doorway through a partition at ZM, then the back half: the room itself and its pedestal.
  // Walkways stay clear in every room: the center aisle (|x| < 1.1) and the cross aisle along the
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
  const partitionDoors: Array<{ ri: number; half: number; at: number[]; door: { t: number; target: number }; open: () => void; close: () => void }> = [];
  /** Where you are, for things that react to you (the letterbox flap). Kept up by focus(). */
  let playerX = 0;
  let playerZ = 0;
  /** Per-room animation (the centerpiece machines), run only while the room is in view. */
  const LAMP_DARK = new THREE.Color(0x140c08);
  const roomTicks: Array<{ room: THREE.Object3D; tick: (dt: number, t: number) => void }> = [];
  /** What actually lights the place: the lights below only say how (engine/lightPool). */
  const lights = createLightPool(scene, 14);
  /**
   * Lamp-lit rooms (Sam, the 70s room: lit only by its own lamps). In one, the house lights go down (the ambient,
   * the Rotunda's lamps, the room's ceiling pool, the fog) and its lamps come up; walk out and it reverses. A lamp is
   * a real light at its fitting, its strength `base` times how far the room has come up (and a flicker, for a fire
   * or a screen). They're always in the scene (at nothing when you're elsewhere), so nothing recompiles: the light
   * itself hangs on the scene, not in its room (rooms come and go), and follows `at`, its place in the room.
   */
  /** How far down each one's house lights go (1: right down), and what they and the fog turn to on the way. */
  const lampRooms = new Map<number, { depth: number; dark: THREE.Color; house: THREE.Color; wash?: (t: number, c: THREE.Color) => void }>();
  let lampAt = -1;
  const washC = new THREE.Color();
  const wedgeBase = new THREE.Color(0xfff4e0);
  const lamps: Array<{ ri: number; l: THREE.PointLight; at: THREE.Object3D; base: number; flicker: number; ph: number }> = [];
  const addLamp = (ri: number, l: THREE.PointLight, parent: THREE.Object3D, base: number, flicker: number, ph: number) => {
    const at = new THREE.Object3D();
    at.position.copy(l.position);
    parent.add(at);
    scene.add(l);
    lights.adopt(l);
    lamps.push({ ri, l, at, base, flicker, ph });
  };
  /** Is it drawn (nothing it hangs from is hidden)? */
  const drawn = (o: THREE.Object3D | null) => {
    for (; o; o = o.parent) if (!o.visible) return false;
    return true;
  };
  let lampK = 0;
  let lampTarget = 0;
  const beats: Array<BobBeat | undefined> = [];
  let bobIn = -1; // the room Bob's in
  /** Where the rooms' own sounds come from (engine/roomSound). */
  const soundSpots: SoundSpot[] = [];
  const soundPos = new THREE.Vector3();
  /** A room's own ground (the party room's sunken ball pit, its slide): steps and rides it takes over. */
  const walkers: Array<RoomWalk | undefined> = [];
  const carriers: Array<((camera: THREE.Camera | null, dt: number) => void) | undefined> = [];
  const putDowns: Array<(() => boolean) | undefined> = [];
  /** Each door's opening (width, height), sized like the real thing (Sam): a garage door is wide and low, a club door is one leaf. */
  const DOOR_SIZE: Record<WhyRoomId, [number, number]> = {
    tried: [2.5, 2.6], // laundromat: a round hole into a drum you walk through
    free: [2.6, 2.3], // mail room: a giant letterbox, flap and all
    mood: [1.5, 2.6], // the glass house's front door, hung with a beaded curtain (Sam)
    big: [1.5, 2.3], // a log trailhead gate (Sam)
    friends: [1.6, 2.4], // a slice cut out of a layer cake (Sam)
    bin: [1.4, 2.4], // a picket gate under a rose arbor (Sam picked A)
  };
  /** The 70s room's darkest pieces stand against a bright window: a little warmth of their own keeps them wood and
   * leather, not black cut-outs. */
  const PROP_LIFT: Record<string, number> = { '70s-bar': 0x3a2012, '70s-barstool': 0x34190e, '70s-eameslounger': 0x2e1a12, '70s-eggchair': 0x2c140a, '70s-barcart': 0x2a120a, '70s-sideboard': 0x2a140a, '70s-chanedlier': 0x2a1a08, '70s-orbitchandelier': 0x2a1a08 };
  /** Sam's models for the rooms, loaded once each and cloned (keyed by file and tint). */
  const roomProps = new Map<string, Promise<THREE.Group | null>>();
  const roomProp = (file: string, tint: number) => {
    const key = `${file}:${tint}`;
    if (!roomProps.has(key)) roomProps.set(key, loadProp(`${import.meta.env.BASE_URL}models/props/${file}.glb`, { place: { at: [0, 0], height: 1 }, tint }).then((m) => {
      const lift = PROP_LIFT[file];
      if (m && lift) m.traverse((o) => {
        const mats = (o as THREE.Mesh).material;
        (Array.isArray(mats) ? mats : mats ? [mats] : []).forEach((x) => (x as THREE.MeshLambertMaterial).emissive?.setHex(lift));
      });
      return m;
    }));
    return roomProps.get(key)!;
  };
  const halfAt = (z: number) => z * Math.tan(Math.PI / 8);
  type Motif = {
    wall: number;
    wains: number;
    floor: [string, string];
    floorKind: 'planks' | 'check' | 'confetti' | 'herringbone';
    ceil: number;
    light: number;
    frame: number;
    shelf: number;
    sign: [string, string];
    back: { wall: number; floor: number; ceil: number; floorKind?: 'check' };
    fog: number;
  };
  const MOTIF: Record<WhyRoomId, Motif> = {
    // 2 AM, neon in rainy windows (Sam, 2026-12-22); its paint is in laundryArt.ts
    tried: { wall: 0x2f5a5c, wains: 0xcfd8cc, floor: ['#6f8a86', '#66807d'], floorKind: 'check', ceil: 0x5a6468, light: 0xd8fff4, frame: 0xdfe6e4, shelf: 0xffffff, sign: ['#ffffff', '#2a6a64'], back: { wall: 0x6d5a4a, floor: 0x4a3a30, ceil: 0xd9d0be }, fog: 0x16262e },
    // the softer playhouse (Sam, 2026-12-22): pink, butter and mint on cream; its paint is in rooms/mailPaint.ts
    free: { wall: 0xf4c4d0, wains: 0xf0c850, floor: ['#f6ecd4', '#f0b8c4'], floorKind: 'check', ceil: 0xfaf0e0, light: 0xfff6e4, frame: 0x9fb3bf, shelf: 0xdfe8ee, sign: ['#ffe14d', '#c0392b'], back: { wall: 0x5b6b72, floor: 0x3c4448, ceil: 0xcfd5d8 }, fog: 0xf4d8d8 },
    // a 70s mid-century living room (Sam, 2026-12-09): walnut, burnt orange, mustard, avocado, cream
    mood: { wall: 0x6b3e1e, wains: 0x4a2a14, floor: ['#b07a3e', '#9a6630'], floorKind: 'herringbone', ceil: 0x7a4a2c, light: 0xffc98a, frame: 0xc4561a, shelf: 0x6b3e1e, sign: ['#c4561a', '#fff3dc'], back: { wall: 0xd9a85a, floor: 0xb07a3e, ceil: 0x3a2416 }, fog: 0x8a4a30 },
    // a campground at night under a mountain (Sam, 2026-12-09): stars, pines, firelight
    big: { wall: 0x16203a, wains: 0x17301d, floor: ['#2f4a2e', '#3a5a36'], floorKind: 'planks', ceil: 0x16203a, light: 0xffb04a, frame: 0x7a5a32, shelf: 0x8a6a3a, sign: ['#e8742a', '#fff3d0'], back: { wall: 0x16203a, floor: 0x2f4a2e, ceil: 0x16203a }, fog: 0x16203a },
    // Sam: a kids' birthday party. Sky party stripes, a pink wainscot, a confetti terrazzo floor, a pink ceiling.
    // 2026-12-11 (Sam): a kids' party meets a LAN party, in the four player colors
    friends: { wall: parseInt(PARTY_PAINT.wall.slice(1), 16), wains: PARTY_PAINT.wains, floor: ['#252b45', '#323a5c'], floorKind: 'confetti', ceil: PARTY_PAINT.ceil, light: 0xfff4e6, frame: 0x3b7de0, shelf: 0xffffff, sign: ['#e8453c', '#fff7e6'], back: { wall: parseInt(PARTY_PAINT.wall.slice(1), 16), floor: 0x252b45, ceil: PARTY_PAINT.ceil }, fog: PARTY_PAINT.ceil },
    // a garage sale on a sunny Saturday (Sam, 2026-12-09): sky over a wooden fence, lawn and a driveway, an open garage
    bin: { wall: 0x8fd3ff, wains: 0xb98a52, floor: ['#5fb43f', '#6cc84a'], floorKind: 'planks', ceil: 0x8fd3ff, light: 0xfff4d6, frame: 0xf6f4ee, shelf: 0xffffff, sign: ['#d62828', '#ffffff'], back: { wall: 0x8fd3ff, floor: 0x5fb43f, ceil: 0x8fd3ff }, fog: 0xcfeaff },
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
  /** A trapezoid of the wedge between z0 and z1, with UVs in meters (for repeating textures). */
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
  /** The campground's sky: past the first trees it goes up, high enough for the mountain, all one navy with the painted forest's. */
  const openSky = (add: RoomKit['add'], ceilM: THREE.Material, out: number) => {
    const { from, height } = CAMPSITE.sky;
    const navy = new THREE.MeshBasicMaterial({ color: CAMP.sky });
    const up = height - WEDGE_H;
    if (from > ZM) add(zoneQuad(ZM, from, true), ceilM, 0, WEDGE_H, 0);
    add(zoneQuad(from, out, true), ceilM, 0, height, 0);
    // the walls above the trees, and the step up seen from the back
    add(planeGeo(2 * halfAt(out), up), navy, 0, WEDGE_H + up / 2, out, Math.PI);
    add(planeGeo(2 * halfAt(from), up), navy, 0, WEDGE_H + up / 2, from, 0);
    const [r0, r1] = [from, out].map((z) => z / Math.cos(Math.PI / 8));
    [-1, 1].forEach((sd) => {
      const a = sd * (Math.PI / 8);
      add(planeGeo(r1 - r0, up), navy, (Math.sin(a) * (r0 + r1)) / 2, WEDGE_H + up / 2, (Math.cos(a) * (r0 + r1)) / 2, a - sd * (Math.PI / 2));
    });
  };
  const stacksFloorGeo = zoneQuad(APOTHEM_IN, ZM);
  const stacksCeilGeo = zoneQuad(APOTHEM_IN, ZM, true);
  const backFloorGeo = zoneQuad(ZM, APOTHEM_OUT);
  const backCeilGeo = zoneQuad(ZM, APOTHEM_OUT, true);
  const repeatTex = (t: THREE.CanvasTexture, perMeter: number) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(perMeter, perMeter);
    return t;
  };
  /** Which wood floor the 70s room has (see moodFloorTex). */
  const MOOD_FLOOR: 'herringbone' | 'basket' | 'double' | 'wide' = 'double';
  /**
   * The 70s room's wood floor (Sam, 2026-12-14: "review the parquet"): real planks, each its own tone with a little
   * grain along it and a dark seam round it, mipmapped so it doesn't shimmer far off.
   *  - herringbone: 7 x 35 cm oak planks in a true herringbone (one tile is two plank lengths square)
   *  - basket: 70s mosaic parquet, squares of five slats turned alternately
   *  - double: double basket weave (Sam's pick, 2026-12-14): oak planks laid in pairs, each pair at right angles to
   *    the next, round small walnut squares, so it reads as a weave (a pinwheel: the pairs are 14 x 28 cm, the
   *    squares 14 cm; it repeats on a 70 cm square)
   *  - wide: long walnut boards of random lengths
   */
  const moodFloorTex = (kind: 'herringbone' | 'basket' | 'double' | 'wide') => {
    const OAK = ['#b9834a', '#a8713c', '#c48f56', '#9d6634', '#b37a42', '#aa7840', '#c08a50'];
    const WALNUT = ['#6e4220', '#5f381a', '#7a4a26', '#664020', '#573318', '#74462a'];
    const SEAM = kind === 'wide' ? '#2e1a0c' : '#5a3418';
    let sd = 23;
    const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    let tones = kind === 'wide' ? WALNUT : OAK;
    // one plank: a rectangle (wrapped round the tile), its tone, grain streaks along it, a seam on its top/left edges
    const plank = (g: CanvasRenderingContext2D, T: number, x: number, y: number, w: number, h: number) => {
      const tone = tones[Math.floor(r() * tones.length)];
      const along = w >= h;
      const put = (px0: number, py0: number, pw: number, ph: number, col: string) => {
        g.fillStyle = col;
        for (const dx of [0, -T, T]) for (const dy of [0, -T, T]) g.fillRect(px0 + dx, py0 + dy, pw, ph);
      };
      put(x, y, w, h, tone);
      // grain: a few thin streaks a shade off, running the plank's length
      for (let k = 0; k < 3; k++) {
        const c = new THREE.Color(tone).offsetHSL(0, 0, (r() - 0.5) * 0.06).getStyle();
        if (along) put(x + Math.floor(r() * w * 0.3), y + 1 + Math.floor(r() * (h - 2)), Math.floor(w * (0.4 + r() * 0.5)), 1, c);
        else put(x + 1 + Math.floor(r() * (w - 2)), y + Math.floor(r() * h * 0.3), 1, Math.floor(h * (0.4 + r() * 0.5)), c);
      }
      put(x, y, w, 1, SEAM);
      put(x, y, 1, h, SEAM);
    };
    let T = 0;
    let perMeter = 1;
    const tex = (() => {
      if (kind === 'herringbone') {
        const W = 6;
        const Lp = 30;
        T = 2 * Lp;
        // a plank is 7 cm wide (6 px), so the tile is 70 cm
        perMeter = 1 / (0.07 * (T / W));
        return canvasTexture(T, T, (g) => {
          // a staircase of horizontal and vertical planks, the next one a plank's width along and down; the
          // staircases repeat every two plank lengths
          for (let t = 0; t < T / W; t++) {
            const o = t * W;
            plank(g, T, o, o, Lp, W);
            plank(g, T, o, o + W, W, Lp);
          }
        });
      }
      if (kind === 'double') {
        // in plank widths (W = 7 cm, 5 px): a pinwheel of a square (2 x 2), a pair lying across (4 x 2) and a pair
        // standing up (2 x 4), repeated along (4, 2) and (-2, 4); that comes round on a 10 x 10 square
        const W = 5;
        T = 10 * W;
        perMeter = 1 / (0.07 * 10);
        return canvasTexture(T, T, (g) => {
          const wrapIn = (v: number) => ((v % 10) + 10) % 10;
          // (the five steps of (4, 2) land on every unit the tile holds)
          for (let m = 0; m < 5; m++) {
            const ox = wrapIn(m * 4);
            const oy = wrapIn(m * 2);
            // the pair lying across: two planks, one above the other
            const hx = wrapIn(ox - 2);
            const hy = wrapIn(oy + 2);
            plank(g, T, hx * W, hy * W, 4 * W, W);
            plank(g, T, hx * W, (hy + 1) * W, 4 * W, W);
            // the pair standing up: two planks side by side
            const vx = wrapIn(ox + 2);
            plank(g, T, vx * W, oy * W, W, 4 * W);
            plank(g, T, (vx + 1) * W, oy * W, W, 4 * W);
            // the square, in walnut
            const keep = tones;
            tones = WALNUT;
            plank(g, T, ox * W, oy * W, 2 * W, 2 * W);
            tones = keep;
          }
        });
      }
      if (kind === 'basket') {
        const S = 40;
        const n = 5;
        T = 2 * S;
        perMeter = 1 / 0.6;
        return canvasTexture(T, T, (g) => {
          for (let i = 0; i < 2; i++)
            for (let j = 0; j < 2; j++)
              for (let k = 0; k < n; k++) {
                const w = S / n;
                if ((i + j) % 2) plank(g, T, i * S + k * w, j * S, w, S);
                else plank(g, T, i * S, j * S + k * w, S, w);
              }
        });
      }
      // wide boards: 16 cm, random lengths, each row's joints staggered
      T = 128;
      perMeter = 1 / 1.6;
      return canvasTexture(T, T, (g) => {
        const H = 13;
        for (let row = 0; row * H < T; row++) {
          let x = Math.floor(r() * 40);
          const h = Math.min(H, T - row * H);
          const start = x;
          while (x < start + T) {
            const len = Math.min(40 + Math.floor(r() * 70), start + T - x);
            plank(g, T, x % T, row * H, len, h);
            x += len;
          }
        }
      });
    })();
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    return repeatTex(tex, perMeter);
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
    if (m.floorKind === 'herringbone') return moodFloorTex(MOOD_FLOOR);
    if (m.floorKind === 'confetti') {
      const terrazzo = repeatTex(
        canvasTexture(128, 128, (g, W) => {
          // terrazzo (the party room; Sam, 2026-12-11: dark, with light chips scattered the way real terrazzo is):
          // a dark ground, softly mottled, and chips of every size and shape, mostly pale, a few in the player
          // colors. Chips that cross an edge are drawn on the far side too, so it tiles without a seam.
          px(g, a, 0, 0, W, W);
          let sd = 41;
          const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
          const at = (x: number, y: number, draw: (x: number, y: number) => void) => [-W, 0, W].forEach((dx) => [-W, 0, W].forEach((dy) => draw(x + dx, y + dy)));
          for (let i = 0; i < 26; i++) {
            const x = r() * W;
            const y = r() * W;
            const rad = 6 + r() * 14;
            const squash = 0.5 + r() * 0.5;
            const turn = r() * 3;
            g.fillStyle = b;
            g.globalAlpha = 0.35;
            at(x, y, (cx, cy) => {
              g.beginPath();
              g.ellipse(cx, cy, rad, rad * squash, turn, 0, Math.PI * 2);
              g.fill();
            });
          }
          g.globalAlpha = 1;
          const chipCols = ['#a9a69d', '#b8b3a4', '#9497aa', '#c4beae'];
          for (let i = 0; i < 230; i++) {
            const x = r() * W;
            const y = r() * W;
            // most chips are small; now and then a big one
            const size = r() < 0.07 ? 1.6 + r() * 1.6 : 0.6 + r() * 0.9;
            const sides = 3 + Math.floor(r() * 4);
            const rot = r() * Math.PI * 2;
            const pts = Array.from({ length: sides }, (_, k) => {
              const ang = rot + (k / sides) * Math.PI * 2 + (r() - 0.5) * 0.6;
              const rr = size * (0.6 + r() * 0.6);
              return [Math.cos(ang) * rr, Math.sin(ang) * rr];
            });
            const colored = r() < 0.1;
            g.fillStyle = colored ? PARTY[Math.floor(r() * PARTY.length)] : chipCols[Math.floor(r() * chipCols.length)];
            g.globalAlpha = colored ? 0.55 : 0.8;
            at(x, y, (cx, cy) => {
              if (cx < -8 || cy < -8 || cx > W + 8 || cy > W + 8) return;
              g.beginPath();
              pts.forEach(([px0, py0], k) => (k ? g.lineTo(cx + px0, cy + py0) : g.moveTo(cx + px0, cy + py0)));
              g.closePath();
              g.fill();
            });
          }
          g.globalAlpha = 1;
        }),
        0.4,
      );
      // smoothed when it's far off, so the chips don't sparkle as you walk
      terrazzo.generateMipmaps = true;
      terrazzo.minFilter = THREE.LinearMipmapLinearFilter;
      return terrazzo;
    }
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
  const SECRET_PAIRS: Array<[WhyRoomId, WhyRoomId]> = [
    ['tried', 'free'],
    ['free', 'mood'],
    ['mood', 'big'],
    ['friends', 'bin'],
    ['big', 'friends'],
    ['bin', 'tried'],
  ];
  /**
   * One doorway's secret door, open or shut for both its faces. A doorway that folds across the Rotunda has its two
   * faces in two places (a seam in each room); any other has one seam both faces share.
   */
  type SecretDoor = {
    a: number;
    b: number;
    seams: number[];
    pts: Array<[number, number]>;
    t: number;
    target: number;
    until: number;
    swing: Array<(k: number) => void>;
    /** How near its hole you shrink (2.2 m; more for a door that stands well out from the wall). */
    reach?: number;
    /**
     * A portal (Sam, 2026-12-14): no hole in the wall and no shrinking. Each face's own opening is its static; walk
     * into it while it's open and you come out of the other face's, full size. Face-local meters: u along the wall,
     * w out into the room. A small one's `trig` is as wide as the whole prop, not just its static: you can walk
     * through the prop's sides when you're small, and beside a narrower one you'd stop dead at the wall behind.
     */
    portal?: Array<{ face: THREE.Object3D; trig: [number, number, number, number]; exit: [number, number] }>;
    /** A portal behind a little door: click it and you shrink to fit first (Sam's rule: only at small doors). */
    small?: boolean;
  };
  const secretDoors: SecretDoor[] = [];
  /** The 70s room's fireplace (Sam's model), times life size: 2.25 (Sam, 2026-12-14: it was 3, too big for the room). */
  const FIREPLACE_S = 2.25;
  /** You're this small near an open one. */
  const SMALL = 0.2;
  /** The hole's half-width along the wall, at the ring. */
  const HOLE_HALF = 0.18;
  let clock = 0;
  const secretDoor = (a: number, b: number): SecretDoor | null => {
    const ids = [WHY_ROOMS[a]?.id, WHY_ROOMS[b]?.id];
    if (!SECRET_PAIRS.some(([p, q]) => (ids[0] === p && ids[1] === q) || (ids[0] === q && ids[1] === p))) return null;
    let d = secretDoors.find((sd) => (sd.a === a && sd.b === b) || (sd.a === b && sd.b === a));
    if (!d) {
      // folded: each room's own seam on the fold side (the one at ±π/8 or ±7π/8); otherwise the seam between them
      const foldSeam = (i: number) => [YEAR_ANGLES[i] - Math.PI / 8, YEAR_ANGLES[i] + Math.PI / 8].map(wrapAngle).find((s) => Math.abs(Math.abs(s) - Math.PI / 8) < 0.01 || Math.abs(Math.abs(s) - (7 * Math.PI) / 8) < 0.01)!;
      const seams = isFold(a, b) ? [foldSeam(a), foldSeam(b)] : [wrapAngle(YEAR_ANGLES[a] + wrapAngle(YEAR_ANGLES[b] - YEAR_ANGLES[a]) / 2)];
      d = { a, b, seams, pts: seams.map((s) => [Math.sin(s) * R_RING, CZ + Math.cos(s) * R_RING] as [number, number]), t: 0, target: 0, until: 0, swing: [] };
      secretDoors.push(d);
    }
    return d;
  };
  const openSecret = (d: SecretDoor) => {
    // (the room on the other side has to be there to step out into)
    needRoom(d.a);
    needRoom(d.b);
    if (roomFailed[d.a] || roomFailed[d.b]) return sfx.knock(); // nothing to step out into
    if (d.target === 0) sfx.drawer();
    d.target = 1;
    d.until = clock + 8;
  };
  const REAL_COVERS = 80; // per room: the rest are plain spines, so a huge library stays light

  /** Which rooms are up, and a promise of each. */
  const roomBuilt: boolean[] = [];
  /** A room whose code threw partway: it stays shut, and the rest of the Backlog carries on without it. */
  const roomFailed: boolean[] = [];
  const builtNow: Array<() => void> = [];
  const isBuilt = WHY_ROOMS.map((_, i) => new Promise<void>((done) => (builtNow[i] = done)));
  /** Models that have arrived since, still to be got ready to draw. */
  const landed: THREE.Object3D[] = [];
  /** What there's no hurry for: the planetarium's moon set, once the rooms are up. */
  let late: Generator<void> | null = center?.steps() ?? null;
  let pedestalModel: Promise<THREE.Group | null> | null = null;
  const roomPedestal = () => (pedestalModel ??= loadProp(`${import.meta.env.BASE_URL}models/props/pedestal.glb`, { place: { at: [0, 0], height: 0.94 }, tint: 0xf4f0e8 }));
  /** A room, start to finish: built, then its shaders and textures got ready, so walking in doesn't stop to do it. */
  function* roomSteps(ri: number): Generator<void> {
    try {
      yield* buildWhyRoom(ri);
    } catch (e) {
      console.error(`[backlog] ${WHY_ROOMS[ri].name} couldn't be built; its doors stay shut:`, e);
      roomFailed[ri] = true;
      grandDoors.forEach((d) => d.yi === ri && (d.target = 0));
      return;
    }
    roomBuilt[ri] = true;
    builtNow[ri]();
    yield;
    yield* opts.prepare?.([rooms[ri]], scene) ?? [];
  }
  /** Builds a room; each `yield` is a place it can stop for a frame. */
  const buildWhyRoom = function* (ri: number): Generator<void> {
    const def = WHY_ROOMS[ri];
    const items = whyItems[ri];
    const mood = def.id === 'mood' ? topMoodOf(items) : null;
    const M = MOTIF[def.id];
    const age = WHY_ROOM_AGE[ri];
    const era: 'receiving' | 'clearance' | 'archive' = age < 0.25 ? 'receiving' : age < 0.75 ? 'clearance' : 'archive';
    roomEras[ri] = era;
    const f = maxFade * age * 0.35;
    const ang = YEAR_ANGLES[ri];
    const lightHex = mood ? (MOOD_LIGHT[mood] ?? M.light) : M.light;
    roomLook[ri] = { light: lightHex, fog: M.fog };
    roomGenreColors[ri] = lightHex;

    const room = rooms[ri];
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
      const o = addOBB(wx, wz, hw, hd, ang + ry, bigOnly);
      scope?.boxes.push({ box: o, base: { lx, lz, hw, hd, ry, bigOnly } });
    };
    /** This room's back wall. */
    const OUT = outOf(ri);
    // ---- arrange mode: a thing the room's code names (kit.prop) is built into its own group, with its collision
    // boxes and models, so Sam can move it as one. While one's being built, whatever's added to the room goes in it.
    const arrangeRoom = arrange.roomApi({ ri, roomId: def.id, room, ang, toWorld, model: (file) => roomProp(file, fc(0xeee8dc, f)), z0: SHOP_Z, z1: OUT, height: WEDGE_H, halfAt });
    let scope: { group: THREE.Group; boxes: Parameters<typeof arrangeRoom.register>[3]; loads: Promise<unknown>[] } | null = null;
    let scopeId: [string, string] | null = null;
    const propStart = (id: string, label: string) => {
      if (scope) throw new Error(`arrange: ${id} started inside ${scopeId?.[0]}`);
      const group = new THREE.Group();
      group.name = `arrange:${id}`;
      room.add(group);
      scope = { group, boxes: [], loads: [] };
      scopeId = [id, label];
      const roomAdd = room.add;
      // everything built from here adds to the thing's group (same frame: the group starts unmoved)
      (room as { add: typeof roomAdd }).add = (...o: THREE.Object3D[]) => group.add(...o);
    };
    const propEnd = () => {
      if (!scope || !scopeId) return;
      delete (room as { add?: unknown }).add;
      arrangeRoom.register(scopeId[0], scopeId[1], scope.group, scope.boxes, scope.loads);
      scope = null;
      scopeId = null;
    };
    const prop = <T,>(id: string, label: string, build: () => T): T => {
      if (scope) return build(); // one inside another: part of the outer one
      propStart(id, label);
      try {
        return build();
      } finally {
        propEnd();
      }
    };
    const L = (hex: number, extra: THREE.MeshLambertMaterialParameters = {}) => lam(fc(hex, f), extra);
    // the mail room's walls are one giant sheet of stamps (Sam: mural B); the room's blue shows through the perforations
    const stampSheet = def.id === 'free' ? mailWallTex() : null;
    /** The room's wall paint for a w x h patch: plain, or the stamp sheet sized to it. */
    const stripes = def.id === 'friends' ? partyWallTex() : def.id === 'tried' ? laundryWallTex() : null;
    // the mood room's walls are walnut slat paneling
    const walnut = def.id === 'mood' ? walnutSlatsTex() : null;
    // the garage sale's walls are sky (a fence runs along their foot, built with the room)
    const sky = def.id === 'bin' ? skyTex() : null;
    // the campground's walls: night sky down to a line of pines
    const forest = def.id === 'big' ? forestWallTex() : null;
    /** The campground's painted forest: each stretch of wall starts somewhere else along it, so no two match. */
    let forestAt = 0.13;
    /** The campground's wainscot: the foot of the painted forest, unlit like the forest above it. */
    const wainsM = forest ? new THREE.MeshBasicMaterial({ color: FOREST_FOOT }) : null;
    const wainsOf = (hex: number) => (wainsM && hex === M.wains ? wainsM : L(hex));
    /**
     * The room's wall paint for a w x h patch whose foot is y0 up. `along`: how far along its wall the patch's left
     * edge is (meters), so the paint carries straight on across neighboring patches and the side doors' faces
     * without a seam; without it a patch starts the paint afresh (the campground's forest somewhere new each time).
     */
    const wallPaint = (w: number, h: number, y0 = WAINSCOT, along?: number) => {
      const sheet = stampSheet ?? stripes ?? walnut ?? sky ?? forest;
      if (!sheet) return L(M.wall);
      const tile = stampSheet ? STAMP_TILE : stripes ? (def.id === 'tried' ? LAUNDRY_WALL_TILE : PARTY_WALL_TILE) : walnut ? WALNUT_TILE : sky ? SKY_TILE : FOREST_TILE;
      const t = sheetFor(sheet, w, h, tile);
      // (the sky and the 70s room's paneling run the whole wall, floor to ceiling; the rest from the wainscot up)
      t.offset.set(along !== undefined ? along / tile[0] : forest ? forestAt : 0, (sky || walnut || stripes ? y0 : y0 - WAINSCOT) / tile[1]);
      if (forest && along === undefined) forestAt = (forestAt + 0.37) % 1;
      return sky || forest ? new THREE.MeshBasicMaterial({ map: t }) : L(0xffffff, { map: t });
    };
    /**
     * A paint made for a w x h plane, put on a shape instead (a door face with its hole cut: its UVs are in meters,
     * x from -faceW/2): per meter, and `along` (meters along the wall) at the face's left edge.
     */
    const onShape = (m: THREE.Material, w: number, h: number, faceW: number, along: number) => {
      const t = (m as THREE.MeshBasicMaterial).map;
      if (t) {
        const rx = t.repeat.x / w;
        t.repeat.set(rx, t.repeat.y / h);
        t.offset.x = (along + faceW / 2) * rx;
      }
      return m;
    };
    const glow = (hex: number) => new THREE.MeshBasicMaterial({ color: fc(hex, f * 0.5), fog: false });
    /**
     * One of Sam's models in place of a code-built stand-in: sized to w x h x d (or to height h,
     * proportions kept, when `uniform`), bottom on y, centered on (x, z) in `parent`. The stand-in parts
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
    ) => {
      // built into a named thing: it arrives in the thing's group, and the thing knows it's still coming
      const into = parent === room && scope ? scope.group : parent;
      arrangeRoom.sized(file, size[1]);
      const loading = roomProp(file, fc(opts.tint ?? 0xeee8dc, f)).then(async (src) => {
        await isBuilt[ri]; // (what's below may use things the room hasn't got to yet)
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
        into.add(wrap);
        standIn.forEach((o) => (o.visible = false));
        opts.onModel?.(wrap);
        landed.push(wrap);
      });
      scope?.loads.push(loading);
      return loading;
    };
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
    /** One game on a shelf: a real cover for a sample, a plain spine in its aisle color for the rest. */
    const shelveGame = (item: StoreItem, parent: THREE.Object3D, x: number, y: number, z: number, ry: number) => {
      if (placed++ % realEvery === 0) gameBox(item, x, y, z, ry, 1, parent);
      else {
        tmpO.position.set(x, y + 0.12, z);
        tmpO.rotation.set(0, ry, 0);
        tmpO.updateMatrix();
        parent.updateWorldMatrix(true, false);
        const m = new THREE.Matrix4().copy(room.matrixWorld).invert().multiply(parent.matrixWorld).multiply(tmpO.matrix);
        spines.push({ m, c: new THREE.Color(fc(aisleColorByGenre.get(item.genre?.trim() ?? '') ?? 0x8a8494, f)) });
      }
    };

    // ---- floors, ceilings, the outer wall
    // (the party room lays its own floor, with a hole for the sunken ball pit)
    // (the garage sale lays its own too: lawn and a driveway; and its ceiling is sky)
    const ownFloor = def.id === 'friends' || def.id === 'mood' || def.id === 'bin' || def.id === 'big';
    const ceilM = sky
      ? new THREE.MeshBasicMaterial({ color: SKY_ZENITH })
      : forest
        ? new THREE.MeshBasicMaterial({ map: (() => {
            const t = starsTex();
            t.repeat.set(1 / STARS_TILE, 1 / STARS_TILE);
            return t;
          })() })
        : def.id === 'tried'
          ? L(0xffffff, { map: laundryCeilTex() })
          : def.id === 'free' ? L(0xffffff, { map: mailCeilTex(), emissive: 0x80746c }) : L(M.ceil);
    const floorM = L(0xffffff, { map: def.id === 'free' ? mailFloorTex() : def.id === 'tried' ? laundryFloorTex() : floorTex(M) });
    if (!ownFloor) add(stacksFloorGeo, floorM, 0, 0, 0);
    add(stacksCeilGeo, ceilM, 0, WEDGE_H, 0);
    // one room front to back (Sam): the Stacks' floor and ceiling run all the way
    if (!ownFloor) add(backFloorGeo, floorM, 0, 0, 0);
    if (!forest) add(backCeilGeo, ceilM, 0, WEDGE_H, 0);
    else openSky(add, ceilM, OUT);
    const outW = 2 * OUT * Math.tan(Math.PI / 8);
    // (the mood room's is glass, with a terrace beyond it: cityView.ts)
    if (def.id !== 'mood') {
      add(planeGeo(outW, WEDGE_H - WAINSCOT), sky || forest || def.id === 'tried' ? wallPaint(outW, WEDGE_H - WAINSCOT) : L(M.wall), 0, WAINSCOT + (WEDGE_H - WAINSCOT) / 2, OUT, Math.PI);
      add(planeGeo(outW, WAINSCOT), walnut || stripes ? wallPaint(outW, WAINSCOT, 0) : wainsOf(M.wains), 0, WAINSCOT / 2, OUT, Math.PI);
    }

    // ---- side walls: Stacks colors up to the partition, the room's beyond; a framed side door on the ring
    const rMid = ZM / Math.cos(Math.PI / 8);
    const drawRadialWall = (sd: -1 | 1) => {
      const a = sd * (Math.PI / 8);
      const ry = a - sd * (Math.PI / 2);
      const d0 = R_RING - RING_DOOR_HALF;
      const d1 = R_RING + RING_DOOR_HALF;
      const at = (r: number) => [Math.sin(a) * r, Math.cos(a) * r] as const;
      /** How far along this wall a patch from rA to rB starts, the way its paint runs (out from the Rotunda on one wall, in on the other). */
      const alongOf = (rA: number, rB: number) => (sd > 0 ? rA : -rB);
      const seg = (rA: number, rB: number, wallHex: number, wainsHex: number | null) => {
        const len = rB - rA;
        const [wx, wz] = at((rA + rB) / 2);
        if (wainsHex === null) add(planeGeo(len, WEDGE_H), L(wallHex), wx, WEDGE_H / 2, wz, ry);
        else if ((walnut || stripes) && wallHex === M.wall) {
          // the 70s room's paneling runs right down to the floor (Sam): no wainscot under it
          add(planeGeo(len, WEDGE_H), wallPaint(len, WEDGE_H, 0, alongOf(rA, rB)), wx, WEDGE_H / 2, wz, ry);
        } else {
          add(planeGeo(len, WEDGE_H - WAINSCOT), wallHex === M.wall ? wallPaint(len, WEDGE_H - WAINSCOT, WAINSCOT, alongOf(rA, rB)) : L(wallHex), wx, WAINSCOT + (WEDGE_H - WAINSCOT) / 2, wz, ry);
          add(planeGeo(len, WAINSCOT), wainsOf(wainsHex), wx, WAINSCOT / 2, wz, ry);
        }
      };
      seg(R_IN, d0, M.wall, M.wains);
      seg(d1, rMid, M.wall, M.wains);
      seg(rMid, OUT / Math.cos(Math.PI / 8), M.wall, M.wains);
      const [mx, mz] = at(R_RING);
      add(planeGeo(d1 - d0, WEDGE_H - 2.15), wallPaint(d1 - d0, WEDGE_H - 2.15, 2.15, alongOf(d0, d1)), mx, 2.15 + (WEDGE_H - 2.15) / 2, mz, ry);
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
      // the room you're walking into, big enough to read from the center aisle; no arrows (it's over the door)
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
        // the face's flat parts reach a little past the doorway each side and over its top, so no edge of it shows
        // against what's behind from an angle (Sam saw the seams); their paint runs on from the wall's
        const E = 0.06;
        const WF = W + 2 * E;
        const u0 = alongOf(d0, d1);
        /** The face's wall paint for its part from y0 up to the top (and a little over). */
        const faceWall = (y0: number) => add(planeGeo(WF, H + E - y0), wallPaint(WF, H + E - y0, y0, u0 - E), 0, y0 + (H + E - y0) / 2, 0, 0, face);
        const face = new THREE.Group();
        face.position.set(mx - Math.cos(a) * sd * 0.035, 0, mz + Math.sin(a) * sd * 0.035);
        face.rotation.y = ry;
        room.add(face);
        const holed = (hole: THREE.Path | null, h = H + E) => {
          const sh = new THREE.Shape();
          sh.moveTo(-WF / 2, 0);
          sh.lineTo(WF / 2, 0);
          sh.lineTo(WF / 2, h);
          sh.lineTo(-WF / 2, h);
          sh.lineTo(-WF / 2, 0);
          if (hole) sh.holes.push(hole);
          return new THREE.ShapeGeometry(sh, 24);
        };
        const swing = (pivot: THREE.Object3D, max: number) => secret.swing.push((k) => (pivot.rotation.y = -k * k * (3 - 2 * k) * max));
        /**
         * Carve one of Sam's models for a secret door, by where each triangle sits on this face (face-local meters):
         * the first part whose test takes it gets it. A part with `into` moves its triangles onto that object (a door
         * on its hinge, a panel that drops away), so her own model is what opens; one without just loses them (a
         * crawl-way). Everything else stays.
         */
        const carve = (m: THREE.Object3D, parts: Array<{ test: (p: THREE.Vector3) => boolean; into?: THREE.Object3D }>) => {
          face.updateMatrixWorld(true);
          const v = new THREE.Vector3();
          const meshes: THREE.Mesh[] = [];
          m.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
          });
          meshes.forEach((mesh) => {
            const geo = mesh.geometry.clone();
            const pos = geo.attributes.position;
            const idx = geo.index ? Array.from(geo.index.array) : Array.from({ length: pos.count }, (_, i) => i);
            const local = Array.from({ length: pos.count }, (_, i) => face.worldToLocal(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)).clone());
            const keep: number[] = [];
            const moved = parts.map(() => [] as number[]);
            for (let t = 0; t < idx.length; t += 3) {
              const c = local[idx[t]].clone().add(local[idx[t + 1]]).add(local[idx[t + 2]]).multiplyScalar(1 / 3);
              const k = parts.findIndex((pt) => pt.test(c));
              (k < 0 ? keep : moved[k]).push(idx[t], idx[t + 1], idx[t + 2]);
            }
            geo.setIndex(keep);
            mesh.geometry = geo;
            parts.forEach((pt, k) => {
              if (!pt.into || !moved[k].length) return;
              const g2 = geo.clone();
              g2.setIndex(moved[k]);
              const piece = new THREE.Mesh(g2, mesh.material);
              pt.into.updateMatrixWorld(true);
              new THREE.Matrix4().copy(pt.into.matrixWorld).invert().multiply(mesh.matrixWorld).decompose(piece.position, piece.quaternion, piece.scale);
              pt.into.add(piece);
            });
          });
        };
        if (def.id === 'tried' && WHY_ROOMS[next].id === 'free') {
          // one more of the room's own washers in the line of machines (Sam: use the existing asset so it
          // blends in), with a washer-dryer stack and a washer either side to close the gap. Every other machine has
          // somebody's wash going round in it; this one has static. A small portal: open its door, shrink, climb in.
          const MW_ = 0.68;
          const MD_ = 0.62;
          const [PY, RX, RY] = [0.417, 0.245, 0.229]; // Sam's washer's own door ring
          faceWall(0);
          const onFace = (u: number, w: number): [number, number] => [face.position.x + u * Math.cos(ry) + w * Math.sin(ry), face.position.z - u * Math.sin(ry) + w * Math.cos(ry)];
          // its own door, hinged on the left, with glass in it and a sock caught in the seal
          const pivot = new THREE.Group();
          pivot.position.set(-RX, PY, MD_ - 0.038);
          face.add(pivot);
          const oval = (k: number, mat: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D) => add(new THREE.CircleGeometry(1, 28), mat, x, y, z, 0, to).scale.set(RX * k, RY * k, 1);
          oval(0.72, new THREE.MeshBasicMaterial({ map: glassTex(), transparent: true, depthWrite: false, fog: false }), RX, 0, 0.012, pivot);
          const sock = box(0.06, 0.15, 0.02, L(0xe89ab8), RX + 0.1, -RY + 0.01, 0.05, 0, pivot);
          sock.rotation.z = 0.5;
          const machine = (u: number, stack: boolean, bigOnly: boolean) => {
            const h = stack ? 1.66 : 0.82;
            const stand = [box(MW_, h, MD_, L(0xf2f0ea), u, h / 2, MD_ / 2, 0, face)];
            dress(stack ? 'washerdryer' : 'commercialwasher', face, [MW_, h, MD_], [u, 0, MD_ / 2], 0, stand, {
              onModel: bigOnly ? (m) => carve(m, [{ test: (q) => q.z > MD_ - 0.04 && Math.hypot(q.x / RX, (q.y - PY) / RY) < 1.03, into: pivot }]) : undefined,
            });
            const [cx, cz] = onFace(u, MD_ / 2);
            block(cx, cz, MW_ / 2, MD_ / 2, ry, bigOnly);
          };
          machine(0, false, true);
          machine(0.74, true, false);
          machine(-0.74, false, false);
          // the seal round the opening, and the static, filling it edge to edge a little way in
          add(new THREE.RingGeometry(0.72, 1, 28), L(0x6a7276), 0, PY, MD_ - 0.036, 0, face).scale.set(RX, RY, 1);
          oval(0.8, makeStatic(), 0, PY, MD_ - 0.1, face);
          swing(pivot, 1.9);
          secret.small = true;
          (secret.portal ??= []).push({ face, trig: [-0.5, 0.5, 0, MD_ + 0.08], exit: [0, MD_ + 0.45] });
          heroToys.push({ obj: pivot, hit: { kind: 'note', label: 'A washer door', lines: [] }, act: () => openSecret(secret) });
        } else if (def.id === 'free' && WHY_ROOMS[next].id === 'tried') {
          // a stretch of P.O. boxes like the back wall's, one big box at the bottom whose door is the way through
          const BW = 0.72;
          const BH = 0.62;
          const hole = new THREE.Path();
          hole.moveTo(-BW / 2, 0.0);
          hole.lineTo(-BW / 2, BH);
          hole.lineTo(BW / 2, BH);
          hole.lineTo(BW / 2, 0.0);
          hole.lineTo(-BW / 2, 0.0);
          add(holed(hole), L(0xc8a040), 0, 0, 0, 0, face);
          const front = L(0xffffff, { map: poWallTex() });
          for (let x = -W / 2 + 0.2; x <= W / 2 - 0.15; x += 0.34)
            for (let y = 0.2; y <= H - 0.15; y += 0.26) {
              if (Math.abs(x) < BW / 2 + 0.15 && y < BH + 0.12) continue;
              box(0.3, 0.22, 0.02, front, x, y, 0.02, 0, face);
            }
          const pivot = new THREE.Group();
          pivot.position.set(-BW / 2, BH / 2, 0.03);
          face.add(pivot);
          box(BW, BH, 0.03, L(0xf0c850), BW / 2, 0, 0, 0, pivot);
          add(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 14), L(0x8a6a2a), BW / 2, 0.1, 0.03, 0, pivot).rotation.set(Math.PI / 2, 0, 0);
          box(0.22, 0.05, 0.01, L(0x5a4428), BW / 2, -0.15, 0.02, 0, pivot);
          // the tell: a letter poking out over the top of the door
          const letter = box(0.26, 0.16, 0.01, L(0xffc0dc), BW / 2 + 0.1, BH / 2 + 0.04, -0.01, 0, pivot);
          letter.rotation.z = 0.15;
          swing(pivot, 1.75);
          // (a small portal, 2026-12-22: the static fills the box)
          add(planeGeo(BW + 0.02, BH), makeStatic(), 0, BH / 2, 0.01, 0, face);
          secret.small = true;
          (secret.portal ??= []).push({ face, trig: [-0.5, 0.5, 0, 0.22], exit: [0, 0.6] });
          heroToys.push({ obj: pivot, hit: { kind: 'note', label: 'A big P.O. box', lines: [] }, act: () => openSecret(secret) });
        } else if (def.id === 'bin') {
          // the garage sale's lawn (Sam picked both, every door different): a doghouse against the fence to the party,
          // and an outgrown plastic playhouse to the laundromat (across the Rotunda). Click it and the inside goes to
          // static; shrink, crawl in, out the other side.
          const toParty = WHY_ROOMS[next].id === 'friends';
          const HW = toParty ? 0.2 : 0.18;
          const HH = toParty ? 0.48 : 0.62;
          // the fence carries on across the doorway, sky above it
          const fenceT = fenceTex();
          add(holed(null, GARAGE.fenceH), onShape(L(0xffffff, { map: sheetFor(fenceT, W, GARAGE.fenceH, FENCE_TILE) }), W, GARAGE.fenceH, W, u0), 0, 0, 0, 0, face);
          faceWall(GARAGE.fenceH);
          const onFace = (u: number, w: number): [number, number] => [face.position.x + u * Math.cos(ry) + w * Math.sin(ry), face.position.z - u * Math.sin(ry) + w * Math.cos(ry)];
          // a house front: walls hw either side, wh tall, a gable up to peak, its door (dw either side, dh tall) cut in it
          const house = (hw: number, wh: number, peak: number, dw: number, dh: number) => {
            const sh = new THREE.Shape();
            sh.moveTo(-hw, 0);
            sh.lineTo(hw, 0);
            sh.lineTo(hw, wh);
            sh.lineTo(0, peak);
            sh.lineTo(-hw, wh);
            sh.closePath();
            const dr = new THREE.Path();
            dr.moveTo(-dw, 0.02);
            dr.lineTo(-dw, dh - dw);
            dr.absarc(0, dh - dw, dw, Math.PI, 0, true);
            dr.lineTo(dw, 0.02);
            dr.lineTo(-dw, 0.02);
            sh.holes.push(dr);
            return new THREE.ShapeGeometry(sh, 12);
          };
          // the static at the hole in the fence; the code-built stand-ins (in `stand`) get a short dark crawl to it,
          // Sam's models have their own insides (Sam: tunnels only where they make sense)
          // (both are portals, small ones, 2026-12-22: the fence behind them is whole, static fills their doorways)
          secret.small = true;
          const stand = new THREE.Group();
          face.add(stand);
          const tunnel = (d: number) => add(new THREE.BoxGeometry(HW * 2 + 0.02, HH + 0.02, d), L(0x2a241c, { side: THREE.BackSide }), 0, HH / 2 + 0.01, d / 2, 0, stand);
          if (toParty) {
            // Sam's doghouse (garage-doghouse), its doorway open, back to the fence. The bit of its back wall over
            // the hole drops away when it opens
            const D = 1.1;
            const wood = L(0xa06a3a, { side: THREE.DoubleSide });
            add(house(0.5, 0.62, 1.0, 0.2, 0.48), wood, 0, 0, D, 0, stand);
            [-1, 1].forEach((sd) => box(0.03, 0.62, D, L(0xa06a3a), sd * 0.5, 0.31, D / 2, 0, stand));
            const slope = Math.hypot(0.5, 0.38) + 0.08;
            [-1, 1].forEach((sd) => {
              const r = box(slope, 0.04, D + 0.14, L(0xd62828), sd * 0.25, 0.81, D / 2, 0, stand);
              r.rotation.z = -sd * Math.atan2(0.38, 0.5);
            });
            box(0.06, 0.06, D + 0.16, L(0xa81c1c), 0, 1.0, D / 2, 0, stand);
            tunnel(D);
            // a canvas flap over the stand-in's door, hinged at the top: it lifts when it opens
            const flap = new THREE.Group();
            flap.position.set(0, 0.48, D + 0.02);
            stand.add(flap);
            box(0.42, 0.46, 0.012, L(0x8a6a4a), 0, -0.23, 0, 0, flap);
            secret.swing.push((k) => (flap.rotation.x = -k * k * (3 - 2 * k) * 1.35));
            dress('garage-doghouse', face, [1.14, 1.0, D], [0, 0, D / 2], 0, [stand], { uniform: true });
            add(planeGeo(0.5, 0.56), makeStatic(), 0, 0.3, D - 0.26, 0, face);
            (secret.portal ??= []).push({ face, trig: [-0.62, 0.62, 0, D - 0.2], exit: [0, D + 0.4] });
            // the water bowl out front, nobody's name on it
            // (a real rim, the water sunk inside it: level with the top the two flickered)
            const bowl = [[0, 0], [0.1, 0], [0.12, 0.07], [0.104, 0.07], [0.098, 0.045], [0, 0.045]].map(([r, y]) => new THREE.Vector2(r, y));
            add(new THREE.LatheGeometry(bowl, 14), L(0x1f6fd1, { flatShading: true }), 0.42, 0, D + 0.3, 0, face);
            add(new THREE.CircleGeometry(0.1, 14).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.8 }), 0.42, 0.057, D + 0.3, 0, face);
            const [cx, cz] = onFace(0, D / 2);
            block(cx, cz, 0.58, D / 2, ry, true);
            heroToys.push({ obj: face, hit: { kind: 'note', label: 'The doghouse', lines: [] }, act: () => openSecret(secret) });
          } else {
            // Sam's playhouse (garage-playhouse): its bottom half-door is lifted off the model and hung on a hinge,
            // so her own door swings open
            const D = 1.19;
            const walls = L(0xfff3b0, { side: THREE.DoubleSide });
            add(house(0.72, 1.2, 1.7, 0.22, 0.62), walls, 0, 0, D, 0, stand);
            [-1, 1].forEach((sd) => {
              box(0.04, 1.2, D, L(0xfff3b0), sd * 0.72, 0.6, D / 2, 0, stand);
              box(0.05, 0.3, 0.3, L(0x9fdcff), sd * 0.73, 0.82, D / 2, 0, stand);
              [-1, 1].forEach((k) => box(0.06, 0.32, 0.1, L(0x7cc6f0), sd * 0.74, 0.82, D / 2 + k * 0.21, 0, stand));
            });
            const slope = Math.hypot(0.72, 0.5) + 0.1;
            [-1, 1].forEach((sd) => {
              const r = box(slope, 0.06, D + 0.18, L(0xff5fa2), sd * 0.36, 1.47, D / 2, 0, stand);
              r.rotation.z = -sd * Math.atan2(0.5, 0.72);
            });
            add(new THREE.CircleGeometry(0.11, 16), L(0x9fdcff), 0, 1.36, D + 0.01, 0, stand);
            tunnel(D);
            // its door, hinged on the left (the stand-in's own until the model's in)
            const pivot = new THREE.Group();
            pivot.position.set(-0.21, 0, D);
            face.add(pivot);
            const dshape = new THREE.Shape();
            dshape.moveTo(0, 0);
            dshape.lineTo(0.42, 0);
            dshape.lineTo(0.42, 0.38);
            dshape.absarc(0.21, 0.38, 0.21, 0, Math.PI, false);
            dshape.closePath();
            const standDoor = [add(new THREE.ShapeGeometry(dshape, 10), L(0x1f6fd1, { side: THREE.DoubleSide }), 0, 0.02, 0.02, 0, pivot), add(new THREE.SphereGeometry(0.02, 6, 4), L(0xffd60a), 0.36, 0.28, 0.04, 0, pivot)];
            // static right across the inside, just behind the front wall and wider than the doorway, so the playhouse's
            // own arch is what cuts it: no edge of it shows (Sam, 2026-12-22: cut to the arch, it floated in there)
            const wide = 1.16;
            const tall = 1.36;
            const glow = planeGeo(wide, tall).clone();
            const uv = glow.attributes.uv;
            for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * wide * 2, uv.getY(i) * tall * 1.7); // as fine as the other doors'
            add(glow, makeStatic(), 0, tall / 2 + 0.02, D - 0.2, 0, face);
            (secret.portal ??= []).push({ face, trig: [-0.78, 0.78, 0, D - 0.2], exit: [0, D + 0.45] });
            dress('garage-playhouse', face, [1.43, 1.7, D], [0, 0, D / 2], 0, [stand, ...standDoor], {
              uniform: true,
              onModel: (m) => carve(m, [{ test: (p) => p.z > D - 0.3 && Math.abs(p.x) < 0.21 && p.y < 0.76 && p.y > 0.045, into: pivot }]),
            });
            swing(pivot, 1.7);
            const [cx, cz] = onFace(0, D / 2);
            block(cx, cz, 0.74, D / 2, ry, true);
            heroToys.push({ obj: pivot, hit: { kind: 'note', label: 'The playhouse', lines: [] }, act: () => openSecret(secret) });
            heroToys.push({ obj: face, hit: { kind: 'note', label: 'The playhouse', lines: [] }, act: () => openSecret(secret) });
          }
        } else if (def.id === 'big' || (def.id === 'friends' && WHY_ROOMS[next].id === 'big')) {
          // the campground's two (Sam: every door different; her models): the outhouse to the 70s room (across the
          // Rotunda), a hollow stump to the party; and the party's side of the stump, a present at the bottom of a stack
          const kind = def.id === 'friends' ? 'present' : WHY_ROOMS[next].id === 'mood' ? 'loo' : 'log';
          const HW = 0.21;
          const HH = 0.5;
          // the outhouse is a portal now (Sam, 2026-12-14): its wall is whole, its own doorway is the static
          // (and so are the stump and the present, 2026-12-22, small ones: static in the hollow, and in the box)
          if (!stripes) add(planeGeo(WF, WAINSCOT), wainsOf(M.wains), 0, WAINSCOT / 2, 0, 0, face);
          faceWall(stripes ? 0 : WAINSCOT);
          const onFace = (u: number, w: number): [number, number] => [face.position.x + u * Math.cos(ry) + w * Math.sin(ry), face.position.z - u * Math.sin(ry) + w * Math.cos(ry)];
          const D = kind === 'loo' ? 1.5 : kind === 'log' ? 0.55 : 0.75;
          let label = '';
          if (kind === 'loo') {
            // Sam's outhouse (adventure-outhouse), its back to the wall and its door already standing open (Sam: it has
            // one). A portal: static fills its doorway, set back inside it (Sam: so the frame and the door stand in
            // front of it). Walk in and you come out of the fireplace in the 70s room
            const OW = 1.27;
            const OH = 2.1;
            const DW = 0.7;
            const DH = 1.7;
            const plank = L(0x76634c);
            const stand = [
              box(0.05, OH, D, plank, -OW / 2, OH / 2, D / 2, 0, face),
              box(0.05, OH, D, plank, OW / 2, OH / 2, D / 2, 0, face),
              box(OW + 0.12, 0.06, D + 0.12, L(0x4a3420), 0, OH, D / 2, 0, face),
              box((OW - DW) / 2, DH, 0.05, plank, -(DW / 2 + (OW - DW) / 4), DH / 2, D, 0, face),
              box((OW - DW) / 2, DH, 0.05, plank, DW / 2 + (OW - DW) / 4, DH / 2, D, 0, face),
              box(OW, OH - DH, 0.05, plank, 0, DH + (OH - DH) / 2, D, 0, face),
              box(OW, OH, 0.05, plank, 0, OH / 2, 0.06, 0, face),
            ];
            dress('adventure-outhouse', face, [OW, OH, D], [0, 0, D / 2], 0, stand, { uniform: true });
            add(planeGeo(DW - 0.06, DH - 0.06), makeStatic(), 0, (DH - 0.06) / 2 + 0.02, D - 0.38, 0, face);
            const [cx, cz] = onFace(0, D / 2);
            block(cx, cz, OW / 2, D / 2, ry);
            (secret.portal ??= []).push({ face, trig: [-0.38, 0.38, 0, D + 0.45], exit: [0, D + 0.75] });
            label = 'The outhouse';
          } else if (kind === 'log') {
            // a tube lying out from the wall: bark with a pale cut end (stands in for Sam's stump till it loads)
            const R = 0.44;
            const tube = add(new THREE.CylinderGeometry(R, R, D, 14, 1, true), L(0x6b4a2a), 0, R - 0.02, D / 2, 0, face);
            tube.rotation.x = Math.PI / 2;
            const inside = add(new THREE.CylinderGeometry(R - 0.03, R - 0.03, D, 14, 1, true), L(0x2a1a10, { side: THREE.BackSide }), 0, R - 0.02, D / 2, 0, face);
            inside.rotation.x = Math.PI / 2;
            const rim = add(new THREE.RingGeometry(R - 0.04, R + 0.01, 14), L(0xc8a46a, { side: THREE.DoubleSide }), 0, R - 0.02, D, 0, face);
            const logParts: THREE.Object3D[] = [tube, inside, rim];
            {
              // moss on top, a shelf fungus
              const moss = add(new THREE.CylinderGeometry(R + 0.02, R + 0.02, D * 0.6, 14, 1, true, -0.7, 1.4), L(0x4a7a3a, { side: THREE.DoubleSide }), 0, R - 0.02, D / 2, 0, face);
              moss.rotation.x = Math.PI / 2;
              const fungus = add(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 10), L(0xd8b070), R - 0.02, R * 0.9, D * 0.4, 0, face);
              fungus.rotation.z = Math.PI / 2;
              logParts.push(moss, fungus);
              label = 'The hollow stump';
            }
            // Sam's hollow stump (adventure-stumpdoor), its mouth out to the room, its back against the wall
            dress('adventure-stumpdoor', face, [1.5, 1.1, D], [0, 0, D / 2], 0, logParts, { tint: 0xffffff });
            // static just in front of the hollow's back, a little bigger than the hollow so its own walls trim it
            add(planeGeo(0.84, 0.54), makeStatic(), 0.03, 0.33, 0.27, 0, face);
            secret.small = true;
            (secret.portal ??= []).push({ face, trig: [-0.55, 0.55, 0, 0.36], exit: [0.03, D + 0.35] });
            const [cx, cz] = onFace(0, D / 2);
            block(cx, cz, R + 0.04, D / 2, ry, true);
          } else {
            // a heap of presents, the big one at the bottom with its paper torn open: small, like the stump's hollow
            const { back, front } = buildPresentPortal({ L, add, box }, face, makeStatic());
            secret.small = true;
            (secret.portal ??= []).push({ face, trig: [-0.76, 0.76, 0, back], exit: [0, front + 0.4] });
            const [cx, cz] = onFace(0, front / 2);
            block(cx, cz, 0.72, front / 2, ry, true);
            label = 'A present';
          }
          heroToys.push({ obj: face, hit: { kind: 'note', label, lines: [] }, act: () => openSecret(secret) });
        } else if (def.id === 'friends') {
          // the party's way to the garage sale's playhouse: a blanket fort (rooms/partyFort.ts)
          faceWall(0);
          const { back, front } = buildFortPortal({ L, add, box }, face, makeStatic());
          const onFace = (u: number, w: number): [number, number] => [face.position.x + u * Math.cos(ry) + w * Math.sin(ry), face.position.z - u * Math.sin(ry) + w * Math.cos(ry)];
          const [cx, cz] = onFace(0, front / 2);
          block(cx, cz, 0.92, front / 2, ry, true);
          secret.small = true;
          (secret.portal ??= []).push({ face, trig: [-0.96, 0.96, 0, back], exit: [0, front + 0.4] });
          heroToys.push({ obj: face, hit: { kind: 'note', label: 'The blanket fort', lines: [] }, act: () => openSecret(secret) });
        } else if (def.id === 'free' || def.id === 'tried') {
          // Sam: every door different. The mail room's other way (to the 70s room) is a parcel drop chute; the
          // laundromat's other way (to the garage sale, across the Rotunda) its lost-and-found bin; the party's way
          // to the garage sale a little inflatable turret like the castle's, with a zip flap at the back of the room.
          const kind = def.id === 'free' ? 'chute' : def.id === 'tried' ? 'lost' : 'turret';
          const HW = 0.21;
          const HH = 0.56;
          const hole = new THREE.Path();
          hole.moveTo(-HW, 0.02);
          hole.lineTo(-HW, HH - HW);
          hole.absarc(0, HH - HW, HW, Math.PI, 0, true);
          hole.lineTo(HW, 0.02);
          hole.lineTo(-HW, 0.02);
          // the room's own wall across the doorway: wainscot to waist height, its paint above
          // (the lost and found is a portal, 2026-12-22, a small one: the wall behind it is whole, static fills its hatch)
          if (!stripes) add(holed(hole, WAINSCOT), wainsOf(M.wains), 0, 0, 0, 0, face);
          faceWall(stripes ? 0 : WAINSCOT);
          const onFace = (u: number, w: number): [number, number] => [face.position.x + u * Math.cos(ry) + w * Math.sin(ry), face.position.z - u * Math.sin(ry) + w * Math.cos(ry)];
          const D = kind === 'turret' ? 0.9 : 0.7;
          // the crawl from its hatch to the hole in the wall, static at the far end
          add(new THREE.BoxGeometry(HW * 2 + 0.02, HH + 0.02, D), L(0x2a241c, { side: THREE.BackSide }), 0, HH / 2 + 0.01, D / 2, 0, face);
          if (kind === 'lost') {
            add(planeGeo(HW * 2 + 0.02, HH + 0.02), makeStatic(), 0, HH / 2 + 0.01, D - 0.16, 0, face);
            secret.small = true;
            (secret.portal ??= []).push({ face, trig: [-0.55, 0.55, 0, D - 0.12], exit: [0, D + 0.45] });
          } else if (kind === 'chute') {
            // (a portal too, 2026-12-22: the wall's whole, and static fills the hatch, set back inside it)
            add(planeGeo(HW * 2 + 0.02, HH + 0.02), makeStatic(), 0, HH / 2 + 0.01, D - 0.1, 0, face);
            secret.small = true;
            (secret.portal ??= []).push({ face, trig: [-0.55, 0.55, 0, D - 0.06], exit: [0, D + 0.45] });
          } else add(new THREE.CircleGeometry(HW, 18), makeStatic(), 0, HH / 2, 0.02, 0, face);
          // the thing itself: a body round the tunnel, open at the front where the hatch is
          const body = (w: number, h: number, mat: THREE.Material) => {
            [-1, 1].forEach((sd) => box((w - HW * 2) / 2, h, D, mat, sd * (HW + (w - HW * 2) / 4), h / 2, D / 2, 0, face));
            box(HW * 2, h - HH, D, mat, 0, HH + (h - HH) / 2, D / 2, 0, face);
          };
          const pivot = new THREE.Group();
          face.add(pivot);
          let label = '';
          if (kind === 'chute') {
            // (rooms/parcelDrop.ts) the entrance's collection box's little sister
            swing(parcelDrop({ L, add, box }, face, [HW, HH], D), 1.8);
            label = 'The parcel drop';
          } else if (kind === 'lost') {
            // (rooms/lostFound.ts) its hatch never quite shuts, so you can see the static behind it
            const bin = lostFound(face, [HW, HH], D);
            secret.swing.push((k) => (bin.pivot.rotation.y = -(bin.rest + k * k * (3 - 2 * k) * (1.9 - bin.rest))));
            bin.pivot.rotation.y = -bin.rest;
            label = 'The lost and found';
          } else {
            // a little inflatable turret, the castle's colors, its flap zipped up at the bottom
            const pink = L(0xff4fa3);
            const yellow = L(0xffd23f);
            body(1.3, 1.3, pink);
            box(1.34, 0.24, D + 0.04, L(0x4fc3ff), 0, 0.12, D / 2, 0, face);
            [-0.6, 0.6].forEach((x) => {
              add(new THREE.CylinderGeometry(0.2, 0.2, 1.7, 12), yellow, x, 0.85, D, 0, face);
              add(new THREE.ConeGeometry(0.24, 0.4, 12), L(0x7ed957), x, 1.9, D, 0, face);
            });
            [-0.3, 0, 0.3].forEach((x, k) => box(0.18, 0.18, D, k === 1 ? yellow : pink, x, 1.39, D / 2, 0, face));
            // the flap: rolls up from the bottom (it's hinged at its top)
            pivot.position.set(0, HH + 0.02, D + 0.02);
            box(HW * 2 + 0.06, HH, 0.03, L(0xff7ac8), 0, -HH / 2, 0, 0, pivot);
            box(0.02, HH - 0.04, 0.035, L(0xf4f4f4), HW, -HH / 2, 0.005, 0, pivot);
            label = 'The bouncy turret';
          }
          if (kind === 'turret') secret.swing.push((k) => (pivot.rotation.x = -k * k * (3 - 2 * k) * 1.5));
          const [cx, cz] = onFace(0, D / 2);
          block(cx, cz, kind === 'turret' ? 0.67 : 0.5, D / 2, ry, true);
          heroToys.push({ obj: face, hit: { kind: 'note', label, lines: [] }, act: () => openSecret(secret) });
        } else if (def.id === 'mood' && WHY_ROOMS[next].id !== 'free') {
          // the other way (across the Rotunda): Sam's orange enamel cone fireplace on the lava-lamp wall, three
          // times life size (Sam: 3x), its flue going up through the ceiling and static where the fire should be.
          // Walk into the fire: it's a portal (Sam, 2026-12-14), out of the outhouse. No fire screen (Sam didn't like it).
          const orange = L(0xc4561a);
          const black = L(0x1b1410);
          // a portal now (Sam, 2026-12-14): the wall behind it is whole; the way through is the fire itself
          faceWall(0);
          // 2.25 times life size (FIREPLACE_S): 5.4 m to the top of its flue, which goes on up through the ceiling;
          // the bowl about 2.1 m across on its legs
          const S = FIREPLACE_S;
          const FZ = 0.48 * S;
          // the code-built fireplace stands in till Sam's (70s-fireplace) loads: a round black plinth, an enamel
          // firebox open at the front, the hood narrowing up to the flue (all at life size, then scaled up)
          const standIn = new THREE.Group();
          standIn.position.set(0, 0, FZ);
          standIn.scale.setScalar(S);
          face.add(standIn);
          const fire = [
            add(new THREE.CylinderGeometry(0.6, 0.6, 0.72, 24, 1, true, Math.PI * 0.22, Math.PI * 1.56), L(0xc4561a, { side: THREE.DoubleSide }), 0, 0.48, 0, 0, standIn),
            add(new THREE.CylinderGeometry(0.6, 0.6, 0.02, 24), black, 0, 0.13, 0, 0, standIn),
            add(new THREE.CylinderGeometry(0.14, 0.62, 1.0, 24), orange, 0, 1.34, 0, 0, standIn),
            add(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 24), black, 0, 0.84, 0, 0, standIn),
            add(new THREE.CylinderGeometry(0.1, 0.1, 1.2, 12), orange, 0, 2.4, 0, 0, standIn),
          ];
          // Sam's fireplace (what you click: it, its stand-in and its static)
          const fp = new THREE.Group();
          face.add(fp);
          dress('70s-fireplace', fp, [1.0 * S, 2.4 * S, 1.0 * S], [0, 0, FZ], 0, fire, { uniform: true });
          // static where the fire should be: a half-moon the shape of the opening, flat on the bowl and arched under
          // the hood, set into the bowl as far as it'll go (Sam: blend in). Walk into it and you're through. (Measured
          // at three times life size: 1.85 m by 1 m, 0.68 m up, 0.62 m in front of the bowl's middle.)
          const moon = new THREE.CircleGeometry(1, 40, 0, Math.PI);
          moon.scale((0.617 * S) / 2, 0.333 * S, 1);
          add(moon, makeStatic(), 0, 0.227 * S, FZ + 0.207 * S, 0, fp);
          // the static's cold flicker, the only light the fireplace gives (the room's lamp-lit)
          {
            const sl = new THREE.PointLight(0xc8d4ff, 0, 4.5, 1.6);
            sl.position.set(0, 0.33 * S, FZ + 0.3 * S);
            addLamp(ri, sl, face, 1.6, 0.6, 3);
          }
          const onFace = (u: number, w: number): [number, number] => [face.position.x + u * Math.cos(ry) + w * Math.sin(ry), face.position.z - u * Math.sin(ry) + w * Math.cos(ry)];
          const [cx, cz] = onFace(0, FZ);
          block(cx, cz, 0.4 * S, 0.4 * S, ry);
          soundAt('fireplace', 0, FZ, face);
          // walk up to its open front and you're in the fire; you come out the front of the outhouse
          (secret.portal ??= []).push({ face, trig: [-0.28 * S, 0.28 * S, 0, FZ + 0.4 * S + 0.45], exit: [0, FZ + 0.4 * S + 1.05] });
          heroToys.push({ obj: fp, hit: { kind: 'note', label: 'The fireplace', lines: [] }, act: () => openSecret(secret) });
        } else if (def.id === 'mood') {
          // more of the record wall, walnut cubes of LPs right across the doorway (Sam: blend in, no tag); the
          // bottom cube in the middle has a little louvred door instead of records, and static behind it
          const CUBE = 0.48;
          const ROWS = 6;
          const DEPTH = 0.42;
          const ZC = 0.24;
          // (a small portal, 2026-12-22: the wall behind is whole, and static fills the cube behind the door)
          faceWall(0);
          add(planeGeo(CUBE - 0.03, CUBE - 0.03), makeStatic(), 0, 0.02 + CUBE / 2, ZC + DEPTH / 2 - 0.08, 0, face);
          secret.small = true;
          (secret.portal ??= []).push({ face, trig: [-0.5, 0.5, 0, ZC + DEPTH / 2 + 0.08], exit: [0, ZC + DEPTH / 2 + 0.45] });
          const wood = L(0x6b3e1e);
          const onFace = (u: number, w: number): [number, number] => [face.position.x + u * Math.cos(ry) + w * Math.sin(ry), face.position.z - u * Math.sin(ry) + w * Math.cos(ry)];
          const SPINE = [0x2a1a10, 0x5a3420, 0xa8460f, 0xe0a526, 0xefe0c2, 0x8a8f2c, 0x3a3a4a, 0x7a2a2a];
          // three full columns of cubes, and a narrow one either side to meet the rest of the wall
          (
            [
              [-0.87, 0.3],
              [-0.48, CUBE],
              [0, CUBE],
              [0.48, CUBE],
              [0.87, 0.3],
            ] as Array<[number, number]>
          ).forEach(([u, cw], ci) => {
            [-1, 1].forEach((sx) => box(0.03, ROWS * CUBE + 0.04, DEPTH, wood, u + (sx * cw) / 2, (ROWS * CUBE) / 2 + 0.02, ZC, 0, face));
            for (let r = 0; r <= ROWS; r++) box(cw, 0.03, DEPTH, wood, u, 0.02 + r * CUBE, ZC, 0, face);
            for (let r = 0; r < ROWS; r++) {
              if (ci === 2 && r === 0) continue;
              let x = u - cw / 2 + 0.03;
              const n = Math.floor((cw - 0.06) / 0.03);
              for (let k = 0; k < n; k++) {
                const wd = 0.012 + ((k * 7 + r * 3 + ci) % 5) * 0.003;
                if (x + wd > u + cw / 2 - 0.03) break;
                const sp = box(wd, 0.36, 0.36, L(SPINE[(ci * 5 + r * 3 + k) % SPINE.length]), x + wd / 2, 0.035 + r * CUBE + 0.19, ZC - 0.02, 0, face);
                if (k === n - 1) sp.rotation.z = -0.12;
                x += wd + 0.004;
              }
            }
            const [cx, cz] = onFace(u, ZC);
            // the middle column you can crawl into when you're small
            block(cx, cz, cw / 2, DEPTH / 2, ry, ci === 2);
          });
          // the little louvred door on the bottom middle cube, hinged on its left
          const pivot = new THREE.Group();
          pivot.position.set(-0.22, 0.04, ZC + DEPTH / 2 + 0.01);
          face.add(pivot);
          box(0.03, 0.43, 0.02, wood, 0.015, 0.215, 0, 0, pivot);
          box(0.03, 0.43, 0.02, wood, 0.425, 0.215, 0, 0, pivot);
          box(0.44, 0.03, 0.02, wood, 0.22, 0.015, 0, 0, pivot);
          box(0.44, 0.03, 0.02, wood, 0.22, 0.415, 0, 0, pivot);
          for (let k = 0; k < 7; k++) {
            const slat = box(0.38, 0.045, 0.012, L(0x8a5a2a), 0.22, 0.06 + k * 0.05, 0, 0, pivot);
            slat.rotation.x = 0.6;
          }
          add(new THREE.SphereGeometry(0.018, 8, 6), L(0xd9a85a), 0.39, 0.22, 0.02, 0, pivot);
          swing(pivot, 1.9);
          heroToys.push({ obj: pivot, hit: { kind: 'note', label: 'A little cupboard', lines: [] }, act: () => openSecret(secret) });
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
        if (!fold) pool(mx - sd * Math.cos(Math.PI / 8) * 0.9, mz + Math.sin(Math.PI / 8) * 0.9, 1.1, def.id === 'big' ? 0x9fb4e8 : roomLight[next], def.id === 'big' ? 0.22 : 0.45);
      }
    };
    yield;
    drawRadialWall(-1);
    yield;
    drawRadialWall(1);
    yield;

    // ---- the Stacks: each room its own floor plan, five release years to a span, newest nearest the door.
    // Every layout keeps the center aisle (|x| < 1.1) and the side-door aisle (r = R_RING ± 0.9) clear.
    const aisles = yearAisles(items);
    const T8 = Math.tan(Math.PI / 8);
    const onRing = (x: number, z: number, pad = 0) => {
      const r = Math.hypot(x, z);
      return r > R_RING - RING_DOOR_HALF - 0.15 - pad && r < R_RING + RING_DOOR_HALF + 0.15 + pad;
    };
    /** Facing straight in from the side wall sd (local +z of a group with this rotation). */
    const inward = (sd: number) => -sd * ((3 * Math.PI) / 8);
    /** Points along side wall sd, `inset` in from it, every `pitch` meters, skipping the side-door aisle. */
    const alongWall = (sd: number, zA: number, zB: number, pitch: number, inset: number) => {
      const out: Array<[number, number]> = [];
      for (let z = zA; z <= zB + 1e-6; z += pitch * Math.cos(Math.PI / 8)) {
        const x = sd * (z * T8 - inset / Math.cos(Math.PI / 8));
        if (!onRing(x, z, 0.35)) out.push([x, z]);
      }
      return out;
    };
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
    // (hoisted: the side doors are built before the room is)
    function soundAt(name: string, x: number, z: number, parent: THREE.Object3D = room) {
      const mark = new THREE.Object3D();
      mark.position.set(x, 0, z);
      parent.add(mark);
      soundSpots.push({ room: def.id, name, at: () => [mark.getWorldPosition(soundPos).x, soundPos.z] });
    }
    const slots: Slot[] = [];
    const overflow: Array<[number, number, number]> = [];
    let labelFn: (s: Slot, text: string) => void = (s, t) => labelOn(s.parent, t, s.x, s.y + 0.32, s.z + 0.1, 0);
    /** A room whose machine hands over the pedestal's game: the pedestal waits empty until `reveal` is called. */
    const pedGate: RoomKit['pedGate'] = { on: false };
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
     * A split-flap board toward the back of the room, where you look as you come in, saying what the room is (Sam loved the mail room's, wanted one in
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
      // centered on the board, like a station's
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

    // each room's scene is built in its own file (scene/rooms/), from the same kit
    const kit: RoomKit = {
      APOTHEM_OUT: OUT,
      DOOR_SIZE,
      L,
      PALETTE_HEX,
      SHOP_Z,
      T8,
      WEDGE_H,
      add,
      aisleColorByGenre,
      alongWall,
      beats,
      block,
      box,
      boxGeo,
      containers,
      coverTint,
      def,
      dress,
      f,
      fc,
      flapBoard,
      gameBox,
      getCoverMat,
      glow,
      group,
      halfAt,
      heroToys,
      addToy: (t: Toy) => heroToys.push(t),
      inward,
      items,
      labelOn,
      mood,
      overflow,
      pedGate,
      planeGeo,
      pool,
      purposeRows,
      ri,
      rnd,
      roman,
      room,
      roomTicks,
      lampLit: ({ depth = 1, dark, house = 0xfff6e8, wash } = {}) => void lampRooms.set(ri, { depth, dark: dark === undefined ? LAMP_DARK : new THREE.Color(dark), house: new THREE.Color(house), wash }),
      lamp: (hex: number, base: number, dist: number, x: number, y: number, z: number, parent?: THREE.Object3D, flicker = 0) => {
        const l = new THREE.PointLight(hex, 0, dist, 1.6);
        l.position.set(x, y, z);
        addLamp(ri, l, parent ?? room, base, flicker, rnd() * 100);
        return l;
      },
      lampLevel: () => lampK,
      you: () => [playerX, playerZ],
      youIn: () => roomOf(playerX, playerZ) === ri,
      wormNear: (x: number, z: number, d: number) => toyBox?.wormNear(x, z, d) ?? false,
      sharedFlagGeo,
      signStyle,
      signTex,
      soundAt,
      spinners,
      tmpO,
      toWorld,
      real: () => placed++ % realEvery === 0,
      floorMat: L(0xffffff, { map: def.id === 'friends' ? partyFloorTex() : floorTex(M) }),
      toLocal: (wx: number, wz: number): [number, number] => [wx * cosA - (wz - CZ) * sinA, wx * sinA + (wz - CZ) * cosA],
      yawToWorld: (yLocal: number) => Math.PI - ang - yLocal,
      walk: (walkers[ri] = {}),
      reduce: !!opts.reduce,
      inHand: (fn, putDown) => {
        carriers[ri] = fn;
        putDowns[ri] = putDown;
      },
      blockedAt: (wx: number, wz: number, r = 0.25) => blocked(wx, wz, r),
      bobHere: () => bobIn === ri,
      steamSince: opts.steamSince ?? (() => null),
      labelFn,
      prop,
      propStart,
      propEnd,
      built: isBuilt[ri],
    };
    const BUILD: Record<WhyRoomId, (kit: RoomKit) => Generator<void>> = { tried: buildLaundromat, free: buildMailRoom, mood: buildMoodRoom, big: buildBigWeekend, friends: buildFriendsRoom, bin: buildUnderTen };
    // (never stopping halfway through a named thing: what lands meanwhile would go in with it)
    for (const _ of BUILD[def.id](kit)) if (!scope) yield _;
    propEnd(); // a room that forgot to close its last one
    yield;
    labelFn = kit.labelFn;
    // Sam's committed layout for the room, on top of what its code built
    const committed = parseLayout(LAYOUTS[`./rooms/layouts/${def.id}.json`]);
    if (committed) void arrange.apply(ri, committed);
    if (containers.length) fillContainers(containers, labelFn, overflow);
    else if (slots.length) fillSlots(slots, labelFn, overflow);
    void signStyle;
    if (!items.length) {
      const pt = signTex(['NOTHING WAITING HERE.', 'NICE.'], '#16171f', '#ffd866', 192, 40, 13);
      add(planeGeo(1.9, 0.4), new THREE.MeshBasicMaterial({ map: pt, fog: false }), 0, 2.2, 15.2, Math.PI);
    }

    yield;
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
      // the mood room hangs its own (globes, a chandelier, an arc lamp), and the laundromat its strip lights
      if (def.id === 'mood' || def.id === 'bin' || def.id === 'big' || def.id === 'tried') return;
      if (def.id === 'friends') box(0.3, 0.06, 0.3, glow(lightHex), x, WEDGE_H - 0.05, z);
      else {
        box(0.42, 0.1, 0.42, glow(lightHex), x, WEDGE_H - 0.55, z);
        box(0.012, 0.5, 0.012, L(0x222222), x, WEDGE_H - 0.25, z);
      }
      pool(x, z, 1.5, lightHex, def.id === 'friends' ? 0.18 : 0.5);
    });
    // ---- the shop front: a wall across the room just inside the grand door, the room's own door in it.
    // Its Rotunda side is the shop's face (in the room's sign color), seen through the open grand door.
    const wHalf = halfAt(SHOP_Z);
    const [OPEN_W, OPEN_H] = DOOR_SIZE[def.id];
    const sideW = wHalf - OPEN_W / 2;
    const shopHex = new THREE.Color(signStyle[0]).getHex();
    const wallM = L(M.wall);
    // the mail room's face is its own blue, so the letter door sits on it plain
    const shopM = L(def.id === 'free' ? M.wall : shopHex);
    // the front wall stays the room's plain paint (the mail room's stamps are on the side walls only, Sam)
    // the party room's front is a cake: where it's cut (the door's sides and head) it's sponge
    const cutM = def.id === 'friends' ? L(0xffe7b0) : def.id === 'mood' ? L(0x3a2214) : def.id === 'bin' ? L(YARD_HEX.white) : def.id === 'big' ? L(0x4a3524) : wallM;
    // (the campground's two faces are painted: nothing of its paint may show round their edges)
    const partFace = def.id === 'big' ? cutM : [cutM, cutM, cutM, cutM, def.id === 'tried' ? wallPaint(sideW, WEDGE_H, 0) : wallM, shopM];
    [-1, 1].forEach((sd) => {
      box(sideW, WEDGE_H, 0.24, partFace, sd * (OPEN_W / 2 + sideW / 2), WEDGE_H / 2, SHOP_Z);
      block(sd * (OPEN_W / 2 + sideW / 2), SHOP_Z, sideW / 2, 0.14);
    });
    box(OPEN_W, WEDGE_H - OPEN_H, 0.24, partFace, 0, OPEN_H + (WEDGE_H - OPEN_H) / 2, SHOP_Z);
    if (def.id === 'friends') {
      // the party room's shop front is the side of a giant layer cake, and its door a slice cut out of it (Sam: the
      // neighbors' doors are presents, so the front is different). Inside, the wall is sponge with sprinkles,
      // frosting dripping over the top.
      const face = new THREE.Shape();
      face.moveTo(-wHalf, 0);
      face.lineTo(-OPEN_W / 2, 0);
      face.lineTo(-OPEN_W / 2, OPEN_H);
      face.lineTo(OPEN_W / 2, OPEN_H);
      face.lineTo(OPEN_W / 2, 0);
      face.lineTo(wHalf, 0);
      face.lineTo(wHalf, WEDGE_H);
      face.lineTo(-wHalf, WEDGE_H);
      face.closePath();
      buildCakeFront({ L, add, box, glow, room, roomTicks, SHOP_Z, WEDGE_H }, new THREE.ShapeGeometry(face, 1), wHalf, OPEN_W, OPEN_H);
    }
    if (def.id === 'mood') {
      // inside, the entry wall (canvas "Inside: the entry wall"): walnut, the side walls' bands running across into
      // the porch's steel frame. Rotunda side: walnut paneling. The door itself is the glass house's front (moodPorch.ts).
      const face = new THREE.Shape();
      const R = OPEN_W / 2;
      face.moveTo(-wHalf, 0);
      face.lineTo(-R, 0);
      face.lineTo(-R, OPEN_H);
      face.lineTo(R, OPEN_H);
      face.lineTo(R, 0);
      face.lineTo(wHalf, 0);
      face.lineTo(wHalf, WEDGE_H);
      face.lineTo(-wHalf, WEDGE_H);
      face.closePath();
      const faceGeo = new THREE.ShapeGeometry(face, 12);
      const inner = entryWallTex(2 * wHalf, WEDGE_H, MOOD_BAND_Y);
      inner.repeat.set(1 / (2 * wHalf), 1 / WEDGE_H);
      inner.offset.set(0.5, 0);
      add(faceGeo, L(0xffffff, { map: inner }), 0, 0, SHOP_Z + 0.125, 0);
      const outer = walnutSlatsTex();
      outer.repeat.set(1 / WALNUT_TILE[0], 1 / WALNUT_TILE[1]);
      add(faceGeo, L(0xffffff, { map: outer }), 0, 0, SHOP_Z - 0.125, Math.PI);
    }
    if (def.id === 'big') {
      // the campground's front (Sam, 2026-12-22): a log gate standing in the misty valley (rooms/campGate.ts). From the
      // Rotunda one picture fills the grand doorway to the top of its arch; from inside, the forest behind the real gate
      const face = new THREE.Shape();
      face.moveTo(-wHalf, 0);
      face.lineTo(-OPEN_W / 2, 0);
      face.lineTo(-OPEN_W / 2, OPEN_H);
      face.lineTo(OPEN_W / 2, OPEN_H);
      face.lineTo(OPEN_W / 2, 0);
      face.lineTo(wHalf, 0);
      face.lineTo(wHalf, WEDGE_H);
      face.lineTo(-wHalf, WEDGE_H);
      face.closePath();
      const faceGeo = new THREE.ShapeGeometry(face, 1);
      const inner = forestEntryTex(2 * wHalf, WEDGE_H, OPEN_W, OPEN_H);
      inner.repeat.set(1 / (2 * wHalf), 1 / WEDGE_H);
      inner.offset.set(0.5, 0);
      add(faceGeo, new THREE.MeshBasicMaterial({ map: inner, transparent: true, alphaTest: 0.5 }), 0, 0, SHOP_Z + 0.125, 0);
      const outer = forestEntryTex(2 * wHalf, WEDGE_H, OPEN_W, OPEN_H, (g, W, H, S) => paintGateFront(g, W, H, S, OPEN_W, OPEN_H), true);
      outer.repeat.set(1 / (2 * wHalf), 1 / WEDGE_H);
      outer.offset.set(0.5, 0);
      add(faceGeo, new THREE.MeshBasicMaterial({ map: outer, transparent: true, alphaTest: 0.5 }), 0, 0, SHOP_Z - 0.125, Math.PI);
    }
    if (def.id === 'bin') {
      // the garage sale's front (Sam picked A): a white picket fence and gate, under an arch of what's for sale
      // (rooms/yardGate.ts). Rotunda side: sky over a hedge. Room side: the street, the houses across the road, a telephone pole with a flyer.
      const face = new THREE.Shape();
      face.moveTo(-wHalf, 0);
      face.lineTo(-OPEN_W / 2, 0);
      face.lineTo(-OPEN_W / 2, OPEN_H);
      face.lineTo(OPEN_W / 2, OPEN_H);
      face.lineTo(OPEN_W / 2, 0);
      face.lineTo(wHalf, 0);
      face.lineTo(wHalf, WEDGE_H);
      face.lineTo(-wHalf, WEDGE_H);
      face.closePath();
      const faceGeo = new THREE.ShapeGeometry(face, 1);
      const inner = streetWallTex(2 * wHalf, WEDGE_H, OPEN_W, OPEN_H);
      inner.repeat.set(1 / (2 * wHalf), 1 / WEDGE_H);
      inner.offset.set(0.5, 0);
      add(faceGeo, new THREE.MeshBasicMaterial({ map: inner, transparent: true, alphaTest: 0.5 }), 0, 0, SHOP_Z + 0.125, 0);
      const outer = gardenFrontTex(2 * wHalf, WEDGE_H);
      outer.repeat.set(1 / (2 * wHalf), 1 / WEDGE_H);
      outer.offset.set(0.5, 0);
      add(faceGeo, new THREE.MeshBasicMaterial({ map: outer }), 0, 0, SHOP_Z - 0.125, Math.PI);
      // real pickets along both faces, either side of the gate, and their rails
      const white = L(YARD_HEX.white);
      const pickets = new THREE.InstancedMesh(boxGeo(0.09, 1.0, 0.03), white, 160);
      const caps = new THREE.InstancedMesh(boxGeo(0.064, 0.064, 0.03), white, 160);
      let n = 0;
      const o = new THREE.Object3D();
      [1].forEach((zs) =>
        [-1, 1].forEach((sd) => {
          const x0 = OPEN_W / 2 + 0.22;
          for (let x = x0; x < wHalf - 0.05 && n < 160; x += 0.17) {
            o.position.set(sd * x, 0.5, SHOP_Z + zs * 0.17);
            o.rotation.set(0, 0, 0);
            o.updateMatrix();
            pickets.setMatrixAt(n, o.matrix);
            o.position.y = 1.0;
            o.rotation.z = Math.PI / 4;
            o.updateMatrix();
            caps.setMatrixAt(n, o.matrix);
            n++;
          }
          [0.3, 0.8].forEach((y) => box(wHalf - OPEN_W / 2 - 0.2, 0.06, 0.03, white, sd * (OPEN_W / 2 + 0.2 + (wHalf - OPEN_W / 2 - 0.2) / 2), y, SHOP_Z + zs * 0.14));
        }),
      );
      pickets.count = caps.count = n;
      room.add(pickets, caps);
      buildYardGate({ L, add, box, group, block, SHOP_Z }, { openW: OPEN_W, openH: OPEN_H, archTop, archHalf: GRAND_DOOR_HALF });
    }
    // and on the room's side, the way back
    const backTex = signTex(['BACK TO THE ROTUNDA'], signStyle[0], signStyle[1], 192, 24, 13);
    // (the others have it on the entrance itself)
    if (def.id === 'mood') buildMoodPorch({ L, add, box, SHOP_Z }, { archTop, archHalf: GRAND_DOOR_HALF, openW: OPEN_W, openH: OPEN_H, back: backTex });
    // the room's own door (Sam: the Rotunda keeps its uniform grand doors): its own way of opening, with its own
    // sound, when you click it (clickRoomDoors)
    const ownDoor = (o: OwnDoor) => {
      const door = { yi: 100 + ri, t: 0, target: 0, apply: o.apply };
      o.apply(0);
      grandDoors.push(door);
      const set = (to: number) => {
        if (door.target === to) return;
        door.target = to;
        o.sound();
      };
      partitionDoors.push({ ri, half: OPEN_W / 2, at: o.at, door, open: () => set(1), close: () => set(0) });
      const hit: Toy['hit'] = { kind: 'note', label: `${def.name}: the door`, lines: [] };
      const act = () => clickRoomDoors(ri, 'own');
      o.hits.forEach((obj) => heroToys.push({ obj, hit, act }));
      // while it's shut the whole way in answers, over a low gate and between the beads too
      const way = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
      o.at.forEach((z) => heroToys.push({ obj: add(planeGeo(OPEN_W, OPEN_H), way, 0, OPEN_H / 2, z), hit, active: () => door.target === 0, act }));
    };
    if (def.id === 'tried') {
      ownDoor(buildLaundryGate({ L, add, box, group, block, dress, halfAt, heroToys, room, roomTicks, SHOP_Z }, { archTop, archHalf: GRAND_DOOR_HALF }));
    } else if (def.id === 'free') {
      // one giant overstuffed collection box (rooms/mailGate.ts)
      const jamb = L(BOX_MINT);
      const T = 0.16;
      box(OPEN_W + 2 * T, T, 0.34, jamb, 0, OPEN_H + T / 2, SHOP_Z);
      box(OPEN_W + 2 * T, 0.06, 0.34, jamb, 0, 0.0, SHOP_Z);
      [-1, 1].forEach((sd) => box(T, OPEN_H + T, 0.34, jamb, sd * (OPEN_W / 2 + T / 2), (OPEN_H + T) / 2, SHOP_Z));
      ownDoor(buildMailGate({ L, add, block, box, dress, group, heroToys, room, roomTicks, SHOP_Z }, { archTop, archHalf: GRAND_DOOR_HALF, openW: OPEN_W, openH: OPEN_H }));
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
      const leafW = W2 + 0.012; // the leaves overlap a hair at the seam, so a click dead center lands
      if (def.id === 'mood') {
        // a beaded curtain across the porch's doorway (Sam picked A): walk up and the strands part round
        // you, then clack back
        right = null;
        const N = 22;
        const strands: Array<{ m: THREE.Mesh; x0: number }> = [];
        const beadMats = Array.from({ length: 5 }, (_, k) => new THREE.MeshBasicMaterial({ map: beadStrandTex(k), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
        for (let i = 0; i < N; i++) {
          const u = (i + 0.5) / N;
          const x = -W2 + u * W2 * 2;
          const topY = SP - 0.02;
          const m = gAdd(planeGeo(0.05, topY - 0.06), beadMats[i % beadMats.length], x + W2, (topY + 0.06) / 2, 0, left);
          strands.push({ m, x0: x + W2 });
        }
        apply = (e) =>
          strands.forEach(({ m, x0 }) => {
            const side = x0 < W2 ? -1 : 1;
            const k = Math.abs(x0 - W2) / W2;
            m.position.x = x0 + side * e * (0.35 + 0.5 * (1 - k)) * (1 - k * 0.5);
            m.rotation.z = side * e * 0.35 * (1 - k);
          });
        sound = () => {
          sfx.rustle();
          window.setTimeout(() => sfx.tick(1.4), 120);
          window.setTimeout(() => sfx.tick(1.1), 260);
        };
      } else if (def.id === 'friends') {
        // the slice of cake that fills the cut: layers on both faces, frosting on top; it swings in like a door
        right = null;
        const lw = W2 * 2 - 0.02;
        const layers = L(0xffffff, { map: sliceTex(lw, SP - 0.02) });
        const crumb = L(0xf6d998);
        gBox(lw, SP - 0.02, 0.22, [crumb, crumb, L(0xfff4dc), crumb, layers, layers], lw / 2, SP / 2, 0, left);
        const steel = L(0xc8d0d8);
        [-1, 1].forEach((s) => {
          const fork = forkHandle(steel);
          fork.position.set(lw - 0.22, 1.1, s * 0.11);
          if (s < 0) fork.rotation.y = Math.PI;
          left.add(fork);
        });
        sound = () => sfx.land();
      } else if (def.id === 'big') {
        // the log gate's two plank leaves, swinging in on their hinges (Sam, 2026-12-22)
        const leaf = (sd: -1 | 1) => {
          const g = gateLeaf(sd, W2 - 0.005, SP);
          g.position.set(sd * W2, 0, 0.02);
          group.add(g);
          return g;
        };
        left = leaf(-1);
        right = leaf(1);
        sound = () => {
          sfx.tick(0.7);
          window.setTimeout(() => sfx.knock(), 300);
        };
      } else if (def.id === 'bin') {
        // a white picket gate (Sam picked A): it swings in, and the latch clicks shut behind you
        right = null;
        const lw = W2 * 2 - 0.04;
        const white = L(YARD_HEX.white);
        const n = Math.round(lw / 0.15);
        for (let i = 0; i < n; i++) {
          const x = 0.06 + (i * (lw - 0.12)) / (n - 1);
          gBox(0.09, 1.05, 0.03, white, x, 0.6, 0, left);
          gAdd(boxGeo(0.064, 0.064, 0.03), white, x, 1.12, 0, left).rotation.z = Math.PI / 4;
        }
        [0.32, 0.92].forEach((y) => gBox(lw, 0.07, 0.04, white, lw / 2, y, -0.03, left));
        const brace = gBox(0.06, Math.hypot(lw, 0.6), 0.04, white, lw / 2, 0.62, -0.03, left);
        brace.rotation.z = Math.atan2(lw, 0.6);
        gBox(0.04, 0.12, 0.06, L(0x3a3530), lw - 0.05, 0.92, 0.03, left);
        sound = () => {
          sfx.tick(0.7);
          window.setTimeout(() => sfx.knock(), 380);
        };
      } else {
        // a roller shutter: rolls up into its coil
        word(['CLAIMS  -  WINDOW 3'], '#2a4a5a', '#eef4f8', 1.9, 0.28, 20);
        const coil = gAdd(new THREE.CylinderGeometry(0.15, 0.15, W2 * 2, 12), L(0x9aa0a4), 0, SP - 0.12, -0.16);
        coil.rotation.z = Math.PI / 2;
        right = null;
        const roll = new THREE.Group();
        roll.position.y = SP - 0.12;
        group.add(roll);
        const step = 0.11;
        for (let y = 0; y < SP - 0.1; y += step) gBox(W2 * 2 - 0.02, step - 0.015, 0.05, L(0xb4b2a9), 0, -y - step / 2, -0.04, roll);
        gBox(0.4, 0.05, 0.08, L(0x5f5e5a), 0, -(SP - 0.2), -0.07, roll);
        left = roll;
        apply = (e) => roll.scale.set(1, Math.max(0.04, 1 - e * 0.96), 1);
        sound = () => sfx.shutter();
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
      ownDoor({ at: [SHOP_Z], hits: [group], apply, sound: () => sound() });
    }

    // ---- the room
    const B = (x: number, z: number) => [x, z] as const;
    // where the pedestal stands, if not on the floor: the mood room's rises out of the coffee table down in the pit
    let pedY = 0;
    let pedFloor = 0;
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
        // the big washer at the back, the cart of wash in front of it
        sceneLight(0, 21.6, 0xe8fff8, 2.6);
        ped = B(0, 21.0);
        break;
      }
      case 'bin': {
        // the garage sale is built in rooms/underTen.ts, lit by its own morning sun; the pedestal stands in a big cardboard box on the driveway
        ped = B(GARAGE.ped[0], GARAGE.ped[1]);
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
        // the party (kids' table, cake, ball pit, bounce castle, present walls) is built in rooms/friendsRoom.ts;
        // the piñata will hang over the pedestal
        sceneLight(0, 24.0, 0xfff4e6, 3.0);
        ped = B(0, 18.2);
        break;
      }
      case 'mood': {
        // the 70s living room is built in rooms/moodRoom.ts; the game comes up off the record player on the coffee table in the pit
        // (on the pit's floor, not hanging in the air over it)
        // kept to the pit's floor inside the sofa (Sam, 2026-12-14: out under the sofa and the rim it showed through
        // them as a wall of light): the pit's an oval, so the glow's squashed front to back to match
        const pitGlow = sceneLight(0, 20.4, 0xffc98a, 3.0);
        pitGlow.position.y = MOOD_PIT_FLOOR + 0.014;
        pitGlow.scale.y = 0.5;
        ped = B(0, MOOD_PIT[1]);
        pedY = MOOD_PIT_FLOOR + 0.42 - PLAYER_BASE;
        pedFloor = MOOD_PIT_FLOOR;
        break;
      }
      case 'big': {
        // the campground is built in rooms/bigWeekend.ts; the pedestal stands in a backpack by the fire
        sceneLight(CAMPSITE.fire[0], CAMPSITE.fire[1], 0xff9a4a, 3.6);
        ped = B(CAMPSITE.ped[0], CAMPSITE.ped[1]);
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
      standGroup.position.set(hx, pedY, hz);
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
      const own = pedGate.stand;
      if (own) {
        standGroup.remove(fallback);
        standGroup.add(own.group);
      } else
        void Promise.all([roomPedestal(), isBuilt[ri]]).then(([model]) => {
          if (!model || !alive) return;
          fallback.visible = false;
          standGroup.add(model.clone());
        });
      const trim = new THREE.Mesh(boxGeo(0.42, 0.025, 0.42), trimGlow);
      trim.position.y = 0.945;
      if (!own) standGroup.add(trim);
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
      badge.position.set(...(own?.badge ?? ([0, 0.56, 0.215] as const)));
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
        // the empty pedestal starts the machine too, so nobody is stuck wondering (each named for what it is)
        const startLabel: Partial<Record<WhyRoomId, string>> = { tried: 'Start a load', free: 'Open the parcel', friends: 'Turn the crank', mood: 'Drop the needle', bin: 'Open the box', big: 'Open the backpack' };
        const pedToy: (typeof heroToys)[number] = { obj: standGroup, hit: { kind: 'note', label: startLabel[def.id] ?? 'Start it', lines: [] }, act: () => pedGate.start?.() };
        let popT = -1;
        /** Where the game starts, down inside what it comes out of. */
        const IN = own?.from ?? 0.95;
        // beside it, what starts the room (Sam, 2026-12-23: something of the room's own, not the same green button in
        // each; see rooms/starters.ts). It stays for every run after the first.
        // (in the 70s room it stands further out, clear of the coffee table round the record player)
        const [bdx, bdz] = def.id === 'mood' ? [1.85, -0.25] : [1.05, -0.4];
        const starterGroup = group(hx + bdx, pedFloor, hz + bdz, -0.35);
        const starter = buildStarter(def.id, starterGroup);
        if (starter) {
          block(hx + bdx, hz + bdz, 0.48, 0.42, -0.35);
          heroToys.push({
            obj: starterGroup,
            hit: { kind: 'note', label: starter.label, lines: [] },
            act: () => {
              starter.press();
              pedGate.start?.();
            },
          });
          roomTicks.push({ room, tick: starter.tick });
        } else room.remove(starterGroup);
        // the party room's is on the jack-in-the-box itself: its crank
        if (own?.crank) heroToys.push({ obj: own.crank, hit: { kind: 'note', label: 'Turn the crank', lines: [] }, act: () => (sfx.crank(), pedGate.start?.()) });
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
              stand.baseY = 1.24 - (1.24 - IN) * sinkT;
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
            stand.baseY = IN + (1.24 - IN) * ease;
            stand.box.scale.setScalar(Math.max(0.05, Math.min(1.08, ease)));
            if (popT >= 1) {
              stand.baseY = 1.24;
              stand.box.scale.setScalar(1);
              popT = -1;
            }
          },
        });
        heroToys.push(pedToy);
        if (own) roomTicks.push({ room, tick: () => own.follow(stand.box.position.y - 0.22 * stand.box.scale.y, stand.box.visible) });
      } else heroToys.push({ obj: standGroup, hit });
      // the pedestal's glow on the floor round it (on the pit's floor in the 70s room, where it rises from)
      pool(hx, hz, 1.2, trimCol, 0.6).position.y = pedFloor + 0.012;
    }

    yield;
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
    if (era === 'archive' && !forest)
      [-1, 1].forEach((sd) => add(planeGeo(0.68, 0.68), cobwebMat, sd * (halfAt(APOTHEM_OUT) - 0.4), WEDGE_H - 0.34, APOTHEM_OUT - 0.04, Math.PI));
    const nMotes = Math.floor((0.15 + f) * 140);
    if (nMotes > 0) {
      const p = new Float32Array(nMotes * 3);
      for (let i = 0; i < nMotes; i++) {
        const mz = APOTHEM_IN + 0.5 + rnd() * (OUT - APOTHEM_IN - 1.0);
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

  yield;
  // The rooms go up between frames, a step at a time, while you're checking in with Bob: all six at once is a couple of
  // seconds of a black screen, and more than half of all there is to download. One you get to first is finished on the
  // spot (needRoom).
  for (let i = 0; i < N; i++) {
    const room = new THREE.Group();
    room.position.set(0, 0, CZ);
    room.rotation.y = YEAR_ANGLES[i];
    room.visible = false;
    scene.add(room);
    rooms.push(room);
  }
  const steps = rooms.map((_, ri) => roomSteps(ri));
  const jobs = steps.map((st, ri) => ({ ri, steps: st }));
  /** Finish a room now: you're about to see it. */
  const needRoom = (ri: number) => {
    runUntil(steps[ri], () => roomBuilt[ri]);
  };
  /** What to get on with next: the library, if it's up (its doors show all of it at once), then the nearest room that isn't, then what's landed since, then the moon. */
  const nextSteps = (): Generator<void> | null => {
    const shelves = library?.fresh() ?? [];
    if (shelves.length && opts.prepare) return opts.prepare(shelves, scene);
    if (jobs.length) {
      const far = (ri: number) => Math.hypot(Math.sin(YEAR_ANGLES[ri]) * APOTHEM_IN - playerX, CZ + Math.cos(YEAR_ANGLES[ri]) * APOTHEM_IN - playerZ);
      const near = jobs.reduce((a, b) => (far(b.ri) < far(a.ri) ? b : a));
      return jobs.splice(jobs.indexOf(near), 1)[0].steps;
    }
    if (landed.length && opts.prepare) return opts.prepare(landed.splice(0, 4), scene);
    const last = late;
    late = null;
    return last;
  };
  let working: Generator<void> | null = null;
  /** Get on with it, for about `ms`. */
  const workOn = (ms: number) => {
    const until = performance.now() + ms;
    do {
      working ??= nextSteps();
      if (!working) return;
      if (working.next().done) working = null;
    } while (performance.now() < until);
  };

  yield;
  // Toys: the Inchworm + Madame Poussière in Lobby + North Planetarium Dome!
  const toyBox = addBacklogToys({
    inventory: opts.inventory,
    rooms,
    roomDepth: ROOM.d,
    fade: (ri) => maxFade * (WHY_ROOM_AGE[ri] ?? 0) * 0.35,
    dusty: fc,
    rnd,
    obstacles,
    zOffset: -BACKLOG_LOBBY_D,
    // the inchworm takes the wedges in the order they sit round the Rotunda; the two folds are doors like any other
    wormWay: {
      order: rooms.map((_, i) => i).sort((p, q) => YEAR_ANGLES[p] - YEAR_ANGLES[q]),
      door: (ri, other) => {
        const d = secretDoors.find((sd) => (sd.a === ri && sd.b === other) || (sd.a === other && sd.b === ri));
        const face = d?.portal?.find(({ face: f }) => {
          f.updateWorldMatrix(true, false);
          f.localToWorld(portalAt.set(0, 0, 0.5));
          return roomOf(portalAt.x, portalAt.z) === ri;
        });
        // a portal: at the mouth of its static, a little short of where you'd come out
        if (face) {
          face.face.localToWorld(portalAt.set(face.exit[0], 0, face.exit[1] - 0.45));
          return [portalAt.x, portalAt.z];
        }
        // any other: at the seam, on the ring
        const toward = wrapAngle(YEAR_ANGLES[other] - YEAR_ANGLES[ri]);
        const s = YEAR_ANGLES[ri] + (Math.PI / 8 - 0.008) * Math.sign(toward);
        return [Math.sin(s) * R_RING, CZ + Math.cos(s) * R_RING];
      },
      ready: () => roomBuilt.filter(Boolean).length === N,
      blocked: (x, z, r) => blocked(x, z, r),
      inside: (ri, x, z) => roomOf(x, z) === ri,
      stray: (x, z) => Math.abs(Math.hypot(x, z - CZ) - R_RING),
    },
    planetariumAt: { backZ: CZ - APOTHEM_OUT, doorX: 0 },
    noPlanetarium: true,
    reduce: opts.reduce,
    fortunePlacement: {
      parent: lobby,
      x: -3.62,
      z: -0.87,
      ry: Math.PI / 2,
      blockRect: [-4.15, -3.12, -1.41, -0.33],
    },
  });

  yield;
  // ============================================================================
  // 6. ANALYTIC POLAR COLLISION, NON-EUCLIDEAN SPACE-FOLD PORTAL & LIGHTING
  // ============================================================================
  const roomOf = (x: number, z: number): number => {
    if (z > -BACKLOG_LOBBY_D) return -1;
    const dx = x;
    const dz = z - CZ;
    const dist = Math.hypot(dx, dz);
    if (dist < APOTHEM_IN || dist > FAR_OUT / Math.cos(Math.PI / 8)) return -1;
    const ang = Math.atan2(dx, dz);
    for (let i = 0; i < N; i++) {
      if (Math.abs(wrapAngle(ang - YEAR_ANGLES[i])) <= Math.PI / 8 + 0.01) return dist <= outOf(i) / Math.cos(Math.PI / 8) ? i : -1;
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
      // hidden in arrange mode
      if (o.off) continue;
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
      if (Math.abs(lx) < pd.half + r && lz > APOTHEM_IN && pd.at.some((at) => Math.abs(lz - at) < 0.14 + r)) return true;
    }
    // 3. Liminal Lobby bounds (z >= -BACKLOG_LOBBY_D)
    if (z > -BACKLOG_LOBBY_D - 0.08) {
      if (Math.abs(x) > LOBBY_W / 2 - r) return true;
      if (z > -r) return true; // the emergency exit's in that wall: you click it to go through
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
    // 5. Octagonal Wheel Polar Walls around (0, CZ)
    const dx = x;
    const dz = z - CZ;
    const dist = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, dz);
    const sector = Math.round(ang / (Math.PI / 4)); // -4..+4
    const localAng = wrapAngle(ang - sector * (Math.PI / 4));
    const apothemDist = dist * Math.cos(localAng);
    const edge = outOf(YEAR_ANGLES.findIndex((ya) => Math.abs(wrapAngle(ya - sector * (Math.PI / 4))) < 0.01));

    // 4b. Planetarium Dome beyond the North outer wall (the campground's corner reaches as far north)
    if (z < CZ - APOTHEM_OUT - 0.05 && edge === APOTHEM_OUT) return false;

    // Outer octagonal ring wall (open only at the South hallway)
    if (apothemDist > edge - r) {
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
        const secret = secretDoors.find((d) => d.seams.some((sm) => Math.abs(wrapAngle(sm - seamAng)) < 0.02));
        if (secret) {
          // a secret door: only through its hole, only while it's open, and only if you're small enough (a portal
          // has no hole: its wall's whole)
          if (secret.portal || !(isYearRoom && secret.t > 0.6 && r < 0.1 && Math.abs(dist - R_RING) < HOLE_HALF - r)) return true;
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
  const portalAt = new THREE.Vector3();
  const portalDir = new THREE.Vector3();
  /** A heading (the player's yaw) for a world direction on the floor. */
  const yawOf = (dx: number, dz: number) => Math.atan2(dx, -dz);
  /**
   * Through a portal door: walk into one face's static while it's open and you come out of the other face, facing
   * out of it, the way you were going. Returns the turn, as portal() does.
   */
  const throughPortal = (pos: THREE.Vector3): number => {
    for (const d of secretDoors) {
      if (!d.portal || d.portal.length < 2 || d.target === 0) continue;
      for (let k = 0; k < d.portal.length; k++) {
        const pf = d.portal[k];
        const [u0, u1, w0, w1] = pf.trig;
        pf.face.worldToLocal(portalAt.set(pos.x, 0, pos.z));
        if (d.t < 0.6 || portalAt.x < u0 || portalAt.x > u1 || portalAt.z < w0 || portalAt.z > w1) continue;
        const to = d.portal[(k + 1) % d.portal.length];
        portalDir.set(0, 0, 1).transformDirection(pf.face.matrixWorld);
        const inYaw = yawOf(-portalDir.x, -portalDir.z);
        to.face.updateWorldMatrix(true, false); // (its room may never have been in view)
        portalDir.set(0, 0, 1).transformDirection(to.face.matrixWorld);
        const outYaw = yawOf(portalDir.x, portalDir.z);
        to.face.localToWorld(portalAt.set(to.exit[0], 0, to.exit[1]));
        pos.x = portalAt.x;
        pos.z = portalAt.z;
        // it stays open behind you a moment, so you see where you came out
        d.until = Math.max(d.until, clock + 2);
        portalCooldown = 0.8;
        return wrapAngle(outYaw - inYaw) || 1e-6;
      }
    }
    return 0;
  };
  /** Whether you're standing in front of one of a portal door's faces (it stays open while you are). */
  const atPortal = (d: SecretDoor, x: number, z: number) =>
    !!d.portal?.some(({ face, trig: [u0, u1, w0, w1] }) => {
      face.worldToLocal(portalAt.set(x, 0, z));
      return portalAt.x > u0 - 0.6 && portalAt.x < u1 + 0.6 && portalAt.z > w0 && portalAt.z < w1 + 1.8;
    });
  const portal = (pos: THREE.Vector3, r = 0.25): number => {
    if (portalCooldown > 0 || N < 4) return 0;
    const through = throughPortal(pos);
    if (through) return through;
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
      // a fold with a secret door in it: only through the hole, open, and small (else it's a wall, not a fold)
      const seam = Math.sign(ang) * (Math.abs(ang) > Math.PI / 2 ? (7 * Math.PI) / 8 : Math.PI / 8);
      const secret = secretDoors.find((d) => d.seams.some((sm) => Math.abs(wrapAngle(sm - seam)) < 0.02));
      if (secret && (secret.portal || !(secret.t > 0.6 && r < 0.1 && Math.abs(dist - R_RING) < HOLE_HALF))) return 0;
      const nextAng = wrapAngle(ang + rot);
      pos.x = Math.sin(nextAng) * dist;
      pos.z = CZ + Math.cos(nextAng) * dist;
      portalCooldown = 0.6;
      return -rot;
    }
    return 0;
  };

  // Lighting: Ambient + 3 dynamic ceiling pool lights (Lobby / Rotunda / Current Wedge)
  const ambient = new THREE.AmbientLight(0xfff6e8, 1.25);
  scene.add(ambient);
  const seaLamps: THREE.PointLight[] = [];
  const lobbyPool = new THREE.PointLight(0xf6edd8, 7.5, 12);
  lobbyPool.position.set(0, ROOM.h - 0.3, -BACKLOG_LOBBY_D / 2);
  scene.add(lobbyPool);
  const rotundaPool = new THREE.PointLight(0xffeec8, 34, 46, 1);
  rotundaPool.position.set(0, ROT_H + 4, CZ);
  scene.add(rotundaPool);
  // light through the water: four sea-colored lamps high in the dome
  ['#7fd8ff', '#4fd1d9', '#fff1c9', '#a3f7bf'].forEach((c, i) => {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const l = new THREE.PointLight(c, 14, 30, 1);
    l.position.set(Math.sin(a) * 7, ROT_H + 3, CZ + Math.cos(a) * 7);
    scene.add(l);
    seaLamps.push(l);
  });
  const wedgePool = new THREE.PointLight(0xfff4e0, 14, 26, 1);
  wedgePool.position.set(0, WEDGE_H - 0.3, CZ + APOTHEM_IN + 4);
  scene.add(wedgePool);

  /** Is a room's door onto the Rotunda open, or on its way? (No door to shut: always.) */
  const doorAjar = (ri: number) => {
    const door = grandDoors.find((d) => d.yi === ri);
    return !door || door.target === 1 || door.t > 0;
  };
  /** Is there an open hole in the wall between two rooms (a side door that isn't a portal)? */
  const seeThrough = (a: number, b: number) => {
    if (Math.abs(a - b) !== 1 && Math.abs(a - b) !== N - 1) return false;
    const d = secretDoors.find((sd) => (sd.a === a && sd.b === b) || (sd.a === b && sd.b === a));
    return !d || (!d.portal && d.t > 0);
  };
  // The Lobby's and the halls' own lights hang on the scene: those come and go as you walk, and a light going with
  // them would recompile every material in sight. They only reach a few meters, so left on they cost nothing to see.
  [lobby, entryWedge, northWedge].forEach((g) => {
    const own: THREE.Object3D[] = [];
    g.updateWorldMatrix(true, true);
    g.traverse((o) => (o as THREE.Light).isLight && own.push(o));
    own.forEach((l) => {
      scene.attach(l);
      lights.adopt(l, g);
    });
  });
  lights.adopt(scene);
  let shown = -99;
  const focus = (z: number, x = 0) => {
    playerX = x;
    playerZ = z;
    const at = roomOf(x, z);
    const inLobby = z > -BACKLOG_LOBBY_D - 2.5;
    lobby.visible = inLobby || (at < 0 && z > CZ + 2); // (no seeing it from a room)
    entryWedge.visible = z > CZ - 2;
    northWedge.visible = z < CZ + 4;
    rotunda.visible = z < -2;
    // Out of the rooms: only what's behind an open door (their entrances stand a little proud of the wall, and showed
    // through the closed ones). In a room: it, and across the Rotunda, while its own door's open, the same. Never the
    // room next door for its own sake: every side door is filled with static now, so there's no seeing through one.
    if (at >= 0) needRoom(at); // (its side doors say what else you can see)
    const out = at < 0 || doorAjar(at);
    rooms.forEach((r, i) => {
      r.visible = i === at || (out && doorAjar(i)) || (at >= 0 && seeThrough(at, i));
      if (r.visible) needRoom(i);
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
    lampTarget = lampRooms.get(at)?.depth ?? 0;
    if (lampTarget) lampAt = at;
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
      wedgeBase.copy(wedgePool.color);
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

  heroToys.unshift(...toyBox.toys);
  const stageRef: BacklogStage = {
    scene,
    camera,
    year: years[0],
    years,
    bounds: [-FAR_OUT - 4, FAR_OUT + 4, CZ - FAR_OUT - 4 - toyBox.extraDepth, 0],
    exitPoint: library ? library.exitPoint : toyBox.exitPoint,
    get arrange() {
      rooms.forEach((_, i) => needRoom(i)); // (it moves things in any of them)
      return arrange;
    },
    applyLayout: (roomId: string, layout: RoomLayout) => {
      const ri = WHY_ROOMS.findIndex((r) => r.id === roomId);
      return ri >= 0 && ri < rooms.length ? isBuilt[ri].then(() => arrange.apply(ri, layout)) : Promise.resolve();
    },
    obstacles,
    exits,
    toys: heroToys, // the rooms and the library add their own as they're built
    library,
    putDown: () => putDowns.some((fn) => fn?.()),
    carry: (camera, ri, dt) => carriers.forEach((fn, i) => fn?.(i === ri ? camera : null, dt)),
    hop: () => walkers.some((w) => w?.hop?.()),
    bouncing: () => walkers.some((w) => w?.bouncing?.()),
    letGo: () => {
      library?.off();
      walkers.forEach((w) => w?.off?.());
      heroToys.forEach((ty) => ty.focus?.() && ty.release?.());
    },
    drive: (dt, interrupt, step) => {
      const lib = library?.drive(dt, interrupt);
      if (lib) return lib;
      for (const w of walkers) {
        const frame = w?.drive?.(dt, interrupt, step);
        if (frame) return frame;
      }
      return null;
    },
    step: (x, z, mx, mz, r = 0.25) => library?.step(x, z, mx, mz) ?? walkers[roomOf(x, z)]?.step?.(x, z, mx, mz, r) ?? null,
    blocked,
    portal,
    roomOf,
    bobBeat: (ri: number) => beats[ri] ?? null,
    openingRoom() {
      for (const grand of grandDoors) {
        if (grand.yi < 0 || grand.yi >= N || grand.target !== 1 || grand.t >= 1) continue;
        // only while they've hardly moved
        if (grand.t < 0.12) return grand.yi;
      }
      return -1;
    },
    doorway(ri: number) {
      const a = YEAR_ANGLES[ri];
      const at = (lx: number, lz: number): [number, number] => [lx * Math.cos(a) + lz * Math.sin(a), CZ - lx * Math.sin(a) + lz * Math.cos(a)];
      const shut = grandDoors.some((d) => d.yi === ri && d.t < 0.9) || partitionDoors.some((d) => d.ri === ri && d.door.t < 0.9);
      return { inside: at(0, Math.max(SHOP_Z, ...(partitionDoors.find((d) => d.ri === ri)?.at ?? [])) + 0.75), outside: at(0, APOTHEM_IN - 1.1), aside: at(3.6, APOTHEM_IN - 1.1), open: !shut };
    },
    wallBetween(ax: number, az: number, bx: number, bz: number) {
      const slope = Math.tan(Math.PI / 8); // half a room's width, per meter out
      for (let ri = 0; ri < N; ri++) {
        const cos = Math.cos(YEAR_ANGLES[ri]);
        const sin = Math.sin(YEAR_ANGLES[ri]);
        const local = (x: number, z: number) => [x * cos - (z - CZ) * sin, x * sin + (z - CZ) * cos];
        const [ux, uz] = local(ax, az);
        const [vx, vz] = local(bx, bz);
        // the front wall: only through its doorway, while that's open
        const wall = APOTHEM_IN + 0.15;
        if (uz < wall !== vz < wall) {
          const x = ux + ((vx - ux) * (wall - uz)) / (vz - uz);
          const shut = () => grandDoors.some((d) => d.yi === ri && d.t < 0.5);
          if (Math.abs(x) < wall * slope && (Math.abs(x) > GRAND_DOOR_HALF || shut())) return true;
        }
        // its own door while it's shut, wherever along the way in that stands
        const own = partitionDoors.find((d) => d.ri === ri);
        if (own && own.door.t < 0.5)
          for (const at of own.at) if (uz < at !== vz < at && Math.abs(ux + ((vx - ux) * (at - uz)) / (vz - uz)) < own.half) return true;
        // its two side walls, running out from the front one
        for (const side of [-1, 1]) {
          const u = uz * slope - side * ux;
          const v = vz * slope - side * vx;
          if (u < 0 === v < 0) continue;
          if (uz + ((vz - uz) * u) / (u - v) > APOTHEM_IN) return true;
        }
      }
      return false;
    },
    inReach(ax: number, az: number, px: number, pz: number, obj: THREE.Object3D) {
      if (!areaShown(obj, scene)) return false;
      let o: THREE.Object3D | null = obj;
      while (o && !rooms.includes(o as THREE.Group)) o = o.parent;
      return inReach(ax, az, px, pz, o ? rooms.indexOf(o as THREE.Group) : -1, {
        roomOf,
        local: (ri, x, z) => {
          const [cos, sin] = [Math.cos(YEAR_ANGLES[ri]), Math.sin(YEAR_ANGLES[ri])];
          return [x * cos - (z - CZ) * sin, x * sin + (z - CZ) * cos];
        },
        wallBetween: this.wallBetween,
        front: APOTHEM_IN + 0.15,
        doorHalf: GRAND_DOOR_HALF,
      });
    },
    setBobRoom(ri: number) {
      bobIn = ri;
    },
    shrinkFor(x: number, z: number) {
      for (const d of secretDoors) {
        // a big portal takes you through at your own size
        if (d.portal && !d.small) continue;
        if (d.t > 0.6 && d.pts.some(([px, pz]) => Math.hypot(x - px, z - pz) < (d.reach ?? 2.2))) {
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
    soundSpots,
    focus,
    setBelow(b: boolean) {
      center?.setBelow(b);
    },
    moonwalk() {
      const c = center;
      if (!c?.isBelow()) return null;
      return {
        floor: (x, z) => c.moonFloor + c.moon.ground(x, z - CZ),
        tread: (x, z, yaw) => c.moon.tread(x, z - CZ, yaw),
        land: (x, z) => c.moon.land(x, z - CZ),
        toWorld: (p) => {
          const [x, z] = c.moon.at(p.x, p.z);
          return p.set(x, c.moonFloor + p.y, z + CZ);
        },
        nudgeEarth: c.moon.nudgeEarth,
      };
    },
    setFound: (found, total) => center?.setFound(found, total),
    setMember: (m) => portrait?.setMember(m),
    stairsTo(down: boolean) {
      const at = center?.stairsTo(down) ?? { x: 0, z: 0, yaw: 0, floor: 0 };
      return { ...at, z: at.z + CZ };
    },
    update(dt, t) {
      workOn(6);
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
        pools?.update(t);
        oceanDome?.update(t);
        center?.update(dt, t);
        statue?.update(dt, playerX, playerZ - CZ);
        portrait?.update(dt);
        stirBanners?.(t);
      }
      if (bobDoorPivot && bobDoorT !== bobDoorTarget) {
        bobDoorT = bobDoorTarget > bobDoorT ? Math.min(1, bobDoorT + dt * 1.8) : Math.max(0, bobDoorT - dt * 1.4);
        bobDoorPivot.rotation.y = bobDoorT * bobDoorT * (3 - 2 * bobDoorT) * 1.45;
      }
      if (paneSlider && paneT !== paneTarget) {
        paneT = paneTarget > paneT ? Math.min(1, paneT + dt * 1.6) : Math.max(0, paneT - dt * 1.6);
        paneSlider.position.x = paneT * paneT * (3 - 2 * paneT) * PANE_OPEN;
      }
      toyBox.update(dt, t, { x: playerX, z: playerZ, near: playerZ < -BACKLOG_LOBBY_D });
      library?.update(dt, t);
      clock = t;
      for (const d of secretDoors) {
        // the inchworm lets itself through
        if (d.pts.some(([px, pz]) => toyBox.wormNear(px, pz, 1.6))) {
          if (d.target === 0) sfx.drawer();
          d.target = 1;
          d.until = Math.max(d.until, t + 1.2);
        }
        // a big portal needs no click: its static is there to see, so walking up to it opens it (2026-12-22)
        if (d.portal && !d.small && d.target === 0 && atPortal(d, playerX, playerZ)) openSecret(d);
        // a portal stays open while you're in front of it
        if (d.portal && d.target === 1 && atPortal(d, playerX, playerZ)) d.until = Math.max(d.until, t + 1.5);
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
      // a lamp-lit room: the house lights go down as you come in, its lamps come up
      if (lampK !== lampTarget || lampK > 0) {
        lampK = lampTarget > lampK ? Math.min(lampTarget, lampK + dt / 0.9) : Math.max(lampTarget, lampK - dt / 0.6);
        const k = lampK * lampK * (3 - 2 * lampK);
        const look = lampRooms.get(lampAt)!;
        ambient.intensity = 1.25 - 1.16 * k;
        ambient.color.setHex(0xfff6e8).lerp(look.house, Math.min(1, lampK / look.depth));
        if (look.wash && shown === lampAt) {
          look.wash(t, washC);
          wedgePool.color.copy(wedgeBase).lerp(washC, lampK / look.depth);
        }
        rotundaPool.intensity = 34 * (1 - 0.95 * k);
        seaLamps.forEach((l) => (l.intensity = 14 * (1 - 0.95 * k)));
        // (the room's pool: 10 in a room, 8 out of one; an archive room's flicker has set it this frame already)
        const wb = shown >= 0 && roomEras[shown] === 'archive' ? wedgePool.intensity : shown >= 0 ? 10 : 8;
        wedgePool.intensity = wb * (1 - 0.9 * k);
        const fog = scene.fog as THREE.Fog;
        if (shown >= 0) {
          fog.color.setHex(roomLook[shown]?.fog ?? hazeCol).lerp(look.dark, 0.85 * k);
          (scene.background as THREE.Color).copy(fog.color);
        }
        for (const lp of lamps) {
          if (lp.ri !== lampAt || !drawn(lp.at)) {
            lp.l.intensity = 0;
            continue;
          }
          lp.at.getWorldPosition(lp.l.position);
          const fl = lp.flicker ? 1 - lp.flicker * (0.5 + 0.5 * Math.sin(t * 9.1 + lp.ph) * Math.sin(t * 3.7 + lp.ph * 1.3)) : 1;
          lp.l.intensity = lp.base * k * fl * ((lp.l.userData.mult as number | undefined) ?? 1);
        }
      }
      // a room you can see into goes on, but its sounds stay in it (Sam, 2026-12-23: the 70s room's phone rang outside)
      const inside = roomOf(playerX, playerZ);
      for (const rt of roomTicks) if (rt.room.visible) hushed(rt.room !== rooms[inside], () => rt.tick(dt, t));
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
      lights.update(playerX, center?.isBelow() ? center.moonFloor + 1.6 : 1.6, playerZ);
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
      pools?.dispose();
      center?.dispose();
      statue?.dispose();
      portrait?.dispose();
      library?.dispose();
      disposeScene(scene);
    },
  };
  return stageRef;
}
