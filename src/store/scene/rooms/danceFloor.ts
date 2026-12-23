import * as THREE from 'three';
import { sfx } from '../../engine/sfx';
import { canvasTexture } from '../../engine/textures';
import { prefersReducedMotion } from '../../engine/timeOfDay';
import { glowTex } from './partyCake';
import type { RoomKit } from './kit';
import { glossy, joinStill, solids } from './solid';

/**
 * The 70s room's foyer (Sam, 2026-12-23: it felt "a bit flat"; from the mockups, the light-up dance floor): glass
 * tiles in a brass frame, in the room's own colors. They idle low, each drifting on its own slow turn. The one you
 * step on lights up and sounds a note, and every tile you've been on stays a little brighter; light all of them and
 * the whole floor celebrates. Bob and the inchworm light it too, without a sound. While a game's on its way, slow
 * rings of light roll out from the middle. Nothing here flashes.
 */
const S = 0.56;
const [NX, NZ] = [7, 5];
const N = NX * NZ;
const COLORS = [0xff7a2a, 0xffc23a, 0xb4c23a, 0xff5440, 0xffc98a];
const [IDLE, SEEN, FULL] = [0.5, 0.74, 1.3];

export const DANCE_FLOOR = { x: 0, z: 14.95, w: NX * S + 0.16, d: NZ * S + 0.16 };

export function buildDanceFloor(kit: RoomKit, o: { bob: THREE.Object3D; running: () => boolean }) {
  const { group, room, roomTicks } = kit;
  const g = group(DANCE_FLOOR.x, 0, DANCE_FLOOR.z, 0);
  // the frame: a low brass tray, a darker lip round it so it sits into the parquet
  {
    const tray = new THREE.Group();
    g.add(tray);
    const s = solids(tray);
    s.round(DANCE_FLOOR.w + 0.08, 0.02, DANCE_FLOOR.d + 0.08, 0.008, glossy(0x3a2214), 0, 0.01, 0);
    s.round(DANCE_FLOOR.w, 0.04, DANCE_FLOOR.d, 0.015, glossy(0xc89a58, { spec: 0xffe0a8, shine: 50, glow: 0.2 }), 0, 0.022, 0);
    joinStill(tray);
  }
  // the tiles: brightest in the middle, where the bulb is
  const glass = canvasTexture(32, 32, (c) => {
    const r = c.createRadialGradient(16, 16, 2, 16, 16, 23);
    r.addColorStop(0, '#ffffff');
    r.addColorStop(1, '#8c8c8c');
    c.fillStyle = r;
    c.fillRect(0, 0, 32, 32);
    c.fillStyle = 'rgba(255,255,255,0.22)';
    for (let k = 4; k < 32; k += 6) c.fillRect(k, 0, 1, 32);
    c.strokeStyle = '#6e6e6e';
    c.strokeRect(0.5, 0.5, 31, 31);
  });
  const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(S - 0.035, 0.02, S - 0.035), new THREE.MeshBasicMaterial({ map: glass, fog: false }), N);
  // each one's light on the air just over it
  const halos = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(S * 2.3, S * 2.3).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }),
    N,
  );
  const m4 = new THREE.Matrix4();
  const at = (i: number): [number, number] => [((i % NX) - (NX - 1) / 2) * S, (Math.floor(i / NX) - (NZ - 1) / 2) * S];
  const hue = Array.from({ length: N }, (_, i) => {
    const [a, b] = [i % NX, Math.floor(i / NX)];
    return new THREE.Color(COLORS[(a * 2 + b * 3 + ((a * b) % 3)) % COLORS.length]);
  });
  for (let i = 0; i < N; i++) {
    const [x, z] = at(i);
    tiles.setMatrixAt(i, m4.makeTranslation(x, 0.04, z));
    halos.setMatrixAt(i, m4.makeTranslation(x, 0.062 + i * 0.0004, z));
  }
  halos.renderOrder = 1;
  g.add(tiles, halos);

  const calm = prefersReducedMotion();
  const level = new Float32Array(N).fill(IDLE);
  const seen = new Set<number>();
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  /** The tile under a spot in the world, or -1. `keep` hangs on to the one you're on till you're clearly off it. */
  const under = (wx: number, wz: number, keep = -1) => {
    g.worldToLocal(p.set(wx, 0, wz));
    if (keep >= 0) {
      const [kx, kz] = at(keep);
      if (Math.abs(p.x - kx) < S / 2 + 0.05 && Math.abs(p.z - kz) < S / 2 + 0.05) return keep;
    }
    const [a, b] = [Math.floor(p.x / S + NX / 2), Math.floor(p.z / S + NZ / 2)];
    return a < 0 || a >= NX || b < 0 || b >= NZ ? -1 : b * NX + a;
  };
  let on = -1;
  let party = -1;
  let look = 0;
  const worm = new Set<number>();
  roomTicks.push({
    room,
    tick: (dt, t) => {
      const d = Math.min(dt, 0.1);
      const step = under(...kit.you(), on);
      if (step !== on) {
        on = step;
        if (on >= 0) {
          // up the scale to the right and away from the door, so a walk across it is a tune
          sfx.tile((NX - 1 - (on % NX)) + Math.floor(on / NX));
          if (party < 0) seen.add(on);
          if (seen.size === N) {
            seen.clear();
            party = 0;
            sfx.twinkle();
          }
        }
      }
      if (party >= 0 && (party += d) > 6) party = -1;
      // Bob, and (a few times a second is plenty) the inchworm
      const bob = o.bob.parent ? (o.bob.getWorldPosition(p), under(p.x, p.z)) : -1;
      if ((look -= d) < 0) {
        look = 0.2;
        worm.clear();
        for (let i = 0; i < N; i++) {
          const [x, z] = at(i);
          g.localToWorld(p.set(x, 0, z));
          if (kit.wormNear(p.x, p.z, S * 0.6)) worm.add(i);
        }
      }
      const run = o.running();
      for (let i = 0; i < N; i++) {
        const [x, z] = at(i);
        let want = (seen.has(i) ? SEEN : IDLE) + (calm ? 0 : 0.09 * Math.sin(t * 0.8 + i * 2.4));
        if (run || party >= 0) want = Math.max(want, calm ? 0.75 : 0.55 + 0.45 * Math.sin(t * (party >= 0 ? 3.4 : 2.6) - Math.hypot(x, z) * 2.6));
        if (i === on || i === bob || worm.has(i)) want = FULL;
        level[i] += (want - level[i]) * (1 - Math.exp(-d * (want > level[i] ? 14 : 2.2)));
        tiles.setColorAt(i, c.copy(hue[i]).multiplyScalar(level[i]));
        halos.setColorAt(i, c.copy(hue[i]).multiplyScalar(Math.max(0, level[i] - 0.5) * 0.6));
      }
      tiles.instanceColor!.needsUpdate = true;
      halos.instanceColor!.needsUpdate = true;
    },
  });
  // (their colors have to be there before the first frame, or the shader's built without them)
  for (let i = 0; i < N; i++) {
    tiles.setColorAt(i, c.copy(hue[i]).multiplyScalar(IDLE));
    halos.setColorAt(i, c.setScalar(0));
  }
}
