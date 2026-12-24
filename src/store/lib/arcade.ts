/**
 * The arcade's two cabinets, as numbers: DUST DYNASTY (the dust leaderboard: who has the most
 * neglected library) and CLEAN SWEEP (the clean score leaderboard: who's working through theirs).
 * The tiers are the classic site's (components/dust/DustScoreBreakdown, CleanScoreBreakdown); the
 * per-game bonuses are the database's calculate_enhanced_dust_score, so the bonus round shows the
 * real formula.
 */
import type { Inventory, StoreItem } from '../data/inventory';
import { isExtraTitle } from '@/lib/library-rules';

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
  { name: 'Dust Bunnies', min: 1500 },
  { name: 'Duststorm Warning', min: 3500 },
  { name: 'Stockroom Overflow', min: 7500 },
  { name: 'Back-Room Empire', min: 15000 },
  { name: 'Museum Wing', min: 35000 },
  { name: 'Mythical Archive', min: 75000 },
] as const;

/** The classic site's clean tiers, lowest first (out of 100). */
export const CLEAN_TIERS = [
  { name: 'Gathering Dust', min: 0 },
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
  /** playtime multiplier: 1 under 30 minutes, 0.6 to 2 hours, 0.3 to 6 hours, 0 after that */
  factor: number;
  score: number;
}

/** The date n calendar years before `now` (UTC), the way Postgres's `now() - interval 'n years'` counts. */
const yearsBefore = (now: number, n: number) => {
  const d = new Date(now);
  d.setUTCFullYear(d.getUTCFullYear() - n);
  return d.getTime();
};
const SLOW_GENRES = ['strategy', 'simulation', 'rpg'];
const QUICK_GENRES = ['action', 'arcade', 'racing', 'sports', 'fighting'];

/**
 * One game's dust, the same way the database's calculate_enhanced_dust_score does it
 * (docs/runbooks/data-c-the-numbers.md), case for case. Worked out here only where the
 * database's own breakdown isn't to hand (the demo, dev previews, just after an import);
 * signed in, the cabinet reads game_dust_breakdowns.
 */
export function dustBonuses(item: Pick<StoreItem, 'releaseDate' | 'metacritic' | 'priceCents' | 'genres' | 'playtimeMinutes'>, now = Date.now()): DustBonuses {
  // release dates are calendar dates: 'YYYY-MM-DD' parses as UTC midnight
  const released = item.releaseDate ? Date.parse(item.releaseDate.slice(0, 10)) : NaN;
  const today = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  const age = Number.isNaN(released)
    ? 15 // unknown: the middle
    : released > today
      ? 0 // coming soon
      : released < yearsBefore(now, 15) ? 30
      : released < yearsBefore(now, 10) ? 25
      : released < yearsBefore(now, 5) ? 20
      : released < yearsBefore(now, 2) ? 15
      : released < yearsBefore(now, 1) ? 10
      : 5;
  const m = item.metacritic;
  const critic = m == null ? 6 : m >= 90 ? 20 : m >= 80 ? 17 : m >= 70 ? 14 : m >= 60 ? 10 : 6;
  const p = item.priceCents;
  // unknown price scores the middle tier, not the free one
  const price = p == null ? 8 : p >= 6000 ? 15 : p >= 4000 ? 12 : p >= 2000 ? 10 : p >= 1000 ? 8 : p > 0 ? 5 : 2;
  const has = (words: string[]) => item.genres.some((g) => words.some((w) => g.toLowerCase().includes(w)));
  const genre = has(SLOW_GENRES) ? 10 : has(QUICK_GENRES) ? 5 : 7;
  const t = item.playtimeMinutes ?? 0;
  // in tenths, so the rounding matches the database's exact arithmetic
  const tenths = t < 30 ? 10 : t < 120 ? 6 : t < 360 ? 3 : 0;
  const base = age + critic + price + genre;
  const score = tenths === 0 ? 0 : Math.max(1, Math.min(100, Math.floor((base * tenths) / 10)));
  return { age, critic, price, genre, factor: tenths / 10, score };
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
  // counted games only (not hidden, not extras): the same games as the Dust Score
  const items = inv.counted;
  const byApp = new Map(items.map((i) => [i.appId, i]));
  let games: TallyGame[];
  if (breakdowns?.length) {
    games = breakdowns.filter((b) => !isExtraTitle(b.gameName)).map((b) => ({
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

/** A leaderboard row, as useLeaderboardData returns it (only what a board needs). */
export interface BoardEntry {
  ranking: number | null;
  clean_ranking: number | null;
  previous_ranking: number | null;
  /** Yesterday's clean rank; null when new. */
  previous_clean_ranking?: number | null;
  dust_score: number;
  clean_score: number;
  username: string | null;
  is_anonymous: boolean;
}

/**
 * A cabinet's high score table: the top `show` rows of the board, and your own line (from your own
 * snapshot row, useLeaderboardData's userEntry, so the rank and the score always agree).
 */
export function toBoard(
  entries: BoardEntry[] | null | undefined,
  own: { rank: number; score: number; move: number | null } | null,
  kind: 'dust' | 'clean',
  show = 10,
): Board {
  const rows: BoardRow[] = (entries ?? []).slice(0, show).map((e, i) => {
    const rank = kind === 'dust' ? e.ranking : e.clean_ranking;
    const before = kind === 'dust' ? e.previous_ranking : e.previous_clean_ranking;
    return {
      rank: rank ?? i + 1,
      name: e.is_anonymous || !e.username ? '???' : arcadeName(e.username),
      score: kind === 'dust' ? e.dust_score : e.clean_score,
      // the nightly snapshot keeps yesterday's rank on both boards
      move: before != null && rank != null ? before - rank : null,
    };
  });
  return { rows, you: own ? { rank: own.rank, name: 'YOU', score: own.score, move: own.move } : null };
}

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
