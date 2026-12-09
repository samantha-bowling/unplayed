/**
 * Wood grain for the library's drawn woodwork, at almost no cost: one small shared texture, sampled in
 * world space along each face's longer side (so a 30 m cornice and a 0.1 m stile both get grain the same
 * size, running the way a joiner would cut it), plus a little darkening near the floor where real rooms
 * collect shadow. A Lambert material keeps everything else it had (colour, lights, fog).
 *
 * The direction comes from the object's own scale: the drawn boxes are a unit cube scaled to size, so the
 * longer of a face's two axes is the board's length. Rotations and instancing are taken into account.
 */
import * as THREE from 'three';

let shared: THREE.CanvasTexture | null = null;

/**
 * The grain: streaks along u (the board's length) that wander, split and fade the way real growth rings do,
 * with no repeating rhythm inside the tile: every streak has its own drift (a sum of periodic noises with
 * random phases and rates), and darker figure comes and goes along its length. Grey around 0.55.
 */
function grainTexture(): THREE.CanvasTexture {
  if (shared) return shared;
  const W = 512;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  let seed = 9173;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** Smooth periodic noise along x (wraps at W): a few random sine terms, each a whole number of cycles. */
  const wobble = (terms: number, maxCycles: number, amp: number) => {
    const t = Array.from({ length: terms }, () => ({ f: 1 + Math.floor(rnd() * maxCycles), p: rnd() * Math.PI * 2, a: amp * (0.4 + rnd() * 0.6) }));
    return (x: number) => t.reduce((sum, k) => sum + k.a * Math.sin((x / W) * Math.PI * 2 * k.f + k.p), 0);
  };
  // the board's profile across: bands of early and late wood at uneven spacing, some fine dark lines
  const profile = new Float32Array(H);
  let y0 = 0;
  while (y0 < H) {
    const w = 3 + Math.floor(rnd() * 9);
    const tone = 0.5 + (rnd() - 0.5) * 0.22;
    for (let y = y0; y < Math.min(H, y0 + w); y++) profile[y] = tone + (y === y0 ? -0.16 * rnd() : 0);
    y0 += w;
  }
  // each row drifts on its own path; neighbouring rows share most of it, so streaks stay coherent
  const drifts = Array.from({ length: 8 }, () => wobble(4, 7, 3.5));
  const figure = Array.from({ length: 8 }, () => wobble(3, 9, 0.09));
  const img = g.createImageData(W, H);
  for (let x = 0; x < W; x++) {
    const d = drifts.map((f) => f(x));
    const fg = figure.map((f) => f(x));
    for (let y = 0; y < H; y++) {
      const band = (y / H) * 8;
      const i = Math.floor(band) % 8;
      const j = (i + 1) % 8;
      const t = band - Math.floor(band);
      const off = d[i] * (1 - t) + d[j] * t;
      const yy = (((Math.round(y + off) % H) + H) % H);
      const v = Math.max(0, Math.min(1, profile[yy] + (fg[i] * (1 - t) + fg[j] * t) + (rnd() - 0.5) * 0.06));
      const k = (y * W + x) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = Math.round(v * 255);
      img.data[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  shared = t;
  return t;
}

export interface GrainOpts {
  /** How strongly the grain shows (0 none … 1 strong). */
  k?: number;
  /** Metres of board per repeat of the texture, along and across. */
  along?: number;
  across?: number;
  /** How much darker the wood gets right at the floor (0 none). */
  floor?: number;
}

/** Give a Lambert material wood grain (in place; returns it). */
export function woodGrain<T extends THREE.MeshLambertMaterial>(m: T, o: GrainOpts = {}): T {
  const map = grainTexture();
  const k = o.k ?? 0.35;
  const along = o.along ?? 3.7;
  const across = o.across ?? 1.3;
  const floor = o.floor ?? 0.22;
  m.customProgramCacheKey = () => 'woodgrain';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.grainMap = { value: map };
    sh.uniforms.grainK = { value: k };
    sh.uniforms.grainRep = { value: new THREE.Vector2(1 / along, 1 / across) };
    sh.uniforms.grainFloor = { value: floor };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGrain;\nvarying float vGrainY;\nvarying vec3 vGrainSeed;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          mat4 gm = modelMatrix;
          #ifdef USE_INSTANCING
            gm = modelMatrix * instanceMatrix;
          #endif
          vec3 ax = gm[0].xyz; vec3 ay = gm[1].xyz; vec3 az = gm[2].xyz;
          float lx = length(ax); float ly = length(ay); float lz = length(az);
          vec3 n = abs(normal);
          vec3 al; vec3 ac;
          if (n.x > 0.75) { al = ly > lz ? ay : az; ac = ly > lz ? az : ay; }
          else if (n.y > 0.75) { al = lx > lz ? ax : az; ac = lx > lz ? az : ax; }
          else if (n.z > 0.75) { al = lx > ly ? ax : ay; ac = lx > ly ? ay : ax; }
          else { al = ly >= max(lx, lz) ? ay : (lx > lz ? ax : az); ac = abs(normalize(al).y) > 0.9 ? vec3(0.7071, 0.0, 0.7071) : vec3(0.0, 1.0, 0.0); }
          vec4 gp = gm * vec4(transformed, 1.0);
          vGrain = vec2(dot(gp.xyz, normalize(al)), dot(gp.xyz, normalize(ac)));
          vGrainY = gp.y;
          // every board its own: a random place in the grain, a slight tone of its own, flipped or not
          vec3 o3 = gm[3].xyz + al * 0.37 + ac * 0.11;
          vGrainSeed = fract(sin(vec3(dot(o3, vec3(12.9898, 78.233, 37.719)), dot(o3, vec3(39.346, 11.135, 83.155)), dot(o3, vec3(73.156, 52.235, 9.151)))) * 43758.5453);
        }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D grainMap;\nuniform float grainK;\nuniform vec2 grainRep;\nuniform float grainFloor;\nvarying vec2 vGrain;\nvarying float vGrainY;\nvarying vec3 vGrainSeed;',
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec2 uv = vGrain * grainRep;
          uv.y *= vGrainSeed.z > 0.5 ? 1.0 : -1.0;
          uv += vGrainSeed.xy * vec2(7.31, 3.17);
          // two samples at unrelated scales and offsets, so no rhythm shows along a long board
          float g1 = texture2D(grainMap, uv).r;
          float g2 = texture2D(grainMap, uv * vec2(0.413, 0.77) + vec2(0.29, 0.61)).r;
          float gr = mix(g1, g2, 0.38);
          diffuseColor.rgb *= mix(1.0, 0.45 + gr * 1.0, grainK);
          diffuseColor.rgb *= 0.92 + vGrainSeed.y * 0.16;
          diffuseColor.rgb *= 1.0 - grainFloor * (1.0 - smoothstep(0.0, 0.8, vGrainY));
        }`,
      );
  };
  m.needsUpdate = true;
  return m;
}
