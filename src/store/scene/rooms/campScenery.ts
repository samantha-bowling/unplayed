import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { offPath } from '../campForest';
import type { RoomKit } from './kit';

/**
 * What grows on the campground's floor, and the mist lying among the trunks (campForest.ts paints the walls and the
 * ground). Undergrowth only: nothing here blocks your way, and each kind is one draw call. `free` says whether a spot
 * is clear of the tents, the table and the rest.
 */
export function buildCampScenery(kit: RoomKit, free: (x: number, z: number) => boolean) {
  const { APOTHEM_OUT, L, SHOP_Z, add, halfAt, planeGeo, room, inward, roomTicks } = kit;
  const r = seeded(3007);
  const o = new THREE.Object3D();
  /** Scatter `n` of a thing over the ground: `where` says how likely it is at (x, z). */
  const scatter = (n: number, geo: THREE.BufferGeometry, mat: THREE.Material, where: (x: number, z: number, wall: number) => number, size: () => [number, number, number], y = 0, colors?: number[]) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    let k = 0;
    for (let t = 0; t < n * 30 && k < n; t++) {
      const z = SHOP_Z + 0.4 + r() * (APOTHEM_OUT - SHOP_Z - 0.7);
      const x = (r() * 2 - 1) * (halfAt(z) - 0.3);
      const wall = halfAt(z) - Math.abs(x);
      if (r() > where(x, z, wall)) continue;
      const s = size();
      o.position.set(x, y * s[1], z);
      o.rotation.set(0, r() * 6.3, 0);
      o.scale.set(...s);
      o.updateMatrix();
      m.setMatrixAt(k, o.matrix);
      if (colors) m.setColorAt(k, new THREE.Color(colors[Math.floor(r() * colors.length)]));
      k++;
    }
    m.count = k;
    room.add(m);
    return m;
  };
  const cut = (w: number, h: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void) => new THREE.MeshLambertMaterial({ map: canvasTexture(w, h, draw), alphaTest: 0.5, side: THREE.DoubleSide });
  /** Two crossed cards standing on the ground, 1 x 1, lit from above like the ground they stand on. */
  const cards = (() => {
    const p: number[] = [];
    const uv: number[] = [];
    const nn: number[] = [];
    [0, Math.PI / 2].forEach((a) => {
      const [c, s] = [Math.cos(a) / 2, Math.sin(a) / 2];
      const q = [
        [-1, 0],
        [1, 0],
        [1, 1],
        [-1, 0],
        [1, 1],
        [-1, 1],
      ];
      q.forEach(([u, v]) => {
        p.push(u * c, v, u * s);
        uv.push((u + 1) / 2, v);
        nn.push(0, 1, 0);
      });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
    return g;
  })();
  const grassM = (cols: string[], n = 11) =>
    cut(32, 20, (g, W, H) => {
      const q = seeded(4);
      for (let i = 0; i < n; i++) {
        const x = 3 + q() * (W - 6);
        const h = H * (0.45 + q() * 0.5);
        const lean = (q() - 0.5) * 8;
        for (let t = 0; t < h; t++) px(g, cols[Math.min(cols.length - 1, Math.floor((t / h) * cols.length))], Math.round(x + lean * (t / h) ** 2), H - 1 - t, t < h * 0.5 ? 2 : 1, 1);
      }
    });
  const fernM = (cols: string[]) =>
    cut(40, 24, (g, W, H) => {
      for (let k = 0; k < 8; k++) {
        const a = Math.PI * (0.1 + (0.8 * k) / 7);
        for (let t = 0; t < 21; t++) {
          const x = W / 2 + Math.cos(a) * t * 0.95;
          const y = H - 1 - Math.sin(a) * t + (t * t) / 46;
          const leaf = Math.max(1, Math.round((1 - t / 21) * 4));
          px(g, cols[(k + t) % 2], Math.round(x), Math.round(y - (t % 2 ? leaf / 2 : 0)), 1, t % 2 ? leaf : 1);
        }
      }
    });
  const rockG = new THREE.DodecahedronGeometry(1, 0);
  const edge = (x: number, z: number) => {
    const d = offPath(x, z);
    return d > 0.05 && d < 0.7 ? 1 : 0;
  };
  const wild = (x: number, z: number) => (offPath(x, z) > 0.25 && free(x, z) ? 1 : 0);
  const rocks = (n: number, hex: number[], most: number) => scatter(n, rockG, L(0xffffff, { flatShading: true }), (x, z) => (edge(x, z) && free(x, z) ? 0.8 : wild(x, z) * 0.12), () => {
    const s = 0.05 + Math.pow(r(), 2.5) * most;
    return [s * 1.3, s * 0.75, s];
  }, 0.35, hex);
  scatter(420, cards, grassM(['#1c3a2e', '#2c5442', '#4a7a5a']), (x, z, w) => wild(x, z) * (w < 2 ? 1 : 0.4), () => [0.34 + r() * 0.2, 0.16 + r() * 0.16, 0.34]);
  scatter(90, cards, fernM(['#2a5a3e', '#1e4430']), (x, z, w) => wild(x, z) * (w < 2.2 ? 1 : 0.05), () => [0.7 + r() * 0.4, 0.4 + r() * 0.2, 0.7]);
  rocks(90, [0x5a6470, 0x6a7480, 0x485058], 0.2);
  // mist lying among the trunks, drifting
  const mistT = canvasTexture(128, 24, (g, W, H) => {
    const q = seeded(8);
    const l = Array.from({ length: 9 }, () => q());
    for (let x = 0; x < W; x++) {
      const u = (x / W) * 8;
      const i = Math.floor(u);
      const e = (u - i) ** 2 * (3 - 2 * (u - i));
      const top = H * (0.3 + 0.7 * (l[i] * (1 - e) + (i === 7 ? l[0] : l[i + 1]) * e));
      for (let y = 0; y < top; y++) {
        // thin at the ground too, so a sheet's foot doesn't draw a line across the grass
        const k = Math.min(1, (y / H) * 3.2) * (1 - y / top);
        px(g, `rgba(150,180,205,${(k * 0.55).toFixed(3)})`, x, H - 1 - y, 1, 1);
      }
    }
  });
  mistT.wrapS = THREE.RepeatWrapping;
  mistT.magFilter = mistT.minFilter = THREE.LinearFilter;
  const sheets: THREE.Texture[] = [];
  [-1, 1].forEach((sd) =>
    [0.6, 1.7].forEach((off, i) => {
      const [z0, z1] = i ? [18.4, 26.4] : [17.2, 27];
      const len = (z1 - z0) / Math.cos(Math.PI / 8);
      const t = mistT.clone();
      t.repeat.set(len / 7, 1);
      t.offset.x = r();
      const zm = (z0 + z1) / 2;
      add(planeGeo(len, i ? 0.7 : 1.15), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: i ? 0.34 : 0.7, depthWrite: false, side: THREE.DoubleSide }), sd * (halfAt(zm) - off), i ? 0.35 : 0.575, zm, inward(sd));
      sheets.push(t);
    }),
  );
  roomTicks.push({ room, tick: (dt) => sheets.forEach((t, i) => (t.offset.x += Math.min(dt, 0.1) * (i % 2 ? 0.006 : -0.004))) });
}
