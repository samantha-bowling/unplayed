import * as THREE from 'three';
import { sfx } from '../../engine/sfx';
import type { RoomKit } from './kit';
import { glowTex } from './partyCake';
import { glossy, joinStill, solids } from './solid';

const ease = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

/** The run, in seconds after the triangle: up with the supplies, unloaded at the top, down with the game. */
const UP = [1.0, 5.4] as const;
const DOWN = [6.4, 8.1] as const;
const TOSS = [8.1, 8.5] as const;
/** How far the cabin's roof hangs under the cable. */
const DROP = 0.3;

/**
 * The supply gondola (Sam, 2026-12-23: a gondola supply run, in place of a little hiker and a zipline). A cable runs
 * from a timber station behind the big backpack to a mast at the summit. Between runs the cabin waits at the station
 * with crates on its roof; on a run it takes them up, and brings the game down as a parcel that drops in the backpack.
 */
export function buildGondola(kit: RoomKit, dock: [number, number], pack: THREE.Vector3) {
  const { room, L } = kit;
  const wood = L(0x8a6238);
  const dark = L(0x5a3d26);
  const steel = glossy(0x9aa2a8, { spec: 0xffffff, shine: 60, glow: 0.15 });
  const red = glossy(0xc8382a, { spec: 0xffc0b0, shine: 60, glow: 0.28 });
  const cream = glossy(0xf2e6ca, { spec: 0xffffff, shine: 40, glow: 0.25 });
  const crateM = L(0xc49a62, { emissive: 0x241a0e });
  const lit = new THREE.MeshBasicMaterial({ color: 0xffd98a, fog: false });

  // the cable's two ends: over the station, and at the summit once the mountain's in
  const low = new THREE.Vector3(dock[0], 2.16, dock[1]);
  const high = new THREE.Vector3(0.35, 4.9, 26);

  // ---- the station: two leaning legs, a beam, a big red wheel the cable goes round, and what's waiting to go up
  const station = new THREE.Group();
  station.position.set(dock[0], 0, dock[1]);
  room.add(station);
  const lowWheel = new THREE.Group();
  {
    const { box, cyl } = solids(station);
    [-1, 1].forEach((s) => {
      const leg = box(0.1, 2.3, 0.1, wood, s * 0.5, 1.12, 0.32);
      leg.rotation.z = s * 0.12;
      const back = box(0.08, 2.25, 0.08, dark, s * 0.42, 1.05, 0.62);
      back.rotation.set(-0.24, 0, s * 0.1);
      box(0.24, 0.08, 0.5, dark, s * 0.62, 0.04, 0.42);
    });
    box(1.1, 0.12, 0.12, wood, 0, 2.24, 0.32);
    box(0.95, 0.07, 0.07, dark, 0, 1.2, 0.33);
    lowWheel.position.set(0, 2.16, 0.12);
    station.add(lowWheel);
    const w = solids(lowWheel);
    w.add(new THREE.TorusGeometry(0.2, 0.026, 8, 28), red, 0, 0, 0).rotation.x = Math.PI / 2;
    for (let k = 0; k < 3; k++) w.box(0.38, 0.02, 0.03, red, 0, 0, 0).rotation.y = (k / 3) * Math.PI;
    w.cyl(0.05, 0.05, 0.08, steel, 0, 0, 0);
    cyl(0.03, 0.03, 0.2, steel, 0, 2.16, 0.22, undefined, 'z');
    // slatted crates and a water can for the next run
    const crate = (w: number, h: number, x: number, y: number, z: number, turn: number) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = turn;
      station.add(g);
      const c = solids(g);
      c.box(w - 0.03, h - 0.02, w - 0.03, dark, 0, h / 2, 0);
      for (let k = 0; k < 3; k++) c.box(w, h * 0.26, w, crateM, 0, h * (0.17 + k * 0.33), 0);
      [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => c.box(0.035, h, 0.035, wood, sx * (w / 2 - 0.01), h / 2, sz * (w / 2 - 0.01))));
    };
    crate(0.34, 0.28, 0.82, 0, 0.2, 0.3);
    crate(0.26, 0.22, 0.8, 0.28, 0.2, -0.25);
    cyl(0.09, 0.09, 0.26, glossy(0x3f8fc4, { glow: 0.2 }), 0.5, 0.13, 0);
    cyl(0.035, 0.05, 0.06, steel, 0.5, 0.29, 0);
    joinStill(station, [lowWheel]);
    joinStill(lowWheel);
  }
  kit.block(dock[0], dock[1] + 0.35, 0.6, 0.35);

  // ---- the mast at the summit
  const mast = new THREE.Group();
  room.add(mast);
  const highWheel = new THREE.Group();
  {
    const m = solids(mast);
    [-1, 1].forEach((s) => (m.box(0.04, 0.8, 0.04, wood, s * 0.09, -0.38, 0.14).rotation.z = s * 0.16));
    m.box(0.24, 0.045, 0.045, wood, 0, 0.01, 0.14);
    mast.add(highWheel);
    const w = solids(highWheel);
    w.add(new THREE.TorusGeometry(0.1, 0.018, 6, 20), red, 0, 0, 0).rotation.x = Math.PI / 2;
    w.box(0.18, 0.014, 0.02, red, 0, 0, 0);
    w.box(0.02, 0.014, 0.18, red, 0, 0, 0);
  }

  // ---- the cable: out and back, a hand apart
  const rope = L(0xb8b4a8, { emissive: 0x2c2a26 });
  const lines = [-1, 1].map(() => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 1, 5).rotateX(Math.PI / 2), rope);
    room.add(m);
    return m;
  });
  const side = new THREE.Vector3();
  const at = new THREE.Vector3();
  const lay = () => {
    mast.position.copy(high);
    side.set(low.z - high.z, 0, high.x - low.x).normalize();
    lines.forEach((m, i) => {
      const s = i ? 1 : -1;
      const a = low.clone().setZ(low.z + 0.12).addScaledVector(side, s * 0.2);
      const b = high.clone().addScaledVector(side, s * 0.1);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.scale.z = a.distanceTo(b);
      m.lookAt(room.localToWorld(b));
    });
    car.rotation.y = Math.atan2(high.x - low.x, high.z - low.z);
  };

  // ---- the cabin: hangs from the near cable, windows lit, a rack on its roof
  const car = new THREE.Group();
  room.add(car);
  const swing = new THREE.Group();
  car.add(swing);
  const load = new THREE.Group();
  const parcel = new THREE.Group();
  {
    const { round, box, cyl, add } = solids(swing);
    // the arm and its two little wheels on the cable
    cyl(0.028, 0.028, 0.02, steel, 0, 0.012, 0.09, undefined, 'x');
    cyl(0.028, 0.028, 0.02, steel, 0, 0.012, -0.09, undefined, 'x');
    box(0.02, 0.025, 0.24, steel, 0.015, 0, 0);
    box(0.022, DROP, 0.03, steel, 0.02, -DROP / 2, 0);
    const y = -DROP;
    round(0.4, 0.05, 0.54, 0.02, red, 0, y - 0.02, 0);
    round(0.36, 0.17, 0.5, 0.03, red, 0, y - 0.35, 0);
    round(0.37, 0.04, 0.51, 0.015, cream, 0, y - 0.265, 0);
    round(0.3, 0.03, 0.42, 0.012, steel, 0, y - 0.45, 0);
    // the windows, a warm light behind them, posts at the corners and between
    box(0.32, 0.2, 0.46, lit, 0, y - 0.145, 0);
    [-1, 1].forEach((sx) => [-1, 0, 1].forEach((sz) => box(0.026, 0.22, 0.026, red, sx * 0.165, y - 0.145, sz * 0.235)));
    [-1, 1].forEach((sz) => box(0.02, 0.22, 0.02, red, 0, y - 0.145, sz * 0.236));
    // a little mountain painted on each side
    [-1, 1].forEach((sx) => (add(new THREE.CircleGeometry(0.06, 3, Math.PI / 2), cream, sx * 0.182, y - 0.365, 0).rotation.y = (sx * Math.PI) / 2));
    // the rack
    [-1, 1].forEach((sx) => box(0.012, 0.012, 0.5, steel, sx * 0.17, y + 0.05, 0));
    [-1, 1].forEach((sz) => box(0.34, 0.012, 0.012, steel, 0, y + 0.05, sz * 0.24));
    joinStill(swing);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffb860, transparent: true, opacity: 0.4, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(1.1);
    glow.position.y = y - 0.15;
    swing.add(glow);
    load.position.y = parcel.position.y = y + 0.005;
    swing.add(load, parcel);
    const s = solids(load);
    s.box(0.15, 0.13, 0.15, crateM, -0.085, 0.07, 0.13);
    s.box(0.13, 0.11, 0.14, L(0xa87c48, { emissive: 0x1e160c }), 0.095, 0.06, -0.13);
    s.cyl(0.05, 0.05, 0.3, glossy(0x3f7a4a, { glow: 0.2 }), -0.08, 0.055, -0.12, undefined, 'z').scale.z = 0.8;
    s.box(0.1, 0.14, 0.09, glossy(0xf2efe6, { glow: 0.3 }), 0.1, 0.075, 0.12);
    s.box(0.104, 0.05, 0.094, glossy(0x3f8fc4, { glow: 0.3 }), 0.1, 0.08, 0.12);
    joinStill(load);
  }
  // what comes down: a parcel in brown paper and string
  {
    const s = solids(parcel);
    s.box(0.22, 0.17, 0.2, L(0xb8864e, { emissive: 0x3a2812 }), 0, 0.09, 0);
    s.box(0.226, 0.176, 0.025, L(0xf4ead0, { emissive: 0x4a4434 }), 0, 0.09, 0);
    s.box(0.025, 0.176, 0.206, L(0xf4ead0, { emissive: 0x4a4434 }), 0, 0.09, 0);
    s.box(0.09, 0.03, 0.05, L(0xd62828, { emissive: 0x4a0808 }), 0, 0.19, 0).rotation.y = 0.5;
    joinStill(parcel);
  }
  parcel.visible = false;

  let lag = 0;
  let was = 0;
  let tilt = 0;
  let tiltV = 0;
  let last = -1;
  const home = parcel.position.clone();
  return {
    car,
    /** Where the cable ends, in the room: once Sam's mountain is in and its summit's known. */
    summit: (x: number, y: number, z: number) => {
      high.set(x, y, z);
      lay();
    },
    /** `run`: seconds into a run, or -1. */
    tick: (d: number, t: number, run: number) => {
      const up = run < 0 ? 0 : ease((run - UP[0]) / (UP[1] - UP[0]));
      const down = run < 0 ? 0 : ease((run - DOWN[0]) / (DOWN[1] - DOWN[0]));
      const u = up * (1 - down);
      if (run >= 0) {
        const past = (s: number) => last < s && run >= s;
        if (past(UP[0])) sfx.gondola(UP[1] - UP[0]);
        if (past(UP[1])) sfx.clunk();
        if (past(DOWN[0])) sfx.gondola(DOWN[1] - DOWN[0], 1.3);
        if (past(DOWN[1])) sfx.clunk();
      }
      last = run;
      // along the near cable, stopping short of both wheels
      at.copy(low).lerp(high, 0.03 + u * 0.92);
      at.addScaledVector(side, 0.2 - u * 0.1);
      at.z += 0.12 * (1 - u);
      car.position.copy(at);
      const speed = d > 0 ? (u - was) / d : 0;
      was = u;
      lowWheel.rotation.y += speed * d * 30;
      highWheel.rotation.y += speed * d * 50;
      // it hangs back as it sets off, swings on as it stops, and never quite settles
      const pull = (speed - lag) * 1.4;
      lag += (speed - lag) * Math.min(1, d * 5);
      tiltV += (-pull * 6 - tilt * 22 - tiltV * 2.2) * d;
      tilt = Math.max(-0.35, Math.min(0.35, tilt + tiltV * d));
      swing.rotation.x = tilt + Math.sin(t * 1.1) * 0.014;
      swing.rotation.z = Math.sin(t * 0.83 + 1) * 0.018;
      // the crates go up and stay there; new ones are loaded once it's back and the game's out
      load.visible = run < UP[1] + 0.35;
      if (run >= UP[1] && run < UP[1] + 0.35) load.scale.setScalar(1 - ease((run - UP[1]) / 0.35) * 0.98);
      else load.scale.setScalar(1);
      parcel.visible = run >= UP[1] + 0.5 && run < TOSS[1];
      parcel.scale.setScalar(Math.max(0.02, ease((run - UP[1] - 0.5) / 0.3)));
      const k = run < 0 ? 0 : Math.min(1, Math.max(0, (run - TOSS[0]) / (TOSS[1] - TOSS[0])));
      parcel.position.copy(home);
      if (k > 0) {
        // over the edge and into the backpack
        swing.updateWorldMatrix(true, false);
        const into = swing.worldToLocal(room.localToWorld(pack.clone()));
        parcel.position.lerp(into, k);
        parcel.position.y += Math.sin(k * Math.PI) * 0.35;
        parcel.rotation.set(k * 2.4, k * 1.5, 0);
      } else parcel.rotation.set(0, 0, 0);
    },
  };
}

