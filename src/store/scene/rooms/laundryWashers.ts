import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { StoreItem } from '../../data/inventory';
import { sfx } from '../../engine/sfx';
import { glassTex, loadTex, minutesTex } from '../laundryArt';
import { part } from './garageClutter';
import { glowTex } from './partyCake';
import type { RoomKit } from './kit';

/**
 * The laundromat's washers, which are how you look through the room's games (Sam, 2026-12-22: no garment rail here,
 * the games are in the machines). Each machine holds a load of games you gave about as long to, and its display says
 * how long; the loads run from the shortest to the longest, round the walls and then the row in the middle. Click a door: it swings open and a game
 * comes out; click again for the next one. A machine with no games in it still has somebody's sock.
 */
/** A machine out on the floor: where it stands and which way it faces. */
export type Spot = { x: number; z: number; ry: number };
type Port = { y: number; rx: number; ry: number; glass: number; show: [number, number] };
type Kind = { file: string; h: number; hinge: -1 | 1; ports: Port[]; /** the model's own glass, to lose: how far forward it sits */ pane: [number, number] | null; ring: number };
const [MW, MD] = [0.68, 0.62];
/** Sam's two machines, measured: where each porthole is, and how its door comes off the front. */
const WASHER: Kind = { file: 'commercialwasher', h: 0.82, hinge: -1, ring: 0.27, pane: null, ports: [{ y: 0.417, rx: 0.245, ry: 0.229, glass: 0.72, show: [0, 0.745] }] };
const STACK: Kind = {
  file: 'washerdryer',
  h: 1.66,
  hinge: 1,
  ring: 0.276,
  pane: [0.18, 0.272],
  ports: [
    { y: 0.453, rx: 0.245, ry: 0.221, glass: 0.68, show: [-0.126, 0.773] },
    { y: 1.233, rx: 0.248, ry: 0.224, glass: 0.78, show: [-0.126, 1.557] },
  ],
};
const FRONT = 0.272;

type Door = {
  g: THREE.Group;
  port: Port;
  pivot: THREE.Group;
  hinge: number;
  load: THREE.Mesh;
  halo: THREE.Sprite | null;
  screen: THREE.Mesh;
  games: StoreItem[];
  next: number;
  hit: { kind: 'note'; label: string; lines: string[] };
  open: number;
  spin: number;
};

