import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HI_RES_LAYER, hiResUniforms } from './pixelRenderer';
import { applyPS1Material } from './ps1Material';
import { assetUrl } from './assets';

/**
 * Generated 3D props (Sam's models), blended into the store.
 *
 * Files are pre-optimized offline (a few thousand tris, one 512px colour texture, origin at the
 * base centre, front facing +Z). At load, every prop is pulled into the room's look:
 * - store lighting: faceted Lambert, so it lights and fogs like the code-built room
 * - the room's low-res pass (not SAM's full-res one), so it pixelates like the shelves
 * - hard-edged texture sampling, and a light PS1 touch: slight vertex snap + SAM's dither, no scanlines
 * - a warm dim (tint), since generated textures come out brighter and cleaner than the painted room
 * Screens are the exception: `screens` lays a live CRT over the model's baked one, drawn
 * full-res with scanlines so it reads as a glowing tube.
 */

export interface PropFit {
  /** World-space box the prop is stretched to fill: [x, y, z] min and max. */
  min: [number, number, number];
  max: [number, number, number];
  /** Turn about Y before fitting, in radians. */
  rotateY?: number;
}

export interface PropPlace {
  /** Floor position of the base centre: [x, z]. */
  at: [number, number];
  /** Real-world height in metres; scales uniformly. */
  height: number;
  /** Turn about Y, in radians (0 = front faces +Z). */
  rotateY?: number;
  /** Lift the base off the floor, in metres (things hung from the ceiling). */
  y?: number;
}

export interface PropScreen {
  /** Screen centre and size in the model's own (optimized-file) units. */
  center: [number, number, number];
  size: [number, number];
  texture: THREE.Texture;
  /** Lean back about x, in radians (negative = top away from the viewer), for tilted CRTs. */
  tilt?: number;
  /** CRT scanlines; off for backlit signs like arcade marquees. */
  scanlines?: boolean;
}

export interface PropOptions {
  /** Stretch to a footprint (pieces that replace a code-built shape)... */
  fit?: PropFit;
  /** ...or stand at a spot at real height. */
  place?: PropPlace;
  screens?: PropScreen[];
  /** Vertex snap grid (rows); 0 turns it off. Lower = more wobble. */
  snapRes?: number;
  dither?: boolean;
  /** Multiplies the texture: generated models come out brighter and cleaner than the painted room. */
  tint?: number;
}

const loader = new GLTFLoader();

/** Unlit, full-res CRT glass: scanlines, a soft edge vignette, hidden behind anything in the low-res scene. */
export function crtScreenMaterial(map: THREE.Texture, scanlines = true) {
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, hiResUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCrtUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvCrtUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCrtUv;\nuniform sampler2D uSceneDepth;\nuniform vec2 uScreen;')
      .replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (gl_FragCoord.z > texture2D(uSceneDepth, gl_FragCoord.xy / uScreen).r + 0.00002) discard;',
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
float row = step(2.0, mod(floor(gl_FragCoord.y), 4.0));
gl_FragColor.rgb *= 1.0 - row * ${scanlines ? '0.22' : '0.0'};
vec2 e = abs(vCrtUv - 0.5) * 2.0;
gl_FragColor.rgb *= 1.0 - 0.45 * pow(max(e.x, e.y), 4.0);`,
      );
  };
  mat.customProgramCacheKey = () => `crt-screen-${scanlines}`;
  return mat;
}

export function loadProp(url: string, opts: PropOptions): Promise<THREE.Group | null> {
  return new Promise((resolve) => {
    loader.load(
      assetUrl(url),
      (gltf) => {
        const model = gltf.scene;
        applyPS1Material(model, { snapRes: opts.snapRes ?? 220, dither: opts.dither ?? true, scanlines: false, flat: true });
        const tint = new THREE.Color(opts.tint ?? 0xd4cdc2);
        model.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
          if (m?.color) m.color.copy(tint);
        });

        const holder = new THREE.Group();
        const inner = new THREE.Group();
        inner.add(model);
        holder.add(inner);

        // measure before the screens go on, so they can't change the fit
        if (opts.place) {
          const p = opts.place;
          const box = new THREE.Box3().setFromObject(model);
          const s = p.height / Math.max(0.001, box.max.y - box.min.y);
          holder.scale.setScalar(s);
          holder.rotation.y = p.rotateY ?? 0;
          holder.position.set(p.at[0], (p.y ?? 0) - box.min.y * s, p.at[1]);
        } else if (opts.fit) {
          const fit = opts.fit;
          if (fit.rotateY) inner.rotation.y = fit.rotateY;
          holder.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(inner);
          const size = box.getSize(new THREE.Vector3());
          const want = new THREE.Vector3(fit.max[0] - fit.min[0], fit.max[1] - fit.min[1], fit.max[2] - fit.min[2]);
          holder.scale.set(want.x / size.x, want.y / size.y, want.z / size.z);
          const centre = box.getCenter(new THREE.Vector3());
          holder.position.set(
            (fit.min[0] + fit.max[0]) / 2 - centre.x * holder.scale.x,
            fit.min[1] - box.min.y * holder.scale.y,
            (fit.min[2] + fit.max[2]) / 2 - centre.z * holder.scale.z,
          );
        }

        (opts.screens ?? []).forEach((s) => {
          const glass = new THREE.Mesh(new THREE.PlaneGeometry(s.size[0], s.size[1]), crtScreenMaterial(s.texture, s.scanlines ?? true));
          glass.position.set(...s.center);
          glass.rotation.x = s.tilt ?? 0;
          glass.name = 'screen';
          glass.layers.set(HI_RES_LAYER);
          model.add(glass);
        });
        resolve(holder);
      },
      undefined,
      (err) => {
        // missing or broken file: the code-built stand-in (if any) stays
        console.warn(`[store] prop ${url} not loaded:`, err);
        resolve(null);
      },
    );
  });
}
