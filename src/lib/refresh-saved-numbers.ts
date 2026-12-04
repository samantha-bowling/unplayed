import type { QueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { queryKeys } from '@/hooks/use-query-keys';
import { devWarn } from '@/lib/dev-log';

/**
 * Recalculates the user's saved numbers (metrics, spending, genres, shelf life,
 * per-game dust) after a change that affects them, such as hiding a game or
 * marking it played, then refreshes every view that reads them.
 *
 * Best-effort: a failure leaves the old numbers until the next refresh.
 */
export async function refreshSavedNumbers(queryClient: QueryClient, userId: string): Promise<void> {
  try {
    // One call refreshes user_metrics, user_spending_metrics, user_genre_stats and
    // user_shelf_life together (see docs/runbooks/data-c-the-numbers.md).
    const { error: metricsError } = await supabase.rpc('calculate_user_metrics_with_clean_score', {
      p_user_id: userId,
    });
    if (metricsError) throw metricsError;

    const { error: dustError } = await supabase.rpc('refresh_user_dust_breakdowns', { p_user_id: userId });
    if (dustError) throw dustError;
  } catch (err) {
    devWarn('Refreshing saved numbers failed (non-critical):', err);
  }

  await Promise.all([
    ...queryKeys.helpers.phase2Metrics(userId).map(key => queryClient.invalidateQueries({ queryKey: key })),
    // Profile pages read the saved numbers too.
    queryClient.invalidateQueries({ queryKey: ['profile-stats', userId] }),
  ]);
}

/**
 * Refreshes every view that lists the user's games after a change to them (hide,
 * note, import): Library lists and counts, the Home picker and preview, Spend's
 * top-unplayed list and Library DNA. Prefix keys, so every page/filter variant
 * is covered. Saved numbers are refreshSavedNumbers' job.
 */
export async function invalidateLibraryViews(queryClient: QueryClient, userId: string): Promise<void> {
  const keys: ReadonlyArray<readonly unknown[]> = [
    ['paginated-library-games', userId],
    ['library-games-count', userId],
    ['libraryGames', userId],
    queryKeys.unplayedData(userId),
    queryKeys.topExpensiveUnplayedGames(userId),
    ['game-dna-extra', userId],
    queryKeys.detailedDustData(userId),
  ];
  await Promise.all(keys.map(queryKey => queryClient.invalidateQueries({ queryKey })));
}
