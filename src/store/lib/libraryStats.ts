import type { Inventory, StoreItem } from '../data/inventory';
import { OTHER_COLOR } from '../data/inventory';
import { releaseYear } from '@/utils/date-only';

/**
 * The classic site's charts, as numbers the store's 3D versions draw from (the inchworm, the pizza,
 * the telescope's galaxy, the height marks, the cleaning log, the dust jars). Pure, from the store's
 * inventory, plus the two tables the Dust page reads when you're signed in.
 */

/** user_clean_score_breakdowns, as useCleanScoreBreakdowns returns it (signed in only). */
export interface CleanScoreRow {
  diversityScore: number;
  recencyScore: number;
  backlogConversionScore: number;
  sessionDepthScore: number;
}

/** game_dust_breakdowns averages, as the Dust page works them out (signed in only). */
export interface DustFactorRow {
  qualityScore: number;
  priceScore: number;
  ageScore: number;
  genreScore: number;
  playtimeFactor: number;
}

/** What the store knows beyond the inventory. Both null when signed out, in the demo, or still loading. */
export interface LibraryStats {
  clean: CleanScoreRow | null;
  dust: DustFactorRow | null;
}

const counted = (inv: Inventory) => inv.counted;
const colorOf = (inv: Inventory, genre: string) => inv.aisles.find((a) => a.genre === genre)?.color ?? OTHER_COLOR;
const short = (title: string) => title.split(':')[0].toUpperCase();

// ---- the cleaning log: Clean Score, the classic site's four factors and five tiers

export interface CleanLog {
  rows: Array<{ label: string; score: number; max: number }>;
  total: number;
  tier: string;
  /** From the real table; false = worked out here from the library. */
  real: boolean;
}

export const CLEAN_TIERS: Array<[number, string]> = [
  [90, 'PRISTINE COLLECTION'],
  [75, 'DUST-FREE SHELF'],
  [50, 'REASONABLY CLEAN'],
  [25, 'NEEDS A WIPE'],
  [0, 'GATHERING DUST'],
];

export function cleanLog(inv: Inventory, row: CleanScoreRow | null, now = new Date()): CleanLog {
  let d: number, r: number, c: number, s: number;
  if (row) {
    ({ diversityScore: d, recencyScore: r, backlogConversionScore: c, sessionDepthScore: s } = row);
  } else {
    // the same four factors and weights, estimated from the library (signed out / demo)
    const all = counted(inv);
    const played = all.filter((i) => i.played);
    const genresAll = new Set(all.flatMap((i) => i.genres));
    const genresPlayed = new Set(played.flatMap((i) => i.genres));
    const month = now.getTime() - 30 * 864e5;
    const recent = played.filter((i) => i.lastPlayed && new Date(i.lastPlayed).getTime() > month).length;
    d = Math.round((genresPlayed.size / Math.max(1, genresAll.size)) * 15);
    r = Math.min(30, recent * 6);
    c = Math.round((played.length / Math.max(1, all.length)) * 35);
    s = Math.round((played.filter((i) => i.playtimeMinutes >= 120).length / Math.max(1, played.length)) * 20);
  }
  const total = d + r + c + s;
  return {
    rows: [
      { label: 'VARIETY', score: d, max: 15 },
      { label: 'RECENT PLAY', score: r, max: 30 },
      { label: 'OPENED', score: c, max: 35 },
      { label: 'PROPER SESSIONS', score: s, max: 20 },
    ],
    total,
    tier: CLEAN_TIERS.find(([min]) => total >= min)![1],
    real: !!row,
  };
}

// ---- the dust jars: the five dust factors, averaged per game

export interface DustJar {
  label: string;
  /** 0..1, how full the jar is */
  level: number;
  /** The number on the label, when we have the real one. */
  value: string | null;
  line: string;
}

