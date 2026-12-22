import * as THREE from 'three';
import { prefersReducedMotion } from '../../engine/timeOfDay';
import { neonWordsTex, PARTY, PARTY_HEX } from '../partyArt';
import type { RoomKit } from './kit';

/**
 * LET'S PARTY UP, in neon, wired like a restaurant's open sign (Sam, 2026-12-22): it stays lit, and every so often
 * runs a little sequence: spells itself out, goes a word at a time, sweeps, or swaps its two lines. It does the
 * swapping whenever the piñata bursts. Nothing in it blinks faster than about once a second, and it only stays lit for
 * players who ask for less motion.
 */
type Letter = { word: number; i: number };
const WORDS = ["LET'S", 'PARTY', 'UP'];
export const NEON_LETTERS: Letter[] = WORDS.flatMap((w, word) => [...w].map(() => ({ word, i: 0 }))).map((l, i) => ({ ...l, i }));
const N = NEON_LETTERS.length;

export type NeonShow = { len: number; lit: (r: number, l: Letter) => boolean };
const STEP = 0.17;
const spelled = N * STEP;
export const NEON_SHOWS: Record<'spell' | 'words' | 'sweep' | 'swap', NeonShow> = {
  // dark, a letter at a time till it's all there, then off and on again twice
  spell: { len: 0.5 + spelled + 3.0, lit: (r, l) => r > 0.5 + l.i * STEP && !((r > 1.3 + spelled && r < 1.8 + spelled) || (r > 2.4 + spelled && r < 2.9 + spelled)) },
  // LET'S, PARTY, UP, each on its own, twice round, then all three
  words: { len: 4.6, lit: (r, l) => r > 4.2 || (r < 3.9 && Math.floor(r / 0.65) % 3 === l.word) },
  // a gap runs along it, twice
  sweep: { len: 4.4, lit: (r, l) => Math.abs((r % 2.2) / 0.13 - 2 - l.i) > 1.6 },
  // the two lines take turns
  swap: { len: 4.8, lit: (r, l) => Math.floor(r / 0.6) % 2 === (l.word === 0 ? 0 : 1) },
};
const ORDER = ['spell', 'sweep', 'words', 'swap'] as const;
/** What an unlit tube shows. */
const OFF = 0.1;

export function buildPartyNeon(kit: RoomKit, x: number, z: number, burst: () => boolean) {
  const { L, add, box, room, roomTicks, APOTHEM_OUT } = kit;
  const steel = L(0x8a8f99);
  const H = 1.7;
  const level = NEON_LETTERS.map(() => 1);
  const line = (words: Array<[string, string]>, cw: number, y: number, first: number) => {
    const w = (H * cw) / 330;
    const map = neonWordsTex(words, "'Space Grotesk', 'Arial Black', sans-serif", cw, 330);
    const n = words.reduce((a, [t]) => a + t.length, 0);
    // a strip with two columns to a letter, so each has its own brightness and they blend only in the gaps
    const geo = new THREE.PlaneGeometry(w, H, n * 2 - 1, 1);
    const cols = n * 2;
    const color = new THREE.BufferAttribute(new Float32Array(cols * 2 * 3).fill(1), 3);
    geo.setAttribute('color', color);
    const m = add(geo, new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), x, y, z, Math.PI);
    m.renderOrder = 2;
    [-0.3, 0.3].forEach((f) => box(0.035, 0.035, 0.36, steel, x + f * w, y + 0.2, APOTHEM_OUT - 0.22));
    let laid: unknown = null;
    return () => {
      // (the letters move when the sign's font arrives)
      const at = map.userData.letters as Array<[number, number]>;
      if (at !== laid) {
        laid = at;
        for (let c = 0; c < cols; c++) {
          const [a, b] = at[c >> 1];
          const pad = (b - a) * 0.06;
          const u = c === 0 ? 0 : c === cols - 1 ? 1 : c % 2 ? b - pad : a + pad;
          [c, c + cols].forEach((v) => {
            geo.attributes.position.setX(v, (u - 0.5) * w);
            geo.attributes.uv.setX(v, u);
          });
        }
        geo.attributes.position.needsUpdate = geo.attributes.uv.needsUpdate = true;
      }
      for (let c = 0; c < cols; c++) {
        const k = level[first + (c >> 1)];
        color.setXYZ(c, k, k, k);
        color.setXYZ(c + cols, k, k, k);
      }
      color.needsUpdate = true;
    };
  };
  const lines = [line([[WORDS[0], PARTY[3]]], 900, 3.42, 0), line([[WORDS[1], PARTY[1]], [WORDS[2], PARTY[0]]], 1500, 2.28, WORDS[0].length)];
  // what PARTY and UP throw on the floor goes with them
  const pools = ([[1, x + 1.6, PARTY_HEX[1]], [2, x - 2.0, PARTY_HEX[0]]] as const).map(([word, px, hex]) => {
    const mat = kit.pool(px, z - 1.3, 2.0, hex, 0.3).material as THREE.MeshBasicMaterial;
    return { word, mat, full: mat.opacity };
  });
  lines.forEach((f) => f());

  const still = prefersReducedMotion();
  let show: NeonShow | null = null;
  let r = 0;
  let wait = 4;
  let next = 0;
  let was = false;
  roomTicks.push({
    room,
    tick: (dt) => {
      const d = Math.min(dt, 0.1);
      const b = burst();
      if (!still) {
        if (b && !was) [show, r] = [NEON_SHOWS.swap, 0];
        else if (show) {
          r += d;
          if (r >= show.len) [show, wait] = [null, 14 + (next % 3) * 4];
        } else if ((wait -= d) <= 0) [show, r] = [NEON_SHOWS[ORDER[next++ % ORDER.length]], 0];
      }
      was = b;
      NEON_LETTERS.forEach((l, i) => {
        const want = !show || show.lit(r, l) ? 1 : OFF;
        // on quick, off a little slower, like the gas does
        level[i] += (want - level[i]) * Math.min(1, d * (want > level[i] ? 26 : 14));
      });
      lines.forEach((f) => f());
      pools.forEach((p) => {
        const mine = NEON_LETTERS.filter((l) => l.word === p.word);
        p.mat.opacity = (p.full * mine.reduce((a, l) => a + level[l.i], 0)) / mine.length;
      });
    },
  });
}
