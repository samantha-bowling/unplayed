import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { canvasTexture, px } from '../engine/textures';
import { seeded } from '../lib/picker';
import { partsKit } from './backOfHouse';
import { boardAt } from './hallEggs';

/** Fittings for the stockroom, the restroom and the break room (hall.ts puts them in and says what they do). */

const plate = (w: number, h: number, map: THREE.Texture, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map, ...extra }));

// ---------------------------------------------------------------------------------------------------------
// The stockroom
// ---------------------------------------------------------------------------------------------------------

export interface RollDoor {
  group: THREE.Group;
  /** 0 shut, 1 as far up as it goes (it sticks). */
  open(k: number): void;
  /** Whoever is behind it: how open their eyes are, and where they're looking (-1 to 1). */
  eyes(lid: number, look: number): void;
}

/** A steel roll-up door, `w` by `h`, its back to a wall at z = 0 and facing +z. */
export function rollDoor(w: number, h: number): RollDoor {
  const group = new THREE.Group();
  const k = partsKit();
  const steel = 0x8d949c;
  [-1, 1].forEach((s) => {
    k.box(0.1, h + 0.1, 0.11, 0x5f666e, s * (w / 2 + 0.05), (h + 0.1) / 2, 0.055);
    k.box(0.03, h, 0.05, 0x3c4147, s * (w / 2 - 0.005), h / 2, 0.075);
    // a bollard each side, striped, for whoever's driving the pallet jack
    k.put(new THREE.CylinderGeometry(0.065, 0.065, 0.8, 12), 0xe0b430, s * (w / 2 + 0.2), 0.4, 0.16);
    k.put(new THREE.SphereGeometry(0.065, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xe0b430, s * (w / 2 + 0.2), 0.8, 0.16);
    [0.2, 0.42, 0.64].forEach((y) => k.put(new THREE.CylinderGeometry(0.067, 0.067, 0.09, 12), 0x26262a, s * (w / 2 + 0.2), y, 0.16));
  });
  // the housing it rolls up into, with its brackets, and the chain that pulls it
  k.box(w + 0.24, 0.3, 0.28, steel, 0, h + 0.17, 0.14);
  k.box(w + 0.28, 0.03, 0.3, 0x5f666e, 0, h + 0.33, 0.145);
  [-1, 1].forEach((s) => k.box(0.03, 0.34, 0.31, 0x5f666e, s * (w / 2 + 0.13), h + 0.17, 0.15));
  for (let i = 0; i < 30; i++) [-0.02, 0.02].forEach((o) => k.box(0.012, 0.032, 0.012, 0xb4b8bf, w / 2 + 0.05 + o, h - 0.02 - i * 0.045, 0.14, i % 2 ? 0.8 : 0));
  k.box(w, 0.02, 0.12, 0x3c4147, 0, 0.01, 0.06);
  group.add(k.done());

  // what's behind it: the dark, and somebody in it
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0x08070c }));
  back.position.set(0, h / 2, 0.008);
  group.add(back);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffe45a });
  const eyes: THREE.Mesh[] = [];
  const pupils: THREE.Mesh[] = [];
  [-1, 1].forEach((s) => {
    const e = new THREE.Mesh(new THREE.CircleGeometry(0.034, 16), eyeM);
    e.position.set(-0.3 + s * 0.055, 0.36, 0.012);
    const p = new THREE.Mesh(new THREE.CircleGeometry(0.014, 10), new THREE.MeshBasicMaterial({ color: 0x08070c }));
    p.position.set(0, 0, 0.002);
    e.add(p);
    group.add(e);
    eyes.push(e);
    pupils.push(p);
  });

  // the curtain: slats, their picture sliding up as it rolls
  const slats = canvasTexture(128, 128, (g, W, H) => {
    const rnd = seeded(12);
    for (let y = 0; y < H; y += 16) {
      px(g, '#a4abb2', 0, y, W, 16);
      px(g, '#bcc2c8', 0, y + 1, W, 5);
      px(g, '#8a9199', 0, y + 10, W, 4);
      px(g, '#666d75', 0, y + 14, W, 2);
    }
    for (let i = 0; i < 60; i++) px(g, rnd() < 0.5 ? 'rgba(60,40,24,.3)' : 'rgba(255,255,255,.14)', rnd() * W, rnd() * H, 1 + rnd() * 9, 1);
    for (let i = 0; i < 5; i++) px(g, 'rgba(122,70,34,.35)', rnd() * W, rnd() * H, 2, 6 + rnd() * 12);
  });
  slats.wrapT = THREE.RepeatWrapping;
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(w, 1), new THREE.MeshLambertMaterial({ map: slats }));
  group.add(curtain);
  const foot = partsKit();
  foot.box(w - 0.02, 0.09, 0.05, 0x5f666e, 0, 0.045, 0.045);
  foot.box(w - 0.02, 0.025, 0.055, 0x1c1c20, 0, 0.012, 0.045);
  foot.box(0.22, 0.03, 0.05, 0xb4b8bf, 0, 0.07, 0.085);
  const bar = foot.done();
  group.add(bar);
  const sign = plate(
    0.62,
    0.3,
    canvasTexture(124, 60, (g, W, H) => {
      px(g, '#f2eedd', 0, 0, W, H);
      px(g, '#c2321e', 0, 0, W, 17);
      g.textAlign = 'center';
      g.fillStyle = '#ffffff';
      g.font = 'bold 12px monospace';
      g.fillText('RECEIVING', W / 2, 13);
      g.fillStyle = '#1b1c22';
      g.font = 'bold 9px monospace';
      g.fillText('MORE GAMES ARRIVE', W / 2, 32);
      g.fillText('WHETHER YOU LIKE', W / 2, 42);
      g.fillText('IT OR NOT', W / 2, 52);
    }),
  );
  group.add(sign);
  const open = (t: number) => {
    const up = t * 0.62;
    const len = h - up;
    curtain.scale.y = len;
    curtain.position.set(0, up + len / 2, 0.045);
    slats.repeat.y = len;
    slats.offset.y = 0;
    bar.position.y = up;
    sign.position.set(0, 1.35 + up, 0.05);
  };
  open(0);
  const look = (lid: number, to: number) => {
    eyes.forEach((e) => {
      e.visible = lid > 0.02;
      e.scale.y = Math.max(0.05, lid);
    });
    pupils.forEach((p) => (p.position.x = to * 0.014));
  };
  look(0, 0);
  return { group, open, eyes: look };
}

