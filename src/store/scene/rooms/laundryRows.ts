import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { StoreItem } from '../../data/inventory';
import { sfx } from '../../engine/sfx';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { glassTex, loadTex } from '../laundryArt';
import { boxP, canP, part } from './garageClutter';
import type { Spot } from './laundryWashers';
import { glowTex } from './partyCake';
import type { RoomKit } from './kit';

/**
 * The two rows down the middle of the laundromat (Sam, 2026-12-22: it felt sparse with machines only on the walls).
 * One side of the aisle washes and the other dries. The washers are laundryWashers.ts's, sorted by how long you gave
 * a game; the dryers here hold one genre each, and hand you something warm at random.
 */
const PITCH = 0.74;
const WASH = { x: 3.1, z0: 17.7, n: 5 };
const DRY = { x: -3.1, z0: 17.6, n: 4, pitch: 0.95 };

/** Where the washers' row stands: back to back, five a side. */
export const rowWashers = (): Spot[] =>
  [-1, 1].flatMap((s) => Array.from({ length: WASH.n }, (_, k) => ({ x: WASH.x + s * 0.38, z: WASH.z0 + PITCH * (k + 0.5), ry: (s * Math.PI) / 2 })));

/** Lit lettering: one or more lines filling a sign `w` x `h` meters. */
export const litSign = (lines: string[], w: number, h: number, bg: string, fg: string) =>
  new THREE.MeshBasicMaterial({
    map: canvasTexture(Math.round(w * 160), Math.round(h * 160), (g, cw, ch) => {
      px(g, bg, 0, 0, cw, ch);
      g.fillStyle = fg;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const row = ch / lines.length;
      lines.forEach((t, i) => {
        g.font = `bold ${Math.floor(Math.min(row * 0.76, (cw * 1.5) / Math.max(1, t.length)))}px monospace`;
        g.fillText(t, cw / 2, row * (i + 0.54));
      });
    }),
    fog: false,
  });

const [DW, DH, DD] = [0.93, 2.06, 0.86];
const [DR, FRONT] = [0.32, 0.43];
const DRUMS = [0.62, 1.58];

/** One dryer's cabinet, front to +z: two round openings that go right in, with a steel drum in each. */
function dryerGeo() {
  const face = new THREE.Shape([new THREE.Vector2(-DW / 2, 0.1), new THREE.Vector2(DW / 2, 0.1), new THREE.Vector2(DW / 2, DH), new THREE.Vector2(-DW / 2, DH)]);
  DRUMS.forEach((y) => face.holes.push(new THREE.Path().absarc(0, y, DR, 0, Math.PI * 2, true)));
  const front = new THREE.ExtrudeGeometry(face, { depth: 0.24, bevelEnabled: false, curveSegments: 14 });
  const bits = [
    part(front, 0xdedccc, 0, 0, FRONT - 0.24),
    boxP(DW, DH - 0.1, DD - 0.24, 0xd2d0c0, 0, 0.1, -0.12),
    boxP(DW - 0.04, 0.1, DD - 0.06, 0x23292c, 0, 0, 0),
    boxP(DW, 0.05, DD, 0xa8b0b0, 0, DH, 0),
    // the seam between the two, and the lint drawer at the bottom
    boxP(DW - 0.06, 0.012, 0.012, 0x8f8f84, 0, 1.09, FRONT),
    boxP(0.62, 0.012, 0.012, 0x8f8f84, 0, 0.21, FRONT),
    boxP(0.16, 0.025, 0.03, 0x6a7276, 0, 0.15, FRONT),
  ];
  DRUMS.forEach((y) => {
    // the steel round the opening, the display's frame, the coin slot and its button
    bits.push(part(new THREE.TorusGeometry(DR + 0.01, 0.022, 6, 28), 0x9aa4a6, 0, y, FRONT));
    bits.push(boxP(0.46, 0.105, 0.014, 0x23292c, -0.17, y + 0.36, FRONT + 0.004));
    bits.push(boxP(0.2, 0.105, 0.02, 0xb9c2c4, 0.29, y + 0.36, FRONT + 0.004), boxP(0.012, 0.06, 0.012, 0x14181a, 0.24, y + 0.382, FRONT + 0.012));
    bits.push(part(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 10).rotateX(Math.PI / 2), 0xc9584a, 0.33, y + 0.412, FRONT + 0.02));
  });
  return mergeGeometries(bits.map((b) => (b.index ? b.toNonIndexed() : b)))!;
}

