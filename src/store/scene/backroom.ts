import * as THREE from 'three';
import { HI_RES_LAYER } from '../engine/pixelRenderer';
import { canvasTexture } from '../engine/textures';
import { createNavGrid } from '../engine/nav';
import type { Inventory, StoreItem } from '../data/inventory';
import { BOB_MODEL_URL, createClerk, type ClerkClip, type ClerkController } from './clerkRig';
import { BACKLOG_BOB, BACKLOG_ENTRY, buildBacklog, type BacklogStage } from './backlog';
import { buildHall, HALL_ENTRY, HALL_EXIT_Z, HALL_FROM_EXIT, type HallHit, type HallStage } from './hall';

/**
 * Behind EMPLOYEES ONLY: first a perfectly normal back of house (the hall and the stockroom, see
 * hall.ts), and through the EMERGENCY EXIT at the end of the hall, the Backlog.
 *
 * The Backlog: walkable, and Bob, who works back there and never comes out.
 * SAM keeps the front; now and then, while you're in the back, she wanders in, has a word with Bob,
 * and goes back to the counter. Their lines float over their heads (you're overhearing, not being served).
 *
 * The room is built fresh on each visit: a different release year each time (rotating through your
 * years, most-sealed first), a new layout seed, and day or night from your clock (night after closing).
 */
export interface BackroomDeps {
  inventory: Inventory;
  sam: THREE.Object3D;
  clerk: ClerkController;
  keys: Set<string>;
  night: () => boolean;
  /** SAM's gone home: no visits. */
  closed: () => boolean;
  reduce: boolean;
  /** Walked out of the hall (or clicked the door): the store swaps you back to the sales floor. */
  onLeave: () => void;
  /** Black out for a beat, then run this (the cut between the hall and the Backlog). */
  blink: (then: () => void) => void;
  /** SAM's done visiting: put her back behind the counter. */
  returnSam: () => void;
}

