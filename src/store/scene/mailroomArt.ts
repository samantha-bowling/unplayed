import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';

// The mail room's paper goods (Sam picked mural B, "stamp sheet"): the walls are one giant sheet of stamps,
// and the shop-front door is a letter. All drawn here at low resolution so they stay pixelly. Tropes only:
// no real postal service's marks, just generic stamps, airmail stripes and postmarks.

/** One stamp cell, in pixels. A tile of the sheet is 4 x 2 stamps. */
const SW = 96;
const SH = 120;
/** A tile of the sheet in metres (so a stamp is 0.6 x 0.75 m). */
export const STAMP_TILE: [number, number] = [2.4, 1.5];

const INK = '#1f3f8a';
const RED = '#e0453a';
const PAPER = '#fbf6ea';

type Art = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void;

const circle = (g: CanvasRenderingContext2D, c: string, x: number, y: number, r: number) => {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
};
const poly = (g: CanvasRenderingContext2D, c: string, pts: number[]) => {
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.closePath();
  g.fill();
};

/** The little pictures, each on its own pastel ground. */
const ARTS: Array<{ bg: string; value: string; art: Art }> = [
  {
    // a letter with a heart on it
    bg: '#ffc0dc',
    value: '5¢',
    art: (g, x, y, w, h) => {
      const ew = w * 0.7;
      const eh = h * 0.42;
      const ex = x + (w - ew) / 2;
      const ey = y + h * 0.28;
      px(g, PAPER, ex, ey, ew, eh);
      g.strokeStyle = '#c9b98f';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(ex, ey);
      g.lineTo(ex + ew / 2, ey + eh * 0.6);
      g.lineTo(ex + ew, ey);
      g.stroke();
      circle(g, RED, ex + ew / 2 - 4, ey + eh * 0.62, 5);
      circle(g, RED, ex + ew / 2 + 4, ey + eh * 0.62, 5);
      poly(g, RED, [ex + ew / 2 - 9, ey + eh * 0.66, ex + ew / 2 + 9, ey + eh * 0.66, ex + ew / 2, ey + eh * 0.92]);
    },
  },
  {
    // a paper plane and its dotted trail
    bg: '#b8f5e6',
    value: '10¢',
    art: (g, x, y, w, h) => {
      g.fillStyle = INK;
      for (let i = 0; i < 6; i++) px(g, INK, x + 6 + i * 7, y + h * 0.72 - i * 4 - (i % 2) * 2, 3, 3);
      poly(g, '#ffffff', [x + w * 0.42, y + h * 0.5, x + w * 0.92, y + h * 0.2, x + w * 0.6, y + h * 0.62]);
      poly(g, '#d8dcea', [x + w * 0.6, y + h * 0.62, x + w * 0.92, y + h * 0.2, x + w * 0.64, y + h * 0.48]);
    },
  },
  {
    // the mail worm's head, eye and all
    bg: '#d9c6ff',
    value: '2¢',
    art: (g, x, y, w, h) => {
      circle(g, '#ff6fb8', x + w * 0.5, y + h * 0.5, w * 0.32);
      circle(g, '#ffffff', x + w * 0.6, y + h * 0.42, w * 0.12);
      circle(g, '#222222', x + w * 0.63, y + h * 0.43, w * 0.05);
      px(g, '#7a2a5a', x + w * 0.46, y + h * 0.62, w * 0.2, 3);
      px(g, '#ffd23f', x + w * 0.42, y + h * 0.1, 2, h * 0.14);
      circle(g, '#ffd23f', x + w * 0.43, y + h * 0.1, 3);
    },
  },
  {
    // a game on a pedestal
    bg: '#fff0a8',
    value: '25¢',
    art: (g, x, y, w, h) => {
      px(g, '#3a3644', x + w * 0.34, y + h * 0.56, w * 0.32, h * 0.34);
      px(g, '#3a3644', x + w * 0.28, y + h * 0.86, w * 0.44, h * 0.06);
      px(g, '#7af0d8', x + w * 0.3, y + h * 0.54, w * 0.4, 3);
      px(g, INK, x + w * 0.38, y + h * 0.1, w * 0.24, h * 0.4);
      px(g, '#ff9ad0', x + w * 0.41, y + h * 0.14, w * 0.18, h * 0.22);
    },
  },
  {
    // FREE, in a starburst (it's the freebie room)
    bg: '#ffd2b0',
    value: 'FREE',
    art: (g, x, y, w, h) => {
      const cx = x + w / 2;
      const cy = y + h * 0.48;
      const pts: number[] = [];
      for (let i = 0; i < 24; i++) {
        const r = i % 2 ? w * 0.22 : w * 0.38;
        const a = (i / 24) * Math.PI * 2;
        pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      poly(g, RED, pts);
      g.fillStyle = '#ffffff';
      g.font = 'bold 13px monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('FREE', cx, cy + 1);
    },
  },
  {
    // a drop box on legs
    bg: '#cfe9ff',
    value: '8¢',
    art: (g, x, y, w, h) => {
      const bx = x + w * 0.3;
      const bw = w * 0.4;
      px(g, INK, bx, y + h * 0.3, bw, h * 0.42);
      circle(g, INK, bx + bw / 2, y + h * 0.3, bw / 2);
      px(g, INK, bx + 2, y + h * 0.72, 3, h * 0.16);
      px(g, INK, bx + bw - 5, y + h * 0.72, 3, h * 0.16);
      px(g, '#ffffff', bx + 5, y + h * 0.34, bw - 10, 3);
    },
  },
  {
    // a sun under a postmark's wavy lines
    bg: '#fff6e0',
    value: '1¢',
    art: (g, x, y, w, h) => {
      circle(g, '#ffb040', x + w * 0.38, y + h * 0.5, w * 0.2);
      g.strokeStyle = INK;
      g.lineWidth = 2;
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        for (let i = 0; i <= w; i += 2) {
          const yy = y + h * 0.3 + k * 9 + Math.sin(i * 0.25) * 3;
          if (i === 0) g.moveTo(x + i, yy);
          else g.lineTo(x + i, yy);
        }
        g.stroke();
      }
    },
  },
  {
    // a keyboard and mouse (it's a PC library, Sam: no game pads)
    bg: '#ffb3c8',
    value: '50¢',
    art: (g, x, y, w, h) => {
      const kx = x + w * 0.08;
      const ky = y + h * 0.5;
      const kw = w * 0.58;
      const kh = h * 0.3;
      px(g, '#4a3a66', kx, ky, kw, kh);
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 6; c++) px(g, '#f6f2e8', kx + 3 + c * ((kw - 4) / 6), ky + 3 + r * ((kh - 4) / 3), (kw - 4) / 6 - 2, (kh - 4) / 3 - 2);
      px(g, '#f6f2e8', kx + kw * 0.25, ky + kh - 6, kw * 0.5, 3);
      // the mouse, on its cord
      const mx = x + w * 0.8;
      const my = y + h * 0.62;
      g.fillStyle = '#4a3a66';
      g.beginPath();
      g.ellipse(mx, my, w * 0.09, h * 0.13, 0, 0, Math.PI * 2);
      g.fill();
      px(g, '#f6f2e8', mx - 1, my - h * 0.11, 2, h * 0.08);
      g.strokeStyle = '#4a3a66';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(mx, my - h * 0.13);
      g.quadraticCurveTo(mx, y + h * 0.25, kx + kw * 0.7, ky);
      g.stroke();
    },
  },
];

