import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { PARTY, PARTY_HEX, PARTY_PAINT } from '../partyArt';
import type { RoomKit } from './kit';

/**
 * The party room's way in: a birthday cake as tall as the grand doorway (Sam, 2026-12-22: the top of an entrance is
 * part of the entrance, not a picture over the door). From the Rotunda it's frosted, a second tier and its lit
 * candles filling the arch; the door is the slice, a fork for a handle. Inside you're looking at the cut side.
 */
type G = CanvasRenderingContext2D;
const S = 64; // pixels a meter
const FROST = '#fff4dc';
const GLAZE = ['#3b7de0', '#2f68c4', '#7fb0f5'];
/** The sponge's fillings: how far up (meters) each runs, the same in the walls and the slice. */
const FILLINGS = [1.02, 2.0, 3.06, 4.1];

/** Cut sponge, `W` x `H` pixels: crumb and holes, sprinkles baked in, jam between two lines of cream. */
function paintSponge(g: G, W: number, H: number, seed: number) {
  const r = seeded(seed);
  px(g, '#f6d998', 0, 0, W, H);
  for (let i = 0; i < (W * H) / 26; i++) {
    const [x, y] = [Math.floor(r() * W), Math.floor(r() * H)];
    const k = r();
    px(g, k < 0.45 ? '#e8c078' : k < 0.8 ? '#fbe8b8' : '#d8a860', x, y, 1 + Math.floor(r() * 3), 1 + Math.floor(r() * 2));
  }
  for (let i = 0; i < (W * H) / 420; i++) px(g, PARTY[i % 4], Math.floor(r() * W), Math.floor(r() * H), r() < 0.5 ? 3 : 1, r() < 0.5 ? 1 : 2);
  FILLINGS.forEach((m, k) => {
    const y0 = H - m * S;
    if (y0 < -8) return;
    // browner where each sponge baked against its tin
    for (let x = 0; x < W; x++) {
      const wob = Math.sin(x * 0.045 + k * 2.1) * 2 + Math.sin(x * 0.17 + k) * 1.1;
      const y = Math.round(y0 + wob);
      px(g, 'rgba(150,90,30,0.35)', x, y - 12, 1, 3);
      px(g, 'rgba(150,90,30,0.35)', x, y + 13, 1, 3);
      px(g, FROST, x, y - 9, 1, 22);
      px(g, 'rgba(190,150,90,0.35)', x, y + 11, 1, 2);
      px(g, '#d8323a', x, y - 2 + Math.round(Math.sin(x * 0.3 + k)), 1, 9);
      if ((x * 7 + k * 3) % 11 < 2) px(g, '#f58080', x, y, 1, 2);
    }
  });
}

/** Glaze poured over an edge at `y`: a band and its runs, some long, each with a lit side and a fat end. */
function paintGlaze(g: G, W: number, y: number, seed: number, long: number, band = 12) {
  const r = seeded(seed);
  px(g, GLAZE[0], 0, y, W, band);
  for (let x = -4; x < W; ) {
    const w = 9 + Math.floor(r() * 8);
    const l = band + 4 + r() * r() * long;
    g.fillStyle = 'rgba(60,40,20,0.25)';
    g.beginPath();
    g.roundRect(x + 2, y + 2, w, l, w / 2);
    g.fill();
    g.fillStyle = GLAZE[0];
    g.beginPath();
    g.roundRect(x, y - 6, w, l + 6, w / 2);
    g.fill();
    px(g, GLAZE[1], x + w - 3, y + band, 2, Math.max(0, l - band - w / 2));
    px(g, GLAZE[2], x + 2, y + band, 2, Math.max(2, l - band - w / 2));
    x += w + 2 + Math.floor(r() * 9);
  }
  px(g, GLAZE[2], 0, y + 2, W, 2);
}

/** Buttercream smoothed on with a knife, sprinkles pressed in thicker toward the bottom. */
function paintFrosting(g: G, x0: number, y0: number, W: number, H: number, seed: number) {
  const r = seeded(seed);
  px(g, FROST, x0, y0, W, H);
  for (let i = 0; i < (W * H) / 260; i++) px(g, r() < 0.5 ? 'rgba(200,170,120,0.22)' : 'rgba(255,255,255,0.6)', x0 + Math.floor(r() * W), y0 + Math.floor(r() * H), 10 + Math.floor(r() * 34), 1);
  for (let i = 0; i < (W * H) / 90; i++) {
    const v = 1 - r() * r() * 1.1;
    if (v < 0) continue;
    px(g, PARTY[Math.floor(r() * 4)], x0 + Math.floor(r() * W), y0 + Math.floor(v * H), r() < 0.5 ? 4 : 2, r() < 0.5 ? 2 : 4);
  }
}

/** A soft round glow, white: tint it with the material's color. */
export const glowTex = () =>
  canvasTexture(32, 32, (g, W) => {
    const gr = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0.7)');
    gr.addColorStop(0.4, 'rgba(255,255,255,0.2)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, W);
  });