export type BackroomHit = { kind: 'backlog-exit' } | { kind: 'bob' } | Exclude<HallHit, null> | null;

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

  // the years, most-sealed first; each visit takes the next one
  const sealedByYear = new Map<string, number>();
  inventory.shelved.concat(inventory.stockroom).forEach((i) => {
    const y = i.releaseDate?.slice(0, 4);
    if (y && !i.played && !i.extra) sealedByYear.set(y, (sealedByYear.get(y) ?? 0) + 1);
  });
  const years = [...sealedByYear.entries()].sort((a, b) => b[1] - a[1]).map(([y]) => y);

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
  let bobPokes = 0;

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
    if (!stage) return;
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
    stage.scene.add(s);
    bubbles.push({
      s,
      who: holder,
      h: who === 'sam' ? 2.2 : 2.35,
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

  // ---- Bob: loaded on the first visit, kept between visits
  let bobYaw = 0;
  let bobTurn = 0; // the yaw he's turning toward
  let bobNext = 3;
  const BOB_TO_PALLET = Math.atan2(-0.9 - BACKLOG_BOB[0], -9.9 - BACKLOG_BOB[1]);
  const BOB_TO_ROOM = Math.atan2(BACKLOG_ENTRY[0] - BACKLOG_BOB[0], BACKLOG_ENTRY[1] - BACKLOG_BOB[1]);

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
    const spot: [number, number] = [BACKLOG_BOB[0] - 0.85, BACKLOG_BOB[1] + 0.75];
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
      sam.rotation.y = Math.atan2(BACKLOG_BOB[0] - sam.position.x, BACKLOG_BOB[1] - sam.position.z);
      bobTurn = Math.atan2(sam.position.x - BACKLOG_BOB[0], sam.position.z - BACKLOG_BOB[1]);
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
    if (Math.hypot(x - BACKLOG_BOB[0], z - BACKLOG_BOB[1]) < 0.45) return true;
    if (visit && Math.hypot(x - sam.position.x, z - sam.position.z) < 0.45) return true;
    return stage.obstacles.some(([a, b, c, d]) => x > a - R && x < b + R && z > c - R && z < d + R);
  };
  const hallBlocked = (x: number, z: number) => {
    if (!hall) return true;
    const inside = hall.walkable.some(([a, b, c, d]) => x > a + R && x < b - R && z > c + R && z < d - R);
    // the doorway strip is narrow on purpose: count it without the radius along its length
    const door = hall.walkable[2];
    const inDoor = x > door[0] && x < door[1] && z > door[2] + R && z < door[3] - R;
    if (!inside && !inDoor) return true;
    return hall.obstacles.some(([a, b, c, d]) => x > a - R && x < b + R && z > c - R && z < d + R);
  };
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();

  const enterHall = (at: { x: number; z: number; yaw: number }) => {
    hall ??= buildHall({ inventory, reduce: deps.reduce });
    place = 'hall';
    pos.set(at.x, EYE, at.z);
    yaw = at.yaw;
    pitch = -0.03;
    hall.sense(pos.x, pos.z); // the sensor by the door catches you straight away
  };
  const enterBacklogRoom = () => {
    const n = visits();
    countVisit(n + 1);
    const year = years.length ? years[n % years.length] : undefined;
    stage = buildBacklog({
      inventory,
      mood: deps.night() ? 'night' : 'day',
      seed: Date.now(),
      year,
      controlled: true,
    });
    stage.scene.traverse((o) => {
      if ((o as THREE.Light).isLight) o.layers.enable(HI_RES_LAYER);
    });
    nav = navFor(stage);
    place = 'backlog';
    pos.set(BACKLOG_ENTRY[0], EYE, BACKLOG_ENTRY[1]);
    yaw = Math.atan2(0.4, 9.3); // down the room, toward Bob's corner
    pitch = -0.04;
    bob ??= createClerk(undefined, {
      url: BOB_MODEL_URL,
      idle: 'neutral-idle',
      standIn: false,
    });
    bob.holder.position.set(BACKLOG_BOB[0], 0, BACKLOG_BOB[1]);
    bobYaw = bobTurn = BOB_TO_PALLET;
    bob.holder.rotation.y = bobYaw;
    stage.scene.add(bob.holder);
    bobNext = 4;
    // SAM drops by on some visits (never the first: Bob gets the room to himself)
    visitIn = n > 0 && !deps.closed() && Math.random() < 0.6 ? 14 + Math.random() * 18 : Infinity;
    if (n === 0) window.setTimeout(() => stage && say('bob', 'Oh. Hey. Nobody comes back here.'), 2200);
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
  const leaveAll = () => {
    leaveBacklogRoom();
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
      const targets = [...stage.exits, ...(bob ? [bob.holder] : [])];
      for (const h of raycaster.intersectObjects(targets, true)) {
        if (stage.exits.includes(h.object)) return { kind: 'backlog-exit' };
        return { kind: 'bob' };
      }
      return null;
    },
    pokeBob() {
      if (!stage || !bob) return;
      bobTurn = Math.atan2(pos.x - BACKLOG_BOB[0], pos.z - BACKLOG_BOB[1]);
      bob.react(pick<ClerkClip>(['acknowledge', 'look-away', 'whatever', 'nod-sarcastic', 'sigh']));
      say('bob', bobLines(stage.year)[bobPokes++ % 7]);
      bobNext = 6;
    },
    look(dx: number, dy: number) {
      yaw -= dx * 0.004;
      pitch = Math.max(-0.7, Math.min(0.6, pitch - dy * 0.003));
    },
    update(dt: number, t: number) {
      if (place === 'hall' && hall) {
        hall.update(dt, t);
        fwd.set(Math.sin(yaw), 0, -Math.cos(yaw));
        right.set(-fwd.z, 0, fwd.x);
        const sp = 2.4 * dt;
        const move = new THREE.Vector3();
        if (keys.has('KeyW') || keys.has('ArrowUp')) move.addScaledVector(fwd, sp);
        if (keys.has('KeyS') || keys.has('ArrowDown')) move.addScaledVector(fwd, -sp);
        if (keys.has('KeyD') || keys.has('ArrowRight')) move.addScaledVector(right, sp);
        if (keys.has('KeyA') || keys.has('ArrowLeft')) move.addScaledVector(right, -sp);
        if (move.lengthSq() && !swapping) {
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
        camera.position.copy(pos);
        camera.lookAt(pos.x + Math.sin(yaw) * Math.cos(pitch), pos.y + Math.sin(pitch), pos.z - Math.cos(yaw) * Math.cos(pitch));
        return;
      }
      if (!stage) return;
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
        if (!blocked(nx, pos.z)) pos.x = nx;
        if (!blocked(pos.x, nz)) pos.z = nz;
        if (pos.z > -0.05) {
          // back out through the door you came in by: the emergency exit, into the hall
          pos.z = -0.1;
          return fromBacklog();
        }
      }
      camera.position.copy(pos);
      camera.lookAt(pos.x + Math.sin(yaw) * Math.cos(pitch), pos.y + Math.sin(pitch), pos.z - Math.cos(yaw) * Math.cos(pitch));

      // Bob: back to the pallet, a look round now and then, and he turns to whoever's close
      if (bob) {
        if (!visit && (bobNext -= dt) <= 0) {
          bobNext = 6 + Math.random() * 7;
          const near = Math.hypot(pos.x - BACKLOG_BOB[0], pos.z - BACKLOG_BOB[1]) < 3;
          if (near) bobTurn = Math.atan2(pos.x - BACKLOG_BOB[0], pos.z - BACKLOG_BOB[1]);
          else if (Math.random() < 0.5) bobTurn = bobTurn === BOB_TO_PALLET ? BOB_TO_ROOM : BOB_TO_PALLET;
          else if (!deps.reduce) bob.react(pick<ClerkClip>(['thoughtful', 'look-away', 'sigh', 'whatever', 'nod-lengthy']));
        }
        const d = Math.atan2(Math.sin(bobTurn - bobYaw), Math.cos(bobTurn - bobYaw));
        bobYaw += d * Math.min(1, dt * 3);
        bob.holder.rotation.y = bobYaw;
        bob.update(dt, t);
      }
      updateVisit(dt);
      // bubbles ride along over their heads, then fade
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
    },
    dispose() {
      leaveAll();
      bob?.dispose();
    },
  };
}

export type Backroom = ReturnType<typeof createBackroom>;
