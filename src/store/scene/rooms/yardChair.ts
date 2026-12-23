import * as THREE from 'three';
import { canvasTexture } from '../../engine/textures';
import type { RoomKit } from './kit';
import { glossy, joinStill } from './solid';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** One strip of plastic webbing, `u` along it: ribbed, with a stripe down each edge. */
const webTex = (main: string, edge: string, rib: string) => {
  const t = canvasTexture(4, 20, (g) => {
    g.fillStyle = main;
    g.fillRect(0, 0, 4, 20);
    g.fillStyle = rib;
    g.fillRect(0, 0, 1, 20);
    g.fillStyle = edge;
    g.fillRect(0, 2, 4, 2);
    g.fillRect(0, 16, 4, 2);
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
};

/** A smooth tube through the points; `bend`: straight runs with rounded corners that big. */
function bentTube(pts: THREE.Vector3[], bend: number, r: number, mat: THREE.Material) {
  const path = new THREE.CurvePath<THREE.Vector3>();
  let from = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const a = p.clone().add(from.clone().sub(p).setLength(bend));
    const b = p.clone().add(pts[i + 1].clone().sub(p).setLength(bend));
    path.add(new THREE.LineCurve3(from, a));
    path.add(new THREE.QuadraticBezierCurve3(a, p, b));
    from = b;
  }
  path.add(new THREE.LineCurve3(from, pts[pts.length - 1]));
  return new THREE.Mesh(new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, pts.length * 14, r, 7), mat);
}

/**
 * A folding lawn chair (Sam, 2026-12-23: "like those plastic woven chairs from the 90s"): bent aluminum tube, legs that
 * cross at a rivet, white plastic arms, and strips of blue and white webbing really woven over and under each other,
 * wrapped round the tube at their ends. Faces -z; the seat's at 0.42 m.
 */
export function buildYardChair(L: RoomKit['L'], to: THREE.Object3D) {
  const root = new THREE.Group();
  to.add(root);
  const tube = glossy(0xc6ccd2, { spec: 0xffffff, shine: 80, glow: 0.16 });
  const plastic = glossy(0xf2efe4, { glow: 0.14 });
  const W = 0.27;
  const R = 0.0125;
  const add = (m: THREE.Mesh) => root.add(m);
  // the seat's frame, tipped back a little, and the back's, leaning off its rear bar
  const seatF = [v(-W, 0.43, -0.24), v(W, 0.43, -0.24), v(W, 0.385, 0.22), v(-W, 0.385, 0.22)];
  const backTop = [v(-W, 0.9, 0.4), v(W, 0.9, 0.4)];
  add(bentTube([v(0, 0.385, 0.22), seatF[3], seatF[0], seatF[1], seatF[2], v(0, 0.385, 0.22)], 0.05, R, tube));
  add(bentTube([seatF[3], backTop[0], backTop[1], seatF[2]], 0.06, R, tube));
  // the legs: two hoops, one from each end of the arms to the floor at the other, a rivet where they cross
  const O = W + 0.028;
  const I = W + 0.004;
  add(bentTube([v(-O, 0.61, 0.17), v(-O, R, -0.29), v(O, R, -0.29), v(O, 0.61, 0.17)], 0.05, R, tube));
  add(bentTube([v(-I, 0.61, -0.19), v(-I, R, 0.33), v(I, R, 0.33), v(I, 0.61, -0.19)], 0.05, R, tube));
  [-1, 1].forEach((s) => {
    const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.06, 8).rotateZ(Math.PI / 2), tube);
    rivet.position.set(s * (W + 0.016), 0.328, 0.007);
    add(rivet);
    // the arm: a plastic slab with rounded ends, screwed to the legs' tops
    const shape = new THREE.Shape();
    shape.absarc(0, 0.215, 0.026, 0, Math.PI, false);
    shape.absarc(0, -0.2, 0.026, Math.PI, Math.PI * 2, false);
    const arm = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.016, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 2, curveSegments: 6 }), plastic);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(s * (W + 0.016), 0.63, 0);
    add(arm);
    // and its brace to the back
    add(bentTube([v(s * (W + 0.016), 0.612, 0.2), v(s * (W + 0.008), 0.612, 0.26), v(s * W, 0.62, 0.305)], 0.02, 0.008, tube));
  });

  const strips = {
    blue: L(0xffffff, { map: webTex('#2b74c9', '#e9f1f8', '#2467b4'), side: THREE.DoubleSide, emissive: 0x0a1420 }),
    white: L(0xffffff, { map: webTex('#eef0ea', '#2b74c9', '#dcdfd8'), side: THREE.DoubleSide, emissive: 0x18181a }),
  };
  /**
   * Weave a panel: `o` its corner, `a` and `b` its two sides, `nA` strips running along `a` and `nB` along `b`, dipping
   * by `sag` in the middle, on the side `up` faces.
   */
  const weave = (o: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, up: THREE.Vector3, nA: number, nB: number, sag: number) => {
    const run = (long: THREE.Vector3, short: THREE.Vector3, n: number, across: number, first: number) => {
      const step = short.length() / n;
      const dir = short.clone().normalize();
      const len = long.length();
      const fwd = long.clone().normalize();
      for (let i = 0; i < n; i++) {
        const mid = (i + 0.5) / n;
        const rows: Array<[THREE.Vector3, number]> = [];
        const N = across * 4;
        const at = (u: number, lift: number, out = 0) => o.clone().addScaledVector(short, mid).addScaledVector(long, u).addScaledVector(fwd, out).addScaledVector(up, lift);
        // round the tube, along over and under, and round the other
        rows.push([at(0, -R - 0.004, 0.012), 0], [at(0, -0.004, -R - 0.003), 0.02]);
        for (let k = 0; k <= N; k++) {
          const u = k / N;
          const over = Math.sin((u * across - 0.0) * Math.PI) * ((i + first) % 2 ? 1 : -1);
          const dip = sag * Math.sin(u * Math.PI) * Math.sin(mid * Math.PI);
          const edge = Math.min(1, Math.min(u, 1 - u) * across * 2);
          rows.push([at(u, (R + 0.003) * (1 - edge) + (over * 0.004 + 0.004) * edge - dip), 0.04 + u * len]);
        }
        rows.push([at(1, -0.004, R + 0.003), len + 0.06], [at(1, -R - 0.004, -0.012), len + 0.08]);
        const pos: number[] = [];
        const uv: number[] = [];
        const idx: number[] = [];
        const half = step * 0.44;
        rows.forEach(([p, d], k) => {
          [-1, 1].forEach((s) => {
            pos.push(p.x + dir.x * half * s, p.y + dir.y * half * s, p.z + dir.z * half * s);
            uv.push(d / 0.012, s > 0 ? 1 : 0);
          });
          if (k) idx.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k, 2 * k - 1, 2 * k + 1);
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        // light it as the flat panel it is, whichever way round its strips were made
        const nn = g.attributes.normal as THREE.BufferAttribute;
        for (let k = 0; k < nn.count; k++) if (nn.getX(k) * up.x + nn.getY(k) * up.y + nn.getZ(k) * up.z < 0) nn.setXYZ(k, -nn.getX(k), -nn.getY(k), -nn.getZ(k));
        root.add(new THREE.Mesh(g, (i + first) % 3 === 1 ? strips.white : strips.blue));
      }
    };
    run(a, b, nA, nB, 0);
    run(b, a, nB, nA, 1);
  };
  const inX = 0.03;
  {
    const o = v(-W, 0.43, -0.24);
    const a = v(W * 2, 0, 0);
    const b = v(0, -0.045, 0.46);
    const up = v(0, 0.995, 0.098).normalize();
    // the strips stop short of the bent corners
    weave(o.clone().add(v(0, 0, 0)), a, b, up, 7, 8, 0.018);
  }
  {
    const lean = v(0, 0.515, 0.18);
    const up = v(0, 0.18, -0.515).normalize();
    weave(v(-W, 0.385, 0.22).addScaledVector(lean, inX), v(W * 2, 0, 0), lean.clone().multiplyScalar(1 - inX), up, 8, 8, 0.02);
  }
  joinStill(root);
  return root;
}