/** A star-tip dollop of buttercream. */
const KISS = () => {
  const g = new THREE.LatheGeometry([[0.001, 0], [0.105, 0], [0.12, 0.045], [0.085, 0.1], [0.04, 0.145], [0.001, 0.19]].map(([x, y]) => new THREE.Vector2(x, y)), 10);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)) + p.getY(i) * 6;
    const k = 1 + Math.cos(a * 5) * 0.14;
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
};

/** The slice, as a texture for both faces of the door: cut sponge, frosting and glaze along the top. */
export function sliceTex(w: number, h: number) {
  return canvasTexture(Math.round(w * S), Math.round(h * S), (g, W, H) => {
    paintSponge(g, W, H, 21);
    px(g, FROST, 0, 0, W, 12);
    paintGlaze(g, W, 0, 8, 34, 8);
  });
}

/** A dessert fork stuck in the slice, for a handle: prongs in, its stem down. */
export function forkHandle(m: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const bit = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    g.add(b);
  };
  [-0.045, -0.015, 0.015, 0.045].forEach((x) => bit(0.014, 0.16, 0.014, x, 0.34, 0.05));
  bit(0.108, 0.1, 0.02, 0, 0.22, 0.06);
  bit(0.034, 0.44, 0.018, 0, -0.04, 0.075);
  bit(0.056, 0.13, 0.02, 0, -0.31, 0.07);
  [-0.29, 0.21].forEach((y) => bit(0.02, 0.02, 0.07, 0, y, 0.03));
  return g;
}