/** One stamp at (x, y): white paper with perforated edges, a picture, its value. `holes` is the colour behind. */
const drawStamp = (g: CanvasRenderingContext2D, k: number, x: number, y: number, holes: string) => {
  const s = ARTS[k % ARTS.length];
  px(g, '#ffffff', x, y, SW, SH);
  // perforations: half-holes on every edge, shared with the next stamp in the sheet
  g.fillStyle = holes;
  for (let i = 4; i < SW; i += 8) {
    circle(g, holes, x + i, y, 3);
    circle(g, holes, x + i, y + SH, 3);
  }
  for (let i = 4; i < SH; i += 8) {
    circle(g, holes, x, y + i, 3);
    circle(g, holes, x + SW, y + i, 3);
  }
  const ix = x + 10;
  const iy = y + 10;
  const iw = SW - 20;
  const ih = SH - 36;
  px(g, s.bg, ix, iy, iw, ih);
  g.save();
  g.beginPath();
  g.rect(ix, iy, iw, ih);
  g.clip();
  s.art(g, ix, iy, iw, ih);
  g.restore();
  g.fillStyle = INK;
  g.font = 'bold 12px monospace';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillText(s.value, ix, y + SH - 12);
  px(g, INK, ix + iw - 22, y + SH - 18, 22, 2);
  px(g, INK, ix + iw - 22, y + SH - 13, 16, 2);
};

