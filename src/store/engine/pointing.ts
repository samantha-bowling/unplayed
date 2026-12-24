import * as THREE from 'three';

/**
 * Working out what the pointer is on, kept quick. three.js tries a ray against every triangle of whatever it might be
 * on, and a near miss is tried at eight more points round it: with a clerk (30,000 triangles, each bent by the bones
 * first) or a big prop in front of you, moving the mouse could hold a frame for a tenth of a second or more.
 */

/** Triangles looked at together, and how few it takes for a shape not to be worth sorting. */
const SPAN = 48;
const SMALL = 480;

interface Spans {
  /** min x, y, z then max x, y, z of each span, in the shape's own frame. */
  box: Float32Array;
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  version: number;
}
const known = new WeakMap<THREE.BufferGeometry, Spans>();

const versionOf = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => ('data' in a ? a.data.version : a.version);

/** A box round every SPAN triangles: models list neighbors together, so each is a small patch. */
function spansOf(g: THREE.BufferGeometry, triangles: number): Spans {
  const position = g.attributes.position;
  const had = known.get(g);
  if (had && had.position === position && had.version === versionOf(position)) return had;
  const n = Math.ceil(triangles / SPAN);
  const box = new Float32Array(n * 6);
  for (let s = 0; s < n; s++) {
    let [x0, y0, z0, x1, y1, z1] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = s * SPAN * 3; i < Math.min(triangles, (s + 1) * SPAN) * 3; i++) {
      const v = g.index ? g.index.getX(i) : i;
      const x = position.getX(v);
      const y = position.getY(v);
      const z = position.getZ(v);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    box.set([x0, y0, z0, x1, y1, z1], s * 6);
  }
  const spans = { box, position, version: versionOf(position) };
  known.set(g, spans);
  return spans;
}

const everyTriangle = THREE.Mesh.prototype.raycast;
const inverse = new THREE.Matrix4();
const ray = new THREE.Ray();
const sphere = new THREE.Sphere();
const patch = new THREE.Box3();

/** The same answers as three's own, from only the patches of the shape that the ray goes through. */
function raycastMesh(this: THREE.Mesh, raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
  const g = this.geometry;
  const triangles = Math.floor((g.index?.count ?? g.attributes.position?.count ?? 0) / 3);
  const bends = this.morphTargetInfluences && Object.keys(g.morphAttributes).length;
  if (triangles < SMALL || bends || g.drawRange.start || g.drawRange.count !== Infinity) return everyTriangle.call(this, raycaster, hits);
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (!raycaster.ray.intersectsSphere(sphere.copy(g.boundingSphere!).applyMatrix4(this.matrixWorld))) return;
  ray.copy(raycaster.ray).applyMatrix4(inverse.copy(this.matrixWorld).invert());
  const { box } = spansOf(g, triangles);
  const through: Array<[number, number]> = [];
  for (let s = 0; s < box.length / 6; s++) {
    patch.min.fromArray(box, s * 6);
    patch.max.fromArray(box, s * 6 + 3);
    if (!ray.intersectsBox(patch)) continue;
    const last = through[through.length - 1];
    if (last?.[1] === s) last[1] = s + 1;
    else through.push([s, s + 1]);
  }
  for (const [a, b] of through) {
    g.setDrawRange(a * SPAN * 3, (b - a) * SPAN * 3);
    everyTriangle.call(this, raycaster, hits);
  }
  g.setDrawRange(0, Infinity);
}

/** How thick a clerk is round each bone, in meters, by the bone's name. Fingers come with the hand. */
const THICK: Array<[RegExp, number]> = [
  [/thumb|index|middle|ring|pinky|eye|_end/i, 0],
  [/hips|spine/i, 0.19],
  [/neck|shoulder/i, 0.1],
  [/head/i, 0.14],
  [/upleg/i, 0.12],
  [/leg|foot|toe/i, 0.09],
  [/arm|hand/i, 0.075],
];
const thickness = (name: string) => THICK.find(([like]) => like.test(name))?.[1] ?? 0;
/** How far past the bone the skull's middle is, along the way the neck runs. */
const SKULL = 0.1;

const from = new THREE.Vector3();
const to = new THREE.Vector3();
const near = new THREE.Vector3();

/** A clerk, by the bones: near enough for pointing at someone, whatever they're doing, and it costs next to nothing. */
function raycastClerk(this: THREE.SkinnedMesh, raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
  let best = Infinity;
  const point = new THREE.Vector3();
  for (const bone of this.skeleton.bones) {
    const r = thickness(bone.name);
    if (!r || !(bone.parent as THREE.Bone | null)?.isBone) continue;
    from.setFromMatrixPosition(bone.parent!.matrixWorld);
    to.setFromMatrixPosition(bone.matrixWorld);
    if (/head$/i.test(bone.name)) to.addScaledVector(near.subVectors(to, from).normalize(), SKULL);
    if (raycaster.ray.distanceSqToSegment(from, to, near) > r * r) continue;
    const distance = Math.max(0, near.distanceTo(raycaster.ray.origin) - r);
    if (distance >= best) continue;
    best = distance;
    point.copy(near);
  }
  if (best < Infinity && best >= raycaster.near && best <= raycaster.far) hits.push({ distance: best, point, object: this });
}

/** From here on, pointing at anything goes this way. */
export function quickPointing() {
  THREE.Mesh.prototype.raycast = raycastMesh;
  THREE.SkinnedMesh.prototype.raycast = raycastClerk;
}
