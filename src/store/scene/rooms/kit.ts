import * as THREE from 'three';
import type { StoreItem } from '../../data/inventory';
import type { Toy } from '../backlogToys';
import type { BobBeat } from '../backlog';
import type { WhyRoom, WhyRoomId } from '../../lib/backlogRooms';
import type { MoodId } from '@/lib/moods';
import type { DriveFrame, StairStep } from '../greatLibrary';

/** A room's own ground, world space: a step it takes over (null: walk as usual) and a ride it drives you on. */
export interface RoomWalk {
  /** r: how wide you are right now (smaller at an open secret door), for blockedAt. */
  step?: (x: number, z: number, mx: number, mz: number, r: number) => StairStep | null;
  /** `step`: the way the keys are pushing (world space), for a ride you can move about on. */
  drive?: (dt: number, interrupt: boolean, step: THREE.Vector3) => DriveFrame | null;
  /** The space bar while you're on a ride: true if the ride used it. */
  hop?: () => boolean;
  /** You're on a ride the space bar (or a controller's A) belongs to. */
  bouncing?: () => boolean;
  /** Off the ride at once, wherever it's got to: the jump bar is taking you somewhere else. */
  off?: () => void;
}

/** A place on a shelf, rack or table that holds one game (filled by the room's fillSlots / fillContainers). */
export type Slot = { parent: THREE.Object3D; x: number; y: number; z: number; ry: number; flat?: boolean; moving?: boolean };

/**
 * What a Backlog room is built with: the room's own group and helpers (backlog.ts's buildWhyRoom makes them, one
 * set per room) and the Backlog's shared ones. Each room's file (rooms/<room>.ts) takes this and builds its scene.
 */
/** A room's own door, just behind the Rotunda's grand ones: backlog.ts opens and shuts it on a click. */
export interface OwnDoor {
  /** Where it stands across the way in while it's shut (z; a way in with a door at each end has two). */
  at: number[];
  /** What you click on it. */
  hits: THREE.Object3D[];
  /** 0 shut, 1 open. */
  apply: (e: number) => void;
  sound: () => void;
}

