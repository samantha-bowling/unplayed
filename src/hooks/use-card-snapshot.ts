import { useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { useProfile } from '@/hooks/use-profile';
import { useUserGames } from '@/hooks/use-user-games';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { sameSnapshot, toSnapshot } from '@/lib/card-snapshot';
import { buildInventory } from '@/store/data/inventory';
import { buildMembership, type Membership } from '@/store/lib/membership';

/** Your own membership card (the store's buildMembership), your library and profile, for the Member file and Me. */
export function useMyMembership() {
  const { user } = useAuth();
  const { profile, isLoading } = useProfile();
  const { data: rows, isLoading: rowsLoading } = useUserGames();
  const inv = useMemo(() => buildInventory(rows ?? []), [rows]);
  const membership = useMemo(
    () =>
      user && inv.owned
        ? buildMembership(inv, {
            id: user.id,
            name: profile?.steam_name || profile?.profile_username,
            photoUrl: profile?.steam_avatar,
            tagline: profile?.profile_tagline,
            createdAt: profile?.created_at,
            publicProfile: profile?.profile_visibility !== 'private',
            theme: profile?.profile_theme,
          })
        : null,
    [inv, user, profile],
  );
  return { profile, isLoading, rows, rowsLoading, inv, membership };
}

/**
 * Saves the card snapshot (`users.public_card`) so visitors see the same card: when this page has a
 * card to draw and it differs from the saved one. `showPlaytime` is the member's playtime switch
 * (`store_show_playtime`): off, the public card goes without hours and its fun fact. Quiet: before the column exists (runbook
 * docs/runbooks/public-card-2026-12.md) the save just fails and nothing shows.
 */
export function useCardSnapshot(membership: Membership | null, theme: string | null | undefined, saved: unknown, showPlaytime = true) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const tried = useRef<string | null>(null);
  useEffect(() => {
    if (!user || !membership) return;
    const next = toSnapshot({ ...membership, theme }, theme || 'dust_tier', showPlaytime);
    if (sameSnapshot(saved, next)) return;
    const key = JSON.stringify(next);
    if (tried.current === key) return;
    // after a short pause, so a burst of re-renders saves once; one attempt per distinct card
    const t = window.setTimeout(async () => {
      tried.current = key;
      const { error } = await supabase.from('users').update({ public_card: next as unknown as Json }).eq('id', user.id);
      if (!error) queryClient.setQueryData(['profile', user.id], (old: Record<string, unknown> | undefined) => (old ? { ...old, public_card: next } : old));
    }, 1500);
    return () => window.clearTimeout(t);
  }, [user, membership, theme, saved, showPlaytime, queryClient]);
}

