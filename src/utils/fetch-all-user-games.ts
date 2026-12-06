import { supabase } from '@/integrations/supabase/client';

const PAGE_SIZE = 1000;

/**
 * Fetches ALL of a user's games still in their Steam library (removed games are
 * skipped), paginating in chunks of 1000 to avoid the Supabase default row limit.
 * Hidden games and extras (demos, soundtracks…) are included; filter with isCounted() for numbers.
 */
export async function fetchAllUserGames(
  userId: string,
  select: string,
  orderBy?: { column: string; ascending: boolean }
) {
  let allData: any[] = [];
  let page = 0;
  let hasMore = true;

  while (hasMore) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let query = supabase
      .from('user_games')
      .select(select)
      .eq('user_id', userId)
      // Games no longer in the user's Steam library are kept (marked removed) but
      // never shown or counted. See src/lib/library-rules.ts.
      .is('removed_at', null)
      .range(from, to);

    // Paging needs a stable order: without one, Postgres can return rows in a
    // different order on each request, so pages can repeat or skip rows.
    // Always finish with the unique id as a tie-breaker.
    if (orderBy) {
      query = query.order(orderBy.column, { ascending: orderBy.ascending });
    }
    if (orderBy?.column !== 'id') {
      query = query.order('id', { ascending: true });
    }

    const { data, error } = await query;

    if (error) throw error;

    if (data && data.length > 0) {
      allData = allData.concat(data);
    }

    hasMore = (data?.length ?? 0) === PAGE_SIZE;
    page++;
  }

  return allData;
}
