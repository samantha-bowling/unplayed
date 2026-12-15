import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';

/**
 * The mood room's look (Sam, 2026-12-09; canvas "Mood room: Waiting for the right mood"): a 70s mid-century
 * living room. Walnut, burnt orange, mustard, avocado, cream; shag, grasscloth, a supergraphic.
 */
export const SEVENTIES = { orange: '#c4561a', rust: '#a8460f', mustard: '#e0a526', avocado: '#8a8f2c', walnut: '#6b3e1e', dark: '#3a2214', cream: '#efe0c2', leaf: '#4f7a2a' };
export const SEVENTIES_HEX = { orange: 0xc4561a, rust: 0xa8460f, mustard: 0xe0a526, avocado: 0x8a8f2c, walnut: 0x6b3e1e, dark: 0x3a2214, cream: 0xefe0c2, leaf: 0x4f7a2a, leafLight: 0x6b9a36 };
/** The supergraphic's three bands, top to bottom. */
export const BANDS = [SEVENTIES.orange, SEVENTIES.mustard, SEVENTIES.avocado];

const wrap = (t: THREE.CanvasTexture) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** Walnut slat paneling, one tile = 0.26 m wide, 1 m tall. */
export function walnutSlatsTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(16, 32, (g) => {
      px(g, '#7a4826', 0, 0, 16, 32);
      px(g, '#5e351a', 13, 0, 3, 32);
      for (let y = 0; y < 32; y += 5) px(g, '#84512c', 2 + ((y * 3) % 9), y, 1, 3);
    }),
  );
}
export const WALNUT_TILE: [number, number] = [0.26, 1];

/** Gold grasscloth for the back wall. */
export function grassclothTex(): THREE.CanvasTexture {
  const t = wrap(
    canvasTexture(32, 32, (g) => {
      px(g, '#d9a85a', 0, 0, 32, 32);
      for (let y = 0; y < 32; y++) px(g, y % 3 ? '#cf9c4e' : '#e2b468', 0, y, 32, 1);
      for (let i = 0; i < 24; i++) px(g, '#c08c40', (i * 11) % 32, (i * 7) % 32, 3 + (i % 4), 1);
    }),
  );
  t.repeat.set(2, 2);
  return t;
}

/** Shag: a dense deep-pile speckle in one color. */
export function shagTex(base: string, hi: string, lo: string): THREE.CanvasTexture {
  return wrap(
    canvasTexture(32, 32, (g) => {
      px(g, base, 0, 0, 32, 32);
      let s = 11;
      const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 260; i++) px(g, r() < 0.5 ? hi : lo, Math.floor(r() * 32), Math.floor(r() * 32), 1, 1 + Math.floor(r() * 2));
    }),
  );
}

/**
 * Diamond tufting for upholstery: one tile is one diamond across and one tall, a button at each corner and one in
 * the middle, the fabric puffed up between them and pulled into creases along the diagonals. Velvet: a soft sheen
 * on each puff, darker in the folds.
 */
/** Travertine (the coffee table): warm cream stone in soft horizontal bands, with its little pits. */
export function travertineTex(): THREE.CanvasTexture {
  return wrap(
    canvasTexture(64, 64, (g) => {
      px(g, '#d6c7a8', 0, 0, 64, 64);
      let s = 7;
      const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      // the bands: long thin streaks a shade lighter or darker, running across
      for (let i = 0; i < 46; i++) {
        const y = Math.floor(r() * 64);
        const x = Math.floor(r() * 64);
        const len = 10 + Math.floor(r() * 40);
        g.fillStyle = r() < 0.5 ? '#e2d5b8' : '#c4b391';
        g.fillRect(x, y, len, 1);
        if (x + len > 64) g.fillRect(0, y, x + len - 64, 1);
      }
      // the pits: tiny dark flecks, stretched along the bands
      for (let i = 0; i < 60; i++) px(g, r() < 0.6 ? '#a8956f' : '#8f7c58', Math.floor(r() * 64), Math.floor(r() * 64), 1 + Math.floor(r() * 2), 1);
    }),
  );
}

