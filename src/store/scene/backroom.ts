import * as THREE from 'three';
import { walkStep, type WalkInput } from '../engine/walk';
import { HI_RES_LAYER, vhsGlitch } from '../engine/pixelRenderer';
import { canvasTexture } from '../engine/textures';
import type { Inventory, StoreItem } from '../data/inventory';
import { BOB_MODEL_URL, createClerk, type ClerkClip, type ClerkController } from './clerkRig';
import type { FortuneStep, ToyHit } from './backlogToys';
import { sfx } from '../engine/sfx';
import { ROOM_SURFACE, updateHearths, updatePlaceSound, walkedOn, type Place, type Surface } from '../engine/placeSound';
import { stopRoomSound, updateRoomSound } from '../engine/roomSound';
import { BACKLOG_BOB, BACKLOG_ENTRY, backlogSpace, BACKLOG_LOBBY_D, BACKLOG_LIBRARY, BACKLOG_ROTUNDA, backlogSteps, type BacklogStage, type BobBeat, type LobbySeat, type ReceptionEvent } from './backlog';
import { pizzaSliceLines, pizzaSlices, type LibraryStats } from '../lib/libraryStats';
import { speak } from '../engine/speech';
import { handOver, readingHandout } from '../engine/readable';
import { buildMembership, type Membership } from '../lib/membership';
import { BOB_WELCOME_BACK, bobRoomLines } from '../lib/bobLines';
import { WHY_ROOMS } from '../lib/backlogRooms';
import { BOB_MID, BOB_SPACE_HELLO, BOB_SPACE_LINES, BOB_SPACE_OUT, BOB_SPACE_THERE, bobInSpace, buildSpaceGear, OUT_SECONDS, type SpaceGear } from './moonBob';
import { HOP_SECONDS, hopHeight, type FoundFigure } from './moonSet';
import { memberFile } from './memberFile';
import { finish } from '../engine/steps';
import { openLibrary } from '../data/library';
import { BREAK, buildHall, LOO, STOCK, HALL_BOB, HALL_ENTRY, HALL_FROM_EXIT, HALL_STOPS, type HallHit, type HallStage } from './hall';

/**
 * Behind EMPLOYEES ONLY: first a perfectly normal back of house (the hall and the stockroom, see
 * hall.ts), and through the EMERGENCY EXIT at the end of the hall, the Backlog.
 *
 * Bob works back here and never comes out front. He's on his break by the vending machine when you
 * come in, and once you're through the emergency exit he's somehow already in the Backlog: whichever
 * room you walk into, he's in it before you, busy with its job, never explaining.
 * SAM keeps the front; now and then, while you're in the back, she wanders in, has a word with Bob,
 * and goes back to the counter. Their lines float over their heads (you're overhearing, not being served).
 *
 * The Backlog is built fresh on each visit (a new layout seed): a chain of rooms, one per release year,
 * newest first, fading toward dust the deeper you go (see backlog.ts). It has no time of day.
 */
export interface BackroomDeps {
  inventory: Inventory;
  sam: THREE.Object3D;
  clerk: ClerkController;
  /** Held keys and the controller's left stick (shared with the sales floor). */
  walk: WalkInput;
  /** SAM's gone home: no visits. */
  closed: () => boolean;
  reduce: boolean;
  /** Clicked the hall's door to the sales floor: the store swaps you back to the sales floor. */
  onLeave: () => void;
  /** Black out for a beat, then run this (the cut between the hall and the Backlog). */
  blink: (then: () => void) => void;
  /** Compile a new scene's shaders and upload its textures now, while the screen's black. */
  warm?: (scene: THREE.Scene, camera: THREE.Camera) => void;
  /** The same for a few things, a step at a time (PixelRenderer.prepare). */
  prepare?: (roots: THREE.Object3D[], scene: THREE.Scene, camera: THREE.Camera) => Generator<void>;
  /** Walked out of the planetarium's EXIT: the store lets you in at the front door. */
  onExitFront: () => void;
  /** SAM's done visiting: put her back behind the counter. */
  returnSam: () => void;
  /** Clean score and dust factors when signed in; filled in as they load. */
  stats: LibraryStats;
  /** You've moved between the hall and the Backlog (the jump bar shows that area's stops). */
  onArea?: (area: BackArea) => void;
  /** False while the Backlog rooms are still being built: the EMERGENCY EXIT doesn't open. Default true. */
  backlogOpen?: boolean;
  /** Which games count as yours in the library (a visit: the visitor's, not the host's). Default: the inventory. */
  owns?: (appId: number) => boolean;
}

/** Where you are back here, for the jump bar. */
export type BackArea = 'hall' | 'backlog';
/** The jump bar's stops, per area. 'floor' and 'hall' (from the Backlog) go through a door; the rest are blinks. */
export const BACK_STOPS: Record<BackArea, Array<[string, string]>> = {
  hall: [
    ['hall', 'Hall'],
    ['break', 'Break room'],
    ['restroom', 'Restroom'],
    ['stockroom', 'Stockroom'],
    ['floor', 'Sales floor'],
  ],
  backlog: [
    ['lobby', 'Lobby'],
    ['rotunda', 'Rotunda'],
    ['library', 'Library'],
    ['hall', 'Back to the hall'],
  ],
};

export type BackroomHit =
  | { kind: 'backlog-exit' }
  | { kind: 'bob' }
  | { kind: 'fortune'; act?: () => FortuneStep | void }
  | { kind: 'item'; item: StoreItem }
  | { kind: 'telescope' }
  | { kind: 'front-exit' }
  | Extract<ToyHit, { kind: 'lib-book' | 'lib-sam' | 'lib-directory' }>
  | Exclude<HallHit, null>
  | null;

type Speaker = 'sam' | 'bob';
type Beat = [Speaker, string, ClerkClip];

/** Bob, watching you handle his pizza. */
const PIZZA_BOB = [
  ['Ooh, good one! I was saving that one.', "I'm saving all of them."],
  ["See how the cheese still does that? Since 2019! That's quality."],
  ["You can hold it! Just put it back where it lives."],
  ["It's not old, it's sealed! Mostly. In a way."],
];

const VISITS_KEY = 'unplayed.backlog.visits';
const visits = () => {
  try {
    return Number(localStorage.getItem(VISITS_KEY)) || 0;
  } catch {
    return 0;
  }
};
const countVisit = (n: number) => {
  try {
    localStorage.setItem(VISITS_KEY, String(n));
  } catch {
    /* private mode: every visit is the first */
  }
};
const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const EYE = 1.6;
/** Eye height sitting on a lobby bench or chair. */
const SEAT_EYE = 1.12;
/** Your number at Bob's reception. */
const YOUR_NUMBER = 7;
/** Took a number and got called this session: later visits, Bob just waves you through. */
let receptionDone = false;
const R = 0.25;

