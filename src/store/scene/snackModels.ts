import * as THREE from 'three';
import { loadProp } from '../engine/props';

/** Sam's vending-machine snacks: two candy bars, a bag of chips, a bag of cookies (the order a machine drops them in). */
export const SNACK_FILES = ['candybar1', 'chipbag', 'candybar2', 'cookies'] as const;

/**
 * The snacks laid down the way they land in a vending tray: flat, label up, the long side along z,
 * `length` metres long and centred on the origin with the bottom at y = 0. One copy of each, to clone
 * from; a slot is null if its model didn't load (callers keep their old box for that one).
 */
export function loadSnackModels(length = 0.15): Promise<(THREE.Group | null)[]> {
  return Promise.all(
    SNACK_FILES.map(async (file) => {
      const model = await loadProp(`${import.meta.env.BASE_URL}models/props/${file}.glb`, { snapRes: 320, tint: 0xece6de });
      if (!model) return null;
      // the bars are modelled lying flat, long in x; the bags stand up, so they tip onto their backs
      if (file.startsWith('candybar')) model.rotation.y = Math.PI / 2;
      else model.rotation.x = -Math.PI / 2;
      const out = new THREE.Group();
      out.add(model);
      out.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const s = length / Math.max(0.001, size.z);
      const centre = box.getCenter(new THREE.Vector3());
      model.scale.multiplyScalar(s);
      model.position.set(-centre.x * s, -box.min.y * s, -centre.z * s);
      return out;
    }),
  );
}

/** A fresh copy of a loaded snack (shares its geometry and materials). */
export const cloneSnack = (snack: THREE.Group) => snack.clone(true);
