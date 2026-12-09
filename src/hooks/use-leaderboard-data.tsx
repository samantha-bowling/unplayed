
import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { devLog } from '../lib/dev-log';

export type LeaderboardEntry = {
  id: string;
  username: string | null;
  is_anonymous: boolean;
  dust_score: number;
  clean_score: number;
  library_value_cents: number | null;
  ranking: number | null;
  clean_ranking: number | null;
  previous_ranking: number | null;
  rank_change: number | null;
  /** Yesterday's clean rank (saved by the nightly snapshot since 2026-12-08; null before that or when new). */
  previous_clean_ranking?: number | null;
  snapshot_date: string;
  /** Null for anonymous players other than you (see the leaderboard_entries view). */
  user_id: string | null;
};

// The leaderboard reads the leaderboard_entries view, not the table: same rows,
// but anonymous players' user ids are hidden so they can't be looked up.
const LEADERBOARD_VIEW = 'leaderboard_entries' as const;

type LeaderboardType = 'dust' | 'clean';

type PaginationState = {
  cursor: string | null;
  hasMore: boolean;
  page: number;
  pageSize: number;
  totalItems: number;
};

// Define the type for the query result
type LeaderboardQueryResult = {
  data: LeaderboardEntry[];
  hasMore: boolean;
  nextCursor: string | null;
  totalCount: number;
};

const DEFAULT_PAGE_SIZE = 10;

/** Your own line on one board, from a single snapshot row. */
export type OwnEntry = {
  rank: number;
  score: number;
  /** Places moved since the snapshot before (positive = up). Dust board only; null when unknown. */
  move: number | null;
  /** Your rank on the snapshot before (dust board only); null when you weren't on it. */
  previous: number | null;
  username: string | null;
  is_anonymous: boolean;
};

type OwnRow = {
  ranking: number | null;
  clean_ranking: number | null;
  previous_ranking: number | null;
  previous_clean_ranking?: number | null;
  dust_score: number | null;
  clean_score: number | null;
  username?: string | null;
  is_anonymous?: boolean | null;
};

/** Your line on the dust or clean board, from your snapshot row. Null when that board has no rank for you. */
export function ownEntry(row: OwnRow, type: LeaderboardType): OwnEntry | null {
  const rank = type === 'dust' ? row.ranking : row.clean_ranking;
  if (rank == null) return null;
  const prev = type === 'dust' ? row.previous_ranking : row.previous_clean_ranking;
  return {
    rank,
    score: (type === 'dust' ? row.dust_score : row.clean_score) ?? 0,
    // the nightly snapshot keeps yesterday's rank on both boards
    move: prev != null ? prev - rank : null,
    previous: prev ?? null,
    username: row.username ?? null,
    is_anonymous: !!row.is_anonymous,
  };
}