export interface RoomKit {
  APOTHEM_OUT: number;
  DOOR_SIZE: Record<WhyRoomId, [number, number]>;
  L: (hex: number, extra?: THREE.MeshLambertMaterialParameters) => THREE.MeshLambertMaterial;
  PALETTE_HEX: number[];
  SHOP_Z: number;
  T8: number;
  WEDGE_H: number;
  add: (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry?: number, parent?: THREE.Object3D<THREE.Object3DEventMap>) => THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[], THREE.Object3DEventMap>;
  aisleColorByGenre: Map<string, number>;
  alongWall: (sd: number, zA: number, zB: number, pitch: number, inset: number) => [number, number][];
  beats: BobBeat[];
  block: (lx: number, lz: number, hw: number, hd: number, ry?: number, bigOnly?: boolean) => void;
  box: (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry?: number, parent?: THREE.Object3D<THREE.Object3DEventMap>) => THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[], THREE.Object3DEventMap>;
  boxGeo: (w: number, h: number, d: number) => THREE.BoxGeometry;
  containers: Slot[][];
  coverTint: number;
  def: WhyRoom;
  dress: (file: string, parent: THREE.Object3D<THREE.Object3DEventMap>, size: [number, number, number], at: [number, number, number], ry?: number, standIn?: THREE.Object3D<THREE.Object3DEventMap>[], opts?: { uniform?: boolean; tint?: number; onModel?: (m: THREE.Object3D<THREE.Object3DEventMap>) => void; }) => Promise<void>;
  f: number;
  fc: (hex: number, f: number) => number;
  flapBoard: (rows: string[], at: [number, number, number], opts?: { width?: number; hang?: boolean; }) => { flapTo(rows: string[]): void; readonly seen: boolean; };
  gameBox: (item: StoreItem, x: number, y: number, z: number, ry: number, scale?: number, parent?: THREE.Object3D<THREE.Object3DEventMap>) => THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[], THREE.Object3DEventMap>;
  getCoverMat: (item: StoreItem, f: number, tintHex: number) => THREE.MeshLambertMaterial;
  glow: (hex: number) => THREE.MeshBasicMaterial;
  group: (x: number, y: number, z: number, ry: number) => THREE.Group<THREE.Object3DEventMap>;
  halfAt: (z: number) => number;
  heroToys: Toy[];
  /** A clickable thing that turns up after the room's built (heroToys is only read once, when the stage is made). */
  addToy: (t: Toy) => void;
  inward: (sd: number) => number;
  items: StoreItem[];
  labelOn: (parent: THREE.Object3D<THREE.Object3DEventMap>, text: string, x: number, y: number, z: number, ry: number, w?: number) => void;
  mood: MoodId | null;
  overflow: [number, number, number][];
  pedGate: { on: boolean; start?: () => void; reveal?: (item: StoreItem) => void; sink?: () => void;
    /** What the game comes up out of here, in the pedestal's place: it starts `from` up inside it, `badge` is where its
     * tag goes, and `follow` hears where the bottom of the game has got to. */
    stand?: { group: THREE.Group; from: number; badge: [number, number, number]; follow: (y: number, out: boolean) => void; /** A part of it that starts the room, every time. */ crank?: THREE.Object3D }; };
  planeGeo: (w: number, h: number) => THREE.PlaneGeometry;
  pool: (x: number, z: number, r: number, hex: number, strength?: number) => THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[], THREE.Object3DEventMap>;
  purposeRows: () => string[];
  ri: number;
  /** Reduced motion: keep things small and still. */
  reduce: boolean;
  rnd: () => number;
  roman: (n: number) => string;
  room: THREE.Group<THREE.Object3DEventMap>;
  roomTicks: { room: THREE.Object3D<THREE.Object3DEventMap>; tick: (dt: number, t: number) => void; }[];
  /**
   * This room is lit by its own lamps: the house lights go down while you're in it, all the way or `depth` of it,
   * the fog toward `dark` and what's left of the ambient light toward `house`; `wash` colors the room's ceiling light.
   */
  lampLit: (look?: { depth?: number; dark?: number; house?: number; wash?: (t: number, c: THREE.Color) => void }) => void;
  /**
   * A lamp's light, at (x, y, z) in `parent` (the room, or the thing it's part of so it moves with it): up to `base`
   * while you're in a lamp-lit room, nothing otherwise; `flicker` (0..1) for a fire or a screen.
   */
  lamp: (hex: number, base: number, dist: number, x: number, y: number, z: number, parent?: THREE.Object3D, flicker?: number) => THREE.PointLight;
  /** Where a sound of the room's comes from (its name in ROOM_SOUND's spots), at (x, z) in the room or in `parent`; inside a prop, it moves with it. */
  soundAt: (name: string, x: number, z: number, parent?: THREE.Object3D) => void;
  /** How far the lamp-lit room has come up (0 out of it, 1 in it): for glows that should brighten with it. */
  lampLevel: () => number;
  /** Where you're standing (world x, z). */
  you: () => [number, number];
  /** Are you in this room? (It's drawn, and goes on moving, while you can only see into it.) */
  youIn: () => boolean;
  /** Is any of the inchworm within `d` of a spot in the world? */
  wormNear: (wx: number, wz: number, d: number) => boolean;
  sharedFlagGeo: THREE.ConeGeometry;
  signStyle: [string, string];
  signTex: (lines: string[], bg: string, fg: string, w?: number, h?: number, size?: number) => THREE.CanvasTexture;
  spinners: THREE.Object3D<THREE.Object3DEventMap>[];
  tmpO: THREE.Object3D<THREE.Object3DEventMap>;
  toWorld: (lx: number, lz: number) => [number, number];
  /** True for every Nth game: those get a real cover, the rest a plain box (REAL_COVERS per room). */
  real: () => boolean;
  /** How the room labels its spans of years; a room's file may replace it. */
  labelFn: (s: Slot, text: string) => void;
  /** The room's floor, for a room that lays its own (the party room's has a hole for the ball pit). */
  floorMat: THREE.Material;
  /** World x, z to the room's own. */
  toLocal: (wx: number, wz: number) => [number, number];
  /** A heading in the room (0 faces the back wall) as the player's world yaw. */
  yawToWorld: (yLocal: number) => number;
  /** Fill in to take over walking somewhere in the room (steps) or drive the player on a ride. */
  walk: RoomWalk;
  /** Something you carry about in this room: called every frame once the view's set, with the camera, or null while you're not in here. */
  inHand: (fn: (camera: THREE.Camera | null, dt: number) => void, /** A right click: put it down. True if you had it. */ putDown?: () => boolean) => void;
  /** Whether a spot (world space) is blocked for walking; r is how wide you are (a step passes its own). */
  blockedAt: (wx: number, wz: number, r?: number) => boolean;
  /** Is Bob in this room right now? (Only then does he have something to say about it.) */
  bobHere: () => boolean;
  /** When the player's Steam account was made, once it's known. */
  steamSince: () => string | null;
  /**
   * Name a thing so Sam can move it in arrange mode: what `build` adds to the room, its collision boxes and its
   * models go in one group. `id` is its name in the room's layout file (keep it once it's in use), `label` what
   * arrange mode shows. Returns what `build` returns.
   */
  prop: <T>(id: string, label: string, build: () => T) => T;
  /** prop() for a stretch of straight-line code: everything built between propStart and propEnd is the thing. */
  propStart: (id: string, label: string) => void;
  propEnd: () => void;
  /**
   * The room's finished, all of it. A room is built a step at a time between frames (each `yield` in its file ends a
   * step), so something that answers later (a download, a count) waits for this before it touches the room.
   */
  built: Promise<void>;
}
