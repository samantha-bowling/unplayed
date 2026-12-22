import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { CAMPSITE, seeded } from '../campArt';
import { type CampLook, offPath } from '../campForest';
import type { RoomKit } from './kit';

/** MOCKUP ONLY: what grows on the campground's floor and stands along its walls in each look (see campForest.ts). */
export function buildCampScenery(kit: RoomKit, look: CampLook, nearDoor: (z: number) => boolean, free: (x: number, z: number) => boolean) {
  const { APOTHEM_OUT, L, SHOP_Z, WEDGE_H, add, halfAt, planeGeo, room, block, inward, roomTicks } = kit;
  const r = seeded(look.charCodeAt(0) * 31);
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
  /** More of Sam's pines, clear of the side doors, the hammock and the tents. */
  const pines = (spots: Array<[number, number, number, number]>, tint: number, glow: number) =>
    spots.forEach(([x, z, h, kind]) => {
      const g = kit.group(x, 0, z, r() * 6);
      kit.dress(`adventure-pine${kind}`, g, [h, h, h], [0, 0, 0], 0, [], {
        uniform: true,
        tint,
        onModel: (m) =>
          m.traverse((c) => {
            const mesh = c as THREE.Mesh;
            if (!mesh.isMesh) return;
            const mat = (mesh.material as THREE.MeshLambertMaterial).clone();
            mat.emissive?.setHex(glow);
            mesh.material = mat;
          }),
      });
    });
  if (look === 'a') {
    scatter(420, cards, grassM(['#1c3a2e', '#2c5442', '#4a7a5a']), (x, z, w) => wild(x, z) * (w < 2 ? 1 : 0.4), () => [0.34 + r() * 0.2, 0.16 + r() * 0.16, 0.34]);
    scatter(90, cards, fernM(['#2a5a3e', '#1e4430']), (x, z, w) => wild(x, z) * (w < 2.2 ? 1 : 0.05), () => [0.7 + r() * 0.4, 0.4 + r() * 0.2, 0.7]);
    rocks(90, [0x5a6470, 0x6a7480, 0x485058], 0.2);
    // a second rank of pines behind the first, close to the walls
    const spots: Array<[number, number, number, number]> = [];
    [-1, 1].forEach((sd) => {
      for (let z = 13.4; z < 26.2; z += 1.0 + r() * 0.7) if (!nearDoor(z)) spots.push([sd * (halfAt(z) - 0.95 - r() * 0.5), z, 2.4 + r() * 1.5, Math.floor(r() * 12)]);
    });
    pines(spots, 0xb8d0e0, 0x101c22);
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
          const k = 1 - y / top;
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
        add(planeGeo(len, i ? 0.7 : 1.15), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: i ? 0.6 : 0.95, depthWrite: false, side: THREE.DoubleSide }), sd * (halfAt(zm) - off), i ? 0.35 : 0.575, zm, inward(sd));
        sheets.push(t);
      }),
    );
    roomTicks.push({ room, tick: (dt) => sheets.forEach((t, i) => (t.offset.x += Math.min(dt, 0.1) * (i % 2 ? 0.006 : -0.004))) });
  } else if (look === 'b') {
    scatter(230, cards, fernM(['#2f6a3a', '#204a2a']), (x, z, w) => wild(x, z) * (w < 2.4 ? 1 : 0.16), () => [0.7 + r() * 0.6, 0.4 + r() * 0.35, 0.7 + r() * 0.4]);
    rocks(80, [0x4a5a40, 0x56503f, 0x3f4a38], 0.28);
    // toadstools in rings
    scatter(60, new THREE.ConeGeometry(0.6, 0.6, 7), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x2a1a10 }), (x, z, w) => (wild(x, z) && w < 2.2 && Math.sin(x * 2.1) * Math.cos(z * 1.7) > 0.45 ? 1 : 0), () => {
      const s = 0.06 + r() * 0.07;
      return [s, s, s];
    }, 1.3, [0xc86a4a, 0xe0c8a0, 0xb8503a]);
    // the big trunks, up through the dark
    const bark = canvasTexture(64, 128, (g, W, H) => {
      const q = seeded(12);
      px(g, '#4a3a2e', 0, 0, W, H);
      for (let x = 0; x < W; x++) {
        const w = q();
        for (let y = 0; y < H; y++) {
          const k = Math.sin(y * 0.07 + x * 1.9) * 0.4 + w + q() * 0.35;
          px(g, k < 0.35 ? '#241a14' : k < 0.7 ? '#3a2c22' : k < 1.05 ? '#4e3e30' : '#625040', x, y, 1, 1);
        }
      }
      for (let i = 0; i < 260; i++) px(g, q() < 0.5 ? '#3a5a34' : '#2c4628', Math.floor(q() * W * 0.5), Math.floor(H - q() * q() * H * 0.9), 2, 2);
    });
    bark.wrapS = bark.wrapT = THREE.RepeatWrapping;
    bark.repeat.set(2, 2);
    const barkM = new THREE.MeshLambertMaterial({ map: bark, emissive: 0x0c1012 });
    const trunk = (x: number, z: number, rad: number) => {
      const pts = [
        [1.75, 0],
        [1.35, 0.18],
        [1.12, 0.5],
        [1.0, 1.1],
        [0.88, WEDGE_H],
      ].map(([k, y]) => new THREE.Vector2(k * rad, y));
      const geo = new THREE.LatheGeometry(pts, 14);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const y = p.getY(i);
        const k = 1 + Math.sin(a * 5 + x) * (y < 0.6 ? 0.2 * (1 - y / 0.6) + 0.04 : 0.04);
        p.setX(i, p.getX(i) * k);
        p.setZ(i, p.getZ(i) * k);
      }
      geo.computeVertexNormals();
      add(geo, barkM, x, 0, z, 0);
      // roots running out over the ground
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * 6.283 + x;
        const l = rad * (2.4 + r() * 1.4);
        const c = new THREE.CatmullRomCurve3([new THREE.Vector3(Math.cos(a) * rad, 0.14, Math.sin(a) * rad), new THREE.Vector3(Math.cos(a + 0.12) * l * 0.65, 0.05, Math.sin(a + 0.12) * l * 0.65), new THREE.Vector3(Math.cos(a - 0.1) * l, -0.04, Math.sin(a - 0.1) * l)]);
        add(new THREE.TubeGeometry(c, 6, rad * 0.14, 5), barkM, x, 0, z);
      }
      block(x, z, rad, rad);
    };
    [
      [-4.75, 13.6, 0.34],
      [5.0, 13.6, 0.36],
      [-7.9, 22.2, 0.5],
      [-6.0, 18.5, 0.36],
      [8.3, 23.0, 0.48],
      [-8.4, 25.3, 0.38],
      [8.8, 25.8, 0.4],
      [-7.6, 25.9, 0.3],
    ].forEach(([x, z, rad]) => trunk(x, z, rad));
    // the canopy: ragged leaves reaching in overhead from every side, the stars left in the gap
    const roof = canvasTexture(23 * 14, Math.round(15.4 * 14), (g, W, H) => {
      const q = seeded(19);
      for (let i = 0; i < 15000; i++) {
        const x = q() * W;
        const y = q() * H;
        const mx = x / 14 - 11.5;
        const mz = 12 + y / 14;
        const wall = Math.min(halfAt(mz) - Math.abs(mx), (27.2 - mz) * 1.3, (mz - 12) * 1.6);
        const reach = 1.35 + Math.sin(mx * 1.7 + mz * 1.1) * 0.55 + Math.sin(mz * 2.9 - mx) * 0.4;
        if (wall > reach + (q() - 0.5) * 0.7) continue;
        px(g, q() < 0.7 ? '#0a1512' : q() < 0.6 ? '#12241c' : '#1a3024', Math.floor(x), Math.floor(y), 2 + Math.floor(q() * 3), 2 + Math.floor(q() * 2));
      }
    });
    roof.repeat.set(1, 1);
    const roofG = new THREE.PlaneGeometry(23, 15.4);
    const lid = add(roofG, new THREE.MeshBasicMaterial({ map: roof, alphaTest: 0.5, side: THREE.DoubleSide }), 0, WEDGE_H - 0.09, 12 + 7.7);
    lid.rotation.x = -Math.PI / 2;
    // light coming down between them
    const shaft = canvasTexture(16, 64, (g, W, H) => {
      for (let x = 0; x < W; x++)
        for (let y = 0; y < H; y++) {
          const k = Math.sin(((x + 0.5) / W) * Math.PI) ** 2 * (1 - y / H) * Math.min(1, y / 14);
          px(g, `rgba(160,190,230,${(k * 0.3).toFixed(3)})`, x, y, 1, 1);
        }
    });
    shaft.magFilter = shaft.minFilter = THREE.LinearFilter;
    (
      [
        [-6.2, 21.0, 0.5],
        [-5.4, 23.6, -0.3],
        [6.8, 22.4, -0.5],
      ] as Array<[number, number, number]>
    ).forEach(([x, z, ry]) => {
      const m = add(planeGeo(1.3, 4.6), new THREE.MeshBasicMaterial({ map: shaft, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), x, 2.5, z, ry + Math.PI);
      m.rotation.z = 0.22;
    });
  } else {
    scatter(900, cards, grassM(['#2c4a3a', '#4a7454', '#8aa87a'], 13), (x, z) => wild(x, z), () => [0.34 + r() * 0.2, 0.14 + r() * 0.2, 0.34]);
    // flowers, closed for the night
    scatter(260, cards, cut(12, 14, (g, W, H) => {
      px(g, '#3a6448', 5, 5, 1, H - 5);
      px(g, '#ffffff', 4, 2, 3, 3);
      px(g, '#ffffff', 5, 1, 1, 1);
    }), (x, z) => (Math.sin(x * 1.3 + 2) * Math.sin(z * 1.1) > 0.25 ? wild(x, z) : 0), () => [0.14, 0.18 + r() * 0.12, 0.14], 0, [0xc8b0f0, 0xf0e0a0, 0xa0c0f8, 0xf4f0ff]);
    rocks(130, [0x8a94a4, 0x7a8492, 0x9aa4b0], 0.24);
    // boulders toward the lake
    (
      [
        [-7.6, 21.8, 0.62],
        [-7.0, 22.5, 0.4],
        [8.2, 22.8, 0.7],
        [7.5, 23.5, 0.38],
        [-7.4, 25.4, 0.6],
        [-5.0, 13.6, 0.42],
      ] as Array<[number, number, number]>
    ).forEach(([x, z, s], i) => {
      const m = add(new THREE.IcosahedronGeometry(1, 1), L(i % 2 ? 0x7a8492 : 0x8a94a4, { flatShading: true }), x, s * 0.42, z, i);
      m.scale.set(s * 1.25, s * 0.8, s);
      block(x, z, s, s);
    });
  }
}
