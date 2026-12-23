import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';
import { sfx } from '../engine/sfx';
import { playClip } from '../engine/placeSound';
import { HI_RES_LAYER } from '../engine/pixelRenderer';
import { loadProp } from '../engine/props';
import type { StoreItem } from '../data/inventory';
import type { Toy } from './backlogToys';

/** 66 -> LXVI; 0 -> NONE (there's no Roman zero). */
const roman = (n: number) => {
  if (n <= 0) return 'NONE';
  const map: Array<[number, string]> = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  let r = Math.floor(n);
  for (const [v, t] of map) while (r >= v) { out += t; r -= v; }
  return out;
};

/**
 * The middle of the Rotunda (v2): an ocean overhead and the night sky underfoot.
 * - The dome is a pebble mosaic of moving water: a sun at the crown, ripples of light, and patches of blue
 *   that drift on slow currents while the whole dome cycles through shallows, open sea and lagoon.
 * - The floor has a round hole cut in it, and under the floor is open space: stars all the way down.
 * - Over the hole floats an orrery made of the library: one brass ring per year room (oldest at the core),
 *   one orb per game. Played games glow in their genre's color (bigger = more hours), sealed ones are pale glass.
 * - Three jellyfish swim under the dome: your three most-played games, colored by genre, sized by hours.
 *   Click one and it tells you which game it is.
 */

// ---------------------------------------------------------------------------------------------------------
// The dome: one pebble map, baked once, colored live on the GPU
// ---------------------------------------------------------------------------------------------------------

/** sRGB colors, 0..1: shallows, open sea, lagoon (five blues each). */
const MOODS = [
  [0xbff7f0, 0x7fe8e0, 0x4fd1d9, 0x2fb5c9, 0x7fd8ff],
  [0xa9d8ff, 0x6fb6f2, 0x4f8fe6, 0x3d6fd0, 0x7a8cf0],
  [0xc9fff0, 0xa3f7bf, 0x5fd6b8, 0x2fb5a8, 0x4fc1e9],
];

const domeVS = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// Cell sites are stored in "sketch space" (a 768 px disc) so the currents and ripples keep the scale they
// were designed at, whatever the bake resolution.
const domeFS = /* glsl */ `
uniform sampler2D uIds;
uniform sampler2D uCells;
uniform float uT;
uniform float uCols;
uniform float uRows;
uniform vec3 uPal[15];
varying vec2 vUv;
void main() {
  vec4 idt = texture2D(uIds, vUv);
  vec3 col;
  if (idt.b > 0.5) {
    col = vec3(24.0, 38.0, 62.0) / 255.0;
  } else {
    float id = floor(idt.r * 255.0 + 0.5) + floor(idt.g * 255.0 + 0.5) * 256.0;
    vec2 cuv = vec2((mod(id, uCols) + 0.5) / uCols, (floor(id / uCols) + 0.5) / uRows);
    vec4 cd = texture2D(uCells, cuv);
    float x = cd.r * 768.0;
    float y = cd.g * 768.0;
    float j = cd.b;
    vec2 d = vec2(x - 384.0, y - 384.0);
    float rho = length(d) / 380.0;
    float th = atan(d.y, d.x + 0.0001);
    float t = uT;
    float cyc = mod(t / 38.0, 3.0);
    int mA = int(floor(cyc));
    int mB = int(mod(float(mA + 1), 3.0));
    float mk = fract(cyc);
    mk = mk * mk * (3.0 - 2.0 * mk);
    float q = sin(x * 0.009 + t * 0.05 + sin(y * 0.011 - t * 0.04) * 1.8) + sin(y * 0.008 - t * 0.035 + sin(x * 0.012 + t * 0.03) * 1.6);
    float f = clamp((q + 2.0) + (j - 0.5) * 0.5, 0.0, 3.999);
    int k0 = int(floor(f));
    int k1 = min(4, k0 + 1);
    float fr = f - float(k0);
    vec3 a = mix(uPal[mA * 5 + k0], uPal[mA * 5 + k1], fr);
    vec3 b = mix(uPal[mB * 5 + k0], uPal[mB * 5 + k1], fr);
    col = mix(a, b, mk);
    col = mix(col, col * vec3(0.72, 0.78, 0.9), pow(rho, 1.6) * 0.6);
    float ray = pow(0.5 + 0.5 * cos(th * 9.0 + t * 0.03 + sin(t * 0.06) * 0.4), 10.0) * (1.0 - rho) * 0.35;
    float u = sin(x * 0.05 + t * 0.22 + sin(y * 0.04 + t * 0.15) * 2.2) + sin(y * 0.055 - t * 0.18 + sin(x * 0.035 - t * 0.1) * 2.0);
    float caus = pow(max(0.0, 1.0 - abs(u) * 1.6), 3.0) * (0.7 - 0.45 * rho);
    col = mix(col, vec3(1.0), min(1.0, ray + caus));
    if (rho < 0.16) col = mix(col, vec3(1.0, 0.984, 0.91), pow(1.0 - rho / 0.16, 1.3) * (0.9 + 0.1 * sin(t * 0.5 + j * 6.0)));
    col *= 0.94 + 0.12 * j;
  }
  gl_FragColor = vec4(pow(col, vec3(2.2)), 1.0);
}`;

export interface OceanDome {
  mesh: THREE.Mesh;
  update(t: number): void;
  dispose(): void;
}

