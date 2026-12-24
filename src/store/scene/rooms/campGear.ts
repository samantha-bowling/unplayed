import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { StoreItem } from '../../data/inventory';
import type { Readable } from '../../engine/readable';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import type { RoomKit } from './kit';

type G = CanvasRenderingContext2D;

/** Waxed canvas: a weave, creases, and a scuffed foot. */
export function canvasTex(base: string, dark: string, light: string, seed: number): THREE.CanvasTexture {
  const t = canvasTexture(64, 64, (g, W, H) => {
    const r = seeded(seed);
    px(g, base, 0, 0, W, H);
    for (let i = 0; i < 900; i++) px(g, r() < 0.55 ? dark : light, Math.floor(r() * W), Math.floor(r() * H), r() < 0.5 ? 2 : 1, 1);
    for (let i = 0; i < 9; i++) {
      let x = r() * W;
      const y = r() * H;
      const n = 6 + r() * 14;
      for (let k = 0; k < n; k++) {
        px(g, dark, Math.floor(x), Math.floor(y + k), 1, 1);
        px(g, light, Math.floor(x) + 1, Math.floor(y + k), 1, 1);
        x += (r() - 0.5) * 1.6;
      }
    }
    for (let i = 0; i < 220; i++) px(g, '#4a3e2c', Math.floor(r() * W), Math.floor(H - 1 - r() * r() * 12), 2, 1);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A soft, stuffed shape: rounded-rectangle rings stacked up. Each ring is [height, half width, half depth]. */
export function sack(rings: Array<[number, number, number]>, capped = false): THREE.BufferGeometry {
  const N = 28;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const top = rings[rings.length - 1][0];
  rings.forEach(([y, w, d], j) => {
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      // a squarish oval, with the lumps of what's packed inside
      const lump = 1 + Math.sin(a * 3 + j * 1.7) * 0.012 + Math.sin(a * 5 - j) * 0.01;
      pos.push(Math.sign(c) * Math.abs(c) ** 0.62 * w * lump, y, Math.sign(s) * Math.abs(s) ** 0.62 * d * lump);
      uv.push((i / N) * 3, y / top);
      if (j && i < N) {
        const [p, q] = [j * (N + 1) + i, (j - 1) * (N + 1) + i];
        idx.push(q, p, q + 1, q + 1, p, p + 1);
      }
    }
  });
  if (capped) {
    const c = pos.length / 3;
    pos.push(0, top + 0.01, 0);
    uv.push(0.5, 1);
    for (let i = 0; i < N; i++) idx.push((rings.length - 1) * (N + 1) + i, c, (rings.length - 1) * (N + 1) + i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * The backpack the pedestal stands in: a waxed-canvas rucksack taller than your waist, stuffed, with leather straps,
 * a front pocket, a tin mug and a bedroll lashed across its foot. Open at the top; its front (the pocket) is toward -z,
 * the way in. Returns the flap, hinged along the back: rotation.x 0 shut, negative open. `worn`: on somebody's back, so
 * its shoulder straps are up to them.
 */
export function buildRucksack(kit: Pick<RoomKit, 'L' | 'add' | 'box'>, g: THREE.Group, H: number, worn = false): THREE.Group {
  const { L, add, box } = kit;
  const cloth = L(0xffffff, { map: canvasTex('#4a6238', '#3a5030', '#5e7848', 5), side: THREE.DoubleSide });
  const trim = L(0xffffff, { map: canvasTex('#3a4c30', '#2c3c26', '#4a5e3c', 6), side: THREE.DoubleSide });
  const leather = L(0x7a4a26);
  const brass = L(0xd8a840, { emissive: 0x2a1c04 });
  add(
    sack([
      [0, 0.3, 0.24],
      [0.05, 0.38, 0.31],
      [0.25, 0.41, 0.34],
      [0.55, 0.4, 0.33],
      [0.82, 0.36, 0.3],
      [H - 0.06, 0.34, 0.28],
      [H, 0.36, 0.295],
    ]),
    cloth,
    0,
    0,
    0,
    0,
    g,
  );
  // the drawstring round its mouth
  const cord = new THREE.CatmullRomCurve3(
    Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return new THREE.Vector3(Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.62 * 0.352, H - 0.05, Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.62 * 0.29);
    }),
    true,
  );
  add(new THREE.TubeGeometry(cord, 40, 0.012, 5, true), L(0xd8c79a), 0, 0, 0, 0, g);
  // a pocket on the front with its own little flap and buckle, and one on each side
  const pocket = (x: number, y: number, z: number, ry: number, w: number, h: number) => {
    const p = new THREE.Group();
    p.position.set(x, y, z);
    p.rotation.y = ry;
    g.add(p);
    add(sack([[0, w * 0.44, 0.05], [0.04, w * 0.5, 0.1], [h * 0.6, w * 0.5, 0.1], [h, w * 0.46, 0.06]], true), cloth, 0, 0, 0, 0, p);
    add(sack([[0, w * 0.53, 0.115], [h * 0.3, w * 0.52, 0.11], [h * 0.36, w * 0.47, 0.07]], true), trim, 0, h * 0.68, 0, 0, p);
    box(0.045, h * 0.42, 0.012, leather, 0, h * 0.7, -0.118, 0, p);
    box(0.065, 0.05, 0.016, brass, 0, h * 0.6, -0.124, 0, p);
  };
  pocket(0, 0.34, -0.33, 0, 0.44, 0.36);
  pocket(-0.41, 0.2, 0, Math.PI / 2, 0.36, 0.34);
  pocket(0.41, 0.2, 0, -Math.PI / 2, 0.36, 0.34);
  // two straps up the front, buckled under the flap; the shoulder straps down the back
  [-0.27, 0.27].forEach((x) => {
    box(0.05, 0.66, 0.014, leather, x, 0.58, -0.335, 0, g).rotation.x = 0.05;
    box(0.075, 0.06, 0.02, brass, x, 0.78, -0.33, 0, g);
  });
  (worn ? [] : [-0.17, 0.17]).forEach((x) => {
    const s = new THREE.CatmullRomCurve3([new THREE.Vector3(x * 0.7, 0.9, 0.28), new THREE.Vector3(x, 0.8, 0.44), new THREE.Vector3(x * 1.3, 0.45, 0.46), new THREE.Vector3(x * 1.5, 0.12, 0.3)]);
    add(new THREE.TubeGeometry(s, 14, 0.028, 5), leather, 0, 0, 0, 0, g);
  });
  // the bedroll across its foot: a striped blanket rolled up, its spiral showing at the ends, two straps round it
  const stripe = canvasTexture(64, 16, (c, W, Hh) => {
    const r = seeded(21);
    px(c, '#a83228', 0, 0, W, Hh);
    [6, 54].forEach((x) => {
      px(c, '#e8d8b0', x, 0, 4, Hh);
      px(c, '#28404a', x + (x < 32 ? 5 : -3), 0, 2, Hh);
    });
    for (let i = 0; i < 130; i++) px(c, r() < 0.5 ? '#8a2820' : '#bc4436', Math.floor(r() * W), Math.floor(r() * Hh), 1, 2);
  });
  const spiral = canvasTexture(32, 32, (c) => {
    px(c, '#8a2820', 0, 0, 32, 32);
    for (let a = 0; a < 26; a += 0.05) px(c, a % 6.28 < 3.4 ? '#e8d8b0' : '#d8b890', Math.round(16 + Math.cos(a) * a * 0.58), Math.round(16 + Math.sin(a) * a * 0.58), 1, 1);
  });
  const rollG = new THREE.CylinderGeometry(0.13, 0.13, 0.8, 16);
  // the stripes run round it: its length is the picture's width
  const ruv = rollG.attributes.uv;
  for (let i = 0; i < 34; i++) ruv.setXY(i, ruv.getY(i), ruv.getX(i));
  const roll = add(rollG, [L(0xffffff, { map: stripe }), L(0xffffff, { map: spiral }), L(0xffffff, { map: spiral })], 0, 0.14, -0.46, 0, g);
  roll.rotation.z = Math.PI / 2;
  [-0.24, 0.24].forEach((x) => {
    const st = add(new THREE.TorusGeometry(0.135, 0.014, 5, 18), leather, x, 0.14, -0.46, Math.PI / 2, g);
    st.scale.z = 1.9;
    box(0.05, 0.045, 0.02, brass, x, 0.19, -0.585, 0, g);
  });
  // a tin mug on a loop, off the side pocket
  const mug = new THREE.Group();
  mug.position.set(-0.55, 0.52, -0.1);
  mug.rotation.z = 0.25;
  g.add(mug);
  add(new THREE.CylinderGeometry(0.055, 0.05, 0.1, 10), L(0x4a7ab0), 0, 0, 0, 0, mug);
  add(new THREE.CylinderGeometry(0.058, 0.058, 0.012, 10), L(0xf4efe2), 0, 0.05, 0, 0, mug);
  add(new THREE.TorusGeometry(0.032, 0.008, 5, 10), L(0x4a7ab0), 0.065, 0, 0, 0, mug);
  // the flap: a padded lid hinged at the back
  const flap = new THREE.Group();
  flap.position.set(0, H, 0.29);
  g.add(flap);
  const lid = add(sack([[-0.05, 0.4, 0.34], [0.02, 0.405, 0.345], [0.07, 0.36, 0.3], [0.095, 0.2, 0.16]], true), trim, 0, 0, -0.3, 0, flap);
  lid.scale.y = 1.15;
  [-0.27, 0.27].forEach((x) => box(0.05, 0.22, 0.014, leather, x, -0.08, -0.655, 0, flap));
  return flap;
}

const WHEN = ['this weekend', 'next weekend', 'the one after', 'long weekend', 'when it rains', 'after the finale', 'after the patch', 'soon'];
const clean = (t: string) => t.replace(/[^\x20-\x7e]/g, '').trim();

/** The trail register: the games that have waited longest, signed in as hikers. */
export function trailRegister(waiting: StoreItem[]): Readable {
  const rows = waiting.slice(0, 9);
  return {
    title: 'The trail register',
    w: 330,
    h: 400,
    draw: (g, w, h) => {
      const u = w / 330;
      px(g, '#f2e8cc', 0, 0, w, h);
      g.textBaseline = 'alphabetic';
      g.fillStyle = '#4a3420';
      g.textAlign = 'center';
      g.font = `bold ${20 * u}px Georgia, serif`;
      g.fillText('TRAIL REGISTER', w / 2, 32 * u);
      g.font = `italic ${10.5 * u}px Georgia, serif`;
      g.fillText('Please sign in before you set out.', w / 2, 48 * u);
      g.font = `bold ${9 * u}px monospace`;
      g.textAlign = 'left';
      g.fillText('HIKER', 20 * u, 72 * u);
      g.fillText('SETTING OUT', 208 * u, 72 * u);
      px(g, '#4a3420', 16 * u, 78 * u, w - 32 * u, 1.5 * u);
      rows.forEach((it, i) => {
        const y = (102 + i * 27) * u;
        g.fillStyle = i % 3 === 1 ? '#2a4a7a' : '#2c2a34';
        g.font = `${15 * u}px "Cedarville Cursive", cursive`;
        let t = clean(it.title) || 'A game';
        if (g.measureText(t).width > 176 * u) {
          while (t.length > 3 && g.measureText(`${t}...`).width > 176 * u) t = t.slice(0, -1);
          t = `${t.trim()}...`;
        }
        g.fillText(t, 20 * u, y);
        g.fillText(WHEN[(i * 5 + it.appId) % WHEN.length], 208 * u, y);
        px(g, 'rgba(74,52,32,0.25)', 16 * u, y + 7 * u, w - 32 * u, 1 * u);
      });
      g.fillStyle = '#4a3420';
      g.font = `italic ${10.5 * u}px Georgia, serif`;
      g.textAlign = 'center';
      g.fillText('Nobody has signed out yet. Everybody is still packing.', w / 2, h - 20 * u);
    },
  };
}

/** The back of the trail map: planks with the camp's notices pinned up, the register on its string among them. */
/** The back of the flip board: which way camp is, painted on planks. */
export function backToCampTex(): THREE.CanvasTexture {
  return canvasTexture(270, 54, (g) => {
    px(g, '#6b4a2e', 0, 0, 270, 54);
    for (let i = 0; i < 60; i++) px(g, i % 2 ? '#5d3f26' : '#775336', (i * 67) % 262, (i * 23) % 54, 14 + ((i * 7) % 18), 1);
    [17, 35].forEach((y) => px(g, '#3a2616', 0, y, 270, 2));
    g.fillStyle = '#f4e8c8';
    g.textAlign = 'center';
    g.font = 'bold 22px monospace';
    g.fillText('BACK TO CAMP', 135, 25);
    g.font = 'bold 11px monospace';
    g.fillText('FIRE, SNACKS, THE WAY OUT', 135, 45);
    // an arrow each side: straight ahead
    [22, 248].forEach((x) => {
      g.beginPath();
      g.moveTo(x, 9);
      g.lineTo(x - 11, 24);
      g.lineTo(x + 11, 24);
      g.closePath();
      g.fill();
      g.fillRect(x - 4, 23, 8, 20);
    });
  });
}

export function noticeBackTex(): THREE.CanvasTexture {
  return canvasTexture(256, 160, (g: G, W, H) => {
    const r = seeded(31);
    for (let k = 0; k < 5; k++) {
      px(g, ['#6b4c2a', '#745432', '#634626', '#6f4f2e', '#664828'][k], 0, k * 32, W, 32);
      px(g, '#3e2a16', 0, k * 32, W, 2);
      for (let i = 0; i < 60; i++) px(g, r() < 0.6 ? '#5a3e20' : '#80603a', Math.floor(r() * W), k * 32 + 3 + Math.floor(r() * 28), 4 + Math.floor(r() * 18), 1);
    }
    const note = (x: number, y: number, w: number, h: number, c: string, lines: string[], ink = '#2c2a34', head = 11) => {
      px(g, 'rgba(0,0,0,0.35)', x + 2, y + 3, w, h);
      px(g, c, x, y, w, h);
      g.fillStyle = ink;
      g.textAlign = 'center';
      lines.forEach((t, i) => {
        g.font = `bold ${i ? 8 : head}px monospace`;
        g.fillText(t, x + w / 2, y + 16 + i * 11);
      });
      px(g, '#d62828', x + w / 2 - 2, y + 2, 4, 4);
    };
    note(28, 10, 64, 62, '#f2d24a', ['BEARS', 'THE BEAR', 'IS FINE.', 'LEAVE IT BE.'], '#2c2418', 13);
    note(28, 88, 64, 40, '#f4efe2', ['QUIET', 'HOURS: ALL'], '#2c2a34', 11);
    note(166, 12, 62, 44, '#cfe4f0', ['WEATHER', 'CLEAR, STARS', 'NO CHANGE'], '#22405a', 11);
    note(166, 78, 62, 66, '#f4c8b8', ['FIRE DANGER', 'LOW', '(MALLOWS:', 'EXTREME)'], '#6a2418', 9);
  });
}

/** Eyes in the trees: pairs that blink, and go when you come close. `at` is where you stand, room-local. */
export function buildEyes(kit: RoomKit, spots: Array<[number, number, number]>, at: () => [number, number] | null, onGone: () => void) {
  const { room, roomTicks, inward } = kit;
  const one = (dx: number) => {
    const c = new THREE.CircleGeometry(0.035, 7);
    c.scale(1, 1.25, 1);
    c.translate(dx, 0, 0);
    return c;
  };
  const geo = mergeGeometries([one(-0.065), one(0.065)]) ?? one(0);
  const eyes = spots.map(([x, y, z], i) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: [0xffe07a, 0xc8ff9a, 0xffc070][i % 3], fog: false, side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.rotation.y = inward(Math.sign(x));
    m.scale.setScalar(1.3 + (i % 3) * 0.25);
    m.visible = false;
    room.add(m);
    // how long until they open; when they next blink
    return { m, wait: 2 + i * 2.3, blink: 2, k: 0 };
  });
  const near = (e: (typeof eyes)[number], d: number) => {
    const p = at();
    return !!p && Math.hypot(p[0] - e.m.position.x, p[1] - e.m.position.z) < d;
  };
  roomTicks.push({
    room,
    tick: (dt, t) => {
      const d = Math.min(dt, 0.1);
      eyes.forEach((e, i) => {
        if (e.wait > 0) {
          e.wait -= d;
          // (they don't open again while you're standing there)
          if (e.wait <= 0 && near(e, 5.8)) e.wait = 2;
          e.m.visible = e.wait <= 0;
          e.blink = t + 1.5;
          return;
        }
        if (near(e, 4.4)) {
          e.m.visible = false;
          e.wait = 9 + i * 1.7;
          onGone();
          return;
        }
        // open, a quick blink now and then, sometimes twice
        const b = t - e.blink;
        if (b > 0.3) e.blink = t + (Math.sin(t * 3.1 + i) > 0.5 ? 0.12 : 2.2 + (i % 4) * 0.8);
        const s = e.m.scale.x;
        e.m.scale.y = s * (b > 0 && b < 0.16 ? 0.08 : 1);
      });
    },
  });
}
