import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';
import { seeded } from '../lib/picker';
import { partsKit } from './backOfHouse';

/** The Lobby as a waiting room: its floor, moldings and ceiling lights, and what there is to do while you wait. */

type Rect = [x0: number, x1: number, z0: number, z1: number];

/** Speckled vinyl tile with a brown border, waxed for years and worn along the ways people walk (`paths`). */
export function lobbyFloor(room: Rect, o: { seed: number; border?: boolean; paths?: Array<Array<[number, number]>> }) {
  const [x0, x1, z0, z1] = room;
  const S = 56;
  const T = 0.4;
  const map = canvasTexture(Math.round((x1 - x0) * S), Math.round((z1 - z0) * S), (g, w, h) => {
    const r = seeded(o.seed);
    const nx = Math.round((x1 - x0) / T);
    const nz = Math.round((z1 - z0) / T);
    const tw = w / nx;
    const th = h / nz;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const ring = Math.min(i, j, nx - 1 - i, nz - 1 - j);
        const dark = o.border && ring === 1;
        const v = (r() - 0.5) * 12;
        const [R, G, B] = dark ? [122, 88, 62] : [204, 193, 168];
        px(g, `rgb(${R + v},${G + v},${B + v})`, i * tw, j * th, tw + 1, th + 1);
        for (let q = 0; q < 20; q++) px(g, dark ? ['#8f6a4a', '#5e4230'][q % 2] : ['#b9ad92', '#ddd4bf', '#a89a7e'][q % 3], i * tw + r() * (tw - 2), j * th + r() * (th - 2), 1 + r() * 2, 1);
        px(g, 'rgba(60,44,30,.28)', i * tw, j * th, tw, 1);
        px(g, 'rgba(60,44,30,.28)', i * tw, j * th, 1, th);
      }
    // the wax has gone where everyone walks
    g.lineCap = g.lineJoin = 'round';
    (o.paths ?? []).forEach((path) =>
      [1.05, 0.8, 0.55].forEach((wide) => {
        g.strokeStyle = 'rgba(96,78,56,.09)';
        g.lineWidth = wide * S;
        g.beginPath();
        path.forEach(([x, z], i) => (i ? g.lineTo((x - x0) * S, (z - z0) * S) : g.moveTo((x - x0) * S, (z - z0) * S)));
        g.stroke();
      }),
    );
    g.strokeStyle = 'rgba(40,30,24,.3)';
    for (let i = 0; i < 16; i++) {
      const x = r() * w;
      const z = r() * h;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(x, z, 8 + r() * 14, r() * 6, r() * 6 + 0.7);
      g.stroke();
    }
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshLambertMaterial({ map }));
  m.rotation.x = -Math.PI / 2;
  m.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
  return m;
}

