import { useState, useCallback, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { LibraryGame, SortOption } from '@/hooks/use-library-data';
import { queryKeys, FilterOptions } from './use-query-keys';
import { devLog } from '../lib/dev-log';
import { NOT_HIDDEN_OR_FILTER, UNPLAYED_OR_FILTER } from '@/lib/library-rules';
import { refreshSavedNumbers } from '@/lib/refresh-saved-numbers';

// Constants for pagination
const DEFAULT_PAGE_SIZE = 24;

type PaginationOptions = {
  page: number;
  pageSize: number;
};

// Return type containing paginated data and pagination controls
export type PaginatedLibraryResult = {
  games: LibraryGame[];
  isLoading: boolean;
  error: Error | null;
  pagination: {
    currentPage: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
  filters: FilterOptions;
  sortBy: SortOption;
  sortDirection: 'asc' | 'desc';
  // Filter actions
  updateSearchFilter: (search: string) => void;
  toggleHideIgnored: () => void;
  toggleOnlyUnplayed: () => void;
  updateSelectedGenre: (genre: string) => void;
  resetFilters: () => void;
  // Pagination actions
  goToPage: (page: number) => void;
  nextPage: () => void;
  previousPage: () => void;
  setPageSize: (size: number) => void;
  // Sort actions
  updateSort: (option: SortOption) => void;
  // Game actions
  markAsPlayed: (userGameId: string) => Promise<void>;
  toggleGameHidden: (userGameId: string, hidden: boolean) => Promise<void>;
  saveGameNote: (userGameId: string, note: string) => Promise<void>;
};

/**
 * Hook to provide paginated library data with server-side filtering and sorting
 */
export function usePaginatedLibrary(): PaginatedLibraryResult {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  
  // Pagination state
  const [pagination, setPagination] = useState<PaginationOptions>({
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  
  // Filter state - using the shared FilterOptions type
  const [filters, setFilters] = useState<FilterOptions>({
    search: '',
    hideIgnored: false,
    onlyUnplayed: false,
    selectedGenre: '',
  });
  
  // Sort state
  const [sortBy, setSortBy] = useState<SortOption>('name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  
  // Count query to get total number of games (for pagination)
  const countQuery = useQuery({
    queryKey: queryKeys.libraryGamesCount(user?.id, filters),
    queryFn: async () => {
      if (!user) throw new Error('User not authenticated');
      
      const searchTerm = filters.search?.trim() ?? '';
      
      // Search filters through the embedded games relation (inner join) so it
      // only scans this user's library, not the global catalog.
      let query = supabase
        .from('user_games')
        .select(searchTerm ? 'game_id, games!inner(name)' : 'game_id', { count: 'exact' })
        .eq('user_id', user.id)
        .is('removed_at', null); // games no longer in the Steam library
      
      // Apply filters
      // NULL counts as "not hidden" / "unplayed". Separate .or() calls are
      // sent as separate `or` params, which PostgREST ANDs together.
      if (filters.hideIgnored) {
        query = query.or(NOT_HIDDEN_OR_FILTER);
      }
      
      if (filters.onlyUnplayed) {
        query = query.or(UNPLAYED_OR_FILTER);
      }
      
      // Handle genre filtering
      if (filters.selectedGenre && filters.selectedGenre.trim() !== '') {
        try {
          devLog('Fetching games with genre:', filters.selectedGenre);
          const { data: genreGames, error: genreError } = await supabase
            .from('games')
            .select('id')
            .contains('genres', [filters.selectedGenre.trim()]);
          
          if (genreError) {
            console.error('Error fetching games by genre:', genreError);
            return { count: 0 };
          }
          
          if (genreGames && genreGames.length > 0) {
            query = query.in('game_id', genreGames.map(g => g.id));
          } else {
            devLog('No games found with genre:', filters.selectedGenre);
            return { count: 0 };
          }
        } catch (error) {
          console.error('Exception when filtering by genre:', error);
          return { count: 0 };
        }
      }
      
      // Apply search filter if provided
      if (searchTerm) {
        query = query.ilike('games.name', `%${searchTerm}%`);
      }
      
      try {
        const { count, error } = await query;
        
        if (error) {
          console.error('Error counting games:', error);
          throw error;
        }
        
        return { count: count || 0 };
      } catch (error) {
        console.error('Exception in count query:', error);
        throw error;
      }
    },
    enabled: !!user,
  });
  
  // Main data query - using correct query keys with aligned types
  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.paginatedLibraryGames(
      user?.id, 
      pagination.page, 
      pagination.pageSize, 
      filters, 
      sortBy, 
      sortDirection
    ),
    queryFn: async () => {
      if (!user) throw new Error('User not authenticated');
      
      const from = (pagination.page - 1) * pagination.pageSize;
      const to = from + pagination.pageSize - 1;
      
      const searchTerm = filters.search?.trim() ?? '';
      // When searching, embed games with an inner join so the name filter
      // below restricts the user_games rows. The result key stays `games`.
      const gamesEmbed = searchTerm ? 'games!inner' : 'games:game_id';
      
      let query = supabase
        .from('user_games')
        .select(`
          id,
          game_id,
          playtime_minutes,
          hidden,
          dust_score,
          last_played_date,
          acquisition_date,
          notes,
          ${gamesEmbed}(
            id, 
            name, 
            image_url,
            header_image,
            release_date,
            metacritic_score,
            genres,
            categories
          )
        `)
        .eq('user_id', user.id)
        .is('removed_at', null) // games no longer in the Steam library
        .range(from, to);
      
      // Apply filters
      // NULL counts as "not hidden" / "unplayed". Separate .or() calls are
      // sent as separate `or` params, which PostgREST ANDs together.
      if (filters.hideIgnored) {
        query = query.or(NOT_HIDDEN_OR_FILTER);
      }
      
      if (filters.onlyUnplayed) {
        query = query.or(UNPLAYED_OR_FILTER);
      }
      
      // Handle genre filtering
      if (filters.selectedGenre && filters.selectedGenre.trim() !== '') {
        try {
          devLog('Fetching games with genre for main query:', filters.selectedGenre);
          const { data: genreGames, error: genreError } = await supabase
            .from('games')
            .select('id')
            .contains('genres', [filters.selectedGenre.trim()]);
          
          if (genreError) {
            console.error('Error fetching games by genre:', genreError);
            return [];
          }
          
          if (genreGames && genreGames.length > 0) {
            query = query.in('game_id', genreGames.map(g => g.id));
          } else {
            devLog('No games found with genre:', filters.selectedGenre);
            return [];
          }
        } catch (error) {
          console.error('Exception when filtering by genre:', error);
          return [];
        }
      }
      
      // Add search filter if provided
      if (searchTerm) {
        query = query.ilike('games.name', `%${searchTerm}%`);
      }
      
      // Add sorting
      devLog(`Applying sort: ${sortBy} ${sortDirection}`);
      switch (sortBy) {
        case 'name':
          query = query.order('games(name)', { ascending: sortDirection === 'asc' });
          break;
        case 'dust_score':
          query = query.order('dust_score', { ascending: sortDirection === 'asc', nullsFirst: false });
          break;
        case 'acquisition_date':
          query = query.order('acquisition_date', { ascending: sortDirection === 'asc', nullsFirst: false });
          break;
        case 'playtime_minutes':
          // Descending puts NULLs last; ascending keeps them first.
          query = query.order('playtime_minutes', { ascending: sortDirection === 'asc', nullsFirst: sortDirection === 'asc' });
          break;
        case 'last_played_date':
          query = query.order('last_played_date', { ascending: sortDirection === 'asc', nullsFirst: true });
          break;
        default:
          query = query.order('games(name)', { ascending: true });
      }
      // Unique tie-breaker so rows with equal sort values don't repeat or
      // vanish across pages.
      query = query.order('id', { ascending: true });
      
      try {
        const { data: userGames, error: fetchError } = await query;
        
        if (fetchError) {
          console.error('Error fetching user games:', fetchError);
          throw fetchError;
        }
        
        if (!userGames) {
          return [];
        }
        
        devLog(`Fetched ${userGames.length} games with sort: ${sortBy} ${sortDirection}`);
        
        return userGames.map((item: any): LibraryGame => ({
          ...item.games,
          userGame: {
            id: item.id,
            game_id: item.game_id,
            playtime_minutes: item.playtime_minutes,
            hidden: item.hidden,
            dust_score: item.dust_score,
            last_played_date: item.last_played_date,
            acquisition_date: item.acquisition_date,
            notes: item.notes,
          }
        }));
      } catch (error) {
        console.error('Exception in main data query:', error);
        throw error;
      }
    },
    enabled: !!user,
  });
  
  // Pagination controls
  const goToPage = useCallback((page: number) => {
    setPagination(prev => ({
      ...prev,
      page: Math.max(1, page)
    }));
  }, []);
  
  const nextPage = useCallback(() => {
    const totalPages = Math.ceil((countQuery.data?.count || 0) / pagination.pageSize);
    if (pagination.page < totalPages) {
      setPagination(prev => ({
        ...prev,
        page: prev.page + 1
      }));
    }
  }, [pagination.page, pagination.pageSize, countQuery.data?.count]);
  
  const previousPage = useCallback(() => {
    if (pagination.page > 1) {
      setPagination(prev => ({
        ...prev,
        page: prev.page - 1
      }));
    }
  }, [pagination.page]);
  
  const setPageSize = useCallback((size: number) => {
    setPagination({
      page: 1,
      pageSize: size
    });
  }, []);
  
  // Filter controls
  const updateSearchFilter = useCallback((search: string) => {
    setFilters(prev => ({ ...prev, search }));
    setPagination(prev => ({ ...prev, page: 1 }));
  }, []);
  
  const toggleHideIgnored = useCallback(() => {
    setFilters(prev => ({ ...prev, hideIgnored: !prev.hideIgnored }));
    setPagination(prev => ({ ...prev, page: 1 }));
  }, []);
  
  const toggleOnlyUnplayed = useCallback(() => {
    setFilters(prev => ({ ...prev, onlyUnplayed: !prev.onlyUnplayed }));
    setPagination(prev => ({ ...prev, page: 1 }));
  }, []);
  
  const updateSelectedGenre = useCallback((genre: string) => {
    setFilters(prev => ({ ...prev, selectedGenre: genre }));
    setPagination(prev => ({ ...prev, page: 1 }));
  }, []);
  
  const resetFilters = useCallback(() => {
    setFilters({
      search: '',
      hideIgnored: false,
      onlyUnplayed: false,
      selectedGenre: '',
    });
    setPagination(prev => ({ ...prev, page: 1 }));
  }, []);
  
  // Sort controls
  const updateSort = useCallback((option: SortOption) => {
    devLog(`Paginated: Updating sort from ${sortBy} ${sortDirection} to ${option}`);
    if (sortBy === option) {
      const newDirection = sortDirection === 'asc' ? 'desc' : 'asc';
      setSortDirection(newDirection);
      devLog(`Paginated: Toggled sort direction to: ${newDirection}`);
    } else {
      setSortBy(option);
      setSortDirection('asc');
      devLog(`Paginated: Changed sort to: ${option} asc`);
    }
    setPagination(prev => ({ ...prev, page: 1 }));
  }, [sortBy, sortDirection]);
  
  // Action handlers
  // After a successful write, refresh every view of user_games: this hook's
  // page and count queries, ['libraryGames', userId] (prefix, also covers
  // useUserGames) and the dashboard's unplayed-data query.
  const invalidateLibraryQueries = useCallback(async () => {
    if (!user) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['paginated-library-games', user.id] }),
      queryClient.invalidateQueries({ queryKey: ['library-games-count', user.id] }),
      queryClient.invalidateQueries({ queryKey: ['libraryGames', user.id] }),
      queryClient.invalidateQueries({ queryKey: queryKeys.unplayedData(user.id) }),
    ]);
  }, [queryClient, user]);

  const updateUserGame = async (
    userGameId: string,
    values: { playtime_minutes?: number; last_played_date?: string; hidden?: boolean; notes?: string },
    action: string
  ) => {
    if (!user) return;
    
    const { error: updateError } = await supabase
      .from('user_games')
      .update(values)
      .eq('id', userGameId)
      .eq('user_id', user.id);
    
    if (updateError) {
      console.error(`Error trying to ${action}:`, updateError);
      throw updateError;
    }
    
    await invalidateLibraryQueries();

    // Hiding or marking played changes the saved numbers (unplayed count, dust,
    // library value). Recalculate them in the background.
    if ('hidden' in values || 'playtime_minutes' in values) {
      void refreshSavedNumbers(queryClient, user.id);
    }
  };
  
  const markAsPlayed = async (userGameId: string) => {
    await updateUserGame(userGameId, {
      playtime_minutes: 60,
      last_played_date: new Date().toISOString()
    }, 'mark game as played');
  };
  
  const toggleGameHidden = async (userGameId: string, hidden: boolean) => {
    await updateUserGame(userGameId, { hidden }, 'update hidden state');
  };
  
  const saveGameNote = async (userGameId: string, note: string) => {
    await updateUserGame(userGameId, { notes: note }, 'save note');
  };
  
  // Calculate pagination metadata
  const totalItems = countQuery.data?.count || 0;
  const totalPages = Math.ceil(totalItems / pagination.pageSize);
  const hasNextPage = pagination.page < totalPages;
  const hasPreviousPage = pagination.page > 1;
  
  return {
    games: data || [],
    isLoading: isLoading || countQuery.isLoading,
    error: error as Error || null,
    pagination: {
      currentPage: pagination.page,
      pageSize: pagination.pageSize,
      totalItems,
      totalPages,
      hasNextPage,
      hasPreviousPage,
    },
    filters,
    sortBy,
    sortDirection,
    // Filter actions
    updateSearchFilter,
    toggleHideIgnored,
    toggleOnlyUnplayed,
    updateSelectedGenre,
    resetFilters,
    // Pagination actions
    goToPage,
    nextPage,
    previousPage,
    setPageSize,
    // Sort action
    updateSort,
    // Game actions
    markAsPlayed,
    toggleGameHidden,
    saveGameNote,
  };
}

export default usePaginatedLibrary;