/** A tile of the stamp sheet (4 x 2 stamps), set to repeat. `holes` shows through the perforations. */
export function stampSheetTex(holes: string): THREE.CanvasTexture {
  const t = canvasTexture(SW * 4, SH * 2, (g, w, h) => {
    px(g, holes, 0, 0, w, h);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) drawStamp(g, c + r * 4 + (r ? 2 : 0), c * SW, r * SH, holes);
  });
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A copy of the sheet that repeats to fit a surface `w` x `h` metres, lined up from its corner. */
export function sheetFor(sheet: THREE.Texture, w: number, h: number): THREE.Texture {
  const t = sheet.clone();
  t.repeat.set(w / STAMP_TILE[0], h / STAMP_TILE[1]);
  t.needsUpdate = true;
  return t;
}

/** The mail worm's stamp picture, its ground and its value, for drawing it big (over the mail room's door). */
export const WORM_STAMP = (): { bg: string; value: string; draw: Art } => ({ bg: ARTS[2].bg, value: ARTS[2].value, draw: ARTS[2].art });

/** One loose stamp (for the ones peeling off round the worm's hole). */
export function oneStampTex(k: number): THREE.CanvasTexture {
  return canvasTexture(SW + 6, SH + 6, (g) => {
    g.clearRect(0, 0, SW + 6, SH + 6);
    drawStamp(g, k, 3, 3, 'rgba(0,0,0,0)');
    // clear the perforations properly (the holes were drawn transparent over white, which leaves white)
    g.globalCompositeOperation = 'destination-out';
    for (let i = 4; i < SW; i += 8) {
      circle(g, '#000', 3 + i, 3, 3);
      circle(g, '#000', 3 + i, 3 + SH, 3);
    }
    for (let i = 4; i < SH; i += 8) {
      circle(g, '#000', 3, 3 + i, 3);
      circle(g, '#000', 3 + SW, 3 + i, 3);
    }
    g.globalCompositeOperation = 'source-over';
  });
}

/** Airmail stripes (red, paper, blue, paper) on the diagonal, repeating; 1 repeat = 64 px. */
export function airmailTex(): THREE.CanvasTexture {
  const t = canvasTexture(32, 32, (g, w, h) => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const d = (x + y) % 32;
        px(g, d < 6 ? RED : d >= 16 && d < 22 ? INK : PAPER, x, y, 1, 1);
      }
  });
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Paper with the airmail border round it: slanted red and blue dashes, 7 px deep. */
const envelopeBase = (g: CanvasRenderingContext2D, w: number, h: number) => {
  px(g, PAPER, 0, 0, w, h);
  const b = 7;
  let k = 0;
  for (let x = -6; x < w; x += 12, k++) {
    const c = k % 2 ? INK : RED;
    poly(g, c, [x, 0, x + 7, 0, x + 10, b, x + 3, b]);
    poly(g, c, [x + 3, h - b, x + 10, h - b, x + 7, h, x, h]);
  }
  k = 0;
  for (let y = -6; y < h; y += 12, k++) {
    const c = k % 2 ? RED : INK;
    poly(g, c, [0, y, b, y + 3, b, y + 10, 0, y + 7]);
    poly(g, c, [w - b, y + 3, w, y, w, y + 7, w - b, y + 10]);
  }
};

