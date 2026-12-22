import * as THREE from 'three';
import { PARTY_QUIET } from '../partyArt';
import { glowTex } from './partyCake';
import type { RoomKit } from './kit';

/**
 * The party room's lighting (Sam, 2026-12-22): lights down for the screens and the neon, and a party light on the
 * ceiling throwing its colors round the room. No new lamps: the spots are painted on whatever they land on.
 */
/** How far down the house lights go. */
export const PARTY_DIM = 0.52;
const WASH = [0xff6ac0, 0x6a8cff, 0x9a6aff, 0x4ad0ff].map((h) => new THREE.Color(h));
/** The ceiling light's color: drifting between pink, blue, violet and cyan. */
export const partyWash = (t: number, c: THREE.Color) => {
  const u = (t / 7) % 4;
  const k = Math.floor(u);
  const e = u - k;
  c.copy(WASH[k]).lerp(WASH[(k + 1) % 4], e * e * (3 - 2 * e));
};

/** A turning dome of colored lenses hung at `at`, and its spots going round the floor and walls. */
export function buildPartyLight(kit: RoomKit, at: [number, number, number]) {
  const { L, add, box, room, roomTicks, SHOP_Z, APOTHEM_OUT, lampLevel } = kit;
  const [px, py, pz] = at;
  box(0.05, 0.4, 0.05, L(0x2a2c34), px, py + 0.3, pz);
  add(new THREE.CylinderGeometry(0.2, 0.24, 0.12, 16), L(0x2a2c34), px, py + 0.1, pz);
  const dome = new THREE.Group();
  dome.position.set(px, py, pz);
  room.add(dome);
  add(new THREE.SphereGeometry(0.21, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), L(0x15161c), 0, 0.04, 0, 0, dome);
  const dirs: THREE.Vector3[] = [];
  [
    [0.35, 9],
    [0.7, 11],
    [1.05, 9],
    [1.35, 5],
  ].forEach(([down, n], ring) => {
    for (let k = 0; k < n; k++) {
      const a = ((k + ring * 0.37) / n) * Math.PI * 2;
      dirs.push(new THREE.Vector3(Math.cos(a) * Math.cos(down), -Math.sin(down), Math.sin(a) * Math.cos(down)));
    }
  });
  const lens = new THREE.SphereGeometry(0.036, 7, 5);
  dirs.forEach((d, i) => add(lens, new THREE.MeshBasicMaterial({ color: PARTY_QUIET.light[i % PARTY_QUIET.light.length], fog: false }), d.x * 0.2, 0.04 + d.y * 0.2, d.z * 0.2, 0, dome));
  // the spots: each one's ray against the floor and the four walls, laid on whichever it meets first
  const spots = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0.8 }),
    dirs.length,
  );
  spots.frustumCulled = false;
  spots.renderOrder = 2;
  room.add(spots);
  const c = new THREE.Color();
  dirs.forEach((_, i) => spots.setColorAt(i, c.setHex(PARTY_QUIET.light[i % PARTY_QUIET.light.length])));
  const [ca, sa] = [Math.cos(Math.PI / 8), Math.sin(Math.PI / 8)];
  const planes: Array<[THREE.Vector3, number]> = [
    [new THREE.Vector3(0, 1, 0), 0.03],
    [new THREE.Vector3(-ca, 0, sa), 0.09],
    [new THREE.Vector3(ca, 0, sa), 0.09],
    [new THREE.Vector3(0, 0, -1), -APOTHEM_OUT + 0.06],
    [new THREE.Vector3(0, 0, 1), SHOP_Z + 0.2],
  ];
  const P = new THREE.Vector3(px, py, pz);
  const o = new THREE.Object3D();
  const d = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const place = (t: number) => {
    dome.rotation.y = -t * 0.35;
    dirs.forEach((d0, i) => {
      d.copy(d0).applyAxisAngle(up, -t * 0.35);
      let best = Infinity;
      let n = planes[0][0];
      planes.forEach(([nn, off]) => {
        const dn = d.dot(nn);
        if (dn > -1e-4) return;
        const s = (off - P.dot(nn)) / dn;
        if (s > 0 && s < best) [best, n] = [s, nn];
      });
      o.position.copy(P).addScaledVector(d, best);
      o.up.set(0, n.y ? 0 : 1, n.y ? 1 : 0);
      o.lookAt(o.position.x + n.x, o.position.y + n.y, o.position.z + n.z);
      o.scale.setScalar(0.35 + best * 0.085);
      o.updateMatrix();
      spots.setMatrixAt(i, o.matrix);
    });
    spots.instanceMatrix.needsUpdate = true;
  };
  place(0);
  roomTicks.push({
    room,
    tick: (_d, t) => {
      (spots.material as THREE.MeshBasicMaterial).opacity = 0.85 * (lampLevel() / PARTY_DIM);
      place(t);
    },
  });
}

/** What a screen throws on the desk and the air in front of it. `mon` is the monitor's group, its glass to +z. */
export function screenGlow(kit: Pick<RoomKit, 'add'>, mon: THREE.Object3D, hex: number) {
  const map = glowTex();
  const c = new THREE.Color(hex).lerp(new THREE.Color(0x9ab4ff), 0.35);
  const m = kit.add(new THREE.PlaneGeometry(1.0, 0.7), new THREE.MeshBasicMaterial({ map, color: c, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0.45 }), 0, 0.031, 0.42, 0, mon);
  m.rotation.x = -Math.PI / 2;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: c, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0.4 }));
  halo.position.set(0, 0.27, 0.24);
  halo.scale.set(1.0, 0.8, 1);
  mon.add(halo);
}
