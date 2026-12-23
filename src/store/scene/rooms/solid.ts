import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Small tools for things built in code with soft edges and a shine: the 70s room's computer (moodComputer.ts) and
 * what starts each room's machine (starters.ts).
 */
export const glossy = (hex: number, o: { spec?: number; shine?: number; glow?: number; map?: THREE.Texture } = {}) =>
  new THREE.MeshPhongMaterial({
    color: hex,
    specular: o.spec ?? 0x6a6a6a,
    shininess: o.shine ?? 40,
    emissive: new THREE.Color(hex).multiplyScalar(o.glow ?? 0.12),
    map: o.map ?? null,
  });

export function solids(root: THREE.Object3D) {
  const add = (geo: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent = root) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  return {
    add,
    /** A box with its edges eased. */
    round: (w: number, h: number, d: number, r: number, m: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D, seg = 3) => add(new RoundedBoxGeometry(w, h, d, seg, r), m, x, y, z, parent),
    box: (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, parent),
    /** Standing on its end; 'x' or 'z' lays it along that way. */
    cyl: (top: number, bottom: number, h: number, m: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent?: THREE.Object3D, lie?: 'x' | 'z') => {
      const o = add(new THREE.CylinderGeometry(top, bottom, h, 28), m, x, y, z, parent);
      if (lie === 'x') o.rotation.z = Math.PI / 2;
      if (lie === 'z') o.rotation.x = Math.PI / 2;
      return o;
    },
    group: (x: number, y: number, z: number, parent = root) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      parent.add(g);
      return g;
    },
  };
}

/**
 * Everything under `root` that never moves, joined up into one mesh for each material, so a detailed thing costs a
 * few draw calls. The groups and meshes in `moving` (and all that's in them) are left alone.
 */
export function joinStill(root: THREE.Object3D, moving: THREE.Object3D[] = []) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const by = new Map<THREE.Material, THREE.Mesh[]>();
  const walk = (o: THREE.Object3D) => {
    if (moving.includes(o)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material) && !m.children.length) by.set(m.material, [...(by.get(m.material) ?? []), m]);
    o.children.forEach(walk);
  };
  walk(root);
  by.forEach((list, mat) => {
    if (list.length < 2) return;
    const parts = list.map((m) => {
      const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      const g = new THREE.BufferGeometry();
      (['position', 'normal', 'uv'] as const).forEach((k) => g.setAttribute(k, src.attributes[k]));
      return g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    });
    const geo = mergeGeometries(parts);
    if (!geo) return;
    list.forEach((m) => {
      m.removeFromParent();
      m.geometry.dispose();
    });
    root.add(new THREE.Mesh(geo, mat));
  });
}
