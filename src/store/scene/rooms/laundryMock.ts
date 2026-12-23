import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { neonWordTexture } from '../../engine/neon';
import { seeded } from '../campArt';
import { glowTex } from './partyCake';
import type { RoomKit } from './kit';

/** MOCKUP ONLY: three laundromats, by ?wash=night|house|steam. */
export const WASH = new URLSearchParams(location.search).get('wash') as 'night' | 'house' | 'steam' | null;
const T8 = Math.PI / 8;
const tex = (w: number, h: number, f: (g: CanvasRenderingContext2D, w: number, h: number, r: () => number) => void, seed = 3) => {
  const r = seeded(seed);
  const t = canvasTexture(w, h, (g, W, H) => f(g, W, H, r));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
const pick = (r: () => number, a: string[]) => a[Math.floor(r() * a.length)];

/** Vinyl squares, 40 cm, laid in a worn two-tone with a border stripe: 1 tile of texture = 3.2 m. */
const lino = (a: string[], b: string, speck: string[]) =>
  tex(256, 256, (g, W, H, r) => {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      px(g, i % 4 === 1 && j % 4 === 2 ? b : pick(r, a), i * 32, j * 32, 32, 32);
      px(g, 'rgba(0,0,0,0.16)', i * 32, j * 32, 32, 1);
      px(g, 'rgba(0,0,0,0.16)', i * 32, j * 32, 1, 32);
    }
    for (let i = 0; i < 1500; i++) px(g, pick(r, speck), Math.floor(r() * W), Math.floor(r() * H), 1 + Math.floor(r() * 2), 1);
    for (let i = 0; i < 26; i++) px(g, 'rgba(30,26,24,0.14)', Math.floor(r() * W), Math.floor(r() * H), 6 + Math.floor(r() * 16), 1);
  });
const hexTile = () =>
  tex(96, 84, (g, W, H, r) => {
    px(g, '#a79f92', 0, 0, W, H);
    for (let j = -1; j < 13; j++) for (let i = -1; i < 13; i++) {
      const x = i * 8 + (j % 2 ? 4 : 0);
      const flower = (i + 24) % 6 === (j % 2 ? 2 : 3) && Math.abs(((j + 24) % 12) - 6) < 2;
      px(g, flower ? '#5b7f7c' : pick(r, ['#ece5d6', '#e4dccb', '#f0eadd', '#ddd4c2']), x, j * 7 + 1, 7, 5);
      px(g, flower ? '#5b7f7c' : '#e8e0d0', x + 1, j * 7, 5, 7);
    }
  });
const wallTile = (c: string[], grout: string, u: number, v: number, off = true) =>
  tex(128, 128, (g, W, H, r) => {
    px(g, grout, 0, 0, W, H);
    for (let j = 0; j < H / v; j++) for (let i = -1; i < W / u; i++) {
      const x = i * u + (off && j % 2 ? u / 2 : 0);
      px(g, pick(r, c), x, j * v, u - 1, v - 1);
      px(g, 'rgba(255,255,255,0.22)', x, j * v, u - 1, 1);
      if (r() < 0.05) px(g, 'rgba(90,70,40,0.25)', x + 2, j * v + v - 3, u - 5, 2);
    }
  });
const concrete = () =>
  tex(256, 256, (g, W, H, r) => {
    px(g, '#76726c', 0, 0, W, H);
    for (let i = 0; i < 5200; i++) px(g, pick(r, ['#7f7b74', '#6c6862', '#88847c', '#625e58']), Math.floor(r() * W), Math.floor(r() * H), 1 + Math.floor(r() * 5), 1 + Math.floor(r() * 2));
    for (let k = 0; k < 7; k++) {
      let [x, y] = [r() * W, r() * H];
      for (let i = 0; i < 60; i++) px(g, '#4e4a45', Math.floor((x += r() * 3 - 1)), Math.floor((y += r() * 3 - 1)), 1, 1);
    }
    for (let i = 0; i < 9; i++) {
      g.fillStyle = 'rgba(40,46,50,0.13)';
      g.beginPath();
      g.ellipse(r() * W, r() * H, 14 + r() * 30, 8 + r() * 20, r() * 3, 0, 7);
      g.fill();
    }
    px(g, '#57534e', 0, 0, W, 2);
    px(g, '#57534e', 0, 0, 2, H);
  });

