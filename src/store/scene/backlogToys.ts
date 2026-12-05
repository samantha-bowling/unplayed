import * as THREE from 'three';
import { loadProp } from '../engine/props';
import { canvasTexture, px } from '../engine/textures';
import { sfx } from '../engine/sfx';
import { buildMembership } from '../lib/membership';
import { wormSegments } from '../lib/libraryStats';
import type { Inventory } from '../data/inventory';

/**
 * The classic site's charts, grown up and left in the Backlog: the rainbow genre inchworm, inching
 * along the top of a gondola in a different room each visit; DUSTRADAMUS, the fortune machine, whose
 * six dials are your Library DNA; and a coin-op viewer by a window that shouldn't be there, which
 * shows your library as a night sky (the Genre Galaxy; the store draws the view).
 */

export type ToyHit = { kind: 'note'; label: string; lines: string[] } | { kind: 'telescope' };
export interface Toy {
  obj: THREE.Object3D;
  hit: ToyHit;
  /** Runs when it's clicked (before the hit is handled). */
  act?: () => void;
}

/** [x0, x1, z0, z1] on the floor, room 0 coordinates. */
type Rect = [number, number, number, number];

export interface ToyOptions {
  inventory: Inventory;
  rooms: THREE.Group[];
  roomDepth: number;
  /** 0..1 how faded room i is */
  fade: (ri: number) => number;
  /** Desaturate a colour toward dust by f. */
  dusty: (hex: number, f: number) => number;
  rnd: () => number;
  obstacles: Rect[];
  /** The gondola rows' x and each segment's centre z (room-local): where the inchworm can walk. */
  gondolas: { x: number[]; z: number[]; length: number; top: number };
}

/** The intercom barely reaches back here. */
const faint = (s: string) => `(intercom, faintly) ${s}`;

