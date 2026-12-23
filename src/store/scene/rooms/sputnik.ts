import * as THREE from 'three';
import { sfx } from '../../engine/sfx';
import { prefersReducedMotion } from '../../engine/timeOfDay';
import { glowTex } from './partyCake';
import type { RoomKit } from './kit';
import { glossy, joinStill, solids } from './solid';

/**
 * A mini Sputnik, flying laps of the 70s room (Sam, 2026-12-23): a polished ball with four whip aerials swept back,
 * over the dance floor, round the sofa pit and home again, trailing a few sparks. It beeps to itself as it comes by;
 * click it and it beeps back and loops the loop. It hurries while a game's on its way.
 */
/** The lap, in the room: clear of the chandelier, the globes, the hanging plants, the arc lamp and the mirror ball. */
export const SPUTNIK_LAP: Array<[number, number, number]> = [
  [2.5, 2.85, 14.7],
  [0, 2.8, 14.3],
  [-2.6, 2.85, 14.9],
  [-4.2, 3.1, 17.0],
  [-4.1, 3.3, 19.6],
  [-2.4, 3.55, 21.6],
  [0, 3.3, 22.6],
  [1.7, 3.6, 21.6],
  [2.4, 3.7, 19.5],
  [3.8, 3.2, 17.7],
  [3.8, 2.95, 16.0],
];
const R = 0.14;
const TRAIL = 14;

export function buildSputnik(kit: RoomKit, running: () => boolean) {
  const { group, room, roomTicks, heroToys, you, toLocal } = kit;
  const lap = new THREE.CatmullRomCurve3(SPUTNIK_LAP.map((p) => new THREE.Vector3(...p)), true);
  lap.arcLengthDivisions = 400;
  const len = lap.getLength();
  const craft = group(...SPUTNIK_LAP[0], 0);
  // built nose along +z; `body` rolls and tumbles inside the heading
  const body = new THREE.Group();
  craft.add(body);
  const s = solids(body);
  const silver = glossy(0xd4dae0, { spec: 0xffffff, shine: 90, glow: 0.36 });
  const dark = glossy(0x6a7078, { spec: 0xffffff, shine: 60 });
  s.add(new THREE.SphereGeometry(R, 32, 22), silver, 0, 0, 0);
  s.add(new THREE.TorusGeometry(R + 0.002, 0.007, 8, 44), dark, 0, 0, 0);
  for (let k = 0; k < 12; k++) s.add(new THREE.SphereGeometry(0.007, 6, 5), dark, Math.cos((k * Math.PI) / 6) * (R - 0.004), Math.sin((k * Math.PI) / 6) * (R - 0.004), 0.024);
  [45, 135, 225, 315].forEach((deg, k) => {
    const a = (deg * Math.PI) / 180;
    const from = new THREE.Vector3(Math.cos(a) * R * 0.75, Math.sin(a) * R * 0.75, R * 0.5);
    const dir = new THREE.Vector3(Math.cos(a) * 0.42, Math.sin(a) * 0.42, -1).normalize();
    const L = k % 2 ? 0.62 : 0.7;
    const whip = s.cyl(0.0045, 0.009, L, silver, 0, 0, 0);
    whip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    whip.position.copy(from).addScaledVector(dir, L / 2);
    const foot = s.cyl(0.013, 0.022, 0.06, dark, 0, 0, 0);
    foot.quaternion.copy(whip.quaternion);
    foot.position.copy(from).addScaledVector(dir, 0.02);
  });
  joinStill(body);
  const soft = { map: glowTex(), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending };
  const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ ...soft, color: 0xffb060 }));
  beacon.position.z = R;
  craft.add(beacon);
  // easier to click than a thing its size on the wing
  const hitBall = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
  craft.add(hitBall);
  // the sparks it leaves, hanging where they were dropped
  const sparks = Array.from({ length: TRAIL }, () => {
    const p = new THREE.Sprite(new THREE.SpriteMaterial({ ...soft, color: 0xffd9a0, opacity: 0 }));
    p.scale.setScalar(0.09);
    room.add(p);
    return { p, age: 9 };
  });

  const calm = prefersReducedMotion();
  const at = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  let u = 0;
  let speed = 0.8;
  let loop = -1;
  let shine = 0;
  let near = false;
  let drop = 0;
  let next = 0;
  const beep = (level: number) => {
    sfx.sputnik(level);
    shine = 1;
  };
  heroToys.push({
    obj: hitBall,
    hit: { kind: 'note', label: 'A very small Sputnik', lines: [] },
    reach: 14,
    act: () => {
      beep(1);
      if (loop < 0) loop = 0;
    },
  });
  roomTicks.push({
    room,
    tick: (dt, t) => {
      const d = Math.min(dt, 0.1);
      speed += ((calm ? 0.4 : running() ? 1.7 : 0.8) - speed) * Math.min(1, d);
      u = (u + (speed * d) / len) % 1;
      lap.getPointAt(u, at);
      lap.getPointAt((u + 0.35 / len) % 1, ahead);
      at.y += Math.sin(t * 1.1) * 0.05;
      ahead.y += Math.sin(t * 1.1) * 0.05;
      craft.position.copy(at);
      craft.rotation.set(0, Math.atan2(ahead.x - at.x, ahead.z - at.z), 0);
      let pitch = -Math.atan2(ahead.y - at.y, 0.35);
      if (loop >= 0) {
        // once round, a small loop up and over (or a slow roll, if you'd rather things kept still)
        loop += d / 1.5;
        const a = Math.min(1, loop) * Math.PI * 2;
        if (!calm) {
          pitch -= a;
          craft.position.y += (1 - Math.cos(a)) * 0.3;
          craft.translateZ(Math.sin(a) * 0.3);
        }
        if (loop >= 1) loop = -1;
      }
      body.rotation.set(pitch, 0, t * 0.35);
      shine = Math.max(0, shine - d * 0.9);
      beacon.scale.setScalar(0.32 + shine * 0.5);
      beacon.material.opacity = 0.28 + 0.12 * Math.sin(t * 2.2) + shine * 0.6;
      // a quiet hello as it comes by
      const [px, pz] = toLocal(...you());
      const far = Math.hypot(px - at.x, pz - at.z);
      if (!near && far < 2.2) {
        near = true;
        beep(0.35);
      } else if (far > 5) near = false;
      if ((drop -= d) < 0) {
        drop = 0.16;
        const n = sparks[next++ % TRAIL];
        n.age = 0;
        n.p.position.copy(craft.position);
      }
      sparks.forEach((n) => {
        n.age += d;
        n.p.position.y -= d * 0.05;
        n.p.material.opacity = Math.max(0, 0.5 * (1 - n.age / 2));
      });
    },
  });
  return craft;
}
