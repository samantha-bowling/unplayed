import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../engine/textures';
import { seeded } from '../lib/picker';

/**
 * What the hallway and the rooms off it are made of (hall.ts puts the rooms together): painted block, worn
 * tile, bare concrete, and the pipes, ducts and shade that say nobody was supposed to see this part.
 */

const shadeOf = (c: string, k: number) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
const G = (g: CanvasRenderingContext2D, fn: () => void) => {
  g.save();
  fn();
  g.restore();
};

/** Painted block, floor to ceiling in one picture: 1.6 m wide, `h` tall, so paint lines and scuffs land at real heights. */
export function blockWall(h: number, o: { base: string; band?: string; bandH?: number; stripe?: string; scuffs?: number; stains?: number; seed: number }) {
  const S = 60;
  const rnd = seeded(o.seed);
  const W = 1.6 * S;
  const H = Math.round(h * S);
  const t = canvasTexture(W, H, (g) => {
    const bandY = H - (o.bandH ?? 0) * S;
    px(g, o.base, 0, 0, W, H);
    if (o.band) px(g, o.band, 0, bandY, W, H);
    const at = (y: number) => (o.band && y >= bandY ? o.band : o.base);
    // each block a shade off its neighbors, lit along the top of the joint, dark under it
    const bh = 0.2 * S;
    const bw = 0.4 * S;
    for (let r = 0; r * bh < H; r++) {
      const y = H - (r + 1) * bh;
      for (let c = -1; c < 5; c++) {
        const x = c * bw + (r % 2 ? bw / 2 : 0);
        // the picture wraps, so the block split by the edge is one block
        const k = 0.965 + ((((c + 4) % 4) * 37 + r * 53) % 11) / 160;
        px(g, shadeOf(at(y + 2), k), x, y, bw, bh);
        px(g, shadeOf(at(y + 2), 0.74), x, y, 1, bh);
        px(g, shadeOf(at(y + 2), 1.12), x + 1, y, 1, bh);
      }
      px(g, shadeOf(at(y), 0.72), 0, y, W, 1);
      px(g, shadeOf(at(y + 2), 1.13), 0, y + 1, W, 1);
    }
    for (let i = 0; i < 420; i++) {
      const y = Math.floor(rnd() * H);
      px(g, shadeOf(at(y), 0.93 + rnd() * 0.12), Math.floor(rnd() * W), y, 1, 1);
    }
    if (o.stripe) {
      px(g, o.stripe, 0, bandY - 5, W, 5);
      px(g, shadeOf(o.stripe, 0.7), 0, bandY, W, 1);
    }
    // where carts and boxes have caught it, and the dirt along the bottom
    for (let i = 0; i < (o.scuffs ?? 0); i++) {
      const y = H - (0.22 + rnd() * 0.75) * S;
      G(g, () => {
        g.globalAlpha = 0.25 + rnd() * 0.3;
        px(g, rnd() < 0.7 ? '#2c2a2e' : '#e8e4d8', rnd() * W, y, 5 + rnd() * 20, 1);
      });
    }
    for (let i = 0; i < 9; i++) px(g, `rgba(30,26,24,${0.05})`, 0, H - 12 + i, W, 12 - i);
    for (let i = 0; i < (o.stains ?? 0); i++) {
      const x = rnd() * W;
      const l = 20 + rnd() * 50;
      for (let q = 0; q < 6; q++) px(g, 'rgba(70,56,38,.06)', x + q * 0.6, 0, 6 - q, l * (1 - q / 8));
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  /** For a stretch `len` long; `part` is how much of the height it covers, counted down from the ceiling. */
  return (len: number, part = h) => {
    const c = t.clone();
    c.needsUpdate = true;
    c.repeat.set(len / 1.6, part / h);
    c.offset.y = 1 - part / h;
    return c;
  };
}

/** Checkered tile the size of the room, with the shine worn off down the middle of where people walk. */
export function checkerFloor(w: number, d: number, o: { a: string; b: string; tile: number; seed: number; wear?: Array<[x: number, z: number, r: number]>; odd?: string }) {
  const S = 40;
  const rnd = seeded(o.seed);
  return canvasTexture(Math.round(w * S), Math.round(d * S), (g, W, H) => {
    const T = o.tile * S;
    for (let i = 0; i * T < W; i++)
      for (let j = 0; j * T < H; j++) {
        const c = o.odd && rnd() < 0.02 ? o.odd : (i + j) % 2 ? o.a : o.b;
        px(g, shadeOf(c, 0.96 + rnd() * 0.07), Math.floor(i * T), Math.floor(j * T), Math.ceil(T), Math.ceil(T));
        px(g, 'rgba(30,26,24,.22)', Math.floor(i * T), Math.floor(j * T), Math.ceil(T), 1);
        px(g, 'rgba(30,26,24,.22)', Math.floor(i * T), Math.floor(j * T), 1, Math.ceil(T));
        for (let q = 0; q < 3; q++) px(g, rnd() < 0.5 ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.09)', i * T + rnd() * T, j * T + rnd() * T, 1 + rnd() * 2, 1);
      }
    (o.wear ?? []).forEach(([x, z, r]) => {
      const gr = g.createRadialGradient(x * S, z * S, 0, x * S, z * S, r * S);
      gr.addColorStop(0, 'rgba(112,100,84,.28)');
      gr.addColorStop(1, 'rgba(112,100,84,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    });
    for (let i = 0; i < w * d * 1.6; i++) {
      G(g, () => {
        g.translate(rnd() * W, rnd() * H);
        g.rotate(rnd() * 3);
        px(g, 'rgba(24,22,26,.3)', 0, 0, 4 + rnd() * 9, 1);
      });
    }
  });
}

/** Bare concrete with a saw-cut grid, oil spots, and yellow lines round where the pallets go. */
export function concreteFloor(w: number, d: number, lines: Array<[x0: number, z0: number, x1: number, z1: number]>) {
  const S = 40;
  const rnd = seeded(88);
  return canvasTexture(Math.round(w * S), Math.round(d * S), (g, W, H) => {
    px(g, '#86837c', 0, 0, W, H);
    for (let i = 0; i < 90; i++) {
      const x = rnd() * W;
      const z = rnd() * H;
      const r = 14 + rnd() * 44;
      const gr = g.createRadialGradient(x, z, 0, x, z, r);
      const c = rnd() < 0.5 ? '110,107,100' : '156,152,144';
      gr.addColorStop(0, `rgba(${c},.3)`);
      gr.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = gr;
      g.fillRect(x - r, z - r, r * 2, r * 2);
    }
    for (let i = 0; i < 2600; i++) px(g, rnd() < 0.5 ? 'rgba(40,38,36,.16)' : 'rgba(255,250,240,.12)', rnd() * W, rnd() * H, 1, 1);
    [1 / 3, 2 / 3].forEach((k) => px(g, '#55524c', Math.round(W * k), 0, 1, H));
    px(g, '#55524c', 0, H / 2, W, 1);
    // a crack that found its own way
    let x = W * 0.12;
    let z = 0;
    while (z < H * 0.62) {
      px(g, '#4c4944', x, z, 1, 2);
      z += 1.5;
      x += (rnd() - 0.44) * 2.4;
    }
    lines.forEach(([x0, z0, x1, z1]) => {
      const L = (a: number, b: number, c: number, e: number) => {
        for (let q = 0; q < Math.max(c, e); q += 2) {
          if (rnd() < 0.13) continue; // worn through
          const horiz = c > e;
          px(g, rnd() < 0.2 ? '#b8952c' : '#d8b038', a + (horiz ? q : 0), b + (horiz ? 0 : q), horiz ? 2 : 3, horiz ? 3 : 2);
        }
      };
      L(x0 * S, z0 * S, (x1 - x0) * S, 3);
      L(x0 * S, z1 * S, (x1 - x0) * S, 3);
      L(x0 * S, z0 * S, 3, (z1 - z0) * S);
      L(x1 * S, z0 * S, 3, (z1 - z0) * S + 3);
    });
    [[0.55, 0.7, 16], [0.3, 0.35, 11], [0.72, 0.28, 9]].forEach(([a, b, r]) => {
      g.fillStyle = 'rgba(28,24,26,.3)';
      g.beginPath();
      g.ellipse(a * W, b * H, r, r * 0.7, 0.4, 0, 7);
      g.fill();
      g.beginPath();
      g.ellipse(a * W + r * 0.9, b * H + 5, r * 0.4, r * 0.3, 0, 0, 7);
      g.fill();
    });
  });
}

/** Colored parts merged into one lit mesh. */
export function partsKit() {
  const parts: THREE.BufferGeometry[] = [];
  const c = new THREE.Color();
  const put = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const f = geo.index ? geo.toNonIndexed() : geo;
    if (f !== geo) geo.dispose();
    f.deleteAttribute('uv');
    f.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    f.computeVertexNormals();
    c.set(color);
    const n = f.getAttribute('position').count;
    const cs = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) cs.set([c.r, c.g, c.b], i * 3);
    f.setAttribute('color', new THREE.BufferAttribute(cs, 3));
    parts.push(f);
  };
  const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, ry = 0) => put(new THREE.BoxGeometry(w, h, d), color, x, y, z, 0, ry);
  /** A pipe through these points, elbows rounded. */
  const pipe = (pts: Array<[number, number, number]>, r: number, color: number) => {
    const path = new THREE.CurvePath<THREE.Vector3>();
    const V = pts.map((p) => new THREE.Vector3(...p));
    let from = V[0];
    for (let i = 1; i < V.length; i++) {
      if (i === V.length - 1) {
        path.add(new THREE.LineCurve3(from, V[i]));
        break;
      }
      const inn = V[i].clone().add(from.clone().sub(V[i]).setLength(r * 2.5));
      const out = V[i].clone().add(V[i + 1].clone().sub(V[i]).setLength(r * 2.5));
      path.add(new THREE.LineCurve3(from, inn));
      path.add(new THREE.QuadraticBezierCurve3(inn, V[i], out));
      from = out;
    }
    put(new THREE.TubeGeometry(path, Math.max(2, (V.length - 1) * 8), r, 7), color, 0, 0, 0);
  };
  return {
    put,
    box,
    pipe,
    done: (extra: THREE.MeshLambertMaterialParameters = {}) => {
      const mesh = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshLambertMaterial({ vertexColors: true, ...extra }));
      parts.forEach((p) => p.dispose());
      return mesh;
    },
  };
}

/** Soft shade on a floor: under each footprint and along the walls. [x0, x1, z0, z1], as the obstacles are. */
export function roomShade(room: [number, number, number, number], feet: Array<[number, number, number, number]>, edge = 0.38) {
  const [X0, X1, Z0, Z1] = room;
  const S = 32;
  const map = canvasTexture(Math.round((X1 - X0) * S), Math.round((Z1 - Z0) * S), (g, w, h) => {
    feet.forEach(([a, b, c, d]) => {
      if (b < X0 || a > X1 || d < Z0 || c > Z1) return;
      for (let i = 0; i < 9; i++) {
        const o = 0.24 * (1 - i / 9) ** 1.4 * S;
        g.fillStyle = `rgba(8,6,16,${0.08 + i * 0.028})`;
        g.beginPath();
        g.roundRect((a - X0) * S - o, (c - Z0) * S - o, (b - a) * S + o * 2, (d - c) * S + o * 2, o + 2);
        g.fill();
      }
    });
    for (let i = 0; i < 8; i++) {
      const o = edge * (1 - i / 8) * S;
      g.fillStyle = 'rgba(8,6,16,.1)';
      g.fillRect(0, 0, o, h);
      g.fillRect(w - o, 0, o, h);
      g.fillRect(o, 0, w - o * 2, o);
      g.fillRect(o, h - o, w - o * 2, o);
    }
  });
  map.magFilter = map.minFilter = THREE.LinearFilter;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  m.material.userData.seeThrough = true;
  m.rotation.x = -Math.PI / 2;
  m.position.set((X0 + X1) / 2, 0.009, (Z0 + Z1) / 2);
  return m;
}