export const useLeaderboardData = (type: LeaderboardType, initialPageSize: number = DEFAULT_PAGE_SIZE) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  // Always default to 'all' timeframe for all-time leaderboard
  const [timeframe] = useState<'all' | 'month' | 'week'>('all');
  const [pagination, setPagination] = useState<PaginationState>({
    cursor: null,
    hasMore: true,
    page: 1,
    pageSize: initialPageSize,
    totalItems: 0
  });
  
  // Query for the last updated timestamp
  const lastUpdatedQuery = useQuery({
    queryKey: ['leaderboard-last-updated'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from(LEADERBOARD_VIEW)
        .select('snapshot_date')
        .order('snapshot_date', { ascending: false })
        .limit(1)
        .maybeSingle();
      
      if (error) throw error;
      return (data?.snapshot_date as string | undefined) ?? null;
    },
    staleTime: 60 * 1000, // 1 min stale
    gcTime: 5 * 60 * 1000 // 5 min in cache
  });

  const getTimeframeFilter = () => {
    // For all-time leaderboard, we don't filter by timeframe
    return null;
  };

  // ranking / clean_ranking are the stored positions: score high to low, ties in a
  // stable order. Sorting by them keeps pages consistent with the saved ranks.
  const orderByColumn = type === 'dust' ? 'ranking' : 'clean_ranking';

  // Query for total count
  const countQuery = useQuery({
    queryKey: ['leaderboard-count', type, lastUpdatedQuery.data],
    queryFn: async () => {
      if (!lastUpdatedQuery.data) return 0;
      
      const { count, error } = await supabase
        .from(LEADERBOARD_VIEW)
        .select('id', { count: 'exact', head: true })
        .eq('snapshot_date', lastUpdatedQuery.data);
      
      if (error) throw error;
      return count || 0;
    },
    enabled: !!lastUpdatedQuery.data,
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000
  });

  const fetchLeaderboardPage = async (
    pageNumber: number,
    pageSize: number,
    timeframeFilter: string | null
  ): Promise<LeaderboardQueryResult> => {
    let query = supabase
      .from(LEADERBOARD_VIEW)
      .select('id, username, is_anonymous, dust_score, clean_score, ranking, clean_ranking, previous_ranking, previous_clean_ranking, rank_change, snapshot_date, user_id, library_value_cents');
    
    // For all-time leaderboard, get the most recent snapshot for each user
    if (!timeframeFilter) {
      // Use the latest snapshot date
      if (lastUpdatedQuery.data) {
        query = query.eq('snapshot_date', lastUpdatedQuery.data);
      }
    } else {
      query = query.gte('snapshot_date', timeframeFilter);
    }
    
    // Apply offset pagination
    const from = (pageNumber - 1) * pageSize;
    const to = from + pageSize - 1;
    
    const { data, error } = await query
      .order(orderByColumn, { ascending: true, nullsFirst: false })
      .order('id', { ascending: true }) // Tie-breaker for stable pagination
      .range(from, to);
    
    if (error) throw error;
    
    // previous_ranking and rank_change are saved with each snapshot by the nightly
    // job, so no per-row lookups are needed.
    const results = (data || []) as LeaderboardEntry[];
    const totalCount = countQuery.data || 0;
    const hasMore = (pageNumber * pageSize) < totalCount;
    
    return {
      data: results as LeaderboardEntry[],
      hasMore,
      nextCursor: null, // Not needed for offset pagination
      totalCount
    };
  };

  const timeFilter = getTimeframeFilter();

  const queryResult = useQuery<LeaderboardQueryResult, Error>({
    queryKey: ['leaderboard', type, timeframe, pagination.page, pagination.pageSize, lastUpdatedQuery.data],
    queryFn: async () => {
      return await fetchLeaderboardPage(pagination.page, pagination.pageSize, timeFilter);
    },
    enabled: !!lastUpdatedQuery.data && !!countQuery.data, // Only run when we have the latest snapshot date and count
    staleTime: 60 * 1000, // 1 min stale
    gcTime: 5 * 60 * 1000, // 5 min in cache
    refetchOnWindowFocus: false,
    refetchOnMount: false
  });

  // Prefetch next page
  useEffect(() => {
    // Only prefetch if we have data and there's more to fetch
    if (queryResult.data?.hasMore && lastUpdatedQuery.data && countQuery.data) {
      queryClient.prefetchQuery({
        queryKey: ['leaderboard', type, timeframe, pagination.page + 1, pagination.pageSize, lastUpdatedQuery.data],
        queryFn: async () => {
          return await fetchLeaderboardPage(pagination.page + 1, pagination.pageSize, timeFilter);
        },
        gcTime: 5 * 60 * 1000
      });
    }
  }, [queryResult.data, type, timeframe, pagination.page, pagination.pageSize, queryClient, timeFilter, lastUpdatedQuery.data, countQuery.data]);

  const goToPage = (page: number) => {
    setPagination(prev => ({
      ...prev,
      page: Math.max(1, Math.min(page, Math.ceil((queryResult.data?.totalCount || 0) / prev.pageSize)))
    }));
  };

  const setPageSize = (size: number) => {
    setPagination(prev => ({
      ...prev,
      pageSize: size,
      page: 1,
      totalItems: queryResult.data?.totalCount || 0
    }));
  };

  const resetPagination = () => {
    setPagination({
      cursor: null,
      hasMore: true,
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
      totalItems: 0
    });
  };

  // Fixed timeframe setter for backward compatibility (always 'all')
  const changeTimeframe = (newTimeframe: 'all' | 'month' | 'week') => {
    // For all-time leaderboard, we ignore timeframe changes
    devLog('Timeframe changes ignored for all-time leaderboard');
  };

  // Your own line on the latest board, whether or not you're on the page shown: the rank and
  // the score from the same snapshot, so the two always agree.
  const ownRankQuery = useQuery({
    queryKey: ['leaderboard-own-rank', type, user?.id, lastUpdatedQuery.data],
    queryFn: async (): Promise<OwnEntry | null> => {
      if (!user || !lastUpdatedQuery.data) return null;
      const { data, error } = await supabase
        .from(LEADERBOARD_VIEW)
        .select('ranking, clean_ranking, previous_ranking, previous_clean_ranking, dust_score, clean_score, username, is_anonymous')
        .eq('user_id', user.id)
        .eq('snapshot_date', lastUpdatedQuery.data)
        .maybeSingle();
      if (error) throw error;
      return data ? ownEntry(data, type) : null;
    },
    enabled: !!user && !!lastUpdatedQuery.data,
    staleTime: 60 * 1000,
  });
  const userEntry = ownRankQuery.data ?? null;
  const userRank = userEntry?.rank ?? null;
  const leaderboardEntries = queryResult.data?.data || [];

  // Update total items when query data changes
  useEffect(() => {
    if (queryResult.data?.totalCount !== undefined) {
      setPagination(prev => ({
        ...prev,
        totalItems: queryResult.data.totalCount
      }));
    }
  }, [queryResult.data?.totalCount]);

  return {
    data: leaderboardEntries,
    isLoading: queryResult.isLoading || lastUpdatedQuery.isLoading || countQuery.isLoading,
    error: queryResult.error || lastUpdatedQuery.error || countQuery.error,
    refetch: queryResult.refetch,
    timeframe,
    setTimeframe: changeTimeframe,
    userRank: userRank && userRank > 0 ? userRank : null,
    /** Your rank, score and places moved on this board (latest snapshot), or null if you're not on it. */
    userEntry: userEntry && userEntry.rank > 0 ? userEntry : null,
    lastUpdated: {
      date: lastUpdatedQuery.data,
      isLoading: lastUpdatedQuery.isLoading,
      error: lastUpdatedQuery.error
    },
    pagination: {
      hasMore: queryResult.data?.hasMore || false,
      page: pagination.page,
      pageSize: pagination.pageSize,
      totalItems: pagination.totalItems,
      totalPages: Math.ceil(pagination.totalItems / pagination.pageSize),
      goToPage,
      setPageSize
    }
  };
};

export default useLeaderboardData;
