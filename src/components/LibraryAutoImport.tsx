import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useProfile } from '@/hooks/use-profile';
import { supabase } from '@/integrations/supabase/client';
import { invalidateLibraryViews } from '@/lib/refresh-saved-numbers';
import { followSyncDate } from '@/lib/follow-sync-date';
import { getImportState, resetImport, resumeImport, startImport, subscribeImport } from '@/lib/library-import';

const DAY = 24 * 60 * 60 * 1000;
const tried = (key: string) => {
  try {
    if (window.sessionStorage.getItem(key)) return true;
    window.sessionStorage.setItem(key, '1');
  } catch {
    /* no session storage: at worst it tries again on the next page load */
  }
  return false;
};

/**
 * Imports the Steam library without anyone pressing a button:
 * - right after Steam is linked (linked, nothing imported yet), so a new member's games are already
 *   landing when they get back: the store's pallet unpacks on its own, the classic page shows the count;
 * - quietly once a visit when the last sync is over a day old, so new purchases turn up. It only
 *   speaks up (a toast) if it finds new games.
 * Each kind runs at most once per browser session; import-library's own cooldown stops doubles.
 * Renders nothing. Also refreshes the library everywhere when an import lands.
 */
export default function LibraryAutoImport() {
  const { user } = useAuth();
  const { profile } = useProfile();
  const queryClient = useQueryClient();
  const state = useSyncExternalStore(subscribeImport, getImportState);
  const started = useRef<string | null>(null);

  const userId = user?.id;
  const steamId = profile?.steam_id ?? undefined;
  const lastSync = profile?.last_sync ?? null;

  useEffect(() => {
    if (!userId || !steamId || started.current === userId) return;
    started.current = userId;
    resumeImport(userId);
    if (getImportState().phase === 'running') return;
    void (async () => {
      const { count, error } = await supabase.from('user_games').select('id', { count: 'exact', head: true }).eq('user_id', userId);
      if (error) return;
      if (!count) {
        // linked, nothing on the shelves yet: the first import
        if (!tried(`unplayed:auto-import:${userId}`)) void startImport({ userId, steamId });
      } else if (!lastSync || Date.now() - new Date(lastSync).getTime() > DAY) {
        if (!tried(`unplayed:auto-sync:${userId}`)) void startImport({ userId, steamId, quiet: true });
      }
    })();
  }, [userId, steamId, lastSync]);

  // when an import lands (or gives up partway), refresh what shows the library
  const handled = useRef<string>('');
  useEffect(() => {
    if (!userId || state.userId !== userId) return;
    const key = `${state.phase}:${state.total}:${state.shelved}`;
    if (state.phase === 'running' || state.phase === 'idle' || handled.current === key) return;
    handled.current = key;
    if (state.phase === 'done' || state.phase === 'late') {
      void invalidateLibraryViews(queryClient, userId);
      void followSyncDate(queryClient, userId);
    }
    if (state.quiet) {
      // the daily sync: a toast only if it found something, then gone
      const added = state.shelved - state.before;
      if (state.phase === 'done' && added > 0) toast.success(`${added} new game${added === 1 ? '' : 's'} from Steam`, { description: "They're on your shelves." });
      resetImport();
      return;
    }
    // a first import that landed: the store (if you're inside) or the classic page shows it; then it's
    // cleared so it isn't shown again on the next page. A problem (empty, late, error) stays until
    // someone dismisses its card.
    if (state.phase !== 'done') return;
    const t = window.setTimeout(resetImport, 8000);
    return () => window.clearTimeout(t);
  }, [state, userId, queryClient]);

  return null;
}
