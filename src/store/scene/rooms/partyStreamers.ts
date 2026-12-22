import * as THREE from 'three';
import { seeded } from '../campArt';
import { PARTY_TRIO_HEX } from '../partyArt';
import type { RoomKit } from './kit';

/**
 * The party room's streamers (Sam, 2026-12-22: no hub and spokes, it read stiff): four long runs of crepe put up by
 * hand, taped to the ceiling wherever someone could reach and left to sag in between, a few ends hanging loose.
 * `clear` says how far a point is from anything that runs or swings up there.
 */
const RUNS: Array<Array<[number, number]>> = [
  [[-5.7, 14.3], [-2.6, 15.6], [1.3, 14.9], [3.4, 16.3], [6.5, 16.1]],
  [[-7.4, 18.4], [-5.4, 19.9], [-2.2, 19.3], [2.4, 20.5], [5.2, 19.6], [8.3, 20.6]],
  [[-8.9, 21.9], [-6.2, 22.4], [-0.4, 22.7], [3.6, 21.9], [6.6, 23.3], [9.6, 23.7]],
  [[-10.2, 25.2], [-7.0, 24.4], [0.2, 25.4], [4.6, 24.6], [8.0, 25.9], [10.5, 25.9]],
];

export function buildStreamers(kit: RoomKit, clear: (x: number, z: number) => number) {
  const { L, add, box, room, roomTicks, WEDGE_H } = kit;
  const r = seeded(31);
  const TOP = WEDGE_H - 0.03;
  const W = 0.075;
  const cols = [PARTY_TRIO_HEX[0], PARTY_TRIO_HEX[2]];
  const strips: number[][] = cols.map(() => []);
  /** A flat strip down `pts`, turning over `turns` times on the way: crepe never hangs flat. */
  const strip = (pts: THREE.Vector3[], turns: number, ph: number, out: number[]) => {
    const T = new THREE.Vector3();
    const A = new THREE.Vector3();
    const B = new THREE.Vector3();
    let prev: THREE.Vector3[] | null = null;
    pts.forEach((p, n) => {
      T.copy(pts[Math.min(n + 1, pts.length - 1)]).sub(pts[Math.max(n - 1, 0)]).normalize();
      A.set(-T.z, 0, T.x);
      if (A.lengthSq() < 1e-4) A.set(1, 0, 0);
      A.normalize();
      B.crossVectors(A, T);
      const th = ph + (n / (pts.length - 1)) * turns * Math.PI * 2;
      const w = A.clone().multiplyScalar(Math.cos(th) * W).addScaledVector(B, Math.sin(th) * W);
      const row = [p.clone().add(w), p.clone().sub(w)];
      if (prev) [prev[0], prev[1], row[0], prev[1], row[1], row[0]].forEach((v) => out.push(v.x, v.y, v.z));
      prev = row;
    });
  };
  const geo = (pos: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  };
  const mats = cols.map((hex) => L(hex, { side: THREE.DoubleSide, emissive: new THREE.Color(hex).multiplyScalar(0.28).getHex() }));
  const tape = L(0xe8e4d4);
  const tails: Array<{ m: THREE.Mesh; ph: number }> = [];
  RUNS.forEach((run, ri) => {
    const k = ri % cols.length;
    run.forEach(([x, z], i) => {
      box(0.12, 0.008, 0.05, tape, x, TOP + 0.01, z, r() * 3);
      // a loose end, where whoever put it up ran out
      if (clear(x, z) > 1.1 && r() < 0.45) {
        const l = 0.45 + r() * 0.6;
        const pts = Array.from({ length: 13 }, (_, n) => new THREE.Vector3(Math.sin(n * 0.6) * 0.03 * (n / 12), (-l * n) / 12, 0.02));
        const out: number[] = [];
        strip(pts, 0.6 + r() * 0.8, r() * 6, out);
        tails.push({ m: add(geo(out), mats[k], x, TOP, z, r() * 6), ph: r() * 6 });
      }
      if (!i) return;
      const [x0, z0] = run[i - 1];
      const a = new THREE.Vector3(x0, TOP, z0);
      const b = new THREE.Vector3(x, TOP, z);
      const len = a.distanceTo(b);
      // as far down as it likes, but over the train's head wherever the track goes under it
      let sag = len * (0.17 + r() * 0.13);
      for (let n = 1; n < 20; n++) {
        const u = n / 20;
        const c = clear(x0 + (x - x0) * u, z0 + (z - z0) * u);
        if (c < 0.8) sag = Math.min(sag, 0.24 / (4 * u * (1 - u)));
      }
      const pts = Array.from({ length: 33 }, (_, n) => a.clone().lerp(b, n / 32).setY(TOP - sag * 4 * (n / 32) * (1 - n / 32)));
      strip(pts, Math.round(len * 0.7) / 2 + r() * 0.3, r() * 6, strips[k]);
    });
  });
  strips.forEach((pos, k) => pos.length && add(geo(pos), mats[k], 0, 0, 0));
  roomTicks.push({ room, tick: (_d, t) => tails.forEach(({ m, ph }) => (m.rotation.x = Math.sin(t * 0.8 + ph) * 0.05)) });
}