/** The street over the road at night, through wet glass; or a sunny afternoon one. */
const nightStreet = (seed: number) =>
  tex(256, 128, (g, W, H, r) => {
    const s = g.createLinearGradient(0, 0, 0, H);
    s.addColorStop(0, '#0b1226');
    s.addColorStop(0.7, '#1c2340');
    s.addColorStop(1, '#0c0f1c');
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; ) {
      const w = 22 + Math.floor(r() * 34);
      const h = 34 + Math.floor(r() * 56);
      px(g, pick(r, ['#0e1426', '#121a30', '#161a2a']), x, H - 18 - h, w, h);
      for (let j = 0; j < h / 9 - 1; j++) for (let i = 0; i < w / 7 - 1; i++) if (r() < 0.22) px(g, pick(r, ['#ffd48a', '#f0b060', '#9fc8e8']), x + 3 + i * 7, H - 14 - h + j * 9, 3, 4);
      x += w;
    }
    px(g, '#0a0d18', 0, H - 18, W, 18);
    // lights out of focus, and what they leave on the wet road
    for (let i = 0; i < 20; i++) {
      const [x, y, c] = [r() * W, H - 24 - r() * 40, pick(r, ['255,80,110', '90,200,255', '255,190,90', '120,255,190'])];
      const q = 3 + r() * 6;
      g.fillStyle = `rgba(${c},0.38)`;
      g.beginPath();
      g.arc(x, y, q, 0, 7);
      g.fill();
      g.fillStyle = `rgba(${c},0.16)`;
      g.fillRect(x - q / 2, H - 18, q, 16);
    }
    for (let i = 0; i < 210; i++) px(g, 'rgba(190,215,255,0.35)', Math.floor(r() * W), Math.floor(r() * H), 1, 2 + Math.floor(r() * 7));
  }, seed);
const dayStreet = () =>
  tex(256, 128, (g, W, H, r) => {
    const s = g.createLinearGradient(0, 0, 0, H);
    s.addColorStop(0, '#a9cfe4');
    s.addColorStop(1, '#f6e8c8');
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; ) {
      const w = 40 + Math.floor(r() * 30);
      const h = 52 + Math.floor(r() * 26);
      const c = pick(r, ['#c98f74', '#d9b98e', '#b7a99a', '#c7a48a']);
      px(g, c, x, H - 14 - h, w, h);
      px(g, '#efe2cc', x, H - 14 - h, w, 3);
      for (let j = 0; j < 2; j++) for (let i = 0; i < w / 14 - 1; i++) px(g, '#8fa9b4', x + 6 + i * 14, H - 4 - h + j * 18, 6, 10);
      px(g, pick(r, ['#5d7f78', '#a85a48', '#d8a84a']), x + 3, H - 34, w - 6, 5);
      x += w;
    }
    [52, 200].forEach((x) => px(g, '#6e5840', x, 60, 4, 56));
    for (let i = 0; i < 420; i++) px(g, pick(r, ['#7d9a58', '#94ad66', '#688548']), Math.floor(30 + (r() + r()) * 22), Math.floor(26 + (r() + r()) * 24), 3, 2);
    for (let i = 0; i < 420; i++) px(g, pick(r, ['#7d9a58', '#94ad66', '#688548']), Math.floor(176 + (r() + r()) * 24), Math.floor(22 + (r() + r()) * 24), 3, 2);
    px(g, '#b8ab98', 0, H - 14, W, 14);
  });
