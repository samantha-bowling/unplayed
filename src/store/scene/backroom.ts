import * as THREE from 'three';
import { HI_RES_LAYER } from '../engine/pixelRenderer';
import { canvasTexture } from '../engine/textures';
import { createNavGrid } from '../engine/nav';
import type { Inventory, StoreItem } from '../data/inventory';
import { BOB_MODEL_URL, createClerk, type ClerkClip, type ClerkController } from './clerkRig';
import { BACKLOG_BOB, BACKLOG_BOB_SPOTS, BACKLOG_ENTRY, BACKLOG_PALLET, BACKLOG_ROOM, buildBacklog, type BacklogStage } from './backlog';
import type { LibraryStats } from '../lib/libraryStats';
import { buildHall, HALL_BOB, HALL_ENTRY, HALL_EXIT_Z, HALL_FROM_EXIT, type HallHit, type HallStage } from './hall';

/**
 * Behind EMPLOYEES ONLY: first a perfectly normal back of house (the hall and the stockroom, see
 * hall.ts), and through the EMERGENCY EXIT at the end of the hall, the Backlog.
 *
 * Bob works back here and never comes out front. He's on his break by the vending machine when you
 * come in, and once you're through the emergency exit he's somehow already in the Backlog: whenever you
 * walk into a room he may turn up in it, always somewhere you weren't looking, never explaining.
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
  keys: Set<string>;
  /** SAM's gone home: no visits. */
  closed: () => boolean;
  reduce: boolean;
  /** Walked out of the hall (or clicked the door): the store swaps you back to the sales floor. */
  onLeave: () => void;
  /** Black out for a beat, then run this (the cut between the hall and the Backlog). */
  blink: (then: () => void) => void;
  /** Walked out of the planetarium's EXIT: the store lets you in at the front door. */
  onExitFront: () => void;
  /** SAM's done visiting: put her back behind the counter. */
  returnSam: () => void;
  /** Clean score and dust factors when signed in; filled in as they load. */
  stats: LibraryStats;
}

export type BackroomHit = { kind: 'backlog-exit' } | { kind: 'bob' } | { kind: 'telescope' } | { kind: 'front-exit' } | Exclude<HallHit, null> | null;

type Speaker = 'sam' | 'bob';
type Beat = [Speaker, string, ClerkClip];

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
const R = 0.25;

