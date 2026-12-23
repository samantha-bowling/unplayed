import * as THREE from 'three';
import type { StoreItem } from '../../data/inventory';
import { sfx } from '../../engine/sfx';
import { pedestalPick } from '../../lib/backlogRooms';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { laundryOutfit } from './bobGear';
import type { RoomKit } from './kit';
import { buildLaundryCart } from './laundryCart';
import { WASH, mockLaundry } from './laundryMock';

/** The laundromat (Tried it once): built into its wedge by backlog.ts's buildWhyRoom. */
export function buildLaundromat(kit: RoomKit) {
  const { APOTHEM_OUT, L, SHOP_Z, WEDGE_H, add, aisleColorByGenre, alongWall, beats, block, box, boxGeo, coverTint, def, dress, f, fc, flapBoard, gameBox, getCoverMat, group, halfAt, heroToys, inward, items, mood, pedGate, planeGeo, purposeRows, real, ri, rnd, room, roomTicks, tmpO, toWorld } = kit;
  // LAUNDROMAT: washers down both walls, and THE SPIN CYCLE (Sam: big, obnoxious, Rube Goldberg).
  // A washer three stories tall at the back, and a dry-cleaner's garment conveyor that never ends:
  // it climbs out of the drum, crosses the room overhead, dives into the bays and back up, loops
  // the back corners and feeds the drum again. Every game in the room hangs on it in a garment bag.
  const white = L(0xf2f2ee);
  const gray = L(0x8a9094);
  const clothes = [0x5aa0d8, 0xd8604a, 0xe8c84a, 0x6ab87a, 0xb07ad8, 0xe89ab8];
  // the wall machines: a washer-dryer stack every third spot, washers between, all mid-cycle
  let wk = 0;
  const doors: Array<[THREE.Object3D, boolean]> = [];
  [-1, 1].forEach((sd) => {
    alongWall(sd, SHOP_Z + 1.3, 26.4, 0.74, 0.36).forEach(([x, z]) => {
      const g = group(x, 0, z, inward(sd));
      const stack = wk++ % 3 === 1;
      const h = stack ? 1.66 : 0.82;
      const stand = [box(0.68, h, 0.62, white, 0, h / 2, 0, 0, g), box(0.66, 0.1, 0.04, gray, 0, h - 0.06, 0.32, 0, g)];
      dress(stack ? 'washerdryer' : 'commercialwasher', g, [0.68, h, 0.62], [0, 0, 0], 0, stand);
      block(x, z, 0.36, 0.34, inward(sd));
      doors.push([g, stack]);
    });
  });
  // two folding counters with baskets of wash, clear of the conveyor's dives
  [
    [-2.6, 18.0],
    [2.6, 18.0],
  ].forEach(([x, z], i) => {
    kit.propStart(`counter-${i + 1}`, `folding counter ${i + 1}`);
    const stand = [box(1.4, 0.04, 0.7, L(0xdcd8cc), x, 0.76, z), ...[-0.6, 0.6].map((dx) => box(0.04, 0.76, 0.6, L(0x9a9ea2), x + dx, 0.38, z))];
    dress('foldingtable', room, [1.5, 0.76, 0.7], [x, 0, z], 0, stand);
    block(x, z, 0.76, 0.37);
    const basket = box(0.5, 0.26, 0.36, L(0x5aa0d8), x - 0.3, 0.92, z);
    dress('laundrybasket', room, [0.4, 0.42, 0.38], [x - 0.3, 0.76, z], 0.4, [basket], { uniform: true });
    // a folded pile beside it
    [0x5aa0d8, 0xe89ab8, 0xe8c84a].forEach((c, k) => box(0.34, 0.06, 0.26, L(c), x + 0.4, 0.79 + k * 0.06, z + 0.05, k * 0.2));
    kit.propEnd();
  });
  // laundry carts left wherever, Sam's model
  ([
    [2.3, 22.1, 0.5],
    [-5.0, 21.4, -0.3],
    [5.0, 20.7, 1.9],
  ] as Array<[number, number, number]>).forEach(([x, z, ry], i) => {
    kit.propStart(`cart-${i + 1}`, `laundry cart ${i + 1}`);
    const stand = box(0.86, 0.85, 0.68, L(0x9aa0a8), x, 0.42, z, ry);
    dress('laundrycart', room, [0.86, 0.85, 0.68], [x, 0, z], ry, [stand], { uniform: true });
    block(x, z, 0.45, 0.36, ry);
    // somebody's wash, still in it
    [0x6ab87a, 0xd8604a].forEach((c, k) => box(0.3, 0.1, 0.24, L(c), x + (k - 0.5) * 0.2, 0.82, z, ry + k));
    kit.propEnd();
  });
  // a row of plastic chairs facing the big machine, for the wait
  kit.propStart('chairs', 'row of chairs');
  [-1.95, -2.6, -3.25, -3.9].forEach((x, k) => {
    const stand = box(0.46, 0.85, 0.5, L([0xe8604a, 0xe8c84a, 0x5aa0d8, 0x6ab87a][k]), x, 0.42, 14.0);
    dress('chair', room, [0.48, 0.85, 0.6], [x, 0, 14.0], 0, [stand], { uniform: true, tint: [0xff9a8a, 0xffe08a, 0x9ac8ff, 0xa8e8b0][k] });
  });
  block(-2.92, 14.0, 1.32, 0.32);
  kit.propEnd();
  // a spill by the big machine: the sign and the mop
  kit.propStart('spill', 'wet floor sign, mop and puddle');
  dress('wetfloor', room, [0.34, 0.62, 0.28], [-2.4, 0, 22.5], 0.5, [], { uniform: true });
  dress('mop', room, [0.62, 1.25, 0.64], [-3.1, 0, 23.1], -0.4, [], { uniform: true });
  block(-2.75, 22.8, 0.75, 0.5);
  {
    const puddle = add(new THREE.CircleGeometry(0.7, 20), new THREE.MeshLambertMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.45, depthWrite: false }), -2.0, 0.008, 22.1);
    puddle.rotation.x = -Math.PI / 2;
    puddle.scale.set(1.3, 0.8, 1);
  }
  kit.propEnd();
  // LOST SOCKS: a bin of odd ones, spilling over (no sign: it's obvious)
  kit.propStart('lost-socks', 'lost socks bin');
  {
    const stand = box(0.48, 0.75, 0.4, L(0x8a9aa8), 4.0, 0.37, 13.9);
    dress('smalltrashcan', room, [0.48, 0.75, 0.4], [4.0, 0, 13.9], 0, [stand], { uniform: true, tint: 0x9ad0ff });
    for (let k = 0; k < 9; k++) {
      const sk = box(0.09, 0.05, 0.24, L(clothes[k % clothes.length]), 4.0 + (rnd() - 0.5) * 0.36, 0.77 + rnd() * 0.08, 13.9 + (rnd() - 0.5) * 0.28, rnd() * 6);
      sk.rotation.x = (rnd() - 0.5) * 0.8;
    }
    [0, 1, 2].forEach((k) => box(0.09, 0.04, 0.24, L(clothes[(k + 3) % clothes.length]), 3.3 + k * 0.25, 0.02, 14.15 + (k % 2) * 0.15, k * 1.3));
    block(4.0, 13.9, 0.3, 0.26);
  }
  kit.propEnd();

  // ---- the drum: Sam's washer, 4.6 m tall, at the back
  const MZ = 24.4;
  // Sam's washer at its own proportions (measured: 0.592 x 0.763 x 0.422), 4.6 m tall
  const MH = 4.6;
  const MW = (MH * 0.592) / 0.763;
  const MD = (MH * 0.422) / 0.763;
  const megaStand = box(MW, MH, MD, white, 0, MH / 2, MZ);
  // its front, porthole and all, faces you as you come in
  dress('commercialwasher', room, [MW, MH, MD], [0, 0, MZ], Math.PI, [megaStand], { uniform: true });
  const FZ = MZ - MD / 2;
  block(0, MZ, MW / 2 + 0.05, MD / 2 + 0.05);
  // the porthole, from the model's own door ring (center at 0.477 of its height, about 1.2 m across here);
  // the door recess goes a meter back, so the tumble sits inside it, behind glass at the ring
  // (Sam: the glass and the wash sat low in the ring; up 15 cm to center them)
  const portY = MH * 0.51;
  const portX = 0;
  const portR = 0.95;
  const drum = new THREE.Group();
  drum.position.set(portX, portY, FZ + 0.4);
  room.add(drum);
  add(new THREE.CircleGeometry(portR * 1.15, 40), L(0x1c2428), portX, portY, FZ + 0.75, Math.PI);
  add(new THREE.CircleGeometry(portR, 40), new THREE.MeshLambertMaterial({ color: 0xbfe0f0, transparent: true, opacity: 0.22, depthWrite: false }), portX, portY, FZ + 0.03, Math.PI);

  // ---- an LED ticker round the room's walls: the room's own numbers, scrolling (Sam: instead of text on the machine)
  const byMin = [...items].sort((a, b) => b.playtimeMinutes - a.playtimeMinutes);
  const byYear = items.filter((it) => it.releaseDate).sort((a, b) => (a.releaseDate! < b.releaseDate! ? -1 : 1));
  const short = (t: string) => (t.length > 26 ? t.slice(0, 25) + '.' : t).toUpperCase();
  const avg = items.length ? Math.round(items.reduce((t, it) => t + Math.max(1, Math.min(29, it.playtimeMinutes)), 0) / items.length) : 0;
  const ticker = [
    // what the room is (Sam: say it somewhere; the room's own display says it first)
    'TRIED IT ONCE: PLAYED UNDER 30 MIN, NEVER WENT BACK',
    `${items.length} ${items.length === 1 ? 'LOAD' : 'LOADS'} IN THE WASH`,
    `AVERAGE CYCLE ${avg} OF 30 MIN`,
    ...(byMin.length ? [`LONGEST CYCLE: ${short(byMin[0].title)} ${byMin[0].playtimeMinutes} MIN`, `SHORTEST: ${short(byMin[byMin.length - 1].title)} ${byMin[byMin.length - 1].playtimeMinutes} MIN`] : []),
    ...(byYear.length ? [`OLDEST LOAD: ${short(byYear[0].title)} (${byYear[0].releaseDate!.slice(0, 4)})`] : []),
    'PLEASE REMOVE YOUR GAMES PROMPTLY',
    'NOT RESPONSIBLE FOR LOST SAVES',
  ].join('   *   ') + '   *   ';
  const TH = 32;
  const tickCanvas = document.createElement('canvas');
  const tg = tickCanvas.getContext('2d')!;
  tg.font = 'bold 22px monospace';
  tickCanvas.width = Math.min(4096, Math.ceil(tg.measureText(ticker).width) + 8);
  tickCanvas.height = TH;
  tg.fillStyle = '#08090a';
  tg.fillRect(0, 0, tickCanvas.width, TH);
  tg.font = 'bold 22px monospace';
  tg.fillStyle = '#ff9a3c';
  tg.textBaseline = 'middle';
  tg.fillText(ticker, 4, TH / 2 + 1);
  // the dot-matrix grid over it
  tg.fillStyle = 'rgba(0,0,0,0.45)';
  for (let x = 0; x < tickCanvas.width; x += 3) tg.fillRect(x, 0, 1, TH);
  for (let y = 0; y < TH; y += 3) tg.fillRect(0, y, tickCanvas.width, 1);
  const STRIP_H = 0.32;
  const mPerTile = (tickCanvas.width / TH) * STRIP_H;
  const strips: THREE.Texture[] = [];
  const strip = (len: number, x: number, z: number, ry: number) => {
    if (WASH) return;
    const tex = new THREE.CanvasTexture(tickCanvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.magFilter = THREE.NearestFilter;
    tex.repeat.set(len / mPerTile, 1);
    strips.push(tex);
    add(planeGeo(len, STRIP_H), new THREE.MeshBasicMaterial({ map: tex, fog: false }), x, 3.6, z, ry);
    box(len + 0.06, STRIP_H + 0.06, 0.03, L(0x2a2d30), x - Math.sin(ry) * 0.02, 3.6, z - Math.cos(ry) * 0.02, ry);
  };
  [-1, 1].forEach((sd) => {
    const a = sd * (Math.PI / 8);
    const r0 = (SHOP_Z + 0.4) / Math.cos(Math.PI / 8);
    const r1 = APOTHEM_OUT / Math.cos(Math.PI / 8) - 0.4;
    const rm = (r0 + r1) / 2;
    strip(r1 - r0, Math.sin(a) * rm - Math.cos(a) * sd * 0.05, Math.cos(a) * rm + Math.sin(a) * sd * 0.05, a - sd * (Math.PI / 2));
  });
  strip(2 * halfAt(APOTHEM_OUT) - 0.8, 0, APOTHEM_OUT - 0.05, Math.PI);
  roomTicks.push({ room, tick: (_dt, t) => strips.forEach((tx) => (tx.offset.x = (t * 0.5) / mPerTile)) });

  // ---- the conveyor: a closed loop of rail, overhead except where it dives into the side bays
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const rail = new THREE.CatmullRomCurve3(
    [
      V(0, 4.25, MZ + 0.35), V(-0.5, 4.25, MZ - 0.3), V(-1.5, 4.85, MZ - 0.5), V(-2.6, 4.5, 21.3), V(-4.2, 3.2, 20.6), V(-4.5, 2.05, 19.8), V(-4.3, 2.05, 18.9),
      V(-4.0, 3.6, 18.2), V(-5.6, 4.5, 16.6), V(-4.4, 4.6, 14.7), V(4.4, 4.6, 14.7), V(5.6, 4.5, 16.6), V(4.0, 3.6, 18.2),
      V(4.3, 2.05, 18.9), V(4.5, 2.05, 19.8), V(4.2, 3.2, 20.6), V(5.6, 3.0, 22.8), V(6.2, 2.1, 24.2), V(5.4, 2.05, 25.8),
      V(3.4, 3.6, 26.4), V(3.0, 4.6, 23.0), V(2.4, 4.3, 19.4), V(-2.4, 3.9, 17.6), V(2.2, 3.9, 16.2), V(-1.0, 4.6, 15.4),
      V(-1.6, 4.7, 18.6), V(-5.0, 4.3, 22.8), V(-6.0, 2.1, 24.0), V(-5.4, 2.05, 25.6), V(-3.4, 3.4, 26.4), V(-1.2, 4.6, 26.4), V(0, 4.85, MZ + MD / 2 + 0.4),
    ],
    true,
    'centripetal',
  );
  const railLen = rail.getLength();
  const kids = room.children.length;
  // hatches in the washer's top where the rail dives in and climbs out, rubber flaps round them
  {
    const probe = rail.getSpacedPoints(2400);
    const flapM = L(0x2a2a2e);
    for (let i = 1; i < probe.length; i++) {
      const a = probe[i - 1];
      const b = probe[i];
      if ((a.y - MH) * (b.y - MH) > 0 || Math.abs(b.x) > MW / 2 || Math.abs(b.z - MZ) > MD / 2) continue;
      const hatch = add(planeGeo(0.95, 0.95), L(0x0c0e10), b.x, MH + 0.012, b.z);
      hatch.rotation.x = -Math.PI / 2;
      [-1, 1].forEach((sd) => {
        box(0.95, 0.06, 0.08, flapM, b.x, MH + 0.03, b.z + sd * 0.5);
        box(0.08, 0.06, 0.95, flapM, b.x + sd * 0.5, MH + 0.03, b.z);
      });
    }
  }
  add(new THREE.TubeGeometry(rail, 900, 0.035, 6, true), L(0x6a7076), 0, 0, 0);
  const rodM = L(0x555a5e);
  for (let i = 0; i < Math.floor(railLen / 1.3); i++) {
    const p = rail.getPointAt(i / Math.floor(railLen / 1.3));
    const h = WEDGE_H - p.y;
    if (h > 0.12) box(0.025, h, 0.025, rodM, p.x, p.y + h / 2, p.z);
  }
  // the bags: every game, spread round the loop; empty hangers between
  const pitch = 0.45;
  const hooks = Math.max(1, Math.floor(railLen / pitch));
  const onRail = Math.min(items.length, hooks);
  const every = onRail ? hooks / onRail : Infinity;
  const hangerM = L(0x333333);
  const tagM = L(0xfff3c4);
  const fillerM = new THREE.MeshLambertMaterial({ color: fc(0xe8eef0, f), transparent: true, opacity: 0.55 });
  type Hanger = { g: THREE.Group; s: number };
  const hangers: Hanger[] = [];
  let gi = 0;
  for (let k = 0; k < hooks; k++) {
    const g = new THREE.Group();
    room.add(g);
    box(0.03, 0.16, 0.03, hangerM, 0, -0.08, 0, 0, g);
    box(0.44, 0.025, 0.025, hangerM, 0, -0.17, 0, 0, g);
    const isGame = gi < onRail && k >= Math.round(gi * every);
    if (isGame) {
      const item = items[gi++];
      const col = fc(aisleColorByGenre.get(item.genre?.trim() ?? '') ?? 0x8a8494, f);
      const bag = box(0.44, 0.95, 0.12, new THREE.MeshLambertMaterial({ color: col, transparent: true, opacity: 0.82 }), 0, -0.66, 0, 0, g);
      // a real cover behind the plastic for a sample; the paper ticket on every bag
      if (real()) [-1, 1].forEach((sd) => add(planeGeo(0.24, 0.34), getCoverMat(item, f, coverTint), 0, -0.6, sd * 0.065, sd > 0 ? 0 : Math.PI, g));
      box(0.14, 0.1, 0.13, tagM, 0.12, -0.3, 0, 0, g);
      heroToys.push({ obj: bag, hit: { kind: 'item', item } });
    } else if (k % 3 !== 2) {
      // everyone else's dry cleaning in plain plastic (not games: no color, no cover), so the rail is always busy
      box(0.42, 0.8, 0.1, fillerM, 0, -0.58, 0, 0, g);
    }
    hangers.push({ g, s: (k / hooks) * railLen });
  }
  // games that don't fit on the rail tumble in the drum
  items.slice(onRail, onRail + 40).forEach((item, i) => {
    const m = gameBox(item, (rnd() - 0.5) * portR * 1.2, (rnd() - 0.5) * portR * 1.2, (rnd() - 0.5) * 0.16, rnd() * 6, 1, drum);
    m.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
    void i;
  });
  for (let i = 0; i < 14; i++) {
    const sock = box(0.18, 0.08, 0.3, L(clothes[i % clothes.length]), (rnd() - 0.5) * portR * 1.3, (rnd() - 0.5) * portR * 1.3, (rnd() - 0.5) * 0.16, 0, drum);
    sock.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
  }
  // the rail, sampled once: moving a bag is a lookup, not a curve solve
  const SAMPLES = 1600;
  const railPts = rail.getSpacedPoints(SAMPLES);
  const at = (s: number, out: THREE.Vector3) => {
    const u = ((((s / railLen) % 1) + 1) % 1) * SAMPLES;
    const i = Math.floor(u);
    return out.copy(railPts[i]).lerp(railPts[(i + 1) % SAMPLES], u - i);
  };

  // ---- the ceiling joins in (Sam: option C): short clotheslines strung wherever the rail leaves room,
  // socks pegged along them. They barely stir between loads and swing like mad while one runs.
  const lines: Array<{ a: THREE.Vector3; b: THREE.Vector3 }> = [];
  // the split-flap board is the big washer's own display, over its door (Sam: at the back, where you look
  // as you come in; over the way in it was easy to walk under and miss)
  const railNear = rail.getSpacedPoints(900);
  const before = room.children.length;
  flapBoard(purposeRows(), [0, portY + portR + 0.68, FZ - 0.07], { width: 3.1, hang: false });
  const flaps = room.children.slice(before);
  {
    const clear = (p: THREE.Vector3) =>
      railNear.every((q) => q.distanceToSquared(p) > 0.55 * 0.55) && !(Math.abs(p.x) < MW / 2 + 0.4 && Math.abs(p.z - MZ) < MD / 2 + 0.4);
    const q = new THREE.Vector3();
    for (let tries = 0; tries < 1500 && lines.length < 14; tries++) {
      const z = 13.6 + rnd() * 12.6;
      const hw = halfAt(z) - 0.35;
      const len = 2 + rnd() * 2.6;
      const ang = rnd() * Math.PI;
      const cx = (rnd() * 2 - 1) * hw;
      const a = new THREE.Vector3(cx - (Math.cos(ang) * len) / 2, 4.88, z - (Math.sin(ang) * len) / 2);
      const b = new THREE.Vector3(cx + (Math.cos(ang) * len) / 2, 4.88, z + (Math.sin(ang) * len) / 2);
      if (Math.abs(a.x) > halfAt(a.z) - 0.3 || Math.abs(b.x) > halfAt(b.z) - 0.3 || a.z < 13.4 || b.z > 26.8) continue;
      let ok = true;
      // the line sags a little and the socks hang 0.4 below it: keep all of that clear of the rail
      for (let k = 0; k <= 12 && ok; k++) {
        q.lerpVectors(a, b, k / 12);
        q.y -= Math.sin((k / 12) * Math.PI) * 0.12;
        ok = clear(q) && clear(q.clone().setY(q.y - 0.4));
      }
      if (!ok || lines.some((o) => o.a.clone().add(o.b).multiplyScalar(0.5).distanceTo(q.lerpVectors(a, b, 0.5)) < 1.6)) continue;
      lines.push({ a, b });
    }
  }
  const lineM = L(0x4a4a52);
  const socks: Array<{ x: number; y: number; z: number; yaw: number; ph: number }> = [];
  lines.forEach(({ a, b }) => {
    const n = 6;
    for (let k = 0; k < n; k++) {
      // a sagging line in short straight pieces
      const u0 = k / n;
      const u1 = (k + 1) / n;
      const p0s = a.clone().lerp(b, u0).setY(4.88 - Math.sin(u0 * Math.PI) * 0.12);
      const p1s = a.clone().lerp(b, u1).setY(4.88 - Math.sin(u1 * Math.PI) * 0.12);
      const seg = add(boxGeo(0.03, 0.03, p0s.distanceTo(p1s)), lineM, (p0s.x + p1s.x) / 2, (p0s.y + p1s.y) / 2, (p0s.z + p1s.z) / 2);
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), p1s.clone().sub(p0s).normalize());
    }
    const count = Math.floor(a.distanceTo(b) / 0.34);
    for (let k = 1; k < count; k++) {
      const u = k / count;
      const p = a.clone().lerp(b, u);
      socks.push({ x: p.x, y: 4.88 - Math.sin(u * Math.PI) * 0.12, z: p.z, yaw: Math.atan2(b.x - a.x, b.z - a.z), ph: rnd() * 6.28 });
    }
  });
  // a sock: leg and foot in one, pegged at the top (the origin), hanging down
  const sockGeo = (() => {
    const leg = new THREE.BoxGeometry(0.09, 0.26, 0.04).translate(0, -0.15, 0);
    const foot = new THREE.BoxGeometry(0.09, 0.08, 0.04).translate(0.05, -0.29, 0);
    return mergeGeometries([leg, foot]) ?? leg;
  })();
  const sockInst = new THREE.InstancedMesh(sockGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), Math.max(1, socks.length));
  socks.forEach((_, i) => sockInst.setColorAt(i, new THREE.Color(fc(clothes[i % clothes.length], f))));
  sockInst.frustumCulled = false;
  room.add(sockInst);
  const pegInst = new THREE.InstancedMesh(boxGeo(0.035, 0.09, 0.045), L(0xd8a860), Math.max(1, socks.length));
  socks.forEach((sk, i) => {
    tmpO.position.set(sk.x, sk.y + 0.01, sk.z);
    tmpO.rotation.set(0, sk.yaw, 0);
    tmpO.updateMatrix();
    pegInst.setMatrixAt(i, tmpO.matrix);
  });
  room.add(pegInst);
  const swingSocks = (amt: number, t: number) => {
    socks.forEach((sk, i) => {
      tmpO.position.set(sk.x, sk.y, sk.z);
      // swing across the line, with a twist
      tmpO.rotation.set(Math.sin(t * (2.2 + amt * 4) + sk.ph) * (0.06 + amt * 0.9), sk.yaw + Math.PI / 2 + Math.sin(t * 1.3 + sk.ph) * amt * 0.6, 0, 'YXZ');
      tmpO.updateMatrix();
      sockInst.setMatrixAt(i, tmpO.matrix);
    });
    sockInst.instanceMatrix.needsUpdate = true;
  };

  if (WASH) {
    // MOCKUP: no conveyor and no clotheslines
    room.children.slice(kids).forEach((o) => { if (!(o instanceof THREE.Group && o === drum) && !flaps.includes(o)) o.visible = false; });
    mockLaundry(kit, doors);
  }

  // ---- a load: click the big washer (or the empty pedestal). It shudders, the drum winds up, the rail
  // races, the socks swing, and when it spins down the game it's washed turns up on the pedestal.
  const washerHit = add(boxGeo(MW, MH, MD), new THREE.MeshBasicMaterial({ visible: false }), 0, MH / 2, MZ);
  const RUN = 9.4;
  const TOP = 2.4;
  let runT = -1;
  // after the first load/run the room never quite stops (Sam): it ticks over at an idle speed
  let everRun = false;
  let railS = 0;
  let drumA = 0;
  let drumW = 0.5;
  let given: StoreItem | undefined;
  const startRun = () => {
    if (runT >= 0) return;
    runT = 0;
    pedGate.sink?.();
    sfx.knock();
    sfx.whirr();
  };
  heroToys.push({ obj: washerHit, hit: { kind: 'note', label: 'Start a load', lines: [] }, act: startRun });
  pedGate.on = true;
  pedGate.start = startRun;
  pedGate.stand = buildLaundryCart(kit, () => (runT < 0 || runT >= 9 ? 0 : Math.min(1, runT / 2)));
  const railSpeed = (r: number) => (r < 1.2 ? 0 : r < 2.6 ? ((r - 1.2) / 1.4) * TOP : r < 7.4 ? TOP : r < 8.6 ? ((8.6 - r) / 1.2) * TOP : 0);
  // Bob's beat: a loop round the front of the room, a laundry basket balanced on his head
  {
    const prop = new THREE.Group();
    laundryOutfit(kit, prop);
    beats[ri] = {
      path: ([[-3.0, 15.2], [3.0, 15.2], [4.6, 18.2], [2.0, 19.6], [-2.0, 19.6], [-4.6, 18.2]] as Array<[number, number]>).map(([x, z]) => toWorld(x, z)),
      prop,
      machine: toWorld(0, MZ),
      run: () => runT,
      greet: [
        "The laundromat! Everything in here, you played once. Under half an hour. Then never again!",
        `${items.length} ${items.length === 1 ? 'load' : 'loads'} in! A few minutes each, then left in the machine. Happens to the best of us!`,
        'Start a load on the big one. Something always comes out!',
      ],
    };
  }
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  roomTicks.push({
    room,
    tick: (dt, t) => {
      const d0 = Math.min(dt, 0.1);
      const r = runT;
      if (r >= 0) {
        runT += d0;
        if (r < 1.2 && runT >= 1.2) sfx.rumble();
        if (r < 8.6 && runT >= 8.6) sfx.thump();
        if (r < 9.0 && runT >= 9.0) {
          const others = items.filter((it) => it !== given);
          given = given === undefined ? (pedestalPick(def.id, items, mood) ?? items[0]) : (others[Math.floor(rnd() * others.length)] ?? given);
          if (given) pedGate.reveal?.(given);
          sfx.land();
        }
        if (runT >= RUN) {
          runT = -1;
          everRun = true;
        }
      }
      const v = Math.max(everRun ? 0.35 : 0, r >= 0 ? railSpeed(r) : 0);
      const amt = v / TOP;
      railS += v * d0;
      // the drum idles round slowly; a load winds it right up
      drumW += ((everRun ? 1.6 : 0.5) + (r >= 0 && r < 8.6 ? Math.min(1, r / 2) * 8 : 0) - drumW) * Math.min(1, d0 * 1.2);
      drumA += drumW * d0;
      drum.rotation.z = drumA;
      swingSocks(amt, t);
      for (const h of hangers) {
        const s = h.s + railS;
        at(s, p0);
        at(s + 0.05, p1);
        h.g.position.copy(p0);
        h.g.rotation.set(0, Math.atan2(p1.x - p0.x, p1.z - p0.z) + Math.PI / 2, Math.sin(t * 2.6 + h.s * 3) * (0.05 + amt * 0.25));
      }
    },
  });
  roomTicks[roomTicks.length - 1].tick(0, 0);
}
