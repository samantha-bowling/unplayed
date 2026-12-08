import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { FEATURE_FLAGS } from '@/lib/feature-flags';
import { readVisitorStore, type VisitorStore } from '@/lib/visit-store';
import { isDesktop, isStoreEnabled } from '@/store';

/** Whether this browser can walk into someone's store: the feature is on, the store is on, and it's a computer. */
export function canWalkIn(): boolean {
  return FEATURE_FLAGS.VISIT_STORES && isStoreEnabled() && isDesktop();
}

/**
 * A public member's shelf for visitors (get_visitor_store): only what their switches allow; null when the
 * page is private or the member doesn't exist. Works signed out (the function is open to everyone).
 */
export function useVisitorStore(memberId: string | null | undefined) {
  return useQuery({
    queryKey: ['visitorStore', memberId],
    enabled: Boolean(memberId),
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<VisitorStore | null> => {
      const { data, error } = await supabase.rpc('get_visitor_store', { p_member: memberId! });
      if (error) throw error;
      return readVisitorStore(data);
    },
  });
}

/** Which of these members have a public page (so their store can be visited). One small query per list. */
export function usePublicMembers(ids: string[], enabled = true) {
  const key = [...new Set(ids)].sort();
  return useQuery({
    queryKey: ['publicMembers', key],
    enabled: enabled && key.length > 0,
    staleTime: 10 * 60 * 1000,
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await supabase.from('v_public_profiles').select('id').in('id', key);
      if (error) throw error;
      return new Set((data ?? []).map((r) => r.id).filter((v): v is string => !!v));
    },
  });
}