export function addBacklogToys(o: ToyOptions) {
  const { rooms, rnd } = o;
  const N = rooms.length;
  const toys: Toy[] = [];
  const ticks: Array<(dt: number, t: number) => void> = [];
  let alive = true;
  const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const block = (ri: number, r: Rect) => o.obstacles.push([r[0], r[1], r[2] - ri * o.roomDepth, r[3] - ri * o.roomDepth]);
  /** Sam's model in place of the stand-in when it lands (fitted to w x h x d, base on the floor, front +z). */
  const model = (name: string, holder: THREE.Object3D, standIn: THREE.Object3D, w: number, h: number, d: number, turn = 0, onLand?: () => void) => {
    void loadProp(`${import.meta.env.BASE_URL}models/props/${name}.glb`, { fit: { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] } }).then((m) => {
      if (!m || !alive) return;
      const wrap = new THREE.Group();
      wrap.rotation.y = turn;
      m.scale.set(w, h, d);
      wrap.add(m);
      holder.add(wrap);
      standIn.visible = false;
      onLand?.();
    });
  };

  // which rooms: the machine one in from the front, the viewer at the very back, the worm anywhere
  const fortuneRoom = Math.min(1, N - 1);
  const scopeRoom = N - 1;
  const wormRoom = Math.floor(rnd() * N);

  // ---- the inchworm: one segment per genre (biggest behind the head), in the aisle colours, dustier
  // toward the tail. It inches along the top of a gondola run, end to end, and turns round.
  {
    const segs = wormSegments(o.inventory, 0.2, 0.1);
    if (segs.length) {
      const f = o.fade(wormRoom);
      const gx = o.gondolas.x[Math.floor(rnd() * o.gondolas.x.length)];
      const gz = o.gondolas.z[Math.floor(rnd() * o.gondolas.z.length)];
      const track = new THREE.Group();
      track.position.set(gx, o.gondolas.top, gz);
      rooms[wormRoom].add(track);
      const parts: Array<{ m: THREE.Object3D; r: number }> = [];
      // the head: the biggest genre's colour, sleepy eyes, two antennae
      const headR = segs[0].r * 1.12;
      const head = new THREE.Group();
      const headBall = mesh(new THREE.IcosahedronGeometry(headR, 1), lam(o.dusty(segs[0].color, f * 0.15)), head);
      [-1, 1].forEach((s) => {
        mesh(new THREE.BoxGeometry(headR * 0.36, headR * 0.1, 0.02), lam(0x111111), head, s * headR * 0.38, headR * 0.15, headR * 0.93);
        const stalk = mesh(new THREE.CylinderGeometry(0.008, 0.008, headR * 0.9, 5), lam(0x111111), head, s * headR * 0.35, headR * 1.25, 0);
        stalk.rotation.z = -s * 0.35;
        mesh(new THREE.IcosahedronGeometry(headR * 0.16, 0), lam(s < 0 ? 0xffd866 : 0xa3f7bf), head, s * headR * 0.52, headR * 1.7, 0);
      });
      track.add(head);
      parts.push({ m: head, r: headR });
      toys.push({ obj: headBall, hit: { kind: 'note', label: 'The inchworm', lines: [faint("Oh, the inchworm. It's measuring your shelves."), faint(`It's ${segs.length} genres long.`)] } });
      segs.forEach((sg, i) => {
        const ball = mesh(new THREE.IcosahedronGeometry(sg.r, 1), lam(o.dusty(sg.color, Math.min(0.6, f * 0.15 + (i / segs.length) * 0.35))), track);
        parts.push({ m: ball, r: sg.r });
        toys.push({
          obj: ball,
          hit: {
            kind: 'note',
            label: `Inchworm: ${sg.genre}`,
            lines: [faint(`${sg.genre}: ${sg.games} game${sg.games === 1 ? '' : 's'}, ${sg.sealed} sealed, ${sg.hours} hour${sg.hours === 1 ? '' : 's'}.`)],
          },
        });
      });
      // the gait: the body bunches up into an arch (the tail catches up), then stretches out (the head
      // reaches ahead). One arch per cycle, a step of 35% of its length.
      const L0 = Math.min(o.gondolas.length - 0.5, parts.reduce((t, p) => t + p.r * 1.5, 0));
      const end = o.gondolas.length / 2 - 0.1;
      const STEP = 0.35;
      let anchor = -end; // where the tail starts this cycle
      let dir = 1;
      let c = rnd();
      const place = () => {
        const s = (1 - Math.cos(c * Math.PI * 2)) / 2;
        const tail = c < 0.5 ? anchor + L0 * STEP * s : anchor + L0 * STEP;
        const headZ = c < 0.5 ? anchor + L0 : tail + L0 * (1 - STEP * s);
        const n = parts.length;
        parts.forEach((p, i) => {
          const u = n > 1 ? i / (n - 1) : 0; // 0 head .. 1 tail
          const along = headZ + (tail - headZ) * u;
          p.m.position.set(0, p.r + Math.sin(Math.PI * u) * s * 0.28, along * dir);
        });
        head.rotation.y = dir > 0 ? 0 : Math.PI;
      };
      place();
      ticks.push((dt) => {
        if (!track.parent?.visible) return;
        c += dt * 0.3;
        if (c >= 1) {
          c -= 1;
          anchor += L0 * STEP;
          // reached the end of the run: turn round (the tail is the new head's end)
          if (anchor + L0 * (1 + STEP) > end) {
            anchor = -end;
            dir = -dir;
          }
        }
        place();
      });
    }
  }

  // ---- DUSTRADAMUS: a fortune machine against the right-hand wall. Six dials, one per Library DNA
  // dimension; drop a coin and they spin up to your scores, the ball lights, and it reads you.
  {
    const dna = buildMembership(o.inventory, {}).dna;
    const room = rooms[fortuneRoom];
    const holder = new THREE.Group();
    holder.position.set(4.12, 0, -5.2);
    holder.rotation.y = -Math.PI / 2; // facing into the room
    room.add(holder);
    block(fortuneRoom, [3.7, 4.5, -5.65, -4.75]);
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
    model('fortuneteller', holder, standIn, 0.84, 2.02, 0.66, 0, () => (ball.visible = false));
    const glow = new THREE.PointLight(0xa3f7bf, 0, 1.6);
    glow.position.set(0, 1.2, 0.3);
    holder.add(glow);
    // marquee
    const marquee = mesh(
      new THREE.PlaneGeometry(0.7, 0.11),
      new THREE.MeshBasicMaterial({
        map: canvasTexture(140, 22, (g, w, h) => {
          px(g, '#ffd866', 0, 0, w, h);
          g.fillStyle = '#1b1c22';
          g.font = 'bold 12px monospace';
          g.textAlign = 'center';
          g.fillText('DUSTRADAMUS', w / 2, 15);
        }),
      }),
      holder,
      0,
      2.1,
      0.2,
    );
    void marquee;
    mesh(new THREE.BoxGeometry(0.74, 0.14, 0.04), lam(0x1b1c22), holder, 0, 2.1, 0.17);
    // the dials: drawn fresh while they spin
    let shown = dna.dimensions.map(() => 0);
    const DW = 150;
    const DH = 96;
    const dialCanvas = canvasTexture(DW, DH, () => {});
    const drawDials = () => {
      const g = (dialCanvas.image as HTMLCanvasElement).getContext('2d')!;
      px(g, '#2a1218', 0, 0, DW, DH);
      dna.dimensions.slice(0, 6).forEach((d, i) => {
        const cx = 25 + (i % 3) * 50;
        const cy = 26 + Math.floor(i / 3) * 44;
        g.fillStyle = '#0b0c0b';
        g.beginPath();
        g.arc(cx, cy, 16, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#ffd866';
        g.beginPath();
        g.moveTo(cx, cy);
        g.arc(cx, cy, 14, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * shown[i]) / 100);
        g.fill();
        g.fillStyle = '#f2eedd';
        g.font = 'bold 7px monospace';
        g.textAlign = 'center';
        g.fillText(d.label.toUpperCase().slice(0, 9), cx, cy + 25);
      });
      dialCanvas.needsUpdate = true;
    };
    drawDials();
    mesh(new THREE.PlaneGeometry(0.5, 0.32), lam(0xffffff, { map: dialCanvas }), holder, 0, 0.46, 0.345);
    // the card it prints, in the slot
    const card = mesh(
      new THREE.PlaneGeometry(0.16, 0.1),
      lam(0xffffff, {
        map: canvasTexture(64, 40, (g, w, h) => {
          px(g, '#f2eedd', 0, 0, w, h);
          g.fillStyle = '#1b1c22';
          g.font = 'bold 6px monospace';
          g.fillText('YOU ARE', 4, 10);
          g.font = 'bold 7px monospace';
          dna.archetype.toUpperCase().split(' ').reduce<string[]>((ls, wd) => {
            const last = ls[ls.length - 1];
            if (last && (last + ' ' + wd).length <= 12) ls[ls.length - 1] = last + ' ' + wd;
            else ls.push(wd);
            return ls;
          }, []).slice(0, 3).forEach((l, i) => g.fillText(l, 4, 20 + i * 8));
        }),
      }),
      holder,
      0.16,
      0.82,
      0.35,
    );
    card.visible = false;
    let spin = -1; // seconds since the coin, -1 = idle
    const target = dna.dimensions.map((d) => d.score);
    const top = [...dna.dimensions].sort((a, b) => b.score - a.score)[0];
    ticks.push((dt) => {
      if (spin < 0) return;
      spin += dt;
      const k = Math.min(1, spin / 1.8);
      shown = target.map((v, i) => v * Math.min(1, Math.max(0, k * 1.4 - i * 0.08)));
      drawDials();
      glow.intensity = Math.min(1.6, spin) * (1 + Math.sin(spin * 9) * 0.15);
      (ball.material as THREE.MeshBasicMaterial).color.setHex(spin > 0.4 ? 0xa3f7bf : 0x3a6a5a);
      if (spin > 2.0 && !card.visible) {
        card.visible = true;
        sfx.knock();
      }
      if (spin > 9) {
        spin = -1;
        glow.intensity = 0;
        (ball.material as THREE.MeshBasicMaterial).color.setHex(0x3a6a5a);
      }
    });
    const read: ToyHit = {
      kind: 'note',
      label: 'DUSTRADAMUS',
      lines: [
        faint('Oh no. Not the machine.'),
        `DUSTRADAMUS SEES YOUR SHELF. YOU ARE ${dna.archetype.toUpperCase()}.`,
        `${dna.archetypeDescription} Strongest sign: ${top?.label.toLowerCase() ?? 'none'}.`,
      ],
    };
    const coin: Toy = {
      obj: holder,
      hit: read,
      act: () => {
        if (spin >= 0 && spin < 2.2) return;
        spin = 0;
        card.visible = false;
        sfx.flicker();
      },
    };
    toys.push(coin);
  }

  // ---- the viewer: a coin-op binocular on a post, by a window in the far wall of the last room,
  // looking out at a night sky that can't be there. The view itself is the store's (the Genre Galaxy).
  {
    const room = rooms[scopeRoom];
    const holder = new THREE.Group();
    holder.position.set(3.95, 0, -o.roomDepth + 0.75);
    holder.rotation.y = Math.PI; // looking at the far wall
    room.add(holder);
    block(scopeRoom, [3.65, 4.25, -o.roomDepth + 0.45, -o.roomDepth + 1.05]);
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
    [-0.08, 0.08].forEach((x) => {
      const e = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 8), lam(0x1b1c22), headG, x, 0.02, -0.18);
      e.rotation.x = Math.PI / 2;
      const l = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10), lam(0x1b1c22), headG, x, 0.02, 0.17);
      l.rotation.x = Math.PI / 2;
    });
    mesh(new THREE.BoxGeometry(0.12, 0.14, 0.08), lam(0xffd866), standIn, 0, 0.9, -0.06);
    model('towerviewer', holder, standIn, 0.5, 1.45, 0.5, Math.PI); // its eyepieces are its front: toward you
    // the window: a night sky with your genres as constellations, a little too bright
    const win = mesh(
      new THREE.PlaneGeometry(0.86, 0.66),
      new THREE.MeshBasicMaterial({
        fog: false,
        map: canvasTexture(100, 70, (g, w, h) => {
          px(g, '#0a0a1e', 0, 0, w, h);
          const cols = o.inventory.aisles.map((a) => '#' + a.color.toString(16).padStart(6, '0'));
          for (let i = 0; i < 120; i++) px(g, rnd() > 0.7 ? cols[i % cols.length] ?? '#ffffff' : '#c8c8ff', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
        }),
      }),
      room,
      3.95,
      1.55,
      -o.roomDepth + 0.025,
    );
    mesh(new THREE.BoxGeometry(0.96, 0.76, 0.02), lam(0x3a3f48), room, 3.95, 1.55, -o.roomDepth + 0.005);
    win.renderOrder = 1;
    toys.push({ obj: holder, hit: { kind: 'telescope' } });
    toys.push({ obj: win, hit: { kind: 'note', label: 'Window', lines: [faint("There's no window back there."), faint('There is now.')] } });
  }

  return {
    toys,
    update(dt: number, t: number) {
      ticks.forEach((f) => f(dt, t));
    },
    dispose() {
      alive = false;
    },
  };
}
