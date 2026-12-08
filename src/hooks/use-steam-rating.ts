import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ratingFromRow, type SteamReviewSummary } from '@/lib/steam-rating';

/**
 * Steam's all-time rating for one game, from the games table (filled by the enrichment
 * job, docs/runbooks/steam-ratings-2026-12.md). Readable signed out too, so the front
 * page's picker uses it as well. Null while loading, on error, or when there's none.
 */
export function useSteamRating(appId: number | null | undefined): SteamReviewSummary | null {
  const { data } = useQuery({
    queryKey: ['steam-rating', appId],
    enabled: !!appId && appId > 0,
    staleTime: 6 * 60 * 60 * 1000,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('games')
        .select('steam_review_score, steam_review_percent, steam_review_count')
        .eq('id', appId!)
        .maybeSingle();
      if (error) throw error;
      return ratingFromRow(data);
    },
  });
  return data ?? null;
}
