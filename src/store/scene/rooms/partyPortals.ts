import * as THREE from 'three';
import { seeded } from '../campArt';
import { PARTY_HEX } from '../partyArt';
import { glowTex } from './partyCake';
import { GIFT_RIBBON, giftGeo, type GiftKind, giftPapers } from './partyGifts';
import type { RoomKit } from './kit';

/**
 * The party room's little portal door to the campground's stump (Sam, 2026-12-22): the bottom present of a heap, its
 * paper torn open. (The other one, to the garage sale, is the blanket fort: partyFort.ts.) It hangs on its door's face:
 * u along the wall, z out into the room. It returns where the static is and how far out it stands.
 */
type Kit = Pick<RoomKit, 'L' | 'add' | 'box'>;
type Spot = { back: number; front: number };

/** The static's cold light on whatever it's shining out of. */
const cold = (face: THREE.Object3D, y: number, z: number, s: number) => {
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0x8fa8ff, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0.6 }));
  m.position.set(0, y, z);
  m.scale.setScalar(s);
  face.add(m);
};

/** Paper by the meter for a face `w` x `h` whose UVs run 0 to 1 (or, left out, are in meters already). */
const paperOn = (L: RoomKit['L'], map: THREE.Texture, w = 1, h = 1) => {
  const t = map.clone();
  t.repeat.set(w / 0.5, h / 0.5);
  return L(0xffffff, { map: t, side: THREE.DoubleSide });
};

