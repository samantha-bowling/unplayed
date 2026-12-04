import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useHiResLayer } from './pixelRenderer';
import { applyPS1Material } from './ps1Material';

/**
 * Generated 3D props (Sam's models), blended into the store.
 *
 * Files are pre-optimized offline (a few thousand tris, one 512px colour texture, origin at the
 * base centre). At load, every prop is pulled into the room's look:
 * - store lighting: faceted Lambert, so it lights and fogs like the code-built room
 * - the room's low-res pass (not SAM's full-res one), so it pixelates like the shelves
 * - hard-edged texture sampling, and a light PS1 touch: slight vertex snap + SAM's dither, no scanlines
 * - a warm dim (tint), since generated textures come out brighter and cleaner than the painted room
 * Meshes named `screen` are the exception: full-res, with scanlines, so CRTs read as glowing tubes.
 */

export interface PropFit {
  /** World-space box the prop is stretched to fill: [x, y, z] min and max. */
  min: [number, number, number];
  max: [number, number, number];
  /** Mirror x and z (an L-shaped piece whose arms run the other way round). */
  swapXZ?: boolean;
  /** Turn about Y before fitting, in radians. */
  rotateY?: number;
}

export interface PropOptions {
  fit: PropFit;
  /** Vertex snap grid (rows); 0 turns it off. Lower = more wobble. */
  snapRes?: number;
  dither?: boolean;
  /** Multiplies the texture: generated models come out brighter and cleaner than the painted room. */
  tint?: number;
}

const loader = new GLTFLoader();

export function loadProp(url: string, opts: PropOptions): Promise<THREE.Group | null> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => {
        const model = gltf.scene;
        const screens: THREE.Object3D[] = [];
        model.traverse((o) => {
          if (/screen/i.test(o.name)) screens.push(o);
        });
        screens.forEach((s) => s.removeFromParent());

        applyPS1Material(model, { snapRes: opts.snapRes ?? 220, dither: opts.dither ?? true, scanlines: false, flat: true });
        const tint = new THREE.Color(opts.tint ?? 0xd4cdc2);
        model.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
          if (m?.color) m.color.copy(tint);
        });
        screens.forEach((s) => {
          applyPS1Material(s, { snapRes: 0, dither: true, scanlines: true, occludeBy: 'scene' });
          useHiResLayer(s);
          model.add(s);
        });

        const holder = new THREE.Group();
        const inner = new THREE.Group();
        inner.add(model);
        holder.add(inner);
        const { fit } = opts;
        if (fit.rotateY) inner.rotation.y = fit.rotateY;
        if (fit.swapXZ) {
          inner.matrixAutoUpdate = false;
          inner.matrix.set(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1);
        }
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
        resolve(holder);
      },
      undefined,
      () => resolve(null), // missing or broken file: the code-built stand-in stays
    );
  });
}
