import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { invalidateLibraryViews, refreshSavedNumbers } from '@/lib/refresh-saved-numbers';
import { NOTE_MAX_LENGTH } from '@/lib/library-rules';

type Values = { hidden?: boolean; notes?: string };

/**
 * Changes to one of your games: ignore / unignore, save a note. After each write every view of the
 * library refreshes; hiding also recalculates the saved numbers (unplayed count, dust, value) in the
 * background. There is no "mark played": playtime comes only from Steam (the site can't write it,
 * and a made-up hour would move the clean score and the leaderboard).
 */
export function useUserGameActions() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const update = useCallback(
    async (userGameId: string, values: Values) => {
      if (!user) throw new Error('Not signed in');
      const { error } = await supabase.from('user_games').update(values).eq('id', userGameId).eq('user_id', user.id);
      if (error) throw error;
      await invalidateLibraryViews(queryClient, user.id);
      if ('hidden' in values) void refreshSavedNumbers(queryClient, user.id);
    },
    [user, queryClient],
  );

  return {
    setHidden: (userGameId: string, hidden: boolean) => update(userGameId, { hidden }),
    saveNote: (userGameId: string, note: string) => update(userGameId, { notes: note.slice(0, NOTE_MAX_LENGTH) }),
  };
}
