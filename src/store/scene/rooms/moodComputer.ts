import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { canvasTexture, px } from '../../engine/textures';
import { SEVENTIES_HEX as C } from '../moodArt';
import type { RoomKit } from './kit';
import { glossy, joinStill, solids } from './solid';

/**
 * The XL PC (Sam, 2026-12-23: "it feels like the weakest part of the room, even though it's the centerpiece"; from
 * the mockups, the cream cabinets with the rainbow stripes, two tape towers and not three). A 1970s computer far too
 * big for a living room: rounded cream cabinets with the room's three stripes running across all of them, two towers
 * of tape reels behind smoked glass, a tower of lamps, a curved amber tube in an orange surround, the mood knob, a
 * keyboard with keys like cushions, and a printer feeding fanfold paper onto the floor. No real makes or models.
 *
 * `pc` stands on the raised floor facing -z (the room), `desk` in front of it.
 */
export const PC_BLOCKS: Array<[x: number, z: number, hw: number, hd: number]> = [
  [0, 0, 2.86, 0.44],
  [2.42, -0.72, 0.34, 0.2],
];
export const DESK_BLOCK: [number, number] = [1.65, 0.48];
/** Where the paper comes out, up from the floor. */
export const PAPER_Y = 1.03;
const PRINTER_X = 2.42;
const STRIPES = [C.orange, C.mustard, C.avocado];
const KEYS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