/** A hemisphere (radius r, pole up, open at the bottom) tiled with moving-water pebbles. */
export function buildOceanDome(radius: number, seed = 11): OceanDome {
  const TS = 512;
  const C = TS / 2;
  const R = C - 3;
  const k = TS / 768;
  let sd = seed;
  const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  // pebble centers in loose rings, a little smaller and busier toward the foot of the dome
  const sites: Array<[number, number]> = [[C, C]];
  for (let rr = 12 * k; rr < R + 8 * k; ) {
    const rho = rr / R;
    const step = ((rho > 0.8 ? 9.5 : 11) + 7.5 * rho * rnd() + 2.5 * rnd()) * k;
    const n = Math.max(5, Math.floor((2 * Math.PI * rr) / step));
    const off = rnd() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.35 * (step / rr);
      const r = rr + (rnd() - 0.5) * step * 0.55;
      sites.push([C + Math.cos(a) * r, C + Math.sin(a) * r]);
    }
    rr += step * 0.92;
  }
  const NS = sites.length;
  // nearest pebble per texel (a bucket grid keeps it quick), and grout where two pebbles nearly tie
  const BK = 16;
  const GB = Math.ceil(TS / BK);
  const buckets: number[][] = Array.from({ length: GB * GB }, () => []);
  sites.forEach(([x, y], i) => {
    const bx = Math.floor(x / BK);
    const by = Math.floor(y / BK);
    if (bx >= 0 && by >= 0 && bx < GB && by < GB) buckets[by * GB + bx].push(i);
  });
  const ids = new Uint8Array(TS * TS * 4);
  const grout = 1.6;
  for (let py = 0; py < TS; py++) {
    for (let pxx = 0; pxx < TS; pxx++) {
      const o = (py * TS + pxx) * 4;
      ids[o + 3] = 255;
      const dx = pxx - C;
      const dy = py - C;
      if (dx * dx + dy * dy > R * R) {
        ids[o + 2] = 255;
        continue;
      }
      const bx = Math.floor(pxx / BK);
      const by = Math.floor(py / BK);
      let d1 = 1e9;
      let d2 = 1e9;
      let b1 = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const X = bx + ox;
          const Y = by + oy;
          if (X < 0 || Y < 0 || X >= GB || Y >= GB) continue;
          for (const i of buckets[Y * GB + X]) {
            const ex = sites[i][0] - pxx;
            const ey = sites[i][1] - py;
            const d = ex * ex + ey * ey;
            if (d < d1) {
              d2 = d1;
              d1 = d;
              b1 = i;
            } else if (d < d2) d2 = d;
          }
        }
      }
      if (Math.sqrt(d2) - Math.sqrt(d1) < grout) {
        ids[o + 2] = 255;
        continue;
      }
      ids[o] = b1 & 255;
      ids[o + 1] = b1 >> 8;
    }
  }
  const idTex = new THREE.DataTexture(ids, TS, TS, THREE.RGBAFormat, THREE.UnsignedByteType);
  idTex.magFilter = idTex.minFilter = THREE.NearestFilter;
  idTex.needsUpdate = true;
  const COLS = 128;
  const ROWS = Math.ceil(NS / COLS);
  const cells = new Uint8Array(COLS * ROWS * 4);
  sites.forEach(([x, y], i) => {
    cells[i * 4] = Math.round((x / TS) * 255);
    cells[i * 4 + 1] = Math.round((y / TS) * 255);
    cells[i * 4 + 2] = Math.floor(rnd() * 255);
    cells[i * 4 + 3] = 255;
  });
  const cellTex = new THREE.DataTexture(cells, COLS, ROWS, THREE.RGBAFormat, THREE.UnsignedByteType);
  cellTex.magFilter = cellTex.minFilter = THREE.NearestFilter;
  cellTex.needsUpdate = true;

  const pal = MOODS.flat().map((h) => new THREE.Vector3(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255));
  const uniforms = {
    uIds: { value: idTex },
    uCells: { value: cellTex },
    uT: { value: 0 },
    uCols: { value: COLS },
    uRows: { value: ROWS },
    uPal: { value: pal },
  };
  const geo = new THREE.SphereGeometry(radius, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2);
  // map the dome onto the disc from the top: distance from the crown -> distance from the disc's center
  const P = geo.getAttribute('position') as THREE.BufferAttribute;
  const UV = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i);
    const y = P.getY(i);
    const z = P.getZ(i);
    const pol = Math.acos(THREE.MathUtils.clamp(y / radius, -1, 1));
    const rho = (pol / (Math.PI / 2)) * (R / C);
    const ph = Math.atan2(z, x);
    UV.setXY(i, 0.5 + 0.5 * rho * Math.cos(ph), 0.5 + 0.5 * rho * Math.sin(ph));
  }
  UV.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: domeVS, fragmentShader: domeFS, side: THREE.BackSide });
  const mesh = new THREE.Mesh(geo, mat);
  return {
    mesh,
    update(t) {
      uniforms.uT.value = t;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      idTex.dispose();
      cellTex.dispose();
    },
  };
}

// ---------------------------------------------------------------------------------------------------------
// The sky below, the cut in the floor, the rail, the orrery and the jellyfish
// ---------------------------------------------------------------------------------------------------------

export interface RotundaCenterOptions {
  /** Every counted game (they all go in orbit). */
  items: StoreItem[];
  /** The year rooms' buckets, newest first (one ring each). */
  buckets: Array<{ label: string; items: StoreItem[] }>;
  /** A game's genre color (the aisle color). */
  colorOf(item: StoreItem): number;
  pitR: number;
  railR: number;
  gold: THREE.Material;
  /** Where the dome's sphere is centered (height) and its radius: the jellyfish stay inside it. */
  domeY: number;
  domeR: number;
  /** How far out from the middle the jellyfish may swim. */
  swimR: number;
  reduce?: boolean;
}

export interface RotundaCenter {
  group: THREE.Group;
  toys: Toy[];
  update(dt: number, t: number): void;
  /** Down the hatch: the planetarium under the floor is shown and the endless sky hidden (and back). */
  setBelow(below: boolean): void;
  isBelow(): boolean;
  /** Set by the stage: the hatch (down) or the stairs' foot (up) was used. */
  onStairs?: (down: boolean) => void;
  /** Where you arrive (Rotunda-local x, z; yaw; floor height). */
  stairsTo(down: boolean): { x: number; z: number; yaw: number; floor: number };
  /** Walls for the planetarium (when below), or the open hatch (when above). Rotunda-local. */
  blocked(x: number, z: number, r: number): boolean;
  dispose(): void;
}

const starVS = /* glsl */ `
attribute float aSize;
attribute float aPh;
attribute vec3 aCol;
uniform float uT;
varying vec3 vC;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.6 + 0.4 * sin(uT * (0.6 + fract(aPh * 7.3) * 1.4) + aPh * 6.28);
  vA = tw;
  vC = aCol;
  gl_PointSize = clamp(aSize * tw * (34.0 / max(1.0, -mv.z)), 1.0, 5.0);
}`;
const starFS = /* glsl */ `
varying vec3 vC;
varying float vA;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float core = smoothstep(0.5, 0.1, length(d));
  gl_FragColor = vec4(vC * (0.7 + core), core * vA);
}`;

// the jellyfish bell: a lathe with a flared, scalloped margin; contraction pulls the rim in more than the crown
const BELL_PROFILE: Array<[number, number]> = [
  [0, 0.66],
  [0.22, 0.65],
  [0.42, 0.6],
  [0.6, 0.5],
  [0.75, 0.37],
  [0.87, 0.22],
  [0.95, 0.08],
  [1.0, -0.03],
  [1.02, -0.09],
  [0.97, -0.12],
];
const rimOf = (y: number) => {
  const r = THREE.MathUtils.clamp(1 - (y + 0.12) / 0.78, 0, 1);
  return r * r;
};
const bellVS = /* glsl */ `
uniform float uC;
uniform float uT;
varying vec3 vN;
varying vec3 vV;
varying float vRim;
varying float vAng;
void main() {
  vec3 p = position;
  float r = clamp(1.0 - (p.y + 0.12) / 0.78, 0.0, 1.0);
  r *= r;
  float ang = atan(p.z, p.x + 0.0001);
  float lap = 1.0 + 0.045 * sin(ang * 16.0) * smoothstep(0.55, 1.0, r);
  float wave = 0.03 * sin(ang * 3.0 + uT * 0.7) * r;
  float k = (1.0 - uC * 0.3 * r + wave) * lap;
  p.xz *= k;
  p.y += -uC * 0.14 * r + uC * 0.06 * (1.0 - r) + 0.04 * sin(ang * 16.0) * smoothstep(0.8, 1.0, r) * r;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vV = -mv.xyz;
  vN = normalize(normalMatrix * normal);
  vRim = r;
  vAng = ang;
  gl_Position = projectionMatrix * mv;
}`;
const bellFS = /* glsl */ `
uniform vec3 uCol;
uniform float uGlow;
varying vec3 vN;
varying vec3 vV;
varying float vRim;
varying float vAng;
void main() {
  float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
  float canal = smoothstep(0.93, 1.0, abs(cos(vAng * 4.0))) * (0.25 + 0.5 * vRim);
  float margin = smoothstep(0.82, 0.98, vRim);
  vec3 base = mix(vec3(1.0, 0.97, 0.95), uCol, 0.45);
  vec3 col = base * (0.4 + fr * 0.9 + canal * 0.6 + margin * 0.5) + uCol * uGlow * 0.35;
  float a = 0.1 + fr * 0.55 + canal * 0.35 + margin * 0.35;
  gl_FragColor = vec4(pow(col, vec3(2.2)), clamp(a, 0.0, 0.85));
}`;

type Strand = {
  kind: 'tentacle' | 'ribbon';
  anchor: THREE.Vector3;
  segs: number;
  segLen: number;
  pos: Float32Array;
  prev: Float32Array;
  geo: THREE.BufferGeometry;
  ph: number;
  ang: number;
  init: boolean;
};
type Jelly = {
  item: StoreItem;
  col: THREE.Color;
  s: number;
  root: THREE.Group;
  uni: { uC: { value: number }; uT: { value: number }; uCol: { value: THREE.Vector3 }; uGlow: { value: number } };
  inner: THREE.Group;
  strands: Strand[];
  bubble: THREE.Sprite;
  show: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  heading: number;
  period: number;
  phase: number;
  q: THREE.Quaternion;
};

