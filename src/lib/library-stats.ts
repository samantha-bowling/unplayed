import { byRating, isPlayersPick } from '@/lib/steam-rating';
import type { StoreItem } from '@/store/data/inventory';
import { isFutureDate, parseDateOnly } from '@/utils/date-only';

/**
 * The Library's Genres, Shelf Life and Overview tabs (Classic v2, board V2Library), worked out from the
 * games that count (inventory.counted: no hidden games, extras or software), so every number here
 * matches the header and the rest of the site. Played = 30+ minutes (StoreItem.played).
 */

export interface GenreStat {
  genre: string;
  total: number;
  played: number;
  unplayed: number;
}

/** Games per genre (a game can be in several), most first; ties by name. */
export function genreStats(items: StoreItem[]): GenreStat[] {
  const by = new Map<string, GenreStat>();
  for (const i of items) {
    for (const g of new Set(i.genres)) {
      const s = by.get(g) ?? { genre: g, total: 0, played: 0, unplayed: 0 };
      s.total++;
      if (i.played) s.played++;
      else s.unplayed++;
      by.set(g, s);
    }
  }
  return [...by.values()].sort((a, b) => b.total - a.total || a.genre.localeCompare(b.genre));
}

/** The genres with the fewest games (at least 2, so one stray tag isn't "niche"). */
export const nicheGenres = (stats: GenreStat[], n = 3): GenreStat[] =>
  stats
    .filter((g) => g.total >= 2)
    .sort((a, b) => a.total - b.total || a.genre.localeCompare(b.genre))
    .slice(0, n);

/** The unplayed pizza: sealed games by genre, the top 7 slices and the rest as OTHER. */
export function pizzaSlices(stats: GenreStat[], n = 7): Array<{ label: string; value: number }> {
  const sealed = stats.filter((g) => g.unplayed > 0).sort((a, b) => b.unplayed - a.unplayed || a.genre.localeCompare(b.genre));
  const slices = sealed.slice(0, n).map((g) => ({ label: g.genre, value: g.unplayed }));
  const rest = sealed.slice(n).reduce((s, g) => s + g.unplayed, 0);
  if (rest > 0) slices.push({ label: 'Other', value: rest });
  return slices;
}

export const AGE_BUCKETS = [
  ['new', 'BRAND NEW (THIS YEAR)'],
  ['recent', 'RECENT (1-2 YRS)'],
  ['aging', 'AGING (3-5 YRS)'],
  ['old', 'OLD (6-10 YRS)'],
  ['vintage', 'VINTAGE (11+ YRS)'],
  ['undated', 'UNDATED'],
] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number][0];

export interface ShelfLifeStats {
  /** Average age in years of the dated games, one decimal. */
  avgAge: number;
  vintage: number;
  /** Sealed and 3+ years old. */
  agingSealed: number;
  decades: Array<{ decade: string; total: number; unplayed: number }>;
  ages: Record<AgeBucket, number>;
  /** Sealed games with a release date, oldest first. */
  oldestSealed: Array<{ item: StoreItem; year: number; age: number }>;
}

/** Upcoming releases have no age yet and are left out of the age numbers. */
export function shelfLifeStats(items: StoreItem[], now = new Date()): ShelfLifeStats {
  const year = now.getFullYear();
  const ages: Record<AgeBucket, number> = { new: 0, recent: 0, aging: 0, old: 0, vintage: 0, undated: 0 };
  const decades = new Map<string, { decade: string; total: number; unplayed: number }>();
  const oldest: ShelfLifeStats['oldestSealed'] = [];
  let ageSum = 0;
  let dated = 0;
  let agingSealed = 0;
  for (const i of items) {
    const d = parseDateOnly(i.releaseDate);
    if (!d) {
      ages.undated++;
      continue;
    }
    if (isFutureDate(d, now)) continue;
    const y = d.getFullYear();
    const age = year - y;
    dated++;
    ageSum += age;
    ages[age === 0 ? 'new' : age <= 2 ? 'recent' : age <= 5 ? 'aging' : age <= 10 ? 'old' : 'vintage']++;
    const decade = `${Math.floor(y / 10) * 10}s`;
    const dec = decades.get(decade) ?? { decade, total: 0, unplayed: 0 };
    dec.total++;
    if (!i.played) dec.unplayed++;
    decades.set(decade, dec);
    if (!i.played) {
      if (age >= 3) agingSealed++;
      oldest.push({ item: i, year: y, age });
    }
  }
  oldest.sort((a, b) => a.year - b.year || a.item.title.localeCompare(b.item.title));
  return {
    avgAge: dated ? Math.round((ageSum / dated) * 10) / 10 : 0,
    vintage: ages.vintage,
    agingSealed,
    decades: [...decades.values()].sort((a, b) => a.decade.localeCompare(b.decade)),
    ages,
    oldestSealed: oldest,
  };
}

export const PLAYTIME_BUCKETS = [
  ['never', 'NEVER PLAYED'],
  ['peek', 'A QUICK PEEK (<1 H)'],
  ['casual', 'CASUAL (1-10 H)'],
  ['caught', 'CAUGHT YOU (10-50 H)'],
  ['concerning', 'CONCERNING (50 H+)'],
] as const;
export type PlaytimeBucket = (typeof PLAYTIME_BUCKETS)[number][0];

export interface OverviewStats {
  games: number;
  played: number;
  hours: number;
  /** Share of games played 30+ minutes, whole percent. */
  playedPct: number;
  buckets: Record<PlaytimeBucket, number>;
  mostPlayed: StoreItem[];
  /** Sealed games players rated best on Steam (isPlayersPick), best first. */
  gems: StoreItem[];
  topGenres: Array<{ genre: string; count: number }>;
}

export function overviewStats(items: StoreItem[], n = 5): OverviewStats {
  const buckets: Record<PlaytimeBucket, number> = { never: 0, peek: 0, casual: 0, caught: 0, concerning: 0 };
  let minutes = 0;
  for (const i of items) {
    const m = i.playtimeMinutes;
    minutes += m;
    buckets[m <= 0 ? 'never' : m < 60 ? 'peek' : m < 600 ? 'casual' : m < 3000 ? 'caught' : 'concerning']++;
  }
  const played = items.filter((i) => i.played).length;
  return {
    games: items.length,
    played,
    hours: Math.round(minutes / 60),
    playedPct: items.length ? Math.round((played / items.length) * 100) : 0,
    buckets,
    mostPlayed: items
      .filter((i) => i.playtimeMinutes > 0)
      .sort((a, b) => b.playtimeMinutes - a.playtimeMinutes)
      .slice(0, n),
    gems: items
      .filter((i) => !i.played && isPlayersPick(i.steamRating))
      .sort((a, b) => byRating(a, b) || a.title.localeCompare(b.title))
      .slice(0, n),
    topGenres: genreStats(items)
      .slice(0, 8)
      .map((g) => ({ genre: g.genre, count: g.total })),
  };
}
