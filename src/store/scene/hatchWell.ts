import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../engine/textures';
import { seeded } from '../lib/picker';
import { STAIR_PAINT } from './moonStairs';

/**
 * What you see through the open hatch in the Rotunda's floor: the top of the studio's steel stair (moonStairs.ts)
 * going down to the moon, its work lamps lit, and the gray dust a long way under it.
 *
 * The Rotunda's floor is one solid piece, so the hole is a trick in three steps, all drawn before the rest of the room:
 * a black square, the stair (each pixel kept only if you're looking at it through the hatch), and an unseen lid a hair
 * above the floor. The floor is then behind the lid, so it leaves the hole alone; whatever's in front still covers it.
 */
const RISE = 0.19;
const RUN = 0.22;
const STEPS = 13;
const DEEP = 4.4;

export function hatchWell(size: number) {
  const group = new THREE.Group();
  group.visible = false;
  const half = size / 2;
  const mats: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const hatchAt = { value: new THREE.Vector3() };
  /** Kept only where the line from your eye crosses the floor inside the hatch. */
  const throughHatch = <M extends THREE.Material>(m: M) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.hatchAt = hatchAt;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWell;').replace('#include <project_vertex>', '#include <project_vertex>\nvWell = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWell;\nuniform vec3 hatchAt;').replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        vec3 ray = vWell - cameraPosition;
        vec2 cross0 = abs(cameraPosition.xz + ray.xz * ((hatchAt.y - cameraPosition.y) / min(ray.y, -0.0001)) - hatchAt.xz);
        if (max(cross0.x, cross0.y) > ${half.toFixed(3)}) discard;`,
      );
    };
    mats.push(m);
    return m;
  };

  // 1: the hole
  const square = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
  geos.push(square);
  const holeM = new THREE.MeshBasicMaterial({ color: 0x030306, depthWrite: false, fog: false });
  mats.push(holeM);
  const hole = new THREE.Mesh(square, holeM);
  hole.renderOrder = -13;
  group.add(hole);

  // 2: the stair, going down away from where you come up, bright near the lamps and fading into the dark
  const parts: THREE.BufferGeometry[] = [];
  const c = new THREE.Color();
  const put = (g: THREE.BufferGeometry, paint: number, x: number, y: number, z: number, rz = 0) => {
    const f = g.index ? g.toNonIndexed() : g;
    f.applyMatrix4(new THREE.Matrix4().makeRotationZ(rz).setPosition(x, y, z));
    const N = f.attributes.normal;
    const P = f.attributes.position;
    const col = new Float32Array(N.count * 3);
    for (let i = 0; i < N.count; i++) {
      const day = Math.max(0, 1 + P.getY(i) / 1.1); // daylight from the Rotunda, gone a few steps down
      const lamp = 0.62 - 0.05 * Math.max(0, -P.getY(i) - 1);
      c.set(paint).multiplyScalar((lamp + 0.55 * day) * (0.5 + 0.5 * Math.max(0, N.getY(i)) + 0.18 * N.getX(i) + 0.1 * Math.abs(N.getZ(i))));
      col.set([c.r, c.g, c.b], i * 3);
    }
    f.setAttribute('color', new THREE.BufferAttribute(col, 3));
    f.deleteAttribute('normal');
    f.deleteAttribute('uv');
    parts.push(f);
  };
  const box = (w: number, h: number, d: number, paint: number, x: number, y: number, z: number, rz = 0) => put(new THREE.BoxGeometry(w, h, d), paint, x, y, z, rz);
  const { FRAME, GRATE, SAFETY, RAIL, DARK } = STAIR_PAINT;
  const W = size - 0.24;
  const top = half - 0.1;
  for (let i = 0; i < STEPS; i++) {
    const x = top - i * RUN;
    const y = -0.16 - i * RISE;
    // grating in a frame, with a painted nose, like the rest of the way down
    box(0.036, 0.05, W, SAFETY, x - RUN + 0.018, y, 0);
    for (let k = 0; k < 4; k++) box(0.02, 0.028, W, GRATE, x - 0.032 - k * 0.042, y + 0.008, 0);
    [-W / 2 + 0.02, 0, W / 2 - 0.02].forEach((z) => box(RUN, 0.024, 0.035, FRAME, x - RUN / 2, y - 0.004, z));
  }
  const slope = Math.atan2(RISE, RUN);
  const long = STEPS * Math.hypot(RUN, RISE);
  const mid = [top - (STEPS * RUN) / 2, -0.16 - (STEPS * RISE) / 2];
  [-1, 1].forEach((s) => {
    const z = s * (W / 2 + 0.03);
    box(long, 0.2, 0.03, FRAME, mid[0], mid[1], z, slope);
    box(long, 0.03, 0.08, 0x8a94b4, mid[0] - 0.07, mid[1] + 0.09, z, slope);
    // the rails come up as far as the floor and no further, so the lid can shut
    put(new THREE.CylinderGeometry(0.026, 0.026, long - 1.3, 10).rotateZ(Math.PI / 2), RAIL, mid[0] - 0.5, mid[1] + 0.33, z, slope);
    for (let i = 5; i < STEPS; i += 2) box(0.034, 0.72, 0.034, RAIL, top - i * RUN - 0.1, -0.16 - i * RISE + 0.36, z);
    // the floor's own thickness, in marble, and the joists it sits on
    box(size, 0.1, 0.02, 0xd8ccb4, 0, -0.05, s * (half - 0.004));
    box(size, 0.09, 0.05, DARK, 0, -0.15, s * (half + 0.02));
    box(0.02, 0.1, size, 0xc4b8a0, s * (half - 0.004), -0.05, 0);
    box(0.05, 0.09, size, DARK, s * (half + 0.02), -0.15, 0);
  });
  const steelG = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  geos.push(steelG);
  const steel = new THREE.Mesh(steelG, throughHatch(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
  steel.renderOrder = -12;

  // the ground, a long way down: dust, craters and somebody's footprints in a pool of film light
  const dust = canvasTexture(128, 128, (g, w, h) => {
    const rnd = seeded(69);
    px(g, '#04040a', 0, 0, w, h);
    const pool = g.createRadialGradient(60, 64, 6, 64, 64, 62);
    pool.addColorStop(0, '#b9bac4');
    pool.addColorStop(0.6, '#77788a');
    pool.addColorStop(1, 'rgba(4,4,10,0)');
    g.fillStyle = pool;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) {
      const x = 18 + rnd() * 92;
      const y = 18 + rnd() * 92;
      const rad = 1.5 + rnd() * rnd() * 9;
      g.fillStyle = 'rgba(12,12,24,.5)';
      g.beginPath();
      g.ellipse(x, y, rad, rad * 0.9, 0, 0, 7);
      g.fill();
      g.strokeStyle = 'rgba(230,230,240,.5)';
      g.beginPath();
      g.arc(x, y, rad, 0.3, 2.6);
      g.stroke();
    }
    for (let i = 0; i < 12; i++) px(g, 'rgba(14,14,26,.7)', 28 + i * 6, 58 + (i % 2) * 4 + i * 0.8, 3, 2);
  });
  const groundG = new THREE.PlaneGeometry(13, 11).rotateX(-Math.PI / 2);
  geos.push(groundG);
  const ground = new THREE.Mesh(groundG, throughHatch(new THREE.MeshBasicMaterial({ map: dust, fog: false })));
  ground.position.set(-3, -DEEP, 0);
  ground.renderOrder = -12;

  // the string of work lamps, down the far side
  const lamps = [3, 5, 8, 11].map((i) => new THREE.Vector3(top - i * RUN - 0.05, -0.16 - i * RISE + 0.44, -W / 2 + 0.02));
  const bulbG = mergeGeometries(lamps.map((p) => new THREE.SphereGeometry(0.036, 10, 8).translate(p.x, p.y, p.z)))!;
  geos.push(bulbG);
  const bulbs = new THREE.Mesh(bulbG, throughHatch(new THREE.MeshBasicMaterial({ color: 0xfff0c0, fog: false })));
  bulbs.renderOrder = -12;
  group.add(steel, ground, bulbs);

  // 3: the unseen lid
  const capM = new THREE.MeshBasicMaterial({ colorWrite: false });
  mats.push(capM);
  const cap = new THREE.Mesh(square, capM);
  cap.position.y = 0.006;
  cap.renderOrder = -11;
  group.add(cap);
  // (the lid takes the click: click the hole again to go down)
  [hole, steel, ground, bulbs].forEach((m) => (m.raycast = () => undefined));

  return {
    group,
    /** Shown only while the lid's up. */
    show(on: boolean) {
      group.visible = on;
      if (on) group.getWorldPosition(hatchAt.value);
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      dust.dispose();
    },
  };
}
