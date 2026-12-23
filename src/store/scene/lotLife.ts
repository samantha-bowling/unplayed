import * as THREE from 'three';
import { playClip } from '../engine/placeSound';
import { canvasTexture } from '../engine/textures';
import type { Phase } from '../engine/timeOfDay';
import { sfx } from '../engine/sfx';

/**
 * What goes on in the parking lot while nobody is going in: a puddle with the sign in it, birds on the wires by day,
 * moths round the lamp after dark, a parked hatchback, and the cat who has decided the newspaper boxes are hers.
 */

/** Who's out: birds keep daylight hours, moths don't. */
const BIRDS_OUT: Record<Phase, boolean> = { night: false, dawn: true, day: true, dusk: true };
const MOTHS_OUT: Record<Phase, boolean> = { night: true, dawn: false, day: false, dusk: true };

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

// ---- the cat

/** An orange tabby, sitting: about 40 cm to the ears. */
function buildCat(reduce: boolean) {
  const group = new THREE.Group();
  const coat = canvasTexture(16, 16, (g) => {
    g.fillStyle = '#d8843a';
    g.fillRect(0, 0, 16, 16);
    g.fillStyle = '#a85a22';
    for (let y = 1; y < 16; y += 4) g.fillRect(0, y, 16, 1.5);
  });
  const fur = new THREE.MeshLambertMaterial({ map: coat, flatShading: true });
  const plain = new THREE.MeshLambertMaterial({ color: 0xd8843a, flatShading: true });
  const cream = new THREE.MeshLambertMaterial({ color: 0xf4e4c8, flatShading: true });
  const pink = new THREE.MeshLambertMaterial({ color: 0xd87a7a, flatShading: true });
  const eye = new THREE.MeshBasicMaterial({ color: 0xb8e05a });
  const slit = new THREE.MeshBasicMaterial({ color: 0x14121c });
  const part = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    to.add(o);
    return o;
  };
  const body = new THREE.Group();
  group.add(body);
  const haunch = part(new THREE.SphereGeometry(0.12, 9, 7), fur, 0, 0.1, -0.05, body);
  haunch.scale.set(1.02, 0.9, 1.15);
  const chest = part(new THREE.CylinderGeometry(0.062, 0.1, 0.24, 9), fur, 0, 0.17, 0.02, body);
  chest.rotation.x = -0.16;
  part(new THREE.SphereGeometry(0.052, 7, 6), cream, 0, 0.205, 0.072, body).scale.set(0.85, 1.35, 0.6);
  for (const s of [-1, 1]) {
    part(new THREE.CylinderGeometry(0.023, 0.026, 0.17, 6), plain, s * 0.042, 0.085, 0.09, body);
    part(new THREE.SphereGeometry(0.03, 6, 5), cream, s * 0.042, 0.018, 0.105, body).scale.set(1, 0.6, 1.3);
  }
  const head = new THREE.Group();
  head.position.set(0, 0.325, 0.045);
  body.add(head);
  part(new THREE.SphereGeometry(0.082, 9, 7), fur, 0, 0, 0, head).scale.set(1.08, 0.92, 0.95);
  part(new THREE.SphereGeometry(0.036, 7, 5), cream, 0, -0.026, 0.066, head).scale.set(1.15, 0.75, 0.8);
  part(new THREE.BoxGeometry(0.016, 0.011, 0.012), pink, 0, -0.008, 0.094, head);
  const lids = [-1, 1].map((s) => {
    const ear = part(new THREE.ConeGeometry(0.036, 0.075, 4), plain, s * 0.052, 0.085, 0, head);
    ear.rotation.set(0, Math.PI / 4, -s * 0.2);
    const e = new THREE.Group();
    e.position.set(s * 0.035, 0.012, 0.074);
    e.rotation.y = s * 0.35;
    head.add(e);
    part(new THREE.SphereGeometry(0.017, 6, 5), eye, 0, 0, 0, e).scale.z = 0.5;
    part(new THREE.BoxGeometry(0.007, 0.024, 0.004), slit, 0, 0, 0.009, e);
    return e;
  });
  // the tail hangs down off whatever she's sitting on, and never quite stops moving
  const tail: THREE.Group[] = [];
  let hang: THREE.Object3D = body;
  for (let i = 0; i < 6; i++) {
    const j = new THREE.Group();
    j.position.set(i ? 0 : 0.1, i ? -0.052 : 0.05, i ? 0 : -0.04);
    hang.add(j);
    part(new THREE.CylinderGeometry(0.017, 0.016, 0.06, 6).translate(0, -0.026, 0), i === 5 ? cream : i % 2 ? plain : fur, 0, 0, 0, j);
    tail.push(j);
    hang = j;
  }
  tail[0].rotation.z = 1.25;
  let since = 99;
  const DONE = 3.4;
  const ease = (k: number) => k * k * (3 - 2 * k);
  return {
    group,
    pet() {
      if (since < DONE) return false;
      since = 0;
      return true;
    },
    update(dt: number, t: number) {
      since += dt;
      const on = since < DONE ? ease(Math.min(1, since / 0.35, (DONE - since) / 0.6)) : 0;
      const idle = reduce ? 0 : Math.sin(t * 0.31) > 0.2 ? 0.55 : -0.35;
      // she looks at the street, until you say something
      const want = on > 0.05 ? 0 : idle;
      head.rotation.y += (want - head.rotation.y) * Math.min(1, dt * 5);
      head.rotation.x = -0.12 * on;
      head.rotation.z = 0.2 * on;
      // a slow blink: from a cat, that's a compliment
      const asleep = since > 1 && since < 2.4 ? ease(Math.min(1, (since - 1) / 0.4, (2.4 - since) / 0.4)) : !reduce && t % 5.3 < 0.13 ? 1 : 0;
      lids.forEach((e) => (e.scale.y = Math.max(0.1, 1 - asleep)));
      if (reduce) return;
      tail.forEach((j, i) => {
        if (i) j.rotation.z = -0.22 + Math.sin(t * (on ? 4 : 1.5) - i * 0.6) * (0.12 + on * 0.1);
      });
      body.scale.y = 1 + Math.sin(t * 1.9) * 0.008 + on * 0.05;
    },
  };
}

