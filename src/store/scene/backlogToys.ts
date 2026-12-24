import * as THREE from 'three';
import { loadProp } from '../engine/props';
import { canvasTexture, px } from '../engine/textures';
import { sfx } from '../engine/sfx';
import { speak as speakHud } from '../engine/speech';
import type { Readable } from '../engine/readable';
import { buildMembership } from '../lib/membership';
import { galaxy, wormSegments } from '../lib/libraryStats';
import { lineTime, wormPart, wormTour, type WormLine } from '../lib/wormTalk';
import { createInchworm, type Inchworm, type Track } from './inchworm';
import { wormRouteSteps } from './wormRoute';
import type { Inventory, StoreItem } from '../data/inventory';

/**
 * The classic site's charts, grown up and left in the Backlog: the rainbow genre inchworm, inching
 * round from room to room; DUSTRADAMUS, the fortune machine, whose
 * six dials are your Library DNA; and a coin-op viewer by a window that shouldn't be there, which
 * shows your library as a night sky (the Genre Galaxy; the store draws the view).
 */

/** What a click on Madame Poussière did: a quarter went in, the printed card was pulled, or she's mid-reading. */
export type FortuneStep = 'coin' | 'pull' | 'busy';
export type ToyHit =
  | { kind: 'note'; label: string; lines: string[]; read?: Readable }
  | { kind: 'fortune'; act?: () => FortuneStep | void }
  | { kind: 'item'; item: StoreItem }
  | { kind: 'telescope' }
  | { kind: 'front-exit' }
  // the Great Unplayed Library (greatLibrary.ts): a spine (its shelf place), SAM at the desk, the directory
  | { kind: 'lib-book'; pos: number; label: string }
  | { kind: 'lib-sam' }
  | { kind: 'lib-directory' };
export interface Toy {
  obj: THREE.Object3D;
  hit: ToyHit;
  /** Runs when it's clicked (before the hit is handled). */
  act?: () => FortuneStep | void;
  /** How far away it can be clicked, in meters (most toys are within arm's reach; a jellyfish in the dome isn't). */
  reach?: number;
  /** False while it can't be used (it's in a room you're not in): it's skipped for hover and click. */
  active?: () => boolean;
  /** While it wants your attention: where the camera should stand and look (world space). */
  focus?: () => { eye: THREE.Vector3; look: THREE.Vector3 } | null;
  /** You walked off: stop holding the view (what it was doing carries on). */
  release?: () => void;
  /** What exactly was hit, from the intersection (a book on a shelf): null if nothing there. */
  hitAt?: (h: THREE.Intersection) => ToyHit | null;
}

/** [x0, x1, z0, z1] on the floor, room 0 coordinates. */
type Rect = [number, number, number, number];

export interface ToyOptions {
  inventory: Inventory;
  /** Reduced motion: Madame Poussière reads quicker. */
  reduce?: boolean;
  rooms: THREE.Group[];
  roomDepth: number;
  /** 0..1 how faded room i is */
  fade: (ri: number) => number;
  /** Desaturate a color toward dust by f. */
  dusty: (hex: number, f: number) => number;
  rnd: () => number;
  obstacles: Rect[];
  /** World-z offset of room 0 (e.g. -BACKLOG_LOBBY_D when preceded by the Liminal Lobby). */
  zOffset?: number;
  /** Optional custom placement for Madame Poussière (e.g. permanently stationed in the Liminal Lobby). */
  fortunePlacement?: { parent: THREE.Group; x: number; z: number; ry: number; blockRect: Rect };
  /** The inchworm's way round the rooms. */
  wormWay: {
    /** The rooms in the order it goes through them, round and round. */
    order: number[];
    /** Where on the floor room `ri`'s door to room `other` is. */
    door: (ri: number, other: number) => [number, number];
    /** Are the rooms all up? It waits for them. */
    ready: () => boolean;
    blocked: (x: number, z: number, r: number) => boolean;
    inside: (ri: number, x: number, z: number) => boolean;
    stray: (x: number, z: number) => number;
  };
  /** Optional explicit Planetarium threshold (center x, far wall z). */
  planetariumAt?: { backZ: number; doorX: number };
  /** No planetarium past the last year (the Backlog ends somewhere else). */
  noPlanetarium?: boolean;
}

/** Where you are, and whether you're in among the rooms yet. */
interface You {
  x: number;
  z: number;
  near: boolean;
}

/** The intercom barely reaches back here. */
const faint = (s: string) => `(intercom, faintly) ${s}`;