/** The waiting room's carpet: a teal field with a cream line and squiggles from the same decade as the chairs. */
export function loungeRug(w: number, d: number) {
  const S = 72;
  const map = canvasTexture(Math.round(w * S), Math.round(d * S), (g, W, H) => {
    const r = seeded(12);
    px(g, '#5b2338', 0, 0, W, H);
    px(g, '#d9c79c', 9, 9, W - 18, H - 18);
    px(g, '#1f5558', 12, 12, W - 24, H - 24);
    g.save();
    g.beginPath();
    g.rect(12, 12, W - 24, H - 24);
    g.clip();
    g.lineWidth = 3;
    for (let i = 0; i < 26; i++) {
      const x = 20 + (i % 5) * ((W - 40) / 4.4) + (r() - 0.5) * 16;
      const y = 20 + Math.floor(i / 5) * ((H - 40) / 5) + (r() - 0.5) * 16;
      g.strokeStyle = ['#d9c79c', '#a8445f', '#3d8a86'][i % 3];
      g.save();
      g.translate(x, y);
      g.rotate(r() * 6);
      g.beginPath();
      if (i % 2) for (let q = 0; q < 5; q++) (q ? g.lineTo : g.moveTo).call(g, q * 5 - 10, q % 2 ? -4 : 4);
      else g.arc(0, 0, 7, 0, 4);
      g.stroke();
      g.restore();
    }
    g.restore();
    for (let i = 0; i < 5200; i++) px(g, r() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.09)', r() * W, r() * H, 1, 1);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({ map }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

/** Base, chair rail and crown along straight runs of wall: [x0, z0, x1, z1] with the room on the run's left. */
export function lobbyMoldings(runs: Array<{ from: [number, number]; to: [number, number]; into: [number, number]; base?: boolean; rail?: boolean }>, h: number, rail: number) {
  const k = partsKit();
  runs.forEach(({ from, to, into, base = true, rail: hasRail = true }) => {
    const alongX = from[1] === to[1];
    const len = Math.abs(alongX ? to[0] - from[0] : to[1] - from[1]);
    if (len < 0.02) return;
    const bar = (height: number, deep: number, y: number, color: number) =>
      k.box(alongX ? len : deep, height, alongX ? deep : len, color, (from[0] + to[0]) / 2 + (into[0] * deep) / 2, y, (from[1] + to[1]) / 2 + (into[1] * deep) / 2);
    if (base) {
      bar(0.1, 0.022, 0.05, 0x2b1a10);
      bar(0.016, 0.03, 0.106, 0x4a2e1a);
    }
    if (hasRail) {
      bar(0.05, 0.026, rail, 0x5a3a20);
      bar(0.018, 0.044, rail + 0.032, 0x7a5230);
    }
    bar(0.07, 0.03, h - 0.035, 0xe4dac2);
    bar(0.026, 0.055, h - 0.013, 0xf0e8d4);
  });
  return k.done();
}

/** Framed ceiling troughs with ribbed covers, and the light they lay on the floor. */
export function lobbyLights(at: Array<[number, number]>, h: number) {
  const g = new THREE.Group();
  const W = 1.2;
  const D = 0.6;
  const cover = canvasTexture(120, 60, (c, w, H) => {
    px(c, '#fff6dc', 0, 0, w, H);
    [16, 44].forEach((y) => {
      const l = c.createLinearGradient(0, y - 13, 0, y + 13);
      l.addColorStop(0, 'rgba(255,255,255,0)');
      l.addColorStop(0.5, 'rgba(255,255,255,1)');
      l.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = l;
      c.fillRect(0, y - 13, w, 26);
    });
    for (let x = 0; x < w; x += 4) px(c, 'rgba(170,140,90,.22)', x, 0, 1, H);
    for (let y = 0; y < H; y += 4) px(c, 'rgba(170,140,90,.16)', 0, y, w, 1);
    // a few flies made it in, and never made it out
    [[20, 50], [27, 53], [88, 8], [101, 49]].forEach(([x, y]) => px(c, 'rgba(60,44,30,.7)', x, y, 2, 1));
  });
  const coverM = new THREE.MeshBasicMaterial({ map: cover, fog: false });
  const k = partsKit();
  at.forEach(([x, z]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, D), coverM);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, h - 0.014, z);
    g.add(m);
    [-1, 1].forEach((s) => {
      k.box(W + 0.08, 0.03, 0.04, 0xe8e4d8, x, h - 0.015, z + s * (D / 2 + 0.02));
      k.box(0.04, 0.03, D, 0xe8e4d8, x + s * (W / 2 + 0.02), h - 0.015, z);
    });
  });
  g.add(k.done({ emissive: 0x2a261c }));
  const pool = canvasTexture(64, 48, (c, w, H) => {
    c.setTransform(1, 0, 0, H / w, 0, 0);
    const l = c.createRadialGradient(w / 2, w / 2, 2, w / 2, w / 2, w / 2);
    l.addColorStop(0, 'rgba(255,224,160,.75)');
    l.addColorStop(0.5, 'rgba(255,210,140,.26)');
    l.addColorStop(1, 'rgba(255,200,120,0)');
    c.fillStyle = l;
    c.fillRect(0, 0, w, w);
  });
  pool.magFilter = pool.minFilter = THREE.LinearFilter;
  const poolM = new THREE.MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.32, fog: false });
  poolM.userData.seeThrough = true;
  at.forEach(([x, z]) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.4), poolM);
    p.rotation.x = -Math.PI / 2;
    p.position.set(x, 0.013, z);
    p.raycast = () => undefined;
    g.add(p);
  });
  return g;
}