const loadTex = (seed: number, cols: string[]) =>
  tex(48, 48, (g, W, H, r) => {
    px(g, '#1b2228', 0, 0, W, H);
    for (let i = 0; i < 16; i++) {
      g.fillStyle = pick(r, cols);
      g.beginPath();
      g.ellipse(8 + r() * 32, 16 + r() * 24, 4 + r() * 8, 3 + r() * 6, r() * 3, 0, 7);
      g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.beginPath();
    g.ellipse(16, 13, 9, 3.5, -0.6, 0, 7);
    g.fill();
  }, seed);

export function mockLaundry(kit: RoomKit, doors: Array<[THREE.Object3D, boolean]>) {
  if (!WASH) return;
  const { add, box, group, room, roomTicks, L, SHOP_Z, APOTHEM_OUT, WEDGE_H, halfAt } = kit;
  const basic = (map: THREE.Texture, o = {}) => new THREE.MeshBasicMaterial({ map, fog: false, ...o });
  const wedge = (map: THREE.Texture, per: [number, number], y: number, up: boolean, tint = 0xffffff) => {
    const [a, b] = [SHOP_Z, APOTHEM_OUT];
    const s = new THREE.Shape([new THREE.Vector2(-halfAt(a), a), new THREE.Vector2(halfAt(a), a), new THREE.Vector2(halfAt(b), b), new THREE.Vector2(-halfAt(b), b)]);
    const geo = new THREE.ShapeGeometry(s);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / per[0], uv.getY(i) / per[1]);
    const m = add(geo, L(tint, { map, side: THREE.DoubleSide }), 0, y, 0);
    m.rotation.x = Math.PI / 2;
    const n = geo.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0, up ? -1 : 1);
    return m;
  };
  /** A band of side and back wall from y0 to y1. */
  const walls = (map: THREE.Texture, per: number, y0: number, y1: number, tint = 0xffffff, back = true) => {
    const put = (len: number, x: number, z: number, ry: number) => {
      const t = map.clone();
      t.repeat.set(len / per, (y1 - y0) / per);
      t.needsUpdate = true;
      add(new THREE.PlaneGeometry(len, y1 - y0), L(tint, { map: t }), x, (y0 + y1) / 2, z, ry);
    };
    const R0 = SHOP_Z / Math.cos(T8);
    const R1 = APOTHEM_OUT / Math.cos(T8);
    [-1, 1].forEach((s) => {
      const rm = (R0 + R1) / 2;
      put(R1 - R0, s * (Math.sin(T8) * rm - 0.02 * Math.cos(T8)), Math.cos(T8) * rm + 0.02 * Math.sin(T8), -s * (Math.PI / 2 - T8));
    });
    if (back) put(2 * halfAt(APOTHEM_OUT), 0, APOTHEM_OUT - 0.02, Math.PI);
    put(2 * halfAt(SHOP_Z), 0, -100, 0);
  };
  const glow = (hex: number, x: number, y: number, z: number, s: number, o: number, flat = false) => {
    const mat = { map: glowTex(), color: hex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: o };
    if (flat) {
      const m = add(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial(mat), x, y, z);
      m.rotation.x = -Math.PI / 2;
      return m;
    }
    const m = new THREE.Sprite(new THREE.SpriteMaterial(mat));
    m.position.set(x, y, z);
    m.scale.setScalar(s);
    room.add(m);
    return m;
  };
  /** A shop window on the back wall, `u` its middle. */
  const window_ = (u: number, w: number, y0: number, h: number, map: THREE.Texture, frame: number) => {
    const g = group(u, y0 + h / 2, APOTHEM_OUT - 0.06, Math.PI);
    add(new THREE.PlaneGeometry(w, h), basic(map), 0, 0, 0, 0, g);
    const f = L(frame);
    [-1, 1].forEach((s) => {
      box(0.1, h + 0.2, 0.14, f, (s * (w + 0.1)) / 2, 0, 0.04, 0, g);
      box(w + 0.3, 0.1, 0.14, f, 0, (s * (h + 0.1)) / 2, 0.04, 0, g);
    });
    [-w / 6, w / 6].forEach((x) => box(0.05, h, 0.08, f, x, 0, 0.03, 0, g));
    box(w + 0.3, 0.05, 0.3, f, 0, -h / 2 - 0.12, 0.12, 0, g);
    return g;
  };
  const neon = (g: THREE.Object3D, t: string, c: string, core: string, w: number, x: number, y: number) =>
    add(new THREE.PlaneGeometry(w, w / 4), basic(neonWordTexture(t, { color: c, core, width: 10 }), { transparent: true, depthWrite: false }), x, y, 0.16, 0, g);
  // every machine has somebody's load in it
  const cols = WASH === 'steam' ? ['#d8d0bc', '#c8bfa8', '#e6dfcf', '#a89c84'] : WASH === 'house' ? ['#c96f5a', '#e0b45a', '#6f98a8', '#e8dfcc', '#7f9a72'] : ['#ff7a8a', '#ffd06a', '#5ac0f0', '#b48cff', '#e8f0ff'];
  const loads = [1, 2, 3, 4, 5].map((s) => loadTex(s * 11, cols));
  const spin: THREE.Object3D[] = [];
  doors.forEach(([g, stack], i) => {
    (stack ? [0.39, 1.24] : [0.39]).forEach((y, k) => {
      const on = (i * 3 + k) % 5 !== 0;
      const m = add(new THREE.CircleGeometry(0.155, 20), WASH === 'night' && on ? basic(loads[(i + k) % 5]) : L(on ? 0xffffff : 0x50565a, { map: loads[(i + k) % 5] }), 0, y, 0.335, 0, g);
      if (on) spin.push(m);
      if (WASH === 'night' && on) glow(0x9ad8ff, 0, 0, 0, 0.9, 0.28).removeFromParent(), g.add(Object.assign(new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0x8fd0ff, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0.35 })), {}));
      const sp = g.children[g.children.length - 1];
      if (sp instanceof THREE.Sprite) {
        sp.position.set(0, y, 0.5);
        sp.scale.setScalar(0.85);
      }
    });
  });
  roomTicks.push({ room, tick: (_d, t) => spin.forEach((m, i) => (m.rotation.z = -t * (1.5 + (i % 3) * 0.5))) });

  if (WASH === 'night') {
    kit.lampLit({ depth: 0.42, dark: 0x16262e, house: 0xb4dcdc, wash: (_t, c) => void c.setHex(0x7fc8d0) });
    wedge(lino(['#6f8a86', '#66807d', '#78938e'], '#b4574e', ['#8fa8a2', '#506663', '#a8bcb4']), [3.2, 3.2], 0.006, true);
    walls(wallTile(['#cfd8cc', '#c6d0c4', '#d6ded2'], '#8f9c92', 16, 16, false), 1.9, 0, 2.05);
    walls(tex(64, 64, (g, W, H, r) => {
      px(g, '#2f5a5c', 0, 0, W, H);
      for (let i = 0; i < 260; i++) px(g, pick(r, ['#2b5456', '#346164', '#295052']), Math.floor(r() * W), Math.floor(r() * H), 4, 1);
    }), 2.4, 2.05, WEDGE_H);
    walls(tex(8, 8, (g) => px(g, '#b4574e', 0, 0, 8, 8)), 1, 2.02, 2.14);
    wedge(tex(128, 128, (g, W, H, r) => {
      px(g, '#5a6468', 0, 0, W, H);
      for (let i = 0; i < 500; i++) px(g, pick(r, ['#525c60', '#646e72', '#4a5458']), Math.floor(r() * W), Math.floor(r() * H), 2, 1);
      for (let k = 0; k < 2; k++) px(g, '#3a4246', k * 64, 0, 2, H), px(g, '#3a4246', 0, k * 64, W, 2);
      g.fillStyle = 'rgba(110,80,40,0.25)';
      g.beginPath();
      g.ellipse(94, 34, 18, 13, 0.4, 0, 7);
      g.fill();
    }), [2.4, 2.4], WEDGE_H - 0.02, false);
    [-1, 1].forEach((s) => {
      const g = window_(s * 6.6, 6.2, 1.15, 2.75, nightStreet(s + 5), 0x8d979a);
      if (s > 0) neon(g, 'OPEN 24 HRS', 'rgba(255,60,80,0.95)', '#ffe0e4', 3.6, 0, 0.75);
      else neon(g, 'WASH  DRY  FOLD', 'rgba(80,210,255,0.95)', '#e8fbff', 4.2, 0, 0.75);
      glow(s > 0 ? 0xff4a6a : 0x4ac8ff, s * 6.6, 0.02, 24.6, 7, 0.35, true);
      glow(s > 0 ? 0xff4a6a : 0x4ac8ff, s * 6.6, 3.2, 26.6, 5, 0.3);
    });
    // tubes in rows, front to back, one of them on its way out
    let bad: THREE.MeshBasicMaterial | null = null;
    [[-3, 15.6], [0, 16.4], [3, 15.6], [-4.6, 19.6], [4.6, 19.6], [0, 19.6], [-6.4, 23.4], [6.4, 23.4]].forEach(([x, z], i) => {
      box(0.34, 0.07, 1.9, L(0xc4ccca), x, WEDGE_H - 0.06, z);
      const m = new THREE.MeshBasicMaterial({ color: 0xe6fff4, fog: false });
      if (i === 3) bad = m;
      [-0.08, 0.08].forEach((d) => box(0.05, 0.05, 1.8, m, x + d, WEDGE_H - 0.12, z));
      if (i !== 3) glow(0xbff0e0, x, 0.02, z, 4, 0.3, true);
    });
    roomTicks.push({ room, tick: (_d, t) => bad?.color.setScalar(Math.sin(t * 37) > 0.2 || Math.sin(t * 1.3) > 0.4 ? 0.95 : 0.25) });
    glow(0x9fdcff, 0, 2.35, 22.6, 3.4, 0.28);
  } else if (WASH === 'house') {
    kit.lampLit({ depth: 0.42, dark: 0xe8cfa4, house: 0xffe2b4, wash: (_t, c) => void c.setHex(0xffd49a) });
    wedge(hexTile(), [1.1, 0.96], 0.006, true);
    walls(wallTile(['#f1ebdd', '#ece5d5', '#f5f0e4'], '#c9bfab', 32, 16), 1.2, 0, 2.2);
    walls(tex(8, 8, (g) => px(g, '#4f7672', 0, 0, 8, 8)), 1, 2.18, 2.36);
    walls(tex(64, 64, (g, W, H, r) => {
      px(g, '#e6c98e', 0, 0, W, H);
      for (let i = 0; i < 260; i++) px(g, pick(r, ['#e2c488', '#eacf98', '#dfc083']), Math.floor(r() * W), Math.floor(r() * H), 5, 1);
    }), 2.6, 2.36, WEDGE_H);
    // pressed tin overhead
    wedge(tex(64, 64, (g, W, H) => {
      px(g, '#e4d9c0', 0, 0, W, H);
      g.strokeStyle = '#c4b698';
      g.lineWidth = 2;
      g.strokeRect(3, 3, 58, 58);
      g.strokeStyle = '#f4ecd8';
      g.strokeRect(6, 6, 52, 52);
      g.strokeStyle = '#c4b698';
      g.beginPath();
      g.arc(32, 32, 16, 0, 7);
      g.stroke();
      g.beginPath();
      g.arc(32, 32, 7, 0, 7);
      g.stroke();
    }), [1, 1], WEDGE_H - 0.02, false);
    [-1, 1].forEach((s) => {
      window_(s * 6.6, 6.2, 1.15, 2.75, dayStreet(), 0x4f7672);
      // the sun through them, on the floor in panes
      [-1, 0, 1].forEach((k) => {
        const m = add(new THREE.PlaneGeometry(1.7, 3.6), new THREE.MeshBasicMaterial({ color: 0xffd48a, transparent: true, opacity: 0.3, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), s * 6.0 + k * 1.95 - 1.2, 0.014, 22.6);
        m.rotation.set(-Math.PI / 2, 0, 0.35);
      });
      kit.dress('ficus', room, [1.1, 1.9, 1.1], [s * 9.4, 0, 25.9], 0, [], { uniform: true });
      kit.dress('monstera', room, [0.9, 1.1, 0.9], [s * 3.4, 0, 26.2], 0.5, [], { uniform: true });
    });
    // schoolhouse globes on brass stems
    [[-3, 16], [3, 16], [0, 18.8], [-5, 21.4], [5, 21.4]].forEach(([x, z]) => {
      box(0.03, 0.8, 0.03, L(0xb08a3e), x, WEDGE_H - 0.4, z);
      add(new THREE.SphereGeometry(0.24, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfff0cc, fog: false }), x, WEDGE_H - 0.95, z);
      glow(0xffd890, x, WEDGE_H - 0.95, z, 1.5, 0.4);
    });
  } else {
    kit.lampLit({ depth: 0.62, dark: 0x3a2c22, house: 0xffcf9a, wash: (_t, c) => void c.setHex(0xffb870) });
    wedge(concrete(), [4, 4], 0.006, true);
    walls(wallTile(['#8a4a38', '#7e4232', '#96543f', '#6f3a2c', '#8f5a48'], '#5b4c42', 32, 10.67), 1.9, 0, WEDGE_H);
    walls(wallTile(['#c8c4b4', '#bdb9a8', '#d0ccbd'], '#77705f', 32, 10.67), 1.9, 0, 1.3);
    wedge(tex(128, 128, (g, W, H, r) => {
      px(g, '#3a2e26', 0, 0, W, H);
      for (let k = 0; k < 4; k++) px(g, '#57432f', 0, k * 32, W, 12), px(g, '#6b5439', 0, k * 32, W, 2);
      for (let i = 0; i < 200; i++) px(g, 'rgba(0,0,0,0.2)', Math.floor(r() * W), Math.floor(r() * H), 8, 1);
    }), [3, 3], WEDGE_H - 0.02, false);
    // pipes: copper, painted mains, valves, drops down the walls
    const pipe = (a: [number, number, number], b: [number, number, number], rad: number, hex: number) => {
      const [A, B] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
      const m = add(new THREE.CylinderGeometry(rad, rad, A.distanceTo(B), 10), L(hex), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
    };
    [[4.55, 0.14, 0x9aa09a], [4.25, 0.07, 0xb8693a], [4.05, 0.05, 0xb8693a]].forEach(([y, rad, hex], i) => {
      [-1, 1].forEach((s) => {
        const o = 0.35 + i * 0.22;
        pipe([s * (halfAt(13) - o), y, 13], [s * (halfAt(26.6) - o), y, 26.6], rad, hex);
      });
      pipe([-halfAt(26.6) + 0.4, y, 26.6 - i * 0.24], [halfAt(26.6) - 0.4, y, 26.6 - i * 0.24], rad, hex);
      pipe([-halfAt(18) + 0.4, y, 18.2 + i * 0.4], [halfAt(18) - 0.4, y, 18.2 + i * 0.4], rad, hex);
    });
    [-1, 1].forEach((s) => {
      [15.4, 17.7, 20, 22.4, 24.8].forEach((z, i) => {
        pipe([s * (halfAt(z) - 0.12), 1.5, z], [s * (halfAt(z) - 0.12), 4.3, z], 0.05, i % 2 ? 0xb8693a : 0x9aa09a);
        const v = add(new THREE.TorusGeometry(0.1, 0.02, 6, 14), L(0xb03a2c), s * (halfAt(z) - 0.24), 2.1, z, -s * (Math.PI / 2 - T8));
        void v;
      });
      // sheets drying at the back, and high barred windows
      const g = window_(s * 6.6, 3.4, 3.2, 0.95, dayStreet(), 0x3f3a36);
      void g;
      for (let k = 0; k < 4; k++) {
        const x = s * (3.4 + k * 1.75);
        const m = add(new THREE.PlaneGeometry(1.5, 1.9, 8, 6), L([0xe8e2d2, 0xdcd4c0, 0xf0eadc, 0xd4ccb8][k], { side: THREE.DoubleSide }), x, 1.95, 25.2 + (k % 2) * 0.3);
        const p = m.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 6 + k) * 0.05 * (1 - p.getY(i)));
        m.geometry.computeVertexNormals();
      }
      pipe([s * 2.4, 2.92, 25.35], [s * 9.6, 2.92, 25.35], 0.015, 0xd8cdb0);
    });
    // caged bulbs, and steam
    [[-3, 15.6], [3, 15.6], [0, 17.2], [-5, 20.6], [5, 20.6], [0, 20.6]].forEach(([x, z]) => {
      box(0.02, 0.9, 0.02, L(0x1c1a18), x, WEDGE_H - 0.45, z);
      add(new THREE.ConeGeometry(0.34, 0.2, 14, 1, true), L(0x2f4a42, { side: THREE.DoubleSide }), x, WEDGE_H - 0.92, z);
      add(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe0a0, fog: false }), x, WEDGE_H - 1.04, z);
      glow(0xffb860, x, WEDGE_H - 1.04, z, 2, 0.55);
      glow(0xffb860, x, 0.02, z, 4.2, 0.4, true);
    });
    const r = seeded(4);
    const puffs = Array.from({ length: 34 }, () => {
      const s = glow(0xd8c8b4, (r() - 0.5) * 13, r() * 4, 15 + r() * 11, 1.6 + r() * 2, 0.09);
      return { s, y: s.position.y };
    });
    roomTicks.push({ room, tick: (_d, t) => puffs.forEach((p, i) => (p.s.position.y = 0.3 + ((p.y + t * 0.18 + i * 0.1) % 4.4))) });
  }
}
