import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { NOT_HIDDEN_OR_FILTER, isNotAGame } from '@/lib/library-rules';

export type ProfileStats = {
  metrics: {
    total_games: number;
    played_games: number;
    unplayed_games: number;
    /** null for visitors when the member is ANONYMOUS on the leaderboard: see dust_band. */
    total_dust_score: number | null;
    /** null for visitors when the member is ANONYMOUS on the leaderboard: see clean_band. */
    clean_score: number | null;
    clean_score_tier: string;
    clean_streak: number;
    total_library_value_cents: number;
    /** null for visitors when the member's playtime switch is off. */
    total_playtime_hours: number | null;
    recently_played_count: number;
    /**
     * Visitors only: the floor of the member's dust / clean tier (src/store/lib/arcade.ts), sent in
     * place of the exact score for ANONYMOUS members, whose exact score would match their row on
     * the board. Undefined before the privacy runbook (docs/runbooks/privacy-fixes-2026-12.md).
     */
    dust_band?: number;
    clean_band?: number;
  } | null;
  /** Owners get counts; visitors get genre names only. */
  genreStats: Array<{
    genre_name: string;
    game_count?: number;
    percentage?: number;
  }>;
  dustiestGame: {
    game_name: string;
    current_dust_score: number;
    header_image?: string;
  } | null;
  topPlayedGame: {
    game_name: string;
    /** null for visitors when the member's playtime switch is off. */
    playtime_hours: number | null;
  } | null;
  leaderboardRank: number | null;
};

/**
 * Fetches all necessary stats for a user's profile.
 *
 * Owner path (isOwner=true) is byte-identical to the pre-hardening behavior:
 * reads directly from `user_metrics` and `game_dust_breakdowns`.
 *
 * Visitor path (isOwner=false) calls the gated RPCs `get_public_user_metrics`
 * and `get_public_dustiest_game`, which strip financial fields and game counts
 * and only return data when the target profile is public.
 */
/**
 * Current leaderboard rank: only from the latest snapshot, so someone who left
 * the leaderboard (or wasn't in the last run) shows no rank instead of an old one.
 * Reads the leaderboard_entries view, which hides anonymous players from others.
 */