/** The safety board: how many days it's been. Faces +z. */
export function safetyBoard(days: number | null) {
  const W = 180;
  const H = 120;
  const draw = (g: CanvasRenderingContext2D, s: string, turning = false) => {
    px(g, '#f4f1e2', 0, 0, W, H);
    px(g, '#2f7a4a', 0, 0, W, 26);
    g.textAlign = 'center';
    g.fillStyle = '#ffffff';
    g.font = 'bold 15px monospace';
    g.fillText('SAFETY FIRST', W / 2, 18);
    g.fillStyle = '#1b1c22';
    g.font = 'bold 11px monospace';
    g.fillText('THIS STORE HAS GONE', W / 2, 42);
    g.fillText('DAYS WITHOUT', W / 2, 96);
    g.fillText('PLAYING A GAME', W / 2, 110);
    const cw = 24;
    [...s].forEach((c, i) => {
      const x = W / 2 + (i - s.length / 2) * (cw + 3) + 1;
      px(g, '#1b1c22', x, 49, cw, 34);
      px(g, '#34343c', x, 49, cw, 17);
      g.fillStyle = '#ffd866';
      g.font = 'bold 28px monospace';
      g.fillText(c, x + cw / 2, 76);
      if (turning) {
        // the top flap, halfway down
        px(g, '#1b1c22', x, 49, cw, 9);
        px(g, '#4a4a54', x, 58, cw, 8);
      }
      px(g, '#0c0c10', x, 66, cw, 1);
    });
  };
  const tex = canvasTexture(W, H, (g) => draw(g, boardAt(days, 9).text));
  const m = plate(1.05, 0.7, tex);
  const frame = partsKit();
  frame.box(1.1, 0.75, 0.02, 0x2a4a38, 0, 0, -0.011);
  m.add(frame.done());
  const show = (text: string, turning: boolean) => {
    draw((tex.image as HTMLCanvasElement).getContext('2d')!, text, turning);
    tex.needsUpdate = true;
  };
  return { group: m, show };
}

// ---------------------------------------------------------------------------------------------------------
// The restroom
// ---------------------------------------------------------------------------------------------------------