/** The room side of the door: the back of a giant envelope, flap seams and a wax seal. */
export function envelopeBackTex(): THREE.CanvasTexture {
  return canvasTexture(128, 112, (g, w, h) => {
    envelopeBase(g, w, h);
    g.strokeStyle = '#c9b98f';
    g.lineWidth = 2;
    g.beginPath();
    // bottom pocket
    g.moveTo(8, h - 8);
    g.lineTo(w / 2, h * 0.5);
    g.lineTo(w - 8, h - 8);
    // the flap, folded down to just past the middle
    g.moveTo(8, 8);
    g.lineTo(w / 2, h * 0.6);
    g.lineTo(w - 8, 8);
    g.stroke();
    // the shadow under the flap
    g.strokeStyle = 'rgba(120,100,60,0.25)';
    g.beginPath();
    g.moveTo(10, 11);
    g.lineTo(w / 2, h * 0.6 + 3);
    g.lineTo(w - 10, 11);
    g.stroke();
    // a wax seal on the flap's tip
    circle(g, '#b8283a', w / 2, h * 0.6, 10);
    circle(g, '#d84050', w / 2 - 1, h * 0.6 - 1, 7);
    g.fillStyle = '#8a1828';
    g.font = 'bold 10px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('U', w / 2, h * 0.6);
  });
}

/** The Rotunda side of the door: the front of the envelope, stamp, postmark and address. */
export function envelopeFrontTex(name: string, numeral: string): THREE.CanvasTexture {
  return canvasTexture(128, 112, (g, w, h) => {
    envelopeBase(g, w, h);
    // the stamp, top right
    px(g, '#ffffff', w - 34, 12, 22, 27);
    px(g, '#ff9ad0', w - 31, 15, 16, 18);
    circle(g, '#ff6fb8', w - 23, 23, 5);
    circle(g, '#ffffff', w - 21, 22, 2);
    // the postmark over its corner
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.beginPath();
    g.arc(w - 44, 28, 11, 0, Math.PI * 2);
    g.stroke();
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      for (let i = 0; i <= 26; i += 2) {
        const yy = 22 + k * 5 + Math.sin(i * 0.5) * 1.5;
        if (i === 0) g.moveTo(w - 40 + i, yy);
        else g.lineTo(w - 40 + i, yy);
      }
      g.stroke();
    }
    // the address
    g.fillStyle = INK;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    // shrink each line until it fits inside the airmail border
    const fit = (text: string, size: number, y: number) => {
      let sz = size;
      g.font = `bold ${sz}px monospace`;
      while (g.measureText(text).width > w - 34 && sz > 6) g.font = `bold ${(sz -= 1)}px monospace`;
      g.fillText(text, 16, y);
    };
    fit(name, 11, h * 0.56);
    fit(`ROOM ${numeral}, THE BACKLOG`, 8, h * 0.56 + 13);
    px(g, INK, 16, h * 0.56 + 20, 60, 1);
  });
}

/**
 * The front wall, mural C ("postmark swoosh"): a warm wall with wavy cancellation lines sweeping out of the
 * worm's hole and right across, round postmarks on them, and painted envelopes flying off. `w` x `h` metres,
 * x from -w/2; the worm's hole is at (wx, wy); the door (half width `door`, height `doorH`) stays clear.
 */
