import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';

// The party room's paper goods (Sam, 2026-12-09: a kids' birthday party). Party stripes on the side walls, a
// sunburst behind LET'S PARTY, a layer cake for the way in, wrapping paper for the presents. Drawn small so they
// stay pixelly; the six party colours everywhere so walls, floor and ceiling read as one room.

export const PARTY = ['#ff4fa3', '#ffd23f', '#4fc3ff', '#7ed957', '#a875ff', '#ff8a3d'];
export const PARTY_HEX = PARTY.map((c) => parseInt(c.slice(1), 16));
const INK = '#1b1c22';

const wrap = (t: THREE.CanvasTexture) => {
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** One tile of the side walls' party stripes, in metres. */
export const PARTY_STRIPE_TILE: [number, number] = [0.8, 0.8];

/** Soft sky stripes with a scalloped pink line every so often, so the presents carry the colour. */
export function partyStripesTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(32, 32, (g) => {
      px(g, '#bfe9ff', 0, 0, 32, 32);
      px(g, '#e6f7ff', 16, 0, 16, 32);
      for (let x = 0; x < 32; x += 4) px(g, '#ffb3d9', x, 0, 2, 1);
    }),
  );
}

/** The back wall: pink rays from the floor up, behind the balloon letters. */
export function sunburstTex(): THREE.CanvasTexture {
  return canvasTexture(256, 96, (g, w, h) => {
    px(g, '#fff0f7', 0, 0, w, h);
    const RAYS = 40;
    for (let i = 0; i < RAYS; i += 2) {
      const a0 = Math.PI + (i / RAYS) * Math.PI;
      const a1 = Math.PI + ((i + 1) / RAYS) * Math.PI;
      g.fillStyle = '#ff7ac8';
      g.beginPath();
      g.moveTo(w / 2, h + 4);
      g.lineTo(w / 2 + Math.cos(a0) * w, h + 4 + Math.sin(a0) * w);
      g.lineTo(w / 2 + Math.cos(a1) * w, h + 4 + Math.sin(a1) * w);
      g.closePath();
      g.fill();
    }
  });
}

/**
 * Big foil balloon letters, the party's answer to the mail room's neons: each letter in its own colour, a dark
 * outline, a shine and a little knot. Transparent round them.
 */
export function balloonLettersTex(text: string, cw = 1024, ch = 200): THREE.CanvasTexture {
  const t = canvasTexture(cw, ch, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const letters = text.split('');
    // as big as fits: the letters' height, or the canvas's width with room for the outlines
    let size = Math.round(h * 0.78);
    const fam = (sz: number) => `900 ${sz}px "Arial Rounded MT Bold", "Trebuchet MS", Verdana, sans-serif`;
    const measure = (sz: number) => {
      g.font = fam(sz);
      return letters.map((l) => (l === ' ' ? sz * 0.35 : g.measureText(l).width + sz * 0.06));
    };
    let widths = measure(size);
    while (widths.reduce((a, b) => a + b, 0) > w * 0.92 && size > 10) widths = measure(--size);
    const total = widths.reduce((a, b) => a + b, 0);
    let x = (w - total) / 2;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    letters.forEach((l, i) => {
      if (l !== ' ') {
        const y = h / 2 + (i % 2 ? 6 : -4);
        g.save();
        g.translate(x, y);
        g.rotate(((i % 3) - 1) * 0.06);
        g.lineJoin = 'round';
        g.lineWidth = size * 0.12;
        g.strokeStyle = INK;
        g.strokeText(l, 0, 0);
        g.fillStyle = PARTY[i % PARTY.length];
        g.fillText(l, 0, 0);
        // the foil's shine
        g.globalAlpha = 0.55;
        g.lineWidth = size * 0.05;
        g.strokeStyle = '#ffffff';
        g.beginPath();
        g.arc(widths[i] * 0.3, -size * 0.18, size * 0.12, Math.PI * 1.1, Math.PI * 1.7);
        g.stroke();
        g.globalAlpha = 1;
        // the knot under it
        g.fillStyle = PARTY[i % PARTY.length];
        g.beginPath();
        g.moveTo(widths[i] * 0.42, size * 0.42);
        g.lineTo(widths[i] * 0.52, size * 0.42);
        g.lineTo(widths[i] * 0.47, size * 0.5);
        g.fill();
        g.restore();
      }
      x += widths[i];
    });
  });
  t.magFilter = THREE.LinearFilter;
  return t;
}

/** Heights in metres of the cake's layers, bottom up: sponge, jam, sponge, jam, sponge, jam, then frosting. */
const LAYERS: Array<[number, string]> = [
  [0.95, '#ffe0a3'],
  [0.12, '#ff4fa3'],
  [0.95, '#ffe7b0'],
  [0.12, '#ff4fa3'],
  [0.85, '#ffe0a3'],
  [0.12, '#a875ff'],
];

/**
 * The side of a layer cake, `w` x `h` metres (the party room's shop front, Sam: you walk in through a slice).
 * Sponge and jam up to the frosting, which drips down over the top layer, sprinkled.
 */
