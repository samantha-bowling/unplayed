import * as THREE from 'three';
import { partsKit } from './backOfHouse';

/**
 * The Great Library's bindings: every book is one box of an instanced mesh, and its spine is drawn in the shader:
 * rounded at the edges, raised bands, gilt rules, a leather label with a line or two of lettering. Which book gets
 * what comes from where it stands, so it never changes. Lines thinner than a pixel fade instead of crawling.
 */
export function bindings<T extends THREE.MeshLambertMaterial>(m: T): T {
  m.customProgramCacheKey = () => 'library-bindings';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBook;\nvarying float vSpine;\nvarying vec4 vBind;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBook = position;
        vSpine = step(0.5, abs(normal.z));
        #ifdef USE_INSTANCING
          vec3 bp = instanceMatrix[3].xyz;
          vBind = fract(sin(vec4(dot(bp, vec3(12.9898, 78.233, 37.719)), dot(bp, vec3(39.346, 11.135, 83.155)), dot(bp, vec3(73.156, 52.235, 9.151)), dot(bp, vec3(27.17, 61.7, 45.3)))) * 43758.5453);
        #else
          vBind = vec4(0.5);
        #endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBook;
        varying float vSpine;
        varying vec4 vBind;
        // how much of this pixel a line of half-width h at c covers
        float ruled(float y, float c, float h, float px) { return clamp((h + 0.5 * px - abs(y - c)) / px, 0.0, min(1.0, 2.0 * h / px)); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float px = max(fwidth(vBook.y), 1e-4);
          float pw = max(fwidth(vBook.x), 1e-4);
          vec3 cloth = diffuseColor.rgb;
          vec3 giltC = vec3(0.92, 0.66, 0.24) * (0.45 + 1.1 * max(cloth.r, max(cloth.g, cloth.b)) / 0.35 * 0.5);
          float x = vBook.x * 2.0;
          // the back is round, and worn paler along the middle
          vec3 c = cloth * (1.12 - 0.62 * x * x * x * x);
          float gilt = 0.0;
          float top = 0.3 + vBind.y * 0.1;
          // rules at the head and tail, doubled on the good ones
          gilt += ruled(vBook.y, 0.42, 0.011, px) + ruled(vBook.y, -0.42, 0.011, px);
          if (vBind.x > 0.45) gilt += ruled(vBook.y, 0.385, 0.006, px) + ruled(vBook.y, -0.385, 0.006, px);
          // raised bands: a lit edge over a dark one
          if (vBind.x > 0.3) {
            for (int i = 0; i < 3; i++) {
              float at = -0.24 + float(i) * 0.12;
              c *= 1.0 + 0.45 * ruled(vBook.y, at + 0.008, 0.009, px) - 0.5 * ruled(vBook.y, at - 0.012, 0.009, px);
            }
          }
          // the label
          float inLabel = clamp((0.075 + 0.5 * px - abs(vBook.y - 0.2)) / px, 0.0, 1.0) * step(abs(x), 0.86);
          if (vBind.z > 0.35) {
            vec3 skin = vBind.z > 0.75 ? vec3(0.055, 0.03, 0.022) : vBind.z > 0.55 ? vec3(0.2, 0.035, 0.03) : cloth * 0.45;
            c = mix(c, skin * (1.1 - 0.5 * x * x), inLabel * 0.9);
            gilt += ruled(vBook.y, 0.275, 0.006, px) + ruled(vBook.y, 0.125, 0.006, px);
          }
          // lettering: words, as far as you could read them from here
          float word = step(abs(x), 0.62) * step(0.28, fract(vBook.x * (3.0 + vBind.w * 3.0) + vBind.y * 7.0));
          gilt += (ruled(vBook.y, 0.222, 0.014, px) + ruled(vBook.y, 0.176, 0.011, px) * step(0.3, vBind.w)) * word * 0.8;
          c = mix(c, giltC, clamp(gilt, 0.0, 1.0) * (0.55 + 0.45 * (1.0 - x * x)));
          // paper shows along the top; the sides are plain cloth
          vec3 side = vBook.y > 0.499 ? vec3(0.27, 0.23, 0.16) : cloth * 0.7;
          diffuseColor.rgb = mix(side, c, vSpine);
        }`,
      );
  };
  m.needsUpdate = true;
  return m;
}

/** Lamps along a bookcase `len` long: how far each is from its middle. */
export function lampsAlong(len: number): number[] {
  const n = Math.max(1, Math.round(len / 1.5));
  return Array.from({ length: n }, (_, i) => -len / 2 + (len * (i + 0.5)) / n);
}

const WARM = new THREE.Color(1, 0.84, 0.58);
/** A book `x` along its case and `below` the lamps, lit by them (its color, in place). */
export function lampLit(c: THREE.Color, lamps: number[], x: number, below: number): THREE.Color {
  let light = 0;
  lamps.forEach((l) => {
    const wide = 0.42 + below * 0.42;
    light += Math.exp(-(((x - l) / wide) ** 2)) * Math.exp(-below / 1.1) * (1 - Math.exp(-(below + 0.08) * 7));
  });
  const k = 2.3 * light;
  c.r *= 0.8 + k * WARM.r;
  c.g *= 0.8 + k * WARM.g;
  c.b *= 0.8 + k * WARM.b;
  return c;
}

/** The lamps themselves: a brass arm out from the top of the case and a long hooded shade. `at` places each one, facing +z. */
export function shelfLamps(at: THREE.Matrix4[]) {
  const k = partsKit();
  const BRASS = 0xd2a23c;
  k.pipe([[0, 0.02, -0.02], [0, 0.07, 0.1], [0, 0.03, 0.2]], 0.009, BRASS);
  k.box(0.07, 0.05, 0.012, 0xa87a26, 0, 0.02, -0.014);
  k.put(new THREE.CylinderGeometry(0.036, 0.036, 0.34, 10, 1, false, 0, Math.PI), BRASS, 0, 0.012, 0.2, 0, 0, Math.PI / 2);
  const bulb = partsKit();
  bulb.put(new THREE.CylinderGeometry(0.016, 0.016, 0.31, 8), 0xffffff, 0, 0.004, 0.2, 0, 0, Math.PI / 2);
  const arms = k.done({ side: THREE.DoubleSide, emissive: 0x2a1c08 });
  const glow = bulb.done();
  const make = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.InstancedMesh(geo, mat, at.length);
    at.forEach((q, i) => m.setMatrixAt(i, q));
    m.computeBoundingSphere();
    m.raycast = () => undefined;
    return m;
  };
  (glow.material as THREE.Material).dispose();
  return [make(arms.geometry, arms.material as THREE.Material), make(glow.geometry, new THREE.MeshBasicMaterial({ color: 0xffcf86, fog: false }))];
}
