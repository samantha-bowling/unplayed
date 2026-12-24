import * as THREE from 'three';
import type { WormSegment } from '../lib/libraryStats';

/**
 * The rainbow genre inchworm (Sam's pick, 2026-12-22: a spring toy): its body and its walk. Where it goes is the caller's business (a `track`
 * turns meters along its way into a place on the floor); this file draws it and makes it inch.
 *
 * The walk is an inchworm's: the head holds on while the tail is drawn up behind it and the body rises
 * in a loop, then the tail holds on while the head reaches out. The body never changes length: its slope
 * along its length is A sin(2 pi s), so both ends lie flat on the floor and A alone sets how high it loops.
 *
 * The dust is the genre's sealed games. It lies on the worm's back, and the colors stay true underneath.
 */
/** A place on its way: x, z, the way it faces (yaw, 0 = +z) and how open the world is there (0 inside a door's static). */
export interface TrackPoint {
  x: number;
  z: number;
  yaw: number;
  open: number;
}
export type Track = (meters: number) => TrackPoint;

const N = 72; // samples along the body
const FLAT = 0.1; // the slope's swing lying down, radians
const LOOP = 1.56; // and looped right up
const R = 0.15; // the coil
const WIRE = 0.017;
const WHITE = new THREE.Color(0xffffff);
const DUST = new THREE.Color(0xb9b2a6);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createInchworm(segs: WormSegment[], opts: { reduce?: boolean } = {}) {
  const top = segs.reduce((best, sg) => (sg.hours > best.hours ? sg : best), segs[0]);
  const body = [top, ...segs.filter((sg) => sg !== top)];
  const colors = body.map((sg) => new THREE.Color(sg.color));
  const sealed = body.map((sg) => (sg.games ? sg.sealed / sg.games : 0));
  const group = new THREE.Group();
  const lam = (color: THREE.ColorRepresentation, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
  const shiny = (color: THREE.ColorRepresentation) => new THREE.MeshPhongMaterial({ color, shininess: 70, specular: 0x666666 });

  // ---- how long each genre's stretch of the body is, head end first
  const len = body.map((sg, i) => (i === 0 ? 0.12 : 0.1 + sg.r * 0.95));
  const L = len.reduce((a, b) => a + b, 0);
  const ends: number[] = []; // where each stretch ends, 0..1 from the head
  len.reduce((a, b) => (ends.push((a + b) / L), a + b), 0);
  /** Which genre is s along the body (0 head, 1 tail). */
  const at = (s: number) => {
    let i = 0;
    while (i < ends.length - 1 && s > ends[i]) i++;
    return i;
  };

  // ---- the center line, head (0) to tail (N): place, sideways, up and forward at each sample
  const P = Array.from({ length: N + 1 }, () => new THREE.Vector3());
  const side = Array.from({ length: N + 1 }, () => new THREE.Vector3());
  const up = Array.from({ length: N + 1 }, () => new THREE.Vector3());
  const fwd = Array.from({ length: N + 1 }, () => new THREE.Vector3());
  const open = new Float32Array(N + 1);
  const dist = new Float32Array(N + 1); // along the floor, back from the head
  const rise = new Float32Array(N + 1);
  const slope = new Float32Array(N + 1);

  // ---- the body
  const RAD = 6; // points round the wire
  const TURNS = Math.round(L / 0.062);
  const ringN = TURNS * 14;
  const count = (ringN + 1) * (RAD + 1);
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  const idx: number[] = [];
  for (let i = 0; i < ringN; i++)
    for (let j = 0; j < RAD; j++) {
      const a = i * (RAD + 1) + j;
      const b = a + RAD + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  geo.setIndex(idx);
  // what never changes along the wire: its turn round the center line, its genre, its width, and the wire's own ring
  const spinCos = Float32Array.from({ length: ringN + 1 }, (_, i) => Math.cos((i / ringN) * TURNS * Math.PI * 2));
  const spinSin = Float32Array.from({ length: ringN + 1 }, (_, i) => Math.sin((i / ringN) * TURNS * Math.PI * 2));
  const genre = Uint8Array.from({ length: ringN + 1 }, (_, i) => at(i / ringN));
  const ringCos = Float32Array.from({ length: RAD + 1 }, (_, j) => Math.cos((j / RAD) * Math.PI * 2));
  const ringSin = Float32Array.from({ length: RAD + 1 }, (_, j) => Math.sin((j / RAD) * Math.PI * 2));
  const skinMat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 80, specular: 0x777777, side: THREE.DoubleSide });
  const skin = new THREE.Mesh(geo, skinMat);
  skin.frustumCulled = false; // its shape moves, its bounds don't
  group.add(skin);

  // ---- the head: big sleepy eyes, a small smile, feelers with bobbles
  const headR = 0.185;
  const head = new THREE.Group();
  group.add(head);
  const headMat = shiny(top.color);
  const headBall = new THREE.Mesh(new THREE.SphereGeometry(headR, 22, 16), headMat);
  headBall.scale.set(1, 0.95, 0.95);
  head.add(headBall);
  const ink = lam(0x1c1622);
  const white = lam(0xffffff, { emissive: 0x555555 });
  const lids: THREE.Object3D[] = [];
  const pupils: THREE.Object3D[] = [];
  const lidMat = lam(new THREE.Color(top.color).multiplyScalar(0.78));
  [-1, 1].forEach((s) => {
    const eye = new THREE.Group();
    eye.position.set(s * headR * 0.47, headR * 0.42, headR * 0.6);
    eye.rotation.y = s * 0.42;
    head.add(eye);
    const er = headR * 0.4;
    eye.add(new THREE.Mesh(new THREE.SphereGeometry(er, 14, 10), white));
    const look = new THREE.Group();
    eye.add(look);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(er * 0.56, 10, 8), ink);
    pupil.scale.z = 0.4;
    pupil.position.z = er * 0.86;
    look.add(pupil);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(er * 0.17, 6, 5), white);
    glint.position.set(er * 0.2, er * 0.22, er * 1.08);
    look.add(glint);
    pupils.push(look);
    // the lid: half a shell over the top of the eye, tipped forward to shut
    const lid = new THREE.Mesh(new THREE.SphereGeometry(er * 1.12, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
    eye.add(lid);
    lids.push(lid);
  });
  const smile = new THREE.Mesh(new THREE.TorusGeometry(headR * 0.24, headR * 0.035, 5, 12, Math.PI * 0.8), ink);
  smile.rotation.set(0.35, 0, Math.PI + Math.PI * 0.1);
  smile.position.set(0, -headR * 0.2, headR * 0.935);
  head.add(smile);
  const feelers: THREE.Group[] = [-1, 1].map((s) => {
    const f = new THREE.Group();
    f.position.set(s * headR * 0.38, headR * 0.8, 0);
    f.rotation.z = -s * 0.32;
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.012, headR * 0.75, 6), ink);
    stalk.position.y = headR * 0.36;
    f.add(stalk);
    const bobble = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.18, 10, 8), shiny(s < 0 ? 0xffd866 : 0xa3f7bf));
    bobble.position.y = headR * 0.78;
    f.add(bobble);
    head.add(f);
    return f;
  });

  // the back end: a plastic cup in the last genre's color
  const cup = new THREE.Mesh(new THREE.SphereGeometry(R * 1.02, 18, 12), shiny(colors[colors.length - 1]));
  group.add(cup);

  // what you click: a ball a genre, never drawn (a click would fall between the coils)
  const pickGeo = new THREE.SphereGeometry(1, 8, 6);
  // (the material's hidden, not the mesh: a hidden mesh isn't moved along with the worm, so it was never where you clicked)
  const pickMat = new THREE.MeshBasicMaterial({ visible: false });
  const picks = body.map((_, i) => {
    const m = new THREE.Mesh(pickGeo, pickMat);
    group.add(m);
    return { m, s: ((i ? ends[i - 1] : 0) + ends[i]) / 2, r: i ? Math.max(R, len[i] * 0.55) : headR };
  });

  // ---- the shadow under it, so it stands on the floor
  const blobC = document.createElement('canvas');
  blobC.width = blobC.height = 32;
  const bg = blobC.getContext('2d')!;
  const grad = bg.createRadialGradient(16, 16, 2, 16, 16, 16);
  grad.addColorStop(0, 'rgba(0,0,0,.5)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  bg.fillStyle = grad;
  bg.fillRect(0, 0, 32, 32);
  const blobTex = new THREE.CanvasTexture(blobC);
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });
  const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const BLOBS = 11;
  const blobs = new THREE.InstancedMesh(blobGeo, blobMat, BLOBS);
  blobs.frustumCulled = false;
  blobs.raycast = () => {};
  group.add(blobs);

  // ---- the walk
  let tail = 0; // meters along the way, where the tail's planted
  let headAt = 0;
  let step: 'gather' | 'reach' | 'look' = 'gather';
  let c = 0;
  let steps = 0;
  let rear = 0; // 0..1, front end up and looking about
  let shake = 0; // seconds left of shaking the dust off
  let clean = 0; // 0..1, how much dust is off
  let clock = 0;
  let blinkAt = 2;
  let gaze = 0;
  let A = FLAT;
  let talking = false; // stopped, front end up, facing you
  let shown = -1; // the genre it's telling you about: that stretch of it swells and brightens
  const swell = body.map(() => 0);

  /** The body for a slope swing `a`: fills rise and dist, and returns how much floor it spans. */
  const shape = (a: number) => {
    const ds = L / N;
    let g = 0;
    let y = 0;
    // from the tail forward, so a raised front end leaves the planted tail alone
    for (let k = N; k >= 0; k--) {
      const s = 1 - k / N; // 0 tail, 1 head
      const lift = rear * 1.2 * smooth(0.56, 0.72, s) * (1 - 0.9 * smooth(0.8, 1, s));
      // reaching: the head end skims just off the floor and comes down at the end
      const skim = step === 'reach' ? Math.sin(Math.PI * c) * 0.3 * (smooth(0.6, 0.78, s) - 1.6 * smooth(0.86, 1, s)) : 0;
      const phi = a * Math.sin(2 * Math.PI * s) + lift + skim;
      slope[k] = phi;
      if (k < N) {
        const m = (phi + slope[k + 1]) / 2;
        g += Math.cos(m) * ds;
        y = Math.max(0, y + Math.sin(m) * ds);
      }
      rise[k] = y;
      dist[k] = g;
    }
    const span = dist[0];
    for (let k = 0; k <= N; k++) dist[k] = span - dist[k];
    return span;
  };
  // FLAT's own span, for setting off
  const spanFlat = shape(FLAT);
  headAt = tail + spanFlat;

  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  const qi = new THREE.Quaternion();
  const tint = new THREE.Color();
  const lerpAt = (arr: THREE.Vector3[], s: number, out: THREE.Vector3) => {
    const f = Math.min(N - 1e-3, Math.max(0, s * N));
    const k = Math.floor(f);
    return out.copy(arr[k]).lerp(arr[k + 1], f - k);
  };
  const openAt = (s: number) => {
    const f = Math.min(N - 1e-3, Math.max(0, s * N));
    const k = Math.floor(f);
    return Math.min(open[k], open[k + 1]);
  };
  const a1 = new THREE.Vector3();
  const a2 = new THREE.Vector3();
  const a3 = new THREE.Vector3();

  const baseR = R + 0.02;

  /** The colors, with whatever dust is on them: they only change while it's shaking it off, or it's settling again. */
  let painted = -1;
  let swelling = false;
  const paint = () => {
    painted = clean;
    for (let i = 0; i <= ringN; i++) {
      const g = genre[i];
      tint.copy(colors[g]).lerp(DUST, sealed[g] * 0.6 * (1 - clean) * smooth(0.5, 1, spinSin[i]));
      if (swell[g] > 0) tint.lerp(WHITE, swell[g] * 0.35);
      for (let j = 0; j <= RAD; j++) tint.toArray(col, (i * (RAD + 1) + j) * 3);
    }
    geo.attributes.color.needsUpdate = true;
  };

  const draw = (track: Track) => {
    const t = clock;
    for (let k = 0; k <= N; k++) {
      const p = track(headAt - dist[k]);
      const wob = shake > 0 ? Math.sin(t * 34 - k * 0.35) * 0.028 * Math.min(1, shake * 2) : 0;
      const sn = Math.sin(p.yaw);
      const cs = Math.cos(p.yaw);
      open[k] = p.open;
      side[k].set(cs, 0, -sn);
      P[k].set(p.x + cs * wob, baseR + rise[k], p.z - sn * wob);
      const cp = Math.cos(slope[k]);
      const sp = Math.sin(slope[k]);
      fwd[k].set(sn * cp, sp, cs * cp);
      up[k].set(-sn * sp, cp, -cs * sp);
    }
    // the tube
    for (let i = 0; i <= ringN; i++) {
      const s = i / ringN;
      lerpAt(P, s, v);
      lerpAt(side, s, a1).normalize();
      lerpAt(up, s, a2).normalize();
      lerpAt(fwd, s, a3).normalize();
      const o = openAt(s);
      // a wire wound round the center line: its own ring lies between outward and forward
      w.copy(a1).multiplyScalar(spinCos[i]).addScaledVector(a2, spinSin[i]); // outward
      const wide = R * (1 - 0.12 * s) * o * (1 + swell[genre[i]] * 0.3);
      const thick = WIRE * o;
      const cx = v.x + w.x * wide;
      const cy = v.y + w.y * wide;
      const cz = v.z + w.z * wide;
      let q = i * (RAD + 1) * 3;
      for (let j = 0; j <= RAD; j++, q += 3) {
        const ct = ringCos[j];
        const st = ringSin[j];
        const nx = w.x * ct + a3.x * st;
        const ny = w.y * ct + a3.y * st;
        const nz = w.z * ct + a3.z * st;
        nor[q] = nx;
        nor[q + 1] = ny;
        nor[q + 2] = nz;
        pos[q] = cx + nx * thick;
        pos[q + 1] = cy + ny * thick;
        pos[q + 2] = cz + nz * thick;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
    if (painted !== clean || swelling) paint();

    const orient = (o3: THREE.Object3D, s: number) => {
      lerpAt(side, s, a1).normalize();
      lerpAt(up, s, a2).normalize();
      lerpAt(fwd, s, a3).normalize();
      o3.quaternion.setFromRotationMatrix(m4.makeBasis(a1, a2, a3));
    };
    lerpAt(P, 1, cup.position);
    orient(cup, 1);
    cup.scale.set(1, 1, 0.62).multiplyScalar(Math.max(0.001, openAt(1)));
    picks.forEach((p) => {
      lerpAt(P, p.s, p.m.position);
      p.m.scale.setScalar(Math.max(0.001, p.r * openAt(p.s)));
    });

    // the head keeps itself nearly level, whatever its neck is doing
    const hp = P[0];
    orient(head, 0);
    head.position.copy(hp).addScaledVector(fwd[0], headR * 0.55);
    head.position.y += headR * 0.32;
    const nod = -slope[0] * 0.55;
    qi.setFromAxisAngle(v.set(1, 0, 0), -nod);
    head.quaternion.multiply(qi);
    qi.setFromAxisAngle(v.set(0, 1, 0), gaze);
    head.quaternion.multiply(qi);
    head.scale.setScalar(Math.max(0.001, open[0] * (1 + swell[0] * 0.12)));
    picks[0].m.position.copy(head.position);
    // eyes: half shut by habit, wide when it looks about
    const blink = clock > blinkAt ? 1 - Math.abs(Math.min(1, (clock - blinkAt) / 0.22) * 2 - 1) : 0;
    if (clock > blinkAt + 0.22) blinkAt = clock + 2 + ((steps * 7919) % 5) * 0.7;
    const shut = Math.max(shake > 0 ? 1 : 0.42 - rear * 0.42, blink);
    lids.forEach((l) => (l.rotation.x = -0.75 + shut * 1.45));
    pupils.forEach((p) => p.rotation.set(-0.1 * rear, gaze * 0.45, 0));
    feelers.forEach((f, i) => {
      f.rotation.x = Math.sin(clock * 4.4 + i * 0.9) * 0.13 + (step === 'reach' ? 0.35 * Math.sin(Math.PI * c) : -0.1);
    });

    for (let i = 0; i < BLOBS; i++) {
      const s = i / (BLOBS - 1);
      lerpAt(P, s, v);
      const h = v.y - baseR;
      const o = openAt(s);
      const sz = (0.46 + h * 0.25) * o * Math.max(0.25, 1 - h * 0.9);
      m4.makeScale(sz, 1, sz).setPosition(v.x, 0.012 + i * 0.0004, v.z);
      blobs.setMatrixAt(i, m4);
    }
    blobs.instanceMatrix.needsUpdate = true;
  };

  /** Move it on. `watch`: how far to turn its head toward whoever's near (radians), or null. */
  const update = (dt: number, track: Track, watch: number | null = null) => {
    clock += dt;
    shake = Math.max(0, shake - dt);
    if (clean > 0 && shake === 0) clean = Math.max(0, clean - dt / 40); // dust settles again
    // asked to stop and talk: it hurries to the end of the step it's on, then rears up
    const slow = (opts.reduce ? 0.5 : 1) * (talking ? 2.6 : 1);
    swelling = false;
    swell.forEach((k, i) => {
      const to = i === shown ? (opts.reduce ? 1 : 0.8 + 0.2 * Math.sin(clock * 6)) : 0;
      if (!k && !to) return;
      swelling = true;
      swell[i] = Math.abs(to - k) < 0.004 ? to : k + (to - k) * Math.min(1, dt * 7);
    });
    let want = 0;
    if (shake > 0) {
      clean = Math.min(1, clean + dt * 1.6);
    } else if (step === 'gather') {
      c += (dt / 1.05) * slow;
      A = FLAT + (LOOP - FLAT) * smooth(0, 0.86, c);
      if (c >= 1) {
        c = 0;
        step = 'reach';
        tail = headAt - shape(A);
      }
    } else if (step === 'reach') {
      c += (dt / 1.25) * slow;
      A = LOOP + (FLAT - LOOP) * smooth(0.06, 0.9, c);
      if (c >= 1) {
        c = 0;
        steps++;
        headAt = tail + shape(FLAT);
        A = FLAT;
        step = talking || steps % 4 === 0 ? 'look' : 'gather';
      }
    } else {
      // (it holds there for as long as it's talking)
      c = talking ? Math.min(0.5, c + dt / 3.2) : c + dt / 3.2;
      rear = smooth(0, 0.22, c) * (1 - smooth(0.8, 1, c));
      want = watch ?? Math.sin(c * Math.PI * 2.6) * 0.75;
      if (c >= 1) {
        c = 0;
        rear = 0;
        step = 'gather';
      }
    }
    if (step !== 'look' && watch !== null) want = watch * 0.7;
    gaze += (want - gaze) * Math.min(1, dt * 5);
    const span = shape(A);
    // whichever end is down holds its place
    if (step === 'gather') {
      tail = headAt - span;
    } else {
      headAt = tail + span;
    }
    // out of sight it only keeps its place
    if (group.visible) draw(track);
  };

  return {
    group,
    /** One a genre, head first: what you click. */
    picks: picks.map((p) => p.m),
    genres: body,
    length: L,
    update,
    /** Set it down with its tail `m` meters along its way. */
    place(m: number) {
      tail = m;
      step = 'gather';
      c = 0;
      A = FLAT;
      rear = 0;
      headAt = tail + shape(FLAT);
    },
    /** It shakes itself, and the dust comes off for a while. */
    shake() {
      shake = 1.1;
    },
    /** Stop and talk to whoever's there, or get going again. */
    talk(on: boolean) {
      talking = on;
    },
    /** The genre it's telling you about (its place in `genres`), or -1. */
    show(i: number) {
      shown = i;
    },
    /** Meters along its way: the head, and the back end. */
    get at() {
      return headAt;
    },
    get tail() {
      return tail;
    },
    /** Where the head is. */
    headAt: head.position,
    /** Whether any of it is within d of (x, z). */
    near: (x: number, z: number, d: number) => P.some((p, k) => k % 6 === 0 && Math.hypot(p.x - x, p.z - z) < d),
    /** What it stands on: [x0, x1, z0, z1], only the end the head's at while it's halfway through a door. */
    footprint(out: [number, number, number, number]) {
      out[0] = out[2] = Infinity;
      out[1] = out[3] = -Infinity;
      for (let k = 0; k <= N; k += 3) {
        if (open[k] < 0.3 || P[k].distanceTo(P[0]) > L + 0.5) continue;
        out[0] = Math.min(out[0], P[k].x - R);
        out[1] = Math.max(out[1], P[k].x + R);
        out[2] = Math.min(out[2], P[k].z - R);
        out[3] = Math.max(out[3], P[k].z + R);
      }
    },
    dispose() {
      group.traverse((o3) => {
        const m = o3 as THREE.Mesh;
        m.geometry?.dispose();
        (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []).forEach((x) => x.dispose());
      });
      blobTex.dispose();
    },
  };
}
export type Inchworm = ReturnType<typeof createInchworm>;
