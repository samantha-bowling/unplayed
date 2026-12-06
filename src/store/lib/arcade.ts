/**
 * The arcade's two cabinets, as numbers: DUST DYNASTY (the dust leaderboard: who has the most
 * neglected library) and CLEAN SWEEP (the clean score leaderboard: who's working through theirs).
 * The tiers are the classic site's (components/dust/DustScoreBreakdown, CleanScoreBreakdown); the
 * per-game bonuses are the database's calculate_enhanced_dust_score, so the bonus round shows the
 * real formula.
 */
import type { Inventory, StoreItem } from '../data/inventory';

/** One line of a high score table. `move`: places up (+) or down (-) since the snapshot before, when known. */
export interface BoardRow {
  rank: number;
  name: string;
  score: number;
  move: number | null;
}
export interface Board {
  rows: BoardRow[];
  /** Your own line, when you're on the board. */
  you: BoardRow | null;
}

/** The classic site's dust tiers, lowest first: the cabinet calls them levels. */
export const DUST_TIERS = [
  { name: 'Freshly Polished', min: 0 },
  { name: 'Light Dusting', min: 500 },
  { name: 'Dust Storm Brewing', min: 1500 },
  { name: 'Duststorm Warning', min: 3500 },
  { name: "Hoarder's Horizon", min: 7500 },
  { name: 'Dust Dynasty', min: 15000 },
  { name: 'Legendary Collector', min: 35000 },
  { name: 'Mythical Archive', min: 75000 },
] as const;

/** The classic site's clean tiers, lowest first (out of 100). */
export const CLEAN_TIERS = [
  { name: 'Filthy Casual', min: 0 },
  { name: 'Needs a Wipe', min: 25 },
  { name: 'Reasonably Clean', min: 50 },
  { name: 'Dust-Free Shelf', min: 75 },
  { name: 'Pristine Collection', min: 90 },
] as const;

export function dustLevel(total: number) {
  let i = 0;
  while (i < DUST_TIERS.length - 1 && total >= DUST_TIERS[i + 1].min) i++;
  const tier = DUST_TIERS[i];
  const next = DUST_TIERS[i + 1] ?? null;
  return {
    level: i + 1,
    of: DUST_TIERS.length,
    name: tier.name,
    next: next ? { level: i + 2, name: next.name, toGo: next.min - total } : null,
    /** 0..1 through this level */
    progress: next ? (total - tier.min) / (next.min - tier.min) : 1,
  };
}

export function cleanTier(score: number) {
  let i = 0;
  while (i < CLEAN_TIERS.length - 1 && score >= CLEAN_TIERS[i + 1].min) i++;
  return CLEAN_TIERS[i].name;
}

/** One game's dust, factor by factor (the database's calculate_enhanced_dust_score). */
export interface DustBonuses {
  age: number;
  critic: number;
  price: number;
  genre: number;
  /** playtime multiplier: 1 never played .. 0.1 for 6+ hours */
  factor: number;
  score: number;
}

const YEAR = 365.25 * 24 * 3600 * 1000;
/**
 * Worked out here only where the database's own breakdown isn't to hand (the demo and dev
 * previews); signed in, the cabinet reads game_dust_breakdowns.
 */
export function dustBonuses(item: StoreItem, now = Date.now()): DustBonuses {
  const yrs = item.releaseDate ? (now - Date.parse(item.releaseDate)) / YEAR : null;
  const age = yrs === null ? 15 : yrs > 15 ? 30 : yrs > 10 ? 25 : yrs > 5 ? 20 : yrs > 2 ? 15 : yrs > 1 ? 10 : 5;
  const m = item.metacritic;
  const critic = m == null ? 6 : m >= 90 ? 20 : m >= 80 ? 17 : m >= 70 ? 14 : m >= 60 ? 10 : 6;
  const p = item.priceCents ?? 0;
  const price = p >= 6000 ? 15 : p >= 4000 ? 12 : p >= 2000 ? 10 : p >= 1000 ? 8 : p > 0 ? 5 : 2;
  const g = item.genres.join(' ').toLowerCase();
  const genre = /strategy|simulation|rpg/.test(g) ? 10 : /action|arcade|racing|sports|fighting/.test(g) ? 5 : 7;
  const t = item.playtimeMinutes;
  const factor = !t ? 1 : t < 30 ? 0.9 : t < 120 ? 0.6 : t < 360 ? 0.3 : 0.1;
  return { age, critic, price, genre, factor, score: Math.max(1, Math.min(100, Math.floor((age + critic + price + genre) * factor))) };
}

/** A game in the bonus round: what it is, and what each factor added. */
export interface TallyGame {
  item: StoreItem | null;
  title: string;
  year: string | null;
  bonuses: DustBonuses;
}
export interface DustTally {
  /** The dustiest few, shown one by one. */
  top: TallyGame[];
  /** How many games in all, and the dust of the rest (rolled up fast). */
  count: number;
  rest: number;
  total: number;
}

/** Database breakdown rows (hooks/use-dust-breakdowns), when signed in. */
export interface BreakdownRow {
  gameId: number;
  gameName: string;
  dustScore: number;
  ageScore: number;
  qualityScore: number;
  priceScore: number;
  genreScore: number;
  playtimeFactor: number;
  releaseDate: string | null;
}

export function dustTally(inv: Inventory, breakdowns: BreakdownRow[] | null, show = 5): DustTally {
  const items = [...inv.shelved, ...inv.stockroom].filter((i) => !i.extra);
  const byApp = new Map(items.map((i) => [i.appId, i]));
  let games: TallyGame[];
  if (breakdowns?.length) {
    games = breakdowns.map((b) => ({
      item: byApp.get(b.gameId) ?? null,
      title: b.gameName,
      year: b.releaseDate?.slice(0, 4) ?? null,
      bonuses: { age: b.ageScore, critic: b.qualityScore, price: b.priceScore, genre: b.genreScore, factor: b.playtimeFactor, score: b.dustScore },
    }));
  } else {
    games = items.map((i) => ({ item: i, title: i.title, year: i.releaseDate?.slice(0, 4) ?? null, bonuses: dustBonuses(i) }));
  }
  games.sort((a, b) => b.bonuses.score - a.bonuses.score);
  const total = games.reduce((t, g) => t + g.bonuses.score, 0);
  const top = games.slice(0, show);
  return { top, count: games.length, rest: total - top.reduce((t, g) => t + g.bonuses.score, 0), total };
}

/** The clean score's four parts (out of 35, 30, 20 and 15) and the play streak. */
export interface CleanParts {
  conversion: number;
  recency: number;
  depth: number;
  diversity: number;
  streakDays: number;
}
export const cleanTotal = (c: CleanParts) => c.conversion + c.recency + c.depth + c.diversity;

/** What a cabinet's screen shows between plays: a short high score table, and your line under it. */
export interface AttractTable {
  title: string;
  rows: Array<{ name: string; score: string }>;
  you: { name: string; score: string } | null;
}
export interface AttractTables {
  dust: AttractTable;
  clean: AttractTable | null;
}

/** Short, upper-case, arcade-safe: what fits a high score line. */
export const arcadeName = (s: string, n = 10) => s.toUpperCase().replace(/[^A-Z0-9 ?]/g, '').trim().slice(0, n) || '???';
