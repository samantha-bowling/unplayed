import * as THREE from 'three';
import globeBall from './globe-ball.webp';
import { loadProp } from '../engine/props';
import { canvasTexture } from '../engine/textures';
import { sfx } from '../engine/sfx';
import { speak } from '../engine/speech';
import { playClip } from '../engine/placeSound';
import { createClerk, SAM_MODEL_URL, type ClerkController } from './clerkRig';
import type { Toy, ToyHit } from './backlogToys';
import { loadLibrary, openLibrary, type LibBook, type LibraryPlan, type LibrarySource, type PickKind } from '../data/library';
import { BEAM_UNDERSIDE, buildLibraryCeiling, type Ceiling } from './libraryCeiling';
import { woodGrain } from './woodGrain';
import { bindings, lampLit, lampsAlong, shelfLamps } from './libraryBooks';
import { gatherStill, shelvedBooks, type ShelvedBook } from './libraryStill';
import { sectionColor, sectionShort, shelfHash, shelfMark, whereSaid, type ShelfKind, type ShelfLevel } from '../lib/greatLibrary';

/**
 * The Great Unplayed Library: past the Rotunda's north door, a short marble anteroom, then a grand old
 * library holding every game in the catalog (data/library.ts). SAM sits at the librarian's desk inside
 * the arch and recommends what you don't own; genre sections run front to back in numbered bays, A–Z in
 * each; a gallery wraps the walls and the back, up four spiral stairs, with rolling ladders. The way out
 * is a bookcase at the back: pull the glowing spine and it sinks into the wall and slides aside.
 *
 * Everything here is in the library's own frame: x across, the library runs toward -z from its front
 * wall at z ~ 0.6, the anteroom in front of it (+z) up to the Rotunda's wall. backlog.ts places the
 * group, asks `claims` / `blocked` for collision there, and calls `focus` and `update`.
 */

// ---- the room's measurements (meters) ----
const HW = 7; // half width
const RH = 0.4; // wall-case shelf pitch
const ROWS = 11;
const LO = 0.1; // lower wall cases' base
const HI = 4.95; // gallery wall cases' base
const WX = 6.86; // wall cases' center line
const FRONT = 8.5; // the desk bays
const PITCH = 2.3; // stack spacing
const NST = 4; // stacks per side
const SD = 0.7; // stack depth
const SLEN = 4.7; // stack length
const SX = 1.95; // stacks start this far out from the middle
const SROWS = 10;
const SRH = 0.42;
const GAL = 4.8; // the gallery floor's middle
const GE = 4.7; // the side galleries' inner edge (the balustrade), from the middle: 2.1 m of gallery to the wall
const GB = 2.1; // the back gallery's depth, from the back wall
const GTOP = 4.9; // the gallery floor you stand on
/** The gallery handrail's top above GAL (1.0 m over the floor you stand on). */
const RAIL_TOP = 1.1;
/** The stair's own handrail top above GAL where it meets its posts (measured off the model, at its scale). */
const STAIR_RAIL = 1.38;
/** How far before a stair the gallery rail starts rising to meet the stair's (Sam chose this over raising it all round). */
const RISE = 1.1;
const EYE = 1.6;
const FRONT_Z = 0.6; // the front wall (the anteroom side is at 0.75)
/** The anteroom, from the library's front wall to the Rotunda's wall (outer face). */
export const LIBRARY_ANTEROOM_D = 5.4;
const ANTE_Z1 = 0.75 + LIBRARY_ANTEROOM_D;
const ANTE_HW = 3.5;
const ANTE_H = 7.6;
/** The potted plants there, one at each end of both benches: [x, z]. */
const ANTE_PLANTS: Array<[number, number]> = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => [sx * 2.72, (0.75 + ANTE_Z1) / 2 + sz * 1.62] as [number, number]));
const ARCH_HALF = 2.6;
/** Half the Rotunda door's opening (it's the grand doors': 1.3). */
const DOOR_HALF = 1.3;
/** A spine's average width plus its gap: how many books a meter holds. */
const PER_M = 1 / 0.0615;

// ---- the spiral stairs (Sam's model, measured): 14 treads turning 385 degrees to the top one, the walking
// line 0.77 m out from the pole. Each stands with its pole on the gallery's edge, turned so the top tread
// steps straight out onto the gallery; the bottom lands wherever that puts it.
type Stair = { s: -1 | 1; x: number; z: number };
const STAIR_R = 0.77;
/** The old PC model's screen faces this far round from +z (it's turned by this, then aimed at SAM). */
const PC_TURN = 0;
/** Where the top tread's leading edge is, in degrees round from the first tread's start. */
const STAIR_TURN = 400;
/** The model's own turn, so that edge faces the gallery: the left one is the mirror image. */
const STAIR_ROT = 128.5;
/** The straight bit onto the first tread, and off the top one onto the gallery. */
const STAIR_IN = 1.5;
const STAIR_OUT = 0.75;
const STAIR_ARC = (STAIR_R * STAIR_TURN * Math.PI) / 180;
const STAIR_LEN = STAIR_IN + STAIR_ARC + STAIR_OUT;
/** A point `p` meters along a stair's walking line from its foot, its floor height, and which way is up there. */
export function stairAt(st: Stair, p: number): { x: number; z: number; y: number; tx: number; tz: number } {
  const at = (deg: number) => ((deg + STAIR_ROT) * Math.PI) / 180;
  const arc = Math.max(0, Math.min(STAIR_ARC, p - STAIR_IN));
  const deg = -(arc / STAIR_ARC) * STAIR_TURN;
  const a = at(deg);
  const tx = st.s * Math.sin(a);
  const tz = -Math.cos(a);
  // the straight bits run on from the arc's ends along the tangent there
  const off = p < STAIR_IN ? p - STAIR_IN : p > STAIR_IN + STAIR_ARC ? p - STAIR_IN - STAIR_ARC : 0;
  return {
    x: st.x + st.s * STAIR_R * Math.cos(a) + tx * off,
    z: st.z + STAIR_R * Math.sin(a) + tz * off,
    // a smooth ramp over the treads, level from the top tread on
    y: GTOP * Math.min(1, -deg / 385),
    tx,
    tz,
  };
}

type Run = {
  g: THREE.Group;
  len: number;
  rows: number;
  rh: number;
  two: boolean;
  d: number;
  bay: number;
  ord: number;
  side: -1 | 0 | 1;
  level: ShelfLevel;
  kind: ShelfKind;
  x: number;
  z: number;
  /** First and last shelf place in it (-1: none), filled as the books go on. */
  first: number;
  last: number;
  /** Per face and row: the first book's place and where each book's left edge sits (run-local x). */
  slots: Array<Array<{ first: number; xs: number[] }>>;
};

export interface LibrarySpot {
  pos: number;
  /** The book's middle, world space. */
  at: THREE.Vector3;
  section: string;
  bay: number;
  row: number;
  kind: ShelfKind;
  level: ShelfLevel;
  side: -1 | 1;
  /** "RPG · Bay 6 · stack, shelf 10" */
  mark: string;
  /** "bay 6, in the stacks" */
  said: string;
  /** A ladder can bring it down (gallery wall cases only). */
  fetchable: boolean;
}

export interface LibrarySection {
  name: string;
  color: string;
  first: number;
  bays: [number, number];
}

/** What the HUD drives: SAM's prompts, the card, the directory. */
export interface LibraryControls {
  readonly ready: boolean;
  /** You're in the library (the hall or its anteroom), not just somewhere in the back rooms. */
  readonly inside: boolean;
  readonly plan: LibraryPlan | null;
  sections(): LibrarySection[];
  spot(pos: number): LibrarySpot | null;
  book(pos: number): Promise<LibBook | null>;
  search(query: string): Promise<LibBook[]>;
  picks(kind: PickKind, section?: string): Promise<LibBook[]>;
  owns(id: number): boolean;
  /** Light a spine up (null: none). */
  glow(pos: number | null): void;
  /** Walk you there (stairs and all), then `then`. */
  walkTo(pos: number, then?: () => void): void;
  /** Ride the nearest gallery ladder to it, then `then`. False if it isn't on a gallery wall. */
  fetch(pos: number, then?: () => void): boolean;
  /** Turn to face SAM at the desk (talking) or let the view go. */
  talking(on: boolean): void;
  /** Called when you walk off mid-conversation (any step breaks it). */
  onWalkAway: (() => void) | null;
}

export interface DriveFrame {
  x: number;
  y: number;
  z: number;
  /** Which way you're facing; left out, you look around for yourself. */
  yaw?: number;
  pitch?: number;
}

export interface GreatLibrary {
  group: THREE.Group;
  toys: Toy[];
  controls: LibraryControls;
  /** Walk into this at the open bookcase and you're out front. World x, z. */
  exitPoint: THREE.Vector2;
  /** Is (x, z) (world) the library's to answer for (anteroom and hall)? */
  claims(x: number, z: number): boolean;
  blocked(x: number, z: number, r: number): boolean;
  /** You've moved: true while you're inside (it sets the fog and the light). */
  focus(x: number, z: number, env: { fog: THREE.Fog; background: THREE.Color; pool: THREE.PointLight }): boolean;
  /** Where its fires are, for their crackle (world x, z). */
  fires(): Array<[number, number]>;
  update(dt: number, t: number): void;
  /** What's gone up since you last asked, still to be got ready to draw. */
  fresh(): THREE.Object3D[];
  /** A scripted move in progress (walking you to a shelf, the stairs, a ladder): where you are this frame. */
  drive(dt: number, interrupt: boolean): DriveFrame | null;
  /** Forget any walk or ladder you're on: the jump bar is taking you somewhere else. */
  off(): void;
  /**
   * Your step, if the library takes it: on a spiral stair (or stepping onto one) you're kept on its walking
   * line, raised to its tread and turned with it. World x, z; y is eye height. Null: walk as usual.
   */
  step(x: number, z: number, mx: number, mz: number): StairStep | null;
  dispose(): void;
}

export type StairStep = { x: number; z: number; y: number; turn: number };

export interface GreatLibraryOptions {
  /** Where the library's own (0, 0, 0) goes, world space. */
  origin: THREE.Vector3;
  /** The Rotunda door's state, 0 shut .. 1 open. */
  doorOpen: () => number;
  /** The top of that door's arch at u (-1..1 across it). */
  doorTop: (u: number) => number;
  /** Your Steam app ids (SAM only recommends what you don't have). */
  owned: (id: number) => boolean;
  /** Skip the database (previews): the made-up catalog. */
  sample?: boolean;
  reduce?: boolean;
  /** Its clickable things arrive once the shelves are up: hand each to the stage. */
  addToy?: (t: Toy) => void;
}

// ---- small helpers ----
const BOX = new THREE.BoxGeometry(1, 1, 1);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const ease = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const smooth = (k: number) => k * k * (3 - 2 * k);
const lam = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const basic = (color: string) => new THREE.MeshBasicMaterial({ color });

/** Sam's library models, shrunk (public/models/library). */
const MODELS = {
  desk: 'librariandesk',
  catalog: 'librarycatalog',
  samChair: 'samslibrarydeskchair',
  chair: 'librarychair',
  table: 'librarydesk',
  square: 'librarydesksquare',
  armchair: 'greenleatherchairarms',
  leather: 'leatherchair', // Sam's big club chairs, by the fires
  runner: 'redcarpetlong', // Sam's long red carpet (it stands on end in the file: laid flat on load)
  rug: 'redcirclecarpet', // and the round one, under the librarian's desk
  painting: 'painting', // Sam's painting, over each mantel
  lamp: 'vintagegreendesklab',
  globe: 'globe',
  stair: 'spiralstaircase',
  ladder: 'libraryladder',
  chandelier: 'chandelier1-lit',
  sconce: 'wallsconce-lit',
  bench: 'leatherbench',
  hearth: 'hearth',
  window: 'stainedglass', // Sam's stained glass for the rose window
  // Sam's four busts, one each, at alternate aisle ends
  marine: 'marinebust',
  cube: 'companioncubebust',
  gordon: 'gordonfreemanbust',
  plumbob: 'plumbobbust',
} as const;
type ModelKey = keyof typeof MODELS;
/** A model, flattened to one mesh in its own space, measured. */
type Shape = { geo: THREE.BufferGeometry; mat: THREE.Material; box: THREE.Box3 };
/** How to stand a model: bottom-center at (x, y, z), sized by height, width or depth (hw: a different width, l: a different length, stretched). */
type Put = { h?: number; w?: number; d?: number; hw?: number; l?: number; x?: number; y?: number; z?: number; ry?: number; mx?: boolean };

function loadShape(key: ModelKey, glow = 0): Promise<Shape | null> {
  return loadProp(`${import.meta.env.BASE_URL}models/library/${MODELS[key]}.glb`, { tint: 0xeee6da, snapRes: 0, dither: false }).then((holder) => {
    if (!holder) return null;
    holder.updateMatrixWorld(true);
    let mesh: THREE.Mesh | null = null;
    holder.traverse((o) => {
      if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
    });
    if (!mesh) return null;
    const m = mesh as THREE.Mesh;
    const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
    if (key === 'runner') geo.rotateX(-Math.PI / 2); // its pattern faces +z in the file: face up
    geo.computeBoundingBox();
    const mat = m.material as THREE.MeshLambertMaterial;
    // seen from down the hall, a stair's thin rails sampled one texel each and sparkled as you walked
    if (!glow && mat.map) {
      mat.map.generateMipmaps = true;
      mat.map.minFilter = THREE.LinearMipmapLinearFilter;
      mat.map.needsUpdate = true;
    }
    if (glow && mat.map) {
      // the candles and bulbs: the model's own colors, lit from inside
      mat.emissive = new THREE.Color(0xffd9a0);
      mat.emissiveMap = mat.map;
      mat.emissiveIntensity = glow;
    }
    return { geo, mat, box: geo.boundingBox!.clone() };
  });
}

/** The matrix that stands a shape the way `Put` says. */
function putMatrix(s: Shape, o: Put): THREE.Matrix4 {
  const size = s.box.getSize(new THREE.Vector3());
  const c = s.box.getCenter(new THREE.Vector3());
  const sc = o.h ? o.h / size.y : o.w ? o.w / size.x : (o.d ?? 1) / size.z;
  const sxz = o.hw ? o.hw / size.x : sc;
  const sz = o.l ? o.l / size.z : sxz;
  const m = new THREE.Matrix4().makeTranslation(-c.x, -s.box.min.y, -c.z);
  m.premultiply(new THREE.Matrix4().makeScale(o.mx ? -sxz : sxz, sc, sz));
  m.premultiply(new THREE.Matrix4().makeRotationY(o.ry ?? 0));
  m.premultiply(new THREE.Matrix4().makeTranslation(o.x ?? 0, o.y ?? 0, o.z ?? 0));
  return m;
}

/** The globe, measured in its own width: the ball's center from the model's low corner, its radius, and its pin's tilt. */
const GLOBE = { x: 0.5053, y: 0.9092, z: 0.5005, r: 0.506, pin: new THREE.Vector3(0.4504, 0.8928, 0).normalize() };
/**
 * What holds the globe up, without its ball: anything no further out than the ball's skin goes, and so do the bumps on
 * the skin (it isn't quite round), which are out as far as the arc but not in line with it. The model's own ball can't
 * turn: it has no skin behind the arc, and the bumps stick through it. A round one takes its place, below.
 */
export function globeStand(geo: THREE.BufferGeometry, box: THREE.Box3) {
  const w = box.max.z - box.min.z;
  const center = new THREE.Vector3(GLOBE.x, GLOBE.y, GLOBE.z).multiplyScalar(w).add(box.min);
  const p = geo.getAttribute('position');
  const v = new THREE.Vector3();
  const out = Array.from({ length: p.count }, (_, i) => v.fromBufferAttribute(p, i).distanceTo(center) / w);
  const n = geo.index?.count ?? p.count;
  const keep: number[] = [];
  for (let i = 0; i + 2 < n; i += 3) {
    const tri = [i, i + 1, i + 2].map((k) => geo.index?.getX(k) ?? k);
    const far = Math.max(...tri.map((k) => out[k]));
    const aside = Math.abs(tri.reduce((sum, k) => sum + p.getZ(k), 0) / 3 - center.z) / w;
    if (far >= 0.56 || (far >= 0.513 && aside <= 0.05)) keep.push(...tri);
  }
  const stand = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) stand.setAttribute(name, a);
  stand.setIndex(keep);
  return { stand, center, radius: GLOBE.r * w };
}