export function postmarkWallTex(w: number, h: number, wx: number, wy: number, door: number, doorH: number): THREE.CanvasTexture {
  const S = 48; // pixels a metre
  return canvasTexture(Math.round(w * S), Math.round(h * S), (g, cw, ch) => {
    const X = (x: number) => (x + w / 2) * S;
    const Y = (y: number) => ch - y * S;
    px(g, '#ffd9a0', 0, 0, cw, ch);
    // the cancellation: five wavy lines out of the hole, rising over the door and off the right edge
    g.strokeStyle = INK;
    g.lineWidth = 5;
    for (let k = 0; k < 5; k++) {
      g.beginPath();
      for (let x = wx + 0.7; x <= w / 2 + 0.2; x += 0.05) {
        // one big arch (Sam liked the first curve): out of the hole, up over the door, down to the right edge,
        // kept under the belt and clear of the door's sign
        const u = (x - wx) / (w / 2 - wx);
        const base = wy - 0.85 + Math.sin(u * Math.PI) * 0.78 + k * 0.19;
        const y = base + Math.sin(x * 4.2) * 0.08;
        if (x === wx + 0.7) g.moveTo(X(x), Y(y));
        else g.lineTo(X(x), Y(y));
      }
      g.stroke();
    }
    // round postmarks on the lines, double ring, the date in the middle
    const mark = (x: number, y: number, r: number, top: string, mid: string) => {
      g.fillStyle = '#ffd9a0';
      g.beginPath();
      g.arc(X(x), Y(y), r * S, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = RED;
      g.lineWidth = 5;
      g.stroke();
      g.lineWidth = 2;
      g.beginPath();
      g.arc(X(x), Y(y), r * S * 0.68, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = RED;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      let sz = 9;
      g.font = `bold ${sz}px monospace`;
      while (g.measureText(top).width > r * S * 1.1 && sz > 6) g.font = `bold ${(sz -= 1)}px monospace`;
      g.fillText(top, X(x), Y(y) - r * S * 0.3);
      g.font = 'bold 9px monospace';
      g.fillText(mid, X(x), Y(y) + 3);
    };
    mark(0.6, wy + 0.25, 0.47, 'BACKLOG', 'DEC 8');
    mark(3.4, wy - 0.25, 0.42, 'FREEBIE', 'II');
    // painted envelopes flying off the line, and a dotted paper-plane trail
    const env = (x: number, y: number, s: number, a: number) => {
      g.save();
      g.translate(X(x), Y(y));
      g.rotate(a);
      const ew = s * S;
      const eh = s * 0.64 * S;
      px(g, PAPER, -ew / 2, -eh / 2, ew, eh);
      g.strokeStyle = '#c9b98f';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(-ew / 2, -eh / 2);
      g.lineTo(0, eh * 0.1);
      g.lineTo(ew / 2, -eh / 2);
      g.stroke();
      g.restore();
    };
    env(2.2, wy - 1.15, 0.5, -0.25);
    env(4.35, wy - 1.3, 0.42, 0.2);
    env(-1.95, wy - 1.35, 0.4, 0.3);
    g.fillStyle = INK;
    for (let i = 0; i < 14; i++) {
      const x = -4.6 + i * 0.22;
      const y = wy - 0.5 + Math.sin(i * 0.5) * 0.25 - i * 0.03;
      if (Math.abs(x) < door + 0.3 && y < doorH + 0.4) continue;
      px(g, INK, X(x), Y(y), 4, 4);
    }
  });
}

/**
 * A neon sign's face: the text as a glowing tube (wide soft glow, the tube, a hot core) on a clear canvas,
 * redrawn once its web font has loaded. Lay it on an additive plane.
 */
export function neonTex(text: string, family: string, colours: { glow: string; tube: string; core: string }, cw: number, ch: number, weight = 'bold'): THREE.CanvasTexture {
  const font = (px: number) => `${weight} ${px}px ${family}`;
  const draw = (g: CanvasRenderingContext2D, w: number, h: number) => {
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = Math.round(h * 0.8);
    g.font = font(size);
    while (g.measureText(text).width > w - w * 0.06 && size > 20) g.font = font((size -= 4));
    g.lineJoin = 'round';
    const k = h / 216;
    g.shadowColor = colours.glow;
    g.shadowBlur = 30 * k;
    g.strokeStyle = colours.glow;
    g.lineWidth = 18 * k;
    g.strokeText(text, w / 2, h / 2 + 4 * k);
    g.shadowBlur = 10 * k;
    g.lineWidth = 9 * k;
    g.strokeStyle = colours.tube;
    g.strokeText(text, w / 2, h / 2 + 4 * k);
    g.shadowBlur = 0;
    g.lineWidth = 3.5 * k;
    g.strokeStyle = colours.core;
    g.strokeText(text, w / 2, h / 2 + 4 * k);
  };
  const t = canvasTexture(cw, ch, draw);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  document.fonts
    ?.load(font(100))
    .then(() => {
      const c = t.image as HTMLCanvasElement;
      draw(c.getContext('2d')!, c.width, c.height);
      t.needsUpdate = true;
    })
    .catch(() => {});
  return t;
}
