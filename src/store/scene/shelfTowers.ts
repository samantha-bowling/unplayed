import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sfx } from '../engine/sfx';
import { canvasTexture, hex, px } from '../engine/textures';
import { seeded } from '../lib/picker';

/**
 * The shelf ends: a giant desktop PC per genre. The end facing the front door is the PC's front, with the genre's
 * three most-played games standing in its open drive bays; the end facing the back wall is its back. The power
 * button works, and so does the disc tray.
 */

/** Where the games stand: the floor of each bay, and how far out from the end panel. */
export const BAYS = [0.5, 1.0, 1.5];
export const BAY_Z = 0.105;
export const TOWER_DEPTH = 0.24;
const BAY_H = 0.33;
const TALL = 2.13;
const FACE = 0.03;

/** What it says on the case. */
const MODELS: Array<[RegExp, string]> = [
  [/horror/i, 'DREAD 486'],
  [/rpg|role/i, 'QUESTMATE'],
  [/shoot|fps/i, 'PEW-PEW DX'],
  [/puzzle|logic/i, 'THINKER XT'],
  [/rogue/i, 'RETRY 2000'],
  [/action|adventure/i, 'GO-GETTER'],
  [/strateg/i, 'WAR ROOM SX'],
  [/racing/i, 'TURBO TURBO'],
  [/sim|sport/i, 'WEEKENDER'],
  [/platform/i, 'JUMPMATE'],
  [/./, 'MISC. PRO'],
];
export const modelName = (genre: string) => MODELS.find(([re]) => re.test(genre))![1];

export type TowerClick = { obj: THREE.Object3D; label: string; lines: string[]; act: () => void };

interface TowerSpec {
  genre: string;
  color: number;
  w: number;
  /** Which one along the row: they're not all the same age. */
  n: number;
}

const PLASTIC = [0xddd3b6, 0xcfcabd, 0xe0d2a8, 0xc9c4b4, 0xd8cdb0];
const c = new THREE.Color();

/** Parts in one color each, merged into a single lit mesh. */
const kit = () => {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const f = g.index ? g.toNonIndexed() : g;
    if (f !== g) g.dispose();
    f.deleteAttribute('uv');
    f.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    f.computeVertexNormals();
    c.set(color);
    const n = f.getAttribute('position').count;
    const cs = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) cs.set([c.r, c.g, c.b], i * 3);
    f.setAttribute('color', new THREE.BufferAttribute(cs, 3));
    parts.push(f);
  };
  return {
    add,
    box: (w: number, h: number, d: number, color: number, x: number, y: number, z: number, rx = 0) => add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx),
    done: (m: THREE.Material) => {
      const mesh = new THREE.Mesh(mergeGeometries(parts)!, m);
      parts.forEach((p) => p.dispose());
      return mesh;
    },
  };
};

const round = (p: THREE.Path, x0: number, y0: number, x1: number, y1: number, r: number) => {
  p.moveTo(x0 + r, y0);
  p.lineTo(x1 - r, y0);
  p.quadraticCurveTo(x1, y0, x1, y0 + r);
  p.lineTo(x1, y1 - r);
  p.quadraticCurveTo(x1, y1, x1 - r, y1);
  p.lineTo(x0 + r, y1);
  p.quadraticCurveTo(x0, y1, x0, y1 - r);
  p.lineTo(x0, y0 + r);
  p.quadraticCurveTo(x0, y0, x0 + r, y0);
  return p;
};

/** Front faces in meters, so a picture painted in meters lands where it should. */
const uvByPlace = (g: THREE.BufferGeometry, w: number) => {
  const P = g.getAttribute('position');
  const uv = new Float32Array(P.count * 2);
  for (let i = 0; i < P.count; i++) uv.set([P.getX(i) / w + 0.5, P.getY(i) / TALL], i * 2);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
};

