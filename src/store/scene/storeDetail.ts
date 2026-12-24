import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';
import { seeded } from '../lib/picker';
import type { Phase } from '../engine/timeOfDay';
import { SKY, skyColor } from '../engine/sky';
import { buildPaintedCar } from './lotLife';

/**
 * What grounds the front store: shade where furniture meets the carpet, printed spines on the filler
 * stock, the parking lot past the glass, and light that follows the player's clock.
 */

/** Soft shade under everything with a footprint, and along the walls. One see-through sheet on the carpet. */
export function floorShade(W: number, D: number, blocks: Array<[number, number, number, number]>) {
  const S = 32; // pixels to a meter
  const map = canvasTexture(W * S, Math.ceil(D * S), (g, w, h) => {
    const cx = (x: number) => (x + W / 2) * S;
    const cz = (z: number) => (z + D) * S;
    blocks.forEach(([x0, x1, z0, z1]) => {
      for (let i = 0; i < 9; i++) {
        const o = 0.3 * (1 - i / 9) ** 1.4 * S;
        g.beginPath();
        g.roundRect(cx(x0) - o, cz(z0) - o, (x1 - x0) * S + o * 2, (z1 - z0) * S + o * 2, o + 2);
        g.fillStyle = `rgba(8,6,20,${0.09 + i * 0.03})`;
        g.fill();
      }
    });
    for (let i = 0; i < 8; i++) {
      const o = 0.42 * (1 - i / 8) * S;
      g.fillStyle = 'rgba(8,6,20,.1)';
      g.fillRect(0, 0, o, h);
      g.fillRect(w - o, 0, o, h);
      g.fillRect(o, 0, w - o * 2, o);
      g.fillRect(o, h - o, w - o * 2, o);
    }
  });
  map.magFilter = map.minFilter = THREE.LinearFilter;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, 0.012, -D / 2);
  m.renderOrder = 1;
  return m;
}

/** Printed cases for the filler stock: six designs in one picture, each design its own box geometry. */
export const SPINE_KINDS = 6;
/** The print is painted on mid gray, so a case's color times this comes out as the color itself. */
export const SPINE_LIFT = 1 / new THREE.Color('#808080').r;

export function spineTexture() {
  const rnd = seeded(1994);
  // each design: a 16 px spine, then a 44 px cover, 64 px tall
  return canvasTexture(64 * SPINE_KINDS, 64, (g, w, h) => {
    px(g, '#808080', 0, 0, w, h);
    for (let k = 0; k < SPINE_KINDS; k++) {
      const x = k * 64;
      const light = '#e8e8e8';
      px(g, '#5c5c5c', x, 0, 1, h);
      px(g, '#9c9c9c', x + 14, 0, 2, h);
      // the spine: a band, a title running down it, a maker's mark
      if (k % 3 === 0) px(g, '#bdbdbd', x, 0, 16, 9);
      if (k % 3 === 1) px(g, '#4a4a4a', x, 46, 16, 18);
      if (k % 3 === 2) {
        px(g, '#c8c8c8', x, 0, 16, 3);
        px(g, '#c8c8c8', x, 55, 16, 3);
      }
      let y = 13;
      while (y < 42) {
        const l = 3 + Math.floor(rnd() * 6);
        px(g, light, x + 5, y, 6, l);
        px(g, '#808080', x + 7, y + 1, 1, Math.max(1, l - 2));
        y += l + (rnd() < 0.3 ? 4 : 1);
      }
      px(g, k % 2 ? light : '#4a4a4a', x + 5, 50, 6, 5);
      // the cover, seen on the odd one that leans
      px(g, '#6a6a6a', x + 20, 0, 44, h);
      px(g, light, x + 25, 7, 34, 6);
      px(g, '#a8a8a8', x + 25, 18, 34, 28);
      px(g, '#4a4a4a', x + 31 + k * 2, 24, 14, 22);
    }
  });
}

export function spineGeometry(kind: number) {
  const geo = new THREE.BoxGeometry(0.17, 0.24, 0.04);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const n = 64 * SPINE_KINDS;
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / 4); // +x -x +y -y +z -z
    const [u0, u1] = face < 2 ? [0.5, 15.5] : face < 4 ? [16.5, 19] : [20.5, 63.5];
    uv.setX(i, (kind * 64 + u0 + uv.getX(i) * (u1 - u0)) / n);
  }
  return geo;
}

