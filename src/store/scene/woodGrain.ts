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

/** The grain: streaks along u (the board's length), a slow wave in them, a little fine noise. Grey around 0.55. */
function grainTexture(): THREE.CanvasTexture {
  if (shared) return shared;
  const W = 256;
  const H = 64;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  let seed = 9173;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // a profile across the board: bands of early and late wood, a few darker lines
  const profile = new Float32Array(H);
  for (let y = 0; y < H; y++) profile[y] = 0.55 + 0.15 * Math.sin(y * 0.45 + rnd() * 0.8) + (rnd() - 0.5) * 0.18;
  for (let k = 0; k < 9; k++) {
    const y = Math.floor(rnd() * H);
    profile[y] -= 0.26;
    profile[(y + 1) % H] -= 0.12;
  }
  const img = g.createImageData(W, H);
  for (let x = 0; x < W; x++)
    for (let y = 0; y < H; y++) {
      // the streaks wander a little along the board (wrapping cleanly at both ends)
      const wave = 2.2 * Math.sin((x / W) * Math.PI * 2 * 2 + y * 0.08) + 1.2 * Math.sin((x / W) * Math.PI * 2 * 5);
      const yy = (((y + Math.round(wave)) % H) + H) % H;
      const v = Math.max(0, Math.min(1, profile[yy] + (rnd() - 0.5) * 0.05));
      const k = (y * W + x) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = Math.round(v * 255);
      img.data[k + 3] = 255;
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
  const along = o.along ?? 2.4;
  const across = o.across ?? 0.9;
  const floor = o.floor ?? 0.22;
  m.customProgramCacheKey = () => 'woodgrain';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.grainMap = { value: map };
    sh.uniforms.grainK = { value: k };
    sh.uniforms.grainRep = { value: new THREE.Vector2(1 / along, 1 / across) };
    sh.uniforms.grainFloor = { value: floor };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGrain;\nvarying float vGrainY;')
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
        }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D grainMap;\nuniform float grainK;\nuniform vec2 grainRep;\nuniform float grainFloor;\nvarying vec2 vGrain;\nvarying float vGrainY;',
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float gr = texture2D(grainMap, vGrain * grainRep).r;
          diffuseColor.rgb *= mix(1.0, 0.45 + gr * 1.0, grainK);
          diffuseColor.rgb *= 1.0 - grainFloor * (1.0 - smoothstep(0.0, 0.8, vGrainY));
        }`,
      );
  };
  m.needsUpdate = true;
  return m;
}