export function addBacklogToys(o: ToyOptions) {
  const { rooms, rnd } = o;
  const N = rooms.length;
  const toys: Toy[] = [];
  /** For wormNear (none if the library's empty). */
  let worm: Inchworm | null = null;
  const ticks: Array<(dt: number, t: number, you: You) => void> = [];
  let alive = true;
  const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const zOff = o.zOffset ?? 0;
  const block = (ri: number, r: Rect) => o.obstacles.push([r[0], r[1], r[2] + zOff - ri * o.roomDepth, r[3] + zOff - ri * o.roomDepth]);
  /** Sam's model in place of the stand-in when it lands: scaled evenly to height h (its own proportions), centered, base on the floor, front +z turned by `turn`. */
  const model = (name: string, holder: THREE.Object3D, standIn: THREE.Object3D, h: number, turn = 0, onLand?: () => void) => {
    void loadProp(`${import.meta.env.BASE_URL}models/props/${name}.glb`, { place: { at: [0, 0], height: h, rotateY: turn } }).then((m) => {
      if (!m || !alive) return;
      const c = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3());
      m.position.x -= c.x;
      m.position.z -= c.z;
      holder.add(m);
      standIn.visible = false;
      onLand?.();
    });
  };

  const exitPoint = new THREE.Vector2(0, 1e6);
  // which room the machine's in
  // a different room, and a different spot on its right-hand wall, every visit
  const fortuneRoom = Math.floor(rnd() * N);
  const fortuneZ = [-5.2, -3.9, -9.6][Math.floor(rnd() * 3)];

  // ---- the inchworm (inchworm.ts): a spring toy, one color of coil per genre, its head your most-played genre.
  // It goes round and round the rooms by their side doors, into the static at one and out at the next, and
  // round whatever's standing in each room. The dust on its back is each genre's sealed games: click it and it
  // shakes it off, and stops to talk. You can't walk through it.
  {
    const segs = wormSegments(o.inventory, 0.2, 0.1);
    if (segs.length) {
      const w = createInchworm(segs, { reduce: o.reduce });
      rooms[0].parent!.add(w.group);
      worm = w;
      // click it and it stops, looks up at you and tells you what it's made of (lib/wormTalk.ts): first all of it, then
      // whichever part you click
      const noHours = !!o.inventory.playtimeHidden;
      let met = false;
      const asked = w.genres.map(() => 0);
      /** What it's saying now, and for how long yet. */
      let saying: WormLine[] = [];
      let sayT = 0;
      const tell = (lines: WormLine[]) => {
        saying = lines;
        sayT = lineTime(lines[0].text, o.reduce);
        w.show(lines[0].part ?? -1);
        w.talk(true);
        speakHud(lines.map((l) => l.text), 'worm');
      };
      const hush = () => {
        saying = [];
        w.show(-1);
        w.talk(false);
      };
      const chat = (dt: number, far: number) => {
        if (!saying.length) return;
        sayT -= dt;
        // you've walked off: it gets on with its measuring
        if (far > 6) return hush();
        if (sayT > 0) return;
        saying = saying.slice(1);
        if (!saying.length) return hush();
        // (the last line stays up a while longer)
        sayT = lineTime(saying[0].text, o.reduce) + (saying.length === 1 ? 2.4 : 0);
        w.show(saying[0].part ?? -1);
      };
      w.genres.forEach((sg, i) => {
        toys.push({
          obj: w.picks[i],
          active: () => w.group.visible,
          act: () => {
            w.shake();
            sfx.boing();
            tell(met ? wormPart(w.genres, i, asked[i]++, noHours) : wormTour(w.genres, noHours));
            met = true;
          },
          hit: { kind: 'note', label: i ? `Inchworm: ${sg.genre}` : 'Talk to the inchworm', lines: [] },
        });
      });
      // its footprint, moved with it, so you walk round it
      const AWAY: Rect = [1e6, 1e6, 1e6, 1e6];
      const foot: Rect = [...AWAY];
      o.obstacles.push(foot);

      // its way: a leg a room, worked out a little each frame before it gets to the door, and forgotten once its
      // tail's through
      const { order, door, ready, blocked, inside, stray } = o.wormWay;
      type Leg = { from: number; to: number; pts: Array<[number, number]> };
      let legs: Leg[] = [];
      let next = Math.floor(rnd() * order.length);
      let plan: ReturnType<typeof wormRouteSteps> | null = null;
      const planLeg = () => {
        const k = next % order.length;
        const ri = order[k];
        next++;
        plan = wormRouteSteps({
          from: door(ri, order[(k + order.length - 1) % order.length]),
          to: door(ri, order[(k + 1) % order.length]),
          blocked,
          inside: (x, z) => inside(ri, x, z),
          stray,
        });
      };
      /** Works on the leg for up to `ms`: the points once it's done. */
      const work = (ms: number) => {
        if (!plan) return null;
        foot.splice(0, 4, ...AWAY); // it isn't in its own way
        const until = performance.now() + ms;
        do {
          const step = plan.next();
          if (!step.done) continue;
          plan = null;
          return step.value;
        } while (performance.now() < until);
        return null;
      };
      const addLeg = (pts: Leg['pts']) => {
        let len = 0;
        for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        const from = legs.length ? legs[legs.length - 1].to : 0;
        legs.push({ from, to: from + len, pts });
      };
      const track: Track = (m) => {
        const leg = legs.find((l) => m < l.to) ?? legs[legs.length - 1];
        const n = leg.pts.length - 1;
        const f = Math.min(n - 1e-6, Math.max(0, ((m - leg.from) / (leg.to - leg.from)) * n));
        const i = Math.floor(f);
        const [ax, az] = leg.pts[i];
        const [bx, bz] = leg.pts[i + 1];
        // the way it faces, over a few points so it turns smoothly
        const [px, pz] = leg.pts[Math.max(0, i - 2)];
        const [qx, qz] = leg.pts[Math.min(n, i + 3)];
        // at either door it narrows away into the static
        const end = Math.min(m - leg.from, leg.to - m);
        const k = Math.min(1, Math.max(0, (end - 0.05) / 0.4));
        return { x: ax + (bx - ax) * (f - i), z: az + (bz - az) * (f - i), yaw: Math.atan2(qx - px, qz - pz), open: k * k * (3 - 2 * k) };
      };
      /** How far ahead of the door it starts on the next leg, meters. */
      const AHEAD = 4;
      const PLAN_MS = 1;
      let settled = false;
      let since = Infinity;
      w.group.visible = false;
      ticks.push((dt, t, you) => {
        if (!legs.length) {
          if (!plan) {
            if (!ready()) return;
            if (since === Infinity) since = t;
            planLeg();
          }
          const pts = work(PLAN_MS);
          if (!pts) return;
          // out in the middle of a room, all of it
          addLeg(pts);
          w.place((legs[0].to - w.length) / 2);
        }
        // the furniture's models land a moment after the rooms do: look again once, before you're in to see it
        if (!settled && (t > since + 6 || you.near)) {
          settled = true;
          if (!you.near) {
            next += order.length - (plan ? 2 : 1);
            plan = null;
            legs = [];
            w.group.visible = false;
            foot.splice(0, 4, ...AWAY);
            return;
          }
        }
        const end = () => legs[legs.length - 1].to;
        if (!plan && end() < w.at + w.length + AHEAD) planLeg();
        const pts = work(end() < w.at + w.length ? Infinity : PLAN_MS);
        if (pts) addLeg(pts);
        while (legs.length > 1 && legs[0].to < w.tail - 0.5) legs.shift();
        const p = track(w.at);
        const far = Math.hypot(p.x - you.x, p.z - you.z);
        w.group.visible = far < 16;
        chat(dt, far);
        // it turns to look at you when you're close, if you're somewhere it can see
        const d = Math.atan2(you.x - p.x, you.z - p.z) - p.yaw;
        const turn = Math.atan2(Math.sin(d), Math.cos(d));
        w.update(dt, track, (saying.length || far < 3.5) && (saying.length || Math.abs(turn) < 1.9) ? Math.max(-0.9, Math.min(0.9, turn)) : null);
        if (w.group.visible) w.footprint(foot);
        else foot.splice(0, 4, ...AWAY);
      });
    }
  }

  // ---- MADAME POUSSIÈRE: fortune teller cabinet (permanently stationed in the Liminal Lobby when provided)
  {
    const dna = buildMembership(o.inventory, {}).dna;
    const fp = o.fortunePlacement;
    const room = fp ? fp.parent : rooms[fortuneRoom];
    const holder = new THREE.Group();
    holder.position.set(fp ? fp.x : 3.95, 0, fp ? fp.z : fortuneZ);
    holder.rotation.y = fp ? fp.ry : -Math.PI / 2;
    room.add(holder);
    if (fp) o.obstacles.push(fp.blockRect);
    else block(fortuneRoom, [3.4, 4.5, fortuneZ - 0.55, fortuneZ + 0.55]);
    const standIn = new THREE.Group();
    holder.add(standIn);
    const wood = lam(0x6a1f2a);
    mesh(new THREE.BoxGeometry(0.78, 1.0, 0.6), wood, standIn, 0, 0.5, 0);
    mesh(new THREE.BoxGeometry(0.78, 0.9, 0.6), lam(0x2a1630, { transparent: true, opacity: 0.55 }), standIn, 0, 1.45, 0);
    mesh(new THREE.BoxGeometry(0.84, 0.12, 0.66), wood, standIn, 0, 1.96, 0);
    mesh(new THREE.BoxGeometry(0.84, 0.06, 0.66), lam(0xc9a24a), standIn, 0, 1.0, 0);
    // the reader inside: a hooded bust, no face to speak of
    mesh(new THREE.BoxGeometry(0.34, 0.3, 0.2), lam(0x3a2a5a), standIn, 0, 1.2, -0.08);
    mesh(new THREE.IcosahedronGeometry(0.11, 1), lam(0x3a2a5a), standIn, 0, 1.45, -0.08);
    const ball = mesh(new THREE.IcosahedronGeometry(0.075, 2), new THREE.MeshBasicMaterial({ color: 0x3a6a5a }), holder, 0, 1.14, 0.16);
    // Sam's cabinet has its own reader and crystal ball; ours is only the stand-in's
    model('fortuneteller', holder, standIn, 1.95, 0, () => (ball.visible = false));
    // Always-on mystic glow inside the glass cabinet so you can spot Madame Poussière through the haze
    const glow = new THREE.PointLight(0xa3f7bf, 0.75, 2.8);
    glow.position.set(0, 1.25, 0.32);
    holder.add(glow);
    // marquee: MADAME POUSSIÈRE in gold on deep carnival burgundy
    const marquee = mesh(
      new THREE.PlaneGeometry(0.76, 0.12),
      new THREE.MeshBasicMaterial({
        map: canvasTexture(176, 28, (g, w, h) => {
          px(g, '#4a111c', 0, 0, w, h);
          px(g, '#ffd866', 2, 2, w - 4, h - 4);
          px(g, '#4a111c', 4, 4, w - 8, h - 8);
          g.fillStyle = '#ffd866';
          g.font = 'bold 12px monospace';
          g.textAlign = 'center';
          g.fillText('MADAME POUSSIÈRE', w / 2, 18);
        }),
      }),
      holder,
      0,
      2.1,
      0.2,
    );
    void marquee;
    mesh(new THREE.BoxGeometry(0.8, 0.15, 0.04), lam(0x1b1c22), holder, 0, 2.1, 0.17);
    // her front panel is the cabinet model's own (Sam: no plate; the trait dials moved to Bob's member file)
    // the card it prints, in the slot: portrait, like the fortune card it opens into (a little copy of its front).
    // It comes out of the cabinet's left slot (the coin slot is the one on the right), measured from
    // fortuneteller.glb at this height: slot 0.23 m left of center, its lower lip 0.59 m up, the base's front at z 0.5
    const CARD_SLOT = { x: -0.23, top: 0.59, z: 0.512 };
    const card = mesh(
      new THREE.PlaneGeometry(0.1, 0.16),
      lam(0xffffff, {
        map: canvasTexture(50, 80, (g, w, h) => {
          px(g, '#f2eedd', 0, 0, w, h);
          // the fortune card's black rules, top and bottom, and a thin frame
          px(g, '#1b1c17', 2, 2, w - 4, 2);
          px(g, '#1b1c17', 2, h - 4, w - 4, 2);
          px(g, '#1b1c17', 2, 2, 1, h - 4);
          px(g, '#1b1c17', w - 3, 2, 1, h - 4);
          g.fillStyle = '#1b1c17';
          g.textAlign = 'center';
          g.font = 'bold 5px serif';
          g.fillText('MADAME', w / 2, 11);
          g.font = 'bold 6px serif';
          g.fillText('POUSSIÈRE', w / 2, 18);
          // a little medallion where the card's zodiac ring sits
          g.strokeStyle = '#1b1c17';
          g.lineWidth = 1;
          g.beginPath();
          g.arc(w / 2, 32, 9, 0, Math.PI * 2);
          g.stroke();
          g.beginPath();
          g.arc(w / 2, 32, 5.5, 0, Math.PI * 2);
          g.stroke();
          px(g, '#1b1c17', w / 2 - 1, 31, 2, 2);
          g.font = 'bold 5px monospace';
          g.fillText('YOU ARE', w / 2, 49);
          dna.archetype.toUpperCase().split(' ').reduce<string[]>((ls, wd) => {
            const last = ls[ls.length - 1];
            if (last && (last + ' ' + wd).length <= 9) ls[ls.length - 1] = last + ' ' + wd;
            else ls.push(wd);
            return ls;
          }, []).slice(0, 3).forEach((l, i) => g.fillText(l, w / 2, 57 + i * 6));
        }),
      }),
      holder,
      CARD_SLOT.x,
      CARD_SLOT.top - 0.08,
      CARD_SLOT.z,
    );
    card.visible = false;
    const cardHome = card.position.clone();
    const cardMap = (card.material as THREE.MeshLambertMaterial).map!;
    /** How far out of the slot the card is (0..1): it feeds down, bottom edge first, its top kept in the slot. */
    const feed = (p: number) => {
      card.scale.y = Math.max(0.001, p);
      card.rotation.x = 0;
      card.position.set(cardHome.x, CARD_SLOT.top - 0.08 * p, cardHome.z);
      cardMap.repeat.y = p;
    };
    // marquee bulbs: a ring of little lamps round the sign that chase while she reads
    const bulbs: THREE.Mesh[] = [];
    const bulbOn = 0xfff1b8;
    const bulbOff = 0x6b4a2a;
    for (let i = 0; i < 18; i++) {
      const f = i / 18;
      // round the 0.8 x 0.15 sign: top edge, right end, bottom edge, left end
      const per = 2 * (0.8 + 0.15);
      let d = f * per;
      let bx = 0;
      let by = 0;
      if (d < 0.8) [bx, by] = [-0.4 + d, 0.085];
      else if ((d -= 0.8) < 0.15) [bx, by] = [0.42, 0.075 - d];
      else if ((d -= 0.15) < 0.8) [bx, by] = [0.4 - d, -0.085];
      else [bx, by] = [-0.42, -0.075 + (d - 0.8)];
      bulbs.push(mesh(new THREE.BoxGeometry(0.022, 0.022, 0.02), new THREE.MeshBasicMaterial({ color: bulbOff }), holder, bx, 2.1 + by, 0.2));
    }
    // her speech: in the HUD's bubble, bottom center, with her portrait (like SAM), where it can't be lost behind
    // the cabinet or the camera
    const speak = (line: string) => {
      speakHud([line], 'madame');
      sfx.whirr();
    };
    const sealed = o.inventory.counted.filter((i) => !i.played).length;
    const pickLine = (ls: string[]) => ls[Math.floor(Math.random() * ls.length)];
    // the reading: coin, lights, two lines from her, the card prints, then it's yours to pull
    type Phase = 'idle' | 'reading' | 'ready';
    let phase: Phase = 'idle';
    let spin = 0; // seconds since the coin
    let said = 0;
    let held = false; // she has the camera
    let script: Array<[number, string]> = [];
    const pace = o.reduce ? 0.45 : 1; // reduced motion: the same reading, quicker
    ticks.push((dt, t) => {
      if (phase === 'idle') {
        // Gentle idle mystic pulse so Madame Poussière beckons through the dusty rooms
        glow.intensity = 0.65 + Math.sin(t * 2.1) * 0.2;
        bulbs.forEach((b, i) => (b.material as THREE.MeshBasicMaterial).color.setHex(Math.sin(t * 1.3 + i * 0.7) > 0.6 ? bulbOn : bulbOff));
        return;
      }
      spin += dt / pace;
      // chase the bulbs (fast while reading, a slow beckon once the card's out)
      const step = Math.floor(t * (phase === 'reading' ? 14 : 4));
      bulbs.forEach((b, i) => (b.material as THREE.MeshBasicMaterial).color.setHex((i + step) % 3 === 0 ? bulbOn : bulbOff));
      if (phase === 'reading') {
        glow.intensity = Math.min(2.4, 0.8 + spin * 0.6) * (1 + Math.sin(spin * 9) * 0.15);
        (ball.material as THREE.MeshBasicMaterial).color.setHex(spin > 0.4 ? 0xa3f7bf : 0x3a6a5a);
        while (said < script.length && spin >= script[said][0]) speak(script[said++][1]);
        // the card prints out of the slot
        if (spin > 4.2) {
          if (!card.visible) {
            card.visible = true;
            sfx.printer(6);
          }
          feed(Math.min(1, (spin - 4.2) / 1.1));
        }
        if (spin > 5.4) {
          phase = 'ready';
          speak(pickLine(['Take your card, dear.', 'Your card. Take it before it takes you.', 'Pull it. Gently. It bruises.']));
        }
      } else {
        // ready: the card hangs out of the slot, swaying a little, until you pull it
        card.rotation.x = Math.sin(t * 2.5) * 0.06;
        glow.intensity = 1.2 + Math.sin(t * 3) * 0.3;
      }
    });
    const coin: Toy = {
      obj: holder,
      hit: { kind: 'fortune' },
      act: () => {
        if (phase === 'reading') return 'busy';
        if (phase === 'ready') {
          // pulled: the card comes off in your hand and the cabinet settles
          phase = 'idle';
          held = false;
          card.visible = false;
          glow.intensity = 0.65;
          (ball.material as THREE.MeshBasicMaterial).color.setHex(0x3a6a5a);
          sfx.rustle();
          return 'pull';
        }
        phase = 'reading';
        spin = 0;
        said = 0;
        held = true;
        card.visible = false;
        script = [
          [0.7, pickLine(['Ahh. A seeker.', 'A quarter. How generous.', 'You again. The spirits remember.'])],
          [2.5, sealed ? pickLine([`${sealed} sealed boxes. The dust is thick tonight.`, `I see ${sealed} games... still in their plastic.`, `${sealed} unopened. The spirits are not angry. Just tired.`]) : 'Nothing sealed? The spirits are... confused.'],
        ];
        sfx.tick(0.6);
        window.setTimeout(() => sfx.flicker(), 180);
        return 'coin';
      },
      // framed from a step further back, so her words sit clear of the screen's top bar and the dials and card
      // slot clear of the bottom one, on a narrow window too
      focus: () => (held ? { eye: holder.localToWorld(new THREE.Vector3(0, 1.35, 2.05)), look: holder.localToWorld(new THREE.Vector3(0, 1.2, 0.1)) } : null),
      release: () => {
        held = false;
      },
    };
    toys.push(coin);
  }

  let extraDepth = 0;
  const dome = new THREE.Group();
  if (!o.noPlanetarium) {
    // ---- the planetarium: past the last year, a short dark passage into a round room under a dome.
    // The dome is your library as a night sky (the Genre Galaxy: a star per game, a constellation per
    // genre, played games bright by hours), the coin-op viewer stands in the middle for a closer look,
    // and the door on the far side says EXIT. It lets you out at the front of the store.
    const PR = 4.2; // the room's radius
    const WALL_H = 2.2;
    const PASSAGE = 0.9;
    const backZ = o.planetariumAt ? o.planetariumAt.backZ : zOff - N * o.roomDepth; // the last room's far wall
    const doorX = o.planetariumAt ? o.planetariumAt.doorX : 0;
    const edgeAt = Math.sqrt(PR * PR - doorX * doorX); // how far the circle's edge is from its center, in line with the doorway
    const center = new THREE.Vector3(0, 0, backZ - PASSAGE - edgeAt);
    extraDepth = PASSAGE + edgeAt + PR + 0.1;
    rooms[0].parent!.add(dome);
    const dark = (c: number) => new THREE.MeshBasicMaterial({ color: c, fog: false });
    {
      // the passage: dark walls and ceiling, a floor that carries on
      const pz = backZ - PASSAGE / 2;
      const floorP = mesh(new THREE.PlaneGeometry(1.3, PASSAGE + 0.4), dark(0x15142a), dome, doorX, 0.002, pz - 0.2);
      floorP.rotation.x = -Math.PI / 2;
      [-1, 1].forEach((sd) => {
        const w = mesh(new THREE.PlaneGeometry(PASSAGE + 0.3, 2.1), dark(0x1b1a33), dome, doorX + sd * 0.65, 1.05, pz - 0.15);
        w.rotation.y = -sd * Math.PI / 2;
        o.obstacles.push([doorX + sd * 0.65 - (sd > 0 ? 0 : 0.3), doorX + sd * 0.65 + (sd > 0 ? 0.3 : 0), backZ - PASSAGE - 0.3, backZ]);
      });
      const ceilP = mesh(new THREE.PlaneGeometry(1.3, PASSAGE + 0.3), dark(0x0e0d1e), dome, doorX, 2.1, pz - 0.15);
      ceilP.rotation.x = Math.PI / 2;
      // the last room's far wall is solid either side of the doorway
      o.obstacles.push([-5, doorX - 0.6, backZ - 0.06, backZ + 0.06], [doorX + 0.6, 5, backZ - 0.06, backZ + 0.06]);

      // the round room: a carpeted floor, a low wall with the store's pink stripe, then the dome
      const floor = mesh(new THREE.CircleGeometry(PR, 40), dark(0x1d1a36), dome, center.x, 0.003, center.z);
      floor.rotation.x = -Math.PI / 2;
      const gapAt = Math.atan2(doorX, edgeAt);
      const gapHalf = Math.asin(0.68 / PR);
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR, WALL_H, 48, 1, true, gapAt + gapHalf, Math.PI * 2 - gapHalf * 2), new THREE.MeshBasicMaterial({ color: 0x232042, side: THREE.BackSide, fog: false }));
      wall.position.set(center.x, WALL_H / 2, center.z);
      dome.add(wall);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(PR - 0.01, PR - 0.01, 0.06, 48, 1, true, gapAt + gapHalf, Math.PI * 2 - gapHalf * 2), new THREE.MeshBasicMaterial({ color: 0x7a2a8a, side: THREE.BackSide, fog: false }));
      stripe.position.set(center.x, 0.95, center.z);
      dome.add(stripe);
      // above the passage's mouth, the wall carries on (a lintel)
      const lintel = mesh(new THREE.PlaneGeometry(1.36, WALL_H - 2.1), dark(0x232042), dome, doorX, 2.15, backZ - PASSAGE);
      lintel.rotation.y = Math.PI;
      // the curve, as walls you can't walk through
      for (let i = 0; i < 40; i++) {
        const t = (i / 40) * Math.PI * 2;
        if (Math.abs(Math.atan2(Math.sin(t - gapAt), Math.cos(t - gapAt))) < gapHalf + 0.05) continue;
        const x = center.x + Math.sin(t) * (PR + 0.25);
        const z = center.z + Math.cos(t) * (PR + 0.25);
        o.obstacles.push([x - 0.45, x + 0.45, z - 0.45, z + 0.45]);
      }

      // the sky: the galaxy, mapped onto the dome from the zenith out
      const sky = galaxy(o.inventory);
      const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
      const W = 1024;
      const H = 256;
      const skyTex = canvasTexture(W, H, (g, w, h) => {
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#070612');
        grad.addColorStop(1, '#1a1636');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) px(g, rnd() > 0.85 ? '#5a5a8a' : '#2e2c52', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
        const maxR = Math.max(0.01, ...sky.stars.map((st) => Math.hypot(st.x, st.y)));
        const at = (x: number, y: number) => {
          const r = Math.hypot(x, y) / maxR; // 0 zenith .. 1 near the horizon
          const th = (Math.atan2(y, x) / (Math.PI * 2) + 1) % 1;
          return [th * w, (0.08 + r * 0.8) * h] as const;
        };
        sky.constellations.forEach((cn) => {
          const mine = sky.stars.filter((st) => st.item.genre === cn.genre).sort((a, b) => b.bright - a.bright).slice(0, 6);
          g.strokeStyle = hex(cn.color) + '66';
          g.lineWidth = 1;
          g.beginPath();
          mine.forEach((st, i) => {
            const [x, y] = at(st.x, st.y);
            if (i) g.lineTo(x, y);
            else g.moveTo(x, y);
          });
          g.stroke();
          const [lx, ly] = at(cn.x, cn.y);
          g.fillStyle = hex(cn.color);
          g.font = 'bold 9px monospace';
          g.textAlign = 'center';
          g.fillText(cn.genre.toUpperCase(), lx, Math.max(10, ly - 10));
        });
        sky.stars.forEach((st) => {
          const [x, y] = at(st.x, st.y);
          const r = 1 + Math.round(st.bright * 3);
          g.globalAlpha = 0.35 + st.bright * 0.65;
          g.fillStyle = hex(st.color);
          g.fillRect(Math.round(x - r / 2), Math.round(y - r / 2), r, r);
          if (st.bright > 0.6) {
            g.globalAlpha = 0.25;
            g.fillRect(Math.round(x - r), Math.round(y - r), r * 2, r * 2);
          }
        });
        g.globalAlpha = 1;
      });
      // seen from inside, so mirrored, or the writing reads backwards
      skyTex.wrapS = THREE.RepeatWrapping;
      skyTex.repeat.x = -1;
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(PR, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }));
      sphere.scale.y = 0.55;
      sphere.position.set(center.x, WALL_H, center.z);
      dome.add(sphere);
      toys.push({ obj: sphere, hit: { kind: 'note', label: 'The dome', lines: [faint("That's your library up there."), faint(`${sky.stars.length} stars. The bright ones you've played.`)] } });

      // the viewer, in the middle, aimed at the far side of the sky
      const holder = new THREE.Group();
      holder.position.set(center.x + 0.6, 0, center.z + 0.4);
      holder.rotation.y = Math.PI;
      dome.add(holder);
      o.obstacles.push([holder.position.x - 0.32, holder.position.x + 0.32, holder.position.z - 0.32, holder.position.z + 0.32]);
      const standIn = new THREE.Group();
      holder.add(standIn);
      const steel = lam(0x5a6a7a);
      mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.06, 10), steel, standIn, 0, 0.03, 0);
      mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.05, 8), steel, standIn, 0, 0.55, 0);
      const headG = new THREE.Group();
      headG.position.set(0, 1.18, 0);
      headG.rotation.x = 0.18;
      standIn.add(headG);
      mesh(new THREE.BoxGeometry(0.36, 0.2, 0.3), lam(0x7ab8ff), headG);
      mesh(new THREE.BoxGeometry(0.12, 0.14, 0.08), lam(0xffd866), standIn, 0, 0.9, -0.06);
      model('towerviewer', holder, standIn, 1.45, Math.PI); // its eyepieces are its front: toward you
      // a little light on it, or it's a silhouette
      const spot = new THREE.PointLight(0xc8c8ff, 2.2, 3.2);
      spot.position.set(holder.position.x, 2.4, holder.position.z + 0.6);
      dome.add(spot);
      toys.push({ obj: holder, hit: { kind: 'telescope' } });

      // EXIT, on the far side: a fire door in the curve. Click it or walk into it.
      const exitAt = gapAt + Math.PI;
      const ex = center.x + Math.sin(exitAt) * (PR - 0.04);
      const ez = center.z + Math.cos(exitAt) * (PR - 0.04);
      const door = new THREE.Group();
      door.position.set(ex, 0, ez);
      door.rotation.y = exitAt + Math.PI; // facing the middle
      dome.add(door);
      const doorStand = new THREE.Group();
      door.add(doorStand);
      mesh(new THREE.BoxGeometry(1.0, 2.1, 0.06), new THREE.MeshBasicMaterial({ color: 0x4a5060, fog: false }), doorStand, 0, 1.05, 0);
      mesh(new THREE.BoxGeometry(0.8, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: 0xb9bfc7, fog: false }), doorStand, 0, 1.0, 0.06);
      mesh(new THREE.BoxGeometry(1.16, 2.2, 0.04), new THREE.MeshBasicMaterial({ color: 0x14132a, fog: false }), door, 0, 1.1, -0.03);
      model('door-emergency', door, doorStand, 2.1);
      const doorLight = new THREE.PointLight(0x46ff8a, 1.2, 2.6);
      doorLight.position.set(0, 2.2, 0.5);
      door.add(doorLight);
      const sign = mesh(
        new THREE.PlaneGeometry(0.5, 0.18),
        new THREE.MeshBasicMaterial({
          fog: false,
          map: canvasTexture(64, 22, (g, w, h) => {
            px(g, '#0b1b0e', 0, 0, w, h);
            g.fillStyle = '#46ff8a';
            g.font = 'bold 14px monospace';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText('EXIT', w / 2, h / 2 + 1);
          }),
        }),
        door,
        0,
        2.3,
        0.04,
      );
      toys.push({ obj: door, hit: { kind: 'front-exit' } });
      toys.push({ obj: sign, hit: { kind: 'front-exit' } });
      exitPoint.set(ex, ez);
    }
  }

  return {
    toys,
    /** Is any part of the inchworm within d of (x, z)? (World x, z.) */
    wormNear(x: number, z: number, d: number) {
      return !!worm && worm.group.visible && worm.near(x, z, d);
    },
    /** How far past the last room's far wall the planetarium reaches. */
    extraDepth,
    /** The planetarium's EXIT, on the floor: walk into it and you're out front. */
    exitPoint,
    /** Only drawn from the last room or the planetarium (it'd show down the line of doorways). */
    focus(room: number) {
      dome.visible = room >= N - 1;
    },
    update(dt: number, t: number, you: You) {
      ticks.forEach((f) => f(dt, t, you));
    },
    dispose() {
      alive = false;
      worm?.dispose();
    },
  };
}
