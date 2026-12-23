import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import type { RoomKit } from './kit';

/**
 * What's on the garage's steel shelves (Sam's review, 2026-12-22: "it needs stuff on its shelves"): thirty years of
 * a family garage. Paint cans with drips, storage tubs labeled in marker, coffee cans of screws, a camp stove, old
 * cables. Everything in one bay is one mesh with painted-on colors, plus one for the labels.
 */
type P = THREE.BufferGeometry;
export const MARKER = '"Comic Sans MS", "Marker Felt", sans-serif';

/** Handwriting on masking tape, a strip each, stacked in one picture. */
const LABELS = ['HOLIDAY', 'CABLES ???', 'KEEP', 'MISC.', 'TAXES 1997', 'GOOD SCREWS', 'BAD SCREWS', 'DO NOT OPEN', 'CAMPING', "BOB'S. HANDS OFF", 'KITCHEN BLUE', 'HALLWAY'];
let labelM: THREE.MeshLambertMaterial | null = null;
const labelMat = () =>
  (labelM ??= new THREE.MeshLambertMaterial({
    map: canvasTexture(128, LABELS.length * 20, (g, W) => {
      LABELS.forEach((s, i) => {
        px(g, i % 3 ? '#e8dcb8' : '#f0ead8', 0, i * 20, W, 20);
        px(g, '#cdbf98', 0, i * 20 + 18, W, 2);
        g.fillStyle = '#26221c';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `bold ${s.length > 11 ? 12 : 15}px ${MARKER}`;
        g.fillText(s, W / 2, i * 20 + 10);
      });
    }),
  }));