/** What holds the stall up: feet, a headrail, brackets. In the restroom's own coordinates. */
export function stallHardware(s: { x0: number; x1: number; z0: number; z1: number }) {
  const k = partsKit();
  const steel = 0xaab0b8;
  const TOP = 2.05;
  const foot = (x: number, z: number) => {
    k.put(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 8), steel, x, 0.15, z);
    k.put(new THREE.CylinderGeometry(0.04, 0.045, 0.035, 12), steel, x, 0.018, z);
  };
  foot(s.x0, s.z0 + 0.1);
  foot(s.x0, s.z0 + 0.4);
  foot((s.x0 + s.x1) / 2, s.z1);
  // the headrail across the front, over the door, into the back wall
  k.box(0.045, 0.045, s.z1 - s.z0, steel, s.x0, TOP + 0.02, (s.z0 + s.z1) / 2);
  k.box(0.05, 0.03, 0.05, 0x8b9098, s.x0, TOP + 0.02, s.z1);
  [0.5, 1.05, 1.85].forEach((y) => {
    k.box(0.05, 0.06, 0.055, steel, s.x1 - 0.028, y, s.z1);
    k.box(0.055, 0.06, 0.05, steel, s.x0, y, s.z0 + 0.028);
  });
  return k.done();
}

/** On the stall door, in its own space (it runs along -z from its hinge): hinges, a latch, a coat hook. */
export function stallDoorHardware(len: number) {
  const k = partsKit();
  const steel = 0xc0c5cc;
  [0.5, 1.8].forEach((y) => {
    k.put(new THREE.CylinderGeometry(0.014, 0.014, 0.13, 8), steel, 0, y, 0.004);
    k.box(0.044, 0.09, 0.07, steel, 0, y, -0.045);
  });
  k.box(0.05, 0.075, 0.075, steel, 0, 1.08, -len + 0.06);
  [-1, 1].forEach((s) => k.put(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 10), 0x8b9098, s * 0.034, 1.08, -len + 0.06, 0, 0, Math.PI / 2));
  k.box(0.02, 0.05, 0.03, steel, 0.024, 1.78, -len / 2);
  k.pipe([[0.03, 1.77, -len / 2], [0.075, 1.755, -len / 2], [0.085, 1.79, -len / 2]], 0.006, steel);
  return k.done();
}

/** A push-button hand dryer, its back to z = 0. */
export function handDryer() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.27, 0.25, 0.17, 3, 0.05), new THREE.MeshLambertMaterial({ color: 0xe6e4da }));
  body.position.z = 0.085;
  g.add(body);
  const k = partsKit();
  k.put(new THREE.CylinderGeometry(0.032, 0.036, 0.03, 16), 0xb9bfc7, 0, 0.035, 0.178, Math.PI / 2);
  k.put(new THREE.CylinderGeometry(0.03, 0.042, 0.08, 12), 0xb9bfc7, 0, -0.145, 0.1, 0.25);
  k.put(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 12), 0x18181c, 0, -0.184, 0.09, 0.25);
  g.add(k.done());
  const card = plate(
    0.16,
    0.07,
    canvasTexture(64, 28, (c, w, h) => {
      px(c, '#d7d3c4', 0, 0, w, h);
      c.fillStyle = '#c2321e';
      c.font = 'bold 7px monospace';
      c.textAlign = 'center';
      c.fillText('PUSH BUTTON', w / 2, 9);
      c.fillStyle = '#1b1c22';
      c.fillText('WIPE HANDS', w / 2, 17);
      c.fillText('ON PANTS', w / 2, 25);
    }),
  );
  card.position.set(0, -0.055, 0.172);
  g.add(card);
  return g;
}

/** Things on the restroom floor and ceiling: a drain, a vent. */
export function drain() {
  const m = plate(
    0.2,
    0.2,
    canvasTexture(20, 20, (g) => {
      g.clearRect(0, 0, 20, 20);
      g.fillStyle = '#7c8088';
      g.beginPath();
      g.arc(10, 10, 9.5, 0, 7);
      g.fill();
      for (let i = 3; i < 18; i += 3) px(g, '#1a1a1e', 4, i, 12, 1);
      px(g, '#9ea3ab', 9, 2, 2, 16);
    }),
    { alphaTest: 0.5 },
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}
export function ceilingVent() {
  const m = plate(
    0.4,
    0.4,
    canvasTexture(32, 32, (g) => {
      px(g, '#d8d6cc', 0, 0, 32, 32);
      px(g, '#a8a69c', 0, 31, 32, 1);
      for (let i = 4; i < 28; i += 3) {
        px(g, '#3a3a3c', 3, i, 26, 1);
        px(g, '#8d8b82', 3, i + 1, 26, 1);
      }
      for (let i = 0; i < 12; i++) px(g, 'rgba(70,60,50,.4)', 3 + ((i * 7) % 25), 4 + ((i * 11) % 24), 2, 1);
    }),
  );
  m.rotation.x = Math.PI / 2;
  return m;
}

/** The lamp over the mirror: a chrome bar and three frosted globes. Its back to z = 0. */
export function vanityLight() {
  const g = new THREE.Group();
  const k = partsKit();
  k.box(0.58, 0.08, 0.03, 0xb9bfc7, 0, 0, 0.015);
  [-1, 0, 1].forEach((s) => k.put(new THREE.CylinderGeometry(0.03, 0.036, 0.03, 12), 0xd4d8de, s * 0.19, 0, 0.045, Math.PI / 2));
  g.add(k.done());
  const lit = new THREE.MeshBasicMaterial({ color: 0xfff2cc });
  [-1, 0, 1].forEach((s) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), lit);
    b.position.set(s * 0.19, 0, 0.1);
    g.add(b);
  });
  return { group: g, lit };
}