export interface StoreMood {
  amb: [number, number];
  hemi: number;
  top: [number, number];
  lights: [number, number];
  ceiling: number;
  /** What comes in through the windows and lies on the carpet. */
  spill: [number, number];
  /** How far the spill reaches into the store, in meters. */
  reach: number;
}

export const STORE_MOOD: Record<Phase, StoreMood> = {
  dawn: { amb: [0xcfc6d6, 0.8], hemi: 0.5, top: [0xffd8c0, 0.7], lights: [0xf8ecd8, 4.8], ceiling: 0xa8a09a, spill: [0xffc0a0, 0.3], reach: 3.4 },
  day: { amb: [0xd6cfc2, 0.85], hemi: 0.55, top: [0xf4f1e2, 0.75], lights: [0xf6f2e4, 5], ceiling: 0xb0aa9c, spill: [0xfff0c8, 0.34], reach: 2.2 },
  dusk: { amb: [0xd4b0a8, 0.66], hemi: 0.42, top: [0xffb488, 0.62], lights: [0xffdcae, 5], ceiling: 0x9c8878, spill: [0xff8a50, 0.5], reach: 4.2 },
  night: { amb: [0xa8a0c4, 0.5], hemi: 0.3, top: [0xc8b8e8, 0.36], lights: [0xffdca8, 5.4], ceiling: 0x80766c, spill: [0x5a78d8, 0.2], reach: 2.6 },
};

/** The street in each light, kept to the same brightness as the lot out front (exterior.ts). */
const LOT: Record<Phase, { dark: boolean; far: string; lot: string; line: string; walk: string; trees: string[] }> = {
  dawn: { dark: false, far: '#7c7290', lot: '#403c4c', line: '#b4a8bc', walk: '#8a8292', trees: ['#46605a', '#526c5c', '#3c5650'] },
  day: { dark: false, far: '#8f8a92', lot: '#5a5864', line: '#e8e4d8', walk: '#b8b4ae', trees: ['#4a7a4a', '#5a8a50', '#3f6a48'] },
  dusk: { dark: true, far: '#2e2238', lot: '#2c2634', line: '#806c7c', walk: '#5a4a5a', trees: ['#1e1428'] },
  night: { dark: true, far: '#12101a', lot: '#16141e', line: '#4c4a5c', walk: '#2c2a38', trees: ['#0c0a14'] },
};
/** What the store's own window glass adds to the view: a cool shine by day, next to nothing after dark. */
export const GLASS_SHINE: Record<Phase, number> = { dawn: 0xa898b8, day: 0x9fc8d8, dusk: 0x6a4860, night: 0x1c1a34 };

