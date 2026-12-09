import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { EMPTY_WISHLIST, toWishlist, type GetWishlistResponse, type StoreWishlist } from './wishlist';

export * from './wishlist';

/**
 * The member's Steam wishlist, for the WISHLISTS rack (out now) and the COMING SOON wall (not out yet).
 * Source: the get-wishlist edge function. Games only, owned games left out, newest additions first, US prices.
 *
 * Kept for a few hours: in memory (react-query) and in localStorage, so a reload or a second visit the same
 * afternoon doesn't ask Steam again. A failed call keeps whatever copy we had.
 */
const KEEP_MS = 3 * 60 * 60 * 1000;
const storageKey = (userId: string) => `unplayed.wishlist.${userId}`;

function readSaved(userId: string): { at: number; data: GetWishlistResponse } | undefined {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    const saved = raw ? JSON.parse(raw) : undefined;
    return saved && Array.isArray(saved.data?.items) ? saved : undefined;
  } catch {
    return undefined;
  }
}

/**
 * `fixture` (dev preview only) replaces the get-wishlist call with a saved response. `off`: someone else's
 * store (a visit): the signed-in player's own wishlist doesn't go on their rack.
 */
export function useStoreWishlist(isDemo: boolean, fixture?: GetWishlistResponse, off = false): StoreWishlist {
  const { user } = useAuth();
  const userId = user?.id;
  const saved = userId && !fixture ? readSaved(userId) : undefined;

  const query = useQuery({
    queryKey: ['storeWishlist', userId],
    enabled: Boolean(userId) && !isDemo && !fixture && !off,
    staleTime: KEEP_MS,
    gcTime: KEEP_MS,
    retry: false,
    refetchOnWindowFocus: false,
    initialData: saved?.data,
    initialDataUpdatedAt: saved?.at,
    queryFn: async (): Promise<GetWishlistResponse> => {
      const { data, error } = await supabase.functions.invoke('get-wishlist');
      if (error) {
        // Steam didn't answer (or the function isn't deployed): keep the last good copy if there is one
        const last = readSaved(userId!);
        if (last) return last.data;
        throw error;
      }
      return data as GetWishlistResponse;
    },
  });

  useEffect(() => {
    if (!userId || fixture || !query.data || query.dataUpdatedAt === saved?.at) return;
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify({ at: query.dataUpdatedAt, data: query.data }));
    } catch {
      /* private mode or full: it just asks again next time */
    }
  }, [userId, fixture, query.data, query.dataUpdatedAt, saved?.at]);

  return useMemo(() => {
    const res = off ? undefined : (fixture ?? (isDemo ? undefined : query.data));
    return res ? toWishlist(res) : EMPTY_WISHLIST;
  }, [fixture, isDemo, query.data, off]);
}


/**
 * Someone else's gift list (a visit, or their member page): their Steam wishlist, when their page is
 * public and their Gift list switch is on. get-wishlist looks up their Steam id itself; it never comes
 * to this browser. Works signed out. Null member: nothing asked.
 */
export function useGiftList(memberId: string | null): StoreWishlist & { loading: boolean } {
  const query = useQuery({
    queryKey: ['giftList', memberId],
    enabled: Boolean(memberId),
    staleTime: KEEP_MS,
    gcTime: KEEP_MS,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<GetWishlistResponse> => {
      const { data, error } = await supabase.functions.invoke('get-wishlist', { body: { for: memberId } });
      if (error) throw error;
      return data as GetWishlistResponse;
    },
  });
  return useMemo(() => ({ ...(query.data ? toWishlist(query.data) : EMPTY_WISHLIST), loading: query.isLoading }), [query.data, query.isLoading]);
}
