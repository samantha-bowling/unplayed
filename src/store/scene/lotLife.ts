import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { playClip } from '../engine/placeSound';
import { canvasTexture } from '../engine/textures';
import type { Phase } from '../engine/timeOfDay';
import { sfx } from '../engine/sfx';
import { createMiles, whereabouts, type Step } from './miles';

/**
 * What goes on in the parking lot while nobody is going in: a puddle with the sign in it, birds on the wires by day,
 * moths round the lamp after dark, a parked hatchback, and Miles (miles.ts), who sits on the returns box until he'd rather be inside.
 */

/** Who's out: birds keep daylight hours, moths don't. */
const BIRDS_OUT: Record<Phase, boolean> = { night: false, dawn: true, day: true, dusk: true };
const MOTHS_OUT: Record<Phase, boolean> = { night: true, dawn: false, day: false, dusk: true };
/** The store's room is painted light (storeThroughGlass.ts); this is how much of it falls on a cat in the window. */
const SHOP_LIGHT: Record<Phase, number> = { night: 2.6, dusk: 1.7, dawn: 1.2, day: 1 };

// ---- the puddle

/** What the puddle has to reflect: the sky and wall for the hour, and how brightly the sign and windows burn. */
export interface PuddleLook {
  sky: THREE.ColorRepresentation;
  wall: THREE.ColorRepresentation;
  lot: THREE.ColorRepresentation;
  sign: number;
  glow: THREE.ColorRepresentation;
}

/**
 * A mirror you can afford: the storefront is one flat plane from out here, so each point of the water works out where
 * its reflected line of sight lands on that plane and paints what's there (letters, lit windows, wall or sky).
 */
export function buildPuddle(word: THREE.Texture, wordBox: { x: number; y: number; w: number; h: number; z: number }) {
  const uniforms = {
    uWord: { value: word },
    uBox: { value: new THREE.Vector4(wordBox.x, wordBox.y, wordBox.w, wordBox.h) },
    uPlane: { value: wordBox.z },
    uSky: { value: new THREE.Color() },
    uWall: { value: new THREE.Color() },
    uLot: { value: new THREE.Color() },
    uGlow: { value: new THREE.Color() },
    uSign: { value: 1 },
    uTime: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: 'varying vec3 vW; varying vec2 vUv; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      uniform sampler2D uWord; uniform vec4 uBox; uniform float uPlane; uniform float uSign; uniform float uTime;
      uniform vec3 uSky; uniform vec3 uWall; uniform vec3 uLot; uniform vec3 uGlow;
      varying vec3 vW; varying vec2 vUv;
      void main() {
        // the water's edge: three pools run together
        vec2 p = vUv * 2.0 - 1.0;
        float edge = 1.0 - length(p * vec2(1.0, 1.25));
        edge = max(edge, 0.62 - length((p - vec2(-0.62, 0.28)) * vec2(1.0, 1.1)) * 1.5);
        edge = max(edge, 0.5 - length((p - vec2(0.66, -0.3)) * vec2(0.9, 1.2)) * 1.4);
        edge += sin(p.x * 9.0 + 1.0) * 0.035 + sin(p.y * 13.0 + p.x * 5.0) * 0.03;
        if (edge < 0.0) discard;
        vec3 dir = normalize(vW - cameraPosition);
        // a breath of wind on the water
        float ripple = sin(vW.z * 26.0 + uTime * 1.7) * 0.012 + sin(vW.x * 11.0 - uTime * 1.1 + vW.z * 17.0) * 0.008;
        vec3 r = vec3(dir.x + ripple * 0.6, -dir.y + ripple * 0.5, dir.z);
        vec3 c = uSky;
        if (r.z < -0.001) {
          float k = (uPlane - vW.z) / r.z;
          // (stretched upright, as wet ground does, so the sign lands in the water from where you stand)
          vec2 hit = vW.xy + r.xy * vec2(1.0, 1.85) * k;
          if (hit.y < 5.0) {
            c = uWall * (0.75 + 0.1 * hit.y);
            float win = step(1.6, abs(hit.x)) * step(abs(hit.x), 6.2) + step(abs(hit.x), 0.95);
            c = mix(c, uGlow, win * step(0.3, hit.y) * step(hit.y, 2.6));
          }
          vec2 t = (hit - uBox.xy) / uBox.zw + 0.5;
          if (t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) {
            vec4 s = texture2D(uWord, t);
            c = mix(c, s.rgb, s.a * uSign);
          }
        }
        // more mirror the lower you look across it; wet asphalt shows through the rest
        float f = mix(0.35, 0.95, pow(1.0 - clamp(-dir.y, 0.0, 1.0), 3.0));
        gl_FragColor = vec4(mix(uLot * 0.35, c, f), edge < 0.05 ? 0.55 : 0.92);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.5), material);
  mesh.rotation.x = -Math.PI / 2;
  return {
    mesh,
    look(l: PuddleLook) {
      uniforms.uSky.value.set(l.sky);
      uniforms.uWall.value.set(l.wall);
      uniforms.uLot.value.set(l.lot);
      uniforms.uGlow.value.set(l.glow);
      uniforms.uSign.value = l.sign;
    },
    update: (t: number) => (uniforms.uTime.value = t),
  };
}

