import * as THREE from 'three';

/**
 * What keeps the Great Library quick to draw: its shelves, moldings and trim are some 1,600 separate pieces, and its
 * books tens of thousands, all in sight from its doors. Alike things are drawn together here, in stretches down the
 * hall, so the ones behind you are still left out.
 */
const STRETCH = 12;
const stretchOf = (z: number) => Math.floor(-z / STRETCH);

/**
 * Everything under `root` that never moves, drawn in one go wherever it shares a shape and a material. Whatever is in
 * `moving` (and all that's in it) is left as it is, and so is anything hidden or with a picture for each face.
 */
export function gatherStill(root: THREE.Object3D, moving: Set<THREE.Object3D>) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const alike = new Map<string, Array<{ m: THREE.Mesh; at: THREE.Matrix4 }>>();
  const walk = (o: THREE.Object3D) => {
    if (moving.has(o) || !o.visible) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray(m.material) && m.material.visible && !m.children.length) {
      const at = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
      const key = `${m.geometry.uuid} ${m.material.uuid} ${stretchOf(at.elements[14])}`;
      const list = alike.get(key);
      if (list) list.push({ m, at });
      else alike.set(key, [{ m, at }]);
    }
    o.children.forEach(walk);
  };
  walk(root);
  alike.forEach((list) => {
    if (list.length < 2) return;
    const all = new THREE.InstancedMesh(list[0].m.geometry, list[0].m.material, list.length);
    list.forEach(({ m, at }, i) => {
      all.setMatrixAt(i, at);
      m.removeFromParent();
    });
    all.computeBoundingSphere();
    all.raycast = () => undefined;
    root.add(all);
  });
}

/** A unit box without the two faces a shelved book never shows: its foot, and the one against the case. `front` is the way its spine looks. */
function bookShape(front: 1 | -1): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const n = g.attributes.normal;
  const keep: number[] = [];
  for (let i = 0; i < g.index!.count; i++) {
    const v = g.index!.getX(i);
    if (n.getY(v) > -0.5 && n.getZ(v) * front > -0.5) keep.push(v);
  }
  g.setIndex(keep);
  g.clearGroups();
  return g;
}

export interface ShelvedBook {
  at: THREE.Matrix4;
  color: THREE.Color;
  /** Which way its spine looks, in its own case. */
  front: 1 | -1;
}

/** The books on the shelves, a stretch of one side of the hall at a time. */
export function shelvedBooks(books: ShelvedBook[], m: THREE.Material): { meshes: THREE.InstancedMesh[]; shapes: THREE.BufferGeometry[] } {
  const shape = { [1]: bookShape(1), [-1]: bookShape(-1) };
  const groups = new Map<string, ShelvedBook[]>();
  books.forEach((b) => {
    const [x, , z] = b.at.elements.slice(12, 15);
    const key = `${b.front} ${x < 0} ${stretchOf(z)}`;
    const list = groups.get(key);
    if (list) list.push(b);
    else groups.set(key, [b]);
  });
  const meshes = [...groups.values()].map((list) => {
    const im = new THREE.InstancedMesh(shape[list[0].front], m, list.length);
    list.forEach((b, i) => {
      im.setMatrixAt(i, b.at);
      im.setColorAt(i, b.color);
    });
    im.computeBoundingSphere();
    im.raycast = () => undefined; // clicks go to the cases' faces, not 24k boxes
    return im;
  });
  return { meshes, shapes: [shape[1], shape[-1]] };
}