/** A schoolhouse clock that keeps the real time. Flat to a wall, facing +z. */
export function wallClock() {
  const g = new THREE.Group();
  const k = partsKit();
  k.put(new THREE.CylinderGeometry(0.2, 0.21, 0.05, 28), 0x2a2622, 0, 0, 0.025, Math.PI / 2);
  k.put(new THREE.TorusGeometry(0.19, 0.016, 8, 28), 0x4a443c, 0, 0, 0.05);
  g.add(k.done());
  const face = new THREE.Mesh(
    new THREE.CircleGeometry(0.182, 28),
    new THREE.MeshLambertMaterial({
      emissive: 0x2a2822,
      map: canvasTexture(128, 128, (c, w) => {
        px(c, '#f6f1e0', 0, 0, w, w);
        for (let i = 0; i < 60; i++) {
          const a = (i / 60) * Math.PI * 2;
          const l = i % 5 ? 3 : 8;
          c.strokeStyle = '#2a2622';
          c.lineWidth = i % 5 ? 1 : 3;
          c.beginPath();
          c.moveTo(64 + Math.sin(a) * 60, 64 - Math.cos(a) * 60);
          c.lineTo(64 + Math.sin(a) * (60 - l), 64 - Math.cos(a) * (60 - l));
          c.stroke();
        }
        c.fillStyle = '#2a2622';
        c.font = 'bold 14px Georgia, serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        for (let i = 1; i <= 12; i++) c.fillText(String(i), 64 + Math.sin((i / 12) * Math.PI * 2) * 43, 65 - Math.cos((i / 12) * Math.PI * 2) * 43);
      }),
    }),
  );
  face.position.z = 0.051;
  g.add(face);
  const hand = (len: number, wide: number, color: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(wide, len, 0.004).translate(0, len * 0.4, 0), new THREE.MeshLambertMaterial({ color }));
    m.position.z = z;
    g.add(m);
    return m;
  };
  const hour = hand(0.1, 0.014, 0x1c1a18, 0.056);
  const minute = hand(0.15, 0.01, 0x1c1a18, 0.061);
  const second = hand(0.16, 0.004, 0xc8242c, 0.066);
  let spin = 0;
  let last = -1;
  return {
    group: g,
    /** Time flies, for a moment. */
    hurry: () => (spin = 2.4),
    update: (dt: number) => {
      const now = new Date();
      const s = now.getSeconds();
      if (spin <= 0 && s === last) return;
      last = s;
      spin = Math.max(0, spin - dt);
      // whole turns only, eased out, so it lands back on the right time
      const extra = (spin / 2.4) ** 2 * 6;
      const m = now.getMinutes() + s / 60;
      second.rotation.z = -(s / 60 + extra) * Math.PI * 2;
      minute.rotation.z = -(m / 60 + extra) * Math.PI * 2;
      hour.rotation.z = -(((now.getHours() % 12) + m / 60) / 12 + extra / 12) * Math.PI * 2;
    },
  };
}

