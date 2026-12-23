import * as THREE from 'three';
import type { StoreItem } from '../../data/inventory';
import { sfx } from '../../engine/sfx';
import { pedestalPick } from '../../lib/backlogRooms';
import { laundryOutfit } from './bobGear';
import type { RoomKit } from './kit';
import { seeded } from '../campArt';
import { buildLaundryCart, lumpGeo } from './laundryCart';
import { buildLaundryNight } from './laundryNight';
import { buildLaundryWashers } from './laundryWashers';

/** The laundromat (Tried it once): built into its wedge by backlog.ts's buildWhyRoom. */
export function buildLaundromat(kit: RoomKit) {
  const { L, add, beats, block, box, boxGeo, def, dress, flapBoard, gameBox, heroToys, items, mood, pedGate, purposeRows, ri, rnd, room, roomTicks, toWorld } = kit;
  // LAUNDROMAT at 2 AM (Sam, 2026-12-22: late night, neon, rain; the mail room next door is the bright one, and the
  // only one with a conveyor). Washers down both walls with the room's games in them, and one three stories tall.
  const white = L(0xf2f2ee);
  const clothes = [0x5aa0d8, 0xd8604a, 0xe8c84a, 0x6ab87a, 0xb07ad8, 0xe89ab8];
  buildLaundryNight(kit);
  buildLaundryWashers(kit);
  // two folding counters with baskets of wash, either side of the way in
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
  const wash = seeded(77);
  const drum = new THREE.Group();
  drum.position.set(portX, portY, FZ + 0.4);
  room.add(drum);
  add(new THREE.CircleGeometry(portR * 1.15, 40), L(0x1c2428), portX, portY, FZ + 0.75, Math.PI);
  add(new THREE.CircleGeometry(portR, 40), new THREE.MeshLambertMaterial({ color: 0xbfe0f0, transparent: true, opacity: 0.22, depthWrite: false }), portX, portY, FZ + 0.03, Math.PI);

  // it's half full, with a slop of suds on top
  const water = add(new THREE.CircleGeometry(portR * 0.99, 40, Math.PI * 1.06, Math.PI * 0.88), new THREE.MeshBasicMaterial({ color: 0x3f9fc8, transparent: true, opacity: 0.28, depthWrite: false, fog: false }), portX, portY, FZ + 0.06, Math.PI);
  const suds = Array.from({ length: 13 }, (_, k) => {
    const x = (k / 12 - 0.5) * 1.72;
    const m = add(new THREE.SphereGeometry(0.07 + (k % 3) * 0.025, 8, 6), new THREE.MeshBasicMaterial({ color: k % 2 ? 0xd8f0f8 : 0xb8dcea, fog: false }), portX + x, portY - 0.17, FZ + 0.12);
    return { m, y: m.position.y, ph: k * 1.7 };
  });

  // ---- the split-flap board is the big washer's own display, over its door (Sam: at the back, where you look
  // as you come in). It says what the room is, then turns over to a fact about your loads now and then.
  const byMin = [...items].sort((x, y) => y.playtimeMinutes - x.playtimeMinutes);
  const byYear = items.filter((it) => it.releaseDate).sort((x, y) => (x.releaseDate! < y.releaseDate! ? -1 : 1));
  const mins = (it: StoreItem) => Math.max(1, Math.min(29, Math.round(it.playtimeMinutes)));
  const avg = items.length ? Math.round(items.reduce((n, it) => n + mins(it), 0) / items.length) : 0;
  const facts: string[][] = [
    purposeRows(),
    ...(items.length > 1
      ? [
          ['AVERAGE CYCLE', `${avg} OF 30 MINUTES`, ''],
          ['LONGEST CYCLE', byMin[0].title, `${mins(byMin[0])} MINUTES`],
          ['SHORTEST CYCLE', byMin[byMin.length - 1].title, `${mins(byMin[byMin.length - 1])} ${mins(byMin[byMin.length - 1]) === 1 ? 'MINUTE' : 'MINUTES'}`],
        ]
      : []),
    ...(byYear.length > 1 ? [['OLDEST LOAD', byYear[0].title, byYear[0].releaseDate!.slice(0, 4)]] : []),
  ];
  const flaps = flapBoard(facts[0], [0, portY + portR + 0.68, FZ - 0.07], { width: 3.1, hang: false });
  let fact = 0;
  let factIn = 30;
  const nextFact = () => {
    factIn = 30;
    if (facts.length > 1 && flaps.seen) flaps.flapTo(facts[(fact = (fact + 1) % facts.length)]);
  };

  // ---- what's going round in it: a few of the games, in among somebody's wash
  const tumble = Array.from({ length: 20 }, (_, i) => {
    const item = i % 2 ? items[(i >> 1) % Math.max(1, items.length)] : undefined;
    const m = item && i >> 1 < items.length ? gameBox(item, 0, 0, 0, 0, 1.25, drum) : add(lumpGeo(wash, 0.15 + wash() * 0.07), L(clothes[i % clothes.length]), 0, 0, 0, 0, drum);
    m.rotation.set(wash() * 6, wash() * 6, wash() * 6);
    return { m, a: wash() * Math.PI * 2, r: 0.25 + wash() * 0.45, z: (wash() - 0.5) * 0.3, w: 0.8 + wash() * 0.5 };
  });

  // ---- a load: click the big washer (or the cart in front of it). It shudders, the drum winds up, the
  // wash goes round and round, and when it spins down the game it's washed comes up out of the laundry cart.
  const washerHit = add(boxGeo(MW, MH, MD), new THREE.MeshBasicMaterial({ visible: false }), 0, MH / 2, MZ);
  const RUN = 9.4;
  let runT = -1;
  // after the first load/run the room never quite stops (Sam): it ticks over at an idle speed
  let everRun = false;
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
          nextFact();
        }
        if (runT >= RUN) {
          runT = -1;
          everRun = true;
        }
      }
      // the drum idles round slowly; a load winds it right up
      drumW += ((everRun ? 1.6 : 0.7) + (r >= 0 && r < 8.6 ? Math.min(1, r / 2) * 6 : 0) - drumW) * Math.min(1, d0 * 1.2);
      const fast = Math.min(1, drumW / 6);
      tumble.forEach((o) => {
        // carried up the side, then it drops across the middle; spinning flat out it's pinned round the wall
        o.a += drumW * o.w * d0;
        const up = Math.max(0, Math.sin(o.a));
        const rr = o.r + (0.72 - o.r) * fast;
        o.m.position.set(Math.cos(o.a) * rr, Math.sin(o.a) * rr - up * 0.3 * (1 - fast) - 0.08, o.z);
        o.m.rotation.z += drumW * 0.7 * d0;
        o.m.rotation.x += drumW * 0.3 * d0;
      });
      water.rotation.z = Math.sin(t * 1.4) * (0.03 + fast * 0.12);
      suds.forEach((b) => (b.m.position.y = b.y + Math.sin(t * 1.7 + b.ph) * (0.015 + fast * 0.05)));
      if (flaps.seen && kit.lampLevel() > 0.5 && (factIn -= d0) < 0) nextFact();
    },
  });
  roomTicks[roomTicks.length - 1].tick(0, 0);
}
