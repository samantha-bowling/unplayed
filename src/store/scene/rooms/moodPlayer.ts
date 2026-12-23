import * as THREE from 'three';
import { canvasTexture } from '../../engine/textures';
import type { RoomKit } from './kit';

/** The height of the coffee table's top inside the pedestal's group (the game floats a hand above the record). */
export const PLAYER_BASE = 0.785;
const [W, H, D] = [0.62, 0.1, 0.46];

const discTex = () =>
  canvasTexture(128, 128, (g, w) => {
    const c = w / 2;
    const ring = (r: number, hex: string) => {
      g.fillStyle = hex;
      g.beginPath();
      g.arc(c, c, r, 0, 7);
      g.fill();
    };
    ring(64, '#17120f');
    for (let r = 61; r > 26; r -= 3) ring(r, r % 2 ? '#241c18' : '#17120f');
    // the light catching the grooves, two wedges of it, so you can see it turn
    g.fillStyle = 'rgba(255,190,130,0.28)';
    [0.4, 0.4 + Math.PI].forEach((a) => {
      g.beginPath();
      g.moveTo(c, c);
      g.arc(c, c, 61, a, a + 0.5);
      g.fill();
    });
    ring(23, '#e0702a');
    ring(16, '#e8b03a');
    g.fillStyle = '#4a2414';
    g.fillRect(c - 12, c - 8, 24, 3);
    g.fillRect(c - 9, c + 6, 18, 2);
    ring(2, '#17120f');
  });

/**
 * What the 70s room's game comes up off (Sam, 2026-12-22: not a pedestal): a record player on the coffee table. A run
 * lifts its smoked cover and drops the needle; the record turns, and the game rises off it. `run` is how far into a
 * run it is (s), or below zero.
 */
export function buildMoodPlayer(kit: RoomKit, run: () => number, reveal: number) {
  const { L, add, box, group, room, roomTicks } = kit;
  const stand = group(0, 0, 0, 0);
  room.remove(stand);
  const g = new THREE.Group();
  g.position.y = PLAYER_BASE;
  stand.add(g);
  g.scale.setScalar(1.3);
  const y = 0;
  const wood = L(0x8a5228, { emissive: 0x1c0e06 });
  const metal = L(0xd8d0c4, { emissive: 0x2a241e });
  box(W, H - 0.02, D, wood, 0, y + 0.02 + (H - 0.02) / 2, 0, 0, g);
  box(W - 0.05, 0.02, D - 0.05, L(0x1c1410), 0, y + 0.01, 0, 0, g);
  box(W - 0.03, 0.008, D - 0.03, L(0xe8dcc4), 0, y + H + 0.004, 0, 0, g);
  // the platter and its record
  const top = y + H + 0.008;
  const platter = new THREE.Group();
  platter.position.set(-0.04, top, 0);
  g.add(platter);
  add(new THREE.CylinderGeometry(0.195, 0.2, 0.02, 32), metal, 0, 0.01, 0, 0, platter);
  const disc = add(new THREE.CircleGeometry(0.185, 40), L(0xffffff, { map: discTex(), emissive: 0x181008 }), 0, 0.024, 0, 0, platter);
  disc.rotation.x = -Math.PI / 2;
  // the arm on its post, and two knobs
  const arm = new THREE.Group();
  arm.position.set(0.25, top + 0.045, -0.14);
  g.add(arm);
  add(new THREE.CylinderGeometry(0.026, 0.03, 0.05, 14), metal, 0.25, top + 0.025, -0.14, 0, g);
  box(0.012, 0.012, 0.25, metal, 0, 0, 0.11, 0, arm);
  box(0.028, 0.02, 0.045, L(0x2a201a), 0, -0.006, 0.245, 0, arm);
  box(0.03, 0.03, 0.04, metal, 0, 0, -0.03, 0, arm);
  [0.1, 0.17].forEach((z) => add(new THREE.CylinderGeometry(0.018, 0.02, 0.018, 12), wood, 0.255, top + 0.009, z, 0, g));
  // the smoked cover, hinged along the back
  const lid = new THREE.Group();
  lid.position.set(0, top, -D / 2 + 0.01);
  g.add(lid);
  const smoke = new THREE.MeshLambertMaterial({ color: 0x5a3c30, emissive: 0x2a1810, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide });
  box(W - 0.02, 0.1, D - 0.02, smoke, 0, 0.05, D / 2 - 0.01, 0, lid);
  box(W - 0.02, 0.006, 0.008, metal, 0, 0.002, D - 0.02, 0, lid);
  let out = false;
  let open = 0;
  let spin = 0;
  let swing = 0;
  roomTicks.push({
    room,
    tick: (dt) => {
      const d = Math.min(dt, 0.05);
      const r = run();
      const on = r >= 0;
      open += ((on || out ? 1 : 0) - open) * Math.min(1, d * 3.2);
      lid.rotation.x = -open * 1.25;
      // the needle goes over once the cover's up, and comes back as the game rises
      const want = on && r > 1.0 && r < reveal ? 1 : 0;
      swing += (want - swing) * Math.min(1, d * 3);
      arm.rotation.y = -0.08 - swing * 0.62;
      arm.rotation.x = Math.sin(swing * Math.PI) * -0.12 + (swing > 0.97 ? 0.02 : 0);
      spin += ((on ? 3.5 : out ? 0.7 : 0) - spin) * Math.min(1, d * 1.6);
      platter.rotation.y -= spin * d;
    },
  });
  return {
    group: stand,
    from: PLAYER_BASE + H + 0.1,
    badge: [0, PLAYER_BASE + 0.11, D / 2 + 0.2] as [number, number, number],
    follow: (_y: number, isOut: boolean) => void (out = isOut),
  };
}