/** The toy on every waiting room's table: beads on bent wire. */
export function beadMaze() {
  const group = new THREE.Group();
  const k = partsKit();
  k.box(0.34, 0.024, 0.2, 0xc99a5c, 0, 0.012, 0);
  k.box(0.35, 0.008, 0.21, 0xa87a42, 0, 0.004, 0);
  const V = (p: Array<[number, number, number]>) => new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q)));
  const wires = [
    { color: 0xc8242c, path: V([[-0.14, 0.02, -0.05], [-0.13, 0.2, -0.05], [-0.04, 0.23, 0.03], [0, 0.1, 0.05], [0.05, 0.2, -0.02], [0.13, 0.17, -0.05], [0.14, 0.02, -0.05]]) },
    { color: 0x2b63c0, path: V([[-0.13, 0.02, 0.06], [-0.12, 0.11, 0.06], [-0.05, 0.14, -0.04], [0.03, 0.13, 0.05], [0.12, 0.12, 0.05], [0.13, 0.02, 0.06]]) },
    { color: 0xe0b430, path: V([[-0.06, 0.02, -0.07], [-0.06, 0.25, -0.06], [0.02, 0.3, 0], [0.07, 0.25, 0.06], [0.07, 0.02, 0.07]]) },
  ];
  wires.forEach((w) => k.put(new THREE.TubeGeometry(w.path, 40, 0.0045, 6), w.color, 0, 0, 0));
  group.add(k.done());
  const COLORS = [0xe0b430, 0x2f9a4c, 0xc8242c, 0x2b63c0, 0xf08a3c];
  const beads = wires.flatMap((w, wi) =>
    Array.from({ length: 4 }, (_, i) => {
      const m = new THREE.Mesh(i % 2 ? new THREE.SphereGeometry(0.017, 12, 8) : new THREE.CylinderGeometry(0.015, 0.015, 0.024, 12), new THREE.MeshLambertMaterial({ color: COLORS[(wi + i) % 5] }));
      group.add(m);
      return { m, path: w.path, i, wi };
    }),
  );
  const up = new THREE.Vector3(0, 1, 0);
  let end = 0; // which end of the wires they're at
  let t = 9;
  const place = () => {
    beads.forEach(({ m, path, i, wi }) => {
      const len = path.getLength();
      const near = (0.022 + i * 0.03) / len;
      const far = 1 - (0.022 + (3 - i) * 0.03) / len;
      const order = end ? 3 - i : i;
      const v = Math.min(1, Math.max(0, (t - wi * 0.18 - order * 0.12) / 1.1));
      const e = v * v * (3 - 2 * v);
      const u = end ? near + (far - near) * e : far + (near - far) * e;
      path.getPointAt(u, m.position);
      m.quaternion.setFromUnitVectors(up, path.getTangentAt(u));
    });
  };
  place();
  return {
    group,
    /** Push them all across. False while they're still going. */
    push: () => {
      if (t < 2) return false;
      end = end ? 0 : 1;
      t = 0;
      return true;
    },
    update: (dt: number) => {
      if (t >= 2) return;
      t += dt;
      place();
    },
  };
}

/** Last year's magazines, fanned. Made up, all of them. */
export function magazines() {
  const g = new THREE.Group();
  const covers: Array<[string, string, string]> = [
    ['WAITING', '#2b63c0', 'ARE YOU NEXT?'],
    ['MODERN QUEUE', '#c8542c', '10 BEST CHAIRS'],
    ['CARPET', '#2f6a50', 'THE LOUD ISSUE'],
  ];
  covers.forEach(([title, color, line], i) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 0.006, 0.23),
      [0, 0, 1, 0, 0, 0].map(
        (top) =>
          new THREE.MeshLambertMaterial(
            top
              ? {
                  map: canvasTexture(68, 92, (c, w, h) => {
                    px(c, color, 0, 0, w, h);
                    c.fillStyle = '#fffbe8';
                    c.textAlign = 'center';
                    c.font = 'bold 12px Georgia, serif';
                    c.fillText(title, w / 2, 15, w - 6);
                    // the same cover story every time: an armchair
                    px(c, '#f0dfae', 7, 22, w - 14, 48);
                    c.fillStyle = color;
                    c.beginPath();
                    c.roundRect(20, 28, 28, 26, 8);
                    c.roundRect(14, 40, 9, 21, 4);
                    c.roundRect(45, 40, 9, 21, 4);
                    c.fill();
                    px(c, '#fffbe8', 23, 47, 22, 7);
                    px(c, color, 20, 54, 28, 7);
                    px(c, '#3a2416', 17, 61, 3, 5);
                    px(c, '#3a2416', 48, 61, 3, 5);
                    c.font = 'bold 8px monospace';
                    c.fillStyle = '#ffd866';
                    c.fillText(line, w / 2, 84, w - 4);
                  }),
                }
              : { color: 0xe8e2d0 },
          ),
      ),
    );
    m.position.set(i * 0.07 - 0.07, 0.004 + i * 0.0065, i * 0.012);
    m.rotation.y = 0.35 - i * 0.3;
    g.add(m);
  });
  return g;
}