export function buildLaundryWashers(kit: RoomKit, islands: Spot[] = []) {
  const { L, SHOP_Z, add, aisleColorByGenre, alongWall, block, box, dress, gameBox, group, heroToys, inward, items, room, roomTicks, you, toWorld } = kit;
  const white = L(0xf2f2ee);
  const doors: Door[] = [];

  // ---- the machines: a stacked pair every third spot
  /** Sam's models cut once each into the body and its doors; every machine shares the cuts. */
  const cuts = new Map<THREE.BufferGeometry, { body: THREE.BufferGeometry; doors: THREE.BufferGeometry[] }>();
  const cut = (geo: THREE.BufferGeometry, toMachine: THREE.Matrix4, kind: Kind) => {
    const had = cuts.get(geo);
    if (had) return had;
    const pos = geo.attributes.position;
    const idx = geo.index ? Array.from(geo.index.array) : Array.from({ length: pos.count }, (_, i) => i);
    const at = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(toMachine));
    const body: number[] = [];
    const own = kind.ports.map(() => [] as number[]);
    const c = new THREE.Vector3();
    for (let t = 0; t < idx.length; t += 3) {
      const tri = [idx[t], idx[t + 1], idx[t + 2]];
      c.copy(at[tri[0]]).add(at[tri[1]]).add(at[tri[2]]).divideScalar(3);
      const k = kind.ports.findIndex((p) => Math.hypot(c.x / p.rx, (c.y - p.y) / p.ry) < 1.03);
      const r = k < 0 ? 9 : Math.hypot(c.x / kind.ports[k].rx, (c.y - kind.ports[k].y) / kind.ports[k].ry);
      if (k >= 0 && kind.pane && r < 0.82 && c.z > kind.pane[0] && c.z < kind.pane[1]) continue;
      (k >= 0 && c.z > kind.ring ? own[k] : body).push(...tri);
    }
    const of = (list: number[]) => {
      const g2 = new THREE.BufferGeometry();
      Object.entries(geo.attributes).forEach(([n, a]) => g2.setAttribute(n, a));
      g2.setIndex(list);
      g2.boundingSphere = geo.boundingSphere?.clone() ?? null;
      return g2;
    };
    const made = { body: of(body), doors: own.map(of) };
    cuts.set(geo, made);
    return made;
  };
  const halo = glowTex();
  const glassM = new THREE.MeshBasicMaterial({ map: glassTex(), transparent: true, depthWrite: false, fog: false });
  const disc = new THREE.CircleGeometry(1, 20);
  const hitM = new THREE.MeshBasicMaterial({ visible: false });
  let n = 0;
  const spots = [
    ...[-1, 1].flatMap((sd) => alongWall(sd, SHOP_Z + 1.3, 26.4, 0.74, 0.36).map(([x, z]) => ({ x, z, ry: inward(sd), kind: n++ % 3 === 1 ? STACK : WASHER, own: true }))),
    // (a row's machines stand in the row's own collision box)
    ...islands.map((s) => ({ ...s, kind: WASHER, own: false })),
  ];
  spots.forEach(({ x, z, ry, kind, own }) => {
      const g = group(x, 0, z, ry);
      const mine = kind.ports.map((port) => {
        const pivot = new THREE.Group();
        pivot.position.set(kind.hinge * port.rx, port.y, FRONT);
        g.add(pivot);
        const glass = add(disc, glassM, -kind.hinge * port.rx, 0, 0.012, 0, pivot);
        glass.scale.set(port.rx * port.glass, port.ry * port.glass, 1);
        const load = add(disc, white, 0, port.y, FRONT - 0.07, 0, g);
        load.scale.set(port.rx * 0.8, port.ry * 0.8, 1);
        const screen = add(new THREE.PlaneGeometry(0.14, 0.047), white, port.show[0], port.show[1], FRONT + 0.012, 0, g);
        const hit = { kind: 'note' as const, label: '', lines: [] as string[] };
        const door: Door = { g, port, pivot, hinge: kind.hinge, load, halo: null, screen, games: [], next: 0, hit, open: 0, spin: 0 };
        const front = add(new THREE.BoxGeometry(MW - 0.04, 0.72, MD), hitM, 0, port.y, 0.02, 0, g);
        heroToys.push({ obj: front, hit, act: () => pull(door) });
        doors.push(door);
        return door;
      });
      const stand = [box(MW, kind.h, MD, white, 0, kind.h / 2, 0, 0, g)];
      dress(kind.file, g, [MW, kind.h, MD], [0, 0, 0], 0, stand, {
        onModel: (wrap) => {
          g.updateMatrixWorld(true);
          const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
          const meshes: THREE.Mesh[] = [];
          wrap.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh));
          meshes.forEach((mesh) => {
            const to = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
            const made = cut(mesh.geometry, to, kind);
            mesh.geometry = made.body;
            mine.forEach((d, k) => {
              const m = new THREE.Mesh(made.doors[k], mesh.material);
              to.decompose(m.position, m.quaternion, m.scale);
              m.position.sub(d.pivot.position);
              d.pivot.add(m);
            });
          });
        },
      });
      if (own) block(x, z, 0.36, 0.34, ry);
  });

  // ---- behind every door: a rubber seal and a steel drum
  {
    const seal = part(new THREE.RingGeometry(0.72, 1.0, 24), 0x6a7276, 0, 0, 0);
    const lip = part(new THREE.TorusGeometry(0.76, 0.05, 6, 24), 0x3a4044, 0, 0, 0.002);
    const wall = part(new THREE.CylinderGeometry(0.74, 0.74, 0.17, 20, 1, true).rotateX(Math.PI / 2), 0x3c484e, 0, 0, -0.085);
    const back = part(new THREE.CircleGeometry(0.76, 20), 0x1b2a34, 0, 0, -0.17);
    const drums = new THREE.InstancedMesh(mergeGeometries([seal, lip, wall, back])!, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), doors.length);
    const o = new THREE.Object3D();
    doors.forEach((d, i) => {
      o.position.set(0, d.port.y, FRONT + 0.002);
      o.scale.set(d.port.rx, d.port.ry, 1);
      o.updateMatrix();
      d.g.updateMatrix();
      drums.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(d.g.matrix, o.matrix));
    });
    drums.frustumCulled = false;
    room.add(drums);
  }

  // ---- the loads
  const minutes = (it: StoreItem) => Math.max(1, Math.round(it.playtimeMinutes));
  const sorted = [...items].sort((a, b) => a.playtimeMinutes - b.playtimeMinutes);
  const screens = new Map<string, THREE.MeshBasicMaterial>();
  const show = (d: Door) => {
    const g = d.games[d.next];
    const text = g ? `${minutes(g)} MIN` : 'DONE';
    if (!screens.has(text)) screens.set(text, new THREE.MeshBasicMaterial({ map: minutesTex(text), fog: false }));
    d.screen.material = screens.get(text)!;
    const many = d.games.length > 1 ? `, ${d.games.length} games` : '';
    d.hit.label = !g ? (d === out?.d ? 'Shut the door' : 'Finished load') : d === out?.d ? (d.games.length > 1 ? 'Next one in this load' : 'Shut the door') : `${minutes(g)} ${minutes(g) === 1 ? 'minute' : 'minutes'} in${many}`;
  };
  const LINEN = ['#d8dee0', '#b8c2c6', '#e8ecec', '#9aa6ac'];
  /** What's come out: a game (or a sock), and the door it came out of. */
  let out: { d: Door; m: THREE.Object3D; k: number } | null = null;
  doors.forEach((d, i) => {
    d.games = sorted.slice(Math.floor((i * sorted.length) / doors.length), Math.floor(((i + 1) * sorted.length) / doors.length));
    // a load of games is in color, the games' own; the rest is somebody's sheets
    const own = d.games.slice(0, 5).map((it) => '#' + new THREE.Color(aisleColorByGenre.get(it.genre?.trim() ?? '') ?? 0x8a8494).lerp(new THREE.Color(0xffffff), 0.18).getHexString());
    d.load.material = new THREE.MeshBasicMaterial({ map: loadTex(i * 7 + 3, own.length ? [...own, '#e8f0ff'] : LINEN), color: own.length ? 0xffffff : 0x8a969c, fog: false });
    d.spin = own.length ? 1.4 + (i % 3) * 0.4 : 0;
    if (own.length) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: 0x8fd0ff, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0.3 }));
      s.position.set(0, d.port.y, 0.44);
      s.scale.setScalar(0.8);
      d.g.add(s);
      d.halo = s;
    }
    show(d);
  });

  // ---- what comes out
  const sock = new THREE.Group();
  [
    [0.1, 0.26, 0.045, 0, 0.17],
    [0.2, 0.09, 0.045, 0.05, 0.045],
  ].forEach(([w, h, dp, x, y]) => box(w, h, dp, L(0xe8ecec), x, y, 0, 0, sock));
  box(0.104, 0.05, 0.05, L(0xb4574e), 0, 0.25, 0, 0, sock);
  sock.scale.setScalar(1.2);
  const gameHit: { kind: 'item'; item: StoreItem } = { kind: 'item', item: items[0] };
  const gameAt = new THREE.Group();
  room.add(gameAt);
  heroToys.push({ obj: gameAt, hit: gameHit, active: () => !!out && !!out.d.games.length });
  const away = () => {
    gameAt.clear();
    out = null;
  };
  const pull = (d: Door) => {
    const was = out;
    if (was?.d === d) {
      // the next game in the load; after the last one, the door's shut
      d.next++;
      if (d.next >= d.games.length) {
        d.next = 0;
        away();
        show(d);
        sfx.clunk();
        return;
      }
    } else if (was) {
      was.d.next = 0;
      away();
      show(was.d);
    }
    if (was?.d !== d) sfx.clunk();
    gameAt.clear();
    const item = d.games[d.next];
    let m: THREE.Object3D = sock;
    if (item) {
      m = gameBox(item, 0, 0, 0, 0, 1.7, gameAt);
      gameHit.item = item;
    } else gameAt.add(sock);
    out = { d, m, k: 0 };
    show(d);
    sfx.basket();
  };

  const p = new THREE.Vector3();
  roomTicks.push({
    room,
    tick: (dt, t) => {
      const s = Math.min(dt, 0.1);
      doors.forEach((d) => {
        const isOut = out?.d === d;
        d.open += ((isOut ? 1 : 0) - d.open) * Math.min(1, s * 7);
        d.pivot.rotation.y = d.hinge * d.open * 1.95;
        // a load stops for as long as its door's open
        d.load.rotation.z -= d.spin * (1 - d.open) * s;
        if (d.halo) d.halo.material.opacity = 0.3 + d.open * 0.15;
      });
      if (!out) return;
      const { d } = out;
      out.k = Math.min(1, out.k + s / 0.5);
      const e = 1 - Math.pow(1 - out.k, 3);
      // out through the porthole, then held up in front of it
      p.set(0, d.port.y + (d.port.y > 1 ? 0.02 : 0.24) * e + Math.sin(t * 1.8) * 0.012, 0.18 + e * 0.42);
      gameAt.position.copy(p).applyMatrix4(d.g.matrix);
      gameAt.rotation.y = d.g.rotation.y + Math.sin(t * 0.9) * 0.16;
      gameAt.scale.setScalar(0.25 + 0.75 * e);
      out.m.position.y = 0;
      // left behind: it goes back in
      const [wx, wz] = toWorld(d.g.position.x, d.g.position.z);
      const [yx, yz] = you();
      if (Math.hypot(wx - yx, wz - yz) > 6.5) {
        d.next = 0;
        away();
        show(d);
      }
    },
  });
  return { doors };
}
