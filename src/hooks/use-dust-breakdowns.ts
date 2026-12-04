
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { queryKeys } from '@/hooks/use-query-keys';
import type { Tables } from '@/integrations/supabase/types';

export interface GameDustBreakdown {
  gameId: number;
  gameName: string;
  dustScore: number;
  ageScore: number;
  ownershipScore: number;
  qualityScore: number; // New 5-factor field
  priceScore: number;   // New 5-factor field
  genreScore: number;   // New 5-factor field
  playtimeFactor: number;
  imageUrl: string | null;
  headerImage: string | null;
  releaseDate: string | null;
  playtimeMinutes: number;
}

export const useDustBreakdowns = () => {
  const { user } = useAuth();

  return useQuery({
    queryKey: queryKeys.dustBreakdowns(user?.id),
    queryFn: async (): Promise<GameDustBreakdown[]> => {
      if (!user) return [];

      // Page through all rows: a single request is capped at 1,000 rows.
      // Paging needs a stable order, so game_id breaks ties on dust score.
      const PAGE_SIZE = 1000;
      const data: Tables<'game_dust_breakdowns'>[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data: page, error } = await supabase
          .from('game_dust_breakdowns')
          .select('*')
          .eq('user_id', user.id)
          .order('current_dust_score', { ascending: false })
          .order('game_id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);

        if (error) {
          console.error('Error fetching dust breakdowns:', error);
          return [];
        }

        if (page && page.length > 0) data.push(...page);
        if ((page?.length ?? 0) < PAGE_SIZE) break;
      }

      return data.map(breakdown => ({
        gameId: breakdown.game_id,
        gameName: breakdown.game_name,
        dustScore: breakdown.current_dust_score,
        ageScore: breakdown.age_score,
        ownershipScore: breakdown.ownership_score,
        qualityScore: breakdown.quality_score,
        priceScore: breakdown.price_score,
        genreScore: breakdown.genre_score,
        playtimeFactor: breakdown.playtime_factor,
        // image_url is often a bare Steam icon hash, not a URL: use the header image
        // first, and image_url only when it's a full URL.
        imageUrl: breakdown.header_image
          || (typeof breakdown.image_url === 'string' && breakdown.image_url.startsWith('http') ? breakdown.image_url : null),
        headerImage: breakdown.header_image,
        releaseDate: breakdown.release_date,
        playtimeMinutes: breakdown.playtime_minutes || 0
      }));
    },
    enabled: !!user,
    staleTime: 30 * 60 * 1000, // 30 minutes (extended for edge function optimization)
  });
};
