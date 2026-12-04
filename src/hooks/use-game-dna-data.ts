
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { parseDateOnly, isFutureDate } from '@/utils/date-only';
import { fetchAllUserGames } from '@/utils/fetch-all-user-games';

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
        // skipped by fetchAllUserGames, hidden ones below).
        fetchAllUserGames(user.id, 'game_id, hidden, games!user_games_game_id_fkey(release_date)'),
      ]);
      const counted = (ageResult as Array<{ hidden: boolean | null; games: unknown }>).filter((ug) => !ug.hidden);

      const spending = spendingResult.data ?? null;

      // Calculate age data from games with release dates
      const now = new Date();
      let totalAge = 0;
      let countWithDate = 0;
      let vintageCount = 0;

      {
        for (const ug of counted) {
          const game = ug.games as unknown as { release_date: string | null };
          // Local calendar date; skip invalid dates and upcoming releases
          const releaseDate = parseDateOnly(game?.release_date);
          if (releaseDate && !isFutureDate(releaseDate, now)) {
            const releaseYear = releaseDate.getFullYear();
            const age = now.getFullYear() - releaseYear;
            totalAge += age;
            countWithDate++;
            if (age >= 11) vintageCount++;
          }
        }
      }

      // Both figures are over games with a known (past) release date.
      return {
        spending,
        ageData: {
          avgYearsOld: countWithDate > 0 ? totalAge / countWithDate : 0,
          vintagePct: countWithDate > 0 ? (vintageCount / countWithDate) * 100 : 0,
        },
      };
    },
    enabled: !!user,
    staleTime: 10 * 60 * 1000,
  });
};
