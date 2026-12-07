
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { queryKeys } from '@/hooks/use-query-keys';
import { devLog } from '../lib/dev-log';
import { NOT_HIDDEN_OR_FILTER, UNPLAYED_OR_FILTER, isNotAGame } from '@/lib/library-rules';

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

      // Library value uses LIST price (src/lib/library-rules.ts), the same way the
      // database does (list_price_cents): Steam's latest pre-discount price from
      // game_prices when known, else the catalog's games.price_cents. Load ALL of
      // the user's unplayed, counted games (paged past the 1,000-row cap), then
      // pick the 3 priciest.
      const PAGE_SIZE = 1000;
      type Row = { game_id: number; games: { id: number; name: string; header_image: string | null; price_cents: number | null; tags: string[] | null } };
      const unplayedGames: Row[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data: page, error: gamesError } = await supabase
          .from('user_games')
          .select(`
            game_id,
            games!inner(
              id,
              name,
              header_image,
              price_cents,
              tags
            )
          `)
          .eq('user_id', user.id)
          .is('removed_at', null)
          .or(UNPLAYED_OR_FILTER)
          .or(NOT_HIDDEN_OR_FILTER)
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);

        if (gamesError) {
          console.error('Error fetching unplayed games:', gamesError);
          throw gamesError;
        }

        if (page && page.length > 0) unplayedGames.push(...(page as unknown as Row[]));
        if ((page?.length ?? 0) < PAGE_SIZE) break;
      }

      if (unplayedGames.length === 0) {
        return [];
      }

      // Same rule as the database (list_price_cents / validate_and_clean_game_price):
      // 0 is a real price (free now), so a game that went free isn't listed at an
      // old price.
      const validPrice = (cents: number | null | undefined) =>
        cents != null && cents >= 0 && cents <= 50000 ? cents : null;

      const listPrice = new Map<number, number>();
      for (const row of unplayedGames) {
        const cents = validPrice(row.games.price_cents);
        if (cents != null) listPrice.set(row.game_id, cents);
      }

      // Newer list prices from game_prices take precedence, in chunks.
      const ids = unplayedGames.map(row => row.game_id);
      const CHUNK_SIZE = 200;
      for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
        const { data: prices, error: pricesError } = await supabase
          .from('game_prices')
          .select('app_id, initial_price_cents')
          .in('app_id', ids.slice(i, i + CHUNK_SIZE))
          .not('initial_price_cents', 'is', null);
        if (pricesError) {
          console.error('Error fetching game prices:', pricesError);
          throw pricesError;
        }
        for (const row of prices || []) {
          const cents = validPrice(row.initial_price_cents);
          if (cents != null) listPrice.set(row.app_id, cents);
        }
      }

      const result: TopExpensiveGame[] = unplayedGames
        .filter(row => !isNotAGame(row.games.name, row.games.tags) && (listPrice.get(row.game_id) ?? 0) > 0)
        .sort((a, b) => listPrice.get(b.game_id)! - listPrice.get(a.game_id)! || a.game_id - b.game_id)
        .slice(0, 3)
        .map(row => ({
          id: row.game_id,
          name: row.games.name,
          price: listPrice.get(row.game_id)! / 100,
          currency: 'USD',
          headerImage: row.games.header_image,
        }));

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
