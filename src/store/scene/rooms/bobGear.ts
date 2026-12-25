import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { hatOn, heldBy, wornOn } from '../clerkRig';
import { buildRucksack, canvasTex, sack } from './campGear';
import type { RoomKit } from './kit';

/**
 * What Bob wears and carries on his rounds, made to fit him. Everything's in his model's own meters round the joint
 * it's on (see wornOn): his chest is 16 to 18 cm in front of 'back', his shoulders 20 cm up; round the brow
 * ('head' + 17 cm) his head is 18 cm wide and 28 deep, and the mohawk tops out at 32.
 */
type GearKit = Pick<RoomKit, 'L' | 'add' | 'box'>;
type P3 = [number, number, number];
const v3 = (p: P3) => new THREE.Vector3(...p);

/** Webbing or leather laid along `pts`, flat against him: `out` says which way is away from him at a point. */
export function strap(pts: P3[], w: number, thick: number, out: (p: THREE.Vector3) => THREE.Vector3, closed = false): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map(v3), closed, 'centripetal');
  const N = pts.length * 5;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const side = new THREE.Vector3();
  const len = curve.getLength();
  for (let i = 0; i <= N; i++) {
    const p = curve.getPointAt(i / N);
    const n = out(p).normalize();
    side.crossVectors(curve.getTangentAt(i / N), n).normalize();
    // four faces, each with its own corners, so the edges stay crisp
    const at = (s: number, h: number) => p.clone().addScaledVector(side, (s * w) / 2).addScaledVector(n, h * thick);
    const c = [at(-1, 1), at(1, 1), at(1, 0), at(-1, 0)];
    c.forEach((a, k) => {
      const b = c[(k + 1) % 4];
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      const v = ((i / N) * len) / w;
      uv.push(k === 2 ? 1 : 0, v, k === 0 ? 1 : 0, v);
      if (i < N) {
        const q = i * 8 + k * 2;
        idx.push(q, q + 8, q + 1, q + 1, q + 8, q + 9);
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Away from his chest and back, and up at the shoulders. */
export const offBody = (p: THREE.Vector3) => new THREE.Vector3(p.x * 0.35, p.y - Math.min(p.y, 0.09), p.z);

/** A grid of points turned into a surface: `at(u, v)`, both 0 to 1. */
function sheet(nu: number, nv: number, at: (u: number, v: number) => P3): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.setXYZ(j * (nu + 1) + i, ...at(i / nu, j / nv));
  g.computeVertexNormals();
  return g;
}

/** Leather or webbing: a grain, worn edges, a row of stitches down each side. */
export const strapTex = (base: string, dark: string, stitch: string, seed: number) => {
  const t = canvasTexture(16, 32, (g, W, H) => {
    const r = seeded(seed);
    px(g, base, 0, 0, W, H);
    for (let i = 0; i < 90; i++) px(g, dark, Math.floor(r() * W), Math.floor(r() * H), 1, 1 + Math.floor(r() * 2));
    px(g, dark, 0, 0, 1, H);
    px(g, dark, W - 1, 0, 1, H);
    for (let y = 0; y < H; y += 4) [2, W - 3].forEach((x) => px(g, stitch, x, y, 1, 2));
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** The campground: a rucksack like the one the pedestal's in, on his back, and a bucket hat. */
export function campOutfit(kit: GearKit, prop: THREE.Group) {
  const { L, add, box } = kit;
  const back = wornOn(prop, 'back');
  const pack = new THREE.Group();
  pack.scale.setScalar(0.56);
  pack.position.set(0, -0.44, -0.335);
  back.add(pack);
  buildRucksack(kit, pack, 1.02, true);
  const leather = L(0xffffff, { map: strapTex('#7a4a26', '#5e3618', '#d8b070', 3) });
  const brass = L(0xd8a840, { emissive: 0x2a1c04 });
  [-1, 1].forEach((s) => {
    // off the top of the pack, over the shoulder, down his chest and back under the arm
    add(
      strap(
        [
          [s * 0.1, 0.09, -0.18],
          [s * 0.115, 0.17, -0.12],
          [s * 0.125, 0.212, -0.02],
          [s * 0.13, 0.17, 0.09],
          [s * 0.128, 0.08, 0.135],
          [s * 0.125, -0.04, 0.168],
          [s * 0.135, -0.18, 0.172],
          [s * 0.165, -0.3, 0.15],
          [s * 0.225, -0.35, 0.06],
          [s * 0.215, -0.37, -0.08],
          [s * 0.16, -0.38, -0.18],
        ],
        0.05,
        0.012,
        offBody,
      ),
      leather,
      0,
      0,
      0,
      0,
      back,
    );
    const buckle = new THREE.Group();
    buckle.position.set(s * 0.13, -0.11, 0.188);
    back.add(buckle);
    [-1, 1].forEach((k) => {
      box(0.066, 0.009, 0.01, brass, 0, k * 0.021, 0, 0, buckle);
      box(0.009, 0.05, 0.01, brass, k * 0.029, 0, 0, 0, buckle);
    });
  });
  // the chest strap between them, with its clip
  add(strap([[-0.12, 0.0, 0.17], [-0.06, 0.0, 0.176], [0, 0.0, 0.172], [0.06, 0.0, 0.176], [0.12, 0.0, 0.17]], 0.022, 0.008, offBody), L(0x2c2a26), 0, 0, 0, 0, back);
  box(0.04, 0.03, 0.014, L(0x1c1b1a), 0, 0, 0.185, 0, back);

  // the hat: down on his brow, its crown no bigger than his head
  const hat = new THREE.Group();
  hat.position.set(0, 0.196, -0.004);
  hat.rotation.x = -0.13; // lower behind than in front
  hatOn(prop).add(hat);
  const cotton = canvasTex('#cdbb8c', '#b8a573', '#ddcda2', 31);
  cotton.repeat.set(2, 0.7); // the clean end of it: no scuffs from the ground
  cotton.offset.y = 0.28;
  const cloth = L(0xffffff, { map: cotton, side: THREE.DoubleSide });
  // all of it's an oval, like his head; the brim hangs a little lower at the sides
  const oval = (m: THREE.Mesh) => m.scale.set(0.8, 1, 1.16);
  const turned = (rows: Array<[number, number]>) => {
    const g = new THREE.LatheGeometry(rows.map(([r, y]) => new THREE.Vector2(r, y)), 32);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const past = Math.max(0, Math.hypot(p.getX(i), p.getZ(i)) - 0.13);
      p.setY(i, p.getY(i) - past * (0.22 * Math.cos(a * 2) + 0.1 * Math.sin(a * 3 + 0.6)));
    }
    g.computeVertexNormals();
    return g;
  };
  const brimAt = (r: number) => -0.004 - (r - 0.13) * 0.62;
  oval(add(turned([[0.188, brimAt(0.188)], [0.17, brimAt(0.17)], [0.15, brimAt(0.15)], [0.13, 0], [0.1285, 0.02], [0.125, 0.05], [0.119, 0.074], [0.106, 0.086], [0.06, 0.092], [0.001, 0.093]]), cloth, 0, 0, 0, 0, hat));
  // rows of stitching round the brim, the seam at the crown, the band
  const thread = L(0x9c8a5c);
  [0.182, 0.168, 0.154].forEach((r) => oval(add(turned([[r - 0.0015, brimAt(r - 0.0015)], [r + 0.0015, brimAt(r + 0.0015)]]), thread, 0, 0.0018, 0, 0, hat)));
  oval(add(new THREE.TorusGeometry(0.1185, 0.0022, 4, 32).rotateX(Math.PI / 2), thread, 0, 0.0755, 0, 0, hat));
  oval(add(new THREE.CylinderGeometry(0.1295, 0.1315, 0.02, 32, 1, true), L(0x4a5e3c), 0, 0.012, 0, 0, hat));
  // two eyelets a side, and a fishing fly tucked in the band
  const hole = L(0x6a5a30);
  [-1, 1].forEach((s) => [-0.018, 0.018].forEach((z) => (add(new THREE.TorusGeometry(0.0045, 0.0018, 4, 8), hole, s * 0.1005, 0.052, z, Math.PI / 2, hat))));
  const fly = new THREE.Group();
  fly.position.set(0.062, 0.014, 0.123);
  fly.rotation.set(0, 0.5, 0.5);
  fly.scale.setScalar(0.75);
  hat.add(fly);
  add(new THREE.ConeGeometry(0.009, 0.045, 6), L(0xd6452a), 0, 0.022, 0, 0, fly);
  add(new THREE.ConeGeometry(0.014, 0.03, 6), L(0xf2e6c4), 0.004, 0.044, 0, 0, fly).rotation.z = 0.2;
  add(new THREE.SphereGeometry(0.007, 6, 5), brass, 0, -0.004, 0, 0, fly);
}

/** The mail room: a canvas mail sack on his back, stuffed, on a leather strap across his chest. */
export function mailOutfit(kit: GearKit, prop: THREE.Group) {
  const { L, add, box } = kit;
  const back = wornOn(prop, 'back');
  const weave = canvasTexture(96, 128, (g, W, H) => {
    const r = seeded(12);
    px(g, '#c9b48a', 0, 0, W, H);
    for (let i = 0; i < 2600; i++) px(g, r() < 0.5 ? '#b8a276' : '#d8c69e', Math.floor(r() * W), Math.floor(r() * H), r() < 0.5 ? 2 : 1, 1);
    // creases running down from the gathered neck
    for (let k = 0; k < 16; k++) {
      let x = r() * W;
      for (let y = 0; y < 26 + r() * 40; y++) {
        px(g, '#a08a5e', Math.floor(x), y, 1, 1);
        x += (r() - 0.5) * 0.9;
      }
    }
    px(g, '#3a5a9a', 0, 98, W, 5);
    px(g, '#b8392e', 0, 106, W, 3);
    g.fillStyle = '#34518c';
    g.font = 'bold 30px monospace';
    g.textAlign = 'center';
    g.fillText('MAIL', W / 4 + W * 0.25, 84);
    for (let i = 0; i < 260; i++) px(g, '#8a744a', Math.floor(r() * W), Math.floor(H - 1 - r() * r() * 14), 2, 1);
  });
  weave.wrapS = THREE.RepeatWrapping;
  weave.repeat.x = -1; // read from outside
  weave.offset.x = 0.75; // and one MAIL straight behind him
  const cloth = L(0xffffff, { map: weave, side: THREE.DoubleSide });
  const bag = new THREE.Group();
  bag.position.set(0.03, -0.5, -0.315);
  bag.rotation.z = -0.07;
  back.add(bag);
  add(
    sack([
      [0, 0.12, 0.08],
      [0.03, 0.2, 0.14],
      [0.14, 0.235, 0.17],
      [0.3, 0.225, 0.165],
      [0.44, 0.18, 0.135],
      [0.53, 0.115, 0.09],
      [0.565, 0.085, 0.07],
      [0.6, 0.105, 0.085],
      [0.64, 0.145, 0.11],
    ]),
    cloth,
    0,
    0,
    0,
    0,
    bag,
  );
  // the rope round its neck, tied, with two loose ends
  const rope = L(0xe6d9b4);
  [0.556, 0.57].forEach((y) => add(new THREE.TorusGeometry(0.086, 0.008, 5, 20).rotateX(Math.PI / 2), rope, 0, y, 0, 0, bag).scale.set(1.06, 1, 0.9));
  const end = (x: number, d: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3([0, 0.565, -0.08]), v3([x * 0.6, 0.54, -0.115]), v3([x, 0.54 - d, -0.15])]), 8, 0.006, 5);
  add(end(0.04, 0.09), rope, 0, 0, 0, 0, bag);
  add(end(-0.03, 0.12), rope, 0, 0, 0, 0, bag);
  add(new THREE.SphereGeometry(0.015, 7, 6), rope, 0, 0.565, -0.085, 0, bag);
  // letters sticking out of the top, each one addressed and stamped
  const paper = ['#f3ead2', '#ffd3e4', '#cdeee6', '#f3ead2', '#e6d2a8'];
  paper.forEach((c, k) => {
    const face = canvasTexture(48, 32, (g, W, H) => {
      px(g, c, 0, 0, W, H);
      if (k % 2 === 0) for (let x = 0; x < W; x += 6) [0, H - 2].forEach((y) => px(g, (x / 6) % 2 ? '#c8402e' : '#34518c', x, y, 4, 2));
      px(g, ['#d6452a', '#3a8a6a', '#8a4ab0', '#e0a030', '#3a6ab0'][k], W - 11, 4, 8, 9);
      px(g, '#ffffff', W - 9, 6, 4, 5);
      [14, 18, 22].forEach((y, i) => px(g, '#6a6258', 14, y, 20 - i * 5, 1));
    });
    const plain = L(new THREE.Color(c).getHex());
    const e = box(0.17, 0.115, 0.007, [plain, plain, plain, plain, L(0xffffff, { map: face }), L(0xffffff, { map: face })], (k - 2) * 0.034, 0.665 + (k % 3) * 0.018, (k - 2) * 0.026, (k - 2) * 0.12, bag);
    e.rotation.z = [0.5, -0.25, 1.35, -0.55, 0.2][k];
  });
  const leather = L(0xffffff, { map: strapTex('#6e4424', '#54310f', '#c9a066', 8) });
  add(
    strap(
      [
        [-0.13, 0.205, -0.02],
        [-0.13, 0.16, 0.09],
        [-0.105, 0.07, 0.14],
        [-0.055, -0.03, 0.178],
        [0.02, -0.15, 0.172],
        [0.1, -0.27, 0.183],
        [0.17, -0.36, 0.145],
        [0.228, -0.41, 0.03],
        [0.19, -0.4, -0.09],
        [0.08, -0.25, -0.145],
        [-0.03, -0.05, -0.15],
        [-0.11, 0.12, -0.14],
      ],
      0.055,
      0.012,
      offBody,
      true,
    ),
    leather,
    0,
    0,
    0,
    0,
    back,
  );
  // its buckle, square to the strap
  const buckle = new THREE.Group();
  buckle.position.set(-0.018, -0.09, 0.19);
  buckle.rotation.z = 0.55;
  back.add(buckle);
  const brass = L(0xd8a840, { emissive: 0x2a1c04 });
  [-1, 1].forEach((k) => {
    box(0.075, 0.01, 0.01, brass, 0, k * 0.024, 0, 0, buckle);
    box(0.01, 0.058, 0.01, brass, k * 0.033, 0, 0, 0, buckle);
  });
  box(0.008, 0.05, 0.008, brass, 0, 0, 0.002, 0, buckle);
}

/** How far forward his chest is, at a height ('back' space). */
const CHEST: Array<[number, number]> = [[-0.15, 0.18], [-0.05, 0.172], [0, 0.165], [0.05, 0.147], [0.1, 0.12], [0.15, 0.092], [0.2, 0.07]];
const chestAt = (x: number, y: number) => {
  const i = Math.max(1, CHEST.findIndex(([h]) => h >= y));
  const [[a, p], [b, q]] = [CHEST[i - 1], CHEST[i]];
  return p + ((q - p) * (y - a)) / (b - a) - Math.max(0, Math.abs(x) - 0.08) ** 2 * 3;
};

/** The 70s room: an enamel watering can, and a very wide collar. */
export function moodOutfit(kit: GearKit, prop: THREE.Group) {
  const { L, add } = kit;
  const can = new THREE.Group();
  heldBy(prop, 0.1).add(can);
  // avocado enamel with a band of daisies, chipped round the foot
  const enamel = canvasTexture(128, 64, (g, W, H) => {
    const r = seeded(70);
    px(g, '#7f8f36', 0, 0, W, H);
    for (let i = 0; i < 260; i++) px(g, r() < 0.5 ? '#77872f' : '#8a9a40', Math.floor(r() * W), Math.floor(r() * H), 2, 1);
    px(g, '#e8dcb4', 0, 20, W, 24);
    for (let k = 0; k < 6; k++) {
      const x = 10 + (k * W) / 6;
      g.fillStyle = k % 2 ? '#d9762b' : '#b8502a';
      for (let a = 0; a < 6; a++) {
        g.beginPath();
        g.arc(x + Math.cos((a * Math.PI) / 3) * 5, 32 + Math.sin((a * Math.PI) / 3) * 5, 3.4, 0, 7);
        g.fill();
      }
      px(g, '#f2c84a', x - 2, 30, 4, 4);
    }
    for (let i = 0; i < 14; i++) px(g, '#2e2a22', Math.floor(r() * W), H - 1 - Math.floor(r() * 4), 3, 2);
  });
  enamel.wrapS = THREE.RepeatWrapping;
  const green = L(0x7f8f36);
  const rim = L(0x3c4418);
  const [top, foot] = [-0.13, -0.34];
  add(new THREE.CylinderGeometry(0.09, 0.098, top - foot, 24, 1, true), L(0xffffff, { map: enamel }), 0, (top + foot) / 2, 0, 0, can);
  add(new THREE.CircleGeometry(0.098, 24).rotateX(Math.PI / 2), rim, 0, foot, 0, 0, can);
  [[0.091, top], [0.099, foot]].forEach(([r, y]) => add(new THREE.TorusGeometry(r, 0.005, 6, 24).rotateX(Math.PI / 2), rim, 0, y, 0, 0, can));
  // half covered over the top, water in the other half
  add(new THREE.CircleGeometry(0.09, 14, 0, Math.PI).rotateX(-Math.PI / 2), L(0x7f8f36, { side: THREE.DoubleSide }), 0, top + 0.001, 0, Math.PI, can);
  add(new THREE.CircleGeometry(0.09, 24).rotateX(-Math.PI / 2), L(0x4a7a86, { emissive: 0x12262c }), 0, top - 0.03, 0, 0, can);
  // the spout, tapering up to its rose
  const spout = new THREE.CatmullRomCurve3([v3([0, foot + 0.05, 0.09]), v3([0, foot + 0.08, 0.15]), v3([0, top - 0.01, 0.235]), v3([0, top + 0.05, 0.285])]);
  const tube = new THREE.TubeGeometry(spout, 16, 1, 10);
  {
    const p = tube.attributes.position as THREE.BufferAttribute;
    const c = new THREE.Vector3();
    const q = new THREE.Vector3();
    for (let i = 0; i <= 16; i++) {
      spout.getPointAt(i / 16, c);
      for (let j = 0; j <= 10; j++) {
        q.fromBufferAttribute(p, i * 11 + j).sub(c).multiplyScalar(0.027 - 0.0145 * (i / 16)).add(c);
        p.setXYZ(i * 11 + j, q.x, q.y, q.z);
      }
    }
  }
  add(tube, green, 0, 0, 0, 0, can);
  const rose = new THREE.Group();
  rose.position.set(0, top + 0.06, 0.295);
  rose.rotation.x = 0.7;
  can.add(rose);
  add(new THREE.CylinderGeometry(0.034, 0.013, 0.034, 14), green, 0, 0.01, 0, 0, rose);
  const holes = canvasTexture(32, 32, (g) => {
    px(g, '#c9b24a', 0, 0, 32, 32);
    for (let a = 0; a < 3; a++) for (let k = 0; k < Math.max(1, a * 6); k++) px(g, '#3a3414', Math.round(15 + Math.cos((k / Math.max(1, a * 6)) * 6.283) * a * 6), Math.round(15 + Math.sin((k / Math.max(1, a * 6)) * 6.283) * a * 6), 2, 2);
  });
  add(new THREE.CircleGeometry(0.034, 14).rotateX(-Math.PI / 2), L(0xffffff, { map: holes }), 0, 0.0275, 0, 0, rose);
  // the handle he's got it by, front to back over the top, and the one behind for pouring
  const bail = (pts: P3[], r: number) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(v3)), 22, r, 7), green, 0, 0, 0, 0, can);
  bail([[0, top, 0.09], [0, -0.05, 0.088], [0, -0.012, 0.078], [0, 0, 0.056], [0, 0, 0], [0, 0, -0.056], [0, -0.012, -0.078], [0, -0.05, -0.088], [0, top, -0.09]], 0.0085);
  bail([[0, top - 0.02, -0.092], [0, top + 0.01, -0.15], [0, -0.23, -0.165], [0, foot + 0.045, -0.105]], 0.0085);

  const chest = wornOn(prop, 'back');
  // printed polyester, one long point each side, lying on the vest; then the stand round the back of his neck
  const print = canvasTexture(64, 64, (g, W, H) => {
    const r = seeded(77);
    px(g, '#e8932e', 0, 0, W, H);
    for (let i = 0; i < 15; i++) {
      const [x, y, s] = [r() * W, r() * H, 5 + r() * 6];
      ['#6a2f16', '#f2dfa8', '#c2521f'].forEach((c, k) => {
        g.fillStyle = c;
        g.beginPath();
        g.arc(x, y, s - k * 2.4, 0, 7);
        g.fill();
      });
    }
  });
  print.wrapS = print.wrapT = THREE.RepeatWrapping;
  const poly = L(0xffffff, { map: print, side: THREE.DoubleSide });
  const seam = L(0x6a2f16);
  [-1, 1].forEach((s) => {
    // from the neck (v 0) out to the point (v 1); u crosses from the opening to the shoulder
    const at = (u: number, v: number): P3 => {
      const a = [0.016 + 0.082 * u, 0.112 + 0.082 * u]; // along the neck
      const b = [0.1 + 0.062 * u, 0.008 + 0.068 * u]; // the far edge, cut on a slant
      const [x, y] = [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v];
      // against his neck at the top, over the vest from there down
      const neck = -0.02 + 0.108 * Math.sqrt(Math.max(0, 1 - (x / 0.112) ** 2));
      const lie = Math.min(1, v * 1.6);
      return [s * x, y, neck + (chestAt(x, y) + 0.014 - neck) * lie * (2 - lie)];
    };
    add(sheet(6, 8, at), poly, 0, 0, 0, 0, chest);
    const edge = [...[0, 0.25, 0.5, 0.75, 1].map((v) => at(0, v)), at(0.5, 1), at(1, 1), ...[0.75, 0.5, 0.25, 0].map((v) => at(1, v))];
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge.map(v3), false, 'catmullrom', 0.05), 40, 0.003, 4), seam, 0, 0, 0, 0, chest);
  });
  add(
    sheet(20, 2, (u, v) => {
      const a = (u - 0.5) * Math.PI * 1.6 - Math.PI / 2;
      const r = 1 + v * 0.18;
      return [Math.cos(a) * 0.098 * r, 0.215 - v * 0.055, -0.025 + Math.sin(a) * 0.105 * r];
    }),
    poly,
    0,
    0,
    0,
    0,
    chest,
  );
}

