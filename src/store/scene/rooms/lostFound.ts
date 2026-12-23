import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { MARKER, part } from './garageClutter';

/** Painted sheet metal that's stood in a laundromat for forty years: brush marks, chips, rust along the foot. */
function enamelTex(w: number, h: number, seed: number): THREE.CanvasTexture {
  const S = 90;
  return canvasTexture(Math.round(w * S), Math.round(h * S), (g, W, H) => {
    const r = seeded(seed);
    px(g, '#3f6f96', 0, 0, W, H);
    for (let i = 0; i < W * H * 0.02; i++) px(g, r() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(10,30,50,0.09)', Math.floor(r() * W), Math.floor(r() * H), 2 + Math.floor(r() * 9), 1);
    // a rolled seam round the edge, lit above and dark below
    px(g, '#5c8cb2', 0, 0, W, 2);
    px(g, '#2b4f6e', 0, H - 3, W, 3);
    [0, W - 2].forEach((x) => px(g, '#325b7c', x, 0, 2, H));
    // chips down to primer, then to metal
    for (let i = 0; i < 14; i++) {
      const [x, y] = [Math.floor(r() * W), Math.floor((r() < 0.5 ? r() * 0.12 : 0.7 + r() * 0.3) * H)];
      px(g, '#a9b4ba', x, y, 2 + Math.floor(r() * 3), 2);
      px(g, '#6f4a34', x + 1, y + 1, 1 + Math.floor(r() * 2), 1);
    }
    for (let i = 0; i < W * 0.8; i++) px(g, r() < 0.5 ? 'rgba(120,70,40,0.5)' : 'rgba(90,50,30,0.4)', Math.floor(r() * W), H - 1 - Math.floor(r() * r() * 9), 2, 1);
  });
}

/**
 * The laundromat's lost and found, the other end of the garage sale's playhouse: a dented blue metal bin on castors,
 * years of other people's laundry heaped in it and hanging over its rim, a card taped to the front, and a hatch at the
 * bottom that never quite shuts (static behind it). `hatch` is the hole in its front (half-width, height), `deep` how
 * far it stands out. Returns the hatch, hinged on its left: turn it by `rest` when it's shut.
 */
export function lostFound(face: THREE.Object3D, hatch: [number, number], deep: number): { pivot: THREE.Group; rest: number } {
  const [HW, HH] = hatch;
  const [W, H] = [0.98, 0.86];
  const sheet = (w: number, h: number, seed: number) => new THREE.MeshLambertMaterial({ map: enamelTex(w, h, seed), side: THREE.DoubleSide });
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0, to: THREE.Object3D = face) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    to.add(m);
    return m;
  };
  // the front, its hatch cut in it, and the two sides
  const FOOT = 0.05;
  const sh = new THREE.Shape([new THREE.Vector2(-W / 2, FOOT), new THREE.Vector2(W / 2, FOOT), new THREE.Vector2(W / 2, H), new THREE.Vector2(-W / 2, H)]);
  sh.holes.push(new THREE.Path([new THREE.Vector2(-HW, FOOT + 0.01), new THREE.Vector2(-HW, HH), new THREE.Vector2(HW, HH), new THREE.Vector2(HW, FOOT + 0.01)]));
  const front = new THREE.ShapeGeometry(sh);
  const uv = front.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / W + 0.5, uv.getY(i) / H);
  put(front, sheet(W, H, 5), 0, 0, deep);
  [-1, 1].forEach((s) => put(new THREE.PlaneGeometry(deep, H - FOOT), sheet(deep, H, 8 + s), (s * W) / 2, (H + FOOT) / 2, deep / 2, (s * Math.PI) / 2));

  const bits: THREE.BufferGeometry[] = [];
  const B = (w: number, h: number, d: number, hex: number, x: number, y: number, z: number, rot: [number, number, number] = [0, 0, 0]) => bits.push(part(new THREE.BoxGeometry(w, h, d), hex, x, y, z, rot));
  const STEEL = 0x9aa3a8;
  // the rim, a frame round the hatch, corner straps with rivets, castors
  B(W + 0.05, 0.035, 0.035, STEEL, 0, H, deep + 0.005);
  [-1, 1].forEach((s) => {
    B(0.035, 0.035, deep, STEEL, (s * W) / 2, H, deep / 2);
    B(0.025, HH - FOOT + 0.03, 0.02, 0x2f5777, s * (HW + 0.012), (HH + FOOT) / 2, deep + 0.006);
    B(0.035, H - FOOT, 0.012, 0x35607f, s * (W / 2 - 0.018), (H + FOOT) / 2, deep + 0.005);
    [0.16, 0.4, 0.64].forEach((y) => B(0.014, 0.014, 0.012, 0xb9c1c5, s * (W / 2 - 0.018), y, deep + 0.013));
    [0.1, deep - 0.08].forEach((z) => {
      bits.push(part(new THREE.CylinderGeometry(0.035, 0.035, 0.025, 10), 0x26262a, s * (W / 2 - 0.09), 0.035, z, [0, 0, Math.PI / 2]));
      B(0.05, 0.02, 0.05, STEEL, s * (W / 2 - 0.09), 0.065, z);
    });
  });
  B(HW * 2 + 0.05, 0.025, 0.02, 0x2f5777, 0, HH + 0.012, deep + 0.006);

  // the heap: soft lumps, dark in the gaps
  B(W - 0.03, 0.02, deep - 0.03, 0x2a2d33, 0, H - 0.07, deep / 2);
  const r = seeded(31);
  const CLOTH = [0xc9c2b2, 0x7d8a96, 0xa9574d, 0xd8d3c6, 0x4f6478, 0xc79a4a, 0x8f7f9a, 0x6f8a70];
  for (let i = 0; i < 15; i++) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    // the same corner moves the same way in every face that shares it, so the cloth stays closed
    for (let k = 0; k < p.count; k++) {
      const f = 1 + 0.16 * Math.sin(p.getX(k) * 7 + i) * Math.cos(p.getZ(k) * 6 + i * 2);
      p.setXYZ(k, p.getX(k) * f, p.getY(k) * f, p.getZ(k) * f);
    }
    g.computeVertexNormals();
    const s = 0.13 + r() * 0.06;
    g.scale(s * 1.25, s * 0.6, s);
    const k = Math.sqrt(r()) * 0.9;
    const a = r() * 6.3;
    bits.push(part(g, CLOTH[i % CLOTH.length], Math.cos(a) * k * (W / 2 - 0.17), H - 0.03 + (1 - k) * 0.17 + r() * 0.03, deep / 2 + Math.sin(a) * k * (deep / 2 - 0.15), [0, r() * 3, (r() - 0.5) * 0.4]));
  }
  // a striped towel and a shirt over the rim, one sock out of a pair, a beanie on top
  const drape = (x: number, w: number, len: number, hex: number, stripe: number | null, tilt: number) => {
    B(w, 0.02, 0.2, hex, x, H + 0.035, deep - 0.08, [0.15, 0, 0]);
    const n = Math.round(len / 0.045);
    for (let i = 0; i < n; i++) B(w * (1 - i * 0.006), 0.047, 0.02, stripe !== null && (i === 1 || i === 2 || i === n - 3) ? stripe : hex, x + tilt * i * 0.045, H + 0.015 - i * 0.045, deep + 0.03 + Math.sin(i * 0.9) * 0.004);
  };
  drape(-0.33, 0.2, 0.44, 0xe4ddcb, 0xa9574d, 0.03);
  drape(0.4, 0.13, 0.3, 0x4f6478, null, -0.05);
  const sock = (x: number, hex: number, band: number, toe: number, long: number) => {
    B(0.065, 0.02, 0.1, hex, x, H + 0.032, deep - 0.02);
    B(0.065, long, 0.022, hex, x, H + 0.02 - long / 2, deep + 0.034);
    [0.03, 0.06].forEach((d) => B(0.067, 0.014, 0.025, band, x, H + 0.02 - d, deep + 0.034));
    B(0.12, 0.06, 0.024, hex, x + 0.028, H + 0.02 - long, deep + 0.036);
    B(0.035, 0.06, 0.026, toe, x + 0.075, H + 0.02 - long, deep + 0.036);
  };
  sock(0.235, 0xc79a4a, 0x7a3f38, 0x7a3f38, 0.16);
  bits.push(part(new THREE.SphereGeometry(0.1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0x8c3f3a, 0.2, H + 0.13, deep * 0.55, [0.25, 0, -0.2]));
  bits.push(part(new THREE.IcosahedronGeometry(0.032, 1), 0xe4ddcb, 0.225, H + 0.235, deep * 0.55 + 0.03));
  // an umbrella, handle up
  bits.push(part(new THREE.CylinderGeometry(0.03, 0.018, 0.5, 8), 0x2f3b34, -0.3, H + 0.14, 0.2, [0.1, 0, 0.32]));
  bits.push(part(new THREE.TorusGeometry(0.045, 0.012, 6, 10, Math.PI), 0x8a5c34, -0.42, H + 0.363, 0.225, [0, 0, 0.32]));
  put(mergeGeometries(bits)!, new THREE.MeshLambertMaterial({ vertexColors: true }), 0, 0, 0);

  // the card, taped on over the hatch
  const card = put(
    new THREE.PlaneGeometry(0.38, 0.14),
    new THREE.MeshLambertMaterial({
      map: canvasTexture(160, 60, (g, w, h) => {
        px(g, '#ece6d4', 0, 0, w, h);
        px(g, '#d3cbb2', 0, h - 2, w, 2);
        g.fillStyle = '#26221c';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `bold 21px ${MARKER}`;
        g.fillText('LOST & FOUND', w / 2, h / 2 + 2);
        [4, w - 22].forEach((x) => px(g, 'rgba(214,190,130,0.85)', x, 0, 18, 9));
      }),
    }),
    -0.02,
    0.66,
    deep + 0.012,
  );
  card.rotation.z = -0.035;

  const pivot = new THREE.Group();
  pivot.position.set(-HW, FOOT + 0.01, deep + 0.012);
  face.add(pivot);
  const dh = HH - FOOT - 0.01;
  put(new THREE.PlaneGeometry(HW * 2, dh), sheet(HW * 2, dh, 21), HW, dh / 2, 0, 0, pivot);
  const door: THREE.BufferGeometry[] = [
    part(new THREE.BoxGeometry(HW * 2, 0.02, 0.02), 0x5c8cb2, HW, dh - 0.01, 0),
    part(new THREE.BoxGeometry(HW * 2, 0.02, 0.02), 0x2b4f6e, HW, 0.01, 0),
    part(new THREE.BoxGeometry(0.09, 0.022, 0.03), STEEL, HW * 2 - 0.08, dh * 0.55, 0.022),
    ...[0.08, dh - 0.08].map((y) => part(new THREE.BoxGeometry(0.03, 0.06, 0.025), STEEL, 0.01, y, 0.008)),
  ];
  put(mergeGeometries(door)!, new THREE.MeshLambertMaterial({ vertexColors: true }), 0, 0, 0, 0, pivot);
  return { pivot, rest: 0.95 };
}
