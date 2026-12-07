
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { gameAgeData } from '@/utils/game-dna-utils';
import { fetchAllUserGames } from '@/utils/fetch-all-user-games';
import { isCounted } from '@/lib/library-rules';

interface GameDNAExtraData {
  spending: {
    total_spent_cents: number;
    free_games: number;
    paid_games: number;
    total_games: number;
  } | null;
  ageData: {
    avgYearsOld: number;
    vintagePct: number;
  };
}

export const useGameDNAData = () => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['game-dna-extra', user?.id],
    queryFn: async (): Promise<GameDNAExtraData> => {
      if (!user) return { spending: null, ageData: { avgYearsOld: 0, vintagePct: 0 } };

      // Fetch spending and game ages in parallel
      const [spendingResult, ageResult] = await Promise.all([
        supabase
          .from('user_spending_metrics')
          .select('total_spent_cents, free_games, paid_games, total_games')
          .eq('user_id', user.id)
          .single(),
        // Every counted game (paged past the 1,000-row limit; removed games are
        // skipped by fetchAllUserGames, hidden ones and extras below).
        fetchAllUserGames(user.id, 'game_id, hidden, games!user_games_game_id_fkey(release_date, name, tags)'),
      ]);
      const counted = (ageResult as Array<{ hidden: boolean | null; games: { name: string | null; release_date: string | null; tags: string[] | null } | null }>).filter(
        (ug) => isCounted(ug),
      );

      const spending = spendingResult.data ?? null;

      // Both figures are over games with a known (past) release date.
      return {
        spending,
        ageData: gameAgeData(counted.map((ug) => ug.games?.release_date)),
      };
    },
    enabled: !!user,
    staleTime: 10 * 60 * 1000,
  });
};