/** The garage sale: a steel cash box by its handle, and a dealer's green eyeshade. Returns the box, to put down: what's in his hand, and the box itself. */
export function saleOutfit(kit: GearKit, prop: THREE.Group): { held: THREE.Group; cash: THREE.Group } {
  const { L, add, box } = kit;
  const cash = new THREE.Group();
  const held = heldBy(prop, 0.08);
  held.add(cash);
  // hammered enamel, worn through to the steel along its edges
  const steel = (w: number, h: number, seed: number, extra?: (g: CanvasRenderingContext2D) => void) =>
    L(0xffffff, {
      map: canvasTexture(w, h, (g) => {
        const r = seeded(seed);
        px(g, '#4f6672', 0, 0, w, h);
        for (let i = 0; i < (w * h) / 5; i++) px(g, r() < 0.5 ? '#465c68' : '#5c7480', Math.floor(r() * w), Math.floor(r() * h), 2, 1);
        for (let i = 0; i < 26; i++) {
          const along = r() < 0.5;
          px(g, '#a8b2b4', along ? Math.floor(r() * w) : r() < 0.5 ? 0 : w - 1, along ? (r() < 0.5 ? 0 : h - 1) : Math.floor(r() * h), along ? 3 : 1, along ? 1 : 3);
        }
        extra?.(g);
      }),
    });
  const [W, H, D, y0] = [0.15, 0.105, 0.27, -0.2];
  const sideM = steel(64, 26, 1, (g) => {
    px(g, '#26333a', 0, 8, 64, 1); // where the lid shuts
  });
  const frontM = steel(40, 26, 2, (g) => px(g, '#26333a', 0, 8, 40, 1));
  const lidM = steel(40, 64, 3);
  box(W, H, D, [sideM, sideM, lidM, lidM, frontM, frontM], 0, y0 + H / 2 - 0.02, 0, 0, cash);
  const top = y0 + H - 0.02;
  // the lid's raised panel and rolled edge
  box(W - 0.03, 0.006, D - 0.04, lidM, 0, top + 0.003, 0, 0, cash);
  const chrome = L(0xc4ccce, { emissive: 0x1c2022 });
  box(W + 0.006, 0.006, D + 0.006, L(0x3c505a), 0, top - 0.033, 0, 0, cash);
  // the lock on its outside face, and a price sticker nobody took off
  box(0.008, 0.036, 0.05, chrome, W / 2 + 0.002, top - 0.05, 0, 0, cash);
  add(new THREE.CylinderGeometry(0.009, 0.009, 0.006, 10).rotateZ(Math.PI / 2), L(0xd8a840), W / 2 + 0.008, top - 0.052, 0, 0, cash);
  box(0.002, 0.012, 0.003, L(0x1a1a1a), W / 2 + 0.012, top - 0.052, 0, 0, cash);
  const tag = canvasTexture(32, 20, (g) => {
    px(g, '#ffe14a', 0, 0, 32, 20);
    g.fillStyle = '#c82a1e';
    g.font = 'bold 13px monospace';
    g.textAlign = 'center';
    g.fillText('$2', 16, 15);
  });
  add(new THREE.PlaneGeometry(0.055, 0.034), L(0xffffff, { map: tag }), W / 2 + 0.001, top - 0.068, 0.08, Math.PI / 2, cash).rotation.z = 0.12;
  // the handle: a steel loop on two feet
  [-1, 1].forEach((s) => box(0.03, 0.014, 0.022, chrome, 0, top + 0.012, s * 0.08, 0, cash));
  add(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([[0, top + 0.014, 0.08], [0, -0.03, 0.08], [0, -0.008, 0.074], [0, 0, 0.056], [0, 0, 0], [0, 0, -0.056], [0, -0.008, -0.074], [0, -0.03, -0.08], [0, top + 0.014, -0.08]] as P3[]).map(v3)), 26, 0.0065, 7),
    chrome,
    0,
    0,
    0,
    0,
    cash,
  );
  // a dollar caught in the lid
  const bill = canvasTexture(32, 16, (g) => {
    px(g, '#a9c79a', 0, 0, 32, 16);
    px(g, '#5f8a5a', 1, 1, 30, 1);
    px(g, '#5f8a5a', 1, 14, 30, 1);
    px(g, '#5f8a5a', 12, 4, 8, 8);
  });
  const caught = add(new THREE.PlaneGeometry(0.07, 0.05), L(0xffffff, { map: bill, side: THREE.DoubleSide }), 0.03, top - 0.052, D / 2 + 0.014, 0, cash);
  caught.rotation.set(-0.45, 0, 0.1);

  const head = wornOn(prop, 'head');
  const shade = new THREE.Group();
  shade.position.set(0, 0.208, -0.008);
  shade.rotation.x = -0.05;
  head.add(shade);
  const round = (a: number, r: number): [number, number] => [Math.sin(a) * (0.098 + r * 0.75), Math.cos(a) * (0.143 + r)];
  const cloth = strapTex('#1f5a44', '#174534', '#4a8a70', 4);
  cloth.repeat.set(1, 1);
  const ring = Array.from({ length: 16 }, (_, i): P3 => {
    const [x, z] = round((i / 16) * Math.PI * 2, 0);
    return [x, 0, z];
  });
  add(strap(ring, 0.036, 0.006, (p) => new THREE.Vector3(p.x * 2, 0, p.z), true), L(0xffffff, { map: cloth, side: THREE.DoubleSide }), 0, 0, 0, 0, shade);
  // the bill: green celluloid, curved down at the sides, with a bound edge
  const HALF = 1.25;
  const bill2 = (u: number, v: number): P3 => {
    const a = (u - 0.5) * 2 * HALF;
    const reach = 0.105 * Math.cos((a / HALF) * (Math.PI / 2)) ** 0.6;
    const [x, z] = round(a, 0.004 + reach * v);
    return [x, -0.012 - v * reach * 0.26 - v * v * Math.abs(Math.sin(a)) * 0.012, z];
  };
  add(sheet(20, 5, bill2), new THREE.MeshPhongMaterial({ color: 0x1f9a5e, emissive: 0x0c3a22, specular: 0x99ddbb, shininess: 60, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0, 0, shade);
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 21 }, (_, i) => v3(bill2(i / 20, 1)))), 40, 0.0035, 5), L(0x174534), 0, 0, 0, 0, shade);
  return { held, cash };
}

