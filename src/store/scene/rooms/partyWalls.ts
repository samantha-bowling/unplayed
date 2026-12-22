import * as THREE from 'three';
import { TeapotGeometry } from 'three/examples/jsm/geometries/TeapotGeometry.js';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { PARTY } from '../partyArt';
import type { RoomKit } from './kit';

/**
 * The party room's floor and walls (Sam, 2026-12-22: arcade carpet, and walls that don't match it): navy carpet with
 * squiggles in the player colors, and dark walls with an old screensaver's pipes growing over them.
 */
type G = CanvasRenderingContext2D;
/** One tile of the side walls, meters: floor to ceiling. */
export const PARTY_WALL_TILE: [number, number] = [6.4, 5];
const S = 48;

const tiled = (t: THREE.CanvasTexture, m?: number) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (m) t.repeat.set(1 / m, 1 / m);
  return t;
};

/** The arcade carpet's shapes: squiggles, zigzags, rings, triangles and confetti, wrapping over the tile's edges. */
function paintCarpet(g: G, W: number, H: number, seed: number, n: number, alpha: number) {
  const r = seeded(seed);
  const wrap = (x: number, y: number, draw: () => void) =>
    [-W, 0, W].forEach((dx) =>
      [-H, 0, H].forEach((dy) => {
        g.save();
        g.translate(x + dx, y + dy);
        draw();
        g.restore();
      }),
    );
  g.globalAlpha = alpha;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let i = 0; i < n; i++) {
    // on a jittered grid, so none land on each other
    const cols = Math.round(Math.sqrt((n * W) / H));
    const rows = Math.ceil(n / cols);
    const x = (((i % cols) + 0.25 + r() * 0.5) * W) / cols;
    const y = ((Math.floor(i / cols) + 0.25 + r() * 0.5) * H) / rows;
    const a = r() * Math.PI * 2;
    const k = 0.7 + r() * 0.5;
    const col = PARTY[(i * 3 + Math.floor(r() * 2)) % 4];
    const kind = i % 5;
    wrap(x, y, () => {
      g.rotate(a);
      g.scale(k, k);
      g.strokeStyle = g.fillStyle = col;
      g.lineWidth = 3;
      g.beginPath();
      if (kind === 0) for (let u = -16; u <= 16; u += 2) g.lineTo(u, Math.sin(u * 0.4) * 5);
      else if (kind === 1) [-14, -7, 0, 7, 14].forEach((u, j) => g.lineTo(u, j % 2 ? 6 : -6));
      else if (kind === 2) g.arc(0, 0, 7, 0, Math.PI * 2);
      else if (kind === 3) {
        g.moveTo(0, -8);
        g.lineTo(8, 6);
        g.lineTo(-8, 6);
        g.closePath();
      } else g.arc(0, 0, 10, 0.3, Math.PI * 1.1);
      g.stroke();
    });
  }
  for (let i = 0; i < n * 5; i++) {
    const [x, y] = [Math.floor(r() * W), Math.floor(r() * H)];
    px(g, PARTY[i % 4], x, y, 2, 2);
  }
  g.globalAlpha = 1;
}

/** Carpet: a dark ground with a fleck in it, `W` x `H` pixels. */
function paintGround(g: G, W: number, H: number) {
  px(g, '#1e2450', 0, 0, W, H);
  const r = seeded(3);
  for (let i = 0; i < (W * H) / 13; i++) px(g, r() < 0.5 ? 'rgba(0,0,10,0.35)' : 'rgba(90,100,190,0.16)', Math.floor(r() * W), Math.floor(r() * H), 1, 1);
}

export function partyFloorTex() {
  return tiled(
    canvasTexture(256, 256, (g, W, H) => {
      paintGround(g, W, H);
      paintCarpet(g, W, H, 8, 30, 0.8);
    }),
    3.2,
  );
}

/** Behind the pipes. */
export function partyWallTex() {
  const [tw, th] = PARTY_WALL_TILE;
  return tiled(
    canvasTexture(Math.round(tw * S), Math.round(th * S), (g, W, H) => {
      const y = (m: number) => Math.round(H - m * S);
      // a screen left on: near-black blue, faint scan lines, a plain baseboard
      px(g, '#171a3c', 0, 0, W, H);
      for (let j = 0; j < H; j += 4) px(g, 'rgba(120,140,255,0.06)', 0, j, W, 2);
      px(g, '#0f1230', 0, y(0.16), W, H);
      px(g, '#3a4488', 0, y(0.16), W, 1);
    }),
  );
}

type V3 = [number, number, number];
/**
 * The pipes: up to three at once on each side wall, a tube and a ball joint at a time on a grid, clear of the side
 * doors. When a wall's full it holds a while and starts over.
 */