/** The framed notice over the tank. Flat to a wall, facing +z. */
export function tankNotice() {
  const g = new THREE.Group();
  const k = partsKit();
  k.box(0.86, 0.5, 0.03, 0x5a3a20, 0, 0, 0.015);
  k.box(0.8, 0.44, 0.012, 0xd2a23c, 0, 0, 0.032);
  g.add(k.done());
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.4),
    new THREE.MeshLambertMaterial({
      emissive: 0x24221a,
      map: canvasTexture(190, 100, (c, w, h) => {
        px(c, '#f6f1e0', 0, 0, w, h);
        c.fillStyle = '#1f5558';
        c.textAlign = 'center';
        c.font = 'bold 19px Georgia, serif';
        c.fillText('PLEASE DO NOT', w / 2, 27);
        c.fillText('TAP THE GLASS', w / 2, 50);
        px(c, '#d2a23c', 30, 60, w - 60, 2);
        c.fillStyle = '#7a2a3a';
        c.font = 'italic bold 13px Georgia, serif';
        c.fillText('They are also waiting.', w / 2, 82);
      }),
    }),
  );
  sign.position.z = 0.04;
  g.add(sign);
  return g;
}

export interface Swimmer {
  at: THREE.Vector3;
  /** Which way the nose points: 0 is +z. */
  yaw: number;
}

/**
 * One step of a fish swimming to a spot. It only ever goes the way its nose points: to turn back it slows right down,
 * comes about, then sets off again, so it never slides backward or sideways. Up and down it drifts. Returns how far is left, level.
 */
export function swim(f: Swimmer, goal: THREE.Vector3, speed: number, dt: number) {
  const dx = goal.x - f.at.x;
  const dz = goal.z - f.at.z;
  const left = Math.hypot(dx, dz);
  f.at.y += (goal.y - f.at.y) * Math.min(1, dt * 1.6);
  if (left < 0.015) return left; // there: hang still
  const want = Math.atan2(dx, dz);
  const off = Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw));
  const turn = 3.4 * dt;
  f.yaw += Math.max(-turn, Math.min(turn, off));
  const go = Math.min(left, speed * Math.max(0.08, Math.cos(off)) * Math.min(1, 0.25 + left * 5) * dt);
  f.at.x += Math.sin(f.yaw) * go;
  f.at.z += Math.cos(f.yaw) * go;
  return left;
}