export function createBackroom(deps: BackroomDeps) {
  const { inventory, sam, clerk, keys } = deps;
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 40);
  let stage: BacklogStage | null = null;
  let hall: HallStage | null = null;
  let place: 'hall' | 'backlog' | null = null;
  let swapping = false;
  let bob: ClerkController | null = null;
  const pos = new THREE.Vector3();
  let yaw = 0;
  let pitch = 0;
  const raycaster = new THREE.Raycaster();
  raycaster.far = 9;
  raycaster.layers.enableAll();

  // numbers for the talk
  const sealed = inventory.shelved.filter((i) => !i.played && !i.extra).length;
  const hidden = inventory.stockroom.length;
  const top: StoreItem | undefined = [...inventory.shelved].sort((a, b) => b.playtimeMinutes - a.playtimeMinutes)[0];
  const topHours = top ? Math.round(top.playtimeMinutes / 60) : 0;

  const talks = (year: string): Beat[][] => {
    const t: Beat[][] = [
      [
        ['sam', 'Did you eat my yogurt?', 'thoughtful'],
        ['bob', 'Define "your."', 'cocky'],
        ['sam', 'Unbelievable.', 'shake-annoyed'],
      ],
      [
        ['bob', 'Cover the counter for me?', 'acknowledge'],
        ['sam', 'No.', 'shake-no'],
        ['bob', 'Cool.', 'nod-yes'],
      ],
      [
        ['sam', `${sealed} still sealed out front.`, 'thoughtful'],
        ['bob', 'Shrink wrap is a lifestyle.', 'cocky'],
        ['sam', 'Put that on a shirt.', 'nod-sarcastic'],
      ],
      [
        ['bob', 'Did you feed the inchworm?', 'thoughtful'],
        ['sam', "It's made of genres, Bob.", 'whatever'],
        ['bob', 'So... no.', 'sigh'],
      ],
      [
        ['sam', 'Why are you always back here?', 'dismiss'],
        ['bob', 'Inventory.', 'acknowledge'],
        ['sam', "You're on your phone.", 'shake-annoyed'],
        ['bob', 'Inventory.', 'nod-hard'],
      ],
      [
        ['bob', `Everything from ${year} ends up back here.`, 'look-away'],
        ['sam', 'They bought it. They meant well.', 'whatever'],
        ['bob', 'Vintage.', 'nod-lengthy'],
      ],
    ];
    if (hidden)
      t.push([
        ['bob', `${hidden} hidden in the cage.`, 'thoughtful'],
        ['sam', "They're not hidden. They're resting.", 'whatever'],
        ['bob', 'Like you.', 'cocky'],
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
  const bobLines = (year: string) => [
    'Employees only. That means me.',
    "I'm doing inventory.",
    hidden ? `${hidden} in the cage. I counted twice.` : 'Nobody hides anything anymore.',
    "Tell SAM I'm on break.",
    `This is the ${year} room. Mostly.`,
    "Don't touch the pallet. It's load-bearing.",
    'You came back here on purpose?',
  ];
  const breakLines = [
    "I'm on break.",
    'This is my break room. You can stand in it.',
    "The vending machine ate my dollar in 2004. I'm waiting it out.",
    "The emergency exit's down the hall. It's fine.",
    "Don't tell SAM I'm in here. She knows.",
    top ? `Employee of the Month: ${top.title}. Again.` : 'Employee of the Month: vacant. Again.',
  ];
  // what he says when you find him in a room (he got there first; he doesn't explain)
  const oldestSealed = [...inventory.shelved]
    .filter((i) => !i.played && !i.extra && i.releaseDate)
    .sort((a, b) => a.releaseDate!.localeCompare(b.releaseDate!))[0];
  const roomLines = (year: string) => [
    `This is ${year}. I like ${year}.`,
    'You took the long way.',
    "I've been here. Inventory.",
    'I walk fast. You walk normal.',
    `${year} was a good year. For shrink wrap.`,
    "Don't make it weird.",
  ];
  const lastRoomLine = oldestSealed ? `Sometimes I think about opening ${oldestSealed.title.split(':')[0]}. Then I don't.` : 'Sometimes I think about opening one. Then I don\'t.';
  let bobPokes = 0;
  let roomLine = 0;

  // ---- speech bubbles: paper slips over their heads, the speaker's colour round the edge
  type Bubble = {
    s: THREE.Sprite;
    who: THREE.Object3D;
    h: number;
    life: number;
    age: number;
  };
  const bubbles: Bubble[] = [];
  const say = (who: Speaker, text: string) => {
    const here = place === 'hall' ? hall?.scene : stage?.scene;
    if (!here) return;
    const holder = who === 'sam' ? sam : bob?.holder;
    if (!holder) return;
    bubbles.filter((b) => b.who === holder).forEach((b) => (b.age = b.life)); // one each
    const words = text.split(' ');
    const lines: string[] = [''];
    words.forEach((w) => {
      const l = lines[lines.length - 1];
      if (l && (l + ' ' + w).length > 24) lines.push(w);
      else lines[lines.length - 1] = l ? l + ' ' + w : w;
    });
    const color = who === 'sam' ? '#ef5dff' : '#5b8cff';
    const H = 28 + lines.length * 26;
    const tex = canvasTexture(320, H, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#0b0c0b';
      g.fillRect(4, 4, w - 4, h - 4);
      g.fillStyle = color;
      g.fillRect(0, 0, w - 4, h - 4);
      g.fillStyle = '#f4efd8';
      g.fillRect(4, 4, w - 12, h - 12);
      g.fillStyle = color;
      g.font = 'bold 13px monospace';
      g.fillText(who.toUpperCase(), 12, 20);
      g.fillStyle = '#1b1c22';
      g.font = 'bold 20px monospace';
      lines.forEach((l, i) => g.fillText(l, 12, 42 + i * 24));
    });
    tex.magFilter = THREE.LinearFilter;
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        fog: false,
        sizeAttenuation: false,
      }),
    );
    // a fixed size on screen, so it reads from across the room
    s.scale.set(0.3, (0.3 * H) / 320, 1);
    s.layers.set(HI_RES_LAYER);
    here.add(s);
    bubbles.push({
      s,
      who: holder,
      h: who === 'sam' ? 2.0 : 2.15,
      life: 1.8 + text.length * 0.05,
      age: 0,
    });
  };
  const clearBubbles = () =>
    bubbles.splice(0).forEach((b) => {
      b.s.removeFromParent();
      b.s.material.map?.dispose();
      b.s.material.dispose();
    });

  // ---- Bob: loaded on the first trip back here, kept between visits
  let bobYaw = 0;
  let bobTurn = 0; // the yaw he's turning toward
  let bobNext = 3;
  const bobAt = new THREE.Vector2(BACKLOG_BOB[0], BACKLOG_BOB[1]); // where he's standing (x, z)
  let bobRest = 0; // the way he faces when nobody's around (the shelf, the pallet)
  let bobLook = 0; // and the way he glances (into the room)
  let bobRoom = 0; // which Backlog room he's in
  let youRoom = 0;
  let greeted = true; // said his line since he last turned up
  const ensureBob = () => (bob ??= createClerk(undefined, { url: BOB_MODEL_URL, idle: 'neutral-idle', standIn: false }));
  // Bob only ever appears where you aren't looking: a newly placed Bob stays hidden until his model
  // has loaded and his spot is out of view (or, when you walk in on him, he's shown at once if ready)
  let showWhenSafe = false;
  const placeBob = (x: number, z: number, rest: number, look: number, showNow = false) => {
    if (!bob) return;
    bob.holder.visible = showNow && bob.loaded;
    showWhenSafe = !bob.holder.visible;
    bobAt.set(x, z);
    bob.holder.position.set(x, 0, z);
    bobRest = rest;
    bobLook = look;
    bobYaw = bobTurn = rest;
    bob.holder.rotation.y = rest;
  };
  const roomOf = (z: number) => Math.max(0, Math.min((stage?.years.length ?? 1) - 1, Math.floor(-z / BACKLOG_ROOM.d)));
  /** Could you see (x, z) from here, looking any way within the view plus a wide margin? Walls don't count. */
  const inView = (x: number, z: number) => {
    const dx = x - pos.x;
    const dz = z - pos.z;
    if (Math.hypot(dx, dz) < 1.2) return true;
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    const off = Math.atan2(Math.sin(Math.atan2(dx, -dz) - yaw), Math.cos(Math.atan2(dx, -dz) - yaw));
    return Math.abs(off) < half + 0.55;
  };
  /**
   * You've walked into room r: two times in three, Bob is already in it. Always somewhere out of your
   * view (now and then, right behind you), never somewhere you'd see him appear.
   */
  const bobMaybeTurnsUp = (r: number) => {
    if (!stage || !bob || visit || r === bobRoom || Math.random() > 0.65) return;
    const oz = -r * BACKLOG_ROOM.d;
    const ok = (x: number, z: number) => Math.hypot(x - pos.x, z - pos.z) > 1.3 && !inView(x, z) && !blocked(x, z);
    // right behind you, facing your back
    fwd.set(Math.sin(yaw), 0, -Math.cos(yaw));
    const bx = pos.x - fwd.x * 1.5;
    const bz = pos.z - fwd.z * 1.5;
    if (Math.random() < 0.3 && roomOf(bz) === r && ok(bx, bz)) {
      const face = Math.atan2(pos.x - bx, pos.z - bz);
      placeBob(bx, bz, face, face);
    } else {
      const spots = BACKLOG_BOB_SPOTS.map(([x, z]) => [x, z + oz] as [number, number]).filter(([x, z]) => ok(x, z));
      if (!spots.length) return;
      const [x, z] = pick(spots);
      // turned to the shelves, mostly; he glances at the doorway you came through
      const rest = Math.atan2(BACKLOG_PALLET[0] - x, BACKLOG_PALLET[1] + oz - z) + (Math.random() - 0.5) * 1.2;
      placeBob(x, z, rest, Math.atan2(-1.2 - x, oz - z));
    }
    bobRoom = r;
    greeted = false;
    bobNext = 3;
  };

  // ---- SAM's visit
  type Visit = {
    stage: 'in' | 'chat' | 'out';
    pts: THREE.Vector3[];
    i: number;
    beats: Beat[];
    b: number;
    t: number;
  };
  let visit: Visit | null = null;
  let visitIn = Infinity;
  const navFor = (s: BacklogStage) => createNavGrid(s.bounds, s.obstacles, 0.26);
  let nav: ReturnType<typeof navFor> | null = null;
  const route = (from: [number, number], to: [number, number]) => (nav?.path(from, to) ?? null)?.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const startVisit = () => {
    if (!stage || !bob) return;
    // SAM isn't walking six rooms deep to find him: she only comes when he's in the first room
    if (bobRoom !== 0) {
      visitIn = 10;
      return;
    }
    const spot: [number, number] = [bobAt.x - 0.85, bobAt.y + 0.75];
    const pts = route([BACKLOG_ENTRY[0], BACKLOG_ENTRY[1]], spot);
    if (!pts) return;
    sam.position.set(BACKLOG_ENTRY[0], 0, 0.4);
    sam.rotation.y = Math.PI;
    stage.scene.add(sam);
    clerk.pointAt(null);
    clerk.setMode('walk');
    visit = {
      stage: 'in',
      pts,
      i: 0,
      beats: pick(talks(stage.year)),
      b: 0,
      t: 0,
    };
  };
  const endVisit = () => {
    visit = null;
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
    if (v.stage === 'in' && step(v.pts[v.i], dt) && ++v.i >= v.pts.length) {
      v.stage = 'chat';
      v.t = 0.6;
      clerk.setMode('stand');
      sam.rotation.y = Math.atan2(bobAt.x - sam.position.x, bobAt.y - sam.position.z);
      bobTurn = Math.atan2(sam.position.x - bobAt.x, sam.position.z - bobAt.y);
    } else if (v.stage === 'chat' && (v.t -= dt) <= 0) {
      if (v.b < v.beats.length) {
        const [who, text, clip] = v.beats[v.b++];
        say(who, text);
        (who === 'sam' ? clerk : bob)?.react(clip);
        v.t = 1.6 + text.length * 0.045;
      } else {
        const back = route([sam.position.x, sam.position.z], [BACKLOG_ENTRY[0], BACKLOG_ENTRY[1]]) ?? [];
        v.stage = 'out';
        v.pts = [...back, new THREE.Vector3(BACKLOG_ENTRY[0], 0, 0.5)];
        v.i = 0;
        clerk.setMode('walk');
        bobNext = 2;
      }
    } else if (v.stage === 'out' && step(v.pts[v.i], dt) && ++v.i >= v.pts.length) endVisit();
  };

  // ---- walking
  const blocked = (x: number, z: number) => {
    if (!stage) return true;
    const [x0, x1, z0] = stage.bounds;
    if (x < x0 + 0.3 || x > x1 - 0.3 || z < z0 + 0.3) return true;
    // the doorway is the only way out the front
    if (z > -0.35 && Math.abs(x - BACKLOG_ENTRY[0]) > 0.45) return true;
    if (bob?.holder.parent === stage.scene && Math.hypot(x - bobAt.x, z - bobAt.y) < 0.45) return true;
    if (visit && Math.hypot(x - sam.position.x, z - sam.position.z) < 0.45) return true;
    return stage.obstacles.some(([a, b, c, d]) => x > a - R && x < b + R && z > c - R && z < d + R);
  };
  const hallBlocked = (x: number, z: number) => {
    if (!hall) return true;
    if (bob && hall && bob.holder.parent === hall.scene && Math.hypot(x - HALL_BOB[0], z - HALL_BOB[1]) < 0.45) return true;
    return hall.blocked(x, z, R);
  };
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();

  /** Bob, wherever he is: back to what he was looking at, a glance round now and then, turns to whoever's close. */
  const tickBob = (dt: number, t: number) => {
    if (!bob || !bob.holder.parent) return;
    if (showWhenSafe && bob.loaded && (place !== 'backlog' || !inView(bobAt.x, bobAt.y))) {
      bob.holder.visible = true;
      showWhenSafe = false;
    }
    if (!visit && (bobNext -= dt) <= 0) {
      bobNext = 6 + Math.random() * 7;
      const near = Math.hypot(pos.x - bobAt.x, pos.z - bobAt.y) < 3;
      if (near) bobTurn = Math.atan2(pos.x - bobAt.x, pos.z - bobAt.y);
      else if (Math.random() < 0.5) bobTurn = Math.abs(bobTurn - bobRest) < 0.01 ? bobLook : bobRest;
      else if (!deps.reduce) bob.react(pick<ClerkClip>(['thoughtful', 'look-away', 'sigh', 'whatever', 'nod-lengthy']));
    }
    const d = Math.atan2(Math.sin(bobTurn - bobYaw), Math.cos(bobTurn - bobYaw));
    bobYaw += d * Math.min(1, dt * 3);
    bob.holder.rotation.y = bobYaw;
    bob.update(dt, t);
  };
  /** Bubbles ride along over their speakers' heads, then fade. */
  const tickBubbles = (dt: number) => {
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.age += dt;
      b.s.position.set(b.who.position.x, b.h + Math.min(0.08, b.age * 0.3), b.who.position.z);
      b.s.material.opacity = Math.min(1, (b.life - b.age) * 3);
      if (b.age >= b.life) {
        b.s.removeFromParent();
        b.s.material.map?.dispose();
        b.s.material.dispose();
        bubbles.splice(i, 1);
      }
    }
  };

  const enterHall = (at: { x: number; z: number; yaw: number }) => {
    hall ??= buildHall({ inventory, reduce: deps.reduce, stats: deps.stats });
    place = 'hall';
    // Bob's on his break by the vending machine (whatever room you last saw him in)
    hall.addBob(ensureBob().holder);
    bobAt.set(HALL_BOB[0], HALL_BOB[1]);
    bobRest = bobLook = bobYaw = bobTurn = HALL_BOB[2];
    greeted = false;
    resetPizza();
    pos.set(at.x, EYE, at.z);
    yaw = at.yaw;
    pitch = -0.03;
    hall.sense(pos.x, pos.z); // the sensor by the door catches you straight away
  };
  const enterBacklogRoom = () => {
    const n = visits();
    countVisit(n + 1);
    // the whole chain of years, newest first; it looks the same at any hour
    stage = buildBacklog({ inventory, seed: Date.now(), controlled: true });
    stage.scene.traverse((o) => {
      if ((o as THREE.Light).isLight) o.layers.enable(HI_RES_LAYER);
    });
    nav = navFor(stage);
    place = 'backlog';
    pos.set(BACKLOG_ENTRY[0], EYE, BACKLOG_ENTRY[1]);
    yaw = Math.atan2(0.4, 9.3); // down the room, toward Bob's corner
    pitch = -0.04;
    ensureBob();
    // somehow already here, by the first room's pallet
    stage.scene.add(bob!.holder);
    placeBob(BACKLOG_BOB[0], BACKLOG_BOB[1], Math.atan2(BACKLOG_PALLET[0] - BACKLOG_BOB[0], BACKLOG_PALLET[1] - BACKLOG_BOB[1]), Math.atan2(BACKLOG_ENTRY[0] - BACKLOG_BOB[0], BACKLOG_ENTRY[1] - BACKLOG_BOB[1]), true);
    bobRoom = youRoom = 0;
    greeted = true; // the first room has its own hello
    bobNext = 4;
    // SAM drops by on some visits (never the first: Bob gets the room to himself)
    visitIn = n > 0 && !deps.closed() && Math.random() < 0.6 ? 14 + Math.random() * 18 : Infinity;
    window.setTimeout(() => stage && say('bob', n === 0 ? 'Oh. Hey. Nobody comes back here.' : pick(['You again.', 'Beat you here.', 'Took you long enough.'])), 2200);
  };
  const leaveBacklogRoom = () => {
    if (!stage) return;
    if (visit) endVisit();
    clearBubbles();
    bob?.holder.removeFromParent(); // keep Bob (and his textures) for next time
    stage.dispose();
    stage = null;
    nav = null;
  };
  /** Through the EMERGENCY EXIT: the alarm doesn't sound. */
  const toBacklog = () => {
    if (place !== 'hall' || swapping) return;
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
  const standLook = new THREE.Vector3();
  const resetPizza = () => {
    pizzaT = pizzaTarget = 0;
    pizzaPts = null;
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

  return {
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
      if (place === 'hall') return hall?.hit(raycaster) ?? null;
      if (!stage) return null;
      const toyObjs = stage.toys.map((t) => t.obj);
      const targets = [...stage.exits, ...(bob?.holder.visible ? [bob.holder] : []), ...toyObjs];
      for (const h of raycaster.intersectObjects(targets, true)) {
        if (stage.exits.includes(h.object)) return { kind: 'backlog-exit' };
        // the nearest toy this hit belongs to (a segment, the machine, the viewer)
        let o: THREE.Object3D | null = h.object;
        while (o && !toyObjs.includes(o) && o !== bob?.holder) o = o.parent;
        const toy = o ? stage.toys.find((t) => t.obj === o) : undefined;
        // a toy that does something (the fortune machine) does it when the note is shown, not on hover
        if (toy) return toy.hit.kind === 'note' && toy.act ? { ...toy.hit, act: toy.act } : toy.hit;
        return { kind: 'bob' };
      }
      return null;
    },
    pokeBob() {
      if (!bob || !place) return;
      bobTurn = Math.atan2(pos.x - bobAt.x, pos.z - bobAt.y);
      bob.react(pick<ClerkClip>(['acknowledge', 'look-away', 'whatever', 'nod-sarcastic', 'sigh']));
      if (place === 'hall') say('bob', breakLines[bobPokes++ % breakLines.length]);
      else if (stage) say('bob', bobLines(stage.years[bobRoom] ?? stage.year)[bobPokes++ % 7]);
      bobNext = 6;
    },
    /** Lean over the pizza box (it opens first) or stand back up. Only in the break room. */
    pizza(open: boolean) {
      if (place !== 'hall' || !hall) return;
      if (open) {
        hall.openPizza();
        pizzaPts = hall.pizzaPoints();
        pizzaTarget = 1;
      } else pizzaTarget = 0;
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
        centre: ndc(pizzaPts.centre),
        rim: ndc(pizzaPts.centre.clone().addScaledVector(side, pizzaPts.radius)),
        slices: pizzaPts.slices.map(ndc),
      };
    },
    look(dx: number, dy: number) {
      if (pizzaTarget === 1) return; // leaning over the box: the view's fixed
      yaw += dx * 0.004; // drag right, look right
      pitch = Math.max(-0.7, Math.min(0.6, pitch - dy * 0.003));
    },
    update(dt: number, t: number) {
      if (place === 'hall' && hall) {
        hall.update(dt, t);
        // the lid takes about half a second; you lean over as it finishes
        if (pizzaT !== pizzaTarget) pizzaT = pizzaTarget > pizzaT ? Math.min(1, pizzaT + dt * (deps.reduce ? 10 : 1.25)) : Math.max(0, pizzaT - dt * (deps.reduce ? 10 : 2.2));
        const leaning = pizzaTarget === 1 || pizzaT > 0;
        fwd.set(Math.sin(yaw), 0, -Math.cos(yaw));
        right.set(-fwd.z, 0, fwd.x);
        const sp = 2.4 * dt;
        const move = new THREE.Vector3();
        if (keys.has('KeyW') || keys.has('ArrowUp')) move.addScaledVector(fwd, sp);
        if (keys.has('KeyS') || keys.has('ArrowDown')) move.addScaledVector(fwd, -sp);
        if (keys.has('KeyD') || keys.has('ArrowRight')) move.addScaledVector(right, sp);
        if (keys.has('KeyA') || keys.has('ArrowLeft')) move.addScaledVector(right, -sp);
        if (move.lengthSq() && !swapping && !leaning) {
          const nx = pos.x + move.x;
          const nz = pos.z + move.z;
          const stuck = hallBlocked(pos.x, pos.z);
          if (stuck || !hallBlocked(nx, pos.z)) pos.x = nx;
          if (stuck || !hallBlocked(pos.x, nz)) pos.z = nz;
          hall.sense(pos.x, pos.z);
          if (pos.z > -0.32 && Math.abs(pos.x) < 0.6) {
            // walked back into the door to the sales floor; step back so it can't fire twice
            pos.z = -0.4;
            return deps.onLeave();
          }
          if (pos.z < HALL_EXIT_Z + 0.06 && Math.abs(pos.x) < 0.5) toBacklog();
        }
        standLook.set(pos.x + Math.sin(yaw) * Math.cos(pitch), pos.y + Math.sin(pitch), pos.z - Math.cos(yaw) * Math.cos(pitch));
        // opening: the first ~40% is the lid going up while you stay put
        const k = pizzaPts ? Math.max(0, Math.min(1, (pizzaT - 0.4) / 0.6)) : 0;
        const e = k * k * (3 - 2 * k);
        camera.position.copy(pos);
        camera.up.set(0, 1, 0);
        if (pizzaPts && e > 0) {
          camera.position.lerp(pizzaPts.eye, e);
          standLook.lerp(pizzaPts.centre, e);
          camera.up.lerp(pizzaPts.up, e).normalize();
        }
        camera.lookAt(standLook);
        if (bob && !greeted && Math.hypot(pos.x - bobAt.x, pos.z - bobAt.y) < 2.6) {
          greeted = true;
          say('bob', pick(breakLines.slice(0, 5)));
          bobTurn = Math.atan2(pos.x - bobAt.x, pos.z - bobAt.y);
          bobNext = 5;
        }
        tickBob(dt, t);
        tickBubbles(dt);
        return;
      }
      if (!stage) return;
      stage.focus(pos.z);
      stage.update(dt, t);
      // walking: same speed and keys as the sales floor
      fwd.set(Math.sin(yaw), 0, -Math.cos(yaw));
      right.set(-fwd.z, 0, fwd.x);
      const sp = 2.4 * dt;
      const move = new THREE.Vector3();
      if (keys.has('KeyW') || keys.has('ArrowUp')) move.addScaledVector(fwd, sp);
      if (keys.has('KeyS') || keys.has('ArrowDown')) move.addScaledVector(fwd, -sp);
      if (keys.has('KeyD') || keys.has('ArrowRight')) move.addScaledVector(right, sp);
      if (keys.has('KeyA') || keys.has('ArrowLeft')) move.addScaledVector(right, -sp);
      if (move.lengthSq()) {
        const nx = pos.x + move.x;
        const nz = pos.z + move.z;
        // something moved onto you (the inchworm): any step gets you out
        const stuck = blocked(pos.x, pos.z);
        if (stuck || !blocked(nx, pos.z)) pos.x = nx;
        if (stuck || !blocked(pos.x, nz)) pos.z = nz;
        if (Math.hypot(pos.x - stage.exitPoint.x, pos.z - stage.exitPoint.y) < 1.0) deps.onExitFront();
        if (pos.z > -0.05) {
          // back out through the door you came in by: the emergency exit, into the hall
          pos.z = -0.1;
          return fromBacklog();
        }
      }
      camera.position.copy(pos);
      camera.lookAt(pos.x + Math.sin(yaw) * Math.cos(pitch), pos.y + Math.sin(pitch), pos.z - Math.cos(yaw) * Math.cos(pitch));

      // you've walked into another room: maybe Bob's already in it
      const r = roomOf(pos.z);
      if (r !== youRoom) {
        youRoom = r;
        bobMaybeTurnsUp(r);
      }
      // found him: one line, about the room (the deepest one gets the almost-sincere one)
      if (bob && bob.holder.visible && !greeted && bobRoom === youRoom && Math.hypot(pos.x - bobAt.x, pos.z - bobAt.y) < 2.6) {
        greeted = true;
        const last = bobRoom === stage.years.length - 1 && bobRoom > 0;
        const ls = roomLines(stage.years[bobRoom]);
        say('bob', last ? lastRoomLine : ls[roomLine++ % ls.length]);
        bobTurn = Math.atan2(pos.x - bobAt.x, pos.z - bobAt.y);
        bobNext = 5;
      }
      tickBob(dt, t);
      updateVisit(dt);
      tickBubbles(dt);
    },
    dispose() {
      leaveAll();
      bob?.dispose();
    },
  };
}

export type Backroom = ReturnType<typeof createBackroom>;