export function dustJars(inv: Inventory, row: DustFactorRow | null): DustJar[] {
  const lines = {
    quality: 'Better games gather more dust when nobody plays them. Critics loved these. You left them.',
    price: 'Pricier games gather more. Every unopened dollar settles somewhere.',
    age: 'Older games gather more. Some of this dust predates the store.',
    genre: 'Strategy, RPG and sim games gather it fastest. Action shakes it off.',
    play: 'The multiplier. Play a game and its jar drains. This one is mostly full.',
  };
  if (row) {
    const raw = [row.qualityScore, row.priceScore, row.ageScore, row.genreScore];
    const top = Math.max(1, ...raw);
    return [
      { label: 'QUALITY', level: row.qualityScore / top, value: String(Math.round(row.qualityScore)), line: lines.quality },
      { label: 'PRICE', level: row.priceScore / top, value: String(Math.round(row.priceScore)), line: lines.price },
      { label: 'AGE', level: row.ageScore / top, value: String(Math.round(row.ageScore)), line: lines.age },
      { label: 'GENRE', level: row.genreScore / top, value: String(Math.round(row.genreScore)), line: lines.genre },
      { label: '× PLAY', level: Math.min(1, row.playtimeFactor), value: `${row.playtimeFactor.toFixed(2)}×`, line: lines.play },
    ];
  }
  // estimated from the library: each factor's share, by the same inputs the dust job uses
  const all = counted(inv);
  const sealed = all.filter((i) => !i.played);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const year = new Date().getFullYear();
  const quality = avg(sealed.map((i) => (i.metacritic ?? 70) / 100));
  const price = avg(sealed.map((i) => Math.min(1, (i.priceCents ?? 0) / 6000)));
  const age = avg(sealed.map((i) => (i.releaseDate ? Math.min(1, (year - (releaseYear(i.releaseDate) ?? year)) / 15) : 0.3)));
  const slow = /strategy|rpg|simulation/i;
  const genre = avg(sealed.map((i) => (i.genres.some((g) => slow.test(g)) ? 1 : 0.5)));
  const top = Math.max(0.01, quality, price, age, genre);
  return [
    { label: 'QUALITY', level: quality / top, value: null, line: lines.quality },
    { label: 'PRICE', level: price / top, value: null, line: lines.price },
    { label: 'AGE', level: age / top, value: null, line: lines.age },
    { label: 'GENRE', level: genre / top, value: null, line: lines.genre },
    { label: '× PLAY', level: sealed.length / Math.max(1, all.length), value: null, line: lines.play },
  ];
}

// ---- the pizza: sealed games by genre (slices), played genres eaten (crumbs)

export interface PizzaSlice {
  genre: string;
  color: number;
  /** angle, radians */
  arc: number;
  sealed: number;
  played: number;
  oldest: StoreItem | null;
}

export function pizzaSlices(inv: Inventory): PizzaSlice[] {
  const all = counted(inv);
  const slices = inv.aisles
    .map((a) => {
      const games = all.filter((i) => i.genre === a.genre);
      const sealed = games.filter((i) => !i.played);
      const oldest = [...sealed].filter((i) => i.releaseDate).sort((x, y) => (x.releaseDate! < y.releaseDate! ? -1 : 1))[0] ?? sealed[0] ?? null;
      return { genre: a.genre, color: a.color, sealed: sealed.length, played: games.length - sealed.length, oldest, arc: 0 };
    })
    .filter((s) => s.sealed + s.played > 0);
  const total = slices.reduce((t, s) => t + s.sealed + s.played, 0) || 1;
  slices.forEach((s) => (s.arc = ((s.sealed + s.played) / total) * Math.PI * 2));
  return slices;
}

/** What each shelf comes topped with, and what SAM has to say about it. */
export type ToppingKind = 'pepperoni' | 'mushroom' | 'olive' | 'pepper' | 'pineapple' | 'meatball' | 'sausage' | 'jalapeno' | 'basil' | 'onion' | 'anchovy' | 'mystery';
const TOPPINGS: Record<string, { kind: ToppingKind; name: string; line: string }> = {
  Horror: { kind: 'olive', name: 'olives', line: 'Olives. They look at you.' },
  Roguelikes: { kind: 'mushroom', name: 'mushrooms', line: 'Mushrooms. Different every time. Same ending.' },
  Puzzle: { kind: 'pepper', name: 'peppers', line: 'Peppers. They fit together if you turn them.' },
  Cozy: { kind: 'pineapple', name: 'pineapple', line: "Pineapple. I'm not having this conversation." },
  RPG: { kind: 'pepperoni', name: 'pepperoni', line: 'Pepperoni. The chosen one. Again.' },
  Shooters: { kind: 'meatball', name: 'meatballs', line: 'Meatballs. For throwing, mostly.' },
  'Co-op & Party': { kind: 'sausage', name: 'sausage', line: 'Sausage. Needs friends. So it sat.' },
  Strategy: { kind: 'jalapeno', name: 'jalapeños', line: "Jalapeños. You'll plan around them for an hour." },
  Story: { kind: 'basil', name: 'basil', line: 'Basil. It has a backstory.' },
  'Sim & Sports': { kind: 'onion', name: 'onions', line: "Onions. Real ones. It's a sim." },
  'Action & Adventure': { kind: 'anchovy', name: 'anchovies', line: 'Anchovies. Somebody went a long way for those.' },
};
export const toppingFor = (genre: string) => TOPPINGS[genre] ?? { kind: 'mystery' as const, name: 'mystery topping', line: "I don't know what that topping is. Neither does the shop." };

/** The most toppings the pie has room for before they pile up. */
const MOST_TOPPINGS = 72;
/** How many sealed games one topping stands for: one, until a library's too big to fit on a pizza. */
export function gamesPerTopping(slices: PizzaSlice[]): number {
  const sealed = slices.reduce((t, s) => t + s.sealed, 0);
  for (const k of [1, 2, 3, 4, 5, 10, 15, 20, 25, 30, 40, 50]) if (sealed / k <= MOST_TOPPINGS) return k;
  return Math.ceil(sealed / MOST_TOPPINGS / 50) * 50;
}
/** Toppings on a slice: none on one that's all eaten, at least one on any other. */
export const toppingCount = (sl: PizzaSlice, per: number) => (sl.sealed ? Math.max(1, Math.round(sl.sealed / per)) : 0);