// ---------------------------------------------------------------------------------------------------------
// The break room
// ---------------------------------------------------------------------------------------------------------

/** Wall cupboards `w` wide, their back to z = 0 and their foot at y = 0; the last door hangs a little open on what's in there. */
export function wallCupboards(w: number, doors: number) {
  const g = new THREE.Group();
  const H = 0.66;
  const D = 0.32;
  const k = partsKit();
  const wood = 0xb59468;
  const dark = 0x8a6c46;
  k.box(w, 0.02, D, dark, 0, 0.01, D / 2);
  k.box(w, 0.02, D, dark, 0, H - 0.01, D / 2);
  k.box(w, H, 0.01, 0x3a2c1c, 0, H / 2, 0.006);
  k.box(w, 0.015, D - 0.04, dark, 0, H * 0.5, D / 2 - 0.02);
  const dw = w / doors;
  for (let i = 0; i <= doors; i++) k.box(0.02, H, D, dark, -w / 2 + 0.01 + (i * (w - 0.02)) / doors, H / 2, D / 2);
  // a cornice of clutter on top: a slow cooker nobody's claimed, a box, a stack of cups
  k.put(new THREE.CylinderGeometry(0.13, 0.12, 0.15, 16), 0x7a3a2a, -w * 0.3, H + 0.075, D * 0.5);
  k.put(new THREE.SphereGeometry(0.12, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xb9bfc7, -w * 0.3, H + 0.15, D * 0.5);
  k.put(new THREE.SphereGeometry(0.018, 8, 6), 0x222226, -w * 0.3, H + 0.275, D * 0.5);
  k.box(0.34, 0.2, 0.24, 0xb58a56, w * 0.04, H + 0.1, D * 0.5, 0.15);
  k.box(0.06, 0.202, 0.242, 0xd8c49a, w * 0.04, H + 0.1, D * 0.5, 0.15);
  k.put(new THREE.CylinderGeometry(0.04, 0.03, 0.3, 12), 0xf2f0ea, w * 0.3, H + 0.15, D * 0.45);
  k.put(new THREE.CylinderGeometry(0.04, 0.03, 0.18, 12), 0xf2f0ea, w * 0.36, H + 0.09, D * 0.55);
  // in the open cupboard: one mug, and a heap of ketchup packets, deepest at the back, a few of them mustard
  const ox = w / 2 - dw / 2;
  k.put(new THREE.CylinderGeometry(0.036, 0.034, 0.08, 12), 0x3f7fc0, ox - 0.08, H * 0.5 + 0.05, D * 0.45);
  g.add(k.done());
  const rnd = seeded(77);
  const packets = packetHeap(rnd, dw - 0.06, D - 0.05);
  packets.position.set(ox, 0.021, 0.02);
  g.add(packets);
  // one that falls out into the sink when the door swings open
  const loose = packet(false);
  loose.visible = false;
  g.add(loose);
  const door = (x: number, hinge: number, ajar: number) => {
    const p = new THREE.Group();
    p.position.set(x + (hinge * (dw - 0.012)) / 2, H / 2, D);
    const d = partsKit();
    const cx = (-hinge * (dw - 0.012)) / 2;
    d.box(dw - 0.012, H - 0.01, 0.018, wood, cx, 0, 0.009);
    // a raised rail round a sunk panel
    [-1, 1].forEach((s) => {
      d.box(dw - 0.012, 0.07, 0.012, 0xc4a478, cx, s * (H / 2 - 0.04), 0.022);
      d.box(0.06, H - 0.15, 0.012, 0xc4a478, cx + s * (dw / 2 - 0.036), 0, 0.022);
    });
    d.put(new THREE.SphereGeometry(0.016, 8, 6), 0xd8b45a, cx - hinge * (dw / 2 - 0.036), -H / 2 + 0.12, 0.045);
    p.add(d.done());
    p.rotation.y = hinge * ajar;
    g.add(p);
    return p;
  };
  let last: THREE.Group | null = null;
  for (let i = 0; i < doors; i++) last = door(-w / 2 + dw * (i + 0.5), i % 2 ? 1 : -1, i === doors - 1 ? 0.5 : 0);
  return { group: g, door: last!, hinge: (doors - 1) % 2 ? 1 : -1, loose, lip: new THREE.Vector3(ox - 0.03, 0.06, D - 0.02) };
}

/** How big a ketchup packet is: long side, short side, how fat. */
const PACKET = { l: 0.092, w: 0.054, t: 0.014 };
const packetGeo = () => {
  // a pillow: fat in the middle, flat where it's sealed at either end
  const geo = new THREE.BoxGeometry(PACKET.l, PACKET.t, PACKET.w, 4, 1, 2);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [u, v] = [Math.abs(p.getX(i)) / (PACKET.l / 2), Math.abs(p.getZ(i)) / (PACKET.w / 2)];
    p.setY(i, p.getY(i) * (u > 0.9 ? 0.12 : 1 - 0.55 * v * v));
  }
  geo.computeVertexNormals();
  return geo;
};
const packetFace = (mustard: boolean) => {
  const map = canvasTexture(48, 28, (g, w, h) => {
    const [body, dark, ink] = mustard ? ['#e9b422', '#b98508', '#4a2c00'] : ['#cf2028', '#97121a', '#ffffff'];
    g.fillStyle = body;
    g.fillRect(0, 0, w, h);
    // crimped ends
    for (let x = 0; x < 4; x++) {
      g.fillStyle = x % 2 ? dark : '#e9e2d4';
      g.fillRect(x, 0, 1, h);
      g.fillRect(w - 1 - x, 0, 1, h);
    }
    g.fillStyle = mustard ? '#fff3c4' : '#f8efe0';
    g.fillRect(8, 8, w - 16, 12);
    g.fillStyle = mustard ? ink : '#b0141c';
    g.font = 'bold 8px monospace';
    g.textAlign = 'center';
    g.fillText(mustard ? 'MUSTRD' : 'KETCHP', w / 2, 17);
  });
  return new THREE.MeshLambertMaterial({ map });
};
const packet = (mustard: boolean) => new THREE.Mesh(packetGeo(), packetFace(mustard));

