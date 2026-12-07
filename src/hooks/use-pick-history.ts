import { useQuery, type QueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { PICK_HISTORY_MAX, type PickRow } from '@/lib/pick-history';

export const pickHistoryKey = (userId: string | undefined) => ['pick-history', userId] as const;

/** Your saved picks (newest 50), read through the "see your own picks" policy. */
export function usePickHistory() {
  const { user } = useAuth();
  return useQuery({
    queryKey: pickHistoryKey(user?.id),
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async (): Promise<PickRow[]> => {
      const { data, error } = await supabase
        .from('game_picks')
        .select('game_id, picked_at, minutes_at_pick')
        .eq('user_id', user!.id)
        .order('picked_at', { ascending: false })
        .limit(PICK_HISTORY_MAX);
      if (error) throw error;
      return data ?? [];
    },
  });
}

/**
 * Save a pick to the account. Quiet on purpose: the picker works the same if it fails (signed out,
 * offline, or the database throttled it), and this browser keeps its own list either way.
 */
export async function savePick(appId: number, queryClient?: QueryClient, userId?: string) {
  try {
    const { error } = await supabase.rpc('save_pick', { p_game_id: appId });
    if (!error && queryClient && userId) void queryClient.invalidateQueries({ queryKey: pickHistoryKey(userId) });
  } catch {
    /* quiet */
  }
}
