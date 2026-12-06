import React, { useState, useMemo, useEffect } from 'react';
import { Search, Filter, SortAsc, SortDesc, Grid, List, Maximize, Eye } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useLibraryData } from '@/hooks/use-library-data';
import { usePaginatedLibrary } from '@/hooks/use-paginated-library';
import GameCard from '@/components/GameCard';
import FloatingIcons from '@/components/FloatingIcons';
import FloatingGameNames from '@/components/FloatingGameNames';
import { useFullScreenMode } from '@/context/FullScreenModeContext';

const ZEN_MAX = 24;

/**
 * Page buttons to show: first, last, and a window of 5 around the current page,
 * with null where pages are skipped. e.g. (9, 20) -> [1, null, 7, 8, 9, 10, 11, null, 20]
 */
function pageWindow(current: number, total: number, size = 5): Array<number | null> {
  if (total <= size + 2) return Array.from({ length: total }, (_, i) => i + 1);
  const half = Math.floor(size / 2);
  const start = Math.max(2, Math.min(current - half, total - size));
  const end = Math.min(total - 1, start + size - 1);
  const pages: Array<number | null> = [1];
  // a gap of exactly one page shows that page instead of "…"
  if (start === 3) pages.push(2);
  else if (start > 3) pages.push(null);
  for (let p = start; p <= end; p++) pages.push(p);
  if (end === total - 2) pages.push(total - 1);
  else if (end < total - 2) pages.push(null);
  pages.push(total);
  return pages;
}

