import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { ShelfRow } from '@/lib/floor-shelf';
import type { FloorTotals } from '@/lib/floor-totals';

/** The floor's shelf (public.get_floor_shelf): the games members own most and have opened least, recounted hourly. */
export function useFloorShelf() {
  return useQuery({
    queryKey: ['floor-shelf'],
    queryFn: async (): Promise<ShelfRow[]> => {
      const { data, error } = await supabase.rpc('get_floor_shelf');
      if (error) throw error;
      return (data ?? []) as ShelfRow[];
    },
    staleTime: 60 * 60 * 1000,
    retry: 1,
  });
}

/** Every member's totals (public.get_floor_totals), counts only. */
export function useFloorTotals() {
  return useQuery({
    queryKey: ['floor-totals'],
    queryFn: async (): Promise<FloorTotals | null> => {
      const { data, error } = await supabase.rpc('get_floor_totals');
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return row ? { members: Number(row.members), sealed: Number(row.sealed), valueCents: Number(row.value_cents) } : null;
    },
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });
}