/** A book's cloth: its section's color, each its own shade (never down to black: the dark sections read as gaps). */
function clothColor(section: string, i: number): THREE.Color {
  const c = new THREE.Color(sectionColor(section));
  const { h, s, l } = c.getHSL({ h: 0, s: 0, l: 0 });
  return c.setHSL((h + (shelfHash(i, 5) - 0.5) * 0.03 + 1) % 1, Math.max(0, s - 0.18), Math.max(0.035 + shelfHash(i, 6) * 0.02, l - 0.08 + (shelfHash(i, 3) - 0.5) * 0.08));
}

/** Brass plaque, engraved (bay numbers). */
function plaqueMat(text: string, w: number, h: number) {
  const H = 64;
  const W = Math.round((H * w) / h);
  const tex = canvasTexture(W, H, (g) => {
    g.fillStyle = '#b8913e';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#d9b45f';
    g.fillRect(2, 2, W - 4, 3);
    g.strokeStyle = '#4a3410';
    g.lineWidth = 3;
    g.strokeRect(2, 2, W - 4, H - 4);
    g.fillStyle = '#2a1a08';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold ${H * 0.55}px Georgia, serif`;
    g.fillText(text, W / 2, H / 2 + 3, W - 12);
  });
  return lam('#ffffff', { map: tex, emissive: new THREE.Color('#2a1e08') });
}

export function buildGreatLibrary(o: GreatLibraryOptions): GreatLibrary {
  const group = new THREE.Group();
  group.position.copy(o.origin);
  group.name = 'great-library';
  const toys: Toy[] = [];
  const addToy = (t: Toy) => {
    toys.push(t);
    o.addToy?.(t);
  };
  const exitPoint = new THREE.Vector2(0, 1e6);
  const disposables: Array<{ dispose(): void }> = [];
  let alive = true;
  let ready = false;
  /** Up, but not on the graphics card yet: seeing it all for the first time as the doors open is a stutter. */
  const landed: THREE.Object3D[] = [];
  let plan: LibraryPlan | null = null;
  let source: LibrarySource | null = null;

  // the room's materials
  // the drawn woodwork gets grain, run along each board, and a little shadow at the floor (woodGrain.ts)
  const woodM = woodGrain(lam('#5e3b22'), { k: 0.55 });
  const darkM = woodGrain(lam('#3d2617'), { k: 0.45 });
  const wallM = woodGrain(lam('#2c1d13'), { k: 0.25 });
  const shelfM = woodGrain(lam('#4e2f1a'), { k: 0.4, floor: 0 });
  const trimM = woodGrain(lam('#74492a'), { k: 0.45 }); // raised panels and moldings: a shade lighter, so they read
  const gold = lam('#c9a24a', { emissive: new THREE.Color('#2a1e08') });
  const marble = lam('#ece7dc', { emissive: new THREE.Color('#1d1a16') });
  const marbleWall = lam('#e8e2d6');
  disposables.push(woodM, darkM, wallM, shelfM, trimM, gold, marble, marbleWall);
  const box = (p: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
    const b = new THREE.Mesh(BOX, m);
    b.scale.set(w, h, d);
    b.position.set(x, y, z);
    p.add(b);
    return b;
  };
  const tex = (w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, rep?: [number, number]) => {
    const t = canvasTexture(w, h, draw);
    if (rep) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rep[0], rep[1]);
    }
    disposables.push(t);
    return t;
  };

  // ---- the models, loaded once each ----
  const shapes = new Map<ModelKey, Promise<Shape | null>>();
  const shape = (k: ModelKey) => {
    if (!shapes.has(k)) shapes.set(k, loadShape(k, k === 'chandelier' ? 0.55 : k === 'sconce' ? 0.6 : k === 'window' ? 0.95 : 0));
    return shapes.get(k)!;
  };
  /** Pieces that move, hide or answer a click: everything else is drawn together once the hall is up (libraryStill.ts). */
  const moving = new Set<THREE.Object3D>();
  /** One model, placed; `standIn` hides when it lands. Returns the holder (empty until then). */
  const put = (parent: THREE.Object3D, k: ModelKey, p: Put, standIn?: THREE.Object3D) => {
    const holder = new THREE.Group();
    parent.add(holder);
    if (standIn) moving.add(standIn);
    void shape(k).then((s) => {
      if (!s || !alive) return;
      const m = new THREE.Mesh(s.geo, s.mat);
      m.matrixAutoUpdate = false;
      m.matrix.copy(putMatrix(s, p));
      holder.add(m);
      if (ready) landed.push(m);
      if (standIn) standIn.visible = false;
    });
    return holder;
  };
  /**
   * The desk globe, which spins when you give it a push (Sam, 2026-12-23). The stand is the model's; the ball is a round
   * one wearing the model's own map (globe-ball.webp, drawn from its picture), turning on the pin's tilt. Returns its update.
   */
  const globe = (parent: THREE.Object3D, p: Put) => {
    const holder = new THREE.Group();
    parent.add(holder);
    const ball = new THREE.Mesh();
    const base = new THREE.Matrix4();
    const turn = new THREE.Matrix4();
    let angle = 0;
    let speed = 0;
    let told = false;
    const pose = () => {
      ball.matrix.copy(base).multiply(turn.makeRotationY(angle));
      ball.matrixWorldNeedsUpdate = true;
    };
    void shape('globe').then((s) => {
      if (!s || !alive) return;
      const { stand: standGeo, center, radius } = globeStand(s.geo, s.box);
      const map = new THREE.TextureLoader().load(globeBall);
      map.colorSpace = THREE.SRGBColorSpace;
      const skin = new THREE.MeshLambertMaterial({ map, color: 0xeee6da });
      const stand = new THREE.Mesh(standGeo, s.mat);
      ball.geometry = new THREE.SphereGeometry(radius, 32, 20);
      ball.material = skin;
      disposables.push(standGeo, ball.geometry, map, skin);
      stand.matrixAutoUpdate = ball.matrixAutoUpdate = false;
      stand.matrix.copy(putMatrix(s, p));
      // the ball's own up is the pin, and its middle is the ball's
      const z = new THREE.Vector3(0, 0, 1);
      base.makeBasis(new THREE.Vector3().crossVectors(GLOBE.pin, z), GLOBE.pin, z).setPosition(center).premultiply(stand.matrix);
      pose();
      holder.add(stand, ball);
      addToy({
        obj: holder,
        hit: { kind: 'note', label: 'Spin the globe', lines: [] },
        act: () => {
          // push it again and it goes faster, up to a point
          speed = Math.min(16, speed + 8);
          sfx.globe();
          if (told || talkingNow) return;
          told = true;
          speak(["(from the desk) That's from 1994.", "(from the desk) Half of it isn't there anymore."], 'sam');
        },
      });
    });
    return (dt: number) => {
      if (!speed) return;
      angle += speed * dt * (o.reduce ? 0.15 : 1);
      // the pin's friction: a long glide, then it catches
      speed = Math.max(0, speed - (speed * 0.55 + 0.35) * dt);
      pose();
    };
  };
  /** Many of one model: one draw. */
  const putMany = (parent: THREE.Object3D, k: ModelKey, ps: Put[]) => {
    if (!ps.length) return;
    void shape(k).then((s) => {
      if (!s || !alive) return;
      const im = new THREE.InstancedMesh(s.geo, s.mat, ps.length);
      ps.forEach((p, i) => im.setMatrixAt(i, putMatrix(s, p)));
      im.computeBoundingSphere();
      parent.add(im);
      if (ready) landed.push(im);
    });
  };

  // ---- the anteroom: marble, the library's name over its arch, the directory board ----
  // Versailles parquet: one 1.2 m panel a tile, a mitered frame around a lattice of diagonal bands, the
  // diamonds between them laid in short boards that turn from one diamond to the next
  const PANEL = 1.2;
  const PARQ = tex(128, 128, (g) => {
    const img = g.createImageData(128, 128);
    const wood = [
      [92, 58, 32],
      [104, 66, 37],
      [84, 52, 29],
      [98, 62, 35],
    ];
    const band = [128, 84, 46];
    const seam = [44, 27, 15];
    const F = 11; // the frame's width
    const S = 53; // lattice spacing (in x + y and x - y)
    const B = 7; // a band's width
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        let c: number[];
        const e = Math.min(x, y, 127 - x, 127 - y);
        if (e < F) {
          // the frame: boards running along each edge, mitered at the corners, a seam each side
          const along = x - y === 0 || x + y === 127 ? -1 : y < F && y <= x && y <= 127 - x ? x : y > 127 - F && 127 - y <= x && 127 - y <= 127 - x ? x : y;
          c = along < 0 || e === 0 || e === F - 1 ? seam : wood[Math.floor(along / 21) % 4];
          if (e === 1) c = band;
        } else {
          const ix = x - F;
          const iy = y - F;
          const u = (((ix + iy) % S) + S) % S;
          const v = (((ix - iy) % S) + S) % S;
          if (u < B || v < B) {
            // the bands, over and under where they cross
            const over = Math.floor((ix + iy) / S + (ix - iy + 128) / S) % 2 === 0;
            const edge = u === 0 || u === B - 1 || v === 0 || v === B - 1;
            c = edge && !(u < B && v < B && over) ? seam : band;
          } else {
            // a diamond: boards along one diagonal or the other, by which diamond it is
            const di = Math.floor((ix + iy) / S) + Math.floor((ix - iy + 128) / S);
            const run = di % 2 === 0 ? ix + iy : ix - iy + 128;
            const across = di % 2 === 0 ? ix - iy + 128 : ix + iy;
            const plank = Math.floor(across / 5);
            c = across % 5 === 0 ? seam : wood[(plank + Math.floor(run / 17)) % 4];
          }
        }
        const n = ((x * 7 + y * 13) % 5) - 2; // a little grain
        img.data.set([c[0] + n, c[1] + n, c[2] + n, 255], (y * 128 + x) * 4);
      }
    g.putImageData(img, 0, 0);
  });
  // a floor seen at a glance from far off: mipmapped, so the pattern doesn't crawl
  PARQ.minFilter = THREE.LinearMipmapLinearFilter;
  PARQ.generateMipmaps = true;
  const parquet = (w: number, d: number) => {
    const m = lam('#ffffff', { map: PARQ.clone() });
    m.map!.wrapS = m.map!.wrapT = THREE.RepeatWrapping;
    m.map!.repeat.set(w / PANEL, d / PANEL);
    m.map!.needsUpdate = true;
    disposables.push(m, m.map!);
    return m;
  };
  /** A box with the material on its top face only (the gallery: parquet to walk on, dark oak underneath). */
  const onTop = (m: THREE.Material) => [darkM, darkM, m, darkM, darkM, darkM];
  const CHECK = tex(32, 32, (g) => {
    g.fillStyle = '#e6dfd0';
    g.fillRect(0, 0, 32, 32);
    g.fillStyle = '#2b2622';
    g.fillRect(0, 0, 16, 16);
    g.fillRect(16, 16, 16, 16);
  });
  {
    const ante = new THREE.Group();
    group.add(ante);
    const zc = (0.75 + ANTE_Z1) / 2;
    const floorM = lam('#ffffff', { map: CHECK.clone() });
    floorM.map!.wrapS = floorM.map!.wrapT = THREE.RepeatWrapping;
    floorM.map!.repeat.set(ANTE_HW, LIBRARY_ANTEROOM_D / 2);
    floorM.map!.needsUpdate = true;
    disposables.push(floorM, floorM.map!);
    box(ante, ANTE_HW * 2, 0.2, LIBRARY_ANTEROOM_D, floorM, 0, -0.1, zc);
    [-1, 1].forEach((s) => {
      box(ante, 0.3, ANTE_H, LIBRARY_ANTEROOM_D, marbleWall, s * (ANTE_HW + 0.15), ANTE_H / 2, zc);
      // pilasters, a dado and a cornice
      box(ante, 0.12, 0.1, LIBRARY_ANTEROOM_D, gold, s * (ANTE_HW - 0.04), 1.2, zc);
      box(ante, 0.2, 0.3, LIBRARY_ANTEROOM_D, gold, s * (ANTE_HW - 0.08), ANTE_H - 0.2, zc);
      [1.6, LIBRARY_ANTEROOM_D - 1.6].forEach((dz) => box(ante, 0.24, ANTE_H, 0.5, marble, s * (ANTE_HW - 0.1), ANTE_H / 2, 0.75 + dz));
    });
    // a coffered ceiling
    box(ante, ANTE_HW * 2 + 0.6, 0.3, LIBRARY_ANTEROOM_D, darkM, 0, ANTE_H + 0.15, zc);
    for (let k = 1; k < 4; k++) box(ante, ANTE_HW * 2, 0.18, 0.14, gold, 0, ANTE_H - 0.05, 0.75 + (k * LIBRARY_ANTEROOM_D) / 4);
    box(ante, 0.14, 0.18, LIBRARY_ANTEROOM_D, gold, 0, ANTE_H - 0.05, zc);
    // the Rotunda side: the wall around its door is the Rotunda's own; this side gets a plain marble face
    // in one piece, cut to the door's own arch and run in behind its gold trim, so none of the Rotunda's stone shows
    const LAP = 0.07;
    const face = new THREE.Shape();
    face.moveTo(-ANTE_HW, 0);
    face.lineTo(-DOOR_HALF - LAP, 0);
    for (let k = 0; k <= 48; k++) {
      const u = (k / 48) * 2 - 1;
      face.lineTo(u * (DOOR_HALF + LAP), o.doorTop(u) + LAP);
    }
    face.lineTo(DOOR_HALF + LAP, 0);
    face.lineTo(ANTE_HW, 0);
    face.lineTo(ANTE_HW, ANTE_H);
    face.lineTo(-ANTE_HW, ANTE_H);
    face.closePath();
    const faceGeo = new THREE.ExtrudeGeometry(face, { depth: 0.05, bevelEnabled: false });
    disposables.push(faceGeo);
    const faceMesh = new THREE.Mesh(faceGeo, marbleWall);
    faceMesh.position.z = ANTE_Z1 - 0.05;
    ante.add(faceMesh);
    // Sam's tufted leather benches, one along each wall
    [-1, 1].forEach((s) => put(ante, 'bench', { w: 1.5, x: s * (ANTE_HW - 0.45), z: zc, ry: Math.PI / 2 }));
    // the 70s room's tallest plant at each end of them, sized up: there's a lot of wall to fill
    ANTE_PLANTS.forEach(([x, z], k) => {
      void loadProp(`${import.meta.env.BASE_URL}models/props/70s-plant1.glb`, { place: { at: [x, z], height: 3.1, rotateY: k * 2.3 }, tint: 0xffffff }).then((m) => {
        if (!m || !alive) return;
        ante.add(m);
        if (ready) landed.push(m);
      });
    });
  }

  // ---- the front wall and its arch (always there, so the anteroom never looks into nothing) ----
  [-1, 1].forEach((s) => box(group, HW - ARCH_HALF, 10, 0.3, wallM, s * (ARCH_HALF + (HW - ARCH_HALF) / 2), 5, FRONT_Z));
  box(group, ARCH_HALF * 2, 3, 0.3, wallM, 0, 8.5, FRONT_Z);
  // the posts and the gold band stand proud of the wall on both sides (flush faces flickered against it)
  box(group, ARCH_HALF * 2 + 0.4, 0.3, 0.56, gold, 0, 7, FRONT_Z);
  [-1, 1].forEach((s) => box(group, 0.45, 7, 0.56, woodM, s * ARCH_HALF, 3.5, FRONT_Z));
  {
    // a round arch in the square opening: oak spandrels under the gold band, a gilt archivolt both sides
    const w = ARCH_HALF - 0.225;
    const cy = 4.45;
    const top = 6.85;
    const sp = new THREE.Shape();
    sp.moveTo(-w, cy);
    sp.lineTo(-w, top);
    sp.lineTo(w, top);
    sp.lineTo(w, cy);
    sp.absarc(0, cy, w, 0, Math.PI, false);
    const spGeo = new THREE.ExtrudeGeometry(sp, { depth: 0.3, bevelEnabled: false, curveSegments: 20 });
    const spM = woodGrain(lam('#5e3b22'), { k: 0.5, floor: 0 });
    disposables.push(spGeo, spM);
    const spandrel = new THREE.Mesh(spGeo, spM);
    spandrel.position.set(0, 0, FRONT_Z - 0.15);
    group.add(spandrel);
    const archGeo = new THREE.TorusGeometry(w - 0.02, 0.06, 4, 24, Math.PI);
    disposables.push(archGeo);
    [FRONT_Z - 0.17, FRONT_Z + 0.17].forEach((z) => {
      const a = new THREE.Mesh(archGeo, gold);
      a.position.set(0, cy, z);
      group.add(a);
    });
    // a keystone
    box(group, 0.36, 0.5, 0.4, trimM, 0, cy + w - 0.05, FRONT_Z);
  }
  // until the shelves are laid out: a dark curtain in the arch
  const curtain = box(group, ARCH_HALF * 2, 7, 0.05, lam('#3a0f14'), 0, 3.5, FRONT_Z - 0.2);

  // ---- the hall, once the shelf plan is in ----
  /** Where each book stands, by its shelf place (library frame). */
  let bookAts: THREE.Matrix4[] = [];
  const runs: Run[] = [];
  const bays: Array<{ z0: number; z1: number; first: number; last: number }> = [];
  let END = -28;
  let ZF = -0.5;
  let ZS = -9;
  let ZB = -18.2;
  let DZ = -5.1;
  const CHANDELIERS = () => [DZ + 0.5, (ZS + ZB) / 2, (ZB + END) / 2 + 1];
  let FIRE_Z = -20;
  let GAP_Z = -22;
  const READING: number[] = [];
  let STAIRS: Stair[] = [];
  const ladders: THREE.Group[] = [];
  const colliders: Array<[number, number, number, number]> = []; // floor rects [x0, x1, z0, z1]
  const posts: Array<[number, number, number]> = []; // floor circles [x, z, r]
  let glowBox: THREE.Mesh | null = null;
  let samClerk: ClerkController | null = null;
  /** Where SAM's eyes go when she isn't talking to you: her screen (library frame). */
  const samScreen = new THREE.Vector3(1, 1.1, -3);
  const lookW = new THREE.Vector3();
  const fires: Array<{ m: THREE.Mesh; h: number; x: number; k: number }> = [];
  const spinners: THREE.Group[] = [];
  let spinGlobe: ((dt: number) => void) | null = null;
  /** SAM at her keyboard: seconds to the next key, and how many she's got left before she stops to read. */
  const typing = { next: 1.5, left: 0 };
  const firesAt: Array<[number, number]> = [];
  let ceiling: Ceiling | null = null;
  let doorT = 0;
  let doorTarget = 0;
  let pocket: THREE.Group | null = null;
  let spine: THREE.Mesh | null = null;
  const bookTitle = new Map<number, string>();

  const assemble = (p: LibraryPlan) => {
    plan = p;
    const total = p.total;
    // how long the hall has to be: the back bays grow 3.2 m at a time until everything fits
    // (each section starts a fresh shelf, so allow a shelf each)
    const fb = 3;
    const need = total * 1.05 + 11 * 30;
    const capFor = (LB: number) => {
      const bb = Math.max(2, Math.round(LB / 3.2));
      const bl2 = LB / bb;
      return (
        -2 * 2 * ROWS * (PITCH - 0.2) * PER_M - // window bays (every other stack bay's gallery)
        2 * 2 * ROWS * (bl2 - 0.2) * PER_M - // fireplace/painting + back window
        0 +
        2 * 2 * ROWS * (FRONT - fb * 0.2) * PER_M +
        2 * ROWS * NST * (PITCH - 0.2) * PER_M +
        2 * ROWS * NST * (PITCH - SD - 0.14) * PER_M +
        2 * NST * 2 * SROWS * (SLEN - 0.12) * PER_M +
        2 * 2 * ROWS * (LB - bb * 0.2) * PER_M +
        2 * 2 * ROWS * 10 * PER_M
      );
    };
    // at least five back bays: the long tables, the fires, the reading room and the back stairs
    let LB = 16; // five back bays: the fires, the long tables and the reading room by the way out
    while (capFor(LB) < need && LB < 80) LB += 3.2;
    const bb = Math.max(2, Math.round(LB / 3.2));
    const bl2 = LB / bb;
    ZF = -0.5;
    ZS = ZF - FRONT;
    ZB = ZS - NST * PITCH;
    END = ZB - LB;
    const L = -END;
    DZ = ZF - 4.2;
    FIRE_Z = ZB - bl2 / 2;
    // the reading room's rows, from the way out forward: up to four, clear of the fireside
    READING.length = 0;
    for (let k = 0, z = END + 5.7; k < 4 && z + 1.2 <= FIRE_Z - 2.55; k++, z += 2.5) READING.push(z);
    GAP_Z = (FIRE_Z - 1.55 + (READING.length ? READING[READING.length - 1] + 1.2 : END + 5)) / 2;
    const BACKBAY = fb + NST + bb + 1;
    const bl = FRONT / fb;
    bays.length = 0;
    bays.push({ z0: 0, z1: 0, first: -1, last: -1 });
    for (let k = 0; k < fb; k++) bays.push({ z0: ZF - k * bl, z1: ZF - (k + 1) * bl, first: -1, last: -1 });
    for (let k = 0; k < NST; k++) bays.push({ z0: ZS - k * PITCH, z1: ZS - (k + 1) * PITCH, first: -1, last: -1 });
    for (let k = 0; k < bb; k++) bays.push({ z0: ZB - k * bl2, z1: ZB - (k + 1) * bl2, first: -1, last: -1 });
    bays.push({ z0: END + 1.6, z1: END, first: -1, last: -1 });

    const hall = new THREE.Group();
    group.add(hall);
    curtain.visible = false;

    // shell: floor, walls, vault, ribs, frescoes, rose window
    const floorM = parquet(HW * 2, FRONT_Z - (END - 0.5));
    // the parquet stops at the front wall (it used to run on under the anteroom's tiles, both at y = 0)
    box(hall, HW * 2, 0.2, FRONT_Z - (END - 0.5), floorM, 0, -0.1, (FRONT_Z + END - 0.5) / 2);
    // Sam's red carpets, drawn out long: from the Rotunda's door through the anteroom and the arch to the
    // round one under the desk; down the stacks' middle aisle; down the reading room's aisle to the way out
    const carpet = (z0: number, z1: number, w: number) => put(hall, 'runner', { h: 0.02, hw: w, l: z0 - z1, z: (z0 + z1) / 2, y: 0.004 });
    carpet(ANTE_Z1 - 0.25, DZ + 3.0, 1.6);
    carpet(ZS - 0.1, ZB + 0.1, 1.6);
    [-1, 1].forEach((s) => box(hall, 0.3, 10, L + 2, wallM, s * (HW + 0.15), 5, -L / 2 + 0.5));
    box(hall, HW * 2, 10, 0.3, wallM, 0, 5, END - 0.6);
    const vaultM = lam('#3a2315', { side: THREE.BackSide });
    disposables.push(vaultM);
    const vaultGeo = new THREE.CylinderGeometry(HW + 0.1, HW + 0.1, L + 2, 32, 1, true, Math.PI / 2, Math.PI);
    disposables.push(vaultGeo);
    const vault = new THREE.Mesh(vaultGeo, vaultM);
    vault.rotation.x = Math.PI / 2;
    vault.position.set(0, 10, -L / 2 + 0.5);
    hall.add(vault);
    const capGeo = new THREE.CircleGeometry(HW + 0.1, 28, 0, Math.PI);
    disposables.push(capGeo);
    [END - 0.6, 0.7].forEach((zz) => {
      const e = new THREE.Mesh(capGeo, wallM);
      e.position.set(0, 10, zz);
      e.rotation.y = zz > 0 ? Math.PI : 0;
      hall.add(e);
    });
    [-1, 1].forEach((s) => {
      box(hall, 0.5, 0.35, L, woodM, s * 6.75, 9.75, -L / 2);
      box(hall, 0.55, 0.08, L, gold, s * 6.72, 9.95, -L / 2);
    });
    const ribGeo = new THREE.TorusGeometry(HW, 0.12, 4, 28, Math.PI);
    disposables.push(ribGeo);
    const ribZ: number[] = [];
    for (let z = ZF; z > END; z -= 3.2) {
      const rb = new THREE.Mesh(ribGeo, gold);
      rb.position.set(0, 10, z);
      hall.add(rb);
      ribZ.push(z);
    }
    // the painted sky over the whole vault (the player's own time of day and of year), the cove and cornice
    // under it, and the great clock and the name over the door
    ceiling = buildLibraryCeiling({ hall, HW, z0: FRONT_Z - 0.15, z1: END - 0.45, ribs: ribZ, hangers: CHANDELIERS(), ARCH_HALF, END, woodM, gold, disposables, colliders });
    {
      // the rose window over the back wall, in stained glass: a petal for every genre section in its
      // spines' color, round an open book (ours, not anyone's logo)
      const names = [...new Set(p.runs.map((r) => r.section))];
      const glass = tex(256, 256, (g, w) => {
        const c = w / 2;
        const lead = '#1a1008';
        const lit = (hex: string, k: number) => {
          const col = new THREE.Color(hex);
          col.offsetHSL(0, 0.15, 0.18 + k * 0.08);
          return `#${col.getHexString()}`;
        };
        g.fillStyle = lead;
        g.fillRect(0, 0, w, w);
        const n = Math.max(8, names.length);
        // outer ring of small roundels, petals, an inner ring, the center
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * Math.PI * 2 - Math.PI / 2;
          const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
          const am = (a0 + a1) / 2;
          const hex = sectionColor(names[i % names.length]);
          // the petal: a pointed arch from the inner ring out to the rim
          g.beginPath();
          g.moveTo(c + Math.cos(a0) * 44, c + Math.sin(a0) * 44);
          g.quadraticCurveTo(c + Math.cos(a0) * 96, c + Math.sin(a0) * 96, c + Math.cos(am) * 112, c + Math.sin(am) * 112);
          g.quadraticCurveTo(c + Math.cos(a1) * 96, c + Math.sin(a1) * 96, c + Math.cos(a1) * 44, c + Math.sin(a1) * 44);
          g.closePath();
          g.fillStyle = lit(hex, 0);
          g.fill();
          g.lineWidth = 4;
          g.strokeStyle = lead;
          g.stroke();
          // a lighter pane inside each petal, leaded across
          g.beginPath();
          g.arc(c + Math.cos(am) * 80, c + Math.sin(am) * 80, 9, 0, 7);
          g.fillStyle = lit(hex, 1.6);
          g.fill();
          g.stroke();
          g.beginPath();
          g.moveTo(c + Math.cos(am) * 50, c + Math.sin(am) * 50);
          g.lineTo(c + Math.cos(am) * 71, c + Math.sin(am) * 71);
          g.lineWidth = 2;
          g.stroke();
          // the roundel between petals at the rim
          g.beginPath();
          g.arc(c + Math.cos(a1) * 114, c + Math.sin(a1) * 114, 9, 0, 7);
          g.fillStyle = i % 2 ? '#e8c35a' : '#8fb6d8';
          g.fill();
          g.lineWidth = 3;
          g.stroke();
        }
        // the inner ring and the center: an open book in gilt on deep blue
        g.beginPath();
        g.arc(c, c, 44, 0, 7);
        g.fillStyle = '#e8c35a';
        g.fill();
        g.lineWidth = 4;
        g.strokeStyle = lead;
        g.stroke();
        g.beginPath();
        g.arc(c, c, 34, 0, 7);
        g.fillStyle = '#23407a';
        g.fill();
        g.stroke();
        g.fillStyle = '#fff1c0';
        g.beginPath();
        g.moveTo(c, c - 6);
        g.quadraticCurveTo(c - 10, c - 13, c - 22, c - 9);
        g.lineTo(c - 22, c + 11);
        g.quadraticCurveTo(c - 10, c + 7, c, c + 14);
        g.quadraticCurveTo(c + 10, c + 7, c + 22, c + 11);
        g.lineTo(c + 22, c - 9);
        g.quadraticCurveTo(c + 10, c - 13, c, c - 6);
        g.fill();
        g.lineWidth = 2;
        g.stroke();
        g.beginPath();
        g.moveTo(c, c - 6);
        g.lineTo(c, c + 14);
        g.stroke();
        // cut the square away outside the rim
        g.globalCompositeOperation = 'destination-in';
        g.beginPath();
        g.arc(c, c, w / 2 - 1, 0, 7);
        g.fill();
        g.globalCompositeOperation = 'source-over';
      });
      glass.magFilter = THREE.LinearFilter;
      glass.minFilter = THREE.LinearFilter;
      const roseM = new THREE.MeshBasicMaterial({ map: glass, transparent: true, alphaTest: 0.5 });
      const roseGeo = new THREE.CircleGeometry(2.3, 32);
      const roseRing = new THREE.TorusGeometry(2.35, 0.14, 4, 24);
      disposables.push(roseM, roseGeo, roseRing);
      const rw = new THREE.Mesh(roseGeo, roseM);
      rw.position.set(0, 13, END - 0.44);
      hall.add(rw);
      // Sam's stained glass fills the window, lit from behind; the genre rose stands in until it lands
      put(hall, 'window', { w: 4.6, y: 13 - 2.3, z: END - 0.43 }, rw);
      const rt = new THREE.Mesh(roseRing, gold);
      rt.position.set(0, 13, END - 0.42);
      hall.add(rt);
    }

    // the gallery: a U along both walls and across the back, with gaps where the four stairs land
    STAIRS = ([-1, 1] as const).flatMap((s) => [
      { s, x: s * GE, z: ZF - 2.2 },
      { s, x: s * GE, z: END + 3.6 },
    ]);
    // the balustrade opens where each top tread meets the gallery, and runs straight into the stair's own
    // posts: its pole behind, its top newel (with the finial) in front; no posts of our own there (Sam)
    const gaps = STAIRS.filter((st) => st.s > 0).map((st) => [st.z - 0.08, st.z + 1.17] as [number, number]);
    const balusters: Array<[number, number, number]> = [];
    const joists: Array<[number, number, number, number]> = []; // x, z, length across x, length along z
    /** The handrail: polished oak on a gilt bead (along z, or along x across the back). */
    const rail = (x: number, z: number, len: number, alongX: boolean) => {
      box(hall, alongX ? len : 0.16, 0.08, alongX ? 0.16 : len, woodM, x, GAL + RAIL_TOP - 0.04, z);
      box(hall, alongX ? len : 0.06, 0.03, alongX ? 0.06 : len, gold, x, GAL + RAIL_TOP - 0.095, z);
    };
    /** The rail's top above GAL at z, on a run that meets a stair at its high end, its low end, or both. */
    const railTop = (z: number, hi: number | null, lo: number | null) => {
      const near = Math.min(hi === null ? 9 : hi - z, lo === null ? 9 : z - lo);
      const u = Math.max(0, 1 - near / RISE);
      return RAIL_TOP + (STAIR_RAIL - RAIL_TOP) * u * u * (3 - 2 * u);
    };
    /** A side run from z0 down to z1, following railTop (short pieces where it rises). */
    const railRun = (x: number, z0: number, z1: number, hi: number | null, lo: number | null) => {
      const cuts = [z0];
      for (let z = z0 - 0.15; z > z1 + 0.01; z -= 0.15) cuts.push(z);
      cuts.push(z1);
      let run = 0;
      for (let i = 0; i < cuts.length - 1; i++) {
        const a = cuts[i], b = cuts[i + 1];
        if (railTop(a, hi, lo) === RAIL_TOP && railTop(b, hi, lo) === RAIL_TOP && i < cuts.length - 2) {
          run += a - b;
          continue;
        }
        if (run > 0) {
          rail(x, a + run / 2, run, false);
          run = 0;
        }
        const ya = railTop(a, hi, lo), yb = railTop(b, hi, lo);
        const len = Math.hypot(a - b, ya - yb) + 0.01;
        const tilt = -Math.atan2(ya - yb, a - b);
        [box(hall, 0.16, 0.08, len, woodM, x, GAL + (ya + yb) / 2 - 0.04, (a + b) / 2), box(hall, 0.06, 0.03, len, gold, x, GAL + (ya + yb) / 2 - 0.095, (a + b) / 2)].forEach((m) => (m.rotation.x = tilt));
      }
    };
    /** A base and two gilt rings for a gallery column. */
    const colTrim = (x: number, z: number) => {
      box(hall, 0.5, 0.3, 0.5, darkM, x, 0.15, z);
      [0.36, GAL - 0.34].forEach((y, k) => {
        const r = new THREE.Mesh(k ? ringTop : ringBase, gold);
        r.rotation.x = Math.PI / 2;
        r.position.set(x, y, z);
        hall.add(r);
      });
    };
    [-1, 1].forEach((s) => {
      const gw = 6.8 - GE;
      box(hall, gw, 0.2, L - 0.4, onTop(parquet(gw, L - 0.4)), s * (GE + gw / 2), GAL, (0.3 + END + 0.3) / 2);
      // the fascia and a gilt bead under it along the gallery's edge, except where a stair's handrail passes
      // under the floor on its last turn (they hung 0.3 m below the floor's edge, into the rail: Sam saw it clip)
      const clear = STAIRS.filter((st) => st.s === s).map((st) => [st.z - 1.45, st.z + 1.35] as [number, number]);
      let ze = 0.3;
      const edge = (z0: number, z1: number) => {
        if (z0 - z1 < 0.01) return;
        box(hall, 0.14, 0.3, z0 - z1, woodM, s * (GE + 0.02), GAL - 0.05, (z0 + z1) / 2);
        box(hall, 0.18, 0.04, z0 - z1, gold, s * (GE + 0.02), GAL - 0.21, (z0 + z1) / 2);
      };
      clear.sort((p2, q) => q[1] - p2[1]).forEach(([a, b]) => {
        edge(ze, b);
        ze = a;
      });
      edge(ze, END + GB);
      let z0 = 0.3;
      let hi: number | null = null;
      const runs: Array<[number, number, number | null, number | null]> = [];
      for (const [a, b] of gaps.concat([[END + GB - 9, END + GB]]).sort((p2, q) => q[1] - p2[1])) {
        const lo = b === END + GB ? null : b;
        if (z0 > b) {
          railRun(s * (GE + 0.02), z0, b, hi, lo);
          runs.push([z0, b, hi, lo]);
        }
        z0 = a;
        hi = a;
      }
      // balusters evenly along each run, the end ones a hand's width clear of the stair's posts (they stood in its pole)
      for (const [a, b, h2, l2] of runs) {
        const za = h2 === null ? -0.3 : a - 0.26;
        const zb = l2 === null ? b + 0.1 : b + 0.26;
        const n = Math.max(1, Math.round((za - zb) / 0.42));
        for (let i = 0; i <= n; i++) {
          const z = za - ((za - zb) * i) / n;
          balusters.push([s * (GE + 0.02), z, railTop(z, h2, l2)]);
        }
      }
      // joists under the gallery, every 0.8 m (not where a stair comes up)
      for (let z = 0.1; z > END + 0.5; z -= 0.8) if (!STAIRS.some((st) => Math.abs(st.z - z) < 1.5)) joists.push([s * (GE + (6.8 - GE) / 2), z, 6.8 - GE - 0.1, 0.12]);
      for (const [a, b2] of [
        [ZF - 4.3, ZS],
        [ZB, END + 2],
      ])
        for (let z = a; z > b2 - 0.1; z -= 3.2) {
          if (STAIRS.some((st) => Math.abs(st.z - z) < 1.7)) continue; // the stair holds the gallery up there
          if (Math.abs(z - FIRE_Z) < 1.75) continue; // nor in the fireside chairs
          const c = new THREE.Mesh(colGeo, woodM);
          c.position.set(s * (GE + 0.1), (GAL - 0.1) / 2, z);
          hall.add(c);
          box(hall, 0.5, 0.16, 0.5, gold, s * (GE + 0.1), GAL - 0.18, z);
          colTrim(s * (GE + 0.1), z);
          posts.push([s * (GE + 0.1), z, 0.24]);
        }
    });
    box(hall, 13.2, 0.2, GB - 0.3, onTop(parquet(13.2, GB - 0.3)), 0, GAL, END + 0.3 + (GB - 0.3) / 2);
    box(hall, GE * 2, 0.3, 0.14, woodM, 0, GAL - 0.05, END + GB);
    box(hall, GE * 2, 0.04, 0.18, gold, 0, GAL - 0.21, END + GB);
    rail(0, END + GB, GE * 2, true);
    for (let x = -(GE - 0.2); x < GE - 0.1; x += 0.42) balusters.push([x, END + GB, RAIL_TOP]);
    for (let x = -(GE - 0.5); x < GE; x += 0.8) joists.push([x, END + 0.3 + (GB - 0.3) / 2, 0.12, GB - 0.4]);
    [-1, 1].forEach((s) => {
      const c = new THREE.Mesh(colGeo, woodM);
      c.position.set(s * (GE + 0.1), (GAL - 0.1) / 2, END + GB);
      hall.add(c);
      colTrim(s * (GE + 0.1), END + GB);
      posts.push([s * (GE + 0.1), END + GB, 0.24]);
    });
    {
      // turned balusters, all in one draw
      const im = new THREE.InstancedMesh(balGeo, woodM, balusters.length);
      balusters.forEach(([x, z, top], i) => im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, GAL + 0.1, z).multiply(new THREE.Matrix4().makeScale(1, (top - 0.2) / 0.9, 1))));
      hall.add(im);
      const jm = new THREE.InstancedMesh(BOX, darkM, joists.length);
      joists.forEach(([x, z, w, d], i) => jm.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, GAL - 0.19, z).multiply(new THREE.Matrix4().makeScale(w, 0.16, d))));
      hall.add(jm);
    }
    STAIRS.forEach((st) => {
      // a stand-in spiral until Sam's stair lands
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, GTOP, 6), woodM);
      stand.position.set(st.x, GTOP / 2, st.z);
      hall.add(stand);
      // the top tread is 0.745 of the model's height up; you walk up it (step(), below)
      put(hall, 'stair', { h: GTOP / 0.745, hw: 2.6, x: st.x, z: st.z, mx: st.s < 0, ry: (-st.s * STAIR_ROT * Math.PI) / 180 }, stand);
      posts.push([st.x, st.z, 1.32]);
    });

    // the librarian's desk inside the arch, on the floor: a ring with its open side to the back, SAM seated
    // just behind the front counter (her head and shoulders over it), and the card catalog standing clear
    // behind the desk's ends. Measured off Sam's desk: the ring is 0.58 / 0.95 of its half-width (in / out),
    // its center 0.12 of the width behind the box's middle, 0.43 tall in 1.90 wide.
    const DESK_W = 4.8;
    const dk = DESK_W / 1.9;
    const ringZ = DZ + 0.2;
    const deskZ = ringZ + 0.12 * dk;
    const deskStand = box(hall, DESK_W * 0.9, 1.0, 1.0, woodM, 0, 0.5, ringZ + 0.76 * dk);
    const deskH = put(hall, 'desk', { w: DESK_W, z: deskZ, ry: Math.PI }, deskStand);
    const DTOP = 0.43 * dk;
    // the counter's working surface is lower than the desk's raised ends: 0.767 of its height (measured off the model)
    const COUNTER_Y = 0.767 * DTOP;
    const SAM_Z = ringZ + 0.58 * dk - 0.45; // her knees just under the counter's inside edge
    put(hall, 'rug', { h: 0.03, hw: 5.8, z: ringZ, y: 0.006 });
    [-1, 1].forEach((sx) => put(hall, 'lamp', { h: 0.5, x: sx * 0.54 * dk, y: COUNTER_Y, z: ringZ + 0.47 * dk, ry: Math.PI }));
    // her computer: the store's old beige PC on the counter, front right, turned to her chair. She minds it
    // between customers and looks up at you when you talk to her (update(), below).
    const pcAt = { x: 0.8, z: ringZ + Math.sqrt(Math.max(0, (0.76 * dk) ** 2 - 1.05 ** 2)) };
    void loadProp(`${import.meta.env.BASE_URL}models/props/oldpc.glb`, {
      place: { at: [pcAt.x, pcAt.z], height: 0.42, y: COUNTER_Y, rotateY: Math.atan2(-pcAt.x, SAM_Z - pcAt.z) + PC_TURN },
      tint: 0xeee6da,
    }).then((m) => {
      if (!m || !alive) return;
      hall.add(m);
    });
    samScreen.set(pcAt.x, COUNTER_Y + 0.27, pcAt.z);
    put(hall, 'samChair', { h: 1.1, z: SAM_Z - 0.06 });
    const backEnd = deskZ - 0.806 * dk; // where the ring's two ends stop
    const CAT_W = 4.0;
    const catZ = backEnd - 0.4 - (0.57 * CAT_W) / 1.9 / 2; // a hand's breadth between desk and catalog
    put(hall, 'catalog', { w: CAT_W, z: catZ });
    colliders.push([-0.95 * dk, 0.95 * dk, catZ - 0.65, ringZ + 0.95 * dk]);
    samClerk = createClerk(undefined, { url: SAM_MODEL_URL });
    samClerk.holder.position.set(0, 0, SAM_Z);
    samClerk.setMode('seated');
    hall.add(samClerk.holder);
    addToy({
      obj: samClerk.holder,
      hit: { kind: 'lib-sam' },
      active: () => ready,
      focus: () => (talkingNow ? samView() : null),
      release: () => {
        controls.talking(false);
        controls.onWalkAway?.();
      },
    });
    addToy({ obj: deskH, hit: { kind: 'lib-sam' }, active: () => ready });

    // the back: two long tables down the middle (an armchair at each head); by each fireplace Sam's two big
    // leather chairs turned to the fire, the square table behind them; nearer the way out a reading room,
    // rows of long tables either side of a middle aisle, green lamps and four chairs to a table; the globe on a fireside table
    {
      const [tables, lamps, chairs, leathers]: Put[][] = [[], [], [], []];
      const tz = ZB - 2.1;
      [-1, 1].forEach((sx) => {
        tables.push({ h: 0.78, x: sx * 0.53, z: tz, ry: Math.PI / 2 });
        [-0.6, 0.6].forEach((z2) => {
          lamps.push({ h: 0.42, x: sx * 0.53, y: 0.78, z: tz + z2, ry: (sx * Math.PI) / 2 });
          chairs.push({ h: 1.0, x: sx * 1.5, z: tz + z2, ry: (-sx * Math.PI) / 2 });
        });
        put(hall, 'armchair', { h: 1.05, z: tz + sx * 1.58, ry: sx > 0 ? Math.PI : 0 });
      });
      colliders.push([-1.9, 1.9, tz - 2.0, tz + 2.0]);
      [-1, 1].forEach((s) => {
        const zf = FIRE_Z;
        [-1, 1].forEach((sz) => leathers.push({ h: 1.05, x: s * 5.05, z: zf + sz * 1.05, ry: Math.atan2(s * 0.64, -sz * 0.77) }));
        put(hall, 'square', { h: 0.78, x: s * 4.15, z: zf });
        // the globe on the left fire's table (it's a desk globe), a green lamp on the right one's
        if (s < 0) spinGlobe = globe(hall, { h: 0.55, x: s * 4.15, y: 0.78, z: zf, ry: 0.5 });
        else lamps.push({ h: 0.4, x: s * 4.15, y: 0.78, z: zf, ry: (-s * Math.PI) / 2 });
        colliders.push(s < 0 ? [-6.3, -3.65, zf - 1.55, zf + 1.55] : [3.65, 6.3, zf - 1.55, zf + 1.55]);
      });
      READING.forEach((rz) =>
        [-1, 1].forEach((s) => {
          const cx = s * 2.42;
          tables.push({ h: 0.78, x: cx, z: rz });
          [-0.55, 0.55].forEach((dx, k) => {
            lamps.push({ h: 0.42, x: cx + dx, y: 0.78, z: rz, ry: k ? Math.PI : 0 });
            [-1, 1].forEach((sz) => chairs.push({ h: 1.0, x: cx + dx, z: rz + sz * 0.83, ry: sz > 0 ? Math.PI : 0 }));
          });
          colliders.push(s < 0 ? [-3.7, -1.15, rz - 1.2, rz + 1.2] : [1.15, 3.7, rz - 1.2, rz + 1.2]);
        }),
      );
      putMany(hall, 'table', tables);
      putMany(hall, 'lamp', lamps);
      putMany(hall, 'chair', chairs);
      putMany(hall, 'leather', leathers);
      if (READING.length) carpet(READING[READING.length - 1] + 1.6, END + 0.9, 1.4);
    }

    // ---- shelving: carcasses first, books once every run is known ----
    const makeCase = (c: { x: number; y: number; z: number; ry?: number; len: number; h: number; rows: number; two?: boolean; crown?: boolean; bay: number; side: -1 | 0 | 1; kind: ShelfKind; ord: number }) => {
      const g = new THREE.Group();
      g.position.set(c.x, c.y, c.z);
      g.rotation.y = c.ry ?? 0;
      hall.add(g);
      const d = c.two ? 0.7 : 0.42;
      const rh = c.h / c.rows;
      box(g, c.len, c.h, c.two ? 0.06 : 0.05, darkM, 0, c.h / 2, c.two ? 0 : -d / 2 + 0.03);
      box(g, 0.1, c.h, d + 0.04, woodM, -c.len / 2, c.h / 2, 0);
      box(g, 0.1, c.h, d + 0.04, woodM, c.len / 2, c.h / 2, 0);
      for (let r = 0; r <= c.rows; r++) box(g, c.len, 0.035, d, r === 0 || r === c.rows ? woodM : shelfM, 0, r * rh, 0);
      // a plinth down to the floor it stands on (the floor, or the gallery's), so no case floats
      const under = c.y > 2 ? c.y - (GAL + 0.1) : c.y;
      if (under > 0.005) box(g, c.len + 0.2, under + 0.01, d + 0.04, darkM, 0, -under / 2, 0.02);
      if (c.two)
        ([-1, 1] as const).forEach((e) => {
          // the stack's ends: a raised panel each side of the press mark, and a toe at the floor
          const x = e * (c.len / 2 + 0.065);
          box(g, 0.03, 0.07, d - 0.06, trimM, x, c.h - 0.2, 0);
          box(g, 0.03, 0.07, d - 0.06, trimM, x, 0.3, 0);
          box(g, 0.03, 0.07, d - 0.06, trimM, x, c.h * 0.5 - 0.35, 0);
          [-1, 1].forEach((sz) => box(g, 0.03, c.h - 0.43, 0.07, trimM, x, (c.h - 0.2 + 0.3) / 2, (sz * (d - 0.06)) / 2 - (sz * 0.035)));
          box(g, 0.16, 0.16, d + 0.1, darkM, e * (c.len / 2 + 0.03), 0.08, 0);
        });
      if (c.crown) {
        // a molded crown: oak, a gilt band round its edge (not across the top: seen from the gallery, a
        // gold lid read as a yellow slab), a dark oak cap
        box(g, c.len + 0.2, 0.22, d + 0.16, woodM, 0, c.h + 0.11, 0);
        box(g, c.len + 0.24, 0.045, d + 0.2, gold, 0, c.h + 0.2, 0);
        box(g, c.len + 0.3, 0.05, d + 0.26, darkM, 0, c.h + 0.245, 0);
      }
      runs.push({ g, len: c.len, rows: c.rows, rh, two: !!c.two, d, bay: c.bay, ord: c.ord, side: c.side, level: c.y > 2 ? 'gallery' : 'floor', kind: c.kind, x: c.x, z: c.z, first: -1, last: -1, slots: [] });
    };
    const wallRun = (s: -1 | 1, z: number, len: number, base: number, bay: number) =>
      makeCase({ x: s * WX, y: base, z, ry: (-s * Math.PI) / 2, len, h: ROWS * RH, rows: ROWS, bay, side: s, kind: 'wall', ord: (s < 0 ? 0 : 3) + (base > 1 ? 2 : 0) });
    const sconces: Put[] = [];
    const pilaster = (s: -1 | 1, z: number) => {
      box(hall, 0.34, 9.5, 0.3, woodM, s * 6.68, 4.75, z);
      box(hall, 0.42, 0.45, 0.38, darkM, s * 6.68, 0.225, z);
      box(hall, 0.4, 0.08, 0.36, trimM, s * 6.68, 9.33, z);
      // two flutes up each story's face
      [-1, 1].forEach((f) =>
        [
          [0.6, 4.35],
          [5.0, 9.2],
        ].forEach(([y0, y1]) => box(hall, 0.02, y1 - y0, 0.03, darkM, s * 6.505, (y0 + y1) / 2, z + f * 0.07)),
      );
      box(hall, 0.4, 0.14, 0.36, gold, s * 6.68, 9.45, z);
      box(hall, 0.4, 0.1, 0.36, gold, s * 6.68, 4.55, z);
      [2.7, GAL + 2.5].forEach((y) => sconces.push({ h: 0.5, x: s * 6.42, y, z, ry: (-s * Math.PI) / 2 }));
    };
    const glassM = basic('#cfe0f0');
    disposables.push(glassM);
    const windowBay = (s: -1 | 1, z: number, len: number) => {
      const g = new THREE.Group();
      g.position.set(s * 6.9, HI, z);
      g.rotation.y = (-s * Math.PI) / 2;
      hall.add(g);
      const H = ROWS * RH;
      const w = len - 0.5;
      const r = w / 2;
      const rect = H - 0.45 - r;
      box(g, len, H, 0.06, woodM, 0, H / 2, -0.12);
      // the glass: one arched pane, the view out (under the library's own sky) spread over all of it
      const pane = new THREE.Shape();
      pane.moveTo(-r, 0);
      pane.lineTo(r, 0);
      pane.lineTo(r, rect);
      pane.absarc(0, rect, r, 0, Math.PI, false);
      pane.lineTo(-r, 0);
      const paneGeo = new THREE.ShapeGeometry(pane, 12);
      const uv = paneGeo.attributes.uv as THREE.BufferAttribute;
      const pos = paneGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + r) / (2 * r), pos.getY(i) / (rect + r));
      disposables.push(paneGeo);
      const glass = new THREE.Mesh(paneGeo, ceiling?.windowGlass(s) ?? glassM);
      glass.position.set(0, 0.2, -0.08);
      g.add(glass);
      [-1, 1].forEach((sx) => box(g, 0.16, H - 0.1, 0.22, woodM, sx * (w / 2 + 0.08), (H - 0.1) / 2, 0));
      box(g, w + 0.3, 0.14, 0.32, woodM, 0, 0.14, 0.04);
      box(g, 0.05, rect + r - 0.1, 0.04, gold, 0, 0.2 + (rect + r) / 2, -0.06);
      [0.33, 0.66].forEach((f) => box(g, w, 0.04, 0.04, gold, 0, 0.2 + rect * f, -0.06));
    };
    const LAND = tex(96, 72, (g, W, H) => {
      const gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, '#e9d7a8');
      gr.addColorStop(0.6, '#9fb3b0');
      gr.addColorStop(1, '#4a5a3a');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#3d4a2c';
      g.beginPath();
      g.moveTo(0, H * 0.7);
      g.quadraticCurveTo(W * 0.3, H * 0.45, W * 0.6, H * 0.68);
      g.quadraticCurveTo(W * 0.8, H * 0.5, W, H * 0.62);
      g.lineTo(W, H);
      g.lineTo(0, H);
      g.fill();
    });
    const landM = lam('#ffffff', { map: LAND, emissive: new THREE.Color('#1a1408') });
    disposables.push(landM);
    const framed = (g: THREE.Object3D, w: number, h: number, y: number, z: number) => {
      box(g, w + 0.2, h + 0.2, 0.08, gold, 0, y, z);
      box(g, w, h, 0.02, landM, 0, y, z + 0.05);
    };
    const panel = (g: THREE.Object3D, len: number) => box(g, len, ROWS * RH, 0.06, woodM, 0, (ROWS * RH) / 2 + LO, -0.18);
    const emberM = basic('#ff7a1e');
    const coalM = basic('#ffc04a');
    const logM = lam('#2a170c');
    const sootM = basic('#120804');
    disposables.push(emberM, coalM, logM, sootM);
    const fireplace = (s: -1 | 1, z: number, len: number) => {
      const g = new THREE.Group();
      g.position.set(s * 6.9, 0, z);
      g.rotation.y = (-s * Math.PI) / 2;
      hall.add(g);
      panel(g, len);
      // Sam's hearth (a marble stand-in until it lands), the fire inside it, a painting over the mantel
      const stand = new THREE.Group();
      g.add(stand);
      box(stand, 2.6, 1.6, 0.5, marble, 0, 0.8, 0.1);
      box(stand, 2.9, 0.12, 0.65, marble, 0, 1.66, 0.15);
      box(g, 1.3, 1.3, 0.3, sootM, 0, 0.9, -0.05);
      // a bed of embers, two logs across it, and the flames: pixel-art sprites, each flickering on its own
      box(g, 1.0, 0.05, 0.34, emberM, 0, FIRE_Y + 0.02, 0.1);
      [-0.14, 0.16].forEach((x, k) => box(g, 0.09, 0.07, 0.09, coalM, x, FIRE_Y + 0.06, 0.2 - k * 0.14));
      const log1 = box(g, 0.9, 0.12, 0.12, logM, 0, FIRE_Y + 0.09, 0.05);
      log1.rotation.y = 0.18;
      const log2 = box(g, 0.78, 0.11, 0.11, logM, 0.05, FIRE_Y + 0.18, 0.13);
      log2.rotation.y = -0.3;
      FLAMES.forEach((f, k) => {
        const m = new THREE.Mesh(PLANE, fireMats[k % fireMats.length]);
        m.scale.set(f.w, f.h, 1);
        m.position.set(f.x, FIRE_Y + 0.08 + f.h / 2, 0.08 + f.z);
        m.rotation.y = f.ry;
        g.add(m);
        fires.push({ m, h: f.h, x: f.x, k: k + fires.length });
      });
      firesAt.push([s * 6.6 + o.origin.x, z + o.origin.z]);
      put(g, 'hearth', { w: 2.6, z: 0.24 }, stand);
      // Sam's painting over the mantel (the drawn landscape stands in until it lands)
      const art = new THREE.Group();
      g.add(art);
      framed(art, 1.6, 1.0, 3.55, -0.12);
      put(g, 'painting', { w: 2.0, y: 3.55 - 0.74, z: -0.1, ry: Math.PI }, art); // its canvas faces -z in the file
      colliders.push(s < 0 ? [-6.9, -6.25, z - 1.5, z + 1.5] : [6.25, 6.9, z - 1.5, z + 1.5]);
    };
    const bustSpots: Array<Put & { who: 'marine' | 'cube' | 'gordon' | 'plumbob' }> = [];
    let bayN = 0;
    const stackZ: number[] = [];
    ([-1, 1] as const).forEach((s) => {
      bayN = 0;
      for (let k = 0; k < fb; k++) {
        const z = ZF - (k + 0.5) * bl;
        bayN++;
        wallRun(s, z, bl - 0.2, LO, bayN);
        wallRun(s, z, bl - 0.2, HI, bayN);
        pilaster(s, ZF - k * bl);
      }
      for (let k = 0; k < NST; k++) {
        bayN++;
        const zs = ZS - 0.45 - k * PITCH;
        if (s < 0) stackZ.push(zs);
        makeCase({ x: s * (SX + SLEN / 2), y: 0, z: zs, len: SLEN, h: SROWS * SRH, rows: SROWS, two: true, crown: true, bay: bayN, side: s, kind: 'stack', ord: s < 0 ? 1 : 4 });
        colliders.push(s < 0 ? [-(SX + SLEN + 0.1), -1.15, zs - 0.37, zs + 0.37] : [1.15, SX + SLEN + 0.1, zs - 0.37, zs + 0.37]);
        wallRun(s, zs - SD / 2 - (PITCH - SD) / 2, PITCH - SD - 0.14, LO, bayN);
        if (k % 2) windowBay(s, ZS - (k + 0.5) * PITCH, PITCH - 0.2);
        else wallRun(s, ZS - (k + 0.5) * PITCH, PITCH - 0.2, HI, bayN);
        pilaster(s, ZS - k * PITCH);
        // Sam's busts, no repeats, with an empty aisle end between: the marine and the cube on the left,
        // Gordon Freeman and the plumbob on the right, at the second and last stacks (the first aisle is
        // left clear, for the way round behind the card catalog)
        const who = k === Math.min(1, NST - 2) ? (s < 0 ? 'marine' : 'gordon') : k === NST - 1 ? (s < 0 ? 'cube' : 'plumbob') : null;
        if (who) bustSpots.push({ x: s * (SX - 0.42), z: zs, ry: (-s * Math.PI) / 2, who });
        sconces.push({ h: 0.5, x: s * 1.88, y: 2.85, z: zs, ry: (-s * Math.PI) / 2 });
      }
      for (let k = 0; k < bb; k++) {
        const z = ZB - (k + 0.5) * bl2;
        bayN++;
        if (k === 0) fireplace(s, z, bl2 - 0.2); // a fireplace each side (Sam's hearth)
        else wallRun(s, z, bl2 - 0.2, LO, bayN);
        if (k === 1) windowBay(s, z, bl2 - 0.2);
        else wallRun(s, z, bl2 - 0.2, HI, bayN);
        pilaster(s, ZB - k * bl2);
      }
      pilaster(s, END + 0.1);
    });
    putMany(hall, 'sconce', sconces);
    // the back wall is shelving too, both levels, around the secret door
    ([-1, 1] as const).forEach((s) =>
      [LO, HI].forEach((base) => makeCase({ x: s * 3.86, y: base, z: END + 0.21, len: 5.48, h: ROWS * RH, rows: ROWS, bay: BACKBAY, side: s, kind: 'back', ord: (s < 0 ? 0 : 3) + (base > 1 ? 1 : 0) })),
    );
    makeCase({ x: 0, y: HI, z: END + 0.21, len: 2.2, h: ROWS * RH, rows: ROWS, bay: BACKBAY, side: 0, kind: 'back', ord: 2 });
    box(hall, 2.2, 0.75, 0.06, woodM, 0, 4.57, END + 0.1);

    // the busts, each on a plinth facing the middle aisle (a plain marble head stands in until each one lands)
    bustSpots.forEach((b) => {
      const g = new THREE.Group();
      g.position.set(b.x!, 0, b.z!);
      g.rotation.y = b.ry!;
      hall.add(g);
      // a plinth a little under waist height, so the busts sit about eye level
      const top = 1.04;
      // an oak pedestal: a base, a paneled shaft, a molded cap with a gilt bead under it
      box(g, 0.68, 0.16, 0.68, darkM, 0, 0.16, 0);
      box(g, 0.56, top - 0.36, 0.56, woodM, 0, 0.24 + (top - 0.36) / 2, 0);
      [-1, 1].forEach((f) => {
        // a raised panel on the two faces you see from the aisles
        box(g, 0.4, 0.04, 0.03, trimM, 0, 0.36, f * 0.29);
        box(g, 0.4, 0.04, 0.03, trimM, 0, top - 0.24, f * 0.29);
        [-1, 1].forEach((sx) => box(g, 0.04, top - 0.6, 0.03, trimM, sx * 0.18, (top - 0.24 + 0.36) / 2, f * 0.29));
      });
      box(g, 0.62, 0.03, 0.62, gold, 0, top - 0.11, 0);
      box(g, 0.7, 0.1, 0.7, darkM, 0, top - 0.05, 0);
      box(g, 0.7, 0.08, 0.7, gold, 0, 0.04, 0);
      const stand = new THREE.Group();
      g.add(stand);
      const torso = new THREE.Mesh(torsoGeo, marble);
      torso.scale.set(1, 0.75, 0.6);
      torso.position.y = top;
      stand.add(torso);
      const neck = new THREE.Mesh(neckGeo, marble);
      neck.position.y = top + 0.28;
      stand.add(neck);
      const head = new THREE.Mesh(headGeo, marble);
      head.scale.set(0.9, 1.15, 1);
      head.position.y = top + 0.48;
      stand.add(head);
      if (b.who === 'plumbob' || b.who === 'cube') {
        // these two hover over the plinth and turn, the plumbob the way it does over a head
        const hover = new THREE.Group();
        const y = top + (b.who === 'cube' ? 0.45 : 0.14); // the cube turns about its middle, 0.2 clear of the plinth
        hover.position.y = y;
        hover.userData.y = y;
        g.add(hover);
        put(hover, b.who, { h: b.who === 'cube' ? 0.5 : 0.7, y: b.who === 'cube' ? -0.25 : 0 }, stand);
        spinners.push(hover);
      } else put(g, b.who, { h: 0.85, y: top }, stand);
    });

    // ---- the books: shelf places in order, bay by bay, a new shelf for each new section ----
    runs.sort((a, b) => a.bay - b.bay || a.ord - b.ord || a.x - b.x);
    const sectionStarts = new Set(p.runs.filter((r, i) => i === 0 || p.runs[i - 1].section !== r.section).map((r) => r.first));
    const sectionOf = (pos: number) => {
      let lo = 0;
      let hi = p.runs.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (p.runs[mid].first <= pos) lo = mid;
        else hi = mid - 1;
      }
      return p.runs[lo];
    };
    const shelved: ShelvedBook[] = [];
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const filler = new THREE.Color('#4a4238');
    const bookends: THREE.Matrix4[] = [];
    const lampAt: THREE.Matrix4[] = [];
    let i = 0;
    runs.forEach((run) => {
      run.g.updateMatrix(); // book matrices are in the library's frame (hall sits at its origin)
      const bay = bays[run.bay];
      const lamps = lampsAlong(run.len);
      const caseTop = run.rows * run.rh;
      for (const f of run.two ? [1, -1] : [1])
        lamps.forEach((x) => lampAt.push(new THREE.Matrix4().makeRotationY(f > 0 ? 0 : Math.PI).setPosition(x, caseTop - 0.02, f * (run.d / 2 + 0.03)).premultiply(run.g.matrix)));
      run.first = i < total ? i : -1;
      if (bay.first < 0 && i < total) bay.first = i;
      for (const f of run.two ? [1, -1] : [1]) {
        const faceSlots: Array<{ first: number; xs: number[] }> = [];
        for (let r = 0; r < run.rows; r++) {
          const row = { first: i, xs: [] as number[] };
          let s = -run.len / 2 + 0.07;
          while (s < run.len / 2 - 0.12) {
            // a new section starts on a fresh shelf, after a bookend
            if (i < total && sectionStarts.has(i) && row.xs.length && i > 0) {
              m4.compose(V(s + 0.04, r * run.rh + 0.03 + 0.14, run.two ? f * 0.17 : -run.d / 2 + 0.18), q, V(0.02, 0.28, 0.2)).premultiply(run.g.matrix);
              bookends.push(m4.clone());
              break;
            }
            const real = i < total;
            const hsh = shelfHash(i + (real ? 0 : 7919), 1);
            const w = 0.035 + hsh * 0.045;
            const h = run.rh * (0.6 + shelfHash(i, 2) * 0.3);
            const zz = run.two ? f * 0.17 : -run.d / 2 + 0.18;
            m4.compose(V(s + w / 2, r * run.rh + 0.03 + h / 2, zz), q, V(w, h, 0.22)).premultiply(run.g.matrix);
            const front = f > 0 ? 1 : -1;
            if (real) {
              const c = clothColor(sectionOf(i).section, i);
              shelved.push({ at: m4.clone(), front, color: lampLit(c, lamps, s + w / 2, caseTop - (r + 0.5) * run.rh) });
            } else shelved.push({ at: m4.clone(), front, color: lampLit(filler.clone().offsetHSL(0, 0, (shelfHash(shelved.length + 1, 4) - 0.5) * 0.05), lamps, s + w / 2, caseTop - (r + 0.5) * run.rh) });
            row.xs.push(s);
            if (real) i++;
            s += w + 0.004;
          }
          faceSlots.push(row);
        }
        run.slots.push(faceSlots);
      }
      run.last = Math.min(i, total) - 1;
      if (run.first < 0 || run.last < run.first) run.first = run.last = -1;
      else bay.last = run.last;
    });
    if (i < total) console.warn(`great library: ${total - i} books didn't fit`);
    const bookM = bindings(lam('#ffffff'));
    disposables.push(bookM);
    bookAts = shelved.map((b) => b.at);
    const { meshes, shapes: bookShapes } = shelvedBooks(shelved, bookM);
    disposables.push(...bookShapes);
    hall.add(...meshes);
    if (bookends.length) {
      const be = new THREE.InstancedMesh(BOX, gold, bookends.length);
      bookends.forEach((m, k) => be.setMatrixAt(k, m));
      be.computeBoundingSphere();
      hall.add(be);
    }

    shelfLamps(lampAt).forEach((m) => {
      disposables.push(m.geometry, m.material as THREE.Material);
      hall.add(m);
    });

    // where a click lands: each run's face, invisible, asked for the book under the point
    const faces = new THREE.Group();
    hall.add(faces);
    group.updateMatrixWorld(true);
    const faceM = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
    disposables.push(faceM);
    runs.forEach((run, ri) => {
      if (run.first < 0) return;
      (run.two ? [1, -1] : [1]).forEach((f, fi) => {
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(run.len, run.rows * run.rh), faceM);
        disposables.push(pl.geometry);
        pl.position.set(0, (run.rows * run.rh) / 2, run.two ? f * 0.3 : run.d / 2 - 0.02);
        pl.userData = { ri, fi };
        run.g.add(pl);
        faces.attach(pl);
      });
    });
    addToy({
      obj: faces,
      hit: { kind: 'lib-book', pos: -1, label: '' },
      hitAt: (h) => {
        const ud = h.object.userData as { ri?: number; fi?: number };
        if (ud.ri == null) return null;
        const pos = bookAt(runs[ud.ri], ud.fi ?? 0, h.point);
        if (pos < 0) return null;
        return { kind: 'lib-book', pos, label: bookTitle.get(pos) ?? spotOf(pos)?.mark ?? 'A book' };
      },
      reach: 11,
      active: () => ready,
    });

    // ---- labels, the way old libraries do it: section names in gilt on the frieze, a press mark
    // (bay number) on every bay and stack, a typed range card in a brass holder on every case ----
    const runLabel = (run: Run) => {
      const a = sectionOf(run.first);
      const b = sectionOf(run.last);
      const la = a.letter;
      const lz = b.letter;
      return { a: a.section, b: b.section, la, lz };
    };
    const cardMat = (run: Run) => {
      const { a, b, la, lz } = runLabel(run);
      const t = canvasTexture(80, 56, (g) => {
        g.fillStyle = '#b8913e';
        g.fillRect(0, 0, 80, 56);
        g.fillStyle = '#7a5a1e';
        g.fillRect(3, 3, 74, 50);
        g.fillStyle = '#f1e6c8';
        g.fillRect(6, 6, 68, 44);
        g.fillStyle = '#d06a5a';
        g.fillRect(6, 17, 68, 1);
        g.fillStyle = '#1b1c22';
        g.textAlign = 'center';
        g.font = 'bold 9px monospace';
        g.fillText(a === b ? sectionShort(a).toUpperCase() : `${sectionShort(a).slice(0, 4).toUpperCase()}/${sectionShort(b).slice(0, 4).toUpperCase()}`, 40, 14, 64);
        g.font = 'bold 17px monospace';
        g.fillText(`${la}–${lz}`, 40, 37);
        g.font = '7px monospace';
        g.fillText(`BAY ${run.bay}`, 40, 47);
      });
      disposables.push(t);
      const m = lam('#ffffff', { map: t, emissive: new THREE.Color('#3a3020') });
      disposables.push(m);
      return m;
    };
    const cardGeo = new THREE.PlaneGeometry(0.3, 0.21);
    disposables.push(cardGeo);
    const card = (run: Run, x: number, y: number, z: number, ry: number) => {
      if (run.first < 0) return;
      const m = new THREE.Mesh(cardGeo, cardMat(run));
      m.position.set(x, y, z);
      m.rotation.y = ry;
      hall.add(m);
    };
    const pressMats = new Map<number, THREE.Material>();
    const press = (n: number, x: number, y: number, z: number, ry: number, w = 0.34, h = 0.22) => {
      if (!pressMats.has(n)) {
        const pm = plaqueMat(String(n), w, h);
        pressMats.set(n, pm);
        disposables.push(pm, pm.map!);
      }
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), pressMats.get(n)!);
      disposables.push(m.geometry);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      hall.add(m);
    };
    for (const run of runs) {
      if (run.kind === 'wall') card(run, run.side * 6.6, run.level === 'gallery' ? HI + 1.45 : 1.55, run.z, (-run.side * Math.PI) / 2);
      else if (run.kind === 'stack') {
        card(run, run.side * 1.86, 2.4, run.z, (-run.side * Math.PI) / 2);
        press(run.bay, run.side * 1.835, SROWS * SRH + 0.11, run.z, (-run.side * Math.PI) / 2, 0.3, 0.18);
      } else card(run, run.x, run.level === 'gallery' ? HI + 1.45 : 1.55, END + 0.33, 0);
    }
    for (let n = 1; n < bays.length - 1; n++) {
      const b = bays[n];
      const zc = (b.z0 + b.z1) / 2;
      ([-1, 1] as const).forEach((s) => press(n, s * 5.13, GAL - 0.04, zc, (-s * Math.PI) / 2));
    }
    press(BACKBAY, 0, GAL - 0.04, END + GB + 0.08, 0);
    // each section's name across the frieze, over the stretch of wall it fills on that side
    {
      const span = new Map<string, { name: string; s: number; a: number; b: number }>();
      const e = new THREE.Vector3();
      runs.forEach((run) => {
        if (run.kind === 'back' || run.first < 0) return;
        for (const pos of [run.first, run.last]) {
          const key = `${sectionOf(pos).section}:${run.side}`;
          e.setFromMatrixPosition(bookAts[pos]);
          const z = e.z;
          const cur = span.get(key) ?? { name: sectionOf(pos).section, s: run.side, a: z, b: z };
          cur.a = Math.max(cur.a, z);
          cur.b = Math.min(cur.b, z);
          span.set(key, cur);
        }
      });
      [-1, 1].forEach((side) => {
        let last = Infinity;
        [...span.values()]
          .filter((sp) => sp.s === side)
          .sort((x, y) => y.a - x.a)
          .forEach((sp) => {
            const name = sp.name.toUpperCase();
            const w = Math.min(Math.max(1.6, sp.a - sp.b), name.length * 0.5 + 0.8);
            const zc = Math.min((sp.a + sp.b) / 2, last - w / 2 - 0.3);
            if (zc - w / 2 < sp.b - 1.5) return;
            gilt(hall, name, w, 0.62, side * 6.43, 9.68, zc, (-side * Math.PI) / 2);
            last = zc - w / 2;
          });
      });
      [-1, 1].forEach((s) => box(hall, 0.12, 0.8, L - 0.4, lam('#26150a'), s * 6.56, 9.68, -L / 2));
    }

    // ---- ladders on the gallery, two a side ----
    const ladder = (s: -1 | 1, z: number) => {
      const g = new THREE.Group();
      const bx = 5.75;
      const h = 4.25;
      g.position.set(s * bx, GAL + 0.1, z);
      const dx = 6.62 - bx;
      g.rotation.z = -s * Math.atan(dx / h);
      hall.add(g);
      const len = Math.hypot(h, dx);
      const rails = new THREE.Group();
      g.add(rails);
      [-0.25, 0.25].forEach((d2) => box(rails, 0.06, len, 0.06, woodM, 0, len / 2, d2));
      put(g, 'ladder', { h: len, ry: Math.PI / 2 }, rails);
      g.userData.s = s;
      ladders.push(g);
    };
    ([-1, 1] as const).forEach((s) => {
      ladder(s, ZF - 5.5);
      ladder(s, ZB - 3);
    });

    // ---- chandeliers: three down the middle; the Backlog's pool light follows you in, the two here stay put ----
    // each on a rod up to its boss on the ridge beam (libraryCeiling)
    CHANDELIERS().forEach((z) => {
      const g = new THREE.Group();
      g.position.set(0, 7.3, z);
      hall.add(g);
      const rod = BEAM_UNDERSIDE - 0.3 - 7.3;
      box(g, 0.05, rod, 0.05, gold, 0, rod / 2, 0);
      put(g, 'chandelier', { w: 2.1, y: -1.1 });
    });
    hallLights[0].position.set(0, 6.6, DZ + 0.5);
    hallLights[1].position.set(0, 6.6, (ZB + END) / 2 + 1);

    // ---- the secret door: one narrow bookcase in the back wall's lower shelves, a pocket door ----
    {
      // behind it: the store's own emergency exit, a fire door in a metal-lined opening with the EXIT sign over it
      // (models/props, the same as the hall's); click it, or walk into it, and you're out front
      const liner = lam('#5d646c');
      const exitWall = END - 0.44;
      disposables.push(liner);
      [-1, 1].forEach((sx) => box(hall, 0.06, 2.2, 0.1, liner, sx * 0.5, 1.1, exitWall + 0.04));
      box(hall, 1.06, 0.06, 0.1, liner, 0, 2.2, exitWall + 0.04);
      const exitDoor = new THREE.Group();
      hall.add(exitDoor);
      const slab = box(exitDoor, 0.94, 2.08, 0.05, lam('#4a5060'), 0, 1.04, exitWall + 0.03);
      void loadProp(`${import.meta.env.BASE_URL}models/props/door-emergency.glb`, { place: { at: [0, exitWall + 0.025], height: 2.08 }, tint: 0xeae6dc }).then((m) => {
        if (!m || !alive) return;
        slab.visible = false;
        exitDoor.add(m);
      });
      const exitSign = new THREE.Group();
      hall.add(exitSign);
      void loadProp(`${import.meta.env.BASE_URL}models/props/exitsign.glb`, { place: { at: [0, exitWall + 0.07], height: 0.18, y: 2.27 }, tint: 0xf4f4f4 }).then((m) => {
        if (m && alive) exitSign.add(m);
      });
      addToy({ obj: exitDoor, hit: { kind: 'front-exit' }, active: () => ready && doorT >= 1 });
      addToy({ obj: exitSign, hit: { kind: 'front-exit' }, active: () => ready && doorT >= 1 });
      const fx = new THREE.Group();
      fx.position.set(0, 0, END + 0.1);
      hall.add(fx);
      const door = new THREE.Group();
      door.position.set(0, 0, END + 0.1);
      hall.add(door);
      pocket = door;
      const DR = 6;
      const fixed: THREE.Matrix4[] = [];
      const moving: THREE.Matrix4[] = [];
      const fixedC: THREE.Color[] = [];
      const movingC: THREE.Color[] = [];
      let seed = 1;
      const shelfRow = (arr: THREE.Matrix4[], cs: THREE.Color[], x0: number, x1: number, r: number) => {
        let x = x0 + 0.03;
        while (x < x1 - 0.07) {
          const w = 0.035 + shelfHash(seed, 8) * 0.045;
          const h = RH * (0.6 + shelfHash(seed, 9) * 0.3);
          arr.push(new THREE.Matrix4().compose(V(x + w / 2, LO + r * RH + 0.03 + h / 2, 0.1), q, V(w, h, 0.22)));
          const sec = p.runs[Math.floor(shelfHash(seed, 10) * p.runs.length)]?.section ?? 'Miscellany';
          cs.push(lampLit(clothColor(sec, seed++), [0], x + w / 2, (10.5 - r) * RH));
          x += w + 0.004;
        }
      };
      for (let r = 0; r < 11; r++) {
        if (r < DR) {
          shelfRow(fixed, fixedC, -1.1, -0.58, r);
          shelfRow(fixed, fixedC, 0.58, 1.1, r);
          shelfRow(moving, movingC, -0.52, 0.52, r);
          [-1, 1].forEach((sx) => box(fx, 0.52, 0.035, 0.42, shelfM, sx * 0.84, LO + r * RH, 0.02));
          box(door, 1.08, 0.035, 0.3, shelfM, 0, LO + r * RH, 0.08);
        } else {
          shelfRow(fixed, fixedC, -1.1, 1.1, r);
          box(fx, 2.2, 0.035, 0.42, shelfM, 0, LO + r * RH, 0.02);
        }
      }
      const top = LO + DR * RH;
      [-1, 1].forEach((sx) => {
        box(fx, 0.52, 4.4, 0.06, darkM, sx * 0.84, 2.3, -0.18);
        box(fx, 0.06, 4.4, 0.42, woodM, sx * 1.07, 2.3, 0.02);
        box(fx, 0.04, top, 0.42, woodM, sx * 0.565, top / 2, 0.02);
        box(door, 0.03, top - 0.02, 0.3, woodM, sx * 0.535, top / 2, 0.08);
      });
      box(fx, 1.1, 4.5 - top, 0.06, darkM, 0, (4.5 + top) / 2, -0.18);
      box(door, 1.08, top - 0.02, 0.04, darkM, 0, top / 2, -0.05);
      (
        [
          [fx, fixed, fixedC],
          [door, moving, movingC],
        ] as Array<[THREE.Group, THREE.Matrix4[], THREE.Color[]]>
      ).forEach(([g, ms, cs]) => {
        const im = new THREE.InstancedMesh(BOX, bookM, ms.length);
        ms.forEach((m, k) => {
          im.setMatrixAt(k, m);
          im.setColorAt(k, cs[k]);
        });
        im.computeBoundingSphere();
        g.add(im);
      });
      const spineM = new THREE.MeshBasicMaterial({ color: 0xffd36a });
      disposables.push(spineM);
      spine = box(door, 0.07, 0.34, 0.24, spineM, 0.3, LO + 4 * RH + 0.2, 0.2);
      addToy({
        obj: spine,
        hit: { kind: 'note', label: 'The oldest one', lines: [] },
        act: () => {
          if (doorTarget) return;
          doorTarget = 1;
          sfx.drawer();
          window.setTimeout(() => sfx.knock(), 900);
        },
        active: () => ready,
      });
    }

    // the glow on whichever spine you're after
    const glowM = new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.85 });
    disposables.push(glowM);
    glowBox = new THREE.Mesh(BOX, glowM);
    glowBox.matrixAutoUpdate = false;
    glowBox.visible = false;
    hall.add(glowBox);

    // the directory board, in the anteroom
    {
      const sections = controls.sections();
      const t = canvasTexture(128, 180, (g) => {
        g.fillStyle = '#2a1a0e';
        g.fillRect(0, 0, 128, 180);
        g.strokeStyle = '#c9a24a';
        g.lineWidth = 3;
        g.strokeRect(3, 3, 122, 174);
        g.fillStyle = '#e8c87a';
        g.textAlign = 'center';
        g.font = 'bold 14px Georgia, serif';
        g.fillText('DIRECTORY', 64, 22);
        g.font = '9px Georgia, serif';
        sections.forEach((sc, k) => {
          g.textAlign = 'left';
          g.fillText(sectionShort(sc.name), 10, 40 + k * 12.5, 70);
          g.textAlign = 'right';
          g.fillText(sc.bays[0] === sc.bays[1] ? `Bay ${sc.bays[0]}` : `Bays ${sc.bays[0]}–${sc.bays[1]}`, 118, 40 + k * 12.5);
        });
      });
      disposables.push(t);
      const dm = lam('#ffffff', { map: t, emissive: new THREE.Color('#3a2a10') });
      disposables.push(dm);
      const board = new THREE.Group();
      board.position.set(-ANTE_HW + 0.08, 0, (0.75 + ANTE_Z1) / 2);
      board.rotation.y = Math.PI / 2;
      group.add(board);
      // hung above the gilt dado rail (y 1.2), not across it
      const BY = 2.3;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.7), dm);
      face.position.set(0, BY, 0.06);
      board.add(face);
      box(board, 1.34, 1.84, 0.08, woodM, 0, BY, 0);
      addToy({ obj: board, hit: { kind: 'lib-directory' }, active: () => ready });
    }

    // everything that stays put, drawn together: its doors showed 2,200 separate pieces at once, a stutter
    [pocket, glowBox, spinners, ladders, toys.map((t) => t.obj), fires.map((f) => f.m)].flat().forEach((q) => q && moving.add(q));
    gatherStill(group, moving);

    ready = true;
    landed.push(group);
  };

  // the fire: four frames of a pixel-art flame side by side, three copies a frame apart so no two flames match
  const FLAME_TEX = canvasTexture(128, 48, (g) => {
    const img = g.createImageData(128, 48);
    for (let f = 0; f < 4; f++)
      for (let y = 0; y < 48; y++)
        for (let x = 0; x < 32; x++) {
          const h = 1 - y / 47; // 0 at the base, 1 at the tip
          const sway = Math.sin(h * 6.5 + f * 1.6) * 0.22 * h + Math.sin(h * 13 + f * 2.9) * 0.08 * h;
          const nx = (x + 0.5 - 16) / 16 - sway;
          const w = 0.95 * Math.pow(1 - h, 0.75) * Math.min(1, (h + 0.08) / 0.2) * (0.85 + 0.15 * Math.sin(f * 2.1 + h * 9));
          // a tongue that breaks off near the top, now and then
          const gap = h > 0.62 && h < 0.7 && (f === 1 || f === 3);
          const k = w > 0 && !gap ? 1 - Math.abs(nx) / w : -1;
          if (k <= 0) continue;
          const c = k > 0.6 && h < 0.72 ? [255, 238, 160] : k > 0.28 ? [255, 158, 42] : [208, 64, 18];
          img.data.set([c[0], c[1], c[2], 255], (y * 128 + f * 32 + x) * 4);
        }
    g.putImageData(img, 0, 0);
  });
  FLAME_TEX.repeat.set(0.25, 1);
  const fireTex = [0, 1, 2].map(() => {
    const t = FLAME_TEX.clone();
    t.needsUpdate = true;
    return t;
  });
  const fireMats = fireTex.map((map) => new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide }));
  const PLANE = new THREE.PlaneGeometry(1, 1);
  /** Where the flames stand in a hearth (its own frame): three tall at the back, two short in front. */
  const FLAMES = [
    { x: -0.3, z: 0, w: 0.46, h: 0.86, ry: 0.25 },
    { x: 0.02, z: 0.01, w: 0.56, h: 1.08, ry: -0.1 },
    { x: 0.32, z: 0, w: 0.44, h: 0.8, ry: -0.3 },
    { x: -0.15, z: 0.09, w: 0.36, h: 0.56, ry: 0.1 },
    { x: 0.18, z: 0.09, w: 0.34, h: 0.5, ry: -0.2 },
  ];
  /** The hearth's firebox floor (Sam's hearth, at 2.6 m wide). */
  const FIRE_Y = 0.3;
  disposables.push(FLAME_TEX, ...fireTex, ...fireMats, PLANE);

  // geometry shared by every copy
  const colGeo = new THREE.CylinderGeometry(0.16, 0.2, GAL - 0.1, 10);
  // a turned baluster, 0.9 m: a square-ish foot, a vase, a neck, a collar
  const balGeo = new THREE.LatheGeometry(
    [
      [0.045, 0],
      [0.045, 0.09],
      [0.03, 0.11],
      [0.03, 0.18],
      [0.05, 0.3],
      [0.056, 0.42],
      [0.042, 0.55],
      [0.022, 0.67],
      [0.032, 0.73],
      [0.026, 0.8],
      [0.045, 0.83],
      [0.045, 0.9],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    6,
  );
  const ringBase = new THREE.TorusGeometry(0.21, 0.035, 4, 12);
  const ringTop = new THREE.TorusGeometry(0.175, 0.03, 4, 12);
  const torsoGeo = new THREE.SphereGeometry(0.34, 12, 6, 0, 6.29, 0, 1.6);
  const neckGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.16, 8);
  const headGeo = new THREE.SphereGeometry(0.16, 12, 8);
  disposables.push(colGeo, balGeo, ringBase, ringTop, torsoGeo, neckGeo, headGeo);
  // two warm lights under the chandeliers: in the scene from the start (adding lights later recompiles every material)
  const hallLights = [0, 1].map(() => {
    const l = new THREE.PointLight(0xffcf8a, 0, 22, 1);
    l.position.set(0, 6.6, -6 - 14 * 0);
    group.add(l);
    return l;
  });

  /** Gilt letters on the dark frieze band (an opaque canvas: cut-out letters vanish at this resolution). */
  function gilt(parent: THREE.Object3D, text: string, len: number, h: number, x: number, y: number, z: number, ry: number) {
    const H = 48;
    const W = Math.min(1024, Math.round((H * len) / h));
    const t = canvasTexture(W, H, (g) => {
      g.fillStyle = '#26150a';
      g.fillRect(0, 0, W, H);
      g.font = `bold ${H * 0.62}px Georgia, serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const spaced = text.split('').join(String.fromCharCode(8202));
      g.fillStyle = '#2a1608';
      g.fillText(spaced, W / 2 + 2, H / 2 + 3, W - 10);
      const gr = g.createLinearGradient(0, 5, 0, H - 5);
      gr.addColorStop(0, '#fff8d8');
      gr.addColorStop(0.5, '#f4cc66');
      gr.addColorStop(1, '#c4902c');
      g.fillStyle = gr;
      g.fillText(spaced, W / 2, H / 2 + 1, W - 10);
    });
    t.magFilter = THREE.LinearFilter;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, h), new THREE.MeshBasicMaterial({ map: t }));
    disposables.push(t, m.geometry, m.material as THREE.Material);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    parent.add(m);
  }

  /** The book a click on run face `fi` at world point `p` lands on (-1: none). */
  function bookAt(run: Run, fi: number, p: THREE.Vector3): number {
    const lp = run.g.worldToLocal(p.clone());
    const row = Math.floor((lp.y - 0.03) / run.rh);
    const face = run.slots[fi];
    if (!face || row < 0 || row >= face.length) return -1;
    const { first, xs } = face[row];
    // two-sided stacks: the far face's x runs the other way round in world, but slots are run-local
    let k = -1;
    for (let j = 0; j < xs.length; j++) if (xs[j] <= lp.x) k = j;
    if (k < 0) return -1;
    const pos = first + k;
    return plan && pos < plan.total ? pos : -1;
  }

  /** Which run, face and row a shelf place is in. */
  function slotOf(pos: number): { run: Run; fi: number; row: number; k: number } | null {
    for (const run of runs) {
      if (run.first < 0 || pos < run.first || pos > run.last) continue;
      for (let fi = 0; fi < run.slots.length; fi++)
        for (let row = 0; row < run.slots[fi].length; row++) {
          const sl = run.slots[fi][row];
          if (pos >= sl.first && pos < sl.first + sl.xs.length) return { run, fi, row, k: pos - sl.first };
        }
    }
    return null;
  }

  function spotOf(pos: number): LibrarySpot | null {
    if (!bookAts.length || !plan || pos < 0 || pos >= plan.total) return null;
    const sl = slotOf(pos);
    if (!sl) return null;
    const local = new THREE.Vector3().setFromMatrixPosition(bookAts[pos]);
    const at = local.clone().add(o.origin);
    const section = sectionFor(pos);
    const side: -1 | 1 = sl.run.side === 0 ? (local.x < 0 ? -1 : 1) : (sl.run.side as -1 | 1);
    const info = { section, bay: sl.run.bay, kind: sl.run.kind, level: sl.run.level, row: sl.row };
    return {
      pos,
      at,
      section,
      bay: sl.run.bay,
      row: sl.row,
      kind: sl.run.kind,
      level: sl.run.level,
      side,
      mark: shelfMark(info),
      said: whereSaid(info),
      // the ladders are for the high shelves on the gallery walls; the low ones you can reach
      fetchable: sl.run.level === 'gallery' && sl.run.kind === 'wall' && sl.row >= 4,
    };
  }
  function sectionFor(pos: number): string {
    if (!plan) return 'Miscellany';
    let best = plan.runs[0];
    for (const r of plan.runs) if (r.first <= pos) best = r;
    return best?.section ?? 'Miscellany';
  }

  // ---- getting you about: a scripted move (walk, stairs, ladder) that has the controls until it ends ----
  type Drive = { curve: THREE.Curve<THREE.Vector3>; k: number; dur: number; look: THREE.Vector3; then?: () => void; ride?: { lad: THREE.Group; z0: number; z1: number; s: -1 | 1; y: number; book: THREE.Vector3 } };
  let drive: Drive | null = null;
  /** 0 on the floor, 1 on the gallery. */
  let level = 0;
  /** Walking a spiral stair: which, and how far along its walking line. */
  let onStair: { st: Stair; p: number } | null = null;
  let talkingNow = false;
  const here = new THREE.Vector3(); // where you are, library frame (eye height)
  const W2L = (w: THREE.Vector3) => w.clone().sub(o.origin);
  const L2W = (l: THREE.Vector3) => l.clone().add(o.origin);
  const hubs = (s: number): Array<[number, number]> => [
    [0, 2],
    [s * 2.4, -1.0],
    [s * 3.8, DZ],
    [s * 2.6, ZS + 0.3],
    [0, ZS - 0.2],
    [0, ZB + 0.6],
    [s * 2.75, ZB - 0.8],
    [s * 2.75, GAP_Z],
    [s * 4.15, GAP_Z - 0.5],
    [s * 4.15, END + 5.0],
  ];
  const floorRoute = (from: THREE.Vector3, to: THREE.Vector3, s: number) => {
    const out: THREE.Vector3[] = [];
    const hs = hubs(s);
    if (from.z > to.z) {
      for (const [x, z] of hs) if (z < from.z - 0.4 && z > to.z + 0.4) out.push(V(x, EYE, z));
    } else for (const [x, z] of hs.slice().reverse()) if (z > from.z + 0.4 && z < to.z - 0.4) out.push(V(x, EYE, z));
    return out;
  };
  /** The whole walk up a stair (or down it), foot to gallery, at eye height. */
  const stairPts = (st: Stair, up: boolean) => {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 20; k++) {
      const q = stairAt(st, (k / 20) * STAIR_LEN);
      pts.push(V(q.x, q.y + EYE, q.z));
    }
    return up ? pts : pts.reverse();
  };
  /** Where you line up for a stair's straight bit (a step short of it, so the walk turns onto it). */
  const stairFoot = (st: Stair) => {
    const q = stairAt(st, 0);
    return V(q.x - q.tx * 0.8, EYE, q.z - q.tz * 0.8);
  };
  const stairFor = (s: number, z: number) => {
    const two = STAIRS.filter((st) => st.s === s);
    return Math.abs(two[0].z - z) < Math.abs(two[1].z - z) ? two[0] : two[1];
  };
  const start = (pts: THREE.Vector3[], look: THREE.Vector3, then?: () => void) => {
    const clean = [pts[0]];
    for (const pt of pts.slice(1)) if (pt.distanceTo(clean[clean.length - 1]) > 0.3) clean.push(pt);
    if (clean.length < 2) clean.push(clean[0].clone().add(V(0, 0, -0.01)));
    const curve = new THREE.CatmullRomCurve3(clean, false, 'centripetal');
    drive = { curve, k: 0, dur: Math.max(1.6, curve.getLength() / 2.6), look, then };
    talkingNow = false;
  };
  function routeTo(sp: LibrarySpot) {
    const from = here.clone();
    const pts = [from];
    const onGal = level === 1;
    const s = sp.side;
    const gy = GTOP + EYE;
    const p = W2L(sp.at);
    let stand: THREE.Vector3;
    if (sp.level === 'gallery') {
      const gz = sp.kind === 'back' ? END + 1.0 : p.z;
      stand = sp.kind === 'back' ? V(p.x, gy, END + 1.05) : V(s * 5.75, gy, p.z);
      if (!onGal) {
        const st = stairFor(s, p.z);
        pts.push(...floorRoute(from, stairFoot(st), s), stairFoot(st), ...stairPts(st, true));
      } else {
        const cs = from.x < 0 ? -1 : 1;
        if (cs !== s) pts.push(V(cs * 5.9, gy, END + 1.0), V(s * 5.9, gy, END + 1.0));
      }
      if (sp.kind === 'back') pts.push(V(s * 5.9, gy, END + 1.0));
      else if (Math.abs(pts[pts.length - 1].z - gz) > 0.5) pts.push(V(s * 5.9, gy, (pts[pts.length - 1].z + gz) / 2));
    } else {
      if (onGal) {
        const cs = from.x < 0 ? -1 : 1;
        const st = stairFor(cs, from.z);
        pts.push(...stairPts(st, false), stairFoot(st));
      }
      const fz = pts[pts.length - 1];
      if (sp.kind === 'stack') {
        const face = slotOf(sp.pos)?.fi === 1 ? -1 : 1;
        const run = slotOf(sp.pos)!.run;
        const az = run.z + face * 1.15;
        const ax = s * Math.min(6.0, Math.max(2.4, Math.abs(p.x)));
        pts.push(...floorRoute(fz, V(0, EYE, az), s), V(0, EYE, az));
        stand = V(ax, EYE, az);
      } else if (sp.kind === 'back') {
        // down the reading room's middle aisle
        pts.push(...floorRoute(fz, V(s * 2.75, EYE, GAP_Z), s), V(s * 2.75, EYE, GAP_Z), V(s * 0.4, EYE, GAP_Z - 0.4), V(s * 0.4, EYE, END + 3.2));
        stand = V(p.x, EYE, END + 1.9);
      } else {
        const inStacks = p.z < ZS && p.z > ZB;
        const lane = inStacks ? 0 : p.z > ZS ? s * 2.4 : s * 4.15;
        pts.push(...floorRoute(fz, V(lane, EYE, p.z), s), V(lane, EYE, p.z));
        const st = STAIRS.find((q2) => q2.s === s && Math.abs(q2.z - p.z) < 1.7);
        stand = st ? V(s * 4.9, EYE, st.z + (p.z > st.z ? 1.75 : -1.75)) : V(s * 5.6, EYE, p.z);
      }
    }
    pts.push(stand);
    const look = p.clone();
    look.y = p.y * 0.55 + stand.y * 0.45;
    return { pts, look };
  }
  function samView() {
    return { eye: L2W(V(0.9, 1.75, DZ + 3.9)), look: L2W(V(0, 1.2, DZ + 0.8)) };
  }

  const controls: LibraryControls = {
    get inside() {
      return inside;
    },
    get ready() {
      return ready;
    },
    get plan() {
      return plan;
    },
    sections() {
      if (!plan) return [];
      const names = [...new Set(plan.runs.map((r) => r.section))];
      return names.map((name) => {
        const first = plan!.runs.find((r) => r.section === name)!.first;
        const last = [...plan!.runs].reverse().find((r) => r.section === name)!;
        const lastPos = last.first + last.books - 1;
        const a = bays.findIndex((b, n) => n > 0 && b.first >= 0 && b.first <= first && b.last >= first);
        const z = bays.findIndex((b, n) => n > 0 && b.first >= 0 && b.first <= lastPos && b.last >= lastPos);
        return { name, color: sectionColor(name), first, bays: [Math.max(1, a), Math.max(1, z, a)] as [number, number] };
      });
    },
    spot: spotOf,
    async book(pos) {
      if (!source) return null;
      const [b] = await source.books(pos, 1);
      if (b) bookTitle.set(pos, b.name);
      return b ?? null;
    },
    search: (q) => source?.search(q) ?? Promise.resolve([]),
    picks: (kind, section) => source?.picks(kind, section) ?? Promise.resolve([]),
    owns: o.owned,
    glow(pos) {
      if (!glowBox || !bookAts.length) return;
      if (pos == null || pos < 0) {
        glowBox.visible = false;
        return;
      }
      const p = new THREE.Vector3();
      const qq = new THREE.Quaternion();
      const sc = new THREE.Vector3();
      bookAts[pos].decompose(p, qq, sc);
      glowBox.matrix.compose(p, qq, sc.multiply(V(1.25, 1.06, 1.08)));
      glowBox.visible = true;
    },
    walkTo(pos, then) {
      const sp = spotOf(pos);
      if (!sp || onStair) return;
      controls.glow(pos);
      const r = routeTo(sp);
      start(r.pts, r.look, then);
    },
    fetch(pos, then) {
      const sp = spotOf(pos);
      if (!sp || !sp.fetchable || onStair) return false;
      controls.glow(pos);
      const p = W2L(sp.at);
      const s = sp.side;
      const lad = ladders.filter((g) => g.userData.s === s).sort((a, b) => Math.abs(a.position.z - p.z) - Math.abs(b.position.z - p.z))[0];
      if (!lad) return false;
      // you're taken up to the gallery first (if you aren't on it), then the ladder rolls you along
      const up = routeTo({ ...sp, kind: 'wall' });
      const foot = V(s * 5.75, GTOP + EYE, lad.position.z + 0.6);
      const pts = level === 1 ? [here.clone(), foot] : [...up.pts.slice(0, -1), foot];
      start(pts, V(s * 6.6, GTOP + 2.2, lad.position.z), () => {
        drive = {
          curve: new THREE.LineCurve3(foot, foot.clone()),
          k: 0,
          dur: 5,
          look: p.clone(),
          then,
          ride: { lad, z0: lad.position.z, z1: p.z + 1.6, s, y: Math.max(GTOP + 1.4, p.y + 0.2), book: p.clone() },
        };
        playClip('ladder');
      });
      return true;
    },
    talking(on) {
      talkingNow = on;
      samClerk?.setMode(on ? 'talk' : 'seated');
    },
    onWalkAway: null,
  };

  // the database (or the sample) first; the hall goes up when the plan's in
  const ownedProbe = o.owned;
  void (o.sample ? loadLibrary('sample') : openLibrary()).then(({ source: src, plan: pl }) => {
    if (!alive) return;
    source = src;
    assemble(pl);
    void ownedProbe;
  });

  // ---- collision, library frame ----
  const claimsLocal = (x: number, z: number) => (z > 0.75 ? z < ANTE_Z1 - 0.15 && Math.abs(x) < ANTE_HW + 0.3 : Math.abs(x) < HW + 0.3 && z > END - 1.2);
  const blockedLocal = (x: number, z: number, r: number) => {
    if (level === 1) {
      // the gallery: along both walls and across the back, behind the balustrade
      const ax = Math.abs(x);
      if (z < END + 0.45 + r || z > 0.3 - r || ax > 6.42 - r) return true;
      return !(ax > GE + 0.16 + r || z < END + GB - 0.05 - r);
    }
    // the anteroom, and the Rotunda wall's thickness at its door
    if (z > 0.75 + r) {
      if (Math.abs(x) > ANTE_HW - r) return true;
      // the benches along the walls
      if (Math.abs(x) > ANTE_HW - 0.8 - r && Math.abs(z - (0.75 + ANTE_Z1) / 2) < 0.8 + r) return true;
      if (ANTE_PLANTS.some(([px, pz]) => Math.hypot(x - px, z - pz) < 0.42 + r)) return true;
      if (z > ANTE_Z1 - 0.15 - r && Math.abs(x) > DOOR_HALF - 0.12 - r) return true;
      return false;
    }
    // the front wall: through the arch only (and not before the shelves are up)
    if (z > FRONT_Z - 0.15 - r) return !ready || Math.abs(x) > ARCH_HALF - 0.23 - r;
    if (!ready) return true;
    if (Math.abs(x) > 6.3 - r) return true;
    // the back wall, or through the bookcase once it's open
    if (z < END + 0.42 + r) return !(doorT > 0.95 && Math.abs(x) < 0.45 - r * 0.5 && z > END - 0.6);
    for (const [x0, x1, z0, z1] of colliders) if (x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1) return true;
    for (const [px, pz, pr] of posts) if (Math.hypot(x - px, z - pz) < pr + r) return true;
    return false;
  };

  let inside = false;
  let prefetchT = 0;
  let fogKept: { near: number; far: number; color: number } | null = null;
  const lib: GreatLibrary = {
    group,
    toys,
    controls,
    exitPoint,
    fires: () => firesAt,
    fresh: () => landed.splice(0),
    claims: (x, z) => claimsLocal(x - o.origin.x, z - o.origin.z),
    blocked: (x, z, r) => blockedLocal(x - o.origin.x, z - o.origin.z, r),
    focus(x, z, env) {
      const lx = x - o.origin.x;
      const lz = z - o.origin.z;
      here.set(lx, onStair ? stairAt(onStair.st, onStair.p).y + EYE : level ? GTOP + EYE : EYE, lz);
      const isIn = claimsLocal(lx, lz) || (lz < ANTE_Z1 + 0.5 && Math.abs(lx) < DOOR_HALF + 0.5 && lz > 0.75);
      // you can see in from the Rotunda while its door is open
      group.visible = isIn || o.doorOpen() > 0.02;
      if (!isIn) {
        level = 0;
        onStair = null;
        hallLights.forEach((l) => (l.intensity = 0));
        if (inside && fogKept) {
          env.fog.near = fogKept.near;
          env.fog.far = fogKept.far;
          env.fog.color.setHex(fogKept.color);
          env.background.setHex(fogKept.color);
        }
        inside = false;
        return false;
      }
      if (!inside) fogKept = { near: env.fog.near, far: env.fog.far, color: env.fog.color.getHex() };
      inside = true;
      // warm and close in here; the pool light follows you down the hall
      env.fog.color.setHex(0x1a110b);
      env.background.setHex(0x1a110b);
      env.fog.near = 22;
      env.fog.far = 60;
      env.pool.intensity = 10;
      env.pool.color.setHex(0xffd6a0);
      env.pool.position.set(x, 7, Math.max(z - 4, o.origin.z + END + 3));
      hallLights.forEach((l) => (l.intensity = 9));
      return true;
    },
    update(dt, t) {
      // SAM looks up at you while you talk to her; otherwise she minds her screen (only while you're in here)
      if (samClerk) {
        if (!inside) samClerk.lookAt(null);
        else samClerk.lookAt(lookW.copy(talkingNow ? here : samScreen).add(o.origin));
      }
      samClerk?.update(dt, t);
      // and types: a burst, a stop to read it back. Louder at the desk, gone by the fireplaces, and she stops to talk
      if (inside && samClerk && !talkingNow && (typing.next -= dt) <= 0) {
        if (typing.left <= 0) {
          typing.left = 6 + Math.floor(Math.random() * 26);
          typing.next = 1.2 + Math.random() * 4.5;
        } else {
          typing.left--;
          const near = 1 / (1 + (here.distanceTo(samScreen) / 3.2) ** 2);
          const big = typing.left === 0 || Math.random() < 0.16;
          if (near > 0.03) sfx.key(near * (0.75 + Math.random() * 0.25), big);
          typing.next = 0.075 + Math.random() * 0.1 + (big ? 0.07 : 0);
        }
      }
      if (inside) spinGlobe?.(dt);
      // titles for the shelves around you, so pointing at a spine can name it (one call per 250 books, kept)
      prefetchT -= dt;
      if (ready && inside && source && prefetchT <= 0) {
        prefetchT = 1.5;
        const src = source;
        runs
          .filter((r) => r.first >= 0 && Math.hypot(r.g.position.x - here.x, r.g.position.z - here.z) < 5)
          .slice(0, 4)
          .forEach((r) =>
            src
              .books(r.first, r.last - r.first + 1)
              .then((bs) => bs.forEach((b) => bookTitle.set(b.pos, b.name)))
              .catch(() => {}),
          );
      }
      spinners.forEach((g, k) => {
        g.rotation.y = t * 0.8 + k;
        g.position.y = g.userData.y + Math.sin(t * 1.6 + k * 2.1) * 0.05;
      });
      if (fires.length && inside) {
        // the flames: each sprite steps through its four frames (out of step with the others), stretches and sways
        fireTex.forEach((tx, k) => (tx.offset.x = (Math.floor(t * 11 + k * 1.7) % 4) / 4));
        fires.forEach((f) => {
          f.m.scale.y = f.h * (0.88 + Math.sin(t * 7.3 + f.k * 1.9) * 0.1 + Math.sin(t * 17 + f.k) * 0.05);
          f.m.position.y = FIRE_Y + 0.08 + f.m.scale.y / 2;
          f.m.position.x = f.x + Math.sin(t * 2.6 + f.k * 2.3) * 0.02;
        });
      }
      if (inside) ceiling?.update(dt);
      if (glowBox?.visible) (glowBox.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(t * 5) * 0.3;
      if (spine) (spine.material as THREE.MeshBasicMaterial).color.setHex(Math.sin(t * 4) > 0 ? 0xffd36a : 0xffe7a0);
      if (pocket && doorT !== doorTarget) {
        doorT = Math.min(1, doorT + dt / (o.reduce ? 0.6 : 1.6));
        // it sinks back into the wall, then slides away to the left
        pocket.position.z = END + 0.1 - smooth(ease(doorT, 0, 0.35)) * 0.4;
        pocket.position.x = -smooth(ease(doorT, 0.4, 1)) * 1.12;
        if (spine) spine.position.z = 0.2 + ease(doorT, 0, 0.1) * 0.15;
        if (doorT >= 1) exitPoint.set(o.origin.x, o.origin.z + END - 0.3);
      }
    },
    off() {
      level = 0; // every stop on the jump bar is on the ground floor
      onStair = null;
      drive = null;
      ladders.forEach((g) => (g.visible = true));
    },
    drive(dt, interrupt) {
      if (!drive) return null;
      const d = drive;
      // a walk can be broken off; stairs and ladders finish what they started
      if (interrupt && !d.ride && level === (here.y > 3 ? 1 : 0) && d.k > 0.05 && !onStairs(d)) {
        drive = null;
        return null;
      }
      if (d.ride) {
        const r = d.ride;
        d.k = Math.min(1, d.k + dt / (o.reduce ? 1.5 : d.dur));
        const e = 1 - Math.pow(1 - d.k, 3);
        const z = r.z0 + (r.z1 - r.z0) * e;
        ladders.forEach((g) => (g.visible = g === r.lad));
        r.lad.position.z = z;
        const climbY = GTOP + EYE + (r.y - GTOP - EYE + 0.3) * smooth(ease(d.k, 0.25, 0.9));
        const eye = V(r.s * 5.9, climbY, z - 0.4);
        here.copy(eye);
        const f = frameOf(eye, r.book);
        if (d.k >= 1) {
          // the ride's over: you're back down on the gallery at the ladder's foot
          drive = null;
          level = 1;
          here.set(r.s * 5.9, GTOP + EYE, z - 0.4);
          ladders.forEach((g) => (g.visible = true));
          const fin = frameOf(here, r.book);
          d.then?.();
          return fin;
        }
        return f;
      }
      d.k = Math.min(1, d.k + dt / (o.reduce ? Math.min(d.dur, 1.2) : d.dur));
      const e = d.k < 0.5 ? 2 * d.k * d.k : 1 - Math.pow(-2 * d.k + 2, 2) / 2;
      const p = d.curve.getPointAt(e);
      const ahead = d.curve.getPointAt(Math.min(1, e + 0.04));
      here.copy(p);
      const lookAhead = V(ahead.x + (ahead.x - p.x) * 4, p.y - 0.1, ahead.z + (ahead.z - p.z) * 4);
      const look = d.k >= 1 ? d.look : lookAhead.lerp(d.look, ease(e, 0.72, 1));
      const f = frameOf(p, look);
      if (d.k >= 1) {
        drive = null;
        level = p.y > 3 ? 1 : 0;
        d.then?.();
      }
      return f;
    },
    step(x, z, mx, mz) {
      if (!ready || drive) return null;
      const lx = x - o.origin.x;
      const lz = z - o.origin.z;
      const out = (q: { x: number; z: number; y: number }, turn: number): StairStep => ({ x: q.x + o.origin.x, z: q.z + o.origin.z, y: q.y + EYE, turn });
      if (!onStair) {
        // stepping onto one: the straight bit at its foot from the floor, or at its top from the gallery,
        // walking the way it goes (a step across it, or away, doesn't count)
        const nx = lx + mx;
        const nz = lz + mz;
        for (const st of STAIRS) {
          const p0 = level === 0 ? 0 : STAIR_LEN - STAIR_OUT;
          const a = stairAt(st, p0);
          const along = (nx - a.x) * a.tx + (nz - a.z) * a.tz;
          const across = Math.abs((nx - a.x) * a.tz - (nz - a.z) * a.tx);
          const fwd = mx * a.tx + mz * a.tz;
          const ok = level === 0 ? along > -0.35 && along < 0.9 && fwd > 0 : along > -0.1 && along < STAIR_OUT + 0.3 && fwd < 0;
          if (ok && across < 0.6) {
            onStair = { st, p: Math.max(0, Math.min(STAIR_LEN, p0 + along)) };
            return out(stairAt(st, onStair.p), 0);
          }
        }
        return null;
      }
      // on it: only the part of the step that runs along the stair counts; the view turns as it turns
      const { st } = onStair;
      const q0 = stairAt(st, onStair.p);
      const p = onStair.p + mx * q0.tx + mz * q0.tz;
      const q = stairAt(st, Math.max(0, Math.min(STAIR_LEN, p)));
      const turn = Math.atan2(Math.sin(Math.atan2(q.tx, -q.tz) - Math.atan2(q0.tx, -q0.tz)), Math.cos(Math.atan2(q.tx, -q.tz) - Math.atan2(q0.tx, -q0.tz)));
      if (p <= 0 || p >= STAIR_LEN) {
        // off the bottom onto the floor, or off the top onto the gallery
        level = p >= STAIR_LEN ? 1 : 0;
        onStair = null;
      } else onStair.p = p;
      return out(q, turn);
    },
    dispose() {
      alive = false;
      samClerk?.dispose();
      disposables.forEach((x) => x.dispose());
    },
  };
  function onStairs(d: Drive) {
    const p = d.curve.getPointAt(Math.min(1, d.k));
    return p.y > EYE + 0.2 && p.y < GTOP + EYE - 0.2;
  }
  function frameOf(eyeLocal: THREE.Vector3, lookLocal: THREE.Vector3): DriveFrame {
    const dx = lookLocal.x - eyeLocal.x;
    const dy = lookLocal.y - eyeLocal.y;
    const dz = lookLocal.z - eyeLocal.z;
    const w = L2W(eyeLocal);
    return { x: w.x, y: w.y, z: w.z, yaw: Math.atan2(dx, -dz), pitch: Math.max(-0.7, Math.min(0.6, Math.atan2(dy, Math.hypot(dx, dz)))) };
  }
  return lib;
}

/** Hover text for the library's hits. */
export type LibraryHit = Extract<ToyHit, { kind: 'lib-book' | 'lib-sam' | 'lib-directory' }>;
