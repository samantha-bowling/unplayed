import * as THREE from 'three';
import { loadProp } from '../engine/props';
import { canvasTexture, px } from '../engine/textures';
import { sfx } from '../engine/sfx';
import type { StoreItem } from '../data/inventory';
import type { Toy } from './backlogToys';

/**
 * Sam's marble statue, right of the Great Library's door: a woman, chin on her hand, thinking it over. She's
 * deciding what to play next. Click her and she grinds round on her drum to face you and names one of your sealed
 * games; walk off and she turns back to the room to think about it some more.
 */
export const STATUE_R = 0.62;
const DRUM_H = 0.42;
const TALL = 2.55;
const BUSY = 1.9; // how long the turn takes, in seconds

const OPENERS = [
  "She's been deciding what to play since 1893.",
  'Marble. Very patient. Terrible at picking.',
  "She does this. Don't make it a thing.",
];

/** What SAM says she's settled on: a sealed game, or nothing when there's none left to pick. */
export function verdict(sealed: Array<{ title: string }>, n: number, pick = Math.random()): string[] {
  const game = sealed[Math.min(sealed.length - 1, Math.floor(pick * sealed.length))];
  if (!game) return ["She's got nothing. You've played everything. Weird."];
  return [OPENERS[n % OPENERS.length], `Today she's leaning toward ${game.title}.`];
}

export function libraryStatue(o: { x: number; z: number; sealed: StoreItem[]; gold: THREE.Material }) {
  const group = new THREE.Group();
  group.position.set(o.x, 0, o.z);
  const rest = Math.atan2(-o.x, -o.z); // toward the middle of the Rotunda
  let alive = true;

  // the drum: two courses of dark green marble with a brass band, and her name on it
  const stone = canvasTexture(128, 64, (g, w, h) => {
    px(g, '#22403a', 0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = i % 4 ? 'rgba(120,170,150,.22)' : 'rgba(220,235,225,.35)';
      g.lineWidth = i % 4 ? 1 : 0.7;
      const x = (i * 53) % w;
      const y = (i * 29) % h;
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(x + 9, y + 6, x + 12, y - 8, x + 26, y + ((i * 7) % 12) - 4);
      g.stroke();
    }
  });
  stone.wrapS = THREE.RepeatWrapping;
  stone.repeat.set(2, 1);
  const stoneM = new THREE.MeshLambertMaterial({ map: stone });
  const geos: THREE.BufferGeometry[] = [];
  const ring = (r0: number, r1: number, h: number, y: number, m: THREE.Material) => {
    const g = new THREE.CylinderGeometry(r0, r1, h, 32);
    geos.push(g);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = y + h / 2;
    group.add(mesh);
  };
  ring(STATUE_R, STATUE_R + 0.02, 0.1, 0, stoneM);
  ring(STATUE_R - 0.05, STATUE_R - 0.05, DRUM_H - 0.14, 0.1, stoneM);
  ring(STATUE_R - 0.03, STATUE_R - 0.03, 0.03, DRUM_H - 0.07, o.gold);
  ring(STATUE_R - 0.02, STATUE_R - 0.02, 0.04, DRUM_H - 0.04, stoneM);
  const nameTex = canvasTexture(256, 52, (g, w, h) => {
    px(g, '#8a6420', 0, 0, w, h);
    px(g, '#e2b04a', 3, 3, w - 6, h - 6);
    g.fillStyle = '#3a2608';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 28px Georgia, serif';
    g.fillText('STILL DECIDING', w / 2, h / 2 + 1, w - 20);
  });
  // bent to the drum, so it neither floats off it nor sinks in
  const arc = 0.84 / (STATUE_R - 0.04);
  const plateG = new THREE.CylinderGeometry(STATUE_R - 0.04, STATUE_R - 0.04, 0.168, 14, 1, true, -arc / 2, arc);
  geos.push(plateG);
  const plateM = new THREE.MeshLambertMaterial({ map: nameTex });
  const plate = new THREE.Mesh(plateG, plateM);
  plate.position.y = 0.22;
  plate.rotation.y = rest;
  group.add(plate);

  const turning = new THREE.Group();
  turning.position.y = DRUM_H;
  turning.rotation.y = rest;
  group.add(turning);
  loadProp(`${import.meta.env.BASE_URL}models/props/library-statue.glb`, { place: { at: [0, 0], height: TALL }, tint: 0xffffff }).then((m) => {
    if (m && alive) turning.add(m);
  });

  let from = rest;
  let to = rest;
  let k = 1;
  let asked = 0;
  let you = { x: 0, z: 0 };
  const face = (yaw: number) => {
    from = turning.rotation.y;
    to = from + Math.atan2(Math.sin(yaw - from), Math.cos(yaw - from)); // the short way round
    k = 0;
    sfx.grind(BUSY);
  };
  const lines: string[] = [];
  const toy: Toy = {
    obj: group,
    hit: { kind: 'note', label: 'Statue, still deciding', lines },
    reach: 4,
    act: () => {
      face(Math.atan2(you.x - o.x, you.z - o.z));
      lines.splice(0, lines.length, ...verdict(o.sealed, asked++));
    },
  };
  return {
    group,
    toy,
    /** `x`, `z`: where you are, from the middle of the Rotunda. */
    update(dt: number, x: number, z: number) {
      you = { x, z };
      if (k < 1) {
        k = Math.min(1, k + dt / BUSY);
        turning.rotation.y = from + (to - from) * k * k * (3 - 2 * k);
      } else if (Math.abs(to - rest) > 0.01 && Math.hypot(x - o.x, z - o.z) > 5) face(rest);
    },
    dispose() {
      alive = false;
      geos.forEach((g) => g.dispose());
      [stoneM, plateM].forEach((m) => m.dispose());
      [stone, nameTex].forEach((t) => t.dispose());
    },
  };
}