/** A tank on a wood cabinet, 1.7 long down z: gravel, weed, a castle, and fish who come when they're fed. */
export function fishTank() {
  const group = new THREE.Group();
  const L = 1.6;
  const W = 0.44;
  const Y0 = 0.74;
  const TH = 0.58;
  const LEVEL = Y0 + TH - 0.07;
  const k = partsKit();
  k.box(W + 0.02, 0.06, L, 0x1c1410, 0, 0.03, 0);
  k.box(W + 0.06, 0.62, L + 0.04, 0x6a4426, 0, 0.37, 0);
  k.box(W + 0.12, 0.04, L + 0.1, 0x7d5430, 0, 0.7, 0);
  k.box(W + 0.04, 0.03, L + 0.02, 0x1a1a1e, 0, 0.735, 0);
  [-1, 1].forEach((s) => {
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * 0.4;
      k.box(0.012, 0.52, 0.35, 0x7d5430, s * (W / 2 + 0.033), 0.37, z);
      k.box(0.012, 0.42, 0.25, 0x5e3b20, s * (W / 2 + 0.037), 0.37, z);
      k.put(new THREE.SphereGeometry(0.014, 8, 6), 0xd2a23c, s * (W / 2 + 0.052), 0.45, z + (i % 2 ? -0.145 : 0.145));
    }
  });
  // the hood
  k.box(W + 0.04, 0.09, L + 0.02, 0x1a1a1e, 0, Y0 + TH + 0.045, 0);
  k.box(W - 0.1, 0.02, L * 0.5, 0x2c2c32, 0, Y0 + TH + 0.1, 0);
  [-1, 1].forEach((a) => [-1, 1].forEach((b) => k.box(0.014, TH, 0.014, 0x1a1a1e, a * (W / 2 - 0.007), Y0 + TH / 2, b * (L / 2 - 0.007))));
  group.add(k.done());

  const inside = partsKit();
  const r = seeded(4);
  inside.box(W - 0.03, 0.05, L - 0.03, 0x3f7fb0, 0, Y0 + 0.035, 0);
  for (let i = 0; i < 90; i++) inside.box(0.02, 0.014, 0.02, [0x5aa0d0, 0x2f6898, 0x8ac4e4, 0xef8ac0][i % 4], (r() - 0.5) * (W - 0.06), Y0 + 0.062, (r() - 0.5) * (L - 0.06), r() * 3);
  // the castle every tank has
  const CZ = -0.42;
  [[-0.07, -0.09, 0.2], [0.07, -0.09, 0.26], [-0.07, 0.09, 0.26], [0.07, 0.09, 0.2]].forEach(([x, z, h]) => {
    inside.put(new THREE.CylinderGeometry(0.035, 0.04, h, 10), 0xb8b0a0, x, Y0 + 0.05 + h / 2, CZ + z);
    inside.put(new THREE.ConeGeometry(0.046, 0.08, 10), 0xc85a7a, x, Y0 + 0.05 + h + 0.04, CZ + z);
  });
  inside.box(0.1, 0.14, 0.15, 0xc8c0b0, 0, Y0 + 0.12, CZ);
  [-1, 1].forEach((s) => inside.box(0.01, 0.08, 0.05, 0x3a3444, s * 0.053, Y0 + 0.095, CZ));
  // a mouse somebody dropped in, its cord trailing off over the gravel
  const MOUSE_Z = 0.3;
  inside.put(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.04, 0.038, 0.066), 0xd8d2c0, 0.05, Y0 + 0.07, MOUSE_Z);
  inside.box(0.003, 0.004, 0.05, 0x4a4840, 0.05, Y0 + 0.104, MOUSE_Z + 0.032);
  inside.box(0.012, 0.012, 0.02, 0x4a4840, 0.05, Y0 + 0.103, MOUSE_Z + 0.028);
  const cord = [[0.05, 0.078, 0.364], [0.04, 0.074, 0.42], [0.09, 0.074, 0.47], [0.02, 0.074, 0.52], [0.08, 0.074, 0.6]].map(([x, y, z]) => new THREE.Vector3(x, Y0 + y, z));
  inside.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cord), 24, 0.004, 5), 0xb8b2a0, 0, 0, 0);
  group.add(inside.done({ emissive: 0x2a3440 }));

  const weeds = Array.from({ length: 9 }, (_, i) => {
    const kit = partsKit();
    const h = 0.2 + r() * 0.24;
    for (let j = 0; j < 6; j++) kit.put(new THREE.BoxGeometry(0.004, (h / 6) * 1.1, 0.026 * (1 - j / 9)), j % 2 ? 0x2f9a4c : 0x46b45e, Math.sin(j * 1.3) * 0.008, (h / 6) * (j + 0.5), 0, 0.15 * Math.sin(j * 1.8));
    const m = kit.done({ emissive: 0x0c2814 });
    m.position.set((r() - 0.5) * (W - 0.14), Y0 + 0.05, [0.66, 0.6, 0.5, 0.05, 0.0, -0.08, -0.7, -0.66, 0.7][i]);
    m.rotation.y = r() * 3;
    group.add(m);
    return m;
  });

  // water: a tint you look through, brighter at the top where the hood's light is
  const tint = canvasTexture(8, 64, (c, w, h) => {
    const l = c.createLinearGradient(0, 0, 0, h);
    l.addColorStop(0, 'rgba(190,244,255,.5)');
    l.addColorStop(0.18, 'rgba(110,205,232,.24)');
    l.addColorStop(1, 'rgba(30,110,170,.34)');
    c.fillStyle = l;
    c.fillRect(0, 0, w, h);
  });
  tint.magFilter = THREE.LinearFilter;
  const waterM = new THREE.MeshBasicMaterial({ map: tint, transparent: true, depthWrite: false, fog: false });
  waterM.userData.seeThrough = true;
  [-1, 1].forEach((s) => {
    const a = new THREE.Mesh(new THREE.PlaneGeometry(L, LEVEL - Y0), waterM);
    a.rotation.y = (s * Math.PI) / 2;
    a.position.set(s * (W / 2), (LEVEL + Y0) / 2, 0);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(W, LEVEL - Y0), waterM);
    b.rotation.y = s > 0 ? 0 : Math.PI;
    b.position.set(0, (LEVEL + Y0) / 2, s * (L / 2));
    [a, b].forEach((m) => ((m.renderOrder = 3), group.add(m)));
  });

  const COLORS: Array<[number, number]> = [[0xff7a28, 0xfff2e0], [0xffcf3a, 0xe0902a], [0x4f8cff, 0xffd866], [0xff5d8a, 0xffd0dc], [0xf4f0e4, 0xff7a28], [0x46d0b0, 0x1f7a78]];
  const fish = COLORS.map(([body, fin], i) => {
    const kit = partsKit();
    const b = new THREE.SphereGeometry(0.034, 12, 8);
    b.scale(0.45, 0.8, 1.25);
    kit.put(b, body, 0, 0, 0);
    kit.put(new THREE.BoxGeometry(0.031, 0.046, 0.009), fin, 0, 0, 0.012);
    kit.put(new THREE.BoxGeometry(0.004, 0.022, 0.034), fin, 0, 0.029, -0.004, -0.3);
    [-1, 1].forEach((s) => kit.put(new THREE.SphereGeometry(0.0055, 6, 5), 0x101014, s * 0.0125, 0.007, 0.028));
    const g = new THREE.Group();
    g.add(kit.done({ emissive: new THREE.Color(body).multiplyScalar(0.28) }));
    const tail = partsKit();
    tail.put(new THREE.ConeGeometry(0.026, 0.034, 4).scale(0.18, 1, 1), fin, 0, 0, -0.014, Math.PI / 2);
    const tm = tail.done({ emissive: new THREE.Color(fin).multiplyScalar(0.2) });
    tm.position.z = -0.038;
    g.add(tm);
    g.scale.setScalar(1.15 + (i % 3) * 0.16);
    group.add(g);
    return { g, tail: tm, phase: i * 1.7, y: 0.17 + ((i * 0.37) % 1) * 0.26, speed: 0.15 + (i % 3) * 0.04, lane: ((i % 3) - 1) * 0.09, yaw: i % 2 ? Math.PI : 0, at: new THREE.Vector3(((i % 3) - 1) * 0.09, Y0 + 0.3, (i - 2.5) * 0.22), to: new THREE.Vector3(((i % 3) - 1) * 0.09, Y0 + 0.3, (i - 2.5) * 0.22) };
  });
  const bubbleM = new THREE.MeshBasicMaterial({ color: 0xe4fbff, transparent: true, opacity: 0.6, depthWrite: false });
  const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.007, 6, 5), bubbleM, 14);
  const flakes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.011, 0.003, 0.011), new THREE.MeshBasicMaterial({ color: 0xf08a3c }), 16);
  bubbles.frustumCulled = flakes.frustumCulled = false;
  flakes.visible = false;
  bubbles.raycast = flakes.raycast = () => undefined;
  group.add(bubbles, flakes);
  const drop = Array.from({ length: 16 }, () => [(r() - 0.5) * 0.24, (r() - 0.5) * 0.36, r() * 0.7]);

  // the tank lights the floor around it
  const glow = canvasTexture(48, 64, (c, w, h) => {
    c.setTransform(1, 0, 0, h / w, 0, 0);
    const l = c.createRadialGradient(w / 2, w / 2, 3, w / 2, w / 2, w / 2);
    l.addColorStop(0, 'rgba(120,214,244,.7)');
    l.addColorStop(1, 'rgba(80,180,230,0)');
    c.fillStyle = l;
    c.fillRect(0, 0, w, w);
  });
  glow.magFilter = glow.minFilter = THREE.LinearFilter;
  const gm = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 3), new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.4, fog: false }));
  gm.material.userData.seeThrough = true;
  gm.rotation.x = -Math.PI / 2;
  gm.position.y = 0.015;
  gm.raycast = () => undefined;
  group.add(gm);

  const M = new THREE.Matrix4();
  const goal = new THREE.Vector3();
  let fed = 99;
  return {
    group,
    foot: [-W / 2 - 0.06, W / 2 + 0.06, -L / 2 - 0.05, L / 2 + 0.05] as Rect,
    /** A pinch of flakes. False while they're still eating. */
    feed: () => {
      if (fed < 7) return false;
      fed = 0;
      return true;
    },
    update: (dt: number, t: number) => {
      fed += dt;
      const eating = fed > 0.5 && fed < 6;
      fish.forEach((f, i) => {
        if (eating) {
          goal.set(f.lane * 0.9, LEVEL - 0.05 - (i % 3) * 0.035 + Math.sin(t * 6 + f.phase) * 0.008, 0.2 + (i - 2.5) * 0.065);
          swim(f, goal, 0.45, dt);
        } else if (swim(f, f.to, f.speed, dt) < 0.05) {
          // got there: somewhere toward the other end next, in its own lane and at about its own depth
          f.to.set(f.lane + (r() - 0.5) * 0.1, Y0 + f.y + (r() - 0.5) * 0.12, (f.at.z > 0 ? -1 : 1) * (0.12 + r() * (L / 2 - 0.28)));
        }
        f.g.position.copy(f.at);
        f.g.rotation.y = f.yaw;
        f.tail.rotation.y = Math.sin(t * (eating ? 16 : 8) + f.phase) * 0.5;
      });
      weeds.forEach((w, i) => (w.rotation.x = Math.sin(t * 0.9 + i) * 0.07));
      for (let i = 0; i < 14; i++) {
        const v = (t * 0.32 + i / 14 + (i % 3) * 0.04) % 1;
        M.makeTranslation(-0.12 + Math.sin(t * 4 + i * 2) * 0.008, Y0 + 0.07 + v * (LEVEL - Y0 - 0.08), 0.42 + Math.cos(t * 3 + i) * 0.008);
        bubbles.setMatrixAt(i, M);
      }
      bubbles.instanceMatrix.needsUpdate = true;
      flakes.visible = fed < 5;
      if (flakes.visible) {
        drop.forEach(([x, z, late], i) => {
          const v = Math.max(0, fed - late);
          // they float a moment, then sink, and get eaten one by one
          const gone = fed > 1.6 + (i / 16) * 3;
          M.makeRotationY(i + v).setPosition(x, gone ? -1 : LEVEL + Math.max(0, 0.06 - v * 0.3) - Math.max(0, v - 0.8) * 0.03, 0.2 + z);
          flakes.setMatrixAt(i, M);
        });
        flakes.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