export function tuftTex(base: string, hi: string, lo: string): THREE.CanvasTexture {
  const t = canvasTexture(64, 64, (g, w, h) => {
    g.fillStyle = lo;
    g.fillRect(0, 0, w, h);
    // the puffs: one centered on each edge's midpoint (they wrap), lit from above
    (
      [
        [0.5, 0],
        [0, 0.5],
        [1, 0.5],
        [0.5, 1],
      ] as Array<[number, number]>
    ).forEach(([u, v]) => {
      const gr = g.createRadialGradient(u * w, v * h - h * 0.06, 0, u * w, v * h, w * 0.42);
      gr.addColorStop(0, hi);
      gr.addColorStop(0.45, base);
      gr.addColorStop(1, lo);
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(u * w, v * h - h * 0.5);
      g.lineTo(u * w + w * 0.5, v * h);
      g.lineTo(u * w, v * h + h * 0.5);
      g.lineTo(u * w - w * 0.5, v * h);
      g.closePath();
      g.fill();
    });
    // the creases along the diagonals
    g.strokeStyle = 'rgba(40,16,6,0.55)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(w, h);
    g.moveTo(w, 0);
    g.lineTo(0, h);
    g.stroke();
    // the buttons, sunk in, a glint on each
    (
      [
        [0, 0],
        [w, 0],
        [0, h],
        [w, h],
        [w / 2, h / 2],
      ] as Array<[number, number]>
    ).forEach(([x, y]) => {
      g.fillStyle = 'rgba(30,12,4,0.65)';
      g.beginPath();
      g.arc(x, y, 5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = lo;
      g.beginPath();
      g.arc(x, y, 3, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = hi;
      g.fillRect(x - 1, y - 2, 1, 1);
    });
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A starburst sunburst (mirror frame, chandelier, clock): rays round a disc, on transparent. */
export function sunburstMirrorTex(ray: string, glass: string): THREE.CanvasTexture {
  const t = canvasTexture(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    g.fillStyle = ray;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const len = i % 2 ? w * 0.42 : w * 0.49;
      g.beginPath();
      g.moveTo(cx + Math.cos(a - 0.05) * w * 0.2, cy + Math.sin(a - 0.05) * w * 0.2);
      g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      g.lineTo(cx + Math.cos(a + 0.05) * w * 0.2, cy + Math.sin(a + 0.05) * w * 0.2);
      g.fill();
    }
    g.beginPath();
    g.arc(cx, cy, w * 0.23, 0, Math.PI * 2);
    g.fill();
    const grad = g.createRadialGradient(cx - w * 0.05, cy - w * 0.06, 4, cx, cy, w * 0.19);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, glass);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cy, w * 0.19, 0, Math.PI * 2);
    g.fill();
  });
  return t;
}

/**
 * The entry wall, inside (canvas "Inside: the entry wall"): walnut slats, the side walls' three bands running
 * across, and the bands wrapping over the door as a rainbow arch. w x h meters; the door is openW x openH, centered.
 */
export function entryWallTex(w: number, h: number, openW: number, openH: number, bandY: number): THREE.CanvasTexture {
  const S = 48; // px per meter
  return canvasTexture(Math.round(w * S), Math.round(h * S), (g, cw, ch) => {
    const X = (x: number) => (x + w / 2) * S;
    const Y = (y: number) => ch - y * S;
    for (let x = 0; x < cw; x += 13) {
      px(g, '#7a4826', x, 0, 11, ch);
      px(g, '#5e351a', x + 11, 0, 2, ch);
    }
    // the bands, all the way across
    BANDS.forEach((c, i) => px(g, c, 0, Y(bandY + 0.6 - i * 0.3), cw, 0.3 * S));
    // the rainbow arch: brown, then the three bands, round the door's top
    const rings = ['#6b3e1e', ...BANDS];
    const r0 = openW / 2 + 1.0;
    rings.forEach((c, i) => {
      const r = r0 - i * 0.25;
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(X(-r), Y(0));
      g.lineTo(X(-r), Y(openH - openW / 2));
      g.arc(X(0), Y(openH - openW / 2), r * S, Math.PI, 0);
      g.lineTo(X(r), Y(0));
      g.closePath();
      g.fill();
    });
    // the doorway itself is cut out of the shape; paint its frame dark so the cut reads
    g.fillStyle = '#3a2214';
    g.beginPath();
    g.moveTo(X(-openW / 2 - 0.08), Y(0));
    g.lineTo(X(-openW / 2 - 0.08), Y(openH - openW / 2));
    g.arc(X(0), Y(openH - openW / 2), (openW / 2 + 0.08) * S, Math.PI, 0);
    g.lineTo(X(openW / 2 + 0.08), Y(0));
    g.closePath();
    g.fill();
  });
}

/** One strand of the beaded curtain: beads in the room's colors on a dark cord. */
export function beadStrandTex(k: number): THREE.CanvasTexture {
  const cols = [SEVENTIES.orange, SEVENTIES.mustard, SEVENTIES.walnut, SEVENTIES.avocado, SEVENTIES.cream];
  return canvasTexture(8, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    px(g, '#2a1a10', 3, 0, 2, h);
    for (let y = 0, i = k; y < h; y += 8, i++) {
      g.fillStyle = cols[(i + ((i * 3) % 4)) % cols.length];
      g.beginPath();
      g.ellipse(4, y + 4, 3.5, 3.5, 0, 0, Math.PI * 2);
      g.fill();
    }
  });
}

export interface LinerNotes {
  title: string;
  moods: string;
  members: string;
  wrap: string;
  shelf: string;
  note: string;
}

