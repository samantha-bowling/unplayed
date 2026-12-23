import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { PARTY, PARTY_CREAM, PARTY_HEX } from '../partyArt';
import type { RoomKit } from './kit';
import { glossy, joinStill, solids } from './solid';

/**
 * What the party room's game pops out of (Sam, 2026-12-22: not a pedestal): a big tin jack-in-the-box. Its crank
 * turns while the piñata's getting it, the lid flies up, and the game's on the end of the spring.
 */
const S = 0.72;
const INK = '#1b1c22';

/** A side of the tin: a frame, and a pixel star. */
const sideTex = () =>
  canvasTexture(48, 48, (g, W, H) => {
    px(g, PARTY[3], 0, 0, W, H);
    px(g, '#c8372f', 3, 3, W - 6, H - 6);
    px(g, PARTY[0], 4, 4, W - 8, H - 8);
    const rows = ['00000100000', '00001110000', '00001110000', '11111111111', '01111111110', '00111111100', '00111111100', '01111011110', '01100000110'];
    [
      [1, INK],
      [0, PARTY_CREAM],
    ].forEach(([o, c]) => rows.forEach((row, y) => [...row].forEach((v, x) => v === '1' && px(g, c as string, 8 + x * 3 + (o as number), 11 + y * 3 + (o as number), 3, 3))));
    // rubbed corners
    [[3, 3], [W - 6, 3], [3, H - 6], [W - 6, H - 6]].forEach(([x, y]) => px(g, '#e8b030', x, y, 3, 3));
  });

export function buildJackBox(kit: RoomKit, winding: () => number) {
  const { L, add, box, group, room, roomTicks } = kit;
  const g = group(0, 0, 0, 0);
  room.remove(g);
  const side = L(0xffffff, { map: sideTex() });
  const trim = L(PARTY_HEX[3]);
  const dark = L(0x17152a);
  [0, 1, 2, 3].forEach((k) => {
    const a = (k * Math.PI) / 2;
    box(S, S, 0.03, side, Math.sin(a) * (S / 2), S / 2 + 0.04, Math.cos(a) * (S / 2), a, g);
  });
  box(S + 0.08, 0.08, S + 0.08, trim, 0, 0.04, 0, 0, g);
  box(S - 0.05, 0.02, S - 0.05, dark, 0, 0.1, 0, 0, g);
  // the lid, hinged at the back
  const lid = new THREE.Group();
  lid.position.set(0, S + 0.05, -S / 2);
  g.add(lid);
  box(S + 0.06, 0.05, S + 0.06, trim, 0, 0.02, S / 2, 0, lid);
  box(S - 0.12, 0.02, S - 0.12, L(PARTY_HEX[0]), 0, 0.05, S / 2, 0, lid);
  // the crank: what starts the room (Sam, 2026-12-23), so it's big enough for two hands, with a red ball to grab
  const crank = new THREE.Group();
  crank.position.set(S / 2 + 0.03, S * 0.56, 0);
  g.add(crank);
  const k = solids(crank);
  const steel = glossy(0xc4ccd2, { spec: 0xffffff, shine: 80, glow: 0.2 });
  const yellow = glossy(PARTY_HEX[3], { spec: 0xffffff, shine: 60, glow: 0.18 });
  k.cyl(0.15, 0.15, 0.04, yellow, 0, 0, 0, undefined, 'x');
  k.cyl(0.05, 0.05, 0.2, steel, 0.09, 0, 0, undefined, 'x');
  k.round(0.055, 0.44, 0.1, 0.027, yellow, 0.2, 0.16, 0);
  k.cyl(0.045, 0.045, 0.2, steel, 0.3, 0.33, 0, undefined, 'x');
  k.add(new THREE.SphereGeometry(0.12, 22, 16), glossy(PARTY_HEX[0], { spec: 0xffffff, shine: 70, glow: 0.18 }), 0.45, 0.33, 0);
  joinStill(crank);
  // at rest it leans toward whoever walks in
  crank.rotation.x = 0.7;
  // the spring, a meter tall as made and squashed to fit
  const coil = new THREE.CatmullRomCurve3(Array.from({ length: 73 }, (_, n) => new THREE.Vector3(Math.cos(n * 0.7) * 0.15, n / 72, Math.sin(n * 0.7) * 0.15)));
  const spring = add(new THREE.TubeGeometry(coil, 200, 0.017, 5), L(0xc8ced8), 0, 0.11, 0, 0, g);
  const plate = add(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 14), L(PARTY_HEX[1]), 0, 0.2, 0, 0, g);
  let up = false;
  let open = 0;
  let vel = 0;
  let top = 0.14;
  roomTicks.push({
    room,
    tick: (dt, t) => {
      const d = Math.min(dt, 0.05);
      const w = winding();
      crank.rotation.x += w * d * 7;
      // rattling more and more as it's wound
      g.rotation.z = w > 0.6 ? Math.sin(t * 38) * 0.012 * w : 0;
      // the lid's sprung: it overshoots and settles, and drops shut when the game's gone back in
      vel += ((up ? 1.95 : 0) - open) * 90 * d - vel * 9 * d;
      open = Math.max(0, open + vel * d);
      if (!open) vel = 0;
      lid.rotation.x = -open;
      spring.scale.y = Math.max(0.05, top - 0.11);
      plate.position.y = top;
    },
  });
  return {
    group: g,
    crank,
    /** Where the game sits before it's out, and the front of the tin for its tag. */
    from: 0.42,
    badge: [0, 0.3, S / 2 + 0.025] as [number, number, number],
    /** Each frame: how high the bottom of the game is, and whether it's out (or on its way). */
    follow: (y: number, out: boolean) => {
      up = out;
      top = out ? Math.max(0.14, y - 0.02) : 0.14;
    },
  };
}
