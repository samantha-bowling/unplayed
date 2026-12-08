import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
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
  /**
   * Project the screen onto the model's own surface (a decal) instead of floating a flat plane in
   * front of it: it follows the glass's bulge and tilt, so no baked glass shows round the edges.
   * The value is how deep the projector reaches, front to back, in model units.
   */
  decal?: number;
  /** Round the screen's corners to match the glass (model units); CRT glass is never square. */
  corner?: number;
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
/**
 * The glass of `crt.glb` (the hanging corner TV and the lobby set), measured off the model's own texture: out
 * to the thin black outline, rounded like the tube, and the projector set mid-glass so the rim, which curves
 * back 9 cm, is inside it. One place, since two rooms hang the same set.
 */
export const CRT_GLASS = (texture: THREE.Texture): PropScreen => ({
  center: [0.026, 0.601, 0.45],
  size: [0.806, 0.684],
  texture,
  decal: 0.12,
  corner: 0.06,
});

export function crtScreenMaterial(map: THREE.Texture, scanlines = true, corner: [number, number] = [0, 0]) {
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  const uCorner = { value: new THREE.Vector2(...corner) };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, hiResUniforms, { uCorner });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCrtUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvCrtUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCrtUv;\nuniform sampler2D uSceneDepth;\nuniform vec2 uScreen;\nuniform vec2 uCorner;')
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
if (gl_FragCoord.z > texture2D(uSceneDepth, gl_FragCoord.xy / uScreen).r + 0.00002) discard;
if (uCorner.x > 0.0) {
  vec2 k = (abs(vCrtUv - 0.5) * 2.0 - (1.0 - uCorner)) / uCorner;
  if (k.x > 0.0 && k.y > 0.0 && dot(k, k) > 1.0) discard;
}`,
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

/**
 * A screen as a decal: a box projector at the screen's centre, facing out of the glass, clips the
 * model's own triangles and lays the texture across them. Built in world space, then moved into the
 * holder's space so it travels with the prop. Nudged a few millimetres out along the projector so the
 * PS1 vertex snap on the model can't poke through it. Null if the projector hits nothing.
 */
function screenDecal(model: THREE.Object3D, holder: THREE.Object3D, s: PropScreen, mat: THREE.Material): THREE.Mesh | null {
  holder.updateMatrixWorld(true);
  const at = model.localToWorld(new THREE.Vector3(...s.center));
  const q = model.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(s.tilt ?? 0, 0, 0)));
  const scale = model.getWorldScale(new THREE.Vector3());
  const size = new THREE.Vector3(s.size[0] * scale.x, s.size[1] * scale.y, (s.decal ?? 0.1) * scale.z);
  const orientation = new THREE.Euler().setFromQuaternion(q);
  const out = new THREE.Vector3(0, 0, 1).applyQuaternion(q).multiplyScalar(0.004);
  const parts: THREE.BufferGeometry[] = [];
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name === 'screen') return;
    const g = new DecalGeometry(m, at, orientation, size);
    if (g.getAttribute('position')?.count) parts.push(g);
    else g.dispose();
  });
  if (!parts.length) return null;
  // one mesh: concatenate the pieces (a cabinet is usually a single mesh anyway)
  const geo = parts.length === 1 ? parts[0] : mergeTriangles(parts);
  geo.translate(out.x, out.y, out.z);
  geo.applyMatrix4(new THREE.Matrix4().copy(holder.matrixWorld).invert());
  const decal = new THREE.Mesh(geo, mat);
  decal.name = 'screen';
  decal.layers.set(HI_RES_LAYER);
  return decal;
}

/** Non-indexed position/normal/uv soups (what DecalGeometry makes), joined end to end. */
function mergeTriangles(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const join = (name: string, size: number) => {
    const arrays = parts.map((g) => g.getAttribute(name).array as Float32Array);
    const out = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
    arrays.reduce((o, a) => (out.set(a, o), o + a.length), 0);
    return new THREE.BufferAttribute(out, size);
  };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', join('position', 3));
  g.setAttribute('normal', join('normal', 3));
  g.setAttribute('uv', join('uv', 2));
  parts.forEach((p) => p.dispose());
  return g;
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
          // corner radius as a fraction of the half-width and half-height
          const corner: [number, number] = s.corner ? [(2 * s.corner) / s.size[0], (2 * s.corner) / s.size[1]] : [0, 0];
          const mat = crtScreenMaterial(s.texture, s.scanlines ?? true, corner);
          if (s.decal) {
            const decal = screenDecal(model, holder, s, mat);
            if (decal) {
              // an empty marker where the flat screen would have been: callers aim cameras at it
              const anchor = new THREE.Object3D();
              anchor.name = 'screen-anchor';
              anchor.position.set(...s.center);
              anchor.rotation.x = s.tilt ?? 0;
              model.add(anchor);
              return holder.add(decal);
            }
          }
          const glass = new THREE.Mesh(new THREE.PlaneGeometry(s.size[0], s.size[1]), mat);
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