const col = new THREE.Color();
/** A plain part in one color (its foot shaded a little), placed. */
export function part(geo: THREE.BufferGeometry, hex: number, x: number, y: number, z: number, rot: [number, number, number] = [0, 0, 0]): P {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]).translate(x, y, z);
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  const nn = g.attributes.normal;
  for (let i = 0; i < n; i++) {
    // tops catch the light, sides less, so a bay doesn't go flat
    col.setHex(hex).multiplyScalar(0.72 + 0.28 * Math.max(0, nn.getY(i)) + 0.12 * Math.abs(nn.getZ(i)));
    c.set([col.r, col.g, col.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
export const boxP = (w: number, h: number, d: number, hex: number, x: number, y: number, z: number, ry = 0) => part(new THREE.BoxGeometry(w, h, d), hex, x, y + h / 2, z, [0, ry, 0]);
export const canP = (r: number, h: number, hex: number, x: number, y: number, z: number, n = 10, r2 = r) => part(new THREE.CylinderGeometry(r2, r, h, n), hex, x, y + h / 2, z);

/** Fills the steel shelves standing in `parent` (their front to +z, 2.07 m long). `side` makes the two differ. */
export function stockShelf(kit: Pick<RoomKit, 'add'>, parent: THREE.Object3D, side: number) {
  const r = seeded(500 + side * 37);
  const out: P[] = [];
  const tape: P[] = [];
  const label = (i: number, w: number, x: number, y: number, z: number, tilt = 0) => {
    const g = new THREE.PlaneGeometry(w, 0.055);
    const uv = g.attributes.uv;
    for (let k = 0; k < 4; k++) uv.setY(k, 1 - (i + (1 - uv.getY(k))) / LABELS.length);
    g.rotateZ(tilt).translate(x, y, z);
    tape.push(g.toNonIndexed());
  };
  const PAINT = [0x2f5f9e, 0xb8433a, 0xd9c07a, 0x5a8a6a, 0xe8e4d8, 0x8a5a86];
  /** Each thing: how wide it is, and how to put it down with its left edge at x, on a board at y. */
  const paint = (x: number, y: number) => {
    const c = PAINT[Math.floor(r() * PAINT.length)];
    const z = 0.03 + (r() - 0.5) * 0.08;
    const cx = x + 0.09;
    out.push(canP(0.082, 0.17, 0xb8bcc0, cx, y, z), canP(0.086, 0.012, 0x8a8f94, cx, y + 0.165, z), canP(0.0835, 0.1, 0xe9e4d4, cx, y + 0.03, z));
    // a swatch of what's in it, and where it ran down the side
    out.push(boxP(0.07, 0.045, 0.006, c, cx, y + 0.055, z + 0.081), boxP(0.022, 0.06 + r() * 0.07, 0.006, c, cx + 0.035, y + 0.06, z + 0.076));
    if (r() < 0.45) out.push(canP(0.082, 0.02, c, cx, y + 0.166, z, 10, 0.07));
    return 0.185;
  };
  const tub = (x: number, y: number) => {
    const w = 0.42 + r() * 0.1;
    const lid = [0x1f6f5a, 0xb23a30, 0x2c4f86, 0x55585e][Math.floor(r() * 4)];
    const body = [0x8d9aa2, 0x3f5f56, 0x7a8590][Math.floor(r() * 3)];
    const cx = x + w / 2;
    out.push(boxP(w - 0.03, 0.2, 0.33, body, cx, y, 0), boxP(w, 0.03, 0.37, lid, cx, y + 0.2, 0), boxP(w * 0.3, 0.012, 0.012, lid, cx, y + 0.12, 0.17));
    label([0, 1, 3, 7, 8, 9][Math.floor(r() * 6)], 0.26, cx, y + 0.08, 0.169, (r() - 0.5) * 0.08);
    return w + 0.03;
  };
  const carton = (x: number, y: number) => {
    const w = 0.3 + r() * 0.12;
    const h = 0.18 + r() * 0.06;
    const cx = x + w / 2;
    out.push(boxP(w, h, 0.3, 0xb58a56, cx, y, 0, (r() - 0.5) * 0.12), boxP(0.05, 0.004, 0.3, 0xd6bf92, cx, y + h, 0));
    label([2, 3, 4][Math.floor(r() * 3)], 0.22, cx, y + h * 0.5, 0.172, (r() - 0.5) * 0.12);
    return w + 0.04;
  };
  const jars = (x: number, y: number) => {
    const n = 2 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const cx = x + 0.055 + i * 0.105;
      const coffee = r() < 0.5;
      out.push(canP(0.048, 0.13, coffee ? 0xa33327 : 0x9fb0b4, cx, y, 0.08), canP(0.05, 0.016, coffee ? 0xe6d9b0 : 0xc79a3a, cx, y + 0.13, 0.08));
      if (!coffee) out.push(canP(0.046, 0.06, 0x6a6458, cx, y + 0.004, 0.084));
    }
    if (r() < 0.6) label(5 + Math.floor(r() * 2), 0.14, x + 0.1, y + 0.07, 0.134);
    return n * 0.105 + 0.03;
  };
  const cable = (x: number, y: number) => {
    const c = [0xd87a2c, 0x2a2c30, 0xd8c23a][Math.floor(r() * 3)];
    [0.1, 0.075, 0.088].forEach((q, i) => out.push(part(new THREE.TorusGeometry(q, 0.014, 5, 14), c, x + 0.13 + (r() - 0.5) * 0.02, y + 0.018 + i * 0.024, 0.03, [Math.PI / 2 + (r() - 0.5) * 0.2, 0, 0])));
    out.push(boxP(0.05, 0.03, 0.03, 0x1c1d20, x + 0.2, y, 0.14, 0.5));
    return 0.28;
  };
  const books = (x: number, y: number) => {
    let h = 0;
    for (let i = 0; i < 6; i++) {
      const t = 0.022 + r() * 0.022;
      out.push(boxP(0.23 - r() * 0.03, t, 0.17, [0xd9a532, 0x3d6a8a, 0x9a4a3a, 0xc9c2ae, 0x4a6a4a][Math.floor(r() * 5)], x + 0.13, y + h, 0.02, (r() - 0.5) * 0.3));
      h += t;
    }
    return 0.27;
  };
  const radio = (x: number, y: number) => {
    const cx = x + 0.17;
    out.push(boxP(0.32, 0.19, 0.12, 0x3a3c42, cx, y, 0.05), boxP(0.31, 0.03, 0.006, 0xa8acb0, cx, y + 0.15, 0.111));
    [-1, 1].forEach((s) => out.push(part(new THREE.CylinderGeometry(0.058, 0.058, 0.01, 12), 0x1b1c20, cx + s * 0.095, y + 0.075, 0.112, [Math.PI / 2, 0, 0]), part(new THREE.CylinderGeometry(0.022, 0.022, 0.014, 8), 0x8a8e94, cx + s * 0.095, y + 0.075, 0.114, [Math.PI / 2, 0, 0])));
    out.push(boxP(0.055, 0.045, 0.006, 0xb0b4b8, cx, y + 0.05, 0.111), part(new THREE.CylinderGeometry(0.004, 0.004, 0.3, 4), 0xc0c4c8, cx + 0.1, y + 0.19, 0, [0, 0, -1.2]));
    return 0.36;
  };
  const sprays = (x: number, y: number) => {
    for (let i = 0; i < 3; i++) out.push(canP(0.03, 0.16, [0xc8ccd0, 0x3a6aa0, 0xc23a30][i], x + 0.04 + i * 0.075, y, 0.1 - (i % 2) * 0.05, 8), canP(0.02, 0.03, [0xd03a30, 0xe8e4d8, 0x222428][i], x + 0.04 + i * 0.075, y + 0.16, 0.1 - (i % 2) * 0.05, 6));
    return 0.25;
  };
  const kinds = [tub, paint, carton, jars, cable, paint, books, sprays, tub, paint];
  const LEVELS = [0.07, 0.325, 0.675, 1.02, 1.345, 1.7, 2.0];
  let k = side > 0 ? 3 : 0;
  LEVELS.forEach((y, lv) => {
    let x = -0.95 + r() * 0.06;
    if (lv === 3) x += radio(x, y);
    // big heavy things low down and on top, gaps here and there: nobody has ever filled a shelf evenly
    while (x < 0.86) {
      const what = lv === 0 || lv === 6 ? [tub, carton, paint][k % 3] : kinds[k % kinds.length];
      k++;
      if (x > 0.93 - (what === tub ? 0.52 : what === carton ? 0.44 : what === radio ? 0.36 : 0.29)) {
        if (x < 0.74) x += paint(x, y);
        break;
      }
      x += what(x, y) + (r() < 0.25 ? 0.1 + r() * 0.12 : 0.01);
    }
  });
  kit.add(mergeGeometries(out)!, new THREE.MeshLambertMaterial({ vertexColors: true }), 0, 0, 0, 0, parent);
  kit.add(mergeGeometries(tape)!, labelMat(), 0, 0, 0, 0, parent);
}

/** A big moving box's side: tape down the middle, crushed corners, creases, water stains, what somebody wrote on it. */
export function movingBoxTex(words: string[], seed: number): THREE.CanvasTexture {
  return canvasTexture(96, 128, (g, W, H) => {
    const r = seeded(seed);
    px(g, '#b98d58', 0, 0, W, H);
    // the flutes showing through
    for (let x = 0; x < W; x += 3) px(g, 'rgba(120,82,40,0.16)', x, 0, 1, H);
    for (let i = 0; i < 260; i++) px(g, r() < 0.5 ? '#ad814d' : '#c59a65', Math.floor(r() * W), Math.floor(r() * H), 1 + Math.floor(r() * 3), 1);
    // it's stood somewhere damp
    let e = 14;
    for (let x = 0; x < W; x++) {
      e = Math.max(7, Math.min(22, e + (r() - 0.5) * 3));
      px(g, 'rgba(98,66,34,0.35)', x, H - Math.round(e), 1, Math.round(e));
      px(g, '#8a6236', x, H - Math.round(e), 1, 1);
    }
    // creases where it was folded flat, and dents
    [
      [0, 40, W, 37],
      [62, 0, 70, H],
    ].forEach(([x0, y0, x1, y1]) => {
      for (let i = 0; i <= 100; i++) if (r() < 0.8) px(g, i % 4 ? '#9d7442' : '#d2aa76', Math.round(x0 + ((x1 - x0) * i) / 100), Math.round(y0 + ((y1 - y0) * i) / 100), 1, 1);
    });
    // rubbed edges
    for (let i = 0; i < 90; i++) {
      const s = i % 4;
      const u = r();
      px(g, i % 3 ? '#d6b383' : '#96703f', s < 2 ? (s ? W - 2 : 0) : Math.floor(u * W), s < 2 ? Math.floor(u * H) : s === 2 ? 0 : H - 2, 2, 2);
    }
    // brown tape, lifting at one end, shiny along one side
    px(g, '#a9763a', 40, 0, 15, H);
    px(g, '#c8965a', 42, 0, 2, H);
    px(g, '#93642e', 54, 0, 1, H);
    for (let y = 6; y < H; y += 9 + Math.floor(r() * 9)) px(g, '#96672f', 41, y, 12, 1);
    // marker, written over the tape by somebody in a hurry
    g.save();
    g.translate(W / 2, H * 0.42);
    g.rotate((r() - 0.5) * 0.12);
    g.fillStyle = '#211c16';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    words.forEach((w, i) => {
      g.font = `bold ${Math.min(28, Math.floor(118 / Math.max(3, w.length)) + 2)}px ${MARKER}`;
      g.fillText(w, (i % 2) * 3 - 1, (i - (words.length - 1) / 2) * 27);
    });
    g.restore();
  });
}

/** The haggle wheel's back: plywood, two battens, and a note to whoever's behind the table. */
export function wheelBackTex(): THREE.CanvasTexture {
  return canvasTexture(128, 128, (g, W, H) => {
    const r = seeded(12);
    px(g, '#c49a62', 0, 0, W, H);
    for (let y = 0; y < H; y++) if (r() < 0.5) px(g, r() < 0.5 ? '#b48a52' : '#d0a972', Math.floor(r() * W * 0.6), y, 20 + Math.floor(r() * 60), 1);
    [
      [38, 30],
      [92, 96],
    ].forEach(([x, y]) => [6, 4, 2].forEach((q, i) => px(g, ['#a87c44', '#8a6232', '#6e4c26'][i], x - q, y - Math.ceil(q / 2), q * 2, q)));
    [34, 86].forEach((x) => {
      px(g, '#9a7040', x, 0, 11, H);
      px(g, '#b88c56', x, 0, 2, H);
      px(g, '#6e4c26', x + 11, 0, 1, H);
      [22, 64, 106].forEach((y) => px(g, '#5a5e64', x + 4, y, 3, 3));
    });
    g.fillStyle = '#26221c';
    g.textAlign = 'center';
    g.font = `bold 13px ${MARKER}`;
    ['NOT RIGGED', '(BOB CHECKED)'].forEach((s, i) => g.fillText(s, 66, 46 + i * 44));
  });
}