const LibraryGamesTab = ({ initialSearch = '' }: { initialSearch?: string }) => {
  const { isFullScreenMode, toggleFullScreenMode } = useFullScreenMode();
  const [viewMode, setViewMode] = useState<'grid' | 'zen'>('grid');
  const [pageSize, setPageSize] = useState(24);
  
  const {
    games: paginatedGames,
    isLoading,
    pagination,
    filters,
    sortBy,
    sortDirection,
    updateSearchFilter,
    toggleHideIgnored,
    toggleOnlyUnplayed,
    resetFilters,
    goToPage,
    nextPage,
    previousPage,
    setPageSize: updatePageSize,
    updateSort,
    markAsPlayed,
    toggleGameHidden,
    saveGameNote,
  } = usePaginatedLibrary();

  // arriving from the header's "Find a game" (/library?q=…): start searched
  useEffect(() => {
    if (initialSearch) updateSearchFilter(initialSearch);
  }, [initialSearch]); // eslint-disable-line react-hooks/exhaustive-deps

  // Zen mode floats the CURRENT PAGE's games (what the user sees in the grid)
  const gameNames = useMemo(() => {
    return paginatedGames.map(game => game.name);
  }, [paginatedGames]);

  // Keep zen calm on big pages: at most ZEN_MAX names float at once (picked from the page)
  const zenModeCount = Math.min(gameNames.length, ZEN_MAX);

  const handlePageSizeChange = (newSize: string) => {
    const size = parseInt(newSize);
    setPageSize(size);
    updatePageSize(size);
  };

  const handleMarkAsPlayed = async (userGameId: string) => {
    try {
      await markAsPlayed(userGameId);
    } catch {
      toast.error("Couldn't mark game as played", { description: 'Please try again.' });
    }
  };

  const handleToggleHidden = async (userGameId: string, currentHidden: boolean) => {
    try {
      await toggleGameHidden(userGameId, !currentHidden);
    } catch {
      toast.error("Couldn't update game visibility", { description: 'Please try again.' });
    }
  };

  const handleSaveNote = async (userGameId: string, note: string) => {
    try {
      await saveGameNote(userGameId, note);
    } catch {
      toast.error("Couldn't save note", { description: 'Please try again.' });
    }
  };

  if (viewMode === 'zen') {
    return (
      <div className="fixed inset-0 w-screen h-screen bg-black z-[9999] overflow-hidden">
        <div className="w-full h-full relative">
          {/* Exit Zen button - positioned in top-left */}
          <div className="absolute top-4 left-4 z-10 opacity-40 hover:opacity-100 transition-opacity duration-300">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setViewMode('grid')}
              className="bg-black/50 border-gray-700 hover:bg-black/70"
            >
              Exit Zen
            </Button>
          </div>
          
          <div className="absolute inset-0 overflow-hidden">
            <FloatingIcons count={5} />
            <FloatingGameNames gameNames={gameNames} count={zenModeCount} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Search and Filter Controls */}
      <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-center justify-between">
        <div className="flex flex-col sm:flex-row gap-4 flex-1">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                  <Input
                    placeholder="Search games..."
                    value={filters.search}
                    onChange={(e) => updateSearchFilter(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <p>Search games by name</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
          
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Select value={sortBy} onValueChange={updateSort}>
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="Sort by" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="name">Name</SelectItem>
                    <SelectItem value="dust_score">Dust Score</SelectItem>
                    <SelectItem value="playtime_minutes">Playtime</SelectItem>
                    <SelectItem value="last_played_date">Last Played</SelectItem>
                  </SelectContent>
                </Select>
              </TooltipTrigger>
              <TooltipContent>
                <p>Sort games by different criteria</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
          
          <Button
            variant="outline"
            size="sm"
            onClick={() => updateSort(sortBy)}
          >
            {sortDirection === 'asc' ? <SortAsc className="h-4 w-4" /> : <SortDesc className="h-4 w-4" />}
          </Button>
        </div>
        
        <div className="flex gap-2 items-center">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Select value={pageSize.toString()} onValueChange={handlePageSizeChange}>
                  <SelectTrigger className="w-20">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="8">8</SelectItem>
                    <SelectItem value="16">16</SelectItem>
                    <SelectItem value="24">24</SelectItem>
                    <SelectItem value="48">48</SelectItem>
                    <SelectItem value="96">96</SelectItem>
                  </SelectContent>
                </Select>
              </TooltipTrigger>
              <TooltipContent>
                <p>Games per page</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
          
          <ToggleGroup type="single" value={viewMode} onValueChange={value => value && setViewMode(value as 'grid' | 'zen')}>
            <ToggleGroupItem value="grid" aria-label="Grid View">
              <Grid className="h-4 w-4" />
            </ToggleGroupItem>
            <ToggleGroupItem value="zen" aria-label="Zen View">
              <Eye className="h-4 w-4" />
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      {/* Filter Toggles */}
      <div className="flex gap-2">
        <Button
          variant={filters.onlyUnplayed ? "default" : "outline"}
          size="sm"
          onClick={toggleOnlyUnplayed}
        >
          Only Unplayed
        </Button>
        <Button
          variant={filters.hideIgnored ? "default" : "outline"}
          size="sm"
          onClick={toggleHideIgnored}
        >
          Hide Ignored
        </Button>
        {(filters.search || filters.onlyUnplayed || filters.hideIgnored) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={resetFilters}
          >
            Clear Filters
          </Button>
        )}
      </div>

      {/* Results Summary */}
      <div className="flex items-center justify-between text-sm text-gray-400">
        <span>
          Showing {paginatedGames.length} of {pagination.totalItems} games
        </span>
        <span>
          Page {pagination.currentPage} of {pagination.totalPages}
        </span>
      </div>

      {/* Games Grid */}
      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {Array.from({ length: pageSize }).map((_, i) => (
            <div key={i} className="aspect-video bg-gray-800 animate-pulse rounded-lg" />
          ))}
        </div>
      ) : paginatedGames.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {paginatedGames.map(game => (
            <GameCard
              key={game.userGame.id}
              id={game.userGame.id}
              gameId={game.id}
              title={game.name}
              imageUrl={game.image_url}
              headerImage={game.header_image}
              dustScore={game.userGame.dust_score}
              playtimeMinutes={game.userGame.playtime_minutes}
              isHidden={game.userGame.hidden}
              notes={game.userGame.notes}
              onMarkAsPlayed={() => handleMarkAsPlayed(game.userGame.id)}
              onToggleHidden={() => handleToggleHidden(game.userGame.id, game.userGame.hidden || false)}
              onSaveNote={(note) => handleSaveNote(game.userGame.id, note)}
            />
          ))}
        </div>
      ) : (
        <div className="text-center py-12 text-gray-400">
          <p>No games found matching your criteria.</p>
        </div>
      )}

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex justify-center items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={previousPage}
            disabled={!pagination.hasPreviousPage}
          >
            Previous
          </Button>
          
          <div className="flex gap-1">
            {pageWindow(pagination.currentPage, pagination.totalPages).map((page, i) =>
              page === null ? (
                <span key={`gap-${i}`} className="w-8 h-8 grid place-items-center text-gray-500" aria-hidden="true">
                  …
                </span>
              ) : (
                <Button
                  key={page}
                  variant={pagination.currentPage === page ? "default" : "outline"}
                  size="sm"
                  onClick={() => goToPage(page)}
                  aria-current={pagination.currentPage === page ? 'page' : undefined}
                  className="w-8 h-8 p-0"
                >
                  {page}
                </Button>
              )
            )}
          </div>
          
          <Button
            variant="outline"
            size="sm"
            onClick={nextPage}
            disabled={!pagination.hasNextPage}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
};

export default LibraryGamesTab;