/**
 * A tiny pup tent, lit from inside: its door end (toward the room, -z) brightest, the canvas shaded each side. The
 * shading's in its colors, so one plain material per state (on, off, flashing) does for all of them.
 */
export function campTentGeo(): THREE.BufferGeometry {
  const W = 0.13;
  const H = 0.17;
  const D = 0.12;
  const pos: number[] = [];
  const col: number[] = [];
  const tri = (pts: number[][], k: [number, number, number]) => pts.forEach((p) => (pos.push(...p), col.push(...k)));
  const [fl, fr, ft] = [[-W, 0, -D], [W, 0, -D], [0, H, -D]];
  const [bl, br, bt] = [[-W, 0, D], [W, 0, D], [0, H, D]];
  tri([fl, ft, fr], [1, 0.92, 0.7]);
  // the door's flaps, a dark slit between them
  tri([[-0.022, 0, -D - 0.004], [0, H * 0.72, -D - 0.004], [0.022, 0, -D - 0.004]], [0.3, 0.14, 0.06]);
  const left: [number, number, number] = [0.86, 0.5, 0.24];
  const right: [number, number, number] = [0.62, 0.33, 0.16];
  tri([fl, bl, bt], left);
  tri([fl, bt, ft], left);
  tri([fr, bt, br], right);
  tri([fr, ft, bt], right);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
