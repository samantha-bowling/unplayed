import type * as THREE from 'three';
import { PARTY } from '../partyArt';
import type { sfx as Sfx } from '../../engine/sfx';

/**
 * What's on the LAN table's four PCs: P1 is ready and the rest are waiting. Press a key on a PC and its player joins;
 * with all four in, they race each other three laps, each screen its own seat. Nothing's saved, nobody's named.
 */
const W = 96;
const H = 72;
type G = CanvasRenderingContext2D;
const FONT = "'Press Start 2P', monospace";
const RACE = 14; // seconds
const COUNT = 3;
const DONE = 9;

export interface LanScreen {
  wait(on: boolean): void;
  joined(n: number, on: boolean): void;
  count(k: number): void;
  race(at: number[], t: number): void;
  end(place: number, on: boolean): void;
}

export function lanScreen(cv: HTMLCanvasElement, tex: THREE.CanvasTexture, i: number): LanScreen {
  const g = cv.getContext('2d') as G;
  const text = (s: string, y: number, size: number, c = PARTY[i]) => {
    g.fillStyle = c;
    g.textAlign = 'center';
    g.font = `${size}px ${FONT}`;
    g.fillText(s, W / 2, y);
  };
  const card = (draw: () => void) => {
    g.fillStyle = '#0d1430';
    g.fillRect(0, 0, W, H);
    draw();
    for (let y = 0; y < H; y += 3) {
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(0, y, W, 1);
    }
    tex.needsUpdate = true;
  };
  /** How the road bends `z` ahead (meters). */
  const bend = (z: number) => Math.sin(z * 0.021) * 26 + Math.sin(z * 0.0083 + 1) * 18;
  /** The view out of car `i`, the others where they are on the road ahead. */
  const road = (at: number[], t: number) => {
    const me = at[i];
    g.fillStyle = '#1a2250';
    g.fillRect(0, 0, W, 30);
    g.fillStyle = '#ffc53d';
    g.beginPath();
    g.arc(W / 2 - bend(me + 90) * 0.35, 30, 9, Math.PI, 0);
    g.fill();
    g.fillStyle = '#2b3570';
    for (let x = 0; x < W; x += 6) g.fillRect(x, 30 - 3 - ((x * 7) % 5), 6, 9);
    // the road, a line at a time from the horizon down
    const xs: number[] = [];
    const lane = (k: number) => (k - 1.5) * 0.36;
    for (let y = 30; y < H; y++) {
      const p = (y - 29) / (H - 29);
      const z = me + 3.2 / p;
      const w = 4 + p * 44;
      const cx = W / 2 + (bend(z) - bend(me + 3.2)) * (1 - p) * 0.9;
      xs[y] = cx;
      const odd = Math.floor(z / 3) % 2 === 0;
      g.fillStyle = odd ? '#1f5a3a' : '#256b45';
      g.fillRect(0, y, W, 1);
      g.fillStyle = odd ? '#e8453c' : '#fff4dc';
      g.fillRect(Math.round(cx - w - 1 - p * 4), y, Math.round(2 * w + 2 + p * 8), 1);
      g.fillStyle = '#3a4058';
      g.fillRect(Math.round(cx - w), y, Math.round(2 * w), 1);
      if (odd) {
        g.fillStyle = '#fff4dc';
        g.fillRect(Math.round(cx - p), y, Math.max(1, Math.round(p * 2)), 1);
      }
    }
    const car = (k: number, x: number, y: number, s: number) => {
      const b = (c: string, dx: number, dy: number, w: number, h: number) => {
        g.fillStyle = c;
        g.fillRect(Math.round(x + dx * s), Math.round(y + dy * s), Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)));
      };
      b('#101218', -8, -4, 4, 5);
      b('#101218', 4, -4, 4, 5);
      b(PARTY[k], -7, -7, 14, 5);
      b(PARTY[k], -4, -11, 8, 5);
      b('#0d1430', -3, -10, 6, 2);
      b('#fff4dc', -6, -5, 2, 1);
      b('#fff4dc', 4, -5, 2, 1);
    };
    at.map((z, k) => ({ k, d: z - me }))
      .filter((o) => o.k !== i && o.d > 0.4 && o.d < 60)
      .sort((a, b) => b.d - a.d)
      .forEach(({ k, d }) => {
        const p = Math.min(1, 3.2 / (d + 3.2));
        const y = Math.min(H - 1, Math.round(29 + p * (H - 29)));
        car(k, (xs[y] ?? W / 2) + lane(k) * (4 + p * 44), y, p * 1.3);
      });
    car(i, W / 2 + lane(i) * 40, H - 5 + (Math.floor(t * 14) % 2), 1.3);
    const place = at.filter((z) => z > me).length + 1;
    g.textAlign = 'left';
    g.font = `8px ${FONT}`;
    g.fillStyle = '#101218';
    g.fillText(ORD[place - 1], 5, 13);
    g.fillStyle = '#ffffff';
    g.fillText(ORD[place - 1], 4, 12);
  };
  return {
    wait: (on) =>
      card(() => {
        text(`P${i + 1}`, 30, 16);
        if (i === 0) text('READY!', 52, 7);
        else text(on ? 'PRESS A KEY' : '', 52, 7);
      }),
    joined: (n, on) =>
      card(() => {
        text(`P${i + 1} IN!`, 30, 12);
        if (on) text(`${n} OF 4`, 52, 8, '#ffffff');
      }),
    count: (k) => {
      road([0, 0, 0, 0], 0);
      text(k > 0 ? String(k) : 'GO!', 50, 22, '#ffffff');
      tex.needsUpdate = true;
    },
    race: (at, t) => {
      road(at, t);
      tex.needsUpdate = true;
    },
    end: (place, on) =>
      card(() => {
        text(ORD[place - 1], 34, 20, place === 1 ? '#ffffff' : PARTY[i]);
        text(place === 1 ? (on ? 'WINNER!' : '') : 'REMATCH?', 56, 7);
      }),
  };
}
const ORD = ['1ST', '2ND', '3RD', '4TH'];

