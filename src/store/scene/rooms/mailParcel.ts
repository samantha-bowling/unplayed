import * as THREE from 'three';
import { seeded } from '../campArt';
import { addressTex, cardTex, MAIL } from './mailPaint';
import type { RoomKit } from './kit';

/**
 * What the mail room's game comes out of (Sam, 2026-12-22: not a pedestal): a taped-up parcel. It hops about while the
 * machine runs, then its flaps burst open, packing paper flies, and the game's inside.
 */
const [W, H, D] = [1.05, 0.82, 0.9];
export function buildMailParcel(kit: RoomKit, shaking: () => number) {
  const { L, add, box, group, room, roomTicks } = kit;
  const g = group(0, 0, 0, 0);
  room.remove(g);
  const body = new THREE.Group();
  g.add(body);
  const card = L(0xffffff, { map: cardTex(), side: THREE.DoubleSide });
  const tape = L(MAIL.tape);
  [-1, 1].forEach((s) => {
    box(W, H, 0.03, card, 0, H / 2, (s * D) / 2, 0, body);
    box(0.03, H, D, card, (s * W) / 2, H / 2, 0, 0, body);
    box(0.1, 0.3, 0.006, tape, 0, H - 0.14, s * (D / 2 + 0.018), 0, body);
  });
  box(W - 0.04, 0.03, D - 0.04, L(0x5a3a1e), 0, 0.3, 0, 0, body);
  add(new THREE.PlaneGeometry(0.5, 0.33), L(0xffffff, { map: addressTex() }), -0.16, 0.44, D / 2 + 0.018, 0, body);
  // two flaps meeting under a strip of tape, which goes with one of them
  const flaps = [-1, 1].map((s) => {
    const p = new THREE.Group();
    p.position.set(0, H, (s * D) / 2);
    body.add(p);
    box(W, 0.018, D / 2, card, 0, 0, (-s * D) / 4, 0, p);
    box(0.1, 0.004, D / 2, tape, 0, 0.012, (-s * D) / 4, 0, p);
    return { p, s };
  });
  const r = seeded(52);
  const bits = Array.from({ length: 22 }, (_, i) => {
    const m = box(0.09, 0.03, 0.05, L([MAIL.cream, MAIL.rose, MAIL.foam][i % 3]), 0, 0, 0, 0, g);
    m.visible = false;
    return { m, vx: (r() - 0.5) * 2.4, vz: (r() - 0.5) * 2.4, vy: 3 + r() * 1.8, spin: (r() - 0.5) * 12 };
  });
  let out = false;
  let open = 0;
  let vel = 0;
  let burst = 9;
  roomTicks.push({
    room,
    tick: (dt, t) => {
      const s = Math.min(dt, 0.05);
      const k = shaking();
      body.rotation.z = Math.sin(t * 27) * 0.02 * k;
      body.position.y = Math.abs(Math.sin(t * 11)) * 0.04 * k;
      vel += ((out ? 1 : 0) - open) * 90 * s - vel * 8 * s;
      open += vel * s;
      flaps.forEach(({ p, s: q }) => (p.rotation.x = q * Math.max(0, open) * 2.1));
      if (burst > 3) return;
      burst += s;
      bits.forEach((b) => {
        const land = (b.vy + Math.sqrt(b.vy * b.vy + 4 * 4.2 * H)) / 8.4;
        const at = Math.min(burst, land);
        b.m.visible = burst < 2.6;
        b.m.position.set(b.vx * at * 0.6, Math.max(0.02, H + b.vy * at - 4.2 * at * at), b.vz * at * 0.6);
        b.m.rotation.set(at < land ? b.spin * at : 0, b.spin, 0);
        b.m.scale.setScalar(Math.min(1, Math.max(0.001, (2.6 - burst) * 3)));
      });
    },
  });
  return {
    group: g,
    from: 0.4,
    badge: [0.3, 0.44, D / 2 + 0.03] as [number, number, number],
    follow: (_y: number, isOut: boolean) => {
      if (isOut && !out) burst = 0;
      out = isOut;
    },
  };
}
