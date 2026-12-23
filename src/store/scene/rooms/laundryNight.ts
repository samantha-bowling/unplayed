import * as THREE from 'three';
import { neonWordTexture } from '../../engine/neon';
import { prefersReducedMotion } from '../../engine/timeOfDay';
import { nightStreetTex, rainTex } from '../laundryArt';
import { glowTex } from './partyCake';
import type { RoomKit } from './kit';

/**
 * The laundromat at 2 AM (Sam, 2026-12-22): two shop windows onto a wet street, the neon in them, and strip lights,
 * one of them on its way out. The neon takes its words in turn now and then, like a sign does; nothing blinks
 * faster than about once a second, and it all just stays lit for players who ask for less motion.
 */
const RED = 0xff4a6a;
const BLUE = 0x4ac8ff;

export function buildLaundryNight(kit: RoomKit) {
  const { APOTHEM_OUT, L, WEDGE_H, add, box, group, room, roomTicks } = kit;
  const still = prefersReducedMotion();
  const halo = glowTex();
  const glowM = (hex: number, opacity: number) => new THREE.MeshBasicMaterial({ map: halo, color: hex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity });
  kit.lampLit({ depth: 0.42, dark: 0x16262e, house: 0xb4dcdc, wash: (_t, c) => void c.setHex(0xb8d8d2) });
  /** A glow lying on the floor. */
  const spill = (hex: number, x: number, z: number, s: number, o: number) => {
    const m = add(new THREE.PlaneGeometry(s, s), glowM(hex, o), x, 0.02, z);
    m.rotation.x = -Math.PI / 2;
    return m.material as THREE.MeshBasicMaterial;
  };

  // ---- the windows
  const [W, H, Y0] = [6.2, 2.75, 1.15];
  const frame = L(0x8d979a);
  const rain = rainTex();
  rain.repeat.set(W / 1.6, H / 1.6);
  const rainM = new THREE.MeshBasicMaterial({ map: rain, transparent: true, depthWrite: false, fog: false });
  /** Each sign: its words, each with how lit it is, and what they throw round them. */
  const signs = [
    { s: 1, hex: RED, tube: 'rgba(255,60,80,0.95)', core: '#ffe0e4', words: [['OPEN', -1.1, 1.9], ['24 HRS', 1.0, 2.1]] },
    { s: -1, hex: BLUE, tube: 'rgba(80,210,255,0.95)', core: '#e8fbff', words: [['WASH', -1.9, 1.8], ['DRY', 0, 1.8], ['FOLD', 1.9, 1.8]] },
  ].map(({ s, hex, tube, core, words }) => {
    const x = s * 6.6;
    const g = group(x, Y0 + H / 2, APOTHEM_OUT - 0.06, Math.PI);
    add(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: nightStreetTex(s + 5), fog: false }), 0, 0, 0, 0, g);
    add(new THREE.PlaneGeometry(W, H), rainM, 0, 0, 0.01, 0, g);
    [-1, 1].forEach((k) => {
      box(0.1, H + 0.2, 0.14, frame, (k * (W + 0.1)) / 2, 0, 0.04, 0, g);
      box(W + 0.3, 0.1, 0.14, frame, 0, (k * (H + 0.1)) / 2, 0.04, 0, g);
    });
    [-W / 6, W / 6].forEach((u) => box(0.05, H, 0.08, frame, u, 0, 0.03, 0, g));
    box(W + 0.3, 0.05, 0.3, frame, 0, -H / 2 - 0.12, 0.12, 0, g);
    const lit = words.map(([t, u, w]) => {
      const m = new THREE.MeshBasicMaterial({ map: neonWordTexture(t as string, { color: tube, core, width: 11 }, { w: 360, h: 128 }), transparent: true, depthWrite: false, fog: false });
      add(new THREE.PlaneGeometry(w as number, ((w as number) * 128) / 360), m, u as number, 0.72, 0.2, 0, g);
      // the sign hangs on two chains from the window's head
      [-0.3, 0.3].forEach((k) => box(0.012, 0.42, 0.012, frame, (u as number) + k * (w as number), H / 2 - 0.2, 0.2, 0, g));
      return m;
    });
    const back = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: hex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0.3 }));
    back.position.set(x, 3.2, 26.6);
    back.scale.setScalar(5);
    room.add(back);
    const thrown = [spill(hex, x, 24.6, 7, 0.35), back.material].map((m) => ({ m, full: m.opacity }));
    return { lit, thrown, level: lit.map(() => 1), wait: s > 0 ? 9 : 16, r: -1 };
  });

  // ---- strip lights, in rows front to back; one of them's on its way out
  const housing = L(0xc4ccca);
  const good = new THREE.MeshBasicMaterial({ color: 0xe6fff4, fog: false });
  const bad = good.clone();
  const BAD = 3;
  let badSpill: THREE.MeshBasicMaterial | null = null;
  (
    [[-3, 15.6], [0, 16.4], [3, 15.6], [-4.6, 19.6], [4.6, 19.6], [0, 19.6], [-6.4, 23.4], [6.4, 23.4]] as Array<[number, number]>
  ).forEach(([x, z], i) => {
    box(0.34, 0.07, 1.9, housing, x, WEDGE_H - 0.06, z);
    [-0.08, 0.08].forEach((d) => box(0.05, 0.05, 1.8, i === BAD ? bad : good, x + d, WEDGE_H - 0.12, z));
    const m = spill(0xbff0e0, x, z, 4, i === BAD ? 0.2 : 0.3);
    if (i === BAD) badSpill = m;
  });

  let glowing = 1;
  roomTicks.push({
    room,
    tick: (dt, t) => {
      rain.offset.y = (t * 0.55) % 1;
      if (still) return;
      const d = Math.min(dt, 0.1);
      // the tube: fine for a while, then it drops out and struggles back
      const u = t % 11;
      const want = u > 8.2 && u < 8.6 ? 0.2 : u > 9.6 && u < 10.5 ? 0.3 : 1;
      glowing += (want - glowing) * Math.min(1, d * 18);
      bad.color.setHex(0xe6fff4).multiplyScalar(glowing);
      if (badSpill) badSpill.opacity = 0.2 * glowing;
      // the signs: a word at a time, twice through
      signs.forEach((s) => {
        const n = s.lit.length;
        if (s.r < 0) {
          if ((s.wait -= d) <= 0) s.r = 0;
        } else if ((s.r += d) > n * 1.1 * 2) {
          s.r = -1;
          s.wait = 18;
        }
        s.lit.forEach((m, i) => {
          const on = s.r < 0 || Math.floor(s.r / 1.1) % n === i ? 1 : 0.12;
          s.level[i] += (on - s.level[i]) * Math.min(1, d * (on > s.level[i] ? 22 : 12));
          m.opacity = s.level[i];
        });
        const k = s.level.reduce((a, b) => a + b, 0) / n;
        s.thrown.forEach(({ m, full }) => (m.opacity = full * k));
      });
    },
  });
}