// ---- birds on the wires

/** How far along its startled loop a bird is (0..1), as an offset from its place on the wire. */
export function flight(u: number, seed: number): [number, number, number] {
  const out = Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
  return [Math.sin(u * Math.PI * 2 + seed) * 3 * out + (seed - 2) * 1.6 * out, out * (4 + (seed % 3)), out * -3];
}

function buildBirds(spots: Array<[number, number, number]>, reduce: boolean) {
  const group = new THREE.Group();
  const feather = new THREE.MeshLambertMaterial({ color: 0x3a3644, flatShading: true });
  const beak = new THREE.MeshLambertMaterial({ color: 0xd89a3a, flatShading: true });
  const birds = spots.map((at, i) => {
    const b = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 5), feather);
    body.scale.set(0.85, 1, 1.15);
    body.position.y = 0.14;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), feather);
    head.position.set(0, 0.32, 0.09);
    const bill = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 4), beak);
    bill.rotation.x = Math.PI / 2;
    bill.position.set(0, 0.31, 0.2);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.24), feather);
    tail.position.set(0, 0.06, -0.22);
    tail.rotation.x = 0.5;
    const wings = [-1, 1].map((s) => {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.17).translate(s * 0.17, 0, 0), feather);
      w.position.set(s * 0.08, 0.2, 0);
      b.add(w);
      return { w, s };
    });
    b.add(body, head, bill, tail);
    b.position.set(...at);
    b.rotation.y = i % 3 ? 0.4 - i * 0.2 : -1.1;
    group.add(b);
    return { b, wings, head, at, seed: i, turn: 0, facing: b.rotation.y };
  });
  let away = -1; // seconds since they were startled
  const GONE = 9;
  return {
    group,
    startle() {
      if (away >= 0) return false;
      away = 0;
      return true;
    },
    update(dt: number, t: number) {
      if (!group.visible) {
        away = -1;
        return;
      }
      if (away >= 0 && (away += dt) > GONE + 1) away = -1;
      birds.forEach((o) => {
        const u = away < 0 ? 0 : Math.min(1, Math.max(0, (away - o.seed * 0.09) / (GONE - 0.5)));
        const up = u > 0 && u < 1;
        const [x, y, z] = reduce ? [0, 0, 0] : flight(u, o.seed);
        o.b.position.set(o.at[0] + x, o.at[1] + y, o.at[2] + z);
        o.wings.forEach(({ w, s }) => (w.rotation.z = up && !reduce ? s * Math.sin(t * 26 + o.seed) * 0.9 : s * -1.35));
        if (up && !reduce) {
          const [nx, , nz] = flight(u + 0.01, o.seed);
          o.b.rotation.y = Math.atan2(nx - x, nz - z);
        } else {
          o.b.rotation.y = o.facing;
          // sitting birds look about in little jerks
          if (!reduce && Math.random() < dt * 0.7) o.turn = (Math.random() - 0.5) * 2;
          o.head.position.x = o.turn * 0.03;
          o.head.rotation.y = o.turn;
        }
      });
    },
  };
}