/** Packets `w` wide by `d` deep, tipped in by the handful: they lie on each other, deeper toward the back. Back at z = 0. */
function packetHeap(rnd: () => number, w: number, d: number) {
  const g = new THREE.Group();
  const COLS = 4;
  const ROWS = 4;
  const at: Array<{ m: THREE.Matrix4; mustard: boolean }> = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (let row = 0; row < ROWS; row++)
    for (let col = 0; col < COLS; col++) {
      // the front row's one or two deep, the back seven or so
      const deep = 2 + Math.round((ROWS - 1 - row) * 1.7 + rnd() * 1.4 - Math.abs(col - 1.5) * 0.6);
      for (let i = 0; i < deep; i++) {
        e.set((rnd() - 0.5) * 0.3 + 0.1, rnd() * Math.PI, (rnd() - 0.5) * 0.3);
        const x = ((col + 0.5) / COLS - 0.5) * (w - PACKET.l) + (rnd() - 0.5) * 0.03;
        const z = PACKET.l / 2 + ((row + 0.5) / ROWS) * (d - PACKET.l) + (rnd() - 0.5) * 0.02;
        const y = PACKET.t / 2 + 0.004 + i * PACKET.t * 0.95;
        at.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromEuler(e), new THREE.Vector3(1, 1, 1)), mustard: rnd() < 0.16 });
      }
    }
  [false, true].forEach((mustard) => {
    const some = at.filter((p) => p.mustard === mustard);
    if (!some.length) return;
    const heap = new THREE.InstancedMesh(packetGeo(), packetFace(mustard), some.length);
    some.forEach((p, i) => heap.setMatrixAt(i, p.m));
    g.add(heap);
  });
  return g;
}