export function buildPartyWalls(kit: RoomKit) {
  const { L, add, halfAt, room, roomTicks, SHOP_Z, APOTHEM_OUT } = kit;
  const slope = Math.cos(Math.PI / 8);
  /** A point on side wall `sd`: `s` meters along it from the front, `y` up, `out` off it. */
  const on = (sd: number, s: number, y: number, out: number): V3 => {
    const z = SHOP_Z + 0.2 + s * slope;
    return [sd * (halfAt(z) - out * slope), y, z + out * Math.sin(Math.PI / 8)];
  };
  const LEN = (APOTHEM_OUT - SHOP_Z - 0.3) / slope;
  const C = 0.46;
  const nx = Math.floor(LEN / C);
  const ny = 9;
  const HEX = [...[0xe8453c, 0x3b7de0, 0x3fb955, 0xffc53d], 0x9a6aff, 0x17b3a6];
  const MAX = 900;
  const R = 0.085;
  const tubes = new THREE.InstancedMesh(new THREE.CylinderGeometry(R, R, 1, 10), L(0xffffff, { emissive: 0x181818 }), MAX);
  const joints = new THREE.InstancedMesh(new THREE.SphereGeometry(R * 1.38, 10, 8), L(0xffffff, { emissive: 0x181818 }), MAX);
  [tubes, joints].forEach((m) => {
    m.frustumCulled = false;
    room.add(m);
  });
  // one joint in every wallful comes out a teapot, as it always did
  const teapot = add(new TeapotGeometry(R * 2.3, 5), L(HEX[0], { side: THREE.DoubleSide }), 0, 0, 0);
  let potAt = 0;
  const o = new THREE.Object3D();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const order: number[][] = []; // after each step, how many tubes and joints there are
  const lay = (seed: number) => {
    const r = seeded(seed);
    order.length = 0;
    let [nt, nj] = [0, 0];
    const heads: Array<{ sd: number; x: number; y: number; dx: number; dy: number; c: number; dead: boolean }> = [];
    const used = new Set<string>();
    const key = (sd: number, x: number, y: number) => `${sd},${x},${y}`;
    const free = (sd: number, x: number, y: number) => {
      if (x < 0 || x > nx || y < 0 || y > ny || used.has(key(sd, x, y))) return false;
      // clear of the two side doors
      const s = x * C + 0.1;
      return !(s > 1.35 && s < 4.0 && y * C < 2.3);
    };
    const P = (sd: number, x: number, y: number) => on(sd, x * C + 0.1, y * C + 0.42, 0.14);
    const joint = (sd: number, x: number, y: number, c: number) => {
      o.position.set(...P(sd, x, y));
      o.quaternion.identity();
      o.scale.setScalar(1);
      o.updateMatrix();
      joints.setMatrixAt(nj, o.matrix);
      joints.setColorAt(nj++, col.setHex(HEX[c]));
    };
    let born = 0;
    for (let step = 0; step < 620 && nt < MAX - 12; step++) {
      [-1, 1].forEach((sd) => {
        if (heads.filter((h) => h.sd === sd && !h.dead).length < 3 && born < 34) {
          for (let k = 0; k < 20; k++) {
            const [x, y] = [Math.floor(r() * (nx + 1)), Math.floor(r() * (ny + 1))];
            if (!free(sd, x, y)) continue;
            const v = r() < 0.5;
            heads.push({ sd, x, y, dx: v ? 0 : r() < 0.5 ? 1 : -1, dy: v ? (r() < 0.5 ? 1 : -1) : 0, c: born++ % HEX.length, dead: false });
            used.add(key(sd, x, y));
            joint(sd, x, y, heads[heads.length - 1].c);
            break;
          }
        }
      });
      heads.forEach((h) => {
        if (h.dead) return;
        const turn = r() < 0.3 || !free(h.sd, h.x + h.dx, h.y + h.dy);
        if (turn) {
          const ways = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => free(h.sd, h.x + dx, h.y + dy));
          if (!ways.length) {
            h.dead = true;
            joint(h.sd, h.x, h.y, h.c);
            return;
          }
          const [dx, dy] = ways[Math.floor(r() * ways.length)];
          if (dx !== h.dx || dy !== h.dy) joint(h.sd, h.x, h.y, h.c);
          [h.dx, h.dy] = [dx, dy];
        }
        a.set(...P(h.sd, h.x, h.y));
        h.x += h.dx;
        h.y += h.dy;
        used.add(key(h.sd, h.x, h.y));
        b.set(...P(h.sd, h.x, h.y));
        o.position.copy(a).add(b).multiplyScalar(0.5);
        o.scale.set(1, a.distanceTo(b), 1);
        o.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
        o.updateMatrix();
        tubes.setMatrixAt(nt, o.matrix);
        tubes.setColorAt(nt++, col.setHex(HEX[h.c]));
      });
      order.push([nt, nj]);
      if (born >= 34 && heads.every((h) => h.dead)) break;
    }
    // the teapot: on a joint partway through, where you'd see it over the presents
    potAt = 0;
    for (let j = Math.floor(nj * 0.1); j < nj && !potAt; j++) {
      joints.getMatrixAt(j, o.matrix);
      a.setFromMatrixPosition(o.matrix);
      if (a.y < 2.6 || a.y > 3.3 || a.z > 20) continue;
      potAt = j;
      teapot.position.copy(a);
      teapot.rotation.y = a.x < 0 ? 0.4 : Math.PI - 0.4;
      joints.getColorAt(j, (teapot.material as THREE.MeshLambertMaterial).color);
    }
    [tubes, joints].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    });
  };
  let seed = 5;
  lay(seed);
  let at = order.length * 0.7;
  let hold = 0;
  const show = () => {
    const [nt, nj] = order[Math.min(order.length - 1, Math.floor(at))];
    tubes.count = nt;
    joints.count = nj;
    teapot.visible = nj > potAt;
  };
  show();
  roomTicks.push({
    room,
    tick: (dt) => {
      if (at < order.length - 1) at += dt * 5;
      else if ((hold += dt) > 25) {
        hold = 0;
        at = 0;
        lay((seed += 7));
      }
      show();
    },
  });
}