export function* moodComputerSteps(kit: RoomKit, pc: THREE.Group, desk: THREE.Group, screenTex: THREE.Texture, dialFace: THREE.Texture) {
  const { L } = kit;
  const { add, round, box, cyl, group } = solids(pc);
  const cream = glossy(0xf0e2c6, { spec: 0x8a8070, glow: 0.1 });
  const dark = glossy(0x2a1a12, { spec: 0x4a3a30, shine: 30, glow: 0.15 });
  const brass = glossy(0xc89a58, { spec: 0xffe0a8, shine: 50, glow: 0.22 });
  const orange = glossy(C.orange, { spec: 0xffd0a0, glow: 0.18 });
  const stripes = STRIPES.map((c) => glossy(c, { spec: 0x6a5a48, shine: 30, glow: 0.2 }));
  const lit = new THREE.MeshBasicMaterial({ color: 0x9a5a1c, fog: false });
  const smoke = new THREE.MeshPhongMaterial({ color: 0x5a3018, specular: 0xffd0a0, shininess: 90, transparent: true, opacity: 0.14, depthWrite: false });
  const reelM = glossy(0xe8dcc4, { spec: 0xffffff, shine: 60, glow: 0.25 });
  const tapeM = glossy(0x4a2814, { spec: 0x6a4a30, shine: 60 });

  // ---- the cabinets: a dark plinth, eased edges, the stripes at one height across the lot, a seam and a pull below
  const stripe = (x: number, w: number, z: number) => stripes.forEach((m, i) => box(w - 0.012, 0.075, 0.012, m, x, 0.62 - i * 0.085, z));
  const cabinet = (x: number, w: number, h: number, vents: number[] = []) => {
    round(w, h, 0.76, 0.05, cream, x, h / 2 + 0.06, 0.04);
    box(w - 0.06, 0.08, 0.66, dark, x, 0.04, 0.05);
    stripe(x, w, -0.343);
    box(w - 0.1, 0.008, 0.006, dark, x, 0.36, -0.342);
    round(w * 0.42, 0.028, 0.04, 0.012, brass, x, 0.27, -0.36);
    // slots to let the heat out, down whichever sides show
    vents.forEach((s) => {
      for (let k = 0; k < 7; k++) box(0.008, 0.022, 0.42, dark, x + s * (w / 2 + 0.001), h - 0.35 - k * 0.055, 0.06);
    });
  };

  // ---- the lamps: round jewels, one draw call for all of them
  const lampAt: Array<[number, number, number]> = [];
  const jewels = (nx: number, ny: number, x: number, y: number, dx: number, dy: number, z: number) => {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) lampAt.push([x + (i - (nx - 1) / 2) * dx, y - j * dy, z]);
  };

  // ---- the tape towers
  const reels: THREE.Group[] = [];
  const reel = (x: number, y: number, wound: number) => {
    const R = 0.27;
    const g = group(x, y, -0.4);
    const spin = new THREE.Group();
    g.rotation.x = Math.PI / 2;
    g.add(spin);
    const s = solids(spin);
    s.cyl(R * wound, R * wound, 0.05, tapeM, 0, 0, 0);
    const shape = new THREE.Shape();
    shape.absarc(0, 0, R, 0, Math.PI * 2, false);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const hole = new THREE.Path();
      hole.absarc(0, 0, R * 0.84, a + 0.28, a + 1.8, false);
      hole.absarc(0, 0, R * 0.36, a + 1.7, a + 0.4, true);
      hole.closePath();
      shape.holes.push(hole);
    }
    const flange = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false, curveSegments: 20 });
    flange.rotateX(Math.PI / 2);
    s.add(flange, reelM, 0, -0.03, 0);
    s.cyl(R * 0.2, R * 0.2, 0.05, orange, 0, -0.035, 0);
    joinStill(spin);
    reels.push(spin);
  };
  for (const [i, x] of [-1.445, -2.32].entries()) {
    yield;
    cabinet(x, 0.86, 2.5, i ? [-1] : []);
    round(0.72, 1.56, 0.05, 0.03, dark, x, 1.57, -0.34);
    box(0.64, 1.26, 0.01, lit, x, 1.47, -0.368);
    reel(x, 1.79, i ? 0.62 : 0.84);
    reel(x, 1.16, i ? 0.84 : 0.62);
    // the tape itself, down one side from reel to reel past the heads
    box(0.008, 0.62, 0.02, tapeM, x - 0.26, 1.47, -0.4);
    round(0.12, 0.09, 0.05, 0.012, brass, x - 0.25, 1.47, -0.4);
    box(0.66, 1.28, 0.008, smoke, x, 1.47, -0.455);
    jewels(5, 1, x, 2.24, 0.115, 0.1, -0.368);
  }

  yield;
  // ---- the lamp tower and the printer, on the other side
  cabinet(1.445, 0.86, 2.5, [1]);
  round(0.72, 1.56, 0.05, 0.03, dark, 1.445, 1.57, -0.34);
  jewels(5, 12, 1.445, 2.22, 0.12, 0.118, -0.368);
  cabinet(PRINTER_X, 0.96, 1.12, [1]);
  round(0.8, 0.14, 0.1, 0.03, dark, PRINTER_X, PAPER_Y, -0.35);
  [-1, 1].forEach((s) => cyl(0.045, 0.045, 0.05, brass, PRINTER_X + s * 0.43, PAPER_Y, -0.36, undefined, 'x'));
  const paperTex = canvasTexture(32, 64, (g) => {
    for (let y = 0; y < 64; y += 8) px(g, y % 16 ? '#ffffff' : '#d8ecd8', 0, y, 32, 8);
    for (let y = 2; y < 64; y += 6) [2, 28].forEach((x) => px(g, '#9aa0a8', x, y, 2, 2));
  });
  paperTex.wrapT = THREE.RepeatWrapping;
  paperTex.repeat.set(1, 4);
  const paper = add(new THREE.PlaneGeometry(0.6, 1), L(0xffffff, { map: paperTex, side: THREE.DoubleSide, emissive: 0x3a3630 }), PRINTER_X, 0, -0.425);
  // what it's printed so far, folded up on the floor
  const [white, green] = [L(0xf4f1e8), L(0xd8ecd8)];
  for (let k = 0; k < 9; k++) box(0.62, 0.024, 0.36, k % 3 === 2 ? green : white, PRINTER_X + (k % 2 ? 0.02 : -0.02), 0.012 + k * 0.024, -0.72);

  yield;
  // ---- the console in the middle, a little proud of the rest: the panel, and the tube standing on it
  round(2.02, 1.3, 0.86, 0.05, cream, 0, 0.71, 0);
  box(1.96, 0.08, 0.74, dark, 0, 0.04, 0.02);
  stripe(0, 2.02, -0.433);
  round(1.2, 0.52, 0.04, 0.02, dark, -0.33, 1.0, -0.43);
  jewels(9, 3, -0.33, 1.17, 0.125, 0.11, -0.453);
  const toggles = solids(pc);
  for (let k = 0; k < 9; k++) {
    toggles.cyl(0.026, 0.026, 0.03, brass, -0.83 + k * 0.125, 0.81, -0.455, undefined, 'z');
    const t = add(new THREE.CapsuleGeometry(0.014, 0.06, 4, 8), k % 4 === 1 ? orange : cream, -0.83 + k * 0.125, 0.81 + (k % 2 ? 0.025 : -0.025), -0.49);
    t.rotation.x = (k % 2 ? -1 : 1) * 0.7;
  }
  // the mood knob, on its dial of moods
  const [dx, dy, dz] = [0.64, 1.0, -0.436];
  add(new THREE.CircleGeometry(0.29, 40), new THREE.MeshBasicMaterial({ map: dialFace }), dx, dy, dz).rotation.y = Math.PI;
  add(new THREE.TorusGeometry(0.295, 0.018, 8, 44), brass, dx, dy, dz);
  const dial = group(dx, dy, dz - 0.01);
  cyl(0.16, 0.13, 0.1, orange, 0, 0, -0.04, dial, 'z');
  cyl(0.1, 0.1, 0.02, brass, 0, 0, -0.095, dial, 'z');
  box(0.022, 0.09, 0.02, dark, 0, 0.06, -0.105, dial);

  // ---- the tube: a deep cream shell, an orange surround, and glass that bulges
  round(1.94, 1.36, 0.8, 0.14, cream, 0, 2.05, 0.06, undefined, 5);
  round(1.72, 1.14, 0.12, 0.1, orange, 0, 2.05, -0.32, undefined, 5);
  round(1.62, 1.04, 0.12, 0.09, dark, 0, 2.05, -0.33, undefined, 5);
  const [gw, gh] = [1.46, 0.9];
  const glass = new THREE.PlaneGeometry(gw, gh, 24, 18);
  const gp = glass.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const [u, v] = [gp.getX(i) / (gw / 2), gp.getY(i) / (gh / 2)];
    gp.setZ(i, 0.09 * (1 - u * u * 0.6 - v * v * 0.4));
  }
  const tube = new THREE.ShaderMaterial({
    uniforms: { map: { value: screenTex } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // the text, a glow off the middle of the tube, scan lines, dark corners, and a lamp caught in the glass
    fragmentShader: `uniform sampler2D map; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        vec2 uv = p * (1.0 + 0.05 * dot(p, p)) * 0.53 + 0.5;
        vec3 c = vec3(0.03, 0.010, 0.002);
        if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) c = texture2D(map, uv).rgb;
        c += vec3(0.13, 0.05, 0.008) * (1.0 - 0.75 * dot(p, p));
        c *= 0.86 + 0.14 * step(0.5, fract(vUv.y * 70.0));
        c *= 1.0 - 0.5 * smoothstep(0.7, 1.5, dot(p, p));
        float shine = smoothstep(0.05, 0.0, abs(p.y - 0.86 + 0.10 * p.x * p.x)) * smoothstep(0.75, 0.2, abs(p.x + 0.1));
        gl_FragColor = vec4(c + shine * vec3(0.16, 0.10, 0.05), 1.0);
      }`,
  });
  const screen = add(glass, tube, 0, 2.05, -0.36);
  screen.rotation.y = Math.PI;
  round(0.2, 0.045, 0.02, 0.01, brass, -0.62, 1.49, -0.385);
  const power = add(new THREE.SphereGeometry(0.02, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb040, fog: false }), 0.68, 1.49, -0.392);

  // ---- the lamps go in: off, amber and orange
  const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.036, 10, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), lampAt.length);
  const m4 = new THREE.Matrix4();
  const flat = new THREE.Vector3(1, 1, 0.5);
  lampAt.forEach(([x, y, z], i) => lamps.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), flat)));
  pc.add(lamps);
  const lampCols = [0xff7a3a, 0xffd27a, 0x4a2a14].map((h) => new THREE.Color(h));
  let step = -1;
  let wasRun = false;
  /** Each lamp's on for a couple of steps in seven, on its own turn, so the panel's always part lit and none of it strobes. */
  const light = (t: number, run: boolean) => {
    const s = Math.floor(t * (run ? 2.4 : 0.7));
    if (s === step && run === wasRun) return;
    step = s;
    wasRun = run;
    lampAt.forEach((_, i) => lamps.setColorAt(i, lampCols[(i * 5 + (i % 11) * 3 + s * 3) % 7 < (run ? 3 : 2) ? i % 3 && 1 : 2]));
    if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
  };
  light(0, false);
  joinStill(pc, [...reels.map((r) => r.parent!), dial, paper, screen, lamps, power]);

  // ---- the keyboard, on its desk: walnut top, cream legs, an orange case with the keys sunk in it
  const dk = solids(desk);
  const woodTex = canvasTexture(128, 64, (g, w, h) => {
    px(g, '#7a4826', 0, 0, w, h);
    for (let y = 0; y < h; y++) {
      const v = Math.sin(y * 0.9) + Math.sin(y * 0.37 + 2);
      g.fillStyle = v > 0.9 ? '#8a5630' : v < -0.9 ? '#663a1c' : v > 0.2 ? '#80502a' : '#744322';
      for (let x = 0; x < w; x += 8) g.fillRect(x, y + Math.round(Math.sin((x + y * 3) * 0.05) * 1.5), 8, 1);
    }
  });
  const wood = glossy(0xffffff, { map: woodTex, spec: 0x4a3420, shine: 30 });
  wood.emissive.setHex(0x24130a);
  dk.round(3.3, 0.08, 0.96, 0.035, wood, 0, 0.6, 0);
  [-1, 1].forEach((s) => dk.round(0.5, 0.56, 0.8, 0.04, cream, s * 1.36, 0.28, 0));
  dk.round(2.6, 0.12, 0.98, 0.05, orange, 0, 0.7, 0).rotation.x = -0.1;
  const board = dk.group(0, 0.75, 0);
  board.rotation.x = -0.1;
  const S = 0.188;
  const bd = solids(board);
  const letters = canvasTexture(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#3a2214';
    g.font = 'bold 40px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    KEYS.join('').split('').forEach((ch, i) => g.fillText(ch, (i % 6) * 42 + 21, Math.floor(i / 6) * 42 + 22));
  });
  const letterM = new THREE.MeshBasicMaterial({ map: letters, transparent: true, polygonOffset: true, polygonOffsetFactor: -1 });
  const ends = [glossy(C.mustard, { spec: 0x8a8070, glow: 0.15 }), glossy(C.avocado, { spec: 0x8a8070, glow: 0.15 })];
  const cap = (w: number) => new RoundedBoxGeometry(w - 0.025, 0.1, S - 0.03, 3, 0.03);
  const EDGE = 5.7 * S;
  let n = 0;
  let returnKey!: THREE.Mesh;
  KEYS.forEach((row, r) => {
    const z = (1.5 - r) * S;
    const x0 = 4.7 * S - r * 0.32 * S;
    row.split('').forEach((_, i) => {
      bd.add(cap(S), cream, x0 - i * S, 0.05, z);
      const q = new THREE.PlaneGeometry(S * 0.74, S * 0.74);
      const uv = q.attributes.uv;
      const [cu, cv] = [(n % 6) * 42, Math.floor(n / 6) * 42];
      for (let k = 0; k < 4; k++) uv.setXY(k, (cu + uv.getX(k) * 42) / 256, 1 - (cv + (1 - uv.getY(k)) * 42) / 256);
      q.rotateX(-Math.PI / 2);
      q.rotateY(Math.PI);
      bd.add(q, letterM, x0 - i * S, 0.104, z);
      n++;
    });
    // the wide keys at either end; the big orange one on the third row is RETURN
    const left = x0 + S * 0.5;
    if (EDGE - left > 0.05) bd.add(cap(EDGE - left), ends[r % 2], (left + EDGE) / 2, 0.05, z);
    const right = x0 - row.length * S + S * 0.5;
    if (r === 2) returnKey = bd.add(new RoundedBoxGeometry(right + EDGE - 0.02, 0.14, S - 0.03, 3, 0.035), orange, (right - EDGE) / 2, 0.07, z);
    else bd.add(cap(right + EDGE), ends[(r + 1) % 2], (right - EDGE) / 2, 0.05, z);
  });
  bd.add(cap(S * 5), cream, 0.2 * S, 0.05, -2.5 * S);
  joinStill(desk, [returnKey]);

  return {
    dial,
    returnKey,
    paper,
    tick: (d: number, t: number, run: boolean, everRun: boolean) => {
      // the reels spin while it runs (back and forth, as tape does); after the first time they never quite stop
      const way = Math.sin(t * 0.9) > -0.3 ? 1 : -1;
      reels.forEach((r, i) => (r.rotation.y += d * (run ? (i % 2 ? 4.5 : 3.6) * way : everRun ? 0.3 : 0)));
      light(t, run);
    },
  };
}