export function buildTowerFront(o: TowerSpec) {
  const { w } = o;
  const group = new THREE.Group();
  const rnd = seeded(o.n * 131 + 17);
  const base = PLASTIC[o.n % PLASTIC.length];
  const tone = (k: number) => hex(c.set(base).multiplyScalar(k).getHex());
  const accent = hex(o.color);
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const F = TOWER_DEPTH;
  const inW = w - 0.1;

  // ---- the front: one molded panel with rounded corners and three open bays
  const shape = new THREE.Shape();
  round(shape, -w / 2 + 0.006, 0.11, w / 2 - 0.006, TALL, 0.03);
  BAYS.forEach((y) => shape.holes.push(round(new THREE.Path(), -inW / 2, y, inW / 2, y + BAY_H, 0.018)));
  const shell = new THREE.ExtrudeGeometry(shape, { depth: FACE - 0.012, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 2, curveSegments: 4 });
  uvByPlace(shell, w);
  // painted at 4 mm to a pixel
  const M = 250;
  const X = (x: number) => (x + w / 2) * M;
  const Y = (y: number) => (TALL - y) * M;
  const front = canvasTexture(Math.round(w * M), Math.round(TALL * M), (g, W, H) => {
    px(g, tone(1), 0, 0, W, H);
    // a little age: the plastic yellows toward the top, and scuffs near the floor
    for (let i = 0; i < 260; i++) px(g, tone(0.94 + rnd() * 0.09), rnd() * W, rnd() * H, 1 + rnd() * 3, 1);
    for (let i = 0; i < 26; i++) px(g, tone(0.78), rnd() * W, H - 34 - rnd() * 30, 2 + rnd() * 5, 1);
    // panel lines above and below each bay, and the genre's color round its mouth
    BAYS.forEach((y) => {
      g.strokeStyle = accent;
      g.lineWidth = 5;
      g.strokeRect(X(-inW / 2) - 3, Y(y + BAY_H) - 3, inW * M + 6, BAY_H * M + 6);
      px(g, tone(0.7), 4, Y(y + BAY_H) - 9, W - 8, 1);
      px(g, tone(1.08), 4, Y(y + BAY_H) - 8, W - 8, 1);
    });
    // the vents, with a row of slots cut in
    for (let i = 0; i < 6; i++) {
      px(g, '#4b463c', X(-w * 0.34), Y(0.335 - i * 0.03), w * 0.68 * M, 3);
      px(g, tone(1.1), X(-w * 0.34), Y(0.335 - i * 0.03) + 3, w * 0.68 * M, 1);
    }
    // printed labels by the buttons
    g.fillStyle = tone(0.45);
    g.font = '7px monospace';
    g.textAlign = 'center';
    g.fillText('POWER', X(w / 2 - 0.08), Y(1.885));
    g.fillText('TURBO', X(w / 2 - 0.2), Y(1.885));
  });
  const face = new THREE.Mesh(shell, new THREE.MeshLambertMaterial({ map: front }));
  face.position.z = F - FACE;
  group.add(face);

  // ---- the case behind it, the bays' insides, and everything molded on
  const k = kit();
  const dark = 0x2e2b33;
  [-1, 1].forEach((s) => {
    k.box(0.012, TALL - 0.02, F - 0.02, base, s * (w / 2 - 0.008), TALL / 2, (F - 0.02) / 2);
    BAYS.forEach((y) => k.box(0.008, BAY_H, F - 0.03, 0x4a4650, s * (inW / 2 + 0.004), y + BAY_H / 2, (F - 0.03) / 2));
  });
  k.box(w - 0.004, 0.014, F - 0.02, base, 0, TALL - 0.008, (F - 0.02) / 2);
  BAYS.forEach((y) => {
    k.box(inW, 0.012, F - 0.02, 0x5b5663, 0, y - 0.006, (F - 0.02) / 2);
    k.box(inW, 0.01, F - 0.02, dark, 0, y + BAY_H + 0.005, (F - 0.02) / 2);
    // drive rails either side, for the games to stand between
    [-1, 1].forEach((s) => k.box(0.014, 0.012, 0.15, 0x9a96a4, s * (inW / 2 - 0.012), y + 0.15, 0.1));
  });
  // the plinth it stands on, in the genre's color, and its feet
  k.box(w - 0.004, 0.085, F + 0.01, o.color, 0, 0.0775, (F + 0.01) / 2);
  [-1, 1].forEach((s) => k.add(new THREE.CylinderGeometry(0.035, 0.04, 0.036, 10), 0x1c1a22, s * (w / 2 - 0.07), 0.018, F - 0.05));
  // the diskette drive, between the lower bays: a slot, its flap, the eject button
  const FY = 0.915;
  k.box(0.27, 0.1, 0.012, c.set(base).multiplyScalar(1.05).getHex(), -0.02, FY, F + 0.004);
  k.box(0.2, 0.016, 0.006, 0x141218, -0.03, FY + 0.012, F + 0.011);
  k.box(0.07, 0.03, 0.007, 0x8c8794, -0.03, FY + 0.012, F + 0.012);
  k.box(0.034, 0.018, 0.02, 0x9a937e, 0.08, FY - 0.025, F + 0.012);
  // a screw in each corner
  [-1, 1].forEach((s) => [0.16, TALL - 0.05].forEach((y) => k.add(new THREE.CylinderGeometry(0.009, 0.009, 0.006, 8), 0x8c8794, s * (w / 2 - 0.035), y, F + 0.002, Math.PI / 2)));
  // the turbo button, and the ring round the power button
  k.add(new THREE.CylinderGeometry(0.022, 0.025, 0.02, 12), 0x6a6456, w / 2 - 0.2, 1.94, F + 0.006, Math.PI / 2);
  k.add(new THREE.TorusGeometry(0.045, 0.008, 6, 18), 0x6a6456, w / 2 - 0.08, 1.955, F + 0.002);
  group.add(k.done(lit));

  // ---- lit things. Named like the store's other screens, so closing up leaves them on
  const glow = (tex: THREE.Texture, pw: number, ph: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshBasicMaterial({ map: tex }));
    m.name = 'screen';
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  // the back of every bay is the board inside, lit in the genre's color
  const board = canvasTexture(90, 84, (g, W, H) => {
    const at = (q: number) => hex(new THREE.Color(0x0a1210).lerp(new THREE.Color(o.color), q).getHex());
    for (let y = 0; y < H; y++) px(g, at(0.5 * (1 - y / H) ** 1.6 + 0.09), 0, y, W, 1);
    for (let i = 0; i < 15; i++) {
      let x = Math.floor(rnd() * W);
      let y = Math.floor(rnd() * H);
      for (let q = 0; q < 4; q++) {
        const l = 6 + Math.floor(rnd() * 22);
        px(g, at(0.55), x, y, q % 2 ? 1 : l, q % 2 ? l : 1);
        if (q % 2) y += l;
        else x += l;
      }
      px(g, at(0.9), x - 1, y - 1, 3, 3);
    }
    for (let i = 0; i < 6; i++) {
      const x = 4 + Math.floor(rnd() * (W - 26));
      const y = 4 + Math.floor(rnd() * (H - 20));
      px(g, '#0b0b10', x, y, 18, 10);
      for (let q = 0; q < 6; q++) {
        px(g, at(0.8), x + 1 + q * 3, y - 2, 1, 2);
        px(g, at(0.8), x + 1 + q * 3, y + 10, 1, 2);
      }
    }
  });
  const boards = BAYS.map((y) => glow(board, inW, BAY_H, 0, y + BAY_H / 2, 0.012));
  const lcd = canvasTexture(56, 22, () => {});
  const readout = (text: string) => {
    const cv = lcd.image as HTMLCanvasElement;
    const g = cv.getContext('2d')!;
    px(g, '#0d1a12', 0, 0, 56, 22);
    g.fillStyle = '#5cff8a';
    g.font = 'bold 17px monospace';
    g.textAlign = 'right';
    g.fillText(text, 51, 17);
    lcd.needsUpdate = true;
  };
  readout('66');
  glow(lcd, 0.125, 0.05, -w / 2 + 0.105, 1.95, F + 0.003);
  const badge = canvasTexture(66, 14, (g, W, H) => {
    px(g, '#1b1826', 0, 0, W, H);
    px(g, accent, 0, 0, 4, H);
    g.fillStyle = '#f4f1e2';
    g.font = 'bold 9px monospace';
    g.textAlign = 'center';
    g.fillText(modelName(o.genre), W / 2 + 2, 10, W - 8);
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.057), new THREE.MeshLambertMaterial({ map: badge }));
  plate.position.set(-w / 2 + 0.177, 2.045, F + 0.003);
  group.add(plate);
  const ledM = (color: number) => new THREE.MeshBasicMaterial({ color });
  const led = (color: number, x: number, y: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.009, 0.006), ledM(color));
    m.name = 'screen';
    m.position.set(x, y, F + 0.004);
    group.add(m);
    return m;
  };
  const powerLed = led(0x5cff8a, w / 2 - 0.08, 2.035);
  const diskLed = led(0xffa030, -0.115, FY - 0.028);

  // ---- the power button
  const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.026, 20), new THREE.MeshLambertMaterial({ color: o.color }));
  btn.rotation.x = Math.PI / 2;
  btn.position.set(w / 2 - 0.08, 1.955, F + 0.014);
  group.add(btn);
  let on = true;
  let boot = 9;
  let press = 0;
  const powerLines: string[] = [];
  const light = () => {
    boards.forEach((b) => b.material.color.setScalar(on ? 1 : 0.12));
    powerLed.material.color.set(on ? 0x5cff8a : 0x1c2a20);
    if (!on) diskLed.material.color.set(0x2a2016);
  };
  let flips = 0;
  const power = () => {
    on = !on;
    press = 0.25;
    boot = 0;
    if (on) sfx.boot();
    else sfx.powerDown();
    if (!on) readout('');
    light();
    const say = on
      ? ['It posts. Louder than I do.', "Memory check's fine. Yours isn't my problem."]
      : ["Cool. That was saving somebody's game.", 'You just turned off a shelf.'];
    powerLines.splice(0, 1, say[(flips++ >> 1) % 2]);
  };

  // ---- the disc drive, between the upper bays. Everybody uses it for the same thing
  const TY = 1.415;
  const trayW = 0.3;
  const drive = kit();
  drive.box(trayW + 0.04, 0.1, 0.01, c.set(base).multiplyScalar(1.05).getHex(), 0, TY, F + 0.003);
  drive.box(trayW + 0.008, 0.036, 0.003, 0x141218, 0, TY + 0.014, F + 0.0085);
  group.add(drive.done(lit));
  const t = kit();
  t.box(trayW, 0.03, 0.012, c.set(base).multiplyScalar(0.94).getHex(), 0, 0, 0);
  t.box(trayW - 0.02, 0.008, 0.21, 0x3a3742, 0, -0.008, -0.11);
  t.add(new THREE.TorusGeometry(0.085, 0.006, 5, 24), 0x6d6978, 0, -0.002, -0.11, Math.PI / 2);
  // what's in it: SAM's coffee, SAM's donut, or (once in a while) a disc
  const holds = o.n % 3;
  if (holds === 0) {
    const mug = new THREE.LatheGeometry([[0, 0.004], [0.036, 0.004], [0.041, 0.014], [0.043, 0.088], [0.039, 0.091], [0.037, 0.085], [0.036, 0.074], [0, 0.074]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
    t.add(mug, 0xf4f1e2, 0.02, 0, -0.11);
    t.add(new THREE.CylinderGeometry(0.036, 0.036, 0.003, 14), 0x3a2114, 0.02, 0.077, -0.11);
    t.add(new THREE.TorusGeometry(0.024, 0.007, 5, 12), 0xf4f1e2, 0.069, 0.047, -0.11);
    t.box(0.05, 0.03, 0.002, o.color, 0.02, 0.046, -0.068);
  } else if (holds === 1) {
    t.add(new THREE.TorusGeometry(0.043, 0.022, 8, 18), 0xc98a4a, 0, 0.018, -0.11, Math.PI / 2);
    t.add(new THREE.TorusGeometry(0.043, 0.0205, 8, 18), 0xff8ac0, 0, 0.0235, -0.11, Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4;
      const q = 0.043 + Math.sin(i * 5) * 0.011;
      t.add(new THREE.BoxGeometry(0.011, 0.004, 0.004), [0x5ac8fa, 0xffd866, 0xf4f1e2, 0x2ed3b7][i % 4], Math.cos(a) * q, 0.0435, -0.11 + Math.sin(a) * q, 0, i * 1.7);
    }
  } else {
    t.add(new THREE.RingGeometry(0.014, 0.08, 28), 0xdfe6f6, 0, 0.004, -0.11, -Math.PI / 2);
    t.add(new THREE.RingGeometry(0.03, 0.055, 28), o.color, 0, 0.006, -0.11, -Math.PI / 2);
  }
  const tray = t.done(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  tray.position.set(0, TY + 0.014, F + 0.012);
  group.add(tray);
  const shutBtn = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.016, 0.014), new THREE.MeshLambertMaterial({ color: o.color }));
  shutBtn.position.set(trayW / 2 - 0.02, TY - 0.028, F + 0.012);
  group.add(shutBtn);
  // easy to aim at: the drive's whole front
  const reach = new THREE.Mesh(new THREE.BoxGeometry(trayW + 0.04, 0.115, 0.03), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  reach.position.set(0, TY, F + 0.012);
  group.add(reach);
  const knob = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.03), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  knob.position.set(w / 2 - 0.08, 1.965, F + 0.02);
  group.add(knob);
  let out = false;
  let slid = 0;
  const trayLines: string[] = [];
  let trays = 0;
  const slide = () => {
    out = !out;
    sfx.tray(out);
    trayLines.splice(0, 1);
    const say = [
      ["That's not a cup holder. It's my cup holder.", "Careful. That one's from Tuesday.", 'Read error. Decaf.'],
      ["That's my lunch.", 'Put the donut back in the computer.', "It's sprinkle-based storage."],
      ["Huh. An actual disc.", "It's a demo of a demo.", "Don't get fingerprints on it. There's room for one more."],
    ][holds];
    if (out) trayLines.push(say[trays++ % say.length]);
  };

  const clickables: TowerClick[] = [
    { obj: knob, label: `${modelName(o.genre)}: power`, lines: powerLines, act: power },
    { obj: reach, label: 'Disc tray', lines: trayLines, act: slide },
  ];
  let chatter = rnd() * 3;
  light();
  const update = (dt: number, still: boolean) => {
    if (press > 0) {
      press -= dt;
      btn.position.z = F + (press > 0 ? 0.006 : 0.014);
    }
    const want = out ? 1 : 0;
    if (slid !== want) {
      slid = still ? want : THREE.MathUtils.clamp(slid + (out ? dt : -dt) / 0.55, 0, 1);
      tray.position.z = F + 0.012 + 0.2 * slid * slid * (3 - 2 * slid);
    }
    if (!on) return;
    if (boot < 1.6) {
      // counting its memory
      boot += dt;
      readout(boot < 1.5 ? String(Math.min(640, Math.floor(boot * 8) * 64)) : '66');
      if (boot >= 1.6) readout('66');
    }
    if (still) return;
    chatter -= dt;
    if (chatter < 0) {
      const lit1 = diskLed.material.color.r > 0.5;
      diskLed.material.color.set(lit1 ? 0x3a2810 : 0xffa030);
      chatter = lit1 ? (Math.random() < 0.25 ? 1.5 + Math.random() * 5 : 0.05 + Math.random() * 0.12) : 0.04 + Math.random() * 0.08;
    }
  };
  return { group, clickables, update };
}