// ---- Miles's rounds

/** His way through the left-hand door once it's open: there's a lot of him, so it opens nearly all the way. */
const DOOR_X = -0.36;
const WALK_Y = 0.18;
/** The returns box's lid tips up toward the lot. */
const BOX_SLOPE = 0.145;
/** Where he lands beside it. */
const OFF_THE_BOX: [number, number, number] = [0.95, WALK_Y, 1.75];
/** The step in the left window, between the demo machine and the big boxes, looking out. */
const WINDOW_SEAT: [number, number, number] = [-4.08, 0.49, -0.76];
/** The floor behind the window, clear of the step in front of it. */
const BEHIND: [number, number] = [-4.08, -1.6];

/** Down off the returns box, over to the door, in by the front door and up into the window. */
export function milesGoesIn(nudge: (open: boolean) => void, crossed: () => void): Step[] {
  return [
    { hop: OFF_THE_BOX },
    { go: [0.1, 1.25] },
    { go: [DOOR_X, 0.6] },
    // he sits and looks at the door until it's his idea
    { rest: 'sit', secs: 2.6, face: Math.PI },
    { then: () => nudge(true) },
    { go: [DOOR_X, -1.4] },
    { then: () => (nudge(false), crossed()) },
    { go: BEHIND },
    { hop: WINDOW_SEAT },
    { rest: 'sit', secs: 26, face: 0.15 },
    { rest: 'lie', secs: 24, face: 1.4 },
  ];
}
/** ...and the same way back, up onto the box again. */
export function milesComesOut(box: [number, number, number], nudge: (open: boolean) => void, crossed: () => void): Step[] {
  return [
    { hop: [BEHIND[0], WALK_Y + 0.01, BEHIND[1]] },
    { go: [DOOR_X, -1.6] },
    { rest: 'sit', secs: 2.2, face: 0 },
    { then: () => nudge(true) },
    { go: [DOOR_X, 0.75] },
    { then: () => (nudge(false), crossed()) },
    // out in the middle of the walk for a bit, in everyone's way
    { go: [-0.3, 1.7] },
    { rest: 'lie', secs: 14, face: 0.35 },
    { go: [OFF_THE_BOX[0], OFF_THE_BOX[2]] },
    { hop: box },
    { rest: 'sit', secs: 30, face: -0.2 },
  ];
}

// ---- the hatchback