export function buildPresentPortal({ L, add, box }: Kit, face: THREE.Object3D, stat: THREE.Material): Spot {
  const W = 1.16;
  const H = 0.86;
  const D = 0.86;
  const BACK = 0.7;
  const r = seeded(19);
  const papers = giftPapers();
  const PAPER = 1; // dots
  const paper = (w?: number, h?: number) => paperOn(L, papers[PAPER], w, h);
  const red = L(PARTY_HEX[0], { side: THREE.DoubleSide });
  const kraft = L(0xb98f58, { side: THREE.DoubleSide });
  // the big one: sides and top in paper, its front a sheet with a ragged tear in it, card showing round the tear
  const side = paper(D, H);
  [-1, 1].forEach((s) => box(0.02, H, D, side, s * (W / 2), H / 2, D / 2, 0, face));
  box(W, 0.02, D, paper(W, D), 0, H, D / 2, 0, face);
  // (long rips and short ones between, and one that runs right up to the lid: hands did this, not scissors)
  const tear = (rx: number, ry: number, jag: number, seed: number) => {
    const q = seeded(seed);
    const n = 34;
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const rip = jag > 0.2 && (i === 5 || i === 13) ? 0.3 : 0;
      const k = 1 + (q() - 0.5) * jag * (i % 2 ? 1.25 : 0.5) + rip;
      return new THREE.Vector2(Math.cos(a) * rx * k, Math.max(0.03, 0.36 + Math.sin(a) * ry * k));
    });
  };
  const sheet = (hole: THREE.Vector2[], m: THREE.Material, z: number) => {
    const sh = new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(W / 2, H), new THREE.Vector2(-W / 2, H)]);
    sh.holes.push(new THREE.Path(hole));
    add(new THREE.ShapeGeometry(sh), m, 0, 0, z, 0, face);
  };
  const paperHole = tear(0.42, 0.37, 0.42, 4).map((p) => new THREE.Vector2(p.x, Math.min(p.y, H - 0.03)));
  sheet(paperHole, paper(), D);
  sheet(tear(0.335, 0.3, 0.1, 9), kraft, D - 0.02);
  // the box's inside: card, then the static at the back of it
  const inner = L(0x8a6638, { side: THREE.BackSide });
  add(new THREE.BoxGeometry(W - 0.1, H - 0.06, D - BACK - 0.02), inner, 0, H / 2, (D + BACK) / 2 - 0.01, 0, face);
  add(new THREE.PlaneGeometry(W - 0.14, H - 0.1), stat, 0, H / 2, BACK + 0.02, 0, face);
  // strips of paper curling back off the tear
  for (let i = 0; i < paperHole.length; i += 2) {
    const p = paperHole[i];
    if (p.y < 0.1) continue;
    const a = Math.atan2(p.y - 0.36, p.x);
    const g = new THREE.Group();
    g.position.set(p.x, p.y, D + 0.004);
    g.rotation.z = a;
    face.add(g);
    const l = 0.1 + r() * 0.2;
    const w = 0.08 + r() * 0.08;
    const curl = new THREE.BufferGeometry();
    const pos: number[] = [];
    const at = (k: number): [number, number, number] => [l * Math.sin(k * 1.9) * 0.55, l * 0.5 * (1 - Math.cos(k * 2.3)), w * (1 - k * 0.75)];
    for (let k = 0; k < 5; k++) {
      const [x0, z0, w0] = at(k / 5);
      const [x1, z1, w1] = at((k + 1) / 5);
      pos.push(x0, -w0 / 2, z0, x1, -w1 / 2, z1, x0, w0 / 2, z0, x1, -w1 / 2, z1, x1, w1 / 2, z1, x0, w0 / 2, z0);
    }
    curl.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    curl.computeVertexNormals();
    add(curl, L(0xf4ecd8, { side: THREE.DoubleSide }), 0, 0, 0, 0, g);
  }
  // scraps on the floor in front
  for (let i = 0; i < 9; i++) {
    const m = add(new THREE.PlaneGeometry(0.04 + r() * 0.06, 0.03 + r() * 0.04), i % 3 ? paper(0.3, 0.2) : L(0xf4ecd8, { side: THREE.DoubleSide }), (r() - 0.5) * 1.1, 0.012 + i * 0.001, D + 0.1 + r() * 0.35, 0, face);
    m.rotation.set(-Math.PI / 2 + (r() - 0.5) * 0.25, 0, r() * 6);
  }
  // its ribbon, burst by the tear: the ends hang loose each side, whole over the top
  box(0.12, 0.012, D + 0.02, red, 0, H + 0.014, D / 2, 0, face);
  box(W + 0.02, 0.012, 0.12, red, 0, H + 0.014, D / 2, 0, face);
  [-1, 1].forEach((s) => box(0.012, H, 0.12, red, s * (W / 2 + 0.012), H / 2, D / 2, 0, face));
  box(0.12, 0.1, 0.012, red, 0, H - 0.04, D + 0.01, 0, face);
  // three more on top of it
  const trimM = L(0xffffff, { vertexColors: true, side: THREE.DoubleSide });
  const more = (kind: GiftKind, w: number, h: number, d: number, y: number, x: number, z: number, ry: number, k: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    face.add(g);
    const gift = giftGeo(kind, w, h, d, GIFT_RIBBON[k], () => 0);
    add(gift.paper, L(0xffffff, { map: papers[k], side: THREE.DoubleSide }), 0, 0, 0, 0, g);
    add(gift.trim, trimM, 0, 0, 0, 0, g);
  };
  more('hatbox', 0.66, 0.42, 0.66, H + 0.02, -0.16, 0.4, 0.14, 0);
  more('bag', 0.3, 0.36, 0.34, H + 0.02, 0.4, 0.5, -0.4, 5);
  more('box', 0.4, 0.34, 0.38, H + 0.44, -0.14, 0.4, -0.25, 3);
  cold(face, 0.36, D - 0.1, 1.5);
  // the static's light spills out over the floor, so it catches your eye across the room
  const spill = add(new THREE.PlaneGeometry(1.5, 1.2), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0x9ab4ff, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0.55 }), 0, 0.03, D + 0.45, 0, face);
  spill.rotation.x = -Math.PI / 2;
  return { back: BACK, front: D };
}
