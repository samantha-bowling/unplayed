import * as THREE from 'three';

/** How many blobs of wax a lamp has, the pool at the bottom included. */
export const LAVA_BLOBS = 6;

/**
 * Lava-lamp wax that really behaves like wax: blobs that merge into each other and into the pool at the bottom,
 * stretch as they pull away and round off again (metaballs). It's drawn by a shader on a mesh the shape of the
 * inside of the glass: each pixel walks its ray through the glass and stops where the wax is, so the wax is never
 * geometry and costs nothing on the CPU but placing the blobs.
 *
 * `prof` is the glass's inside as a lathe profile (radius, height) in the lamp's own space, bottom to top.
 */
export function createLavaWax(prof: THREE.Vector2[], wax: number, glow: number) {
  const n = prof.length;
  const uniforms = {
    uBall: { value: Array.from({ length: LAVA_BLOBS }, () => new THREE.Vector4(0, -10, 0, 0)) },
    uSquash: { value: Array.from({ length: LAVA_BLOBS }, () => new THREE.Vector3(1, 1, 1)) },
    uProf: { value: prof.map((p) => p.clone()) },
    uWax: { value: new THREE.Color(wax) },
    uGlow: { value: new THREE.Color(glow) },
    uHeat: { value: 1 },
    uStep: { value: Math.max(...prof.map((p) => p.x)) / 14 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vObj;
      varying vec3 vCam;
      void main() {
        vObj = position;
        vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      #define NB ${LAVA_BLOBS}
      #define NP ${n}
      uniform vec4 uBall[NB];
      uniform vec3 uSquash[NB];
      uniform vec2 uProf[NP];
      uniform vec3 uWax;
      uniform vec3 uGlow;
      uniform float uHeat;
      uniform float uStep;
      varying vec3 vObj;
      varying vec3 vCam;
      // the glass's inside radius at height y
      float glassR(float y) {
        if (y <= uProf[0].y) return uProf[0].x;
        for (int i = 1; i < NP; i++) {
          if (y <= uProf[i].y) {
            float k = (y - uProf[i - 1].y) / max(1e-4, uProf[i].y - uProf[i - 1].y);
            return mix(uProf[i - 1].x, uProf[i].x, k);
          }
        }
        return uProf[NP - 1].x;
      }
      float field(vec3 p) {
        if (length(p.xz) > glassR(p.y) * 0.96) return 0.0;
        float f = 0.0;
        for (int i = 0; i < NB; i++) {
          vec3 q = (p - uBall[i].xyz) / uSquash[i];
          f += uBall[i].w * uBall[i].w / (dot(q, q) + 1e-4);
        }
        return f;
      }
      vec3 grad(vec3 p) {
        vec3 g = vec3(0.0);
        for (int i = 0; i < NB; i++) {
          vec3 q = (p - uBall[i].xyz) / uSquash[i];
          float d2 = dot(q, q) + 1e-4;
          g += -2.0 * uBall[i].w * uBall[i].w * (q / uSquash[i]) / (d2 * d2);
        }
        return g;
      }
      void main() {
        vec3 dir = normalize(vObj - vCam);
        vec3 p = vObj;
        float top = uProf[NP - 1].y;
        float bottom = uProf[0].y;
        bool hit = false;
        for (int s = 0; s < 72; s++) {
          if (field(p) > 1.0) { hit = true; break; }
          p += dir * uStep;
          if (p.y < bottom - uStep || p.y > top + uStep) break;
        }
        if (!hit) discard;
        // pull back to the surface
        vec3 a = p - dir * uStep;
        vec3 b = p;
        for (int r = 0; r < 4; r++) {
          vec3 m = (a + b) * 0.5;
          if (field(m) > 1.0) b = m; else a = m;
        }
        vec3 nrm = normalize(-grad(b));
        vec3 lightDir = normalize(vec3(0.3, 0.8, 0.5));
        float diff = max(dot(nrm, lightDir), 0.0);
        float rim = pow(1.0 - max(dot(nrm, -dir), 0.0), 2.0);
        // lit from inside by the bulb in the base: brighter low down
        float bulb = clamp(1.0 - (b.y - bottom) / max(1e-3, top - bottom), 0.0, 1.0);
        vec3 col = uWax * (0.5 + 0.35 * diff + 0.35 * bulb) + uGlow * rim * 0.45;
        col *= mix(0.32, 1.0, uHeat);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const inside = prof.map((p) => new THREE.Vector2(p.x * 0.97, p.y));
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(inside, 20), mat);
  return { mesh, uniforms };
}

/**
 * The wax's life, after Sam's lava lamp on her site: a pool at the bottom and blobs that come off it, a lap every
 * 16-30 s, lingering at the top and the bottom; they drift round inside the taper, squash, and stretch as they
 * climb. Warm, it climbs; cold, it all sinks back into the pool and flattens there.
 */
export function createLavaMotion(prof: THREE.Vector2[], rng: () => number) {
  const bottom = prof[0].y;
  const top = prof[prof.length - 1].y;
  const H = top - bottom;
  const R = Math.max(...prof.map((p) => p.x));
  const glassR = (y: number) => {
    if (y <= prof[0].y) return prof[0].x;
    for (let i = 1; i < prof.length; i++)
      if (y <= prof[i].y) return prof[i - 1].x + (prof[i].x - prof[i - 1].x) * ((y - prof[i - 1].y) / Math.max(1e-4, prof[i].y - prof[i - 1].y));
    return prof[prof.length - 1].x;
  };
  const blobs = [0.3, 0.22, 0.34, 0.19, 0.26].map((k, i) => ({
    r: R * k,
    period: 16 + i * 3.5 + rng() * 3,
    phase: i * 1.3 + rng(),
    wob: 0.6 + (i % 3) * 0.3,
    lastY: bottom,
  }));
  let heat = 1;
  let T = rng() * 40;
  const poolY = bottom + H * 0.03;
  const h0 = bottom + H * 0.14;
  const h1 = top - H * 0.2;
  return {
    /** Advance it: `on` is whether it's switched on, `speed` how fast (a run hurries it). */
    tick(dt: number, t: number, on: boolean, speed: number, out: { uBall: { value: THREE.Vector4[] }; uSquash: { value: THREE.Vector3[] }; uHeat: { value: number } }) {
      const want = on ? 1 : 0;
      heat += (want - heat) * Math.min(1, dt * (want ? 0.35 : 0.55));
      if (Math.abs(heat - want) < 0.004) heat = want;
      if (heat > 0) T += dt * heat * speed;
      // the pool: a flattened ball on the bottom, swelling as the wax comes home
      out.uBall.value[0].set(0, poolY, 0, R * 0.46);
      out.uSquash.value[0].set(1.45, 0.42 + Math.sin(t * 0.3) * 0.03 * heat + (1 - heat) * 0.2, 1.45);
      blobs.forEach((b, i) => {
        const k = (Math.sin((T / b.period) * Math.PI * 2 - Math.PI / 2 + b.phase) + 1) / 2;
        const climb = h0 + (h1 - h0) * (k * k * (3 - 2 * k));
        const y = poolY + (climb - poolY) * heat;
        const room = Math.max(0.005, glassR(y) * 0.92 - b.r);
        const x = Math.sin(t * 0.21 * b.wob + b.phase) * room * heat;
        const z = Math.cos(t * 0.17 * b.wob + b.phase * 2) * room * heat;
        // stretched by how fast it's going, squashed a little as it wobbles, flattened when it's gone cold
        const v = Math.abs(y - b.lastY) / Math.max(dt, 1e-3) / Math.max(0.01, H);
        b.lastY = y;
        const stretch = 1 + Math.min(0.6, v * 3.5);
        const squash = 1 + Math.sin(t * 0.5 + b.phase) * 0.1 * heat;
        const sink = 1 - (1 - heat) * 0.45;
        out.uBall.value[i + 1].set(x, y, z, b.r);
        out.uSquash.value[i + 1].set(1 / Math.sqrt(stretch) / squash, stretch * squash * sink, 1 / Math.sqrt(stretch) / squash);
      });
      out.uHeat.value = heat;
      return heat;
    },
    heat: () => heat,
  };
}
