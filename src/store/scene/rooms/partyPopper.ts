import * as THREE from 'three';
import { sfx } from '../../engine/sfx';
import { canvasTexture } from '../../engine/textures';
import { seeded } from '../campArt';
import { PARTY_CREAM, PARTY_TRIO, PARTY_TRIO_HEX } from '../partyArt';
import type { RoomKit } from './kit';

type G = CanvasRenderingContext2D;
const W = 288;
const H = 216;
/** Where the popper's mouth is on the sticker, and the way it points (radians, y down). */
const MOUTH: [number, number] = [178, 128];
const AIM = -2.45;

/** Everything on the sticker, drawn in its own colors, or all in white and fatter for the vinyl it's cut from. */
function drawPopper(g: G, cut: boolean) {
  const r = seeded(12);
  const [mx, my] = MOUTH;
  const pad = cut ? 9 : 0;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const ink = (c: string) => (cut ? '#fffdf6' : c);
  const shape = (fill: string, path: () => void) => {
    g.beginPath();
    path();
    g.fillStyle = ink(fill);
    g.fill();
    if (cut) {
      g.strokeStyle = '#fffdf6';
      g.lineWidth = pad;
      g.stroke();
    }
  };
  // the cone, its mouth open toward the burst
  g.save();
  g.translate(mx, my);
  g.rotate(AIM + Math.PI / 2);
  const cone = () => {
    g.moveTo(-38, 0);
    g.lineTo(-7, 104);
    g.quadraticCurveTo(0, 112, 7, 104);
    g.lineTo(38, 0);
    g.closePath();
  };
  shape(PARTY_TRIO[2], cone);
  if (!cut) {
    g.save();
    g.beginPath();
    cone();
    g.clip();
    // a stripe winding round it, its shaded side
    g.strokeStyle = PARTY_TRIO[1];
    g.lineWidth = 11;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(-44, 6 + i * 27);
      g.quadraticCurveTo(0, 26 + i * 27, 44, 10 + i * 27);
      g.stroke();
    }
    g.fillStyle = 'rgba(60,20,0,0.22)';
    g.fillRect(12, -4, 40, 130);
    g.restore();
  }
  shape('#c98a1e', () => g.ellipse(0, 0, 38, 11, 0, 0, Math.PI * 2));
  if (!cut) {
    g.strokeStyle = '#ffe08a';
    g.lineWidth = 3;
    g.stroke();
  }
  g.restore();
  // streamers, curling out of it
  const curl = (a: number, len: number, wig: number, turns: number, c: string) => {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= 40; i++) {
      const k = i / 40;
      const off = Math.sin(k * Math.PI * turns) * wig * k;
      pts.push([mx + Math.cos(a) * (6 + k * len) - Math.sin(a) * off, my + Math.sin(a) * (6 + k * len) + Math.cos(a) * off]);
    }
    const line = (w: number, col: string) => {
      g.beginPath();
      pts.forEach(([x, y]) => g.lineTo(x, y));
      g.lineWidth = w;
      g.strokeStyle = ink(col);
      g.stroke();
    };
    line(8 + pad, c);
    if (!cut) {
      g.globalAlpha = 0.45;
      line(2, '#ffffff');
      g.globalAlpha = 1;
    }
  };
  curl(AIM - 0.62, 118, 17, 3.2, PARTY_TRIO[0]);
  curl(AIM - 0.2, 150, 20, 4.1, PARTY_TRIO[1]);
  curl(AIM + 0.2, 128, 18, 3.4, PARTY_TRIO[0]);
  curl(AIM + 0.58, 116, 15, 3.0, PARTY_TRIO[2]);
  // confetti: squares, dots and stars, thinning out as it goes
  for (let i = 0; i < 28; i++) {
    const a = AIM + (r() - 0.5) * 1.75;
    const d = 38 + Math.sqrt(r()) * 128;
    const x = mx + Math.cos(a) * d;
    const y = my + Math.sin(a) * d;
    const c = [...PARTY_TRIO, PARTY_CREAM][i % 4];
    const s = 3.5 + r() * 3;
    const turn = r() * 3;
    const star = i % 9 === 0;
    if (x < 10 || y < 10 || x > W - 10 || y > H - 10) continue;
    shape(c, () => {
      if (star) {
        for (let j = 0; j < 10; j++) {
          const q = j % 2 ? s * 0.8 : s * 1.9;
          g.lineTo(x + Math.sin(turn + (j / 5) * Math.PI) * q, y - Math.cos(turn + (j / 5) * Math.PI) * q);
        }
        g.closePath();
      } else if (i % 3) {
        for (let j = 0; j < 4; j++) g.lineTo(x + Math.cos(turn + (j * Math.PI) / 2) * s * 1.2, y + Math.sin(turn + (j * Math.PI) / 2) * s * 1.2);
        g.closePath();
      } else g.arc(x, y, s, 0, Math.PI * 2);
    });
  }
}