// ---- the hatchback

/** Somebody's hatchback, nose in: body, glasshouse, bumpers, lights and plates. `length` runs along z. */
export function buildHatchback() {
  const car = new THREE.Group();
  const lam = (color: number) => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const paint = lam(0x3fa08c);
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

// ---- all of it

export type LotCreature = 'cat' | 'birds';

export function buildLotLife(at: { cat: [number, number, number]; birds: Array<[number, number, number]>; lamp: [number, number, number] }, reduce: boolean) {
  const group = new THREE.Group();
  const cat = buildCat(reduce);
  cat.group.position.set(...at.cat);
  cat.group.rotation.y = 0.3;
  const birds = buildBirds(at.birds, reduce);
  group.add(cat.group, birds.group);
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
  const catHit = target(0.42, 0.52, 0.42, at.cat[0], at.cat[1] + 0.22, at.cat[2]);
  const birdHit = target(Math.max(...xs) - Math.min(...xs) + 1, 1.3, 0.5, (Math.max(...xs) + Math.min(...xs)) / 2, at.birds[0][1] + 0.2, at.birds[0][2]);
  return {
    group,
    setPhase(phase: Phase) {
      birds.group.visible = BIRDS_OUT[phase];
      moths.visible = MOTHS_OUT[phase];
    },
    hit(ray: THREE.Raycaster): LotCreature | null {
      if (ray.intersectObject(catHit, false).length) return 'cat';
      return birds.group.visible && ray.intersectObject(birdHit, false).length ? 'birds' : null;
    },
    /** Say hello. */
    greet(who: LotCreature) {
      if (who === 'cat') {
        if (cat.pet()) playClip('meow', 0.8);
      } else if (birds.startle()) sfx.wings();
    },
    update(dt: number, t: number) {
      cat.update(dt, t);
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