/** What SAM says over the intercom about a slice (`turn` counts the times you've picked it up, from 0). */
export function pizzaSliceLines(sl: PizzaSlice, turn = 0): string[] {
  const older = sl.oldest?.releaseDate ? ` (${sl.oldest.releaseDate.slice(0, 4)})` : '';
  return [
    `(intercom) ${sl.genre}: ${sl.sealed} sealed. ${sl.played ? `${sl.played} already eaten.` : 'Not one bite.'}`,
    !sl.oldest ? "(intercom) It's mostly crust." : turn % 2 ? `(intercom) ${toppingFor(sl.genre).line}` : `(intercom) Oldest slice: ${sl.oldest.title}${older}. Still warm. It isn't.`,
  ];
}

// ---- the inchworm: one segment per genre, sized by games owned

export interface WormSegment {
  genre: string;
  color: number;
  games: number;
  sealed: number;
  hours: number;
  /** radius, meters */
  r: number;
}

export function wormSegments(inv: Inventory, maxR = 0.2, minR = 0.09): WormSegment[] {
  const all = counted(inv);
  const segs = inv.aisles
    .map((a) => {
      const games = all.filter((i) => i.genre === a.genre);
      return {
        genre: a.genre,
        color: a.color,
        games: games.length,
        sealed: games.filter((i) => !i.played).length,
        hours: Math.round(games.reduce((t, i) => t + i.playtimeMinutes, 0) / 60),
        r: 0,
      };
    })
    .filter((s) => s.games > 0);
  const top = Math.max(1, ...segs.map((s) => s.games));
  segs.forEach((s) => (s.r = minR + (maxR - minR) * Math.sqrt(s.games / top)));
  return segs;
}

// ---- the telescope: every game a star, every genre a constellation

export interface Star {
  item: StoreItem;
  /** -1..1 on the sky */
  x: number;
  y: number;
  /** 0..1: played games shine by hours; sealed ones are faint */
  bright: number;
  color: number;
}

export interface Galaxy {
  stars: Star[];
  constellations: Array<{ genre: string; x: number; y: number; color: number }>;
}

/** A stable 0..1 from a number, so the sky's the same every visit. */
const hash = (n: number, k: number) => {
  const s = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

export function galaxy(inv: Inventory): Galaxy {
  const aisles = inv.aisles.filter((a) => a.items.length);
  const constellations = aisles.map((a, i) => {
    const ang = (i / Math.max(1, aisles.length)) * Math.PI * 2 + 0.4;
    const rad = 0.5 + (i % 2) * 0.12;
    return { genre: a.genre, color: a.color, x: Math.cos(ang) * rad, y: Math.sin(ang) * rad * 0.8 };
  });
  const maxH = Math.max(1, ...counted(inv).map((i) => i.playtimeMinutes));
  const stars: Star[] = [];
  aisles.forEach((a, ci) => {
    const c = constellations[ci];
    a.items
      .filter((i) => !i.extra)
      .forEach((item) => {
        const ang = hash(item.appId, 1) * Math.PI * 2;
        const d = Math.sqrt(hash(item.appId, 2)) * 0.32;
        stars.push({
          item,
          x: c.x + Math.cos(ang) * d,
          y: c.y + Math.sin(ang) * d * 0.85,
          bright: item.played ? 0.45 + 0.55 * Math.sqrt(item.playtimeMinutes / maxH) : 0.14,
          color: colorOf(inv, item.genre),
        });
      });
  });
  return { stars, constellations };
}

// ---- the height marks: one line per played game, height by hours

export interface HeightMark {
  item: StoreItem;
  hours: number;
  /** 0..1 of the door frame */
  at: number;
  /** Named on the frame (the top few). */
  named: boolean;
  label: string;
}

/** No marks when the owner keeps playtime private: the heights would be made up. */
export function heightMarks(inv: Inventory, named = 4): HeightMark[] {
  if (inv.playtimeHidden) return [];
  const played = counted(inv)
    .filter((i) => i.playtimeMinutes > 0)
    .sort((a, b) => b.playtimeMinutes - a.playtimeMinutes);
  const top = Math.max(1, played[0]?.playtimeMinutes ?? 1);
  return played.map((item, i) => {
    const hours = item.playtimeMinutes / 60;
    // square root, so the short ones don't all pile into one line on the floor
    const at = Math.sqrt(item.playtimeMinutes / top);
    return { item, hours, at, named: i < named, label: `${short(item.title).slice(0, 16)} ${hours >= 1 ? Math.round(hours) + 'H' : Math.round(item.playtimeMinutes) + 'M'}` };
  });
}