/** The back of the case, facing the back wall: fan, ports, cards, and cables down to the floor. */
export function buildTowerBack(o: TowerSpec) {
  const { w } = o;
  const group = new THREE.Group();
  const D = 0.07;
  const rnd = seeded(o.n * 77 + 3);
  const M = 250;
  const X = (x: number) => (x + w / 2) * M;
  const Y = (y: number) => (TALL - y) * M;
  const shape = round(new THREE.Shape(), -w / 2 + 0.006, 0.11, w / 2 - 0.006, TALL, 0.02) as THREE.Shape;
  const panel = new THREE.ExtrudeGeometry(shape, { depth: D - 0.006, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.004, bevelSegments: 1, curveSegments: 3 });
  uvByPlace(panel, w);
  const FAN: [number, number] = [0, 1.83];
  const tex = canvasTexture(Math.round(w * M), Math.round(TALL * M), (g, W, H) => {
    px(g, '#a9abb6', 0, 0, W, H);
    for (let i = 0; i < 220; i++) px(g, rnd() < 0.5 ? '#b3b5c0' : '#9ea0ac', rnd() * W, rnd() * H, 2 + rnd() * 9, 1);
    // the fan's grille
    g.fillStyle = '#17161d';
    g.beginPath();
    g.arc(X(FAN[0]), Y(FAN[1]), 37, 0, 7);
    g.fill();
    g.strokeStyle = '#8a8c98';
    g.lineWidth = 2;
    [10, 19, 28, 37].forEach((r) => {
      g.beginPath();
      g.arc(X(FAN[0]), Y(FAN[1]), r, 0, 7);
      g.stroke();
    });
    // expansion slots: blanks, two cards
    for (let i = 0; i < 5; i++) {
      const y = Y(0.98 - i * 0.066);
      px(g, '#6e707c', X(-w * 0.36), y, w * 0.72 * M, 11);
      px(g, i === 1 || i === 3 ? '#d8d9e2' : '#c2c4ce', X(-w * 0.36) + 1, y + 1, w * 0.72 * M - 2, 9);
      if (i === 1) [0, 1, 2].forEach((q) => px(g, ['#ff7a9a', '#7ad0ff', '#8aff9a'][q], X(-0.09) + q * 12, y + 3, 6, 5));
      if (i === 3) px(g, '#2c4fa0', X(-0.09), y + 2, 26, 6);
    }
    // the ports' plate
    px(g, '#8e909c', X(-w * 0.36), Y(0.6), w * 0.72 * M, 34);
    px(g, '#9b5fc8', X(-0.11), Y(0.565), 9, 9);
    px(g, '#3fbf7a', X(-0.05), Y(0.565), 9, 9);
    px(g, '#d05a90', X(0.02), Y(0.57), 30, 8);
    px(g, hex(o.color), 0, H - 34, W, 4);
    // the sticker that says you've broken the warranty
    px(g, '#f2eedd', X(w / 2 - 0.13), Y(1.6), 24, 13);
    g.fillStyle = '#c8302a';
    g.font = 'bold 6px monospace';
    g.textAlign = 'center';
    g.fillText('VOID', X(w / 2 - 0.13) + 12, Y(1.6) + 9);
  });
  group.add(new THREE.Mesh(panel, new THREE.MeshLambertMaterial({ map: tex })));
  const k = kit();
  k.box(w - 0.004, 0.085, D + 0.012, o.color, 0, 0.0775, (D + 0.012) / 2);
  [-1, 1].forEach((s) => k.add(new THREE.CylinderGeometry(0.03, 0.035, 0.036, 8), 0x1c1a22, s * (w / 2 - 0.06), 0.018, 0.05));
  // the fan's rim and hub, the power socket, screws
  k.add(new THREE.TorusGeometry(0.155, 0.009, 6, 24), 0x7c7e8a, FAN[0], FAN[1], D);
  k.add(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 14), 0x7c7e8a, FAN[0], FAN[1], D + 0.004, Math.PI / 2);
  [-1, 1].forEach((sx) => [-1, 1].forEach((sy) => k.add(new THREE.CylinderGeometry(0.008, 0.008, 0.008, 6), 0xd8d9e2, FAN[0] + sx * 0.14, FAN[1] + sy * 0.14, D + 0.002, Math.PI / 2)));
  k.box(0.1, 0.07, 0.016, 0x1c1a22, -w / 2 + 0.11, 0.31, D + 0.004);
  // plugs, and their cables sagging to a heap on the carpet
  const cable = (x: number, y: number, tx: number, color: number, r: number, plugW: number) => {
    k.box(plugW, 0.034, 0.045, color, x, y, D + 0.022);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, y, D + 0.04),
      new THREE.Vector3(x + (tx - x) * 0.1, y - 0.03, D + 0.1),
      new THREE.Vector3(x + (tx - x) * 0.5, y * 0.45, D + 0.1),
      new THREE.Vector3(tx, 0.03, D + 0.09),
      new THREE.Vector3(tx * 0.4, 0.014, D + 0.15),
      new THREE.Vector3(-tx * 0.6, 0.014, D + 0.08),
    ]);
    k.add(new THREE.TubeGeometry(curve, 18, r, 5), color);
  };
  cable(-w / 2 + 0.11, 0.31, -0.13, 0x24222c, 0.011, 0.07);
  cable(-0.1, 0.545, 0.06, 0xd6cfba, 0.007, 0.036);
  cable(0.08, 0.55, 0.15, 0x8f8a7c, 0.009, 0.1);
  group.add(k.done(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  return { group, depth: D };
}