export function lanGame(screens: LanScreen[], sfx: typeof Sfx) {
  const inn = [true, false, false, false];
  let mode: 'wait' | 'count' | 'race' | 'end' = 'wait';
  let t = 0;
  let step = -1;
  let frame = 0;
  let idle = 0;
  let pace = [1, 1, 1, 1];
  let at = [0, 0, 0, 0];
  const count = () => inn.filter(Boolean).length;
  const to = (m: typeof mode) => {
    mode = m;
    t = 0;
    step = -1;
  };
  return {
    canJoin: (i: number) => mode === 'wait' && !inn[i],
    join(i: number) {
      if (mode !== 'wait' || inn[i]) return;
      inn[i] = true;
      idle = 0;
      step = -1;
      sfx.tick(1.2);
      sfx.blip();
      if (count() === 4) {
        pace = [0, 1, 2, 3].map(() => Math.random() * 6.28);
        at = [0, 0, 0, 0];
        to('count');
      }
    },
    tick(dt: number) {
      t += dt;
      if (mode === 'wait') {
        // whoever joined drifts off again if nobody else turns up
        if (count() > 1 && (idle += dt) > 45) {
          inn.fill(false);
          inn[0] = true;
          idle = 0;
        }
        const s = Math.floor(t / 0.55);
        if (s === step) return;
        step = s;
        const n = count();
        screens.forEach((sc, i) => (inn[i] && (i || n > 1) ? sc.joined(n, s % 3 !== 2) : sc.wait(s % 3 !== 2)));
      } else if (mode === 'count') {
        const s = Math.floor(t / 0.8);
        if (s === step) return;
        step = s;
        if (s > COUNT) return to('race');
        screens.forEach((sc) => sc.count(COUNT - s));
        if (s < COUNT) sfx.blip();
        else sfx.ding();
      } else if (mode === 'race') {
        // each drives at about the same pace, now and then faster: they pass each other all the way round
        at = at.map((z, i) => z + dt * Math.min(1, t / 1.5) * (30 + Math.sin(t * 0.7 + pace[i]) * 5 + Math.sin(t * 1.9 + pace[i] * 2) * 3));
        frame += dt;
        if (frame > 0.07) {
          frame = 0;
          screens.forEach((sc) => sc.race(at, t));
        }
        if (t > RACE) {
          to('end');
          sfx.land();
          sfx.twinkle();
        }
      } else {
        const s = Math.floor(t / 0.4);
        if (s !== step) {
          step = s;
          screens.forEach((sc, i) => sc.end(at.filter((z) => z > at[i]).length + 1, s % 2 === 0));
        }
        if (t > DONE) {
          inn.fill(false);
          inn[0] = true;
          idle = 0;
          to('wait');
        }
      }
    },
  };
}