/** Somebody's hatchback, nose in: body, glasshouse, bumpers, lights and plates. `length` runs along z. */
export function buildHatchback(color = 0x3fa08c) {
  const car = new THREE.Group();
  const lam = (color: number) => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const paint = lam(color);
  const dark = lam(0x1a1c26);
  const glass = lam(0x2c3e50);
  const bumper = lam(0x4a4a58);
  /** A side profile (z, y), pulled across the car's width. */
  const slab = (pts: Array<[number, number]>, width: number, m: THREE.Material) => {
    const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
    const geo = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 1 });
    geo.translate(0, 0, -width / 2).rotateY(-Math.PI / 2);
    const o = new THREE.Mesh(geo, m);
    car.add(o);
    return o;
  };
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    car.add(o);
    return o;
  };
  // nose at -z (toward the store), hatch at +z
  slab([[-1.85, 0.32], [-1.88, 0.66], [-1.75, 0.78], [-0.85, 0.88], [1.78, 0.92], [1.86, 0.6], [1.84, 0.32]], 1.54, paint);
  slab([[-0.86, 0.9], [-0.22, 1.32], [1.28, 1.34], [1.72, 0.93]], 1.36, glass);
  slab([[-0.24, 1.33], [-0.18, 1.38], [1.24, 1.4], [1.3, 1.34]], 1.38, paint);
  for (const s of [-1, 1]) {
    // pillars, the door line and its handle
    box(0.03, 0.46, 0.07, paint, s * 0.72, 1.11, 0.42);
    box(0.03, 0.44, 0.1, paint, s * 0.715, 1.1, 1.22);
    box(0.012, 0.5, 0.02, dark, s * 0.81, 0.64, 0.46);
    box(0.012, 0.5, 0.02, dark, s * 0.81, 0.64, -0.68);
    box(0.02, 0.03, 0.14, dark, s * 0.815, 0.78, 0.3);
    box(0.02, 0.07, 3.3, bumper, s * 0.812, 0.52, 0);
    box(0.14, 0.1, 0.1, paint, s * 0.86, 0.96, -0.62);
    box(0.3, 0.16, 0.03, new THREE.MeshLambertMaterial({ color: 0xf4f1e2 }), s * 0.56, 0.66, -1.905);
    box(0.26, 0.24, 0.03, lam(0xc8342f), s * 0.6, 0.74, 1.895);
  }
  box(1.66, 0.17, 0.14, bumper, 0, 0.38, -1.9);
  box(1.66, 0.17, 0.14, bumper, 0, 0.38, 1.9);
  box(0.6, 0.1, 0.03, dark, 0, 0.66, -1.905);
  box(0.36, 0.15, 0.02, lam(0xf6f3ea), 0, 0.56, 1.905);
  const rim = lam(0xb8b6c4);
  for (const x of [-0.74, 0.74])
    for (const z of [-1.18, 1.18]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.2, 14).rotateZ(Math.PI / 2), dark);
      wheel.position.set(x, 0.31, z);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.215, 8).rotateZ(Math.PI / 2), rim);
      hub.position.copy(wheel.position);
      car.add(wheel, hub);
    }
  // its shadow, so it's parked and not hovering
  const shade = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 4.7),
    new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      map: canvasTexture(32, 64, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        for (let i = 0; i < 8; i++) {
          g.fillStyle = 'rgba(6,5,16,.13)';
          g.fillRect(i, i * 1.4, w - i * 2, h - i * 2.8);
        }
      }),
    }),
  );
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.012;
  shade.material.userData.seeThrough = true;
  car.add(shade);
  return car;
}

/**
 * The same car for the view out of the store's windows, where nothing's lit: each face painted as the light would leave
 * it, all in one draw. `dim` is set to the hour's light. Its shadow comes along.
 */
export function buildPaintedCar(color: number, dim: THREE.MeshBasicMaterial) {
  const car = buildHatchback(color);
  const light = new THREE.Vector3(-0.35, 0.85, -0.4).normalize(); // over the store, so the end that faces it isn't black
  const bits: THREE.BufferGeometry[] = [];
  const n = new THREE.Vector3();
  const c = new THREE.Color();
  for (const o of [...car.children] as THREE.Mesh[]) {
    const m = o.material as THREE.Material;
    if (!(m instanceof THREE.MeshLambertMaterial)) continue; // the shadow stays as it is
    o.updateMatrix();
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix);
    geo.computeVertexNormals();
    const at = geo.getAttribute('normal');
    const cols = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) c.copy(m.color).multiplyScalar(0.5 + 0.5 * Math.max(0, n.fromBufferAttribute(at, i).dot(light))).toArray(cols, i * 3);
    const bare = new THREE.BufferGeometry();
    bare.setAttribute('position', geo.getAttribute('position'));
    bare.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    bits.push(bare);
    geo.dispose();
    o.geometry.dispose();
    m.dispose();
    car.remove(o);
  }
  car.add(new THREE.Mesh(mergeGeometries(bits)!, dim));
  return car;
}

// ---- all of it

export type LotCreature = 'cat' | 'birds';