/** The back of a record sleeve: the room's readout (canvas "the record wall and its liner notes"). */
export function drawLinerNotes(g: CanvasRenderingContext2D, w: number, h: number, p: LinerNotes) {
  const u = w / 100;
  g.fillStyle = '#fffaf0';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#2a1a10';
  g.lineWidth = 2;
  g.strokeRect(1, 1, w - 2, h - 2);
  BANDS.forEach((c, i) => {
    g.fillStyle = c;
    g.fillRect(2, 2 + i * 2.2 * u, w - 4, 2.2 * u);
  });
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#a8460f';
  g.font = `bold ${3.6 * u}px monospace`;
  g.textAlign = 'left';
  g.fillText('SIDE B · LINER NOTES', 6 * u, 15 * u);
  g.fillStyle = '#2a1a10';
  g.font = `${3 * u}px monospace`;
  g.textAlign = 'right';
  g.fillText(p.moods, w - 6 * u, 15 * u);
  g.textAlign = 'left';
  g.font = `bold italic ${6.4 * u}px serif`;
  const lines: string[] = [''];
  p.title.split(/\s+/).forEach((wd) => {
    const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${wd}` : wd;
    if (g.measureText(t).width > w - 12 * u && lines[lines.length - 1]) lines.push(wd);
    else lines[lines.length - 1] = t;
  });
  lines.slice(0, 3).forEach((ln, i) => g.fillText(ln, 6 * u, (25 + i * 7.5) * u));
  let y = (25 + Math.min(3, lines.length) * 7.5) * u - 3 * u;
  g.fillRect(5 * u, y, w - 10 * u, 0.8 * u);
  y += 8 * u;
  const row = (k: string, v: string) => {
    g.font = `${3.5 * u}px sans-serif`;
    g.textAlign = 'left';
    g.fillText(k, 6 * u, y);
    g.font = `bold ${3.5 * u}px sans-serif`;
    g.textAlign = 'right';
    g.fillText(v, w - 6 * u, y);
    y += 6.8 * u;
  };
  row('In other collections', p.members);
  row('Still in the shrinkwrap?', p.wrap);
  row('Filed in the Great Library', p.shelf);
  g.font = `italic ${3.6 * u}px serif`;
  const nl: string[] = [''];
  p.note.split(/\s+/).forEach((wd) => {
    const t = nl[nl.length - 1] ? `${nl[nl.length - 1]} ${wd}` : wd;
    if (g.measureText(t).width > w - 16 * u && nl[nl.length - 1]) nl.push(wd);
    else nl[nl.length - 1] = t;
  });
  y += 1 * u;
  g.fillStyle = '#efe0c2';
  g.fillRect(5 * u, y - 4 * u, w - 10 * u, nl.length * 5.2 * u + 4 * u);
  g.fillStyle = '#2a1a10';
  g.textAlign = 'left';
  nl.forEach((ln, i) => g.fillText(ln, 8 * u, y + 1.5 * u + i * 5.2 * u));
}

/** The console TV's picture: the mood report, static, a test card, or nothing on. */
export function drawTv(g: CanvasRenderingContext2D, w: number, h: number, ch: number, mood: string, t: number) {
  const k = ((ch % 4) + 4) % 4;
  if (k === 1) {
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) px(g, (x * 7 + y * 13 + Math.floor(t * 60) * 31) % 17 > 8 ? '#cfcfcf' : '#4a4a4a', x, y, 2, 2);
    return;
  }
  if (k === 2) {
    ['#e0e0e0', '#e0d040', '#40d0d0', '#40c040', '#c040c0', '#c04040', '#4040c0'].forEach((c, i) => px(g, c, Math.floor((i * w) / 7), 0, Math.ceil(w / 7), h));
    return;
  }
  px(g, k === 0 ? '#b86a3a' : '#4a3a6a', 0, 0, w, h);
  g.fillStyle = '#fff3dc';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold ${Math.round(h * 0.13)}px monospace`;
  if (k === 0) {
    g.fillText("TONIGHT'S MOOD", w / 2, h * 0.36);
    g.font = `bold ${Math.round(h * 0.2)}px monospace`;
    g.fillText(mood, w / 2, h * 0.62);
  } else {
    g.fillText('NOTHING ON.', w / 2, h * 0.4);
    g.fillText('PLAY SOMETHING?', w / 2, h * 0.6);
  }
}

/** A clock face (the starburst clock over the door): the player's own time. */
export function drawClockFace(g: CanvasRenderingContext2D, w: number, h: number, now: Date) {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#fff3dc';
  g.beginPath();
  g.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#2a1a10';
  g.lineWidth = 3;
  g.stroke();
  const hand = (a: number, len: number, lw: number) => {
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(w / 2, h / 2);
    g.lineTo(w / 2 + Math.sin(a) * len, h / 2 - Math.cos(a) * len);
    g.stroke();
  };
  const m = now.getMinutes();
  hand(((now.getHours() % 12) + m / 60) * (Math.PI / 6), w * 0.24, 4);
  hand(m * (Math.PI / 30), w * 0.36, 3);
}

/** The mood room's layout, room-local (shared with backlog.ts, which puts the pedestal in the pit). */
/** The conversation pit: center x, z and half-widths x, z of its oval. */
export const MOOD_PIT: [number, number, number, number] = [0, 20.4, 4.3, 2.5];
/** The pit's floor, below the room's. */
export const MOOD_PIT_FLOOR = -0.9;
/** The supergraphic's bottom edge, on every wall. */
export const MOOD_BAND_Y = 3.15;
/** The raised back: from here to the back wall, this high (two steps up). */
export const MOOD_RAISE_Z = 23.7;
export const MOOD_RAISE_H = 0.36;