/** The card table by it: a padded vinyl top in a metal rim, on four folding tube legs. Its top's at 0.72 m. */
export function buildCardTable(L: RoomKit['L'], to: THREE.Object3D, x: number, z: number, w: number, d: number): THREE.Mesh {
  const root = new THREE.Group();
  root.position.set(x, 0, z);
  to.add(root);
  const metal = glossy(0x8b8f86, { spec: 0xaaaaaa, shine: 50, glow: 0.12 });
  const box = (a: number, b: number, c: number, m: THREE.Material, px: number, py: number, pz: number) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), m);
    o.position.set(px, py, pz);
    root.add(o);
    return o;
  };
  const vinyl = canvasTexture(64, 54, (g, gw, gh) => {
    g.fillStyle = '#c9b48c';
    g.fillRect(0, 0, gw, gh);
    for (let i = 0; i < 520; i++) {
      g.fillStyle = i % 2 ? '#bfa97f' : '#d3c09a';
      g.fillRect((i * 37) % gw, (i * 23 + ((i * i) % 17)) % gh, 2, 1);
    }
  });
  const top = box(w - 0.02, 0.022, d - 0.02, L(0xffffff, { map: vinyl }), 0, 0.709, 0);
  // the rim, a hand's width of apron under it
  [-1, 1].forEach((s) => {
    box(w, 0.05, 0.014, metal, 0, 0.69, (s * (d - 0.014)) / 2);
    box(0.014, 0.05, d, metal, (s * (w - 0.014)) / 2, 0.69, 0);
  });
  const foot = L(0x2c2c2c);
  [-1, 1].forEach((sx) =>
    [-1, 1].forEach((sz) => {
      const a = v(sx * (w / 2 - 0.035), 0.68, sz * (d / 2 - 0.035));
      const b = v(sx * (w / 2 + 0.005), 0.02, sz * (d / 2 + 0.005));
      root.add(bentTube([b, b.clone().lerp(a, 0.5), a], 0.05, 0.012, metal));
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, 0.03, 10), foot);
      f.position.set(b.x, 0.015, b.z);
      root.add(f);
      // the brace that locks it open
      root.add(bentTube([a.clone().lerp(b, 0.36), a.clone().lerp(b, 0.18).add(v(-sx * 0.05, 0, 0)), v(a.x - sx * 0.13, 0.675, a.z)], 0.02, 0.0055, metal));
    }),
  );
  joinStill(root, [top]);
  return top;
}