export function buildLotLife(at: { cat: [number, number, number]; birds: Array<[number, number, number]>; lamp: [number, number, number] }, reduce: boolean) {
  const group = new THREE.Group();
  const miles = createMiles(reduce, (p) => (p.y > 1 ? BOX_SLOPE : 0), () => sfx.swipe());
  // wherever you left him: up in the window if he was in the store, out on his box if he wasn't
  if (whereabouts.inside) miles.place(...WINDOW_SEAT, 0.15, 'sit', WALK_Y);
  else miles.place(...at.cat, -0.2, 'sit', WALK_Y);
  let shopLight = 1;
  let indoors = whereabouts.inside ? 1 : 0;
  let door = 0;
  let nudged = false;
  let lounge = 22;
  const nudge = (open: boolean) => (nudged = open);
  const birds = buildBirds(at.birds, reduce);
  group.add(miles.group, birds.group);
  const mothGeo = new THREE.BufferGeometry();
  const MOTHS = 7;
  mothGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(MOTHS * 3), 3));
  const moths = new THREE.Points(mothGeo, new THREE.PointsMaterial({ color: 0xffe2b0, size: 2, sizeAttenuation: false, fog: false }));
  moths.frustumCulled = false;
  group.add(moths);
  // easy to hit: roomy, invisible targets round small animals
  const target = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial());
    o.position.set(x, y, z);
    o.visible = false;
    group.add(o);
    return o;
  };
  const xs = at.birds.map((b) => b[0]);
  const catHit = target(0.75, 0.68, 0.75, 0, 0, 0);
  const birdHit = target(Math.max(...xs) - Math.min(...xs) + 1, 1.3, 0.5, (Math.max(...xs) + Math.min(...xs)) / 2, at.birds[0][1] + 0.2, at.birds[0][2]);
  return {
    group,
    /** How far Miles has the left-hand door open (0..1 of all the way). */
    get door() {
      return door * 0.92;
    },
    setPhase(phase: Phase) {
      shopLight = SHOP_LIGHT[phase];
      birds.group.visible = BIRDS_OUT[phase];
      moths.visible = MOTHS_OUT[phase];
    },
    hit(ray: THREE.Raycaster): LotCreature | null {
      if (ray.intersectObject(catHit, false).length) return 'cat';
      return birds.group.visible && ray.intersectObject(birdHit, false).length ? 'birds' : null;
    },
    /** Say hello. */
    greet(who: LotCreature, from: THREE.Vector3) {
      if (who === 'cat') {
        const took = miles.adore(from);
        if (took === 'purr') playClip('meow', 0.8);
        else if (took === 'enough') sfx.hiss();
      } else if (birds.startle()) sfx.wings();
    },
    update(dt: number, t: number) {
      // in or out? he can never decide for long
      if (miles.idle && !reduce && (lounge -= dt) <= 0) {
        lounge = 6;
        miles.plan(whereabouts.inside ? milesComesOut(at.cat, nudge, () => (whereabouts.inside = false)) : milesGoesIn(nudge, () => (whereabouts.inside = true)));
      }
      miles.update(dt, t);
      indoors += ((miles.at.z < 0 ? 1 : 0) - indoors) * Math.min(1, dt * 3);
      miles.lift(1 + (shopLight - 1) * indoors);
      catHit.position.copy(miles.at).y += 0.3;
      door += ((nudged ? 1 : 0) - door) * Math.min(1, dt * (nudged ? 4 : 2.2));
      birds.update(dt, t);
      if (!moths.visible) return;
      const p = mothGeo.attributes.position as THREE.BufferAttribute;
      const k = reduce ? 0 : t;
      for (let i = 0; i < MOTHS; i++) {
        const a = k * (1.6 + i * 0.37) + i * 2.1;
        const r = 0.25 + 0.22 * Math.sin(k * 2.3 + i * 1.7) + i * 0.03;
        p.setXYZ(i, at.lamp[0] + Math.cos(a) * r, at.lamp[1] - 0.18 + Math.sin(k * 3.1 + i * 2.6) * 0.2, at.lamp[2] + Math.sin(a) * r);
      }
      p.needsUpdate = true;
    },
  };
}
