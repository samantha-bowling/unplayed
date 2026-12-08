import type { Inventory, StoreItem } from '../data/inventory';

/**
 * The coin-op viewer's sky (the Genre Galaxy, looked for through a telescope). Every game is a star, every
 * genre a constellation, drawn as a figure: GLADIUS the Sword for RPGs, ALEA the Die for roguelikes and so
 * on. The sky is bigger than the eyepiece and full of ordinary stars, each constellation hangs somewhere in
 * it at its own angle and size, a little crooked like a real one, and you find them by looking.
 *
 * Pure and seeded by the library: the same library gets the same sky every visit.
 */

export interface Figure {
  /** Its star-chart name, in capitals. */
  name: string;
  /** What it's a picture of. */
  nick: string;
  /** Points in a -1..1 box (y down), most important first: the brightest games take the first points. */
  p: Array<[number, number]>;
  /** The lines between points, by index. */
  e: Array<[number, number]>;
}

export const FIGURES: Record<string, Figure> = {
  RPG: { name: 'GLADIUS', nick: 'The Sword', p: [[0, -1], [0, 0.15], [0, -0.42], [-0.4, 0.15], [0.4, 0.15], [0, 0.5], [0, 0.82]], e: [[0, 2], [2, 1], [3, 1], [1, 4], [1, 5], [5, 6]] },
  Roguelikes: { name: 'ALEA', nick: 'The Die', p: [[-0.55, -0.15], [0.3, -0.15], [0.3, 0.75], [-0.55, 0.75], [-0.2, -0.6], [0.65, -0.6], [0.65, 0.3]], e: [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [1, 5], [4, 5], [5, 6], [2, 6]] },
  Puzzle: { name: 'CLAVIS', nick: 'The Key', p: [[-0.5, -0.45], [-0.75, -0.12], [-0.5, 0.2], [-0.25, -0.12], [0.2, -0.12], [0.55, -0.12], [0.55, 0.25], [0.85, -0.12], [0.85, 0.32]], e: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6], [5, 7], [7, 8]] },
  Horror: { name: 'UMBRA', nick: 'The Ghost', p: [[0, -0.78], [-0.45, -0.45], [0.45, -0.45], [-0.52, 0.15], [0.52, 0.15], [-0.52, 0.72], [0.52, 0.72], [-0.26, 0.5], [0.26, 0.5], [0, 0.76]], e: [[1, 0], [0, 2], [1, 3], [2, 4], [3, 5], [4, 6], [5, 7], [7, 9], [9, 8], [8, 6]] },
  Shooters: { name: 'SCOPUS', nick: 'The Crosshair', p: [[0, -0.6], [0.6, 0], [0, 0.6], [-0.6, 0], [0.42, -0.42], [0.42, 0.42], [-0.42, 0.42], [-0.42, -0.42], [0, -0.98], [0.98, 0], [0, 0.98], [-0.98, 0]], e: [[0, 4], [4, 1], [1, 5], [5, 2], [2, 6], [6, 3], [3, 7], [7, 0], [0, 8], [1, 9], [2, 10], [3, 11]] },
  'Sim & Sports': { name: 'POCULUM', nick: 'The Trophy', p: [[-0.55, -0.72], [0.55, -0.72], [-0.3, 0.05], [0.3, 0.05], [0, 0.18], [0, 0.42], [-0.36, 0.78], [0.36, 0.78], [-0.86, -0.42], [0.86, -0.42]], e: [[0, 1], [0, 2], [1, 3], [2, 4], [3, 4], [4, 5], [5, 6], [5, 7], [6, 7], [0, 8], [8, 2], [1, 9], [9, 3]] },
  'Action & Adventure': { name: 'MONS', nick: 'The Summit', p: [[0.3, -0.62], [-0.38, -0.18], [-0.95, 0.72], [-0.08, 0.15], [0.95, 0.72], [0.3, -1.02], [0.66, -0.9], [0.3, -0.78]], e: [[2, 1], [1, 3], [3, 0], [0, 4], [0, 5], [5, 6], [6, 7]] },
  Strategy: { name: 'TURRIS', nick: 'The Rook', p: [[-0.5, -0.35], [0.5, -0.35], [-0.35, 0.2], [0.35, 0.2], [-0.5, 0.8], [0.5, 0.8], [-0.5, -0.78], [-0.17, -0.78], [-0.17, -0.52], [0.17, -0.52], [0.17, -0.78], [0.5, -0.78]], e: [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 5], [0, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 1]] },
  Racing: { name: 'VEXILLUM', nick: 'The Flag', p: [[-0.7, -0.8], [0.65, -0.62], [0.65, 0.08], [-0.7, -0.1], [-0.7, 0.92]], e: [[0, 1], [1, 2], [2, 3], [0, 3], [3, 4]] },
  Other: { name: 'SOCCUS', nick: 'The Odd Sock', p: [[-0.25, -0.9], [0.3, -0.9], [0.3, 0.18], [0.85, 0.52], [0.68, 0.9], [0, 0.72], [-0.25, 0.28]], e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0]] },
};
/** For a genre without a figure of its own. */
export const KITE: Figure = { name: 'MILVUS', nick: 'The Kite', p: [[0, -0.85], [0.5, -0.2], [0, 0.45], [-0.5, -0.2], [0.15, 0.75], [-0.1, 1]], e: [[0, 1], [1, 2], [2, 3], [3, 0], [2, 4], [4, 5]] };

/** Half the sky's width and height: wider than the eyepiece ever shows at once. */
export const SKY = { x: 2.1, y: 1.6 };