/** What's stuck to the side of the fridge: takeout menus, a calendar still on the wrong month, magnets. Faces +z. */
export function fridgeSide(w: number, h: number) {
  const m = plate(
    w,
    h,
    canvasTexture(Math.round(w * 130), Math.round(h * 130), (g, W, H) => {
      g.clearRect(0, 0, W, H);
      const pin = (x: number, y: number, c: string) => {
        px(g, 'rgba(0,0,0,.3)', x - 1, y, 6, 6);
        px(g, c, x - 2, y - 2, 6, 6);
        px(g, 'rgba(255,255,255,.6)', x - 1, y - 1, 2, 2);
      };
      const sheet = (x: number, y: number, a: number, b: number, bg: string, tilt: number, fn: () => void) => {
        g.save();
        g.translate(x, y);
        g.rotate(tilt);
        px(g, 'rgba(0,0,0,.22)', 2, 2, a, b);
        px(g, bg, 0, 0, a, b);
        fn();
        g.restore();
      };
      const text = (t: string, x: number, y: number, s: number, c: string, center = false) => {
        g.fillStyle = c;
        g.font = `bold ${s}px monospace`;
        g.textAlign = center ? 'center' : 'left';
        g.fillText(t, x, y);
      };
      // the calendar
      sheet(8, 12, 56, 74, '#f6f2e6', -0.02, () => {
        px(g, '#4f8580', 0, 0, 56, 30);
        px(g, '#f0c04a', 36, 5, 10, 10);
        px(g, '#2f5a56', 0, 21, 56, 9);
        text('DECEMBER', 28, 39, 8, '#c2321e', true);
        for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) px(g, r * 7 + c < 24 ? '#c9c2b0' : '#e4dfd0', 3 + c * 7.3, 43 + r * 6, 6, 5);
        g.strokeStyle = '#c2321e';
        g.lineWidth = 1.5;
        g.strokeRect(24, 54, 8, 7);
      });
      pin(34, 13, '#ef5dff');
      // two menus
      sheet(70, 20, 40, 66, '#c8242c', 0.06, () => {
        text('PIZZA', 20, 13, 10, '#fff2cc', true);
        g.fillStyle = '#ffd866';
        g.beginPath();
        g.moveTo(8, 22);
        g.lineTo(32, 22);
        g.lineTo(20, 44);
        g.fill();
        [[16, 26], [23, 28], [19, 35]].forEach(([x, y]) => px(g, '#c8242c', x, y, 4, 4));
        text('OPEN LATE', 20, 56, 6, '#ffffff', true);
      });
      pin(90, 22, '#5ac8fa');
      sheet(12, 100, 44, 54, '#f4efe0', 0.05, () => {
        text('NOODLES', 22, 11, 8, '#2f7a4a', true);
        for (let i = 0; i < 6; i++) {
          px(g, '#a8a294', 4, 17 + i * 6, 22, 2);
          px(g, '#c2321e', 33, 17 + i * 6, 7, 2);
        }
      });
      pin(34, 102, '#ffd866');
      // a kid's drawing of the store, which is odd, because nobody here has a kid
      sheet(62, 100, 48, 38, '#ffffff', -0.07, () => {
        px(g, '#7ab8e8', 0, 0, 48, 9);
        px(g, '#8a5cff', 10, 13, 26, 17);
        px(g, '#ffd866', 14, 18, 6, 6);
        px(g, '#ffd866', 26, 18, 6, 6);
        px(g, '#5aa84a', 0, 30, 48, 8);
        text('BY BOB', 24, 37, 6, '#1b1c22', true);
      });
      pin(86, 102, '#ff8a3c');
      // letter magnets
      [['B', '#ff3c38'], ['U', '#ffd866'], ['Y', '#5ac8fa'], ['L', '#2fd0b8'], ['E', '#ef5dff'], ['S', '#ff8a3c'], ['S', '#a3f7bf']].forEach(([c, col], i) => {
        g.save();
        g.translate(14 + i * 14, 176 + ((i * 5) % 7));
        g.rotate(((i * 7) % 5) * 0.08 - 0.15);
        g.font = 'bold 17px monospace';
        g.textAlign = 'center';
        g.fillStyle = 'rgba(0,0,0,.35)';
        g.fillText(c, 1, 1);
        g.fillStyle = col;
        g.fillText(c, 0, 0);
        g.restore();
      });
    }),
    { alphaTest: 0.3 },
  );
  return m;
}
