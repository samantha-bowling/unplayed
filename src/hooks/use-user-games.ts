import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import type { Tables } from '@/integrations/supabase/types';
import { fetchAllUserGames } from '@/utils/fetch-all-user-games';
import { isPlayedMinutes } from '@/lib/library-rules';

/**
 * The signed-in user's full library: one row per owned game, with the game's
 * catalog details nested under `games`. This is the single source of truth for
 * library data. New features should read from this hook rather than adding
 * their own `user_games` queries. (Existing hooks such as use-library-data and
 * useUnplayedData will move onto it later.)
 *
 * - Every owned game, past the 1,000-row API limit (pages are fetched in a
 *   stable order).
 * - Read-only. Hidden games are included; filter on `hidden` if needed.
 * - `games.id` is the Steam appid.
 * - Played vs unplayed: use `isPlayed()` (30+ minutes; see src/lib/library-rules.ts).
 * - Removed games (no longer in the Steam library) are never returned.
 * - `games.library_capsule`: full URL of Steam's portrait box art, or null when
 *   Steam has none or it hasn't been checked yet (fall back to header_image).
 * - `games.tags`: Steam user tags (up to 20 names, highest weight first, e.g.
 *   "Horror", "Roguelike"), or null when Steam has none or not checked yet.
 * - Refreshes automatically after an import or a library change: its cache key
 *   sits under ['libraryGames', userId], which those flows already invalidate.
 */

export type UserGameDetails = Pick<
  Tables<'games'>,
  | 'id'
  | 'name'
  | 'genres'
  | 'release_date'
  | 'header_image'
  | 'image_url'
  | 'library_capsule'
  | 'tags'
  | 'price_cents'
  | 'metacritic_score'
> &
  // Steam's player rating: always selected below; optional so rows built elsewhere
  // (the front page's floor shelf, fixtures) can leave it out and look it up per game.
  Partial<Pick<Tables<'games'>, 'steam_review_score' | 'steam_review_percent' | 'steam_review_count'>>;

export type UserGame = Pick<
  Tables<'user_games'>,
  | 'id'
  | 'game_id'
  | 'playtime_minutes'
  | 'last_played_date'
  | 'dust_score'
  | 'hidden'
  | 'acquisition_date'
  | 'notes'
> & {
  /** Catalog details. Can be null if the game row hasn't been created yet. */
  games: UserGameDetails | null;
};

const USER_GAMES_SELECT = `
  id,
  game_id,
  playtime_minutes,
  last_played_date,
  dust_score,
  hidden,
  acquisition_date,
  notes,
  games:game_id (
    id,
    name,
    genres,
    release_date,
    header_image,
    image_url,
    library_capsule,
    tags,
    price_cents,
    metacritic_score,
    steam_review_score,
    steam_review_percent,
    steam_review_count
  )
`;

/** Cache key for useUserGames. Nested under ['libraryGames', userId] on purpose (see above). */
export const userGamesQueryKey = (userId: string | undefined) =>
  ['libraryGames', userId, 'all'] as const;

/** True if the game counts as played: 30+ minutes (src/lib/library-rules.ts). */
export const isPlayed = (game: Pick<UserGame, 'playtime_minutes'>): boolean =>
  isPlayedMinutes(game.playtime_minutes);

export function useUserGames() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: userGamesQueryKey(userId),
    enabled: Boolean(userId),
    queryFn: async (): Promise<UserGame[]> => {
      if (!userId) return [];
      const rows = await fetchAllUserGames(userId, USER_GAMES_SELECT, {
        column: 'id',
        ascending: true,
      });
      return rows as UserGame[];
    },
  });
}
