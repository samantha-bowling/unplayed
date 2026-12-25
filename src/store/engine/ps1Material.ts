import * as THREE from 'three';
import { hiResUniforms } from './pixelRenderer';

/**
 * Per-character PS1 look, from SamClerk_Ready/samClerkPS1Material.js (Sam's handoff):
 * nearest-neighbor texture, vertex snapping, 15-bit Bayer dither and light CRT scanlines,
 * applied ONLY to this model so the rest of the store keeps its Pixel 3D look.
 *
 * In the store SAM is drawn in PixelRenderer's full-resolution pass, so these run at screen
 * resolution exactly as in the handoff. `occludeBy: 'scene'` hides her where the low-res scene (the
 * counter) is in front of her, using the scene's depth.
 */
const BEHIND = `#include <clipping_planes_fragment>
if (gl_FragCoord.z > texture2D(uSceneDepth, gl_FragCoord.xy / uScreen).r + 0.00002) discard;`;

export interface PS1Options {
  snapRes?: number;
  dither?: boolean;
  scanlines?: boolean;
  scanlineStrength?: number;
  scanlinePeriod?: number;
  /** Discard fragments behind the low-res scene's depth (for PixelRenderer's full-res pass). */
  occludeBy?: 'scene';
  /** Faceted lighting, like the store's own boxes (props); SAM keeps smooth shading. */
  flat?: boolean;
}

/** Anything else drawn at full resolution alongside a character (what he's wearing): hidden where the low-res scene is in front. */
export function hideBehindScene<T extends THREE.Material>(mat: T): T {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, hiResUniforms);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uSceneDepth;\nuniform vec2 uScreen;').replace('#include <clipping_planes_fragment>', BEHIND);
  };
  mat.customProgramCacheKey = () => 'behind-scene';
  return mat;
}

export function applyPS1Material(root: THREE.Object3D, options: PS1Options = {}) {
  const { snapRes = 180, dither = true, scanlines = true, scanlineStrength = 0.14, scanlinePeriod = 4, occludeBy, flat = false } = options;
  const half = Math.max(1, Math.floor(scanlinePeriod / 2));

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const old = mesh.material as THREE.MeshStandardMaterial;
    const map = old?.map;
    if (!map) return;
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;

    const mat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, flatShading: flat });
    mat.name = old.name; // callers find parts by material name (the spinner rack's magazines)
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSnapRes = { value: snapRes };
      shader.uniforms.uDither = { value: dither ? 1 : 0 };
      shader.uniforms.uScanlines = { value: scanlines ? 1 : 0 };
      if (occludeBy) Object.assign(shader.uniforms, hiResUniforms);
      shader.uniforms.uScanStrength = { value: scanlineStrength };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uSnapRes;')
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
if (uSnapRes > 0.5) {
  vec2 g = vec2(uSnapRes * 1.333, uSnapRes);
  vec2 ndc = gl_Position.xy / gl_Position.w;
  ndc = floor(ndc * g + 0.5) / g;
  gl_Position.xy = ndc * gl_Position.w;
}`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uDither;
uniform float uScanlines;
uniform float uScanStrength;
${occludeBy ? 'uniform sampler2D uSceneDepth;\nuniform vec2 uScreen;' : ''}
float ps1Bayer(vec2 p) {
  int i = int(mod(p.x, 4.0)) + int(mod(p.y, 4.0)) * 4;
  if (i == 0) return -4.0; if (i == 1) return 0.0; if (i == 2) return -3.0; if (i == 3) return 1.0;
  if (i == 4) return 2.0; if (i == 5) return -2.0; if (i == 6) return 3.0; if (i == 7) return -1.0;
  if (i == 8) return -3.0; if (i == 9) return 1.0; if (i == 10) return -4.0; if (i == 11) return 0.0;
  if (i == 12) return 3.0; if (i == 13) return -1.0; if (i == 14) return 2.0; return -2.0;
}`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          occludeBy
            ? BEHIND
            : '#include <clipping_planes_fragment>',
        )
        .replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>
if (uDither > 0.5) {
  float d = ps1Bayer(gl_FragCoord.xy) / 255.0;
  gl_FragColor.rgb = floor((gl_FragColor.rgb + d) * 31.0 + 0.5) / 31.0;
}
if (uScanlines > 0.5) {
  float row = step(${half}.0, mod(floor(gl_FragCoord.y), ${half * 2}.0));
  gl_FragColor.rgb *= (1.0 - row * uScanStrength);
}`,
        );
    };
    mat.customProgramCacheKey = () => `ps1-${snapRes}-${dither}-${scanlines}-${scanlineStrength}-${half}-${occludeBy ?? ''}-${flat}`;
    old.dispose();
    mesh.material = mat;
  });
}