/** The party room: a party hat, a wrapped present by its ribbon and a bunch of balloons. Returns the balloons, to sway. */
export function partyOutfit(kit: GearKit & Pick<RoomKit, 'dress'>, prop: THREE.Group, paper: THREE.Material, ribbon: THREE.Material, colors: number[]): THREE.Group {
  const { L, add, box } = kit;
  const gift = new THREE.Group();
    heldBy(prop, 0.107).add(gift);
  const [W, H, D] = [0.2, 0.17, 0.25];
  const top = -0.13;
  box(W, H, D, paper, 0, top - 0.03 - H / 2, 0, 0, gift);
  box(W + 0.014, 0.05, D + 0.014, paper, 0, top - 0.025, 0, 0, gift); // the lid
  // ribbon both ways round, over the lid and down the sides
  [0, 1].forEach((k) => {
    const [w, d] = k ? [W, 0.036] : [0.036, D];
    box(w + (k ? 0.004 : 0), H, d + (k ? 0 : 0.004), ribbon, 0, top - 0.03 - H / 2, 0, 0, gift);
    box(w + (k ? 0.018 : 0), 0.054, d + (k ? 0 : 0.018), ribbon, 0, top - 0.025, 0, 0, gift);
  });
  // the bow: six flat loops, two tails, a knot
  const flat = (p: THREE.Vector3) => new THREE.Vector3(p.x * 0.2, 1, p.z * 0.2);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    const loop = add(strap([[0, 0, 0], [0.03, 0.026, 0], [0.066, 0.03, 0], [0.076, 0.012, 0], [0.05, 0.002, 0], [0, 0, 0]], 0.026, 0.002, (p) => new THREE.Vector3((p.x - 0.04) * 0.6, p.y - 0.014, 0)), ribbon, 0, top + 0.004, 0, a, gift);
    loop.scale.setScalar(0.95);
  }
  [0.9, 3.7].forEach((a) => add(strap([[0, 0.004, 0], [0.05, 0.012, 0], [0.09, 0.004, 0.012], [0.125, -0.012, 0.004], [0.135, -0.05, 0]], 0.024, 0.002, flat), ribbon, 0, top + 0.002, 0, a, gift));
  add(new THREE.SphereGeometry(0.015, 8, 6), ribbon, 0, top + 0.014, 0, 0, gift);
  // the loop he carries it by
  add(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([[0, top, 0.012], [0, -0.07, 0.06], [0, -0.015, 0.072], [0, 0, 0.05], [0, 0, 0], [0, 0, -0.05], [0, -0.015, -0.072], [0, -0.07, -0.06], [0, top, -0.012]] as P3[]).map(v3)), 24, 0.0055, 5),
    ribbon,
    0,
    0,
    0,
    0,
    gift,
  );
  // a tag on a thread
  const tag = canvasTexture(40, 24, (g) => {
    px(g, '#fff6e0', 0, 0, 40, 24);
    px(g, '#8a7a5a', 3, 11, 2, 2);
    g.fillStyle = '#3a3a5a';
    g.font = 'bold 9px monospace';
    g.fillText('TO: P2', 7, 15);
  });
  const t = add(new THREE.PlaneGeometry(0.075, 0.045), L(0xffffff, { map: tag, side: THREE.DoubleSide }), W / 2 + 0.013, top - 0.075, 0.06, Math.PI / 2, gift);
  t.rotation.z = -0.25;

  const bunch = wornOn(prop, 'hand-r');
  // a balloon's own shape: full at the top, drawn in to the knot
  const profile = Array.from({ length: 15 }, (_, i) => {
    const a = (i / 14) * Math.PI;
    const y = -Math.cos(a);
    return new THREE.Vector2(Math.max(0.0005, Math.sin(a) * (y < 0 ? 1 - 0.2 * y * y : 1)) * 0.165, y < 0 ? y * 0.235 : y * 0.175);
  });
  const skin = new THREE.LatheGeometry(profile, 20);
  const lines: number[] = [];
  const at: P3[] = [[-0.13, 1.42, -0.12], [0.1, 1.62, 0.02], [-0.33, 1.66, 0.06], [-0.1, 1.88, -0.04], [-0.12, 1.55, 0.24]];
  at.forEach(([x, y, z], k) => {
    const b = new THREE.Group();
    b.position.set(x, y, z);
    b.rotation.set(z * 0.5, k, -x * 0.5);
    b.scale.setScalar(0.92 + (k % 3) * 0.07);
    bunch.add(b);
    const rubber = new THREE.MeshPhongMaterial({ color: colors[k % colors.length], emissive: new THREE.Color(colors[k % colors.length]).multiplyScalar(0.18), specular: 0xffffff, shininess: 90, transparent: true, opacity: 0.93 });
    add(skin, rubber, 0, 0, 0, 0, b);
    add(new THREE.ConeGeometry(0.014, 0.022, 7), rubber, 0, -0.241, 0, 0, b);
    add(new THREE.TorusGeometry(0.01, 0.0035, 4, 8).rotateX(Math.PI / 2), rubber, 0, -0.25, 0, 0, b);
    // its string, slack near the top, gathered in his fist
    b.updateMatrix();
    const knot = new THREE.Vector3(0, -0.25, 0).applyMatrix4(b.matrix);
    const c = new THREE.CatmullRomCurve3([v3([0, -0.12 - k * 0.015, 0.02 - k * 0.012]), v3([0, 0, 0]), v3([x * 0.18, y * 0.35, z * 0.2]), v3([x * 0.62 + 0.02, y * 0.62, z * 0.6 + 0.02]), knot]).getPoints(18);
    for (let i = 1; i < c.length; i++) lines.push(...c[i - 1].toArray(), ...c[i].toArray());
  });
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  bunch.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0xe8e0ea })));
  // his party hat (Sam's party-partyhat), at an angle, the front of the mohawk still showing
  const hat = new THREE.Group();
  hat.position.set(0.01, 0.226, -0.012);
  hat.rotation.set(0.06, 0, -0.1);
  const head = hatOn(prop, { reach: 0.086, x: 0.01, z: -0.012 });
  head.add(hat);
  const cone = add(new THREE.ConeGeometry(0.08, 0.2, 10), L(colors[0]), 0, 0.1, 0, 0, hat);
  // the model's own strings hang 9 cm below its brim: they go inside his head, and this elastic goes round his chin
  void kit.dress('party-partyhat', hat, [0.22, 0.3, 0.22], [0, -0.09, 0], 0, [cone], { uniform: true, tint: 0xffffff });
  const elastic: P3[] = [[0.074, 0.23, -0.008], [0.091, 0.19, 0.006], [0.097, 0.13, 0.026], [0.093, 0.08, 0.036], [0.077, 0.03, 0.05], [0.044, -0.006, 0.062], [0, -0.02, 0.068]];
  const chin = [...elastic, ...elastic.slice(0, -1).reverse().map(([x, y, z]): P3 => [-x, y, z])];
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(chin.map(v3)), 48, 0.0022, 4), L(0xf4f4f4), 0, 0, 0, 0, head);
  return bunch;
}