export function createBackroom(deps: BackroomDeps) {
  const { inventory, sam, clerk, walk } = deps;
  const { keys } = walk;
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 140); // the Backlog's rotunda is 26 m across and 22 m high
  let stage: BacklogStage | null = null;
  /** When the player's Steam account was made: the party room's cake reads it. */
  let steamSince: string | null = null;
  let hall: HallStage | null = null;
  let place: 'hall' | 'backlog' | null = null;
  let swapping = false;
  let bob: ClerkController | null = null;
  const pos = new THREE.Vector3();
  let yaw = 0;
  /** The Backlog room you were last in (-1 outside them), so crossing a side door changes the channel. */
  let lastRoom = -1;
  /** How big you are: 1, or small at an open secret door (Sam: shrink to fit the door). */
  let shrink = 1;
  let pitch = 0;
  const raycaster = new THREE.Raycaster();
  raycaster.far = 9;
  raycaster.layers.enableAll();

  // numbers for the talk
  const sealed = inventory.shelved.filter((i) => !i.played && !i.extra).length;
  const hidden = inventory.stockroom.length;
  const top: StoreItem | undefined = inventory.playtimeHidden ? undefined : [...inventory.counted].sort((a, b) => b.playtimeMinutes - a.playtimeMinutes)[0];
  const topHours = top ? Math.round(top.playtimeMinutes / 60) : 0;

  const talks = (): Beat[][] => {
    const t: Beat[][] = [
      [
        ['sam', 'Did you eat my yogurt?', 'thoughtful'],
        ['bob', 'Define "your."', 'cocky'],
        ['sam', 'Unbelievable.', 'shake-annoyed'],
      ],
      [
        ['bob', 'Cover the counter for me?', 'acknowledge'],
        ['sam', 'No.', 'shake-no'],
        ['bob', 'Cool! Next time.', 'nod-yes'],
      ],
      [
        ['sam', `${sealed} still sealed out front.`, 'thoughtful'],
        ['bob', 'Shrink wrap is a lifestyle.', 'cocky'],
        ['sam', 'Put that on a shirt.', 'nod-sarcastic'],
      ],
      [
        ['bob', 'Did you feed the inchworm?', 'thoughtful'],
        ['sam', "It's made of genres, Bob.", 'whatever'],
        ['bob', "So... I'll feed it.", 'happy'],
      ],
      [
        ['sam', 'Why are you always back here?', 'dismiss'],
        ['bob', 'Inventory.', 'acknowledge'],
        ['sam', "You're on your phone.", 'shake-annoyed'],
        ['bob', 'Inventory.', 'nod-hard'],
      ],
      [
        ['bob', 'Everything ends up back here eventually.', 'look-away'],
        ['sam', 'They bought it. They meant well.', 'whatever'],
        ['bob', 'Vintage.', 'nod-lengthy'],
      ],
    ];
    if (hidden)
      t.push([
        ['bob', `${hidden} hidden in the cage.`, 'thoughtful'],
        ['sam', "They're not hidden. They're resting.", 'whatever'],
        ['bob', 'Like me! On break.', 'happy'],
        ['sam', '...', 'dismiss'],
      ]);
    if (top && topHours >= 5)
      t.push([
        ['sam', `Somebody's back on ${top.title}.`, 'sigh'],
        ['bob', `That's ${topHours} hours.`, 'nod-lengthy'],
        ['sam', "I'm not judging.", 'look-away'],
        ['bob', "You're judging.", 'happy'],
      ]);
    return t;
  };
  const breakLines = [
    'On break! Pull up a crate.',
    "Welcome to the break room! The good chair's mine, but you can look at it.",
    "The vending machine ate my dollar in 2004. I think it's saving up for something.",
    "Emergency exit's down the hall! The alarm doesn't work. Great door.",
    "Don't tell SAM I'm in here. She knows. She's the best.",
    top ? `Employee of the Month: ${top.title}. Again! Good for them.` : inventory.playtimeHidden ? "Employee of the Month: it's a secret! They asked us not to say." : 'Employee of the Month: vacant. Could be you!',
  ];
  const oldestSealed = [...inventory.shelved]
    .filter((i) => !i.played && !i.extra && i.releaseDate)
    .sort((a, b) => a.releaseDate!.localeCompare(b.releaseDate!))[0];
  let bobPokes = 0;
  const roomPokes = WHY_ROOMS.map(() => 0);

  // ---- speech: Bob and SAM talk through the HUD's bubble, bottom center (portrait and name), like SAM on the
  // sales floor. (They used to talk in paper slips over their heads; small, and lost behind the furniture.)
  const say = (who: Speaker, text: string) => speak([text], who);

  // ---- Bob: loaded on the first trip back here, kept between visits
  let bobYaw = 0;
  let bobTurn = 0; // the yaw he's turning toward
  const bobAt = new THREE.Vector2(BACKLOG_BOB[0], BACKLOG_BOB[1]); // where he's standing (x, z)
  let bobRest = 0; // the way he faces in his chair
  let bobRoom = 0; // which Backlog room he's in
  let youRoom = 0;
  let greeted = true; // said hello since he last turned up (or since you last came back)
  let awayFor = 0; // seconds you've been out of his room
  let bobSeated = false; // at the reception desk, in the chair
  // your Gaming DNA, for the member file Bob hands you with your ticket
  const dna = buildMembership(inventory, {}).dna;
  const ensureBob = () => (bob ??= createClerk(undefined, { url: BOB_MODEL_URL, idle: 'neutral-idle' }));
  // Bob never appears in front of you: one put down in view stays hidden until his model has loaded and you're
  // looking elsewhere (`showNow`: you can't see the spot yet, a door or a cut's in the way)
  let showWhenSafe = false;
  /**
   * Bob's beat in rooms with a machine (Sam: "he always beats you there"): he walks the room's loop with its
   * prop (a sack of post, a basket on his head), stops at each corner for a look round, and when you start the
   * machine he stops to enjoy it, then reacts to what comes out.
   */
  let beat: BobBeat | null = null;
  let beatI = 0;
  /** The leg he's walking now: the turns round whatever's in the way, then the loop's next corner. */
  let leg: Array<[number, number]> = [];
  let legFor = -1;
  /**
   * His way from one corner of his loop to the next: straight if nothing's in the way; otherwise round it (Sam's
   * layouts can put a table on his loop). A grid search over the floor between the two, a cell every 20 cm, each
   * cell asked of the Backlog's own collision as he reaches it; then pulled taut.
   */
  const beatRoute = (from: [number, number], to: [number, number]): Array<[number, number]> => {
    if (!stage) return [to];
    const R = 0.18;
    const st = stage;
    const clear = (x: number, z: number) => !st.blocked(x, z, R);
    const sees = (a: [number, number], b: [number, number]) => {
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1));
      for (let k = 1; k <= n; k++) if (!clear(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)) return false;
      return true;
    };
    if (sees(from, to)) return [to];
    const C = 0.2;
    const x0 = Math.min(from[0], to[0]) - 5;
    const z0 = Math.min(from[1], to[1]) - 5;
    const W = Math.ceil((Math.max(from[0], to[0]) + 5 - x0) / C);
    const H = Math.ceil((Math.max(from[1], to[1]) + 5 - z0) / C);
    const at = (k: number): [number, number] => [x0 + ((k % W) + 0.5) * C, z0 + (Math.floor(k / W) + 0.5) * C];
    const known = new Int8Array(W * H); // 0 unknown, 1 free, -1 blocked
    const free = (k: number) => (known[k] ||= clear(...at(k)) ? 1 : -1) > 0;
    const cellOf = ([x, z]: [number, number]) => Math.min(H - 1, Math.max(0, Math.floor((z - z0) / C))) * W + Math.min(W - 1, Math.max(0, Math.floor((x - x0) / C)));
    // the goal: its corner, or the nearest free spot to it (something may be standing on it now)
    let goal = cellOf(to);
    for (let r = 0; r < 12 && !free(goal); r++) {
      const gi = goal % W;
      const gj = Math.floor(goal / W);
      let found = -1;
      for (let dj = -r; dj <= r && found < 0; dj++)
        for (let di = -r; di <= r && found < 0; di++) {
          const i = gi + di;
          const j = gj + dj;
          if (i >= 0 && j >= 0 && i < W && j < H && free(j * W + i)) found = j * W + i;
        }
      if (found >= 0) goal = found;
    }
    const start = cellOf(from);
    const cost = new Float32Array(W * H).fill(Infinity);
    const came = new Int32Array(W * H).fill(-1);
    const open: number[] = [start];
    cost[start] = 0;
    const h = (k: number) => Math.hypot((k % W) - (goal % W), Math.floor(k / W) - Math.floor(goal / W));
    let found = false;
    for (let guard = 0; open.length && guard < 20000; guard++) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (cost[open[i]] + h(open[i]) < cost[open[bi]] + h(open[bi])) bi = i;
      const k = open.splice(bi, 1)[0];
      if (k === goal) {
        found = true;
        break;
      }
      const i = k % W;
      const j = Math.floor(k / W);
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = i + di;
          const nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
          const n = nj * W + ni;
          if (!free(n)) continue;
          const c = cost[k] + (di && dj ? 1.414 : 1);
          if (c < cost[n]) {
            if (cost[n] === Infinity) open.push(n);
            cost[n] = c;
            came[n] = k;
          }
        }
    }
    if (!found) return [to]; // boxed in: walk it as before
    const cells: Array<[number, number]> = [];
    for (let k = goal; k >= 0 && k !== start; k = came[k]) cells.unshift(at(k));
    if (cells.length && goal === cellOf(to) && clear(...to)) cells[cells.length - 1] = to;
    // pulled taut: from each point, as far along as he can see
    const out: Array<[number, number]> = [];
    let a: [number, number] = from;
    let i = 0;
    while (i < cells.length) {
      let j = cells.length - 1;
      while (j > i && !sees(a, cells[j])) j--;
      out.push(cells[j]);
      a = cells[j];
      i = j + 1;
    }
    return out.length ? out : [to];
  };
  let beatWait = 0;
  let beatLastRun = -1;
  let fussing = false;
  let beatCheered = false;
  let restFor = 30;
  const beatGreets = new Map<BobBeat, number>();
  /**
   * Sitting down between rounds, where the room has somewhere for him to (Sam, 2026-12-23: the garage sale's chair):
   * on his way over, turning round in front of it, sitting, getting up.
   */
  let rest: { stage: 'over' | 'turn' | 'sit' | 'up'; t: number; x: number; z: number; yaw: number } | null = null;
  let cornersToRest = 5;
  /** The sit-down clip steps him back this far into the chair. */
  const SIT_BACK = 0.47;
  const inChair = () => rest?.stage === 'sit';
  const endBeat = () => {
    if (inChair()) bob?.setMode('counter');
    if (rest) beat?.rest?.sat(false);
    rest = null;
    if (beat) bob?.wear(null);
    beat = null;
  };
  const placeBob = (x: number, z: number, rest: number, showNow = false) => {
    if (!bob) return;
    endBeat();
    if (bobSeated) {
      bobSeated = false;
      bob.setMode('counter');
    }
    bob.holder.visible = showNow && bob.loaded;
    showWhenSafe = !bob.holder.visible;
    bobAt.set(x, z);
    bob.holder.position.set(x, 0, z);
    bobRest = rest;
    bobYaw = bobTurn = rest;
    bob.holder.rotation.y = rest;
  };
  const roomOf = (x: number, z: number) => (stage ? stage.roomOf(x, z) : -1);
  /** Could you see (x, z) from here, looking any way within the view plus a wide margin? Walls don't count. */
  const inView = (x: number, z: number) => {
    const dx = x - pos.x;
    const dz = z - pos.z;
    if (Math.hypot(dx, dz) < 1.2) return true;
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    const off = Math.atan2(Math.sin(Math.atan2(dx, -dz) - yaw), Math.cos(Math.atan2(dx, -dz) - yaw));
    return Math.abs(off) < half + 0.55;
  };
  const canSee = (x: number, z: number) => inView(x, z) && !stage?.wallBetween(pos.x, pos.z, x, z);
  const setBobRoom = (r: number) => {
    bobRoom = r;
    stage?.setBobRoom(r);
  };
  /**
   * Bob's in room r before you are, on his loop. `unseen`: you can't see in yet (its doors are only just opening, or
   * you're coming through a side door's static), so he can be anywhere on it, in plain view when you look. Otherwise
   * he turns up at a corner you aren't looking at, or not yet.
   */
  const bobTurnsUp = (r: number, unseen: boolean) => {
    const next = stage?.bobBeat(r);
    if (!next || !stage || !bob || visit || space || r === bobRoom) return;
    // not while you're watching him in the room he's in
    if (bobRoom >= 0 && bob.holder.visible && canSee(bobAt.x, bobAt.y)) return;
    const far = (p: [number, number]) => Math.hypot(p[0] - pos.x, p[1] - pos.z);
    let i = -1;
    if (unseen) {
      // the corner you'd see first: about five meters in, and as near straight ahead as his loop goes
      const { inside, outside } = stage.doorway(r);
      const here = roomOf(pos.x, pos.z) === r;
      const from = here ? [pos.x, pos.z] : inside;
      const ahead = here ? Math.atan2(Math.sin(yaw), -Math.cos(yaw)) : Math.atan2(inside[0] - outside[0], inside[1] - outside[1]);
      const off = (p: [number, number]) => {
        const d = Math.hypot(p[0] - from[0], p[1] - from[1]);
        const turn = Math.atan2(p[0] - from[0], p[1] - from[1]) - ahead;
        return d < 2 || blocked(p[0], p[1]) ? Infinity : Math.abs(d - 5) + 5 * Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
      };
      const best = Math.min(...next.path.map(off));
      if (best < Infinity) i = next.path.findIndex((p) => off(p) === best);
    } else i = next.path.findIndex((p) => far(p) > 1.3 && !canSee(p[0], p[1]) && !blocked(p[0], p[1]));
    if (i < 0) return;
    const [x, z] = next.path[i];
    const [nx, nz] = next.path[(i + 1) % next.path.length];
    placeBob(x, z, Math.atan2(nx - x, nz - z), unseen);
    beat = next;
    bob.wear(beat.prop);
    beatI = (i + 1) % next.path.length;
    leg = [];
    beatWait = 0.5;
    beatLastRun = -1;
    if (deskBack) {
      // he was on his way back to the desk: he isn't now
      deskBack = false;
      desk = 'done';
      stage.reception.setDoor(false);
    }
    setBobRoom(r);
    greeted = false;
    awayFor = 0;
  };
  let lookAgain = 0;

  // ---- Bob's reception in the Lobby, kept short: he's at his desk behind the closed window. Take a number
  // and he slides it open, the NOW SERVING sign over the window ticks up to yours (a beat a number) and he
  // buzzes the Archives door. The bell just opens the window. The seats are just seats. Once a session; after
  // that he waves you through.
  type Desk = 'arriving' | 'sitting' | 'open' | 'serving' | 'done';
  let desk: Desk = 'arriving';
  let deskT = 0;
  /** He's coming back to the desk from his rounds (you're checked in): no window, no ticket, just a word. */
  let deskBack = false;
  /** Were you in the Lobby (this side of the desk) last frame? */
  let wasLobby = true;
  let queue = 4;
  let queueT = 0;
  let hasTicket = false;
  let talkFor = 0; // seconds of talking-from-the-chair left
  let seat: LobbySeat | null = null;
  const bobSays = (text: string) => {
    say('bob', text);
    if (bob && (bobSeated || inChair())) {
      bob.setMode('talk');
      talkFor = 2.6;
    }
  };
  const serve = (n: number) => {
    queue = n;
    stage?.reception.setServing(n);
    if (n === YOUR_NUMBER) sfx.bell();
    else sfx.blip();
  };
  const sitBobDown = (now: boolean) => {
    if (!stage || !bob) return;
    endBeat();
    const [cx, cz] = stage.reception.chair;
    bob.holder.position.set(cx, 0, cz);
    bob.holder.rotation.y = 0;
    bobAt.set(cx, cz);
    bobYaw = bobTurn = bobRest = 0;
    bobSeated = true;
    bob.setMode(now ? 'seated' : 'sit');
  };
  const deskEnter = () => {
    if (!stage || !bob) return;
    const rec = stage.reception;
    rec.on = onReception;
    seat = null;
    deskBack = false;
    wasLobby = true;
    queue = 4;
    queueT = 0;
    hasTicket = false;
    rec.setServing(4);
    if (receptionDone) {
      // he's already in the chair with the window open, and you're checked in from last time: the door's open
      // (back in through the store after leaving by the library's exit, say: no bell, no number)
      desk = 'done';
      stage.checkIn();
      bob.holder.visible = bob.loaded;
      showWhenSafe = !bob.loaded;
      sitBobDown(true);
      rec.setWindow(true, true);
      // your Member file from the first visit, on the ledge where he left it (click it to read it again)
      rec.setPaperwork(memberFile(dna, YOUR_NUMBER));
    } else {
      // first visit of the session: you walk in, he comes in through his office door and sits down, the window
      // slides open and a ticket pops out of the dispenser. Take it and he hands you your paperwork.
      desk = 'arriving';
      deskT = 0;
      bob.holder.visible = false;
      showWhenSafe = false;
      rec.setWindow(false);
      rec.setTicket(false);
      rec.setPaperwork(null);
    }
  };
  const sitDown = (i: number) => {
    if (!stage) return;
    const st = stage.reception.seats[i];
    if (!st) return;
    seat = st;
    pos.set(st.x, SEAT_EYE, st.z);
    const [sx, sy, sz] = stage.reception.screen;
    yaw = Math.atan2(sx - st.x, -(sz - st.z));
    pitch = Math.atan2(sy - SEAT_EYE, Math.hypot(sx - st.x, sz - st.z)) * 0.7;
    sfx.rustle();
  };
  const standUp = () => {
    if (!seat) return;
    pos.set(seat.standX, EYE, seat.standZ);
    shrink = 1;
    seat = null;
  };
  /** Your number's up: the sign says seven, he buzzes the door. */
  const callYou = () => {
    if (!stage) return;
    serve(YOUR_NUMBER);
    desk = 'done';
    receptionDone = true;
    stage.checkIn();
    bobSays(pick(["Seven. Door's buzzed. Don't feed the inchworm.", "That's you! Archives door's open. Mind the loop.", 'Number seven! Clipped. Door on the left.']));
  };
  /**
   * You've walked back into the Lobby while he's off on his rounds: he comes back to his desk. Through his office
   * door if you can see the chair (like the first time, minus the ticket), or already sat there if you can't.
   */
  const bobBackToDesk = () => {
    if (!stage || !bob || !receptionDone || bobRoom < 0) return;
    if (visit) endVisit();
    endBeat();
    setBobRoom(-1);
    youRoom = -1;
    const [cx, cz] = stage.reception.chair;
    if (!bob.loaded || !inView(cx, cz)) {
      sitBobDown(true);
      bob.holder.visible = bob.loaded;
      showWhenSafe = !bob.loaded;
      desk = 'done';
      return;
    }
    bob.holder.visible = false;
    showWhenSafe = false;
    desk = 'arriving';
    deskBack = true;
    deskT = 0;
  };
  // ---- Bob in space: find every constellation and he's floating up by the planetarium's ceiling (moonBob.ts)
  let skyDone = false;
  let spaceGear: SpaceGear | null = null;
  /** While he's up there: seconds since he set off from behind the Earth, how far through a somersault, seconds till he says hello (0: he has), the way he's turned. */
  let space: { out: number; flip: number; hello: number; found: boolean; turn: number } | null = null;
  let spaceLine = 0;
  /** The moon set's light is painted on, so he'd be a shadow up there: the film light's on him too. */
  const SPACE_LIGHT = 2.6;
  let spaceHello = 0;
  /** The view goes with him as he comes out (any step gives it back). */
  let watching = false;
  const spaceAt = new THREE.Vector3();
  /** The view's yours again, looking where it was. */
  const stopWatching = () => {
    watching = false;
    if (focusK < 1) return;
    yaw = Math.atan2(focusLook.x - pos.x, pos.z - focusLook.z);
    pitch = Math.min(1.1, Math.atan2(focusLook.y - pos.y, Math.hypot(focusLook.x - pos.x, focusLook.z - pos.z)));
    focusK = 0;
  };
  const spaceTilt = new THREE.Euler(0, 0, 0, 'YXZ');
  /** `out`: you've just found the last one, so he makes an entrance. Otherwise he's already up there. */
  const bobToSpace = (out: boolean) => {
    if (!stage?.moonwalk() || !bob || space) return;
    if (visit) endVisit();
    placeBob(bobAt.x, bobAt.y, 0);
    showWhenSafe = false;
    // (he was on his way back to the desk: he isn't now)
    deskBack = false;
    desk = 'done';
    talkFor = 0;
    stage.reception.setDoor(false);
    setBobRoom(-1);
    spaceGear ??= buildSpaceGear();
    bob.wear(spaceGear.costume);
    bob.setMode('float');
    const entrance = out && !deps.reduce;
    space = { out: entrance ? 0 : OUT_SECONDS, flip: 1, hello: entrance ? 0 : out ? 0.4 : 1.8, found: out, turn: NaN };
    watching = entrance;
  };
  /** Down he comes: his feet on the floor, his own clothes on, back at his desk. */
  const bobFromSpace = () => {
    if (!space || !stage || !bob) return;
    space = null;
    watching = false;
    bob.wear(null);
    bob.brighten(1);
    bob.holder.rotation.set(0, 0, 0);
    bob.setMode('counter');
    sitBobDown(true);
    bob.holder.visible = bob.loaded;
    showWhenSafe = !bob.loaded;
  };
  const tickSpace = (dt: number, t: number) => {
    const moon = stage?.moonwalk();
    if (!space || !bob || !moon) return;
    bob.holder.visible = bob.loaded;
    if (!bob.loaded) return;
    bob.brighten(SPACE_LIGHT);
    const was = space.out;
    space.out = Math.min(OUT_SECONDS, space.out + dt);
    const passed = (s: number) => was < s && space!.out >= s;
    if (passed(OUT_SECONDS * 0.3)) {
      moon.nudgeEarth();
      sfx.whoosh();
      bobSays(BOB_SPACE_OUT[0]);
      bob.react('happy');
    }
    if (passed(OUT_SECONDS * 0.8)) bobSays(BOB_SPACE_OUT[1]);
    if (passed(OUT_SECONDS) && watching) stopWatching();
    // already up there when you look: a word, once you've had a moment
    if (space.hello > 0 && (space.hello -= dt) <= 0) {
      bobSays(space.found ? BOB_SPACE_THERE : BOB_SPACE_HELLO[spaceHello++ % BOB_SPACE_HELLO.length]);
      bob.react('happy');
    }
    const drift = deps.reduce ? 0 : t;
    moon.toWorld(bobInSpace(drift, space.out, spaceAt));
    // turned toward you, leaning down to look, rolling about a bit; a click sends him over in a slow somersault
    const want = Math.atan2(pos.x - spaceAt.x, pos.z - spaceAt.z);
    if (Number.isNaN(space.turn)) space.turn = want;
    space.turn += Math.atan2(Math.sin(want - space.turn), Math.cos(want - space.turn)) * Math.min(1, dt * 1.2);
    space.flip = Math.min(1, space.flip + dt / 3.4);
    const over = space.flip * space.flip * (3 - 2 * space.flip);
    const up = Math.min(1, space.out / OUT_SECONDS);
    spaceTilt.set(0.42 * up + 0.12 * Math.sin(drift * 0.37) + over * Math.PI * 2, space.turn + 0.3 * Math.sin(drift * 0.23), 0.26 * Math.sin(drift * 0.29 + 1));
    bob.holder.rotation.set(0, 0, 0);
    bob.holder.quaternion.setFromEuler(spaceTilt);
    // he turns about his middle, not his feet
    bob.holder.position.set(0, -BOB_MID, 0).applyQuaternion(bob.holder.quaternion).add(spaceAt);
    bobAt.set(spaceAt.x, spaceAt.z);
    bob.lookAt(space.flip < 1 ? null : lookTo.copy(pos));
    bob.update(dt, t);
    spaceGear?.update(t); // (once he's moved: the hose reaches from his back to his head)
  };
  /** Down the hatch, or back up: Bob goes too, once you've found the lot. */
  const goBelow = (down: boolean) => {
    if (!down) bobFromSpace();
    stage?.setBelow(down);
    if (down && skyDone) bobToSpace(false);
  };
  /** The bell (or a word with Bob through the glass). */
  const deskBell = () => {
    if (!stage || !bob) return;
    switch (desk) {
      case 'arriving':
      case 'sitting':
        return bobSays(pick(['Coming! Coming.', 'One sec! Sitting down is a whole thing.']));
      case 'open':
        return bobSays('Take a number first! The red thing.');
      case 'serving':
        return bobSays(pick(["You're seven. Almost!", "There's a process! We're nearly through it. Together."]));
      case 'done':
        return bobSays(pick(["You're checked in! The door's right there.", "Your file's on the ledge! I keep it nice.", 'The bell works! Great bell.']));
      default:
        return;
    }
  };
  function onReception(e: ReceptionEvent) {
    if (e.type === 'bell') deskBell();
    else if (e.type === 'seat') sitDown(e.seat);
    else if (e.type === 'ticket') {
      if (hasTicket || desk === 'done') return;
      if (desk === 'arriving' || desk === 'sitting') return bobSays('Hang on! Nearly at the desk.');
      hasTicket = true;
      stage?.reception.setTicket(false);
      sfx.rustle();
      desk = 'serving';
      queueT = -0.5; // a beat for the window to slide open
      // the paperwork, like any front desk: it comes under the glass, and stays on the ledge to read again
      const file = memberFile(dna, YOUR_NUMBER);
      stage?.reception.setPaperwork(file);
      handOver(file);
      bobSays(pick(["Seven! Fill these out while you wait. It's mostly about you.", 'Seven! Paperwork. My favorite part.', "Seven! Here's your file. Pen's attached. Pen's not attached."]));
    }
  }
  /** The reception routine, a step at a time. */
  const tickDesk = (dt: number) => {
    if (!stage || !bob) return;
    const rec = stage.reception;
    deskT += dt;
    if (desk === 'arriving') {
      // his office door opens, he walks in to stand in front of the chair, then sits back into it
      if (deskT > 0.6 && !bob.holder.visible) {
        if (!bob.loaded) {
          // his model isn't in yet: skip straight to him sitting there
          if (deskT > 3) {
            sitBobDown(true);
            bob.holder.visible = false;
            showWhenSafe = true;
            desk = 'sitting';
            deskT = 2.5; // just before the window opens (2.6), so it still slides open before the ticket
          }
          return;
        }
        rec.setDoor(true);
        bob.setMode('walk');
        bobSeated = false;
        bob.holder.position.set(rec.door[0], 0, rec.door[1]);
        bob.holder.visible = true;
        bobAt.set(rec.door[0], rec.door[1]);
      }
      if (!bob.holder.visible) return;
      const [tx, tz] = rec.standAt;
      const dx = tx - bob.holder.position.x;
      const dz = tz - bob.holder.position.z;
      const d = Math.hypot(dx, dz);
      const step = Math.max(0.6, bob.walkSpeed) * dt;
      if (d > step) {
        bob.holder.position.x += (dx / d) * step;
        bob.holder.position.z += (dz / d) * step;
        bobYaw = bobTurn = Math.atan2(dx, dz);
        bob.holder.rotation.y = bobYaw;
        bobAt.set(bob.holder.position.x, bob.holder.position.z);
      } else {
        rec.setDoor(false);
        sitBobDown(false);
        desk = 'sitting';
        deskT = 0;
      }
    } else if (desk === 'sitting' && deskBack) {
      // back from his rounds: the window's still open, you're still checked in
      if (deskT > 0.8) {
        desk = 'done';
        deskBack = false;
        bobSays(pick(['Back! The rooms are a lot. I know.', "Hi again! Your file's still on the ledge.", 'Back so soon? Door is still open.']));
      }
    } else if (desk === 'sitting') {
      // settled: the window slides open and a ticket pops out
      if (deskT > 2.6 && deskT - dt <= 2.6) rec.setWindow(true);
      if (deskT > 3.2) {
        desk = 'open';
        rec.setTicket(true);
        sfx.blip();
        bobSays(pick(['Welcome! Take a number.', "Hi! Take a number. There's paperwork. Good paperwork."]));
      }
    } else if (desk === 'serving') {
      // the sign ticks up to you, a beat per number, once you've put the paperwork down
      if (readingHandout()) return;
      queueT += dt;
      if (queue === 4 && queueT > 0.9) serve(5);
      else if (queue === 5 && queueT > 1.8) serve(6);
      else if (queue === 6 && queueT > 2.7) callYou();
    }
  };

  // ---- SAM's visit
  type Visit = {
    stage: 'in' | 'chat' | 'out';
    /** Where she came in, out of sight beside the doors. */
    door: ReturnType<BacklogStage['doorway']>;
    /** Seconds since you were last near enough to overhear them. */
    alone: number;
    pts: THREE.Vector3[];
    i: number;
    beats: Beat[];
    b: number;
    t: number;
  };
  let visit: Visit | null = null;
  let visitIn = Infinity;
  /** Near enough to overhear them, in the same room. */
  const overhears = () => roomOf(pos.x, pos.z) === bobRoom && Math.hypot(pos.x - bobAt.x, pos.z - bobAt.y) < 9;
  const vec = ([x, z]: [number, number]) => new THREE.Vector3(x, 0, z);
  /** She comes in through the room's own doors while you're in there with him, and has a word. */
  const startVisit = () => {
    if (!stage || !bob) return;
    const door = bobRoom >= 0 ? stage.doorway(bobRoom) : null;
    // not yet: he's alone, busy with the machine or with you, or she'd appear in front of you
    if (!door?.open || !beat || !bob.holder.visible || beat.run() >= 0 || rest || !greeted || !overhears() || Math.hypot(pos.x - bobAt.x, pos.z - bobAt.y) < 1.6 || canSee(...door.aside)) {
      visitIn = 3;
      return;
    }
    // beside him, on the doors' side, wherever there's room to stand
    const toDoor = Math.atan2(door.inside[0] - bobAt.x, door.inside[1] - bobAt.y);
    const spot = [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.2, -2.2, Math.PI]
      .map((a): [number, number] => [bobAt.x + Math.sin(toDoor + a) * 1.1, bobAt.y + Math.cos(toDoor + a) * 1.1])
      .find(([x, z]) => !blocked(x, z));
    if (!spot) {
      visitIn = 3;
      return;
    }
    const pts = [door.outside, door.inside, ...beatRoute(door.inside, spot)].map(vec);
    sam.position.copy(vec(door.aside));
    stage.scene.add(sam);
    clerk.pointAt(null);
    clerk.setMode('walk');
    bob.setMode('counter'); // he stops and waits for her
    visit = { stage: 'in', door, alone: 0, pts, i: 0, beats: pick(talks()), b: 0, t: 0 };
  };
  const endVisit = () => {
    visit = null;
    beatWait = 1; // and he gets back to it
    leg = [];
    sam.removeFromParent();
    deps.returnSam();
  };
  const step = (target: THREE.Vector3, dt: number) => {
    const d = target.clone().sub(sam.position).setY(0);
    const len = d.length();
    const s = clerk.walkSpeed * dt;
    sam.rotation.y = Math.atan2(d.x, d.z);
    if (len <= s) {
      sam.position.set(target.x, 0, target.z);
      return true;
    }
    sam.position.addScaledVector(d, s / len);
    return false;
  };
  const updateVisit = (dt: number) => {
    if (!visit) {
      if ((visitIn -= dt) <= 0) {
        visitIn = Infinity;
        startVisit();
      }
      return;
    }
    const v = visit;
    v.alone = overhears() ? 0 : v.alone + dt;
    // you've walked out on them: nobody to see her go
    if (v.alone > 0.5 && !canSee(sam.position.x, sam.position.z)) return endVisit();
    if (v.stage !== 'out') bobTurn = Math.atan2(sam.position.x - bobAt.x, sam.position.z - bobAt.y);
    if (v.stage === 'in' && step(v.pts[v.i], dt) && ++v.i >= v.pts.length) {
      v.stage = 'chat';
      v.t = 0.6;
      clerk.setMode('stand');
      sam.rotation.y = Math.atan2(bobAt.x - sam.position.x, bobAt.y - sam.position.z);
    } else if (v.stage === 'chat' && (v.t -= dt) <= 0) {
      if (v.b < v.beats.length) {
        const [who, text, clip] = v.beats[v.b++];
        if (v.alone === 0) say(who, text);
        (who === 'sam' ? clerk : bob)?.react(clip);
        v.t = 1.6 + text.length * 0.045;
      } else {
        v.stage = 'out';
        v.pts = [...beatRoute([sam.position.x, sam.position.z], v.door.inside), v.door.outside, v.door.aside].map(vec);
        v.i = 0;
        clerk.setMode('walk');
        beatWait = 1.5;
      }
    } else if (v.stage === 'out') {
      if (v.i < v.pts.length) {
        if (step(v.pts[v.i], dt) && ++v.i >= v.pts.length) clerk.setMode('stand');
      } else if (!canSee(sam.position.x, sam.position.z)) endVisit();
    }
  };

  // ---- walking
  const blocked = (x: number, z: number) => {
    if (!stage) return true;
    if (!space && bob?.holder.parent === stage.scene && Math.hypot(x - bobAt.x, z - bobAt.y) < 0.45) return true;
    if (visit && Math.hypot(x - sam.position.x, z - sam.position.z) < 0.45) return true;
    return stage.blocked(x, z, R * shrink);
  };
  const hallBlocked = (x: number, z: number) => {
    if (!hall) return true;
    if (bob && hall && bob.holder.parent === hall.scene && Math.hypot(x - HALL_BOB[0], z - HALL_BOB[1]) < 0.45) return true;
    return hall.blocked(x, z, R);
  };
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const lookTo = new THREE.Vector3();

  /** Bob, wherever he is: back to what he was looking at, a glance round now and then, turns to whoever's close. */
  const tickBob = (dt: number, t: number) => {
    if (!bob || !bob.holder.parent) return;
    if (space) return tickSpace(dt, t);
    if (showWhenSafe && bob.loaded && (place !== 'backlog' || !stage?.isCheckedIn() || !canSee(bobAt.x, bobAt.y))) {
      bob.holder.visible = true;
      showWhenSafe = false;
    }
    // he looks at whoever's talking to him: SAM, or you when you're near and more or less in front of him
    {
      const to = visit && visit.stage !== 'out' ? sam.position : pos;
      const dx = to.x - bobAt.x;
      const dz = to.z - bobAt.y;
      const off = Math.atan2(Math.sin(Math.atan2(dx, dz) - bobYaw), Math.cos(Math.atan2(dx, dz) - bobYaw));
      const near = bob.holder.visible && Math.hypot(dx, dz) < 4.5 && Math.abs(off) < 1.35 && (place !== 'backlog' || !stage?.wallBetween(to.x, to.z, bobAt.x, bobAt.y));
      bob.lookAt(near ? lookTo.set(to.x, to === pos ? pos.y : 1.5, to.z) : null);
    }
    if (bobSeated) {
      // done talking: settle back in the chair
      if (talkFor > 0 && (talkFor -= dt) <= 0) bob.setMode('seated');
      bob.holder.rotation.y = bobRest;
      bob.update(dt, t);
      return;
    }
    if (beat && bob.loaded && (!visit || visit.stage === 'out')) {
      const run = beat.run();
      const fuss = beat.fuss?.() ?? false;
      if (fuss !== fussing) {
        fussing = fuss;
        // off he goes, or: phew
        if (run < 0) bob.setMode(fuss && !deps.reduce ? 'walk' : 'counter');
        beatWait = fuss && !deps.reduce ? 0 : 3;
        bobTurn = Math.atan2(pos.x - bobAt.x, pos.z - bobAt.y);
        if (!deps.reduce) bob.react(fuss ? 'shake-no' : 'nod-hard');
      }
      if (rest && rest.stage !== 'over') {
        // in front of the chair, in it, or getting out of it
        const r = rest;
        r.t += dt;
        const fwd = SIT_BACK * (r.stage === 'sit' ? 0 : 1);
        const want = [r.x + Math.sin(r.yaw) * fwd, r.z + Math.cos(r.yaw) * fwd];
        if (r.stage === 'sit') {
          bobAt.set(want[0], want[1]);
          // done talking: settle back
          if (talkFor > 0 && (talkFor -= dt) <= 0) bob.setMode('seated');
          // up again after a bit, or at once if you've started the wheel
          if (run >= 0 || fuss || (r.t > restFor && talkFor <= 0)) {
            Object.assign(r, { stage: 'up', t: 0 });
            talkFor = 0;
            bob.setMode('counter');
          }
        } else {
          bobAt.x += (want[0] - bobAt.x) * Math.min(1, dt * 7);
          bobAt.y += (want[1] - bobAt.y) * Math.min(1, dt * 7);
          if (r.stage === 'turn' && run >= 0) rest = null;
          else if (r.stage === 'turn' && r.t > 1) {
            Object.assign(r, { stage: 'sit', t: 0 });
            restFor = 28 + Math.random() * 20;
            bobAt.set(r.x, r.z);
            beat.rest?.sat(true);
            bob.setMode('sit');
          } else if (r.stage === 'up' && r.t > 0.9) {
            beat.rest?.sat(false);
            rest = null;
            beatWait = 0.6;
            leg = [];
          }
        }
        bobTurn = r.yaw;
        bob.holder.position.set(bobAt.x, 0, bobAt.y);
        const dYaw = Math.atan2(Math.sin(r.yaw - bobYaw), Math.cos(r.yaw - bobYaw));
        bobYaw += dYaw * Math.min(1, dt * 6);
        bob.holder.rotation.y = bobYaw;
        bob.update(dt, t);
        return;
      }
      // in a panic he does everything at the double
      const rush = fuss && !deps.reduce ? 2.4 : 1;
      if (run >= 0) {
        // you started the machine: he stops to watch it go, then has a view on what came out
        if (beatLastRun < 0) {
          bob.setMode('counter');
          bobTurn = Math.atan2(beat.machine[0] - bobAt.x, beat.machine[1] - bobAt.y);
          if (!deps.reduce) bob.react('happy');
          beatCheered = false;
        } else if (run > 8.8 && !beatCheered) {
          beatCheered = true;
          if (!deps.reduce) bob.react(pick<ClerkClip>(['happy', 'nod-hard', 'nod-yes', 'acknowledge']));
        }
        beatWait = 2.5;
      } else if (beatWait > 0) {
        if ((beatWait -= dt) <= 0) {
          // still in his way: he stays put, facing you
          if (Math.hypot(pos.x - bobAt.x, pos.z - bobAt.y) < 1.1) {
            beatWait = 0.4;
            bobTurn = Math.atan2(pos.x - bobAt.x, pos.z - bobAt.y);
          } else bob.setMode('walk');
        }
      } else {
        const goal = rest ? -1 : beatI;
        if (legFor !== goal || !leg.length) {
          leg = beatRoute([bobAt.x, bobAt.y], rest ? [rest.x + Math.sin(rest.yaw) * SIT_BACK, rest.z + Math.cos(rest.yaw) * SIT_BACK] : beat.path[beatI]);
          legFor = goal;
        }
        const [tx, tz] = leg[0];
        const dx = tx - bobAt.x;
        const dz = tz - bobAt.y;
        const d = Math.hypot(dx, dz);
        if (Math.hypot(pos.x - bobAt.x, pos.z - bobAt.y) < 1.0) {
          // you're in his way: he waits, and gives you a look
          bob.setMode('counter');
          bobTurn = Math.atan2(pos.x - bobAt.x, pos.z - bobAt.y);
          beatWait = 1.5;
        } else if (d < 0.08 && leg.length > 1) {
          // round something in his way: on to the next turn, no stopping
          leg.shift();
        } else if (rest && d < 0.08) {
          Object.assign(rest, { stage: 'turn', t: 0 });
          leg = [];
          bob.setMode('counter');
        } else if (d < 0.08) {
          // a corner of the loop: a look round before the next leg
          beatI = (beatI + 1) % beat.path.length;
          leg = [];
          if (beat.rest && rush === 1 && --cornersToRest <= 0) {
            cornersToRest = 11;
            rest = { stage: 'over', t: 0, ...beat.rest.at() };
          }
          if (rush === 1) {
            beatWait = 1.5 + Math.random() * 2.5;
            bob.setMode('counter');
          }
          if (rush === 1 && !deps.reduce && Math.random() < 0.5) bob.react(pick<ClerkClip>(['thoughtful', 'nod-yes', 'happy', 'acknowledge']));
        } else {
          const step = Math.min(d, bob.walkSpeed * dt * rush);
          bobAt.x += (dx / d) * step;
          bobAt.y += (dz / d) * step;
          bob.holder.position.set(bobAt.x, 0, bobAt.y);
          bobTurn = Math.atan2(dx, dz);
        }
      }
      beatLastRun = run;
      const dYaw = Math.atan2(Math.sin(bobTurn - bobYaw), Math.cos(bobTurn - bobYaw));
      bobYaw += dYaw * Math.min(1, dt * 5 * rush);
      bob.holder.rotation.y = bobYaw;
      bob.update(dt * rush, t);
      return;
    }
    const d = Math.atan2(Math.sin(bobTurn - bobYaw), Math.cos(bobTurn - bobYaw));
    bobYaw += d * Math.min(1, dt * 3);
    bob.holder.rotation.y = bobYaw;
    bob.update(dt, t);
  };

  const enterHall = (at: { x: number; z: number; yaw: number }) => {
    hall ??= buildHall({ inventory, reduce: deps.reduce, stats: deps.stats });
    place = 'hall';
    hallFor = 0;
    deps.onArea?.('hall');
    // the Great Library's a door away: ask for its shelves now, while nothing's being built
    if (deps.backlogOpen !== false) void openLibrary();
    // Bob's on his break at the table (whatever room you last saw him in)
    endBeat();
    hall.addBob(ensureBob().holder);
    bobAt.set(HALL_BOB[0], HALL_BOB[1]);
    bobRest = bobYaw = bobTurn = HALL_BOB[2];
    // sitting at the break room table over the pizza
    bobSeated = true;
    bob!.setMode('seated');
    greeted = false;
    resetPizza();
    pos.set(at.x, EYE, at.z);
    shrink = 1;
    yaw = at.yaw;
    pitch = -0.03;
    hall.sense(pos.x, pos.z); // the sensor by the door catches you straight away
  };
  /** Whose library it is: kept for the Backlog's portrait, which is built later. */
  let member: Membership | null = null;
  /**
   * The Backlog, got ready while you're still in the back hall, so the emergency exit has it waiting: built a step at a
   * time, then its shaders and textures sent to the graphics card. (Its six rooms wait till you're in there.)
   */
  function* backlogAhead(): Generator<void, BacklogStage> {
    const built = yield* backlogSteps({ inventory, seed: Date.now(), controlled: true, reduce: deps.reduce, owns: deps.owns, steamSince: () => steamSince, prepare: deps.prepare && ((roots, sc) => deps.prepare!(roots, sc, camera)) });
    aheadStage = built;
    built.scene.traverse((o) => {
      // (one on no layer at all only lends its settings to the real ones, engine/lightPool)
      if ((o as THREE.Light).isLight && o.layers.mask) o.layers.enable(HI_RES_LAYER);
    });
    // (as from the Rotunda's floor: its lamps are lit from there on, and how many are lit is part of every shader)
    built.focus(BACKLOG_ROTUNDA[1], BACKLOG_ROTUNDA[0]);
    yield;
    if (!hurry) yield* deps.prepare?.([...built.scene.children], built.scene, camera) ?? [];
    return built;
  }
  let ahead: Generator<void, BacklogStage> | null = null;
  /** Seconds in the hall this time. */
  let hallFor = 0;
  /** It, once it's built: ours to clear away if you never go in. */
  let aheadStage: BacklogStage | null = null;
  /** You're on your way through: no time left for a little each frame. */
  let hurry = false;
  let aheadDone = false;
  /** Get on with it for about `ms`. */
  const workAhead = (ms: number) => {
    if (deps.backlogOpen === false || aheadDone) return;
    ahead ??= backlogAhead();
    const until = performance.now() + ms;
    do aheadDone = !!ahead.next().done;
    while (!aheadDone && performance.now() < until);
  };
  const enterBacklogRoom = () => {
    hall?.quiet(); // taps and the microwave don't follow you through the emergency exit
    const n = visits();
    countVisit(n + 1);
    // the whole chain of years, newest first; it looks the same at any hour
    hurry = true;
    stage = aheadDone && aheadStage ? aheadStage : finish(ahead ?? backlogAhead());
    ahead = aheadStage = null;
    hurry = aheadDone = false;
    place = 'backlog';
    deps.onArea?.('backlog');
    stage.setMember(member);
    // the hatch in the Rotunda floor and the planetarium's stairs: a blink, and you're at the other end
    stage.onStairs = (down) => {
      if (swapping || !stage) return;
      swapping = true;
      keys.clear();
      deps.blink(() => {
        swapping = false;
        if (!stage) return;
        goBelow(down);
        const at = stage.stairsTo(down);
        pos.set(at.x, EYE + at.floor, at.z);
        shrink = 1;
        yaw = at.yaw;
        pitch = down ? 0.12 : -0.08;
        hopT = -1;
        if (down) deps.warm?.(stage.scene, camera); // the moon set's materials, while it's still black
      });
    };
    pos.set(BACKLOG_ENTRY[0], EYE, BACKLOG_ENTRY[1]);
    shrink = 1;
    yaw = 0; // straight ahead at the Archives door (left) and Bob's reception window (right)
    pitch = -0.04;
    ensureBob();
    // Bob's desk is behind the sliding-glass window; first visit of the session, he isn't at it yet
    stage.scene.add(bob!.holder);
    // everything's built while the screen's black: get it ready to draw now too, not on the first frames in view
    // (from the Rotunda's floor: its lamps are lit from there on, and how many are lit is part of every shader)
    stage.focus(BACKLOG_ROTUNDA[1], BACKLOG_ROTUNDA[0]);
    deps.warm?.(stage.scene, camera);
    stage.focus(pos.z, pos.x);
    placeBob(BACKLOG_BOB[0], BACKLOG_BOB[1], 0, true);
    deskEnter();
    setBobRoom(-1);
    youRoom = -1; // in the Lobby until you check in and enter the Archives
    greeted = true;
    // SAM drops by on some visits (never the first: Bob gets the room to himself)
    visitIn = n > 0 && !deps.closed() && Math.random() < 0.6 ? 14 + Math.random() * 18 : Infinity;
    if (receptionDone) {
      const here = stage;
      window.setTimeout(() => stage === here && bobSeated && bobSays(pick(BOB_WELCOME_BACK)), 1800);
    }
  };
  const leaveBacklogRoom = () => {
    if (!stage) return;
    if (visit) endVisit();
    bobFromSpace();
    endBeat(); // his costume belongs to the room
    bob?.holder.removeFromParent(); // keep Bob (and his textures) for next time
    stopRoomSound();
    stage.dispose();
    stage = null;
  };
  /** The rooms' own sounds, from where you're standing (or, arranging, from where you're looking). */
  const hearRooms = (x: number, z: number, dt: number) => {
    if (!stage) return;
    const here = stage;
    const ri = here.roomOf(x, z);
    // down in the planetarium you're under the Rotunda, not in it
    const doors = ri >= 0 || pos.y < 0 ? [] : WHY_ROOMS.map((r, i) => ({ r, i })).filter(({ i }) => here.doorway(i).open);
    updateRoomSound(
      {
        room: WHY_ROOMS[ri]?.id ?? null,
        x,
        z,
        yaw,
        doors: doors.map(({ r, i }) => ({ room: r.id, dist: Math.hypot(here.doorway(i).outside[0] - x, here.doorway(i).outside[1] - z) })),
        spots: here.soundSpots,
      },
      dt,
    );
  };
  /** Your footsteps and the room tone, wherever back here you are. */
  let steppedX = pos.x;
  let steppedZ = pos.z;
  const NO_FIRES: Array<[number, number]> = [];
  const hearPlace = (dt: number) => {
    const [x, y, z] = pos;
    const gone = Math.hypot(x - steppedX, z - steppedZ);
    steppedX = x;
    steppedZ = z;
    let place: Place | null = null;
    let surface: Surface = 'vinyl';
    if (stage) {
      const ri = stage.roomOf(x, z);
      if (y < 0) [place, surface] = ['planetarium', 'carpet'];
      else if (ri >= 0) surface = ROOM_SURFACE[WHY_ROOMS[ri].id];
      else ({ place, surface } = backlogSpace(z));
    } else {
      const within = (r: { x0: number; x1: number; z0: number; z1: number }) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
      place = within(STOCK) ? 'stockroom' : within(BREAK) ? 'break' : within(LOO) ? 'restroom' : 'hall';
      if (place === 'stockroom') surface = 'concrete';
    }
    updatePlaceSound(place, dt);
    updateHearths({ x, z, yaw }, (place === 'library' && stage?.library?.fires()) || NO_FIRES, dt);
    // up a ladder or on the stairs, something's carrying you
    walkedOn(riding || editing || hopT >= 0 ? 0 : gone, surface, dt);
  };
  /** Through the EMERGENCY EXIT: the alarm doesn't sound. */
  const toBacklog = () => {
    if (place !== 'hall' || swapping || deps.backlogOpen === false) return;
    swapping = true;
    keys.clear();
    deps.blink(() => {
      swapping = false;
      enterBacklogRoom();
    });
  };
  /** Out of the Backlog: back through the emergency exit into the hall, lights as you left them. */
  const fromBacklog = () => {
    if (place !== 'backlog' || swapping) return;
    swapping = true;
    keys.clear();
    deps.blink(() => {
      swapping = false;
      leaveBacklogRoom();
      enterHall(HALL_FROM_EXIT);
    });
  };
  // the pizza view: the lid opens, then you lean over the box and look straight down at it
  let pizzaT = 0; // 0 standing .. 1 looking down
  let pizzaTarget = 0;
  let pizzaPts: ReturnType<HallStage['pizzaPoints']> | null = null;
  // how many times each slice has been picked up, whether you've had them all, and Bob's place in his lines
  const pizzaTurns = new Map<number, number>();
  let pizzaAll = false;
  let pizzaBob = 0;
  const standLook = new THREE.Vector3();
  // easing the view over to a toy that's showing you something (0 your own view .. 1 the toy's)
  let focusK = 0;
  const focusEye = new THREE.Vector3();
  const focusLook = new THREE.Vector3();
  // leaning in to read something in the hall (the cleaning log): 0 your own view .. 1 square on to it
  let inspectK = 0;
  const inspectEye = new THREE.Vector3();
  const inspectLook = new THREE.Vector3();
  const resetPizza = () => {
    pizzaT = pizzaTarget = 0;
    pizzaPts = null;
    inspectK = 0;
    if (hall) hall.inspecting = null;
    camera.up.set(0, 1, 0);
  };

  const leaveAll = () => {
    resetPizza();
    leaveBacklogRoom();
    bob?.holder.removeFromParent(); // out of the break room before it's disposed: we keep Bob
    hall?.dispose();
    hall = null;
    place = null;
    swapping = false;
  };

  /** The jump bar: a blink to one of this area's stops (or out through the door, for the sales floor and the hall). */
  const jump = (stop: string) => {
    if (swapping) return;
    if (place === 'hall' && hall) {
      if (stop === 'floor') return deps.onLeave();
      const at = HALL_STOPS[stop as keyof typeof HALL_STOPS];
      if (!at) return;
      swapping = true;
      keys.clear();
      deps.blink(() => {
        swapping = false;
        resetPizza();
        pos.set(at.x, EYE, at.z);
        yaw = at.yaw;
        pitch = -0.03;
        hall?.sense(pos.x, pos.z); // its door swings open, its lights come on
      });
      return;
    }
    if (place !== 'backlog' || !stage) return;
    if (stop === 'hall') return fromBacklog();
    if (stop !== 'lobby' && stop !== 'rotunda' && stop !== 'library') return;
    // the Archives door is buzz-locked until Bob checks you in: no skipping the queue
    if (stop !== 'lobby' && !stage.isCheckedIn()) return bobSays(pick(['Take a number first! Then the whole place is yours!', "Ticket first! It's the red thing! I love the red thing!"]));
    swapping = true;
    keys.clear();
    deps.blink(() => {
      swapping = false;
      if (!stage) return;
      seat = null;
      // (up off a log, out of the bounce house: a ride would only carry on and take you back)
      stage.letGo();
      focusK = 0;
      shrink = 1; // full size again (you may have jumped from beside an open secret door)
      goBelow(false);
      const [x, z] = stop === 'lobby' ? BACKLOG_ENTRY : stop === 'library' && stage.library ? BACKLOG_LIBRARY : BACKLOG_ROTUNDA;
      pos.set(x, EYE, z);
      yaw = 0;
      pitch = stop === 'lobby' ? -0.04 : 0.04;
    });
  };

  // down on the moon set: the ground isn't flat, you leave footprints, and the space bar hops you a good way up
  let hopT = -1; // seconds since you left the ground (-1: you're on it)
  let printX = 0;
  let printZ = 0;
  const moonwalk = (dt: number) => {
    const moon = stage?.moonwalk();
    if (!moon) return;
    const base = moon.floor(pos.x, pos.z) + EYE;
    if (hopT >= 0) {
      hopT += dt;
      if (hopT >= HOP_SECONDS) {
        hopT = -1;
        moon.land(pos.x, pos.z);
      }
      pos.y = base + hopHeight(Math.max(0, hopT));
      return;
    }
    pos.y += (base - pos.y) * Math.min(1, dt * 10);
    const [dx, dz] = [pos.x - printX, pos.z - printZ];
    if (Math.hypot(dx, dz) > 0.55) {
      // (not for wherever you were before the stairs)
      if (Math.hypot(dx, dz) < 1.5) moon.tread(pos.x, pos.z, Math.atan2(dx, -dz));
      printX = pos.x;
      printZ = pos.z;
    }
  };

  /** Arrange mode has the camera: the Backlog keeps going, you don't walk. */
  let editing = false;
  let riding = false; // something's carrying you up or down
  /** Where arrange mode is working (the room it shows), and the fog it lifted. */
  const editAt = new THREE.Vector2();
  let editFog: [number, number] | null = null;
  return {
    /** The Backlog as built (arrange mode moves its rooms' things), while you're in it. */
    get backlog() {
      return place === 'backlog' ? stage : null;
    },
    /** Where you're standing and looking, for arrange mode to start from and come back to. */
    eye: () => ({ x: pos.x, y: pos.y, z: pos.z, yaw, pitch }),
    /** Arrange mode takes the camera (on) and gives it back (off: you're where you were). */
    setEditing(on: boolean, at?: { x: number; z: number }) {
      editing = on;
      if (at) editAt.set(at.x, at.z);
      camera.far = on ? 400 : 140;
      camera.updateProjectionMatrix();
      const fog = stage?.scene.fog as THREE.Fog | undefined;
      if (on && fog && !editFog) {
        // no haze while arranging: the whole room, from as high up as you like
        editFog = [fog.near, fog.far];
        fog.near = 300;
        fog.far = 400;
      } else if (!on && fog && editFog) {
        [fog.near, fog.far] = editFog;
        editFog = null;
      }
    },
    jump,
    /** The Great Unplayed Library's controls (SAM's prompts, the card, the directory), while you're in the Backlog. */
    library: () => (place === 'backlog' ? (stage?.library?.controls ?? null) : null),
    /** Where you are back here: 'hall' or 'backlog' (null on the sales floor). */
    area: (): BackArea | null => (place === 'hall' || place === 'backlog' ? place : null),
    camera,
    get scene() {
      return place === 'hall' ? (hall?.scene ?? null) : (stage?.scene ?? null);
    },
    get active() {
      return place !== null;
    },
    get place() {
      return place;
    },
    /** In through EMPLOYEES ONLY: the hall, lights off. */
    enter() {
      if (place) return;
      enterHall(HALL_ENTRY);
    },
    leave() {
      leaveAll();
    },
    toBacklog,
    fromBacklog,
    hit(ndc: THREE.Vector2): BackroomHit {
      raycaster.setFromCamera(ndc, camera);
      if (place === 'hall') {
        const h = hall?.hit(raycaster) ?? null;
        // looking down at the pizza there's just the pizza (and Bob's elbow); standing up, a slice is only the box
        if (pizzaTarget === 1) return h?.kind === 'pizza-slice' || h?.kind === 'bob' ? h : null;
        return h?.kind === 'pizza-slice' ? { kind: 'pizza' } : h;
      }
      if (!stage) return null;
      /** Bob, with a wall between you: you can't click him through it. */
      const behind = stage.wallBetween(pos.x, pos.z, bobAt.x, bobAt.y);
      const live = stage.toys.filter((t) => t.active?.() !== false);
      const toyObjs = live.map((t) => t.obj);
      const targets = [...stage.exits, ...(bob?.holder.visible && !behind ? [bob.holder] : []), ...toyObjs];
      // the ray goes through walls: only what's in the room you're in answers (reach.ts)
      const here = stage;
      const hitsOf = (objs: THREE.Object3D[]) => raycaster.intersectObjects(objs, true).filter((h) => here.inReach(pos.x, pos.z, h.point.x, h.point.z, h.object));
      for (const h of hitsOf(targets)) {
        if (stage.exits.includes(h.object)) return { kind: 'backlog-exit' };
        // the nearest toy this hit belongs to (a segment, the machine, the viewer)
        let o: THREE.Object3D | null = h.object;
        while (o && !toyObjs.includes(o) && o !== bob?.holder) o = o.parent;
        const toy = o ? live.find((t) => t.obj === o) : undefined;
        // a toy that knows exactly what was hit (a book on a shelf), or nothing there: look further
        if (toy?.hitAt) {
          const dyn = toy.hitAt(h);
          if (dyn) return dyn as BackroomHit;
          continue;
        }
        // a toy that does something (Madame Poussière) does it on click, not on hover
        if (toy) return (toy.hit.kind === 'note' || toy.hit.kind === 'fortune') && toy.act ? { ...toy.hit, act: toy.act } : toy.hit;
        return { kind: 'bob' };
      }
      // things out of arm's reach that still answer a click (the jellyfish up in the dome)
      const far = live.filter((t) => t.reach);
      if (space && bob?.holder.visible) {
        // (nothing down there but the Earth is ever in front of him)
        raycaster.far = 18;
        const b = hitsOf([bob.holder])[0];
        const inFront = b && hitsOf(far.map((t) => t.obj))[0];
        raycaster.far = 9;
        if (b && !(inFront && inFront.distance < b.distance)) return { kind: 'bob' };
      }
      if (far.length) {
        raycaster.far = Math.max(...far.map((t) => t.reach ?? 0));
        const objs = far.map((t) => t.obj);
        const hits = hitsOf(objs);
        raycaster.far = 9;
        // a far toy that knows exactly what was hit (a book up on the gallery)
        for (const fh of hits) {
          let fo: THREE.Object3D | null = fh.object;
          while (fo && !objs.includes(fo)) fo = fo.parent;
          const ft = fo ? far.find((t) => t.obj === fo) : undefined;
          if (!ft?.hitAt) break;
          if (fh.distance > (ft.reach ?? 0)) break;
          const dyn = ft.hitAt(fh);
          if (dyn) return dyn as BackroomHit;
        }
        const h = hits[0];
        let o: THREE.Object3D | null = h?.object ?? null;
        while (o && !objs.includes(o)) o = o.parent;
        const toy = o ? far.find((t) => t.obj === o) : undefined;
        if (toy && !toy.hitAt && h && h.distance <= (toy.reach ?? 0)) return toy.hit.kind === 'note' && toy.act ? { ...toy.hit, act: toy.act } : toy.hit;
      }
      return null;
    },
    pokeBob() {
      if (!bob || !place) return;
      if (space) {
        if (space.out < OUT_SECONDS) return;
        if (space.flip >= 1 && !deps.reduce) {
          space.flip = 0;
          sfx.whoosh();
        }
        space.hello = 0;
        bob.react('happy');
        bobSays(BOB_SPACE_LINES[spaceLine++ % BOB_SPACE_LINES.length]);
        return;
      }
      bobTurn = Math.atan2(pos.x - bobAt.x, pos.z - bobAt.y);
      if (place === 'backlog' && stage && (bobSeated || !stage.isCheckedIn())) {
        deskBell();
        return;
      }
      // standing reactions would pop him out of a chair: seated, he just talks
      if (!bobSeated && !inChair()) {
        // on his rounds: he stops to talk to you
        if (beat && !visit) {
          bob.setMode('counter');
          beatWait = Math.max(beatWait, 3.4);
        }
        bob.react(pick<ClerkClip>(['acknowledge', 'nod-yes', 'happy', 'nod-hard']));
      }
      if (place === 'hall') bobSays(breakLines[bobPokes++ % breakLines.length]);
      else if (bobRoom >= 0) {
        const lines = bobRoomLines(WHY_ROOMS[bobRoom].id, oldestSealed?.title.split(':')[0]);
        greeted = true;
        bobSays(lines[roomPokes[bobRoom]++ % lines.length]);
      }
    },
    /** Lean over the pizza box (it opens first) or stand back up. Only in the break room. */
    pizza(open: boolean) {
      if (place !== 'hall' || !hall) return;
      if (open) {
        hall.openPizza();
        pizzaPts = hall.pizzaPoints();
        pizzaTarget = 1;
      } else {
        pizzaTarget = 0;
        hall.pointSlice(null);
      }
    },
    /** A slice of it was picked: it lifts, and somebody has something to say (now and then it's Bob, who's sitting right there). */
    pickSlice(slice: number): { who: Speaker; lines: string[] } | null {
      if (place !== 'hall' || !hall || pizzaT < 1 || pizzaTarget !== 1) return null;
      const slices = pizzaSlices(inventory);
      const sl = slices[slice];
      if (!sl || !hall.liftSlice(slice)) return null;
      if (sl.sealed) sfx.cheese();
      else sfx.crunch();
      const turn = pizzaTurns.get(slice) ?? 0;
      pizzaTurns.set(slice, turn + 1);
      const lifts = [...pizzaTurns.values()].reduce((t, n) => t + n, 0);
      if (bob) {
        if (!pizzaAll && slices.length > 2 && slices.every((_, i) => pizzaTurns.has(i))) {
          pizzaAll = true;
          return { who: 'bob', lines: ["That's every slice! You've met the whole pizza.", "I was saving it. But we could split it. In here. Whenever."] };
        }
        if (lifts % 4 === 3) return { who: 'bob', lines: PIZZA_BOB[pizzaBob++ % PIZZA_BOB.length] };
      }
      return { who: 'sam', lines: pizzaSliceLines(sl, turn) };
    },
    /** Raise the slice being pointed at (null: none). */
    pointSlice(slice: number | null) {
      hall?.pointSlice(slice);
    },
    /** Where the pie is on screen (NDC) once you're looking down at it, for the chart's labels. */
    pizzaAnchors() {
      if (!pizzaPts || pizzaT < 1 || pizzaTarget !== 1) return null;
      camera.updateMatrixWorld();
      const ndc = (v: THREE.Vector3): [number, number] => {
        const p = v.clone().project(camera);
        return [p.x, p.y];
      };
      const side = new THREE.Vector3().crossVectors(pizzaPts.up, new THREE.Vector3(0, 1, 0)).normalize();
      return {
        center: ndc(pizzaPts.center),
        rim: ndc(pizzaPts.center.clone().addScaledVector(side, pizzaPts.radius)),
        slices: pizzaPts.slices.map(ndc),
      };
    },
    /** You're in the bounce house: A jumps, whatever it's aimed at. */
    bouncing: () => place === 'backlog' && !editing && !!stage?.bouncing(),
    /** The space bar (or A, aimed at nothing): higher in the bounce house, or a low-gravity hop on the moon set. */
    hop() {
      if (place === 'backlog' && !editing && stage?.hop()) return;
      if (editing || swapping || hopT >= 0 || !stage?.moonwalk()) return;
      hopT = 0;
      sfx.hop(0);
    },
    putDown: () => place === 'backlog' && !editing && !!stage?.putDown(),
    setMember(m: Membership | null) {
      member = m;
      stage?.setMember(m);
    },
    /** What's been found through the planetarium's viewer. */
    setFound(found: FoundFigure[], total: number) {
      stage?.setFound(found, total);
      // (an empty sky is one that's being looked at through the viewer: it's counted when you step back)
      if (!total) return;
      skyDone = found.length >= total;
      if (skyDone) bobToSpace(true);
    },
    setSteamSince(iso: string | null) {
      steamSince = iso;
    },
    look(dx: number, dy: number) {
      if (editing) return;
      if (pizzaTarget === 1 || hall?.inspecting) return; // leaning over the box or reading up close: the view's fixed
      yaw += dx * 0.004; // drag right, look right
      pitch = Math.max(-1.2, Math.min(1.1, pitch - dy * 0.003)); // (as far as the sales floor's: a dot has to reach the floor and the ceiling)
    },
    update(dt: number, t: number) {
      if (place) hearPlace(dt);
      if (place === 'hall' && hall) {
        hall.update(dt, t);
        // (once the hall itself is up and drawn)
        hallFor += dt;
        if (hallFor > 0.6 && !swapping) workAhead(4);
        // the lid takes about half a second; you lean over as it finishes
        if (pizzaT !== pizzaTarget) pizzaT = pizzaTarget > pizzaT ? Math.min(1, pizzaT + dt * (deps.reduce ? 10 : 1.25)) : Math.max(0, pizzaT - dt * (deps.reduce ? 10 : 2.2));
        fwd.set(Math.sin(yaw), 0, -Math.cos(yaw));
        right.set(-fwd.z, 0, fwd.x);
        const sp = 2.4 * dt;
        const move = walkStep(walk, fwd, right, sp);
        // reading up close: any step, once you're in, backs you out
        const reading = hall.inspecting;
        if (reading && move.lengthSq() && inspectK > 0.5) hall.inspecting = null;
        if (hall.inspecting) {
          inspectEye.copy(hall.inspecting.eye);
          inspectLook.copy(hall.inspecting.look);
        }
        inspectK = deps.reduce ? (hall.inspecting ? 1 : 0) : Math.max(0, Math.min(1, inspectK + (hall.inspecting ? 2.0 : -3.0) * dt));
        const leaning = pizzaTarget === 1 || pizzaT > 0 || inspectK > 0;
        if (move.lengthSq() && !swapping && !leaning) {
          const nx = pos.x + move.x;
          const nz = pos.z + move.z;
          const stuck = hallBlocked(pos.x, pos.z);
          if (stuck || !hallBlocked(nx, pos.z)) pos.x = nx;
          if (stuck || !hallBlocked(pos.x, nz)) pos.z = nz;
          hall.sense(pos.x, pos.z);
          // the doors at both ends are clicks (Sam: hallway doors never open by themselves)
        }
        standLook.set(pos.x + Math.sin(yaw) * Math.cos(pitch), pos.y + Math.sin(pitch), pos.z - Math.cos(yaw) * Math.cos(pitch));
        // opening: the first ~40% is the lid going up while you stay put
        const k = pizzaPts ? Math.max(0, Math.min(1, (pizzaT - 0.4) / 0.6)) : 0;
        const e = k * k * (3 - 2 * k);
        camera.position.copy(pos);
        camera.up.set(0, 1, 0);
        if (pizzaPts && e > 0) {
          camera.position.lerp(pizzaPts.eye, e);
          standLook.lerp(pizzaPts.center, e);
          camera.up.lerp(pizzaPts.up, e).normalize();
        }
        if (inspectK > 0) {
          const ei = inspectK * inspectK * (3 - 2 * inspectK);
          camera.position.lerp(inspectEye, ei);
          standLook.lerp(inspectLook, ei);
        }
        camera.lookAt(standLook);
        if (bob && !greeted && Math.hypot(pos.x - bobAt.x, pos.z - bobAt.y) < 2.6) {
          greeted = true;
          bobSays(pick(breakLines.slice(0, 5)));
          if (!bobSeated) bobTurn = Math.atan2(pos.x - bobAt.x, pos.z - bobAt.y);
        }
        tickBob(dt, t);
        return;
      }
      if (!stage) return;
      if (editing) {
        // arrange mode flies the camera: the room it's working in (and its neighbors) are the ones drawn
        stage.focus(editAt.y, editAt.x);
        const fog = stage.scene.fog as THREE.Fog | null;
        if (fog && editFog) {
          fog.near = 300;
          fog.far = 400;
        }
        stage.update(dt, t);
        hearRooms(editAt.x, editAt.y, dt);
        tickBob(dt, t);
        return;
      }
      stage.focus(pos.z, pos.x);
      stage.update(dt, t);
      hearRooms(pos.x, pos.z, dt);
      // walking: same speed and keys as the sales floor
      fwd.set(Math.sin(yaw), 0, -Math.cos(yaw));
      right.set(-fwd.z, 0, fwd.x);
      // next to an open secret door you shrink to fit it; walk away and you grow back
      {
        const want = stage.shrinkFor(pos.x, pos.z);
        const ns = shrink + (want - shrink) * Math.min(1, dt * 3.5);
        pos.y += (ns - shrink) * EYE;
        shrink = ns;
      }
      const sp = 2.4 * dt * (0.45 + 0.55 * shrink);
      const move = walkStep(walk, fwd, right, sp);
      let changed = false; // came through a side door this frame
      // a scripted move (the library walking you to a shelf, up its stairs, up a ladder) has the controls until
      // it's done; a step breaks off a walk (not a climb)
      const driven = stage.drive(dt, move.lengthSq() > 0, move);
      riding = !!driven && Math.abs(driven.y - pos.y) > 1e-4;
      if (driven) {
        pos.set(driven.x, driven.y, driven.z);
        // (a ride can leave you to look around for yourself)
        yaw = driven.yaw ?? yaw;
        pitch = driven.pitch ?? pitch;
        move.set(0, 0, 0);
      }
      // a toy that wants your attention (Madame Poussière reading): the view eases over to it;
      // any step breaks away and gives you the view back
      const holder = stage.toys.find((ty) => ty.focus?.());
      const want = holder?.focus?.() ?? (watching && space ? { eye: pos, look: spaceAt } : null);
      if (want && move.lengthSq() && focusK > 0.5) {
        holder?.release?.();
        if (watching) stopWatching();
      }
      // sitting in the waiting area: any step stands you back up
      if (seat && move.lengthSq()) {
        standUp();
        move.set(0, 0, 0);
      }
      if (want) {
        focusEye.copy(want.eye);
        focusLook.copy(want.look);
      }
      focusK = deps.reduce ? (want ? 1 : 0) : Math.max(0, Math.min(1, focusK + (want ? 1.6 : -2.4) * dt));
      if (move.lengthSq() && !want) {
        const nx = pos.x + move.x;
        const nz = pos.z + move.z;
        // the library's spiral stairs: on one, it keeps you on the treads (and turns you with them)
        const onStair = stage.step(pos.x, pos.z, move.x, move.z, R * shrink);
        if (onStair) {
          pos.set(onStair.x, onStair.y - (1 - shrink) * EYE, onStair.z);
          yaw += onStair.turn;
        } else {
          // something moved onto you (the inchworm): any step gets you out
          const stuck = blocked(pos.x, pos.z);
          if (stuck || !blocked(nx, pos.z)) pos.x = nx;
          if (stuck || !blocked(pos.x, nz)) pos.z = nz;
        }
        const yawDelta = stage.portal(pos, R * shrink);
        const nowRoom = stage.roomOf(pos.x, pos.z);
        // through the static (every side door, and the folds across the Rotunda): the channel changes
        if (yawDelta || (nowRoom >= 0 && lastRoom >= 0 && nowRoom !== lastRoom)) {
          yaw += yawDelta;
          if (!deps.reduce) vhsGlitch(450);
          sfx.channel();
          changed = true;
        }
        lastRoom = nowRoom;
        if (Math.hypot(pos.x - stage.exitPoint.x, pos.z - stage.exitPoint.y) < 1.0) deps.onExitFront();
      }
      moonwalk(dt);
      standLook.set(pos.x + Math.sin(yaw) * Math.cos(pitch), pos.y + Math.sin(pitch), pos.z - Math.cos(yaw) * Math.cos(pitch));
      camera.position.copy(pos);
      if (focusK > 0) {
        const e = focusK * focusK * (3 - 2 * focusK);
        camera.position.lerp(focusEye, e);
        standLook.lerp(focusLook, e);
      }
      camera.lookAt(standLook);
      camera.updateMatrixWorld();
      stage.carry(camera, roomOf(pos.x, pos.z), dt);

      // whichever room you're going into, Bob's in it first: he's there as its doors open, or as you come through
      // the static at a side door. If he couldn't be (the doors were open already), he turns up while you look away.
      const opening = stage.openingRoom();
      if (opening >= 0) bobTurnsUp(opening, true);
      const r = roomOf(pos.x, pos.z);
      if (r >= 0 && r !== youRoom) {
        bobTurnsUp(r, changed);
        youRoom = r;
        lookAgain = 0.4;
      } else if (r >= 0 && r !== bobRoom && (lookAgain -= dt) <= 0) {
        lookAgain = 0.4;
        bobTurnsUp(r, false);
      }
      // you've been gone a while: he's glad to see you again
      if (bobRoom >= 0 && r !== bobRoom) awayFor += dt;
      else {
        if (awayFor > 15) greeted = false;
        awayFor = 0;
      }
      // back in the Lobby: he comes back to his desk
      const inLobby = pos.z > -BACKLOG_LOBBY_D;
      if (inLobby && !wasLobby) bobBackToDesk();
      wasLobby = inLobby;
      // found him: the first time, he says what the room is; then the others in turn
      if (beat && bob?.holder.visible && !greeted && !visit && r === bobRoom && Math.hypot(pos.x - bobAt.x, pos.z - bobAt.y) < 3.2) {
        greeted = true;
        const n = beatGreets.get(beat) ?? 0;
        beatGreets.set(beat, n + 1);
        bobSays(beat.greet[n % beat.greet.length]);
        // on his rounds: he stops to say it (in his chair, he stays there)
        if (!inChair()) {
          bobTurn = Math.atan2(pos.x - bobAt.x, pos.z - bobAt.y);
          bob.setMode('counter');
          beatWait = 3;
        }
      }
      tickDesk(dt);
      tickBob(dt, t);
      updateVisit(dt);
    },
    dispose() {
      leaveAll();
      aheadStage?.dispose();
      ahead = aheadStage = null;
      bob?.dispose();
      spaceGear?.dispose();
    },
  };
}

export type Backroom = ReturnType<typeof createBackroom>;
