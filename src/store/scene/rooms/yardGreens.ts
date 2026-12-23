import * as THREE from 'three';
import { seeded } from '../campArt';
import { LOOK } from '../garageArt';
import { sprigTex } from '../yardPaint';

let sprig: THREE.MeshLambertMaterial | null = null;
const card = new THREE.PlaneGeometry(1, 1);
// lit evenly from above, like the ground: each sprig's own color says which side of the bush it's on
card.attributes.normal.array.fill(0);
for (let i = 0; i < 4; i++) card.attributes.normal.setXYZ(i, 0, 1, 0);

/**
 * A bush's leaves, kept on their own side of the room's side walls: any that would come out in the room next door are
 * left out, and the dark insides are flattened against the wall. Worked out again whenever the bush moves, and for a
 * copy of one (arrange mode's Copy) too.
 */
class Leaves extends THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial> {
  room: THREE.Object3D | null = null;
  tag = 0;
  grown = new Float32Array();
  private at = new THREE.Matrix4().makeScale(0, 0, 0);

  copy(from: this, recursive?: boolean): this {
    super.copy(from, recursive);
    this.room = from.room;
    this.tag = from.tag;
    this.grown = from.grown;
    return this;
  }

  onBeforeRender = () => {
    if (!this.room) return;
    const inRoom = this.room.matrixWorld.clone().invert();
    const to = inRoom.clone().multiply(this.matrixWorld);
    // (compared loosely: the inverse comes out a hair different each time)
    if (to.elements.every((e, i) => Math.abs(e - this.at.elements[i]) < 1e-4)) return;
    this.at.copy(to);
    const [sin, cos] = [Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)];
    const inside = (p: THREE.Vector3) => p.z * sin - Math.abs(p.x) * cos;
    const p = new THREE.Vector3();
    const leaf = new THREE.Matrix4();
    for (let i = 0; i < this.count; i++) {
      leaf.fromArray(this.grown, i * 16);
      if (inside(p.setFromMatrixPosition(leaf).applyMatrix4(to)) < leaf.getMaxScaleOnAxis() * 0.7) leaf.multiplyScalar(0);
      this.setMatrixAt(i, leaf);
    }
    this.instanceMatrix.needsUpdate = true;
    this.parent?.traverse((m) => {
      if (!(m instanceof THREE.Mesh) || m.userData.leaves !== this.tag) return;
      // (a copy still shares its geometry with the bush it came from)
      if (m.geometry.userData.of !== m.uuid) {
        m.geometry = m.geometry.clone();
        m.geometry.userData = { of: m.uuid };
      }
      const there = inRoom.clone().multiply(m.matrixWorld);
      const back = there.clone().invert();
      const { position, grown } = m.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(grown, i).applyMatrix4(there);
        const over = 0.06 - inside(p);
        if (over > 0) {
          p.x -= Math.sign(p.x) * over * cos;
          p.z += over * sin;
        }
        p.applyMatrix4(back);
        position.setXYZ(i, p.x, p.y, p.z);
      }
      position.needsUpdate = true;
    });
  };
}

/**
 * Real foliage over plain shapes: covers `shapes` (meshes in `parent`) in sprigs of leaves, one draw call. The shapes
 * stay underneath as the dark inside of the bush. Sprigs toward the sun are lighter, those low down and behind darker.
 * `room` is the room it's in, whose side walls it stays inside of.
 */
export function leafy(parent: THREE.Object3D, shapes: THREE.Mesh[], o: { greens: [number, number, number]; sun: THREE.Vector3; seed: number; size?: number; per?: number; room: THREE.Object3D }) {
  const r = seeded(o.seed);
  sprig ??= new THREE.MeshLambertMaterial({ map: sprigTex(), alphaTest: 0.5, side: THREE.DoubleSide, color: new THREE.Color(...LOOK.lit).multiplyScalar(1.12) });
  const [A, B, C] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = new THREE.Vector3();
  const spots: Array<{ p: THREE.Vector3; n: THREE.Vector3 }> = [];
  let low = Infinity;
  let high = -Infinity;
  shapes.forEach((m) => {
    m.updateMatrix();
    const mx = m.matrix.clone();
    for (let q = m.parent; q && q !== parent; q = q.parent) {
      q.updateMatrix();
      mx.premultiply(q.matrix);
    }
    const p = m.geometry.attributes.position;
    const idx = m.geometry.index;
    const count = (idx ? idx.count : p.count) / 3;
    for (let t = 0; t < count; t++) {
      const [a, b, c] = [0, 1, 2].map((k) => (idx ? idx.getX(t * 3 + k) : t * 3 + k));
      A.fromBufferAttribute(p, a).applyMatrix4(mx);
      B.fromBufferAttribute(p, b).applyMatrix4(mx);
      C.fromBufferAttribute(p, c).applyMatrix4(mx);
      n.crossVectors(B.clone().sub(A), C.clone().sub(A));
      const area = n.length() / 2;
      if (area < 1e-6) continue;
      n.normalize();
      if (n.y < -0.75) continue;
      let k = area * (o.per ?? 60);
      k = Math.floor(k) + (r() < k % 1 ? 1 : 0);
      for (let i = 0; i < k; i++) {
        let [u, v] = [r(), r()];
        if (u + v > 1) [u, v] = [1 - u, 1 - v];
        const s = A.clone().addScaledVector(B.clone().sub(A), u).addScaledVector(C.clone().sub(A), v);
        low = Math.min(low, s.y);
        high = Math.max(high, s.y);
        spots.push({ p: s, n: n.clone() });
      }
    }
  });
  const im = new Leaves(card, sprig, spots.length);
  const q = new THREE.Object3D();
  const [dark, mid, lit] = o.greens.map((h) => new THREE.Color(h));
  const col = new THREE.Color();
  const lean = 1.1;
  spots.forEach(({ p, n: nn }, i) => {
    q.position.copy(p).addScaledVector(nn, 0.01 + r() * 0.05);
    q.lookAt(q.position.x + nn.x + (r() - 0.5) * lean, q.position.y + nn.y + (r() - 0.5) * lean, q.position.z + nn.z + (r() - 0.5) * lean);
    q.rotateZ(r() * 6.3);
    q.scale.setScalar((o.size ?? 0.24) * (0.7 + r() * 0.6));
    q.updateMatrix();
    im.setMatrixAt(i, q.matrix);
    const k = Math.max(0, Math.min(1, 0.42 + nn.dot(o.sun) * 0.45 + ((p.y - low) / (high - low || 1) - 0.5) * 0.35 + (r() - 0.5) * 0.35));
    if (k < 0.5) col.copy(dark).lerp(mid, k * 2);
    else col.copy(mid).lerp(lit, k * 2 - 1);
    im.setColorAt(i, col);
  });
  im.frustumCulled = false;
  im.room = o.room;
  im.tag = o.seed;
  im.grown = im.instanceMatrix.array.slice() as typeof im.grown;
  shapes.forEach((m) => {
    // each inside gets its own geometry, with where it started kept beside where it's been flattened to
    m.geometry = m.geometry.clone();
    m.geometry.setAttribute('grown', m.geometry.attributes.position.clone());
    m.userData.leaves = o.seed;
  });
  parent.add(im);
  return im;
}