async function fetchCurrentRank(userId: string): Promise<number | null> {
  const latest = await supabase
    .from('leaderboard_entries')
    .select('snapshot_date')
    .order('snapshot_date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latest.error) throw latest.error;
  if (!latest.data) return null;
  const row = await supabase
    .from('leaderboard_entries')
    .select('ranking')
    .eq('user_id', userId)
    .eq('snapshot_date', latest.data.snapshot_date)
    .maybeSingle();
  if (row.error) throw row.error;
  return (row.data?.ranking as number | null | undefined) ?? null;
}

export function useProfileStats(userId: string | undefined, isOwner: boolean = true) {
  return useQuery({
    queryKey: ['profile-stats', userId, isOwner],
    queryFn: async (): Promise<ProfileStats> => {
      if (!userId) throw new Error('User ID required');

      if (isOwner) {
        // === OWNER PATH (unchanged from pre-hardening) ===
        const [metricsResult, genreStatsResult, dustiestGameResult, topPlayedGameResult, leaderboardResult] =
          await Promise.all([
            supabase
              .from('user_metrics')
              .select('*')
              .eq('user_id', userId)
              .maybeSingle(),

            supabase
              .from('user_genre_stats')
              .select('genre_name, game_count, percentage')
              .eq('user_id', userId)
              .order('game_count', { ascending: false })
              .limit(5),

            // Same RPC as visitors: skips hidden and removed games. Owners can
            // read their own even when the profile is private.
            supabase.rpc('get_public_dustiest_game', { p_user_id: userId }),

            // Same rules as the visitor RPC: skip hidden games and extras (demos,
            // soundtracks…), and only games with some playtime. Extras can't be
            // filtered in the query, so take the top few and skip them here.
            supabase
              .from('user_games')
              .select('playtime_minutes, game_id, games(name, tags)')
              .eq('user_id', userId)
              .is('removed_at', null)
              .or(NOT_HIDDEN_OR_FILTER)
              .gt('playtime_minutes', 0)
              .order('playtime_minutes', { ascending: false })
              .order('game_id', { ascending: true })
              .limit(25),

            fetchCurrentRank(userId),
          ]);

        if (metricsResult.error) throw metricsResult.error;
        if (genreStatsResult.error) throw genreStatsResult.error;
        if (dustiestGameResult.error) throw dustiestGameResult.error;
        if (topPlayedGameResult.error) throw topPlayedGameResult.error;

        const topPlayedRow = (topPlayedGameResult.data ?? []).find(
          (row) => {
            const g = row.games as { name?: string | null; tags?: string[] | null } | null;
            return !isNotAGame(g?.name, g?.tags);
          },
        );
        const topPlayedGame = topPlayedRow
          ? {
              game_name: (topPlayedRow.games as { name?: string | null } | null)?.name || 'Unknown',
              playtime_hours: (topPlayedRow.playtime_minutes || 0) / 60,
            }
          : null;

        return {
          metrics: metricsResult.data,
          genreStats: genreStatsResult.data || [],
          dustiestGame: (() => {
            const row = Array.isArray(dustiestGameResult.data) ? dustiestGameResult.data[0] : null;
            return row
              ? { game_name: row.game_name, current_dust_score: row.current_dust_score, header_image: row.header_image ?? undefined }
              : null;
          })(),
          topPlayedGame,
          leaderboardRank: leaderboardResult,
        };
      }

      // === VISITOR PATH (public profiles only) ===
      // Routes restricted reads through SECURITY DEFINER RPCs that strip
      // financial fields, game counts, and per-game library data.
      const [metricsResult, genreStatsResult, dustiestGameResult, topPlayedGameResult, leaderboardResult] =
        await Promise.all([
          supabase.rpc('get_public_user_metrics', { p_user_id: userId }),

          // Genre names only, and only for public profiles.
          supabase.rpc('get_public_top_genres', { p_user_id: userId }),

          supabase.rpc('get_public_dustiest_game', { p_user_id: userId }),

          // Visitors can't read another user's library directly; this RPC returns
          // only the most-played non-hidden game, and only for public profiles.
          supabase.rpc('get_public_top_played_game', { p_user_id: userId }),

          fetchCurrentRank(userId),
        ]);

      if (metricsResult.error) throw metricsResult.error;
      if (genreStatsResult.error) throw genreStatsResult.error;
      if (dustiestGameResult.error) throw dustiestGameResult.error;
      if (topPlayedGameResult.error) throw topPlayedGameResult.error;

      const safeMetricsRow = Array.isArray(metricsResult.data) ? metricsResult.data[0] : null;
      // The tier floors (dust_band / clean_band) only exist once the privacy runbook's
      // SQL is applied (docs/runbooks/privacy-fixes-2026-12.md step 2). The generated
      // database types still describe the pre-SQL shape, so the two columns are read
      // through this narrow local type instead of editing the generated file. The
      // guard below keeps both answers working: while the database function sends the
      // old shape the columns are absent, so they stay undefined and the page keeps
      // showing the exact scores.
      const bandColumns = safeMetricsRow as
        | { dust_band?: number | null; clean_band?: number | null }
        | null;
      const metrics = safeMetricsRow
        ? {
            // Safe fields from RPC
            // null = hidden (anonymous member, or the playtime switch off): kept null, not 0
            total_dust_score: safeMetricsRow.total_dust_score ?? null,
            clean_score: safeMetricsRow.clean_score ?? null,
            clean_score_tier: safeMetricsRow.clean_score_tier ?? 'dusty',
            clean_streak: safeMetricsRow.clean_streak ?? 0,
            total_playtime_hours: safeMetricsRow.total_playtime_hours == null ? null : Number(safeMetricsRow.total_playtime_hours),
            dust_band: typeof bandColumns?.dust_band === 'number' ? bandColumns?.dust_band : undefined,
            clean_band: typeof bandColumns?.clean_band === 'number' ? bandColumns?.clean_band : undefined,
            recently_played_count: safeMetricsRow.recently_played_count ?? 0,
            // Restricted fields — never exposed to visitors
            total_games: 0,
            played_games: 0,
            unplayed_games: 0,
            total_library_value_cents: 0,
          }
        : null;

      const dustiestGameRow = Array.isArray(dustiestGameResult.data) ? dustiestGameResult.data[0] : null;
      const dustiestGame = dustiestGameRow
        ? {
            game_name: dustiestGameRow.game_name,
            current_dust_score: dustiestGameRow.current_dust_score,
            header_image: dustiestGameRow.header_image ?? undefined,
          }
        : null;

      const topPlayedRow = Array.isArray(topPlayedGameResult.data) ? topPlayedGameResult.data[0] : null;
      const topPlayedGame = topPlayedRow
        ? {
            game_name: topPlayedRow.game_name || 'Unknown',
            playtime_hours: topPlayedRow.playtime_minutes == null ? null : topPlayedRow.playtime_minutes / 60,
          }
        : null;

      return {
        metrics,
        genreStats: ((genreStatsResult.data as Array<{ genre_name: string }> | null) || []).map((g) => ({ genre_name: g.genre_name })),
        dustiestGame,
        topPlayedGame,
        leaderboardRank: leaderboardResult,
      };
    },
    enabled: !!userId,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}
