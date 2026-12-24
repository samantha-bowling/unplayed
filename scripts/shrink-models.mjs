// Makes the store's 3D models (public/models) smaller to download, without changing how they look here.
//
//   npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer sharp
//   node scripts/shrink-models.mjs                      every model that hasn't been through it yet
//   node scripts/shrink-models.mjs public/models/props/new.glb ...
//
// - Pictures become WebP.
// - Maps the store never reads go: it lights every textured model with its color picture alone (ps1Material.ts).
// - Normals go from props, which are lit face by face (`flat`), so corners that differed only by normal become one.
//   The clerks and models with no picture are lit smoothly and keep theirs.
// - Points are rounded to about 1/30,000 of the model's size and the lot is packed (meshopt). They stay floats:
//   a good deal of code cuts and bends these models once they're loaded.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, prune, reorder, resample, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const quiet = { debug() {}, info() {}, warn: console.warn, error: console.error };

const ROOT = 'public/models';
const given = process.argv.slice(2);
const files = given.length ? given : readdirSync(ROOT, { recursive: true }).filter((f) => f.endsWith('.glb')).map((f) => path.join(ROOT, f));

/** Rounds floats to a power of two, so most of each number is zeros and packs small. */
const round = (accessor, step) => {
  const a = accessor?.getArray();
  if (a instanceof Float32Array) accessor.setArray(a.map((v) => Math.round(v / step) * step));
};

/**
 * The smallest WebP you can't tell from the picture up close (busy ones, like a rack of snacks, need more).
 * Faces skip straight to the last step: ordinary WebP leaves faint blotches of color in skin.
 */
const webp = async (image, face) => {
  const pixels = (b) => sharp(b).ensureAlpha().raw().toBuffer();
  const want = await pixels(image);
  for (const quality of face ? [] : [90, 95, 98]) {
    const out = await sharp(image).webp({ quality, smartSubsample: true, effort: 6 }).toBuffer();
    const got = await pixels(out);
    let off = 0;
    for (let i = 0; i < want.length; i++) off += Math.abs(want[i] - got[i]);
    if (off / (want.length * 0.75) < 2.5) return out;
  }
  return sharp(image).webp({ nearLossless: true, quality: 60, effort: 6 }).toBuffer();
};

let [was, now] = [0, 0];
for (const file of files.sort()) {
  const before = readFileSync(file);
  const doc = await io.readBinary(before);
  doc.setLogger(quiet);
  const root = doc.getRoot();
  if (root.listExtensionsUsed().some((e) => e.extensionName === EXTMeshoptCompression.EXTENSION_NAME)) continue; // done already

  for (const m of root.listMaterials()) {
    if (!m.getBaseColorTexture()) continue;
    m.setNormalTexture(null).setOcclusionTexture(null).setEmissiveTexture(null).setMetallicRoughnessTexture(null);
    m.listExtensions().forEach((e) => m.setExtension(e.extensionName, null));
  }
  const smooth = root.listSkins().length > 0;
  for (const p of root.listMeshes().flatMap((m) => m.listPrimitives())) {
    const position = p.getAttribute('POSITION');
    const [lo, hi] = [position.getMin([]), position.getMax([])];
    round(position, 2 ** Math.floor(Math.log2(Math.max(...hi.map((v, i) => v - lo[i])) / 30000)));
    round(p.getAttribute('TEXCOORD_0'), 2 ** -14);
    p.setAttribute('TANGENT', null);
    if (!smooth && p.getMaterial()?.getBaseColorTexture()) p.setAttribute('NORMAL', null);
    round(p.getAttribute('NORMAL'), 2 ** -10);
  }
  await doc.transform(
    // (never materials or nodes: the store finds some by name)
    dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE] }),
    prune({ keepAttributes: true, keepLeaves: true, keepSolidTextures: true }),
    resample(),
    weld(),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
  );
  for (const t of root.listTextures()) {
    const small = await webp(t.getImage(), smooth);
    if (small.length >= t.getImage().length) continue;
    t.setImage(small).setMimeType('image/webp');
    doc.createExtension(EXTTextureWebP).setRequired(true);
  }
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  const after = await io.writeBinary(doc);
  was += before.length;
  now += Math.min(before.length, after.length);
  if (after.length >= before.length) {
    console.log(`${file}: left alone`);
    continue;
  }
  writeFileSync(file, after);
  console.log(`${file}: ${Math.round(before.length / 1024)} KB, now ${Math.round(after.length / 1024)} KB`);
}
console.log(`${(was / 1e6).toFixed(1)} MB, now ${(now / 1e6).toFixed(1)} MB`);