/** The shop front's two faces and what's piped on them. `faceGeo` is the wall with the door cut out, in meters. */
export function buildCakeFront(kit: Pick<RoomKit, 'L' | 'add' | 'box' | 'glow' | 'room' | 'roomTicks' | 'SHOP_Z' | 'WEDGE_H'>, faceGeo: THREE.BufferGeometry, wHalf: number, openW: number, openH: number) {
  const haloM = new THREE.SpriteMaterial({ map: glowTex(), color: 0xffd890, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0.6 });
  const { L, add, glow, room, roomTicks, SHOP_Z, WEDGE_H } = kit;
  const fit = (t: THREE.CanvasTexture) => {
    t.repeat.set(1 / (2 * wHalf), 1 / WEDGE_H);
    t.offset.set(0.5, 0);
    return t;
  };
  const TIER = openH + 0.36; // the bottom tier's top
  const ZR = SHOP_Z - 0.125;
  const ZI = SHOP_Z + 0.125;
  // ---- the Rotunda's side: the bottom tier frosted, the party's dark and its string lights over it
  const front = canvasTexture(Math.round(2 * wHalf * S), Math.round(WEDGE_H * S), (g, W, H) => {
    const r = seeded(4);
    const top = H - Math.round(TIER * S);
    px(g, PARTY_PAINT.wall, 0, 0, W, top);
    for (let i = 0; i < 260; i++) px(g, PARTY[i % 4], Math.floor(r() * W), Math.floor(r() * top), r() < 0.5 ? 3 : 1, r() < 0.5 ? 1 : 3);
    const glowR = g.createRadialGradient(W / 2, top - 70, 10, W / 2, top - 70, 130);
    glowR.addColorStop(0, 'rgba(255,190,90,0.75)');
    glowR.addColorStop(1, 'rgba(255,190,90,0)');
    g.fillStyle = glowR;
    g.fillRect(0, 0, W, top);
    paintFrosting(g, 0, top, W, H - top, 9);
    paintGlaze(g, W, top, 5, 46);
    // the frosting's edge where the slice came out
    const [x0, w0, y0] = [Math.round(W / 2 - (openW / 2) * S), Math.round(openW * S), H - Math.round(openH * S)];
    px(g, 'rgba(120,80,30,0.35)', x0 - 4, y0 - 4, w0 + 8, H - y0 + 4);
  });
  add(faceGeo, L(0xffffff, { map: fit(front) }), 0, 0, ZR, Math.PI);
  // ---- inside: the cut side, wall to wall, frosting and glaze down from the top
  const inner = canvasTexture(Math.round(2 * wHalf * S), Math.round(WEDGE_H * S), (g, W, H) => {
    paintSponge(g, W, H, 14);
    px(g, FROST, 0, 0, W, Math.round(0.42 * S));
    paintGlaze(g, W, 0, 31, 60, Math.round(0.3 * S));
  });
  add(faceGeo, L(0xffffff, { map: fit(inner) }), 0, 0, ZI, 0);

  // ---- the second tier, standing out of the wall in the arch, and its candles
  const R2 = 0.94;
  const D2 = 0.24;
  const H2 = 0.66;
  const tierTex = canvasTexture(Math.round(Math.PI * R2 * S), Math.round(H2 * S), (g, W, H) => {
    paintFrosting(g, 0, 0, W, H, 17);
    paintGlaze(g, W, 0, 12, 26, 8);
  });
  const half = new THREE.CylinderGeometry(R2, R2, H2, 28, 1, false, Math.PI / 2, Math.PI);
  const tier = add(half, [L(0xffffff, { map: tierTex }), L(PARTY_HEX[1]), L(0xfff4dc)], 0, TIER + H2 / 2, ZR);
  tier.scale.z = D2 / R2;
  const flames: THREE.Object3D[] = [];
  const candle = (x: number, h: number, k: number) => {
    const z = ZR - D2 * 0.45;
    const y = TIER + H2;
    const t = canvasTexture(16, 32, (g, W, H) => {
      px(g, '#ffffff', 0, 0, W, H);
      g.fillStyle = PARTY[k];
      for (let i = -2; i < 4; i++) {
        g.beginPath();
        g.moveTo(0, i * 11);
        g.lineTo(16, i * 11 + 11);
        g.lineTo(16, i * 11 + 17);
        g.lineTo(0, i * 11 + 6);
        g.fill();
      }
    });
    add(new THREE.CylinderGeometry(0.042, 0.042, h, 10), L(0xffffff, { map: t }), x, y + h / 2, z);
    add(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 4), L(0x2a2018), x, y + h + 0.02, z);
    const fl = new THREE.Group();
    fl.position.set(x, y + h + 0.1, z);
    room.add(fl);
    const o = add(new THREE.SphereGeometry(0.045, 8, 8), glow(0xffa62e), 0, 0, 0, 0, fl);
    o.scale.set(1, 1.9, 1);
    const i = add(new THREE.SphereGeometry(0.024, 8, 6), glow(0xfff3b8), 0, -0.025, -0.03, 0, fl);
    i.scale.set(1, 1.7, 1);
    const halo = new THREE.Sprite(haloM);
    halo.scale.setScalar(0.5);
    fl.add(halo);
    flames.push(fl);
  };
  [-0.62, -0.31, 0, 0.31, 0.62].forEach((x, k) => candle(x, 0.36 - Math.abs(x) * 0.16, [0, 1, 3, 2, 0][k]));
  roomTicks.push({ room, tick: (_d, t) => flames.forEach((f, i) => f.scale.set(1 + Math.sin(t * 17 + i) * 0.05, 1 + Math.sin(t * 11 + i * 2.3) * 0.12, 1)) });

  // ---- piping: dollops round the tiers' edges, along the foot of the wall and round the door
  const spots: Array<[number, number, number, number, number, 'up' | 'out' | 'in']> = []; // x, y, z, size, color
  for (let x = -1.65; x <= 1.66; x += 0.22) spots.push([x, TIER - 0.03, ZR - 0.03, 0.95, 4, 'up']);
  for (let k = 0; k <= 14; k++) {
    const a = (k / 14) * Math.PI;
    spots.push([Math.cos(a) * R2, TIER + H2 - 0.02, ZR - Math.sin(a) * D2, 0.62, [0, 3][k % 2], 'up']);
  }
  for (let y = 0.1; y < openH; y += 0.2) [-1, 1].forEach((sd) => spots.push([sd * (openW / 2 + 0.09), y, ZR, 0.7, 0, 'out'], [sd * (openW / 2 + 0.1), y, ZI, 0.85, 4, 'in']));
  for (let x = -openW / 2 - 0.1; x <= openW / 2 + 0.11; x += (openW + 0.2) / 9) spots.push([x, openH + 0.1, ZI, 0.85, 4, 'in'], [x, openH + 0.09, ZR, 0.7, 0, 'out']);
  for (let x = openW / 2 + 0.32; x < wHalf - 0.1; x += 0.25) [-1, 1].forEach((sd) => spots.push([sd * x, 0, ZI + 0.03, 1.1, 4, 'up']));
  for (let x = -wHalf + 0.15; x < wHalf - 0.1; x += 0.26) spots.push([x, WEDGE_H - 0.42, ZI - 0.02, 1.15, Math.round(x / 0.26) % 2 ? 0 : 3, 'in']);
  const geo = KISS();
  const o3 = new THREE.Object3D();
  [...PARTY_HEX, 0xfffaf0].forEach((hex, c) => {
    const mine = spots.filter((s) => s[4] === c);
    if (!mine.length) return;
    const m = new THREE.InstancedMesh(geo, L(hex), mine.length);
    mine.forEach(([x, y, z, s, , dir], i) => {
      o3.position.set(x, y, z);
      o3.rotation.set(dir === 'up' ? 0 : dir === 'in' ? Math.PI / 2 : -Math.PI / 2, 0, 0);
      o3.scale.setScalar(s);
      o3.updateMatrix();
      m.setMatrixAt(i, o3.matrix);
    });
    m.frustumCulled = false;
    room.add(m);
  });
}
