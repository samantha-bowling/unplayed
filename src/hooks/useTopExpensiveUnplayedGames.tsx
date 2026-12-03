
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { queryKeys } from '@/hooks/use-query-keys';
import { devLog } from '../lib/dev-log';

export interface TopExpensiveGame {
  id: number;
  name: string;
  price: number;
  currency: string;
  headerImage: string | null;
}

export const useTopExpensiveUnplayedGames = () => {
  const { user } = useAuth();

  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.topExpensiveUnplayedGames(user?.id),
    queryFn: async (): Promise<TopExpensiveGame[]> => {
      if (!user) {
        throw new Error('User not authenticated');
      }

      devLog('Fetching top expensive unplayed games...');

      // Prices live in game_prices (no FK to user_games, so the database
      // can't order user_games by them). For correctness, load ALL of the
      // user's unplayed, non-hidden games (paged past the 1,000-row cap),
      // then look up their prices in chunks and pick the 3 priciest.
      const PAGE_SIZE = 1000;
      const unplayedGames: Array<{ game_id: number; games: { id: number; name: string; header_image: string | null } }> = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data: page, error: gamesError } = await supabase
          .from('user_games')
          .select(`
            game_id,
            games!inner(
              id,
              name,
              header_image
            )
          `)
          .eq('user_id', user.id)
          .or('playtime_minutes.is.null,playtime_minutes.eq.0')
          .or('hidden.is.null,hidden.eq.false')
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);

        if (gamesError) {
          console.error('Error fetching unplayed games:', gamesError);
          throw gamesError;
        }

        if (page && page.length > 0) unplayedGames.push(...page);
        if ((page?.length ?? 0) < PAGE_SIZE) break;
      }

      if (unplayedGames.length === 0) {
        return [];
      }

      // Look up prices in chunks to keep request URLs short
      const gameIds = unplayedGames.map(item => item.game_id);
      const CHUNK_SIZE = 200;
      const chunks: number[][] = [];
      for (let i = 0; i < gameIds.length; i += CHUNK_SIZE) {
        chunks.push(gameIds.slice(i, i + CHUNK_SIZE));
      }

      const chunkResults = await Promise.all(chunks.map(chunk =>
        supabase
          .from('game_prices')
          .select('app_id, final_price_cents, currency')
          .in('app_id', chunk)
          .not('final_price_cents', 'is', null)
          .gt('final_price_cents', 0) // Only paid games
      ));

      // Highest price per game (guards against duplicate price rows)
      const priceByGame = new Map<number, { app_id: number; final_price_cents: number; currency: string | null }>();
      for (const { data: pricesData, error: pricesError } of chunkResults) {
        if (pricesError) {
          console.error('Error fetching game prices:', pricesError);
          throw pricesError;
        }
        for (const row of pricesData || []) {
          if (row.final_price_cents == null) continue;
          const existing = priceByGame.get(row.app_id);
          if (!existing || row.final_price_cents > existing.final_price_cents) {
            priceByGame.set(row.app_id, { app_id: row.app_id, final_price_cents: row.final_price_cents, currency: row.currency });
          }
        }
      }

      const pricesData = Array.from(priceByGame.values())
        .sort((a, b) => b.final_price_cents - a.final_price_cents || a.app_id - b.app_id)
        .slice(0, 3);

      if (pricesData.length === 0) {
        return [];
      }

      // Match games with prices and format result
      const result: TopExpensiveGame[] = pricesData
        .map(priceItem => {
          const gameData = unplayedGames.find(g => g.game_id === priceItem.app_id);
          if (!gameData) return null;

          return {
            id: priceItem.app_id,
            name: gameData.games.name,
            price: priceItem.final_price_cents / 100,
            currency: priceItem.currency || 'USD',
            headerImage: gameData.games.header_image,
          };
        })
        .filter((item): item is TopExpensiveGame => item !== null);

      devLog('Top expensive unplayed games loaded:', result);

      return result;
    },
    enabled: !!user,
    staleTime: 5 * 60 * 1000, // 5 minutes
    retry: 2,
  });

  return {
    data: data || [],
    isLoading,
    error,
  };
};

export default useTopExpensiveUnplayedGames;