export function cakeSideTex(w: number, h: number): THREE.CanvasTexture {
  const PPM = 48;
  return canvasTexture(Math.round(w * PPM), Math.round(h * PPM), (g, cw, ch) => {
    const yPx = (m: number) => ch - m * PPM;
    let y = 0;
    LAYERS.forEach(([lh, c]) => {
      px(g, c, 0, yPx(y + lh), cw, lh * PPM + 1);
      y += lh;
    });
    // crumb: little darker holes in the sponge
    for (let i = 0; i < (cw * ch) / 90; i++) {
      const xx = (i * 37) % cw;
      const yy = (i * 53 + (i >> 4) * 7) % ch;
      if (yy > yPx(y)) px(g, 'rgba(160,110,40,0.18)', xx, yy, 1, 1);
    }
    // the frosting, with drips
    px(g, '#ffffff', 0, 0, cw, yPx(y) + 1);
    g.fillStyle = '#ffffff';
    for (let xx = 0; xx < cw; xx += 9) {
      const drip = 6 + ((xx * 7) % 23);
      g.beginPath();
      g.ellipse(xx + 4, yPx(y) + drip * 0.6, 4, drip * 0.6, 0, 0, Math.PI * 2);
      g.fill();
    }
    // sprinkles on the frosting
    for (let i = 0; i < cw / 3; i++) px(g, PARTY[i % PARTY.length], (i * 29) % cw, 4 + ((i * 17) % Math.max(4, yPx(y) - 8)), 3, 1);
  });
}

/** Inside the cake: sponge with sprinkles, for the entry wall seen from the room (tiles every metre). */
export function spongeTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(32, 32, (g) => {
      px(g, '#ffe7b0', 0, 0, 32, 32);
      for (let i = 0; i < 40; i++) px(g, 'rgba(160,110,40,0.22)', (i * 13) % 32, (i * 7 + (i >> 2) * 3) % 32, 1, 1);
      for (let i = 0; i < 10; i++) px(g, PARTY[i % PARTY.length], (i * 11 + 3) % 32, (i * 19 + 5) % 32, 2, 1);
    }),
  );
}

/** A strip of frosting with drips, transparent below them (along the top of the entry wall). */
export function frostingDripsTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(64, 32, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      px(g, '#ffffff', 0, 0, w, 10);
      g.fillStyle = '#ffffff';
      for (let x = 2; x < w; x += 8) {
        const d = 6 + ((x * 5) % 17);
        g.beginPath();
        g.ellipse(x, 8 + d / 2, 3, d / 2, 0, 0, Math.PI * 2);
        g.fill();
      }
      for (let i = 0; i < 12; i++) px(g, PARTY[i % PARTY.length], (i * 23) % w, 2 + ((i * 3) % 6), 2, 1);
    }),
  );
}

/** Wrapping paper: k picks the pattern and colours (stripes, dots, zigzag, confetti). */
export function wrappingTex(k: number): THREE.CanvasTexture {
  const a = PARTY[k % PARTY.length];
  const b = PARTY[(k + 2) % PARTY.length];
  const kind = k % 4;
  return canvasTexture(16, 16, (g) => {
    px(g, a, 0, 0, 16, 16);
    if (kind === 0) for (let x = 0; x < 16; x += 4) px(g, '#ffffff', x, 0, 2, 16);
    else if (kind === 1) for (let i = 0; i < 16; i += 4) for (let j = (i / 4) % 2 ? 2 : 0; j < 16; j += 4) px(g, '#ffffff', j, i, 2, 2);
    else if (kind === 2) for (let x = 0; x < 16; x++) px(g, b, x, 6 + (x % 4 < 2 ? x % 4 : 4 - (x % 4)), 1, 2);
    else for (let i = 0; i < 10; i++) px(g, PARTY[(i + k) % PARTY.length], (i * 7) % 16, (i * 5 + 3) % 16, 2, 1);
  });
}

/** A balloon that isn't round: a heart or a star, cut out (for the ceiling). */
export function balloonShapeTex(kind: 'heart' | 'star', hex: string): THREE.CanvasTexture {
  return canvasTexture(32, 32, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = hex;
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.beginPath();
    if (kind === 'heart') {
      g.moveTo(16, 28);
      g.bezierCurveTo(2, 18, 2, 6, 9, 5);
      g.bezierCurveTo(13, 4, 16, 8, 16, 10);
      g.bezierCurveTo(16, 8, 19, 4, 23, 5);
      g.bezierCurveTo(30, 6, 30, 18, 16, 28);
    } else
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 6 : 14;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        if (i) g.lineTo(16 + Math.cos(a) * r, 17 + Math.sin(a) * r);
        else g.moveTo(16 + Math.cos(a) * r, 17 + Math.sin(a) * r);
      }
    g.closePath();
    g.fill();
    g.stroke();
    g.globalAlpha = 0.6;
    px(g, '#ffffff', 10, 9, 3, 2);
  });
}
