import type { Inventory } from '../data/inventory';
import { buildGameDNA, gameAgeData, type DNAProfile } from '@/utils/game-dna-utils';
import type { UserMetrics } from '@/hooks/use-user-metrics';
import type { GenreStat } from '@/hooks/use-genre-stats';
import { dustGrade, type DustGrade } from './dustGrade';

export interface Membership {
  /** The name on the card: the Steam name, else the Unplayed username. */
  name: string;
  /** The Steam avatar (184 px). Steam's image servers allow cross-origin use, so it can be drawn on the card and saved. */
  photoUrl: string | null;
  /** The profile tagline, for the back of the card. */
  tagline: string | null;
  /** A stable card number, from the account id (or the library, signed out). */
  number: string;
  /** Year the account was made, when we know it. */
  since: string | null;
  dna: DNAProfile;
  grade: DustGrade;
  titles: number;
  /** Hours played; null on a public card whose owner turned playtime off (src/lib/card-snapshot.ts). */
  hours: number | null;
  topGenre: string | null;
  /** The public profile link, when the profile is public. */
  profileUrl: string | null;
  /** The card theme (`users.profile_theme`; see src/lib/card-themes.ts). Missing = HOUSE, the original card. */
  theme?: string | null;
}

/**
 * The membership card's numbers: the classic site's Library DNA (same builder, buildGameDNA), fed from
 * the store's own inventory instead of four separate queries, so it works the same signed in or not.
 * Prices are Steam's current list prices, like the classic site's Bargain Hunter.
 */
export function buildMembership(
  inv: Inventory,
  who: { id?: string | null; name?: string | null; photoUrl?: string | null; tagline?: string | null; createdAt?: string | null; publicProfile?: boolean; theme?: string | null },
): Membership {
  const counted = inv.counted;
  const played = counted.filter((i) => i.played);
  const minutes = counted.reduce((t, i) => t + i.playtimeMinutes, 0);
  const totalDust = counted.reduce((t, i) => t + (i.dustScore ?? 0), 0);
  const metrics: UserMetrics = {
    totalGames: counted.length,
    unplayedGames: counted.length - played.length,
    playedGames: played.length,
    totalDustScore: totalDust,
    averageDustScore: counted.length ? totalDust / counted.length : 0,
    cleanScore: 0,
    cleanScoreTier: '',
    cleanStreak: 0,
    totalLibraryValueCents: counted.reduce((t, i) => t + (i.priceCents ?? 0), 0),
    unplayedValueCents: counted.filter((i) => !i.played).reduce((t, i) => t + (i.priceCents ?? 0), 0),
    totalPlaytimeHours: minutes / 60,
    recentlyPlayedCount: 0,
    lastCalculated: '',
  };
  const byGenre = new Map<string, number>();
  counted.forEach((i) => i.genres.forEach((g) => byGenre.set(g, (byGenre.get(g) ?? 0) + 1)));
  // like user_genre_stats: share of counted games with the genre (a game can have several)
  const genreStats: GenreStat[] = [...byGenre.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([genre_name, game_count]) => ({ id: genre_name, genre_name, game_count, percentage: (game_count / Math.max(1, counted.length)) * 100, color_hex: '', last_calculated: '' }));
  const priced = counted.filter((i) => i.priceCents !== null);
  // a card number (and surprising stat) that's the same every visit: from the account id, or from what's on the shelves
  const seedText = who.id ?? counted.map((i) => i.appId).join(',');
  const dna = buildGameDNA({
    metrics,
    genreStats,
    spendingMetrics: {
      total_spent_cents: metrics.totalLibraryValueCents,
      free_games: priced.filter((i) => i.priceCents === 0).length,
      paid_games: priced.filter((i) => (i.priceCents ?? 0) > 0).length,
      total_games: counted.length,
    },
    // the same ages as the classic Library DNA
    gameAgeData: gameAgeData(counted.map((i) => i.releaseDate)),
    // the same surprising stat every visit (the card shouldn't change each time it's printed)
    seed: seedText,
  });
  let h = 2166136261;
  for (let k = 0; k < seedText.length; k++) h = Math.imul(h ^ seedText.charCodeAt(k), 16777619);
  const digits = String(Math.abs(h)).padStart(10, '0').slice(0, 10);
  return {
    name: who.name?.trim() || 'Player One',
    photoUrl: who.photoUrl || null,
    tagline: who.tagline?.trim() || null,
    number: `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`,
    since: who.createdAt ? String(new Date(who.createdAt).getFullYear()) : null,
    dna,
    grade: dustGrade(inv),
    titles: counted.length,
    hours: Math.round(minutes / 60),
    topGenre: inv.aisles.find((a) => a.genre !== 'Other')?.genre ?? null,
    profileUrl: who.publicProfile && who.id ? `${typeof window === 'undefined' ? '' : window.location.origin}/u/${who.id}` : null,
    theme: who.theme ?? null,
  };
}
