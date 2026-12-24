// Redraws a 3D model with far fewer triangles and paints its picture afresh on the new shape, so it looks the same
// from where you stand here. Generated models come with tens of thousands of triangles, each with its own scrap of
// picture, which an ordinary simplifier can't join up. A room is quick to draw when its models have a few thousand.
//
//   npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer sharp watlas three-mesh-bvh
//   node scripts/lighten-models.mjs 6000 public/models/props/adventure-log.glb ...     (triangles to aim for, then files)
//   node scripts/shrink-models.mjs public/models/props/adventure-log.glb ...           (then pack them)
//
// Start from the model as it was made, not a packed one: painting a picture afresh from a squeezed one squeezes it twice.
// Only for props with one mesh and one color picture. Look at it in the store before and after.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import * as watlas from 'watlas';

await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready, watlas.Initialize()]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
/** The new picture's side, in pixels, and how far color runs past each piece's edge. */
const SIDE = 768;
const BLEED = 4;

/** One point per place: corners that differ only in their picture become one, so the shape can be simplified whole. */
const joined = (position, index) => {
  const at = new Map();
  const points = [];
  const remap = new Uint32Array(position.length / 3);
  for (let i = 0; i < remap.length; i++) {
    const p = [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]];
    const key = p.map((v) => Math.round(v * 1e5)).join();
    if (!at.has(key)) {
      at.set(key, points.length / 3);
      points.push(...p);
    }
    remap[i] = at.get(key);
  }
  return { position: new Float32Array(points), index: Uint32Array.from(index, (i) => remap[i]) };
};

/** Cuts the shape into flat pieces and lays them out on one square. */
const unwrapped = (position, index) => {
  const atlas = new watlas.Atlas();
  atlas.addMesh({ vertexPositionData: position, vertexPositionStride: 12, vertexCount: position.length / 3, indexData: index, indexCount: index.length });
  atlas.generate({}, { resolution: SIDE, padding: BLEED, bilinear: true });
  if (atlas.atlasCount !== 1) throw new Error(`the pieces took ${atlas.atlasCount} pictures, not one`);
  const mesh = atlas.getMesh(0);
  const out = { position: new Float32Array(mesh.vertexCount * 3), uv: new Float32Array(mesh.vertexCount * 2), index: new Uint32Array(mesh.indexCount) };
  mesh.getIndexArray(out.index);
  for (let i = 0; i < mesh.vertexCount; i++) {
    const v = mesh.getVertex(i);
    out.position.set(position.subarray(v.xref * 3, v.xref * 3 + 3), i * 3);
    out.uv.set([v.uv[0] / atlas.width, v.uv[1] / atlas.height], i * 2);
  }
  atlas.delete();
  return out;
};

