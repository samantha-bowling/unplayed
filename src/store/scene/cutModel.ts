import * as THREE from 'three';

/** Cutting a one-piece model in two, so part of it can move (a door on a fridge that came as a single mesh). */

/** A corner: position, then normal. */
type Corner = [number, number, number, number, number, number];
type Tri = [Corner, Corner, Corner];
/** The side of a flat cut to take: axis 0 to 2, and everything above (`more`) or below `at`. */
export type Side = { axis: 0 | 1 | 2; at: number; more: boolean };

const mix = (a: Corner, b: Corner, k: number) => a.map((v, i) => v + (b[i] - v) * k) as Corner;

/** One triangle against one flat cut: the pieces on the side asked for, and the pieces left over. */
function slice(t: Tri, s: Side): [Tri[], Tri[]] {
  const d = t.map((c) => (s.more ? c[s.axis] - s.at : s.at - c[s.axis]));
  if (d.every((v) => v >= 0)) return [[t], []];
  if (d.every((v) => v <= 0)) return [[], [t]];
  const sides: [Corner[], Corner[]] = [[], []];
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    if (d[i] >= 0) sides[0].push(t[i]);
    if (d[i] <= 0) sides[1].push(t[i]);
    if (d[i] * d[j] < 0) {
      const at = mix(t[i], t[j], d[i] / (d[i] - d[j]));
      sides[0].push(at);
      sides[1].push(at);
    }
  }
  return sides.map((p) => p.slice(2).map((c, i) => [p[0], p[i + 1], c] as Tri)) as [Tri[], Tri[]];
}

/** Split triangles by the region where every side holds: what's in it, and everything else. */
function split(tris: Tri[], region: Side[]) {
  const outside: Tri[] = [];
  let inside = tris;
  for (const s of region) {
    const next: Tri[] = [];
    for (const t of inside) {
      const [a, b] = slice(t, s);
      next.push(...a);
      outside.push(...b);
    }
    inside = next;
  }
  return { inside, outside };
}

const build = (tris: Tri[]) => {
  const pos = new Float32Array(tris.length * 9);
  const nor = new Float32Array(tris.length * 9);
  tris.forEach((t, i) =>
    t.forEach((c, k) => {
      pos.set(c.slice(0, 3), i * 9 + k * 3);
      nor.set(c.slice(3), i * 9 + k * 3);
    }),
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
};

/**
 * Cut the region `part` out of a model, after `into` moves it into the space the cut is measured in. Anything in
 * `drop` is thrown away (the front of a body you're about to look inside). Texture coordinates aren't kept.
 */
export function cutModel(geo: THREE.BufferGeometry, into: THREE.Matrix4, part: Side[], drop: Side[]) {
  const src = geo.index ? geo.toNonIndexed() : geo;
  if (!src.getAttribute('normal')) src.computeVertexNormals();
  const p = src.getAttribute('position');
  const n = src.getAttribute('normal');
  const nm = new THREE.Matrix3().getNormalMatrix(into);
  const v = new THREE.Vector3();
  const corner = (i: number): Corner => {
    v.fromBufferAttribute(p, i).applyMatrix4(into);
    const at = [v.x, v.y, v.z] as const;
    v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
    return [...at, v.x, v.y, v.z];
  };
  const tris: Tri[] = [];
  for (let i = 0; i + 2 < p.count; i += 3) tris.push([corner(i), corner(i + 1), corner(i + 2)]);
  if (src !== geo) src.dispose();
  const { inside, outside } = split(tris, part);
  return { part: build(inside), rest: build(split(outside, drop).outside) };
}