/**
 * The party popper, a big vinyl sticker on the front wall (Sam, 2026-12-23: a wall decal, not something on the floor).
 * Click it and it goes off: a puff of real confetti off the wall. `at` is its middle, on a wall facing +z.
 */
export function buildPopperDecal({ add, heroToys, room, roomTicks }: RoomKit, at: [number, number, number], w: number) {
  const tex = canvasTexture(W, H, (g) => {
    g.clearRect(0, 0, W, H);
    drawPopper(g, true);
    drawPopper(g, false);
  });
  const h = (w * H) / W;
  const decal = add(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28 }), ...at);
  const mouth = new THREE.Vector3(at[0] + (MOUTH[0] / W - 0.5) * w, at[1] + (0.5 - MOUTH[1] / H) * h, at[2] + 0.05);
  const geo = new THREE.PlaneGeometry(0.07, 0.05);
  const mats = PARTY_TRIO_HEX.map((c) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide, emissive: c, emissiveIntensity: 0.25 }));
  const bits = Array.from({ length: 36 }, (_, i) => {
    const m = new THREE.Mesh(geo, mats[i % 3]);
    m.visible = false;
    room.add(m);
    return { m, v: new THREE.Vector3(), ph: i * 1.7 };
  });
  let t0 = -1;
  heroToys.push({
    obj: decal,
    hit: { kind: 'note', label: 'Pop the party popper', lines: [] },
    active: () => t0 < 0 || t0 > 1.2,
    act: () => {
      t0 = 0;
      sfx.ignite();
      sfx.crinkle();
      bits.forEach((b, i) => {
        b.m.visible = true;
        b.m.position.copy(mouth);
        const a = AIM + (((i * 0.618) % 1) - 0.5) * 1.3;
        const s = 2 + ((i * 0.37) % 1) * 2.6;
        b.v.set(Math.cos(a) * s, -Math.sin(a) * s, 0.8 + ((i * 0.71) % 1) * 2);
      });
    },
  });
  roomTicks.push({
    room,
    tick: (dt, t) => {
      if (t0 < 0) return;
      const d = Math.min(dt, 0.1);
      t0 += d;
      bits.forEach((b) => {
        if (!b.m.visible || b.m.position.y <= 0.02) return;
        // out fast, then fluttering down
        b.v.multiplyScalar(Math.exp(-2.4 * d));
        b.v.y -= 2.6 * d;
        b.m.position.addScaledVector(b.v, d);
        b.m.position.x += Math.sin(t * 3 + b.ph) * 0.2 * d;
        b.m.rotation.set(t * 4 + b.ph, t * 3 + b.ph, 0);
        if (b.m.position.y <= 0.02) {
          b.m.position.y = 0.02;
          b.m.rotation.set(-Math.PI / 2, 0, b.ph);
        }
      });
      if (t0 > 14) {
        t0 = -1;
        bits.forEach((b) => (b.m.visible = false));
      }
    },
  });
}