const [goal, ...files] = process.argv.slice(2);
for (const file of files) {
  const doc = await io.readBinary(readFileSync(file));
  await doc.transform(dequantize());
  const root = doc.getRoot();
  const [prim, ...rest] = root.listMeshes().flatMap((m) => m.listPrimitives());
  const picture = prim?.getMaterial()?.getBaseColorTexture();
  if (rest.length || !picture) {
    console.log(`${file}: left alone (needs one mesh with one picture)`);
    continue;
  }
  const was = { position: Float32Array.from(prim.getAttribute('POSITION').getArray()), uv: Float32Array.from(prim.getAttribute('TEXCOORD_0').getArray()), index: Uint32Array.from(prim.getIndices().getArray()) };
  const whole = joined(was.position, was.index);
  const [fewer, error] = MeshoptSimplifier.simplify(whole.index, whole.position, 3, Number(goal) * 3, 0.02, []);
  const now = unwrapped(whole.position, fewer);

  // ---- paint: every pixel of the new picture takes the color of the old model at the same place
  const { data: old, info } = await sharp(picture.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const colorAt = (u, v) => {
    const x = Math.min(info.width - 1, Math.max(0, Math.floor((u - Math.floor(u)) * info.width)));
    const y = Math.min(info.height - 1, Math.max(0, Math.floor((v - Math.floor(v)) * info.height)));
    return (y * info.width + x) * 3;
  };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(was.position, 3));
  geo.setIndex(new THREE.BufferAttribute(was.index, 1));
  const bvh = new MeshBVH(geo);
  geo.computeBoundingSphere();
  const reach = geo.boundingSphere.radius * 0.03;
  const [a, b, c, na, p, q, n, bary] = Array.from({ length: 8 }, () => new THREE.Vector3());
  const corner = (out, i) => out.fromArray(was.position, i * 3);
  const ray = new THREE.Ray();
  /** The old triangle nearest p that faces the same way, or just the nearest. */
  const under = () => {
    let best = null;
    for (const way of [1, -1]) {
      ray.direction.copy(n).multiplyScalar(-way);
      ray.origin.copy(p).addScaledVector(n, way * reach * 1e-3);
      for (const hit of bvh.raycast(ray, THREE.DoubleSide)) {
        if (hit.distance > reach || (best && hit.distance >= best.distance)) continue;
        if (hit.face.normal.dot(n) < 0.2) continue;
        best = hit;
      }
    }
    if (best) return { tri: best.faceIndex, point: best.point };
    const near = bvh.closestPointToPoint(p);
    return { tri: near.faceIndex, point: near.point };
  };
  const paint = Buffer.alloc(SIDE * SIDE * 3);
  const done = new Uint8Array(SIDE * SIDE);
  for (let t = 0; t < now.index.length; t += 3) {
    const [i, j, k] = now.index.subarray(t, t + 3);
    a.fromArray(now.position, i * 3);
    b.fromArray(now.position, j * 3);
    c.fromArray(now.position, k * 3);
    n.subVectors(b, a).cross(na.subVectors(c, a)).normalize();
    const uv = [i, j, k].map((v) => [now.uv[v * 2] * SIDE - 0.5, now.uv[v * 2 + 1] * SIDE - 0.5]);
    const area = (uv[1][0] - uv[0][0]) * (uv[2][1] - uv[0][1]) - (uv[2][0] - uv[0][0]) * (uv[1][1] - uv[0][1]);
    if (!area) continue;
    const span = [0, 1].map((e) => [Math.max(0, Math.floor(Math.min(...uv.map((v) => v[e])) - 1)), Math.min(SIDE - 1, Math.ceil(Math.max(...uv.map((v) => v[e])) + 1))]);
    for (let y = span[1][0]; y <= span[1][1]; y++)
      for (let x = span[0][0]; x <= span[0][1]; x++) {
        const wb = ((x - uv[0][0]) * (uv[2][1] - uv[0][1]) - (uv[2][0] - uv[0][0]) * (y - uv[0][1])) / area;
        const wc = ((uv[1][0] - uv[0][0]) * (y - uv[0][1]) - (x - uv[0][0]) * (uv[1][1] - uv[0][1])) / area;
        const wa = 1 - wb - wc;
        if (Math.min(wa, wb, wc) < -1e-4 || done[y * SIDE + x]) continue;
        p.set(0, 0, 0).addScaledVector(a, wa).addScaledVector(b, wb).addScaledVector(c, wc);
        const { tri, point } = under();
        const [r, s, u] = was.index.subarray(tri * 3, tri * 3 + 3);
        THREE.Triangle.getBarycoord(point, corner(q, r).clone(), corner(q, s).clone(), corner(q, u).clone(), bary);
        const from = colorAt(was.uv[r * 2] * bary.x + was.uv[s * 2] * bary.y + was.uv[u * 2] * bary.z, was.uv[r * 2 + 1] * bary.x + was.uv[s * 2 + 1] * bary.y + was.uv[u * 2 + 1] * bary.z);
        old.copy(paint, (y * SIDE + x) * 3, from, from + 3);
        done[y * SIDE + x] = 1;
      }
  }
  // run each piece's color past its edge, so no gaps show along the cuts
  for (let pass = 0; pass < BLEED * 2; pass++) {
    const edge = [];
    for (let i = 0; i < done.length; i++) {
      if (done[i]) continue;
      const x = i % SIDE;
      const by = [x && i - 1, x < SIDE - 1 && i + 1, i - SIDE, i + SIDE].find((o) => o !== false && done[o]);
      if (by !== undefined) edge.push([i, by]);
    }
    edge.forEach(([i, by]) => paint.copy(paint, i * 3, by * 3, by * 3 + 3));
    edge.forEach(([i]) => (done[i] = 1));
  }

  // ---- put it back in the same file, under the same names
  prim.listSemantics().forEach((s) => prim.setAttribute(s, null));
  const buffer = root.listBuffers()[0];
  prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(now.position).setBuffer(buffer));
  prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(now.uv).setBuffer(buffer));
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(now.index).setBuffer(buffer));
  picture.setImage(await sharp(paint, { raw: { width: SIDE, height: SIDE, channels: 3 } }).png().toBuffer()).setMimeType('image/png');
  await doc.transform(prune({ keepAttributes: true, keepLeaves: true }));
  writeFileSync(file, await io.writeBinary(doc));
  console.log(`${path.basename(file)}: ${was.index.length / 3} triangles, now ${now.index.length / 3} (off by at most ${(error * 100).toFixed(2)}% of its size)`);
}