/** The laundromat: folded towels and odd socks, heaped up to the rim of the basket on his head. */
export function laundryOutfit(kit: GearKit & Pick<RoomKit, 'dress'>, prop: THREE.Group) {
  const { L, add } = kit;
  const head = hatOn(prop, { steady: [-0.186, 0.43, 0.02] });
  void kit.dress('laundrybasket', head, [0.46, 0.6, 0.46], [0, 0.245, 0], 0, [], { uniform: true });
  const g = new THREE.Group();
  g.position.y = 0.595;
  g.scale.setScalar(0.84);
  head.add(g);
  const terry = (c: string, dark: string, stripe: string, seed: number) => {
    const t = canvasTexture(48, 48, (x, W, H) => {
      const r = seeded(seed);
      px(x, c, 0, 0, W, H);
      for (let i = 0; i < 700; i++) px(x, r() < 0.6 ? dark : '#ffffff', Math.floor(r() * W), Math.floor(r() * H), 1, 1);
      [8, 14, 34, 40].forEach((y) => px(x, stripe, y, 0, 3, H));
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return L(0xffffff, { map: t, side: THREE.DoubleSide });
  };
  const towel = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, ry: number, tip = 0) => {
    // folded in three: three soft layers, each a little out of line
    const t = new THREE.Group();
    t.position.set(x, y, z);
    t.rotation.set(tip, ry, tip * 0.6);
    g.add(t);
    [0, 1, 2].forEach((k) => {
      const l = h / 3;
      add(sack([[0, w * 0.47, d * 0.47], [l * 0.3, w * 0.5, d * 0.5], [l * 0.75, w * 0.5, d * 0.5], [l * 1.05, w * 0.465, d * 0.465]], true), m, (k - 1) * 0.006, k * l, (k % 2) * 0.008, 0, t);
    });
  };
  const blue = terry('#6aa6d8', '#5890c2', '#e8f0f6', 1);
  const pink = terry('#e8a6be', '#d48ea8', '#fbe8ee', 2);
  const sun = terry('#ecd06a', '#d8ba50', '#fff6d8', 3);
  const mint = terry('#a8d8c0', '#90c4aa', '#f0faf4', 4);
  towel(blue, 0.24, 0.085, 0.26, -0.11, 0, 0, 0.1);
  towel(mint, 0.22, 0.08, 0.24, 0.12, 0, 0.01, -0.12);
  towel(pink, 0.22, 0.08, 0.23, -0.09, 0.088, 0.0, -0.2, 0.05);
  towel(sun, 0.2, 0.07, 0.22, 0.1, 0.085, -0.01, 0.35, -0.08);
  // odd socks: over the rim, and on top
  const sock = (c: string, band: string, pts: P3[]) => {
    const knit = canvasTexture(16, 64, (x, W, H) => {
      px(x, c, 0, 0, W, H);
      for (let y = 0; y < H; y += 2) px(x, 'rgba(0,0,0,0.08)', 0, y, W, 1);
      [4, 9].forEach((y) => px(x, band, 0, y, W, 3));
      px(x, band, 0, H - 9, W, 9);
    });
    knit.rotation = Math.PI / 2;
    knit.center.set(0.5, 0.5);
    const curve = new THREE.CatmullRomCurve3(pts.map(v3));
    const tube = new THREE.TubeGeometry(curve, 18, 0.03, 9);
    // flat, the way an empty sock lies, and closed at the toe
    const p = tube.attributes.position as THREE.BufferAttribute;
    const m = new THREE.Vector3();
    const q = new THREE.Vector3();
    for (let i = 0; i <= 18; i++) {
      curve.getPointAt(i / 18, m);
      const f = i === 18 ? 0.05 : i === 17 ? 0.7 : 1;
      for (let j = 0; j <= 9; j++) {
        q.fromBufferAttribute(p, i * 10 + j).sub(m);
        p.setXYZ(i * 10 + j, m.x + q.x * f, m.y + q.y * f * 0.6, m.z + q.z * f);
      }
    }
    tube.computeVertexNormals();
    add(tube, L(0xffffff, { map: knit, side: THREE.DoubleSide }), 0, 0, 0, 0, g);
  };
  sock('#f4f0e6', '#d6452a', [[0.05, 0.19, 0.03], [0.1, 0.19, 0.12], [0.12, 0.18, 0.2], [0.125, 0.11, 0.245], [0.125, 0.03, 0.25], [0.16, -0.01, 0.255]]);
  sock('#5a6ab8', '#f2c84a', [[-0.16, 0.2, -0.08], [-0.08, 0.215, -0.02], [0, 0.2, 0.05], [0.05, 0.19, 0.03]]);
}