type Drum = { at: THREE.Group; y: number; pivot: THREE.Group; load: THREE.Mesh; games: StoreItem[]; genre: string; hit: { kind: 'note'; label: string; lines: string[] }; open: number; spin: number; last?: StoreItem };

export function buildLaundryRows(kit: RoomKit) {
  const { L, add, aisleColorByGenre, block, box, dress, gameBox, group, heroToys, items, room, roomTicks, toWorld, you } = kit;
  const vc = L(0xffffff, { vertexColors: true });
  const steel = L(0xb9c2c4);
  const dark = L(0x23292c);
  const halo = glowTex();
  const glow = (hex: number, opacity: number) => ({ map: halo, color: hex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity });

  // ---- what each row's for, hung over its near end
  [
    { x: WASH.x, z: WASH.z0 + 0.2, text: 'WASH' },
    { x: DRY.x, z: DRY.z0 + 0.2, text: 'DRY' },
  ].forEach(({ x, z, text }) => {
    [-0.4, 0.4].forEach((u) => box(0.012, 1.75, 0.012, dark, x + u, 4.12, z));
    box(1.0, 0.42, 0.06, dark, x, 3.05, z);
    const m = litSign([text], 0.94, 0.36, '#11211f', '#7affd8');
    [-1, 1].forEach((s) => add(new THREE.PlaneGeometry(0.94, 0.36), m, x, 3.05, z + s * 0.033, s > 0 ? 0 : Math.PI));
  });

  // ---- the washers' row: a wall of pipes between their backs, with a shelf of what people left on it
  {
    const len = PITCH * WASH.n;
    const z = WASH.z0 + len / 2;
    const r = seeded(4);
    const JUG = [0xc9584a, 0x4a86a8, 0xe9e4d6, 0xd9b44a];
    const bits = [
      boxP(0.13, 1.03, len + 0.04, 0xd2d0c0, 0, 0, 0),
      boxP(0.42, 0.03, len + 0.08, 0xb9c2c4, 0, 1.03, 0),
      boxP(0.015, 0.05, len + 0.08, 0xd8dde0, -0.205, 1.06, 0),
      boxP(0.015, 0.05, len + 0.08, 0xd8dde0, 0.205, 1.06, 0),
    ];
    // hot and cold to every machine
    for (let k = 0; k < WASH.n; k++)
      [-1, 1].forEach((s) => [0xb4574e, 0x4a86a8].forEach((hex, j) => bits.push(canP(0.018, 0.2, hex, s * 0.09, 0.84, (k + 0.5) * PITCH - len / 2 + (j - 0.5) * 0.14, 6))));
    for (let q = -len / 2 + 0.2; q < len / 2 - 0.15; q += 0.22 + r() * 0.45) {
      const hex = JUG[Math.floor(r() * 4)];
      const k = r();
      const y = 1.06;
      if (k < 0.42) bits.push(boxP(0.13, 0.2, 0.16, hex, 0, y, q, r() * 0.7), canP(0.035, 0.05, 0x2f3a40, 0, y + 0.2, q), boxP(0.135, 0.09, 0.1, 0xf2f2ee, 0, y + 0.05, q));
      else if (k < 0.74) bits.push(boxP(0.09, 0.25, 0.18, hex, 0, y, q, (r() - 0.5) * 0.4), boxP(0.094, 0.08, 0.14, 0xf2f2ee, 0, y + 0.1, q));
      else [0, 1, 2].forEach((i) => bits.push(boxP(0.26, 0.045, 0.3, [0xe9e4d6, 0x86a9c4, 0xe9e4d6][i], 0, y + i * 0.045, q, (r() - 0.5) * 0.2)));
    }
    add(mergeGeometries(bits)!, vc, WASH.x, 0, z);
    block(WASH.x, z, 0.72, len / 2 + 0.02);
  }
  // a folding table across its near end, with a load half done
  kit.prop('counter-1', 'folding counter', () => {
    const [x, z] = [WASH.x + 0.12, WASH.z0 - 0.42];
    dress('foldingtable', room, [1.5, 0.76, 0.7], [x, 0, z], 0, [box(1.5, 0.05, 0.7, steel, x, 0.74, z)]);
    dress('laundrybasket', room, [0.4, 0.42, 0.38], [x + 0.36, 0.76, z], 0.4, [], { uniform: true });
    [0x86a9c4, 0xe9e4d6, 0xc9584a].forEach((c, k) => box(0.34, 0.06, 0.26, L(c), x - 0.3, 0.79 + k * 0.06, z, k * 0.2));
    block(x, z, 0.76, 0.37);
  });

  // ---- the dryers, back to back, sharing one big duct that goes up at the near end (clear of the neon)
  const len = DRY.pitch * DRY.n;
  const mid = DRY.z0 + len / 2;
  block(DRY.x, mid, DD + 0.02, len / 2 + 0.02);
  {
    const duct = [part(new THREE.CylinderGeometry(0.15, 0.15, len - 0.3, 14).rotateX(Math.PI / 2), 0xaab4b6, 0, DH + 0.24, 0), canP(0.17, 5 - DH - 0.2, 0xaab4b6, 0, DH + 0.2, 0.5 - len / 2, 14)];
    for (let k = 0; k < 7; k++) duct.push(part(new THREE.TorusGeometry(0.155, 0.012, 5, 16), 0x7f8a8c, 0, DH + 0.24, -len / 2 + 0.35 + k * 0.45));
    for (let k = 0; k < 4; k++) duct.push(part(new THREE.TorusGeometry(0.175, 0.012, 5, 16).rotateX(Math.PI / 2), 0x7f8a8c, 0, DH + 0.7 + k * 0.6, 0.5 - len / 2));
    add(mergeGeometries(duct)!, vc, DRY.x, 0, mid);
  }

  // a genre to a drum, the biggest toward the aisle; what doesn't fit goes in the last together
  const byGenre = new Map<string, StoreItem[]>();
  items.forEach((it) => {
    const g = it.genre?.trim() || 'Everything else';
    byGenre.set(g, [...(byGenre.get(g) ?? []), it]);
  });
  const total = DRY.n * 4;
  const loads = [...byGenre].sort((a, b) => b[1].length - a[1].length);
  if (loads.length > total) loads.push(['Everything else', loads.splice(total - 1).flatMap(([, g]) => g)]);
  // fewer genres than drums: the biggest loads are split, so no dryer's left out while there are games to go round
  while (loads.length && loads.length < total) {
    const big = loads.reduce((a, b) => (b[1].length > a[1].length ? b : a));
    if (big[1].length < 2) break;
    loads.push([big[0], big[1].splice(Math.ceil(big[1].length / 2))]);
  }

  const geo = dryerGeo();
  const doorGeo = mergeGeometries([
    part(new THREE.TorusGeometry(DR - 0.035, 0.04, 8, 28), 0xe0e4e4, DR, 0, 0.03),
    boxP(0.05, 0.17, 0.05, 0x2f3a40, DR * 2 - 0.04, -0.085, 0.06),
    boxP(0.05, 0.12, 0.04, 0x8a9698, 0, -0.06, 0.02),
  ])!;
  const liner = new THREE.MeshLambertMaterial({ color: 0x9a8f80, side: THREE.BackSide });
  const linerGeo = new THREE.CylinderGeometry(DR - 0.004, DR - 0.004, 0.23, 24, 1, true).rotateX(Math.PI / 2);
  const glassM = new THREE.MeshBasicMaterial({ map: glassTex(), transparent: true, depthWrite: false, fog: false });
  const glassGeo = new THREE.CircleGeometry(DR - 0.03, 24);
  const loadGeo = new THREE.CircleGeometry(DR - 0.01, 24);
  const hitGeo = new THREE.BoxGeometry(0.84, 0.86, 0.2);
  const hitM = new THREE.MeshBasicMaterial({ visible: false });
  const blank = litSign(['--'], 0.42, 0.075, '#160c06', '#ffb060');
  const drums: Drum[] = [];
  let slot = 0;
  [1, -1].forEach((s) =>
    Array.from({ length: DRY.n }, (_, k) => {
      const g = group(DRY.x + s * (DD / 2 + 0.005), 0, DRY.z0 + DRY.pitch * (k + 0.5), (s * Math.PI) / 2);
      add(geo, vc, 0, 0, 0, 0, g);
      const warm = new THREE.Sprite(new THREE.SpriteMaterial(glow(0xffa050, 0.26)));
      warm.position.set(0, 1.1, 0.62);
      warm.scale.set(1.5, 2.3, 1);
      g.add(warm);
      // (the top one first: it's at eye level)
      [1, 0].forEach((j) => {
        const y = DRUMS[j];
        const [genre, games] = loads[slot] ?? ['', []];
        const hex = '#' + new THREE.Color(aisleColorByGenre.get(genre) ?? 0xd8b088).lerp(new THREE.Color(0xffe0b0), 0.45).getHexString();
        const load = add(loadGeo, new THREE.MeshBasicMaterial({ map: loadTex(slot * 5 + 2, [hex, '#fff0d0', '#e8895a', hex]), color: games.length ? 0xffd9a8 : 0x8a6a50, fog: false }), 0, y, FRONT - 0.05, 0, g);
        add(linerGeo, liner, 0, y, FRONT - 0.12, 0, g);
        const pivot = new THREE.Group();
        pivot.position.set(-DR, y, FRONT);
        g.add(pivot);
        add(doorGeo, vc, 0, 0, 0, 0, pivot);
        add(glassGeo, glassM, DR, 0, 0.035, 0, pivot);
        add(new THREE.PlaneGeometry(0.42, 0.075), genre ? litSign([genre.toUpperCase()], 0.42, 0.075, '#160c06', '#ffb060') : blank, -0.17, y + 0.4125, FRONT + 0.013, 0, g);
        const hit = { kind: 'note' as const, label: '', lines: [] as string[] };
        const d: Drum = { at: g, y, pivot, load, games, genre, hit, open: 0, spin: 1 };
        heroToys.push({ obj: add(hitGeo, hitM, 0, y + 0.05, FRONT, 0, g), hit, act: () => pull(d) });
        drums.push(d);
        slot++;
      });
    }),
  );
  // their glow on the floor either side
  [-1.65, -4.55].forEach((x) => {
    const m = add(new THREE.PlaneGeometry(2.6, len + 1.6), new THREE.MeshBasicMaterial(glow(0xffa050, 0.3)), x, 0.022, mid);
    m.rotation.x = -Math.PI / 2;
  });

  // ---- a click: it spins up, stops, and the door swings open on something warm
  const gameHit: { kind: 'item'; item: StoreItem } = { kind: 'item', item: items[0] };
  const gameAt = new THREE.Group();
  room.add(gameAt);
  let now: { d: Drum; t: number; out: boolean } | null = null;
  heroToys.push({ obj: gameAt, hit: gameHit, active: () => !!now?.out });
  const name = (d: Drum) => {
    const n = d.games.length;
    d.hit.label = !n ? 'Empty, and still warm' : now?.d === d ? (n > 1 ? 'Another warm one' : 'Shut the dryer') : `${d.genre}, ${n} ${n === 1 ? 'game' : 'games'}. Take a warm one`;
  };
  drums.forEach(name);
  const shut = () => {
    const was = now?.d;
    now = null;
    gameAt.clear();
    if (was) name(was);
  };
  const pull = (d: Drum) => {
    const again = now?.d === d;
    shut();
    if (!d.games.length || (again && d.games.length === 1)) return sfx.clunk();
    now = { d, t: 0, out: false };
    name(d);
    sfx.whirr();
  };
  const p = new THREE.Vector3();
  roomTicks.push({
    room,
    tick: (dt, t) => {
      const s = Math.min(dt, 0.1);
      drums.forEach((d, i) => {
        const mine = now?.d === d;
        const want = !d.games.length ? 0 : mine ? (now!.out ? 0 : 7) : 1 + (i % 3) * 0.3;
        d.spin += (want - d.spin) * Math.min(1, s * 5);
        d.load.rotation.z -= d.spin * s;
        d.open += ((mine && now!.out ? 1 : 0) - d.open) * Math.min(1, s * 7);
        d.pivot.rotation.y = -d.open * 1.9;
      });
      if (!now) return;
      const { d } = now;
      now.t += s;
      if (!now.out && now.t > 0.9) {
        const rest = d.games.filter((g) => g !== d.last);
        const item = (rest.length ? rest : d.games)[Math.floor(Math.random() * Math.max(1, rest.length))];
        d.last = item;
        gameHit.item = item;
        gameBox(item, 0, 0, 0, 0, 1.7, gameAt);
        now.out = true;
        sfx.ding();
      }
      if (now.out) {
        const e = 1 - Math.pow(1 - Math.min(1, (now.t - 0.9) / 0.5), 3);
        p.set(0, d.y - 0.2 + (d.y > 1 ? 0 : 0.3) * e + Math.sin(t * 1.8) * 0.012, 0.32 + e * 0.42);
        gameAt.position.copy(p).applyMatrix4(d.at.matrix);
        gameAt.rotation.y = d.at.rotation.y + Math.sin(t * 0.9) * 0.16;
        gameAt.scale.setScalar(0.25 + 0.75 * e);
      }
      const [wx, wz] = toWorld(d.at.position.x, d.at.position.z);
      const [yx, yz] = you();
      if (Math.hypot(wx - yx, wz - yz) > 6.5) shut();
    },
  });
}
