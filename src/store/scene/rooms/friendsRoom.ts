import * as THREE from 'three';
import type { StoreItem } from '../../data/inventory';
import { sfx } from '../../engine/sfx';
import { balloonLettersTex, balloonShapeTex, PARTY, PARTY_HEX, sunburstTex, wrappingTex } from '../partyArt';
import type { RoomKit } from './kit';

/**
 * Waiting for friends: a kids' birthday party (Sam, 2026-12-09; canvas "Party room: Waiting for friends").
 * Presents stacked up both side walls with a game in every one of the room's, LET'S PARTY in foil balloon letters
 * on a pink sunburst across the back wall, a ceiling full of balloons, a ball pit and a bounce castle in the back
 * corners, the kids' table and the cake at the back. The way in (a slice of cake) is in backlog.ts's shop front.
 */
export function buildFriendsRoom(kit: RoomKit) {
  const { APOTHEM_OUT, L, SHOP_Z, WEDGE_H, add, alongWall, block, box, gameBox, group, halfAt, heroToys, inward, items, planeGeo, rnd, room, roomTicks } = kit;

  // ---- the back wall: a pink sunburst, LET'S PARTY in giant foil balloon letters where the mail room has its neons
  const outW = 2 * halfAt(APOTHEM_OUT);
  add(planeGeo(outW, WEDGE_H), L(0xffffff, { map: sunburstTex() }), 0, WEDGE_H / 2, APOTHEM_OUT - 0.02, Math.PI);
  add(planeGeo(7.4, 1.45), new THREE.MeshBasicMaterial({ map: balloonLettersTex("LET'S PARTY"), transparent: true, alphaTest: 0.4, fog: false }), 0, 3.0, APOTHEM_OUT - 0.35, Math.PI);

  // ---- the presents: stacked up both side walls like the laundromat's washers, a game in every one of the room's.
  // Yours sit nearest the way in at chest height; plain ones fill the rest, and a few have tumbled onto the floor.
  const paper = Array.from({ length: 8 }, (_, k) => {
    const t = wrappingTex(k);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    return L(0xffffff, { map: t });
  });
  const ribbonM = PARTY_HEX.map((h) => L(h));
  const CORNER_Z = 23.9; // the ball pit and the bounce castle take the back corners
  const columns: Array<{ x: number; z: number; ry: number; sd: number }> = [];
  [-1, 1].forEach((sd) => alongWall(sd, SHOP_Z + 1.0, CORNER_Z, 0.74, 0.42).forEach(([x, z]) => columns.push({ x, z, ry: inward(sd), sd })));
  columns.sort((a, b) => a.z - b.z);
  const rows = Math.min(5, Math.max(3, Math.ceil(items.length / Math.max(1, columns.length))));
  // game slots, best first: nearest the door, the chest-high row, then the rows either side of it
  const ROW_PREF = [1, 0, 2, 3, 4].filter((r) => r < rows);
  const slots: Array<[number, number]> = [];
  ROW_PREF.forEach((r) => columns.forEach((_, c) => slots.push([c, r])));
  slots.sort((a, b) => columns[a[0]].z - columns[b[0]].z || ROW_PREF.indexOf(a[1]) - ROW_PREF.indexOf(b[1]));
  const games = [...items].sort((a, b) => a.title.localeCompare(b.title));
  const gameAt = new Map<string, StoreItem>();
  slots.slice(0, games.length).forEach(([c, r], i) => gameAt.set(`${c}:${r}`, games[i]));

  type Present = {
    wrap: THREE.Object3D;
    game: THREE.Object3D;
    shards: THREE.Mesh[];
    vel: THREE.Vector3[];
    t: number;
    open: boolean;
    since: number;
    body: THREE.Mesh;
    ribbons: THREE.Mesh[];
    paper: THREE.Material;
    z0: number;
  };
  const kraft = L(0xc9a46a);
  const presents: Present[] = [];
  let pk = 0;
  columns.forEach((col, c) => {
    const g = group(col.x, 0, col.z, col.ry);
    let y = 0;
    for (let r = 0; r < rows; r++) {
      const w = 0.6 + rnd() * 0.1;
      const h = 0.42 + rnd() * 0.16;
      const d = 0.5;
      const k = pk++;
      const wrap = new THREE.Group();
      wrap.position.set((rnd() - 0.5) * 0.06, y + h / 2, 0);
      wrap.rotation.y = (rnd() - 0.5) * 0.16;
      g.add(wrap);
      const pm = paper[k % paper.length];
      const body = box(w, h, d, pm, 0, 0, 0, 0, wrap);
      const rib = ribbonM[(k + 3) % ribbonM.length];
      const ribbons = [box(0.07, h + 0.01, d + 0.01, rib, 0, 0, 0, 0, wrap), box(w + 0.01, h + 0.01, 0.07, rib, 0, 0, 0, 0, wrap)];
      if (r === rows - 1) [-1, 1].forEach((s) => ribbons.push(box(0.16, 0.08, 0.05, rib, s * 0.07, h / 2 + 0.04, 0, s * 0.5, wrap)));
      const item = gameAt.get(`${c}:${r}`);
      if (item) {
        // a game inside: unwrap it (the paper tears off) and it's there to pick up; it wraps itself again later
        // the game waits inside the box; unwrapped, the paper's gone, the box is plain card and the game slides out
        const game = gameBox(item, wrap.position.x, y + 0.03, d / 2 - 0.22, wrap.rotation.y, 1.45, g);
        const z0 = game.position.z;
        const shards = Array.from({ length: 6 }, () => {
          const m = add(planeGeo(0.2, 0.16), pm, 0, 0, 0, 0, g);
          m.visible = false;
          (m.material as THREE.Material).side = THREE.DoubleSide;
          return m;
        });
        const p: Present = { wrap, game, shards, vel: shards.map(() => new THREE.Vector3()), t: 0, open: false, since: 0, body, ribbons, paper: pm, z0 };
        presents.push(p);
        heroToys.push({
          obj: wrap,
          hit: { kind: 'note', label: 'A present', lines: [] },
          active: () => !p.open,
          act: () => {
            if (p.open) return;
            p.open = true;
            p.since = 0;
            p.t = 0;
            body.material = kraft;
            ribbons.forEach((m) => (m.visible = false));
            shards.forEach((s, i) => {
              s.visible = true;
              s.position.set(wrap.position.x, wrap.position.y, wrap.position.z + 0.2);
              p.vel[i].set((rnd() - 0.5) * 1.6, 0.8 + rnd() * 1.4, 0.6 + rnd() * 0.8);
            });
            sfx.tear();
            sfx.crinkle();
          },
        });
        heroToys.push({ obj: game, hit: { kind: 'item', item }, active: () => p.open });
      }
      y += h + 0.005;
    }
    block(col.x, col.z, 0.36, 0.3, col.ry);
  });
  // a few that have tumbled off the stacks onto the floor
  for (let i = 0; i < 6; i++) {
    const col = columns[Math.floor(rnd() * columns.length)];
    if (!col) break;
    const inX = col.x - col.sd * 0.75;
    const s = 0.26 + rnd() * 0.14;
    box(s, s * 0.8, s, paper[i % paper.length], inX, (s * 0.8) / 2, col.z + (rnd() - 0.5) * 0.4, rnd() * 3);
  }
  roomTicks.push({
    room,
    tick: (dt) => {
      const d = Math.min(dt, 0.1);
      presents.forEach((p) => {
        if (!p.open) return;
        p.t += d;
        p.since += d;
        p.shards.forEach((s, i) => {
          if (!s.visible) return;
          p.vel[i].y -= 4.5 * d;
          s.position.addScaledVector(p.vel[i], d);
          s.rotation.x += d * 7;
          s.rotation.z += d * 5;
          if (s.position.y < 0.02 || p.t > 1.4) s.visible = false;
        });
        // the game slides half out of the box
        p.game.position.z = p.z0 + 0.34 * Math.min(1, p.t / 0.5);
        // wraps itself up again after a while
        if (p.since > 25) {
          p.open = false;
          p.body.material = p.paper;
          p.ribbons.forEach((m) => (m.visible = true));
          p.game.position.z = p.z0;
          p.shards.forEach((s) => (s.visible = false));
          sfx.crinkle();
        }
      });
    },
  });

  // ---- the ball pit, in the back corner on the left as you face the back wall (room-local −x): wade in
  {
    const x0 = -(halfAt(CORNER_Z) - 0.2);
    const x1 = -6.4;
    const z0 = CORNER_Z + 0.3;
    const z1 = APOTHEM_OUT - 0.15;
    const pad = L(0xff4fa3);
    const RIM = 0.5;
    // the padded rim along the front and the room side, with a gap to climb in by
    box(Math.abs(x1 - x0) - 1.1, RIM, 0.22, pad, (x0 + x1) / 2 - 0.55, RIM / 2, z0);
    box(0.22, RIM, z1 - z0, pad, x1, RIM / 2, (z0 + z1) / 2);
    const BALLS = 700;
    const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshLambertMaterial({ color: 0xffffff }), BALLS + 30);
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < BALLS + 30; i++) {
      let bx: number;
      let bz: number;
      let by: number;
      if (i < BALLS) {
        bz = z0 + 0.15 + rnd() * (z1 - z0 - 0.2);
        bx = x1 - 0.12 - rnd() * (x1 - -(halfAt(bz) - 0.12));
        by = 0.07 + rnd() * 0.36;
      } else {
        // spilled out across the floor in front
        bx = x1 + (rnd() - 0.6) * 2.4;
        bz = z0 - 0.2 - rnd() * 1.4;
        by = 0.075;
      }
      m.makeTranslation(bx, by, bz);
      balls.setMatrixAt(i, m);
      balls.setColorAt(i, c.set(PARTY_HEX[i % PARTY_HEX.length]));
    }
    balls.frustumCulled = false;
    room.add(balls);
  }

  // ---- the bounce castle, in the other back corner (room-local +x): inflated, wobbling gently
  {
    const cx = halfAt(CORNER_Z) - 1.7;
    const cz = CORNER_Z + 1.55;
    const castle = group(cx, 0, cz, -0.2);
    const blow = new THREE.Group();
    castle.add(blow);
    const P = (hex: number) => L(hex);
    box(2.7, 0.38, 2.4, P(0x4fc3ff), 0, 0.19, 0, 0, blow);
    box(2.7, 1.7, 0.3, P(0xffd23f), 0, 1.2, 1.05, 0, blow);
    [-1, 1].forEach((s) => box(0.3, 1.1, 2.1, P(0xff4fa3), s * 1.2, 0.9, 0.05, 0, blow));
    [
      [-1.25, -1.1],
      [1.25, -1.1],
      [-1.25, 1.1],
      [1.25, 1.1],
    ].forEach(([x, z], i) => {
      add(new THREE.CylinderGeometry(0.28, 0.32, 2.3, 10), P(i % 2 ? 0x7ed957 : 0xa875ff), x, 1.15, z, 0, blow);
      add(new THREE.ConeGeometry(0.36, 0.5, 10), P(0xff4fa3), x, 2.55, z, 0, blow);
    });
    add(new THREE.TorusGeometry(0.75, 0.16, 6, 14, Math.PI), P(0xffd23f), 0, 1.0, -1.1, 0, blow);
    block(cx, cz, 1.45, 1.3, -0.2);
    roomTicks.push({ room, tick: (_d, t) => blow.scale.set(1 + Math.sin(t * 2.6) * 0.006, 1 + Math.sin(t * 2.6 + 1) * 0.012, 1) });
  }

  // ---- the kids' table at the back, plates and party hats, and the cake bigger than Bob would like
  {
    const tz = 25.0;
    const top = 0.6;
    box(3.2, 0.05, 0.9, L(0xffffff), 0, top, tz);
    box(3.24, 0.22, 0.94, L(0xff7ac8), 0, top - 0.13, tz);
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => box(0.05, top, 0.05, L(0xdddddd), sx * 1.5, top / 2, tz + sz * 0.38)));
    block(0, tz, 1.65, 0.5);
    for (let i = 0; i < 6; i++) {
      const x = -1.25 + (i % 3) * 1.25;
      const side = i < 3 ? -1 : 1;
      const chair = PARTY_HEX[i % PARTY_HEX.length];
      box(0.36, 0.04, 0.36, L(chair), x, 0.34, tz + side * 0.75);
      box(0.36, 0.36, 0.04, L(chair), x, 0.54, tz + side * 0.93);
      add(new THREE.CylinderGeometry(0.13, 0.13, 0.01, 12), L(0xffffff), x, top + 0.03, tz + side * 0.28);
      const hat = add(new THREE.ConeGeometry(0.07, 0.2, 10), L(PARTY_HEX[(i + 2) % PARTY_HEX.length]), x + 0.22, top + 0.13, tz + side * 0.25);
      hat.rotation.z = 0.4;
    }
    [
      [0.34, 0.2, 0xffd9ec],
      [0.26, 0.18, 0xffffff],
      [0.18, 0.16, 0xffe0a3],
    ].reduce((y, [r, h, hex]) => {
      add(new THREE.CylinderGeometry(r, r, h, 16), L(hex), 0, y + h / 2, tz);
      return y + h;
    }, top + 0.025);
    [0x4fc3ff, 0x7ed957, 0xa875ff].forEach((hex, i) => {
      const a = (i / 3) * Math.PI * 2;
      box(0.03, 0.14, 0.03, L(hex), Math.cos(a) * 0.08, top + 0.62, tz + Math.sin(a) * 0.08);
      box(0.035, 0.05, 0.035, new THREE.MeshBasicMaterial({ color: 0xffb02e }), Math.cos(a) * 0.08, top + 0.72, tz + Math.sin(a) * 0.08);
    });
  }

  // ---- the ceiling: balloons of every size and shape crowding it, thickest where it meets the walls, strings
  // hanging; paper streamers swag across between them
  {
    const N = 170;
    const round = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshLambertMaterial({ color: 0xffffff }), N);
    const bob: Array<{ x: number; y: number; z: number; r: number; ph: number }> = [];
    const strings: number[] = [];
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const z = SHOP_Z + 0.5 + rnd() * (APOTHEM_OUT - SHOP_Z - 1.0);
      const edge = 1 - rnd() * rnd();
      const x = (rnd() < 0.5 ? -1 : 1) * edge * (halfAt(z) - 0.35);
      const r = 0.12 + rnd() * 0.17;
      const y = WEDGE_H - r * 1.2 - rnd() * 0.1;
      bob.push({ x, y, z, r, ph: rnd() * 6.3 });
      round.setColorAt(i, c.set(PARTY_HEX[i % PARTY_HEX.length]));
      strings.push(x, y - r * 1.15, z, x + (rnd() - 0.5) * 0.08, y - r * 1.15 - 0.35 - rnd() * 0.6, z);
    }
    round.frustumCulled = false;
    room.add(round);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(strings, 3));
    room.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0x5a4a5a })));
    // hearts and stars, cut out; long twisty ones
    const shapes = (['heart', 'star'] as const).flatMap((kind) => PARTY.map((hex) => new THREE.MeshLambertMaterial({ map: balloonShapeTex(kind, hex), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide })));
    for (let i = 0; i < 26; i++) {
      const z = SHOP_Z + 0.6 + rnd() * (APOTHEM_OUT - SHOP_Z - 1.2);
      const x = (rnd() - 0.5) * 2 * (halfAt(z) - 0.5);
      add(planeGeo(0.42, 0.42), shapes[i % shapes.length], x, WEDGE_H - 0.35 - rnd() * 0.2, z, rnd() * Math.PI);
    }
    const longGeo = new THREE.CapsuleGeometry(0.05, 0.7, 4, 8);
    for (let i = 0; i < 14; i++) {
      const z = SHOP_Z + 0.6 + rnd() * (APOTHEM_OUT - SHOP_Z - 1.2);
      const x = (rnd() - 0.5) * 2 * (halfAt(z) - 0.6);
      const m = add(longGeo, L(PARTY_HEX[i % PARTY_HEX.length]), x, WEDGE_H - 0.18, z, rnd() * Math.PI);
      m.rotation.z = Math.PI / 2 + (rnd() - 0.5) * 0.5;
    }
    // streamers: crepe paper swagged from wall to wall
    [15.2, 17.6, 20.0, 22.4, 24.8].forEach((z, i) => {
      const hw = halfAt(z) - 0.1;
      const curve = new THREE.CatmullRomCurve3([-1, -0.5, 0, 0.5, 1].map((u) => new THREE.Vector3(u * hw, WEDGE_H - 0.3 - (1 - u * u) * 0.6, z + Math.sin(u * 3 + i) * 0.3)));
      add(new THREE.TubeGeometry(curve, 24, 0.025, 4, false), L(PARTY_HEX[(i * 2) % PARTY_HEX.length]), 0, 0, 0);
    });
    const mm = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const place = (t: number) => {
      bob.forEach((b, i) => {
        pos.set(b.x, b.y + Math.sin(t * 0.9 + b.ph) * 0.03, b.z);
        sc.set(b.r, b.r * 1.18, b.r);
        mm.compose(pos, q, sc);
        round.setMatrixAt(i, mm);
      });
      round.instanceMatrix.needsUpdate = true;
    };
    place(0);
    roomTicks.push({ room, tick: (_d, t) => place(t) });
  }
}