export function buildRotundaCenter(o: RotundaCenterOptions): RotundaCenter {
  const group = new THREE.Group();
  const toys: Toy[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const keep = <T extends THREE.BufferGeometry>(g: T) => (geos.push(g), g);
  const keepM = <T extends THREE.Material>(m: T) => (mats.push(m), m);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(keep(geo), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  const sealedN = o.items.filter((i) => !i.played).length;

  // ---- the sky below: a dark bowl under the floor, stars in layers (the near ones shift as you walk), a
  // band of dense stars, soft clouds of color, and now and then a shooting star
  // everything that makes the endless sky under the floor (hidden while you're down in the planetarium)
  const sky = new THREE.Group();
  group.add(sky);
  const bowl = add(
    new THREE.SphereGeometry(95, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    keepM(new THREE.MeshBasicMaterial({ color: 0x05060f, side: THREE.BackSide, fog: false })),
    0,
    -0.4,
    0,
  );
  bowl.renderOrder = -2;
  const starUni = { uT: { value: 0 } };
  const starMat = keepM(
    new THREE.ShaderMaterial({ uniforms: starUni, vertexShader: starVS, fragmentShader: starFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  const skies: Array<{ obj: THREE.Object3D; spin: number }> = [];
  let ss = 4242;
  const srnd = () => (ss = (ss * 16807) % 2147483647) / 2147483647;
  const TINTS = [0xffffff, 0xffeed0, 0xcfe0ff, 0xdcd0ff, 0xc0ffef].map((h) => new THREE.Color(h));
  const bandN = new THREE.Vector3(0.3, 0.25, 1).normalize();
  const shell = (n: number, r0: number, r1: number, size: number, band: boolean, spin: number) => {
    const pos = new Float32Array(n * 3);
    const sz = new Float32Array(n);
    const ph = new Float32Array(n);
    const col = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    let k = 0;
    let guard = 0;
    while (k < n && guard++ < n * 60) {
      v.set(srnd() * 2 - 1, srnd() * 2 - 1, srnd() * 2 - 1);
      const l = v.lengthSq();
      if (l > 1 || l < 0.01) continue;
      v.normalize();
      if (band && Math.abs(v.dot(bandN)) > 0.18 * srnd() + 0.04) continue;
      v.multiplyScalar(r0 + srnd() * (r1 - r0));
      if (v.y > -0.8) continue;
      pos.set([v.x, v.y, v.z], k * 3);
      sz[k] = size * (0.5 + Math.pow(srnd(), 4) * 2.4);
      ph[k] = srnd();
      const c = TINTS[Math.floor(srnd() * TINTS.length)];
      col.set([c.r, c.g, c.b], k * 3);
      k++;
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, k * 3), 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(sz.subarray(0, k), 1));
    g.setAttribute('aPh', new THREE.BufferAttribute(ph.subarray(0, k), 1));
    g.setAttribute('aCol', new THREE.BufferAttribute(col.subarray(0, k * 3), 3));
    const pts = new THREE.Points(g, starMat);
    pts.frustumCulled = false;
    sky.add(pts);
    skies.push({ obj: pts, spin });
  };
  bowl.removeFromParent();
  sky.add(bowl);
  shell(160, 7, 14, 1.0, false, 0.012);
  shell(1100, 16, 30, 1.5, false, 0.009);
  shell(2000, 38, 66, 2.0, false, 0.006);
  shell(3600, 60, 88, 1.5, true, 0.004);
  const nebula = new THREE.Group();
  sky.add(nebula);
  skies.push({ obj: nebula, spin: 0.003 });
  (
    [
      ['rgba(239,93,255,0.35)', 'rgba(120,60,200,0.12)', [-16, -38, 8], 40],
      ['rgba(79,209,217,0.3)', 'rgba(40,90,160,0.1)', [18, -46, -10], 46],
      ['rgba(255,107,139,0.22)', 'rgba(120,40,90,0.08)', [4, -60, 18], 54],
      ['rgba(127,216,255,0.25)', 'rgba(60,60,160,0.08)', [-6, -30, -18], 30],
      ['rgba(255,216,102,0.12)', 'rgba(120,90,40,0.04)', [24, -26, 14], 28],
    ] as Array<[string, string, [number, number, number], number]>
  ).forEach(([a, b, p, s]) => {
    const t = new THREE.CanvasTexture(
      (() => {
        const c = document.createElement('canvas');
        c.width = c.height = 128;
        const g = c.getContext('2d')!;
        const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        gr.addColorStop(0, a);
        gr.addColorStop(0.45, b);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 128, 128);
        return c;
      })(),
    );
    t.colorSpace = THREE.SRGBColorSpace;
    texs.push(t);
    const sp = new THREE.Sprite(keepM(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
    sp.position.set(...p);
    sp.scale.set(s, s, 1);
    nebula.add(sp);
  });
  const shootMat = keepM(new THREE.MeshBasicMaterial({ color: 0xfff6e0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  const shooting = add(new THREE.CylinderGeometry(0, 0.07, 4, 5), shootMat);
  shooting.removeFromParent();
  sky.add(shooting);
  const shoot = { t0: -99, next: 6, from: new THREE.Vector3(), dir: new THREE.Vector3() };
  const UP = new THREE.Vector3(0, 1, 0);

  // ---- the cut in the floor: a thin marble edge, a brass inlay, a faint glow underneath; then the rail
  const edge = add(new THREE.CylinderGeometry(o.pitR, o.pitR, 0.24, 72, 1, true), keepM(new THREE.MeshLambertMaterial({ color: 0xdcd3c2, side: THREE.BackSide })), 0, -0.12, 0);
  void edge;
  const inlay = add(new THREE.RingGeometry(o.pitR, o.pitR + 0.14, 72), o.gold, 0, 0.012, 0);
  inlay.rotation.x = -Math.PI / 2;
  const glowRing = add(
    new THREE.TorusGeometry(o.pitR, 0.06, 4, 72),
    keepM(new THREE.MeshBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })),
    0,
    -0.26,
    0,
  );
  glowRing.rotation.x = Math.PI / 2;
  [
    [1.05, 0.055],
    [0.55, 0.03],
  ].forEach(([y, th]) => {
    const r = add(new THREE.TorusGeometry(o.railR, th, 6, 96), o.gold, 0, y, 0);
    r.rotation.x = Math.PI / 2;
  });
  const postGeo = keep(new THREE.CylinderGeometry(0.035, 0.035, 1.05, 5));
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const p = new THREE.Mesh(postGeo, o.gold);
    p.position.set(Math.cos(a) * o.railR, 0.525, Math.sin(a) * o.railR);
    group.add(p);
  }
  // the count, inlaid round the floor just outside the rail (where you stand and look down)
  {
    const r0 = o.railR + 0.2;
    const r1 = o.railR + 0.62;
    const SEG = 128;
    const g = new THREE.BufferGeometry();
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      // text reads clockwise from above, facing out
      pos.push(Math.cos(a) * r1, 0.008, -Math.sin(a) * r1, Math.cos(a) * r0, 0.008, -Math.sin(a) * r0);
      // letters stand up as you look in toward the middle (their tops point inwards)
      uv.push(i / SEG, 0, i / SEG, 1);
      if (i < SEG) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const tex = canvasTexture(2048, 48, (c, w, h) => {
      px(c, '#2c2433', 0, 0, w, h);
      px(c, '#d9a73e', 0, 0, w, 3);
      px(c, '#d9a73e', 0, h - 3, w, 3);
      c.fillStyle = '#ffd866';
      c.font = 'bold 26px monospace';
      c.textAlign = 'center';
      // the counts in Roman numerals (Sam), like the numerals round the Rotunda
      const line = `${roman(o.items.length)} GAMES IN ORBIT · ${roman(sealedN)} STILL SEALED ·`;
      // as many times round as fits, evenly spaced
      const n = Math.max(1, Math.floor(w / (c.measureText(line).width + 60)));
      for (let i = 0; i < n; i++) c.fillText(line, ((i + 0.5) / n) * w, 33);
    });
    texs.push(tex);
    const band = new THREE.Mesh(keep(g), keepM(new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide })));
    group.add(band);
  }

  // ---- the orrery: a sun, an axis, one tilted brass ring per year room, one orb per game
  const orrery = new THREE.Group();
  const OY = 1.6;
  orrery.position.y = OY;
  group.add(orrery);
  const sunMat = keepM(new THREE.MeshBasicMaterial({ color: 0xffe7a0, fog: false }));
  orrery.add(new THREE.Mesh(keep(new THREE.IcosahedronGeometry(0.55, 1)), sunMat));
  const corona = new THREE.Mesh(keep(new THREE.SphereGeometry(0.85, 16, 12)), keepM(new THREE.MeshBasicMaterial({ color: 0xffb84a, transparent: true, opacity: 0.2, depthWrite: false, fog: false })));
  orrery.add(corona);
  const axis = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.035, 0.035, 9, 6)), o.gold);
  orrery.add(axis);
  [1, -1].forEach((s) => {
    const kb = new THREE.Mesh(keep(new THREE.SphereGeometry(0.13, 8, 6)), o.gold);
    kb.position.y = 4.5 * s;
    orrery.add(kb);
  });
  const sunLight = new THREE.PointLight(0xffe7a0, 4, 6, 1.5);
  orrery.add(sunLight);
  // which ring a game sits on: its year's room, or the nearest one (years with nothing sealed have no room)
  const ranges = o.buckets.map((b) => {
    const ys = b.items.map((i) => Number(i.releaseDate?.slice(0, 4))).filter((y) => y > 0);
    return ys.length ? [Math.min(...ys), Math.max(...ys)] : [0, 0];
  });
  const NB = Math.max(1, o.buckets.length);
  const ringItems: StoreItem[][] = Array.from({ length: NB }, () => []);
  o.items.forEach((item) => {
    const y = Number(item.releaseDate?.slice(0, 4));
    let best = NB - 1; // undated: with the oldest
    if (y > 0) {
      let bd = Infinity;
      ranges.forEach(([a, b], i) => {
        const d = y < a ? a - y : y > b ? y - b : 0;
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
    }
    ringItems[best].push(item);
  });
  const orbGeos = new Map<number, THREE.SphereGeometry>();
  const orbGeo = (r: number) => {
    const key = Math.round(r * 100);
    let g = orbGeos.get(key);
    if (!g) {
      g = keep(new THREE.SphereGeometry(key / 100, 10, 8));
      orbGeos.set(key, g);
    }
    return g;
  };
  const orbMats = new Map<string, THREE.Material>();
  const orbMat = (col: number, played: boolean) => {
    const key = `${col}:${played}`;
    let m = orbMats.get(key);
    if (!m) {
      m = played
        ? keepM(new THREE.MeshLambertMaterial({ color: col, emissive: new THREE.Color(col).multiplyScalar(0.55) }))
        : keepM(new THREE.MeshLambertMaterial({ color: new THREE.Color(col).lerp(new THREE.Color(0xe8e2ec), 0.7), emissive: new THREE.Color(col).multiplyScalar(0.08), transparent: true, opacity: 0.6 }));
      orbMats.set(key, m);
    }
    return m;
  };
  const rings: Array<{ spin: THREE.Group; pivot: THREE.Group; speed: number }> = [];
  for (let bi = 0; bi < NB; bi++) {
    // oldest at the core, newest on the outside
    const ri = NB - 1 - bi;
    const R = NB > 1 ? 1.35 + (ri * 2.3) / (NB - 1) : 2.4;
    const pivot = new THREE.Group();
    pivot.rotation.set(0.35 + ((ri * 0.71) % 1), (ri * 1.13) % Math.PI, 0);
    orrery.add(pivot);
    const spin = new THREE.Group();
    pivot.add(spin);
    spin.add(new THREE.Mesh(keep(new THREE.TorusGeometry(R, 0.05, 6, 96)), o.gold));
    const list = [...ringItems[bi]].sort((a, b) => a.title.localeCompare(b.title));
    list.forEach((item, i) => {
      const th = (i / list.length) * Math.PI * 2;
      const hours = item.playtimeMinutes / 60;
      const r = item.played ? 0.12 + Math.min(0.17, Math.sqrt(hours) * 0.025) : 0.09;
      const orb = new THREE.Mesh(orbGeo(r), orbMat(o.colorOf(item), item.played));
      orb.position.set(Math.cos(th) * R, Math.sin(th) * R, 0);
      spin.add(orb);
      toys.push({ obj: orb, hit: { kind: 'item', item } });
    });
    rings.push({ spin, pivot, speed: (ri % 2 ? -1 : 1) * (0.05 + ri * 0.012) });
  }

  // ---- the jellyfish: your three most-played games
  const bellGeo = keep(new THREE.LatheGeometry(BELL_PROFILE.map(([x, y]) => new THREE.Vector2(x, y)), 48));
  const gonadGeo = keep(new THREE.TorusGeometry(0.2, 0.05, 6, 20, Math.PI * 1.35));
  const RCOLS = 7;
  const top = o.items
    .filter((i) => i.played && i.playtimeMinutes > 0)
    .sort((a, b) => b.playtimeMinutes - a.playtimeMinutes)
    .slice(0, 3);
  const maxM = top[0]?.playtimeMinutes ?? 1;
  const hoursLabel = (m: number) => (m < 60 ? `${m} minutes played` : `${(m / 60).toFixed(1)} hours played`);
  // the bubble: card stock with a navy edge and a gold rim (drawn at full resolution, so it reads from below)
  const bubbleTex = (title: string, sub: string, col: THREE.Color) =>
    canvasTexture(512, 150, (g, w, h) => {
      px(g, '#1e3550', 0, 0, w, h - 18);
      px(g, '#ffd866', 4, 4, w - 8, h - 26);
      px(g, '#f2eedd', 8, 8, w - 16, h - 34);
      px(g, '#1e3550', w / 2 - 12, h - 18, 24, 9);
      px(g, '#1e3550', w / 2 - 6, h - 9, 12, 9);
      px(g, '#' + col.getHexString(), 26, 30, 22, 22);
      g.fillStyle = '#1e3550';
      g.font = 'bold 32px monospace';
      g.textAlign = 'left';
      let t = title;
      while (g.measureText(t).width > w - 90 && t.length > 4) t = t.slice(0, -2);
      if (t !== title) t = t.trimEnd() + '…';
      g.fillText(t, 62, 52);
      g.font = "26px monospace";
      g.fillStyle = '#4a5a70';
      g.fillText(sub, 62, 96);
    });
  const jellies: Jelly[] = top.map((item, i) => {
    const col = new THREE.Color(o.colorOf(item));
    const s = 0.75 + 0.7 * Math.pow(item.playtimeMinutes / maxM, 0.7);
    const root = new THREE.Group();
    root.scale.setScalar(s);
    group.add(root);
    const lin = col.clone().convertLinearToSRGB();
    const uni = { uC: { value: 0 }, uT: { value: 0 }, uCol: { value: new THREE.Vector3(lin.r, lin.g, lin.b) }, uGlow: { value: 0 } };
    const bell = new THREE.Mesh(bellGeo, keepM(new THREE.ShaderMaterial({ uniforms: uni, vertexShader: bellVS, fragmentShader: bellFS, transparent: true, side: THREE.DoubleSide, depthWrite: false })));
    bell.renderOrder = 3;
    root.add(bell);
    const inner = new THREE.Group();
    inner.position.y = 0.32;
    root.add(inner);
    const gonadMat = keepM(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
    for (let k = 0; k < 4; k++) {
      const h = new THREE.Mesh(gonadGeo, gonadMat);
      h.rotation.x = Math.PI / 2;
      h.rotation.z = (k * Math.PI) / 2;
      h.position.set(Math.cos((k * Math.PI) / 2 + 0.78) * 0.27, 0, Math.sin((k * Math.PI) / 2 + 0.78) * 0.27);
      inner.add(h);
    }
    const glow = new THREE.PointLight(col, 4, 6, 1.6);
    glow.position.y = 0.2;
    root.add(glow);
    const strands: Strand[] = [];
    const lineMat = keepM(new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    for (let n = 0; n < 24; n++) {
      const a = (n / 24) * Math.PI * 2 + 0.06 * Math.sin(n * 5);
      const segs = 26;
      const geo = keep(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segs * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(segs * 3), 3));
      const line = new THREE.Line(geo, lineMat);
      line.frustumCulled = false;
      group.add(line);
      strands.push({ kind: 'tentacle', anchor: new THREE.Vector3(Math.cos(a) * 0.99, -0.1, Math.sin(a) * 0.99), segs, segLen: (0.17 + ((n * 7) % 5) * 0.028) * s, pos: new Float32Array(segs * 3), prev: new Float32Array(segs * 3), geo, ph: n * 1.37, ang: a, init: false });
    }
    const ribbonMat = keepM(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + 0.78;
      const segs = 30;
      const geo = keep(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segs * RCOLS * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(segs * RCOLS * 3), 3));
      const idx: number[] = [];
      for (let j = 0; j < segs - 1; j++)
        for (let c = 0; c < RCOLS - 1; c++) {
          const v = j * RCOLS + c;
          idx.push(v, v + RCOLS, v + 1, v + 1, v + RCOLS, v + RCOLS + 1);
        }
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, ribbonMat);
      mesh.frustumCulled = false;
      group.add(mesh);
      strands.push({ kind: 'ribbon', anchor: new THREE.Vector3(Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14), segs, segLen: (0.12 + k * 0.01) * s, pos: new Float32Array(segs * 3), prev: new Float32Array(segs * 3), geo, ph: k * 1.9, ang: a, init: false });
    }
    const bt = bubbleTex(item.title, hoursLabel(item.playtimeMinutes), col);
    texs.push(bt);
    const bubble = new THREE.Sprite(keepM(new THREE.SpriteMaterial({ map: bt, transparent: true, depthTest: false, fog: false })));
    bubble.scale.set(4.6, 1.35, 1);
    bubble.layers.set(HI_RES_LAYER);
    bubble.renderOrder = 20;
    bubble.visible = false;
    group.add(bubble);
    const startA = i * 2.1 + 0.6;
    const r0 = (o.pitR + o.swimR) / 2 + 1.2;
    const J: Jelly = {
      item,
      col,
      s,
      root,
      uni,
      inner,
      strands,
      bubble,
      show: 0,
      pos: new THREE.Vector3(Math.cos(startA) * r0, 10 + i * 1.3, Math.sin(startA) * r0),
      vel: new THREE.Vector3(),
      heading: startA + Math.PI / 2,
      period: (5.4 + i * 0.8) * (o.reduce ? 1.5 : 1),
      phase: i * 1.7,
      q: new THREE.Quaternion(),
    };
    toys.push({
      obj: root,
      hit: { kind: 'note', label: 'Jellyfish', lines: [] },
      reach: 40,
      act: () => {
        J.show = 1;
        sfx.whirr();
      },
    });
    return J;
  });

  // jellyfish motion: a quick contraction pushes the bell up the way it's leaning, then it glides and sinks
  // while it relaxes; the tentacles and ribbons are verlet chains that trail behind each push
  const pulse = (p: number) => {
    if (p < 0.2) return Math.sin((p / 0.2) * (Math.PI / 2));
    const k = 1 - (p - 0.2) / 0.8;
    return k * k * (3 - 2 * k);
  };
  const angDiff = (a: number, b: number) => {
    let d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  };
  const V1 = new THREE.Vector3();
  const V2 = new THREE.Vector3();
  const V3 = new THREE.Vector3();
  const V4 = new THREE.Vector3();
  const A = new THREE.Vector3();
  const TQ = new THREE.Quaternion();
  const TC = new THREE.Color();
  const WHITE = new THREE.Color(0xffffff);
  const PALE = new THREE.Color(0xfff4f8);
  const rMin = o.railR + 1.0;
  const lowY = 9;
  const highY = o.domeY + o.domeR * 0.45;
  const stepJelly = (J: Jelly, t: number, dt: number) => {
    const s = J.s;
    const p = ((t + J.phase) / J.period) % 1;
    const c = pulse(p);
    J.uni.uC.value = c;
    J.uni.uT.value = t;
    J.uni.uGlow.value = J.show * 0.8 + c * 0.3;
    J.inner.scale.set(1 - 0.18 * c, 1 + 0.1 * c, 1 - 0.18 * c);
    // steer: wander, stay over the floor (clear of the orrery), keep apart
    const r = Math.hypot(J.pos.x, J.pos.z);
    const out = Math.atan2(J.pos.z, J.pos.x);
    let hx = Math.cos(J.heading);
    let hz = Math.sin(J.heading);
    if (r > o.swimR) {
      hx -= Math.cos(out) * (r - o.swimR);
      hz -= Math.sin(out) * (r - o.swimR);
    }
    if (r < rMin) {
      hx += Math.cos(out) * (rMin - r);
      hz += Math.sin(out) * (rMin - r);
    }
    for (const O of jellies) {
      if (O === J) continue;
      const dx = J.pos.x - O.pos.x;
      const dz = J.pos.z - O.pos.z;
      const dd = Math.hypot(dx, J.pos.y - O.pos.y, dz) || 1;
      if (dd < 4) {
        hx += (dx / dd) * (4 - dd);
        hz += (dz / dd) * (4 - dd);
      }
    }
    J.heading += angDiff(Math.atan2(hz, hx), J.heading) * 0.4 * dt + Math.sin(t * 0.13 + J.phase * 3) * 0.2 * dt;
    const lift = J.pos.y > highY ? 0.25 : J.pos.y < lowY ? 3.2 : 1.7;
    V1.set(Math.cos(J.heading) * 0.75, lift, Math.sin(J.heading) * 0.75).normalize();
    TQ.setFromUnitVectors(UP, V1);
    J.q.slerp(TQ, Math.min(1, 0.3 * dt));
    J.root.quaternion.copy(J.q);
    const up = V2.set(0, 1, 0).applyQuaternion(J.q);
    if (p < 0.2) J.vel.addScaledVector(up, (J.pos.y > highY ? 0.3 : 1) * 2.8 * dt);
    J.vel.y -= 0.12 * dt;
    J.vel.multiplyScalar(Math.pow(0.5, dt));
    J.pos.addScaledVector(J.vel, dt);
    // stay inside the dome
    const lim = o.domeY + Math.sqrt(Math.max(0, (o.domeR - 2.6 * s) ** 2 - r * r));
    if (J.pos.y > lim) {
      J.pos.y = lim;
      J.vel.y = Math.min(0, J.vel.y);
    }
    J.root.position.copy(J.pos);
    J.root.updateMatrix();
    J.show = Math.max(0, J.show - dt / 6);
    J.bubble.visible = J.show > 0;
    (J.bubble.material as THREE.SpriteMaterial).opacity = Math.min(1, J.show * 4);
    J.bubble.position.copy(J.pos).addScaledVector(UP, 1.3 * s + 1.1);
    const grav = 3.0 * dt * dt;
    const rimK = (y: number) => 1 - c * 0.3 * rimOf(y);
    for (const S of J.strands) {
      const rk = rimK(S.anchor.y);
      const rim = rimOf(S.anchor.y);
      A.set(S.anchor.x * rk, S.anchor.y - c * 0.14 * rim + c * 0.06 * (1 - rim), S.anchor.z * rk).applyMatrix4(J.root.matrix);
      const P = S.pos;
      if (!S.init) {
        for (let j = 0; j < S.segs; j++) P.set([A.x, A.y - j * S.segLen, A.z], j * 3);
        S.prev.set(P);
        S.init = true;
      }
      P[0] = A.x;
      P[1] = A.y;
      P[2] = A.z;
      for (let j = 1; j < S.segs; j++) {
        const k = j * 3;
        const f = j / S.segs;
        for (let e = 0; e < 3; e++) {
          const v = (P[k + e] - S.prev[k + e]) * 0.95;
          S.prev[k + e] = P[k + e];
          P[k + e] += v;
        }
        P[k + 1] -= grav;
        V3.set(P[k] - J.pos.x, 0, P[k + 2] - J.pos.z);
        const hl = V3.length() || 1;
        const spread = (S.kind === 'tentacle' ? 0.0009 : 0.0004) * (1 - f) * s;
        P[k] += (V3.x / hl) * spread + Math.sin(t * 0.6 + S.ph + j * 0.35) * 0.0018 * f;
        P[k + 2] += (V3.z / hl) * spread + Math.cos(t * 0.5 + S.ph + j * 0.3) * 0.0018 * f;
      }
      for (let it = 0; it < 4; it++) {
        for (let j = 1; j < S.segs; j++) {
          const k = j * 3;
          const q = k - 3;
          const dx = P[k] - P[q];
          const dy = P[k + 1] - P[q + 1];
          const dz = P[k + 2] - P[q + 2];
          const dd = Math.hypot(dx, dy, dz) || 1e-6;
          const f = (dd - S.segLen) / dd;
          if (j === 1) {
            P[k] -= dx * f;
            P[k + 1] -= dy * f;
            P[k + 2] -= dz * f;
          } else {
            P[k] -= dx * f * 0.5;
            P[k + 1] -= dy * f * 0.5;
            P[k + 2] -= dz * f * 0.5;
            P[q] += dx * f * 0.5;
            P[q + 1] += dy * f * 0.5;
            P[q + 2] += dz * f * 0.5;
          }
        }
      }
      const posAttr = S.geo.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = S.geo.getAttribute('color') as THREE.BufferAttribute;
      const PA = posAttr.array as Float32Array;
      const CA = colAttr.array as Float32Array;
      if (S.kind === 'tentacle') {
        PA.set(P);
        for (let j = 0; j < S.segs; j++) {
          const f = j / (S.segs - 1);
          const k = (0.4 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.9 - f * 5 + S.ph), 4)) * (1 - 0.45 * f);
          TC.copy(WHITE).lerp(J.col, 0.5 + 0.5 * f);
          CA[j * 3] = TC.r * k;
          CA[j * 3 + 1] = TC.g * k;
          CA[j * 3 + 2] = TC.b * k;
        }
      } else {
        // a ruffled ribbon round the chain: twisting, narrowing, its edges rippling
        for (let j = 0; j < S.segs; j++) {
          const f = j / (S.segs - 1);
          const a0 = Math.max(0, j - 1) * 3;
          const a1 = Math.min(S.segs - 1, j + 1) * 3;
          const T = V1.set(P[a1] - P[a0], P[a1 + 1] - P[a0 + 1], P[a1 + 2] - P[a0 + 2]).normalize();
          const phi = S.ang + f * 2.2 + Math.sin(t * 0.3 + S.ph) * 0.4;
          const side = V3.crossVectors(T, V2.set(Math.cos(phi), 0, Math.sin(phi))).normalize();
          const nrm = V4.crossVectors(side, T).normalize();
          const w = 0.28 * s * (1 - 0.62 * f) * (0.8 + 0.25 * Math.sin(f * 7 + S.ph)) * (f < 0.06 ? (f / 0.06) * 0.7 + 0.3 : 1);
          for (let ci = 0; ci < RCOLS; ci++) {
            const u = (ci / (RCOLS - 1)) * 2 - 1;
            const ru = Math.sin(f * 30 - t * 1.7 + S.ph + u * 2.2) * 0.11 * s * (0.35 + f * 0.8) * u * u;
            const ov = (j * RCOLS + ci) * 3;
            PA[ov] = P[j * 3] + side.x * u * w + nrm.x * ru;
            PA[ov + 1] = P[j * 3 + 1] + side.y * u * w + nrm.y * ru;
            PA[ov + 2] = P[j * 3 + 2] + side.z * u * w + nrm.z * ru;
            const lum = (0.2 + 0.36 * u * u) * (1 - 0.72 * f) * (1 + J.show * 0.6);
            TC.copy(PALE).lerp(J.col, 0.35 + 0.4 * Math.abs(u));
            CA[ov] = TC.r * lum;
            CA[ov + 1] = TC.g * lum;
            CA[ov + 2] = TC.b * lum;
          }
        }
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    }
  };

  // ---- the hatch: north of the rail (between the inlaid count and the pools of light), a brass lid that swings
  // up; under it, steps going down into the dark
  const HZ = -(o.railR + 1.55);
  const HS = 1.3;
  const hatch = new THREE.Group();
  hatch.position.set(0, 0, HZ);
  group.add(hatch);
  [-1, 1].forEach((sd) => {
    const a = new THREE.Mesh(keep(new THREE.BoxGeometry(HS + 0.16, 0.04, 0.08)), o.gold);
    a.position.set(0, 0.02, (sd * HS) / 2);
    hatch.add(a);
    const b = new THREE.Mesh(keep(new THREE.BoxGeometry(0.08, 0.04, HS + 0.16)), o.gold);
    b.position.set((sd * HS) / 2, 0.02, 0);
    hatch.add(b);
  });
  const wellTex = canvasTexture(64, 64, (g, w, h) => {
    px(g, '#07070d', 0, 0, w, h);
    // a few steps, lit from above, curving away into the dark
    for (let i = 0; i < 6; i++) {
      const y = 4 + i * 10;
      const shade = Math.max(10, 70 - i * 12);
      px(g, `rgb(${shade},${shade - 6},${shade + 14})`, 6 + i * 3, y, w - 12 - i * 6, 6);
      px(g, '#b8913e', 6 + i * 3, y, w - 12 - i * 6, 1);
    }
  });
  texs.push(wellTex);
  const well = new THREE.Mesh(keep(new THREE.PlaneGeometry(HS, HS)), keepM(new THREE.MeshBasicMaterial({ map: wellTex, fog: false })));
  well.rotation.x = -Math.PI / 2;
  well.position.y = 0.016;
  hatch.add(well);
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.03, -HS / 2); // hinged on the far edge: it lifts toward the north wall
  hatch.add(lidPivot);
  const lidTex = canvasTexture(128, 128, (g, w, h) => {
    px(g, '#b98a2e', 0, 0, w, h);
    px(g, '#ffd866', 6, 6, w - 12, 4);
    px(g, '#ffd866', 6, h - 10, w - 12, 4);
    px(g, '#ffd866', 6, 6, 4, h - 12);
    px(g, '#ffd866', w - 10, 6, 4, h - 12);
    px(g, '#16171f', 16, 44, w - 32, 40);
    g.fillStyle = '#ffd866';
    g.font = 'bold 12px monospace';
    g.textAlign = 'center';
    g.fillText('PLANETARIUM', w / 2, 60);
    g.fillText('BELOW', w / 2, 76);
  });
  texs.push(lidTex);
  const lidTop = keepM(new THREE.MeshLambertMaterial({ map: lidTex }));
  const lid = new THREE.Mesh(keep(new THREE.BoxGeometry(HS, 0.06, HS)), [o.gold, o.gold, lidTop, o.gold, o.gold, o.gold]);
  lid.position.z = HS / 2;
  lidPivot.add(lid);
  let lidT = 0;
  let lidTarget = 0;
  let below = false;
  const center: RotundaCenter = {} as RotundaCenter;
  toys.push({
    obj: hatch,
    hit: { kind: 'note', label: 'Planetarium (below)', lines: [] },
    active: () => !below,
    act: () => {
      if (lidT < 0.95) {
        lidTarget = 1;
        playClip('hatch', 0.8);
      } else center.onStairs?.(true);
    },
  });

  // ---- the planetarium: a round room under the Rotunda, its walls and ceiling painted with the night sky, a hole
  // in the middle of its ceiling (the pit, from below) with the orrery hanging down through it, the stairs
  // circling down the wall from the hatch, and a coin-op viewer aimed straight up the hole. It only exists while
  // you're down here: from the Rotunda, the pit is open sky all the way down.
  const CH_R = 9.5;
  const CH_FLOOR = -9;
  const CEIL = -0.3;
  const chamber = new THREE.Group();
  chamber.visible = false;
  group.add(chamber);
  const chAdd = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(keep(geo), mat);
    m.position.set(x, y, z);
    chamber.add(m);
    return m;
  };
  const starPaint = (w: number, h: number, lines: boolean) =>
    canvasTexture(w, h, (g) => {
      for (let y = 0; y < h; y++) {
        const k = y / h;
        px(g, `rgb(${Math.round(20 - 14 * k)},${Math.round(26 - 18 * k)},${Math.round(58 - 42 * k)})`, 0, y, w, 1);
      }
      let rs = 99;
      const r = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < (w * h) / 60; i++) {
        const a = 0.3 + r() * 0.7;
        px(g, `rgba(${230 + r() * 25},${230 + r() * 25},255,${a})`, Math.floor(r() * w), Math.floor(r() * h), r() < 0.05 ? 2 : 1, r() < 0.05 ? 2 : 1);
      }
      if (lines) {
        // no constellations drawn on the walls (finding them is the viewer's job, Sam): a scatter of bright stars
        // with a soft halo each, and a faint grid like a projection dome's
        const SQUEEZE = ((CEIL - CH_FLOOR) / h) / ((2 * Math.PI * CH_R) / w);
        for (let k = 0; k < 46; k++) {
          const x = r() * w;
          const y = 4 + r() * (h - 8);
          const big = r() < 0.25;
          const rad = big ? 5 : 3;
          const tint = [`255, 246, 216`, `214, 230, 255`, `255, 226, 200`][k % 3];
          // the wall stretches this texture ~1.7x wider than tall, so the stars are drawn narrow to land round
          g.save();
          g.translate(x, y);
          g.scale(SQUEEZE, 1);
          const halo = g.createRadialGradient(0, 0, 0, 0, 0, rad);
          halo.addColorStop(0, `rgba(${tint}, 0.95)`);
          halo.addColorStop(0.35, `rgba(${tint}, 0.35)`);
          halo.addColorStop(1, `rgba(${tint}, 0)`);
          g.fillStyle = halo;
          g.fillRect(-rad, -rad, rad * 2, rad * 2);
          if (big) {
            g.fillStyle = `rgba(${tint}, 0.6)`;
            g.fillRect(-4, -0.5, 8, 1);
            g.fillRect(-0.5, -4, 1, 8);
          }
          g.restore();
          px(g, '#ffffff', Math.floor(x), Math.floor(y), 1, 1);
        }
        for (let k = 1; k < 4; k++) px(g, 'rgba(127, 216, 255, 0.12)', 0, Math.floor((h * k) / 4), w, 1);
      }
    });
  const wallTex = starPaint(512, 128, true);
  wallTex.wrapS = THREE.RepeatWrapping;
  texs.push(wallTex);
  chAdd(new THREE.CylinderGeometry(CH_R, CH_R, CEIL - CH_FLOOR, 48, 1, true), keepM(new THREE.MeshBasicMaterial({ map: wallTex, side: THREE.BackSide, fog: false })), 0, (CEIL + CH_FLOOR) / 2, 0);
  // a faint glow off the painted walls (Sam): one see-through band just inside them, brightest along the floor
  // like a cove light, fading up the wall, with a thin line under the ceiling. Unlit and additive, no lights,
  // so it costs one draw and breathes slowly (update)
  const glowTex = canvasTexture(4, 128, (g, w, h) => {
    for (let y = 0; y < h; y++) {
      const up = 1 - y / (h - 1); // 1 at the ceiling, 0 at the floor
      const a = 0.85 * Math.pow(1 - up, 3) + 0.25 * Math.pow(up, 14) + 0.06;
      px(g, `rgba(120, 140, 255, ${a.toFixed(3)})`, 0, y, w, 1);
    }
  });
  texs.push(glowTex);
  const wallGlowM = keepM(new THREE.MeshBasicMaterial({ map: glowTex, side: THREE.BackSide, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  chAdd(new THREE.CylinderGeometry(CH_R - 0.04, CH_R - 0.04, CEIL - CH_FLOOR, 48, 1, true), wallGlowM, 0, (CEIL + CH_FLOOR) / 2, 0).renderOrder = 1;
  const ceilTex = starPaint(256, 256, false);
  texs.push(ceilTex);
  const ceil = chAdd(new THREE.RingGeometry(o.pitR, CH_R, 64, 1), keepM(new THREE.MeshBasicMaterial({ map: ceilTex, fog: false })), 0, CEIL, 0);
  ceil.rotation.x = Math.PI / 2;
  const floorTex = canvasTexture(256, 256, (g, w, h) => {
    px(g, '#191529', 0, 0, w, h);
    g.strokeStyle = '#8a6d2f';
    g.lineWidth = 3;
    [118, 92, 30].forEach((rr) => {
      g.beginPath();
      g.arc(w / 2, h / 2, rr, 0, Math.PI * 2);
      g.stroke();
    });
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      g.beginPath();
      g.moveTo(w / 2 + Math.cos(a) * 30, h / 2 + Math.sin(a) * 30);
      g.lineTo(w / 2 + Math.cos(a) * (i % 2 ? 92 : 118), h / 2 + Math.sin(a) * (i % 2 ? 92 : 118));
      g.stroke();
    }
  });
  texs.push(floorTex);
  const chFloor = chAdd(new THREE.CircleGeometry(CH_R, 48), keepM(new THREE.MeshBasicMaterial({ map: floorTex, fog: false })), 0, CH_FLOOR + 0.005, 0);
  chFloor.rotation.x = -Math.PI / 2;
  // the stairs: from under the hatch, round the wall, to the floor
  const stepM = keepM(new THREE.MeshBasicMaterial({ color: 0x2c2840, fog: false }));
  const noseM = keepM(new THREE.MeshBasicMaterial({ color: 0x8a6d2f, fog: false }));
  const railM = keepM(new THREE.MeshBasicMaterial({ color: 0xb8913e, fog: false }));
  const STAIR_R = 8.6;
  const TURN = Math.PI * 1.35;
  const a0 = Math.atan2(HZ, 0); // the hatch's bearing (x = cos, z = sin)
  const nSteps = 42;
  const stepGeo = keep(new THREE.BoxGeometry(1.4, 0.12, 0.62));
  const noseGeo = keep(new THREE.BoxGeometry(1.4, 0.03, 0.04));
  const postGeo2 = keep(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 4));
  const stepTop = (f: number) => CEIL - 0.3 - f * (CEIL - 0.3 - CH_FLOOR);
  for (let i = 0; i < nSteps; i++) {
    const f = i / (nSteps - 1);
    const a = a0 - f * TURN;
    const y = stepTop(f);
    const st = new THREE.Mesh(stepGeo, stepM);
    st.position.set(Math.cos(a) * STAIR_R, y - 0.06, Math.sin(a) * STAIR_R);
    st.rotation.y = -a;
    chamber.add(st);
    const nose = new THREE.Mesh(noseGeo, noseM);
    nose.position.set(Math.cos(a) * STAIR_R, y + 0.001, Math.sin(a) * STAIR_R);
    nose.rotation.y = -a;
    chamber.add(nose);
    const post = new THREE.Mesh(postGeo2, railM);
    post.position.set(Math.cos(a) * (STAIR_R - 0.68), y + 0.45, Math.sin(a) * (STAIR_R - 0.68));
    chamber.add(post);
  }
  {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 80; i++) {
      const f = i / 80;
      const a = a0 - f * TURN;
      pts.push(new THREE.Vector3(Math.cos(a) * (STAIR_R - 0.68), stepTop(f) + 0.9, Math.sin(a) * (STAIR_R - 0.68)));
    }
    chamber.add(new THREE.Mesh(keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.035, 4)), railM));
  }
  // the way back up: a sign at the foot of the stairs
  const aFoot = a0 - TURN;
  const upSign = new THREE.Group();
  upSign.position.set(Math.cos(aFoot) * (STAIR_R - 1.0), CH_FLOOR, Math.sin(aFoot) * (STAIR_R - 1.0));
  upSign.rotation.y = -aFoot - Math.PI / 2;
  chamber.add(upSign);
  const upTex = canvasTexture(96, 40, (g, w, h) => {
    px(g, '#16171f', 0, 0, w, h);
    px(g, '#ffd866', 2, 2, w - 4, 2);
    px(g, '#ffd866', 2, h - 4, w - 4, 2);
    g.fillStyle = '#ffd866';
    g.font = 'bold 12px monospace';
    g.textAlign = 'center';
    g.fillText('UP TO THE', w / 2, 17);
    g.fillText('ROTUNDA', w / 2, 32);
  });
  texs.push(upTex);
  const upPole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 4)), railM);
  upPole.position.y = 0.6;
  upSign.add(upPole);
  const upBoard = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.72, 0.3)), keepM(new THREE.MeshBasicMaterial({ map: upTex, side: THREE.DoubleSide, fog: false })));
  upBoard.position.y = 1.32;
  upSign.add(upBoard);
  toys.push({ obj: upSign, hit: { kind: 'note', label: 'Up to the Rotunda', lines: [] }, active: () => below, act: () => center.onStairs?.(false) });
  // the coin-op viewer, aimed up the hole at the orrery
  const VIEW: [number, number] = [1.9, 0.6];
  const viewer = new THREE.Group();
  viewer.position.set(VIEW[0], CH_FLOOR, VIEW[1]);
  viewer.rotation.y = Math.atan2(-VIEW[0], -VIEW[1]);
  chamber.add(viewer);
  const vStand = new THREE.Group();
  viewer.add(vStand);
  const steel = keepM(new THREE.MeshLambertMaterial({ color: 0x5a6a7a }));
  [
    [new THREE.CylinderGeometry(0.22, 0.26, 0.06, 10), 0.03],
    [new THREE.CylinderGeometry(0.05, 0.06, 1.05, 8), 0.55],
  ].forEach(([g, y]) => {
    const m = new THREE.Mesh(keep(g as THREE.BufferGeometry), steel);
    m.position.y = y as number;
    vStand.add(m);
  });
  const vHead = new THREE.Mesh(keep(new THREE.BoxGeometry(0.36, 0.2, 0.3)), keepM(new THREE.MeshLambertMaterial({ color: 0x7ab8ff })));
  vHead.position.y = 1.18;
  vHead.rotation.x = -0.9;
  vStand.add(vHead);
  loadProp(`${import.meta.env.BASE_URL}models/props/towerviewer.glb`, { place: { at: [0, 0], height: 1.45, rotateY: Math.PI } }).then((m) => {
    if (!m || disposed) return;
    vStand.visible = false;
    viewer.add(m);
  });
  const vGlow = new THREE.PointLight(0x9fd8ff, 2.4, 3.6);
  vGlow.position.set(VIEW[0], CH_FLOOR + 2.2, VIEW[1]);
  chamber.add(vGlow);
  // look through it and the Genre Galaxy opens (the store draws the view, like the old viewer did)
  toys.push({ obj: viewer, hit: { kind: 'telescope' }, active: () => below });
  let disposed = false;

  Object.assign(center, {
    setBelow(b: boolean) {
      below = b;
      chamber.visible = b;
      sky.visible = !b;
      lidTarget = b ? 1 : lidT > 0 ? 1 : 0;
    },
    isBelow: () => below,
    stairsTo(down: boolean) {
      if (down) {
        // at the foot of the stairs, a step into the room, facing the middle
        const x = Math.cos(aFoot) * (STAIR_R - 1.9);
        const z = Math.sin(aFoot) * (STAIR_R - 1.9);
        return { x, z, yaw: Math.atan2(-x, z), floor: CH_FLOOR };
      }
      // back up beside the hatch, looking at it
      return { x: HS / 2 + 0.95, z: HZ, yaw: -Math.PI / 2, floor: 0 };
    },
    blocked(x: number, z: number, r: number) {
      if (below) {
        const d = Math.hypot(x, z);
        if (d > STAIR_R - 0.75 - r) return true;
        if (Math.hypot(x - VIEW[0], z - VIEW[1]) < 0.35 + r) return true;
        return false;
      }
      // an open hatch: you can't walk onto it
      return lidT > 0.05 && Math.abs(x) < HS / 2 + 0.08 + r && Math.abs(z - HZ) < HS / 2 + 0.08 + r;
    },
  });

  return {
    ...center,
    get onStairs() {
      return center.onStairs;
    },
    set onStairs(f) {
      center.onStairs = f;
    },
    group,
    toys,
    update(dt, t) {
      if (lidT !== lidTarget) {
        lidT = lidTarget > lidT ? Math.min(1, lidT + dt * 1.6) : Math.max(0, lidT - dt * 1.6);
        lidPivot.rotation.x = -lidT * lidT * (3 - 2 * lidT) * 1.95;
      }
      starUni.uT.value = t;
      if (below) wallGlowM.opacity = 0.24 + Math.sin(t * 0.5) * 0.05;
      skies.forEach((s) => (s.obj.rotation.y = t * s.spin));
      if (t - shoot.t0 > shoot.next) {
        shoot.t0 = t;
        shoot.next = 8 + srnd() * 20;
        const a = srnd() * Math.PI * 2;
        shoot.from.set(Math.cos(a) * 22, -14 - srnd() * 12, Math.sin(a) * 22);
        shoot.dir.set(-Math.cos(a) + srnd() * 0.4, -0.2, -Math.sin(a) + srnd() * 0.4).normalize();
      }
      const st = t - shoot.t0;
      if (st < 1.4) {
        shooting.visible = true;
        shooting.position.copy(shoot.from).addScaledVector(shoot.dir, st * 18);
        shooting.quaternion.setFromUnitVectors(UP, V1.copy(shoot.dir).negate());
        shootMat.opacity = Math.sin((st / 1.4) * Math.PI) * 0.9;
      } else shooting.visible = false;
      rings.forEach((r, i) => {
        r.spin.rotation.z = t * r.speed;
        r.pivot.rotation.y += 0.0006 * (i % 2 ? 1 : -1);
      });
      orrery.rotation.y = t * 0.02;
      orrery.position.y = OY + Math.sin(t * 0.3) * 0.08;
      corona.scale.setScalar(1 + Math.sin(t * 0.6) * 0.06);
      const step = Math.min(dt, 1 / 30);
      for (const J of jellies) stepJelly(J, t, step);
    },
    dispose() {
      disposed = true;
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