export interface SkyStar {
  item: StoreItem;
  x: number;
  y: number;
  /** 0..1: played games shine by hours; sealed ones are faint. */
  bright: number;
  /** Twinkle phase. */
  tw: number;
  con: Constellation;
}

export interface Constellation {
  genre: string;
  color: number;
  fig: Figure;
  /** Its middle, on the sky. */
  x: number;
  y: number;
  size: number;
  /** The figure's points on the sky, and the game on each (null: a point with no game yet). */
  verts: Array<{ x: number; y: number; star: SkyStar | null }>;
  count: number;
  /** How many of its games have been played. */
  lit: number;
}

/** An ordinary star: not a game, never clickable. */
export interface FieldStar {
  x: number;
  y: number;
  bright: number;
  color: number;
  tw: number;
}

export interface TelescopeSky {
  cons: Constellation[];
  stars: SkyStar[];
  field: FieldStar[];
  /** The Milky Way's dust. */
  dust: Array<{ x: number; y: number; a: number; big: boolean }>;
}

/** A stable 0..1 from two numbers. */
export const hash01 = (n: number, k: number) => {
  let x = (Math.imul(n | 0, 2654435761) + Math.imul(k | 0, 40503)) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 3266489917) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};
const strHash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

export const figureFor = (genre: string): Figure => FIGURES[genre] ?? KITE;

export function telescopeSky(inv: Inventory, counts = { field: 1500, dust: 2600 }): TelescopeSky {
  const aisles = inv.aisles.map((a) => ({ ...a, items: a.items.filter((i) => !i.extra) })).filter((a) => a.items.length);
  const maxM = Math.max(1, ...aisles.flatMap((a) => a.items.map((i) => i.playtimeMinutes)));
  // the library's own seed: a different library, a different sky
  const seed = aisles.reduce((s, a) => (s + strHash(a.genre) * 7 + a.items.length) >>> 0, 1);
  const cons: Constellation[] = [];
  const stars: SkyStar[] = [];
  aisles.forEach((a) => {
    const h = (strHash(a.genre) + seed) >>> 0;
    // anywhere, as long as it isn't on top of another (the spacing gives a little if it has to)
    let at: { x: number; y: number } | null = null;
    for (let k = 0; k < 400 && !at; k++) {
      const x = (hash01(h, 10 + k) * 2 - 1) * (SKY.x - 0.45);
      const y = (hash01(h, 500 + k) * 2 - 1) * (SKY.y - 0.4);
      if (cons.every((c) => Math.hypot(c.x - x, c.y - y) > 0.78 - k * 0.0015)) at = { x, y };
    }
    const { x, y } = at ?? { x: 0, y: 0 };
    const fig = figureFor(a.genre);
    const size = 0.17 + hash01(h, 2) * 0.09;
    const rot = (hash01(h, 3) - 0.5) * 1.3;
    const cs = Math.cos(rot);
    const sn = Math.sin(rot);
    const games = [...a.items].sort((p, q) => q.playtimeMinutes - p.playtimeMinutes || p.title.localeCompare(q.title));
    const c: Constellation = {
      genre: a.genre,
      color: a.color,
      fig,
      x,
      y,
      size,
      count: games.length,
      lit: games.filter((g) => g.played).length,
      // a real constellation is never a perfect drawing: every point nudged a little
      verts: fig.p.map(([px, py], k) => {
        const jx = px + (hash01(h + k, 4) - 0.5) * 0.22;
        const jy = py + (hash01(h + k, 5) - 0.5) * 0.22;
        return { x: x + (jx * cs - jy * sn) * size, y: y + (jx * sn + jy * cs) * size, star: null };
      }),
    };
    cons.push(c);
    games.forEach((item, k) => {
      let sx: number;
      let sy: number;
      if (k < c.verts.length) ({ x: sx, y: sy } = c.verts[k]);
      else {
        // the rest drift loose round it, thinning out: part of the sky, not a cluster
        const an = hash01(item.appId, 1) * Math.PI * 2;
        const d = size * (0.6 + Math.pow(hash01(item.appId, 2), 0.7) * 3.2);
        sx = x + Math.cos(an) * d;
        sy = y + Math.sin(an) * d * 0.85;
      }
      const st: SkyStar = {
        item,
        x: sx,
        y: sy,
        bright: item.played ? 0.45 + 0.55 * Math.sqrt(item.playtimeMinutes / maxM) : 0.14,
        tw: hash01(item.appId, 3) * Math.PI * 2,
        con: c,
      };
      if (k < c.verts.length) c.verts[k].star = st;
      stars.push(st);
    });
  });
  // ordinary stars everywhere, most faint, a few bright: they're what makes it a search
  const tints = [0xdfe6ff, 0xfff2d8, 0xd8f0ff, 0xffe1d0];
  const field: FieldStar[] = [];
  for (let i = 0; i < counts.field; i++) {
    field.push({
      x: (hash01(i, 32) * 2 - 1) * SKY.x,
      y: (hash01(i, 33) * 2 - 1) * SKY.y,
      bright: 0.05 + Math.pow(hash01(i + seed, 31), 3.2) * 0.75,
      color: tints[i % 4],
      tw: hash01(i, 34) * Math.PI * 2,
    });
  }
  const dust: TelescopeSky['dust'] = [];
  for (let i = 0; i < counts.dust; i++) {
    const u = hash01(i, 11) * 2 - 1;
    const off = (hash01(i, 12) + hash01(i, 13) + hash01(i, 14) - 1.5) * 0.45;
    dust.push({ x: u * SKY.x * 1.1 + off * 0.4, y: u * SKY.y * 0.55 - off, a: 0.06 + hash01(i, 15) * 0.25, big: hash01(i, 16) < 0.06 });
  }
  return { cons, stars, field, dust };
}
