import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { useProfile } from '@/hooks/use-profile';
import { useUserGames } from '@/hooks/use-user-games';
import { isStoreEnabled } from '@/store';
import { hasLocalCardPrinted, showVisitNudges } from '@/lib/store-visit';

const marked = new Set<string>();

/**
 * Remember the first walk-in on the account (`users.store_visited_at`), once per tab. Quiet: if it
 * fails, the nudges just stay until the next visit. Called by the store when SAM prints your card or
 * you walk in with it already printed, and by the classic pages for visits made before the account
 * remembered them.
 */
export async function markStoreVisit(userId: string, queryClient?: QueryClient) {
  if (marked.has(userId)) return;
  marked.add(userId);
  const at = new Date().toISOString();
  try {
    const { error } = await supabase.from('users').update({ store_visited_at: at }).eq('id', userId).is('store_visited_at', null);
    if (error) throw error;
    queryClient?.setQueryData(['profile', userId], (old: Record<string, unknown> | null | undefined) =>
      old && !old.store_visited_at ? { ...old, store_visited_at: at } : old,
    );
  } catch {
    marked.delete(userId);
  }
}

/** Whether to show the first-visit nudges (board V2FirstVisit), and who for. */
export function useStoreVisit() {
  const { user } = useAuth();
  const { profile } = useProfile();
  const { data: rows } = useUserGames();
  const queryClient = useQueryClient();
  const printedHere = !!user && hasLocalCardPrinted(user.id);
  const visitedAt = profile ? (profile.store_visited_at as string | null | undefined) : undefined;

  // been in before the account kept track: this browser has SAM's note, so tell the account
  useEffect(() => {
    if (user && visitedAt === null && printedHere) void markStoreVisit(user.id, queryClient);
  }, [user, visitedAt, printedHere, queryClient]);

  const nudge = showVisitNudges({ storeOn: isStoreEnabled(), signedIn: !!user, imported: (rows?.length ?? 0) > 0, visitedAt, printedHere });
  return { nudge, userId: user?.id ?? null, createdAt: profile?.created_at ?? null };
}