/** The parking lot outside: the walk, the painted bays, parked cars, a lamp, and the strip mall across the road. */
export function buildLot() {
  const group = new THREE.Group();
  const texs: THREE.Texture[] = [];
  const flat = (w: number, h: number, m: THREE.MeshBasicMaterial, x: number, y: number, z: number, floor = false) => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    o.position.set(x, y, z);
    if (floor) o.rotation.set(-Math.PI / 2, 0, Math.PI);
    else o.rotation.y = Math.PI;
    o.userData.outside = true; // closing up doesn't turn the street off
    group.add(o);
    return o;
  };
  const mat = (clear = false) => new THREE.MeshBasicMaterial({ fog: false, transparent: clear, alphaTest: clear ? 0.02 : 0, depthWrite: !clear });
  const SKY_AT = { y: 11, z: 34, h: 26 };
  const skyM = mat();
  const mallM = mat(true);
  const groundM = mat();
  const lampM = mat(true);
  const roadM = mat(true);
  // the wide ones repeat past the edges of what's painted, so there's no end to them from the far corner
  flat(180, SKY_AT.h, skyM, 0, SKY_AT.y, SKY_AT.z);
  const mall = flat(128, 8, mallM, 0, 3.9, 27);
  mall.renderOrder = -5;
  flat(128, 27, groundM, 0, -0.16, 0.2 + 13.5, true);
  // the hatchback where it's parked out front (exterior.ts), the rest in the row across the way, behind where you'd stand
  // to look at the store: every one of them between its lines, end on to us
  const carM = new THREE.MeshBasicMaterial({ fog: false, vertexColors: true });
  ([[0x3fa08c, 7.5, 6.8, -0.05], [0xc8503a, 4.5, 16.6, 0.03], [0x5a6ab8, -4.5, 16.5, Math.PI - 0.04]] as const).forEach(([color, x, z, turn]) => {
    const c = buildPaintedCar(color, carM);
    c.position.set(x, -0.16, z);
    c.rotation.y = turn;
    c.traverse((o) => (o.userData.outside = true));
    group.add(c);
  });
  // a concrete stop at the head of each stall in the near row, as out front
  const stopM = new THREE.MeshBasicMaterial({ fog: false });
  const stops = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.12, 0.2), stopM, 10);
  for (let i = 0; i < 10; i++) stops.setMatrixAt(i, new THREE.Matrix4().makeTranslation(-13.5 + i * 3, -0.1, 4.75));
  stops.userData.outside = true;
  group.add(stops);
  flat(3, 6, lampM, -5.8, 2.85, 4.2).renderOrder = -2;
  // now and then somebody drives by, on the road past the lot
  const passing = flat(4.6, 1.75, roadM, -40, 0.75, 21);
  passing.renderOrder = -4;

  /** The one driving by, side on. */
  const car = (g: CanvasRenderingContext2D, w: number, h: number, body: string, dark: boolean) => {
    g.clearRect(0, 0, w, h);
    const base = new THREE.Color(body);
    const shade = (k: number) => '#' + base.clone().multiplyScalar(k * (dark ? 0.4 : 1)).getHexString();
    g.fillStyle = `rgba(5,4,14,${dark ? 0.6 : 0.45})`;
    g.beginPath();
    g.ellipse(w / 2, h - 5, w * 0.46, 4.5, 0, 0, 7);
    g.fill();
    // cabin
    const roof = [36, 24, 50, 7, 86, 7, 102, 24];
    g.fillStyle = shade(0.8);
    g.beginPath();
    for (let i = 0; i < 8; i += 2) g.lineTo(roof[i], roof[i + 1]);
    g.fill();
    g.fillStyle = dark ? '#1c2438' : '#a8d0dc';
    g.beginPath();
    g.lineTo(roof[0] + 5, 23); g.lineTo(roof[2] + 3, 10); g.lineTo(roof[4] - 3, 10); g.lineTo(roof[6] - 5, 23);
    g.fill();
    px(g, shade(0.8), 72, 8, 4, 16);
    // body
    g.fillStyle = shade(1);
    g.beginPath();
    g.roundRect(6, 22, w - 12, 23, [10, 8, 5, 5]);
    g.fill();
    px(g, shade(1.35), 12, 24, w - 24, 2);
    px(g, shade(0.65), 8, 38, w - 16, 7);
    px(g, shade(0.55), 73, 26, 1, 16);
    px(g, dark ? '#4a4858' : '#d8d6e0', 78, 30, 7, 2);
    px(g, dark ? '#5a5868' : '#c8c6d0', 3, 39, 11, 4);
    px(g, dark ? '#5a5868' : '#c8c6d0', w - 14, 39, 11, 4);
    px(g, '#fff6c8', w - 13, 28, 6, 5);
    px(g, '#ff3c38', 7, 28, 5, 6);
    [31, w - 33].forEach((x) => {
      g.fillStyle = '#0c0a12';
      g.beginPath(); g.arc(x, 46, 11, 0, 7); g.fill();
      g.fillStyle = dark ? '#4a4858' : '#b8b6c4';
      g.beginPath(); g.arc(x, 46, 5.5, 0, 7); g.fill();
      g.fillStyle = '#2a2836';
      g.beginPath(); g.arc(x, 46, 2, 0, 7); g.fill();
    });
    if (dark) {
      const b = g.createLinearGradient(w - 8, 0, w, 0);
      b.addColorStop(0, 'rgba(255,240,190,.7)'); b.addColorStop(1, 'rgba(255,240,190,0)');
      g.fillStyle = b;
      g.fillRect(w - 8, 26, 8, 14);
    }
  };

  const paint = (phase: Phase) => {
    texs.splice(0).forEach((t) => t.dispose());
    const L = LOT[phase];
    const set = (m: THREE.MeshBasicMaterial, t: THREE.Texture) => {
      if (m === skyM || m === mallM || m === groundM) {
        t.wrapS = THREE.RepeatWrapping;
        t.repeat.x = 2;
        t.offset.x = 0.5; // the painted middle stays in the middle
      }
      m.map = t;
      m.needsUpdate = true;
      texs.push(t);
    };
    const rnd = seeded(2002);
    set(skyM, canvasTexture(512, 128, (g, w, h) => {
      for (let y = 0; y < h; y += 2) {
        // each row at the height it hangs, as an angle up from where you stand inside
        const up = SKY_AT.y + SKY_AT.h * (0.5 - (y + 1) / h) - 1.6;
        px(g, '#' + skyColor(phase, up / Math.hypot(up, SKY_AT.z + 2)).getHexString(), 0, y, w, 2);
      }
      if (phase === 'night') for (let i = 0; i < 130; i++) px(g, rnd() < 0.2 ? '#ffffff' : '#8a90c8', Math.floor(rnd() * w), Math.floor(rnd() * 80), 1, 1);
      else
        for (let i = 0; i < 9; i++) {
          const x = rnd() * w;
          const y = 26 + rnd() * 46;
          g.fillStyle = `#${new THREE.Color(SKY[phase].cloud).getHexString()}${phase === 'day' ? 'cc' : '99'}`;
          for (let j = 0; j < 5; j++) g.fillRect(x + j * 6 - rnd() * 4, y - rnd() * 4, 12, 3);
        }
    }));
    set(mallM, canvasTexture(512, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      // trees behind, then the shops, each with an awning, a window and a sign
      for (let i = 0; i < 46; i++) {
        g.fillStyle = L.trees[i % L.trees.length];
        g.beginPath(); g.arc(i * 11.4, 27 - rnd() * 8, 6 + rnd() * 5, 0, 7); g.fill();
        g.fillRect(i * 11.4 - 7, 26, 14, 38);
      }
      const signs = ['#ff3c38', '#ffd866', '#2ed3b7', '#ef5dff', '#5ac8fa', '#ff9f43'];
      let x = 6;
      let i = 0;
      while (x < w - 30) {
        const bw = 44 + Math.floor(rnd() * 34);
        const bh = 30 + Math.floor(rnd() * 8);
        const y = h - bh;
        const wall = new THREE.Color(L.far).multiplyScalar(0.85 + rnd() * 0.4);
        px(g, '#' + wall.getHexString(), x, y, bw, bh);
        px(g, '#' + wall.clone().multiplyScalar(0.7).getHexString(), x, y, bw, 2);
        const s = signs[i % 6];
        px(g, L.dark ? s : '#' + new THREE.Color(s).multiplyScalar(0.7).getHexString(), x + 8, y + 5, bw - 16, 6);
        for (let q = x + 11; q < x + bw - 12; q += 5) px(g, L.dark ? '#fff6e0' : '#f4f1e2', q, y + 7, 3, 2);
        const open = L.dark && rnd() < 0.7;
        px(g, open ? '#ffd890' : L.dark ? '#1e1a2a' : '#5f7a86', x + 5, y + 16, bw - 22, bh - 21);
        px(g, open ? '#e8a850' : L.dark ? '#141020' : '#48606c', x + bw - 14, y + 15, 9, bh - 15);
        for (let q = x + 5; q < x + bw - 17; q += 11) px(g, '#' + wall.getHexString(), q, y + 16, 1, bh - 21);
        for (let q = 0; q < bw - 6; q += 4) px(g, (q / 4) % 2 ? (L.dark ? '#4a4458' : '#f4f1e2') : '#' + new THREE.Color(s).multiplyScalar(L.dark ? 0.35 : 0.85).getHexString(), x + 3 + q, y + 12, 4, 4);
        x += bw + 2;
        i++;
      }
    }));
    set(groundM, canvasTexture(512, 216, (g, w, h) => {
      // 8 px to a meter; the store's own walk is the bottom edge
      px(g, L.lot, 0, 0, w, h);
      const base = new THREE.Color(L.lot);
      for (let i = 0; i < 1500; i++) px(g, '#' + base.clone().multiplyScalar(0.8 + rnd() * 0.45).getHexString(), Math.floor(rnd() * w), Math.floor(rnd() * h), 2, 1);
      px(g, L.walk, 0, h - 15, w, 15);
      px(g, '#' + new THREE.Color(L.walk).multiplyScalar(1.25).getHexString(), 0, h - 17, w, 2);
      px(g, '#' + new THREE.Color(L.walk).multiplyScalar(0.6).getHexString(), 0, h - 18, w, 1);
      for (let x = 0; x < w; x += 12) px(g, '#' + new THREE.Color(L.walk).multiplyScalar(0.8).getHexString(), x, h - 15, 1, 15);
      // the stalls, where they're painted out front (exterior.ts), and the row that backs on to the road
      for (let x = (w / 2) % 24; x < w; x += 24) {
        px(g, L.line, x, h - 66, 1, 34);
        px(g, L.line, x, 67, 1, 34);
      }
      px(g, L.line, 0, h - 67, w, 1);
      // the road, with its center line
      px(g, '#' + base.clone().multiplyScalar(0.75).getHexString(), 0, 18, w, 46);
      px(g, L.walk, 0, 64, w, 3);
      for (let x = 0; x < w; x += 20) px(g, L.dark ? '#8a7030' : '#e8c04a', x, 40, 11, 1);
      if (L.dark) {
        const pool = (x: number, y: number, r: number, c: string) => {
          const gr = g.createRadialGradient(x, y, 0, x, y, r);
          gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr;
          g.fillRect(x - r, y - r, r * 2, r * 2);
        };
        pool(256 + 5.8 * 8, h - 34, 46, 'rgba(255,170,80,.62)');
        pool(256, h, 70, 'rgba(190,120,230,.35)');
        for (let x = 30; x < w; x += 70) pool(x, 4, 30, 'rgba(255,200,120,.3)');
      }
    }));
    carM.color.setScalar(L.dark ? (phase === 'night' ? 0.34 : 0.5) : 1);
    stopM.color.set(L.walk).multiplyScalar(1.15);
    set(roadM, canvasTexture(144, 56, (g, w, h) => car(g, w, h, '#d8c070', L.dark)));
    set(lampM, canvasTexture(72, 144, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      if (SKY[phase].lamp) {
        const gr = g.createRadialGradient(48, 14, 1, 48, 14, 17);
        gr.addColorStop(0, 'rgba(255,190,100,.95)'); gr.addColorStop(1, 'rgba(255,160,70,0)');
        g.fillStyle = gr;
        g.fillRect(20, 0, 52, 44);
      }
      const post = L.dark ? '#2a2636' : '#6a6878';
      px(g, post, 30, 8, 3, h - 14);
      px(g, post, 30, 8, 18, 2);
      px(g, post, 26, h - 10, 11, 8);
      px(g, post, 42, 9, 13, 3);
      px(g, SKY[phase].lamp ? '#fff0c0' : '#d8d6e0', 43, 12, 11, 2);
    }));
  };

  let wait = 6;
  return {
    group,
    paint,
    update(dt: number) {
      if (passing.position.x >= 40) {
        if ((wait -= dt) > 0) return;
        passing.position.x = -40;
      }
      // seen from inside, it drives left to right, nose first
      passing.position.x += dt * 9;
      if (passing.position.x >= 40) wait = 14 + Math.random() * 22;
    },
    dispose: () => texs.splice(0).forEach((t) => t.dispose()),
  };
}

/** Daylight, or the lamp in the lot, lying on the carpet inside the windows and the door. */
export function windowSpill(panes: Array<[number, number]>) {
  const map = canvasTexture(32, 64, (g, w, h) => {
    const gr = g.createLinearGradient(0, h, 0, 0);
    gr.addColorStop(0, '#fff');
    gr.addColorStop(0.55, '#777');
    gr.addColorStop(1, '#000');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    px(g, '#000', 0, 0, 1, h);
    px(g, '#000', w - 1, 0, 1, h);
  });
  map.magFilter = THREE.LinearFilter;
  const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const meshes = panes.map(([x0, x1]) => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 1), m);
    o.rotation.x = -Math.PI / 2;
    o.position.set((x0 + x1) / 2, 0.014, -0.5);
    o.renderOrder = 2;
    return o;
  });
  return {
    meshes,
    set(color: number, strength: number, reach: number) {
      m.color.set(color).multiplyScalar(strength);
      meshes.forEach((o) => {
        o.scale.y = reach;
        o.position.z = -reach / 2 - 0.02;
      });
    },
  };
}
