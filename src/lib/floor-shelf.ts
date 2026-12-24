import type { UserGame } from '@/hooks/use-user-games';

/**
 * The floor's shelf: games members own most and have opened least (public.get_floor_shelf, runbook
 * docs/runbooks/floor-shelf-2026-12.md). The signed-out front page runs the real Tonight's Pick on it.
 * Each row is a game with two counts, never who owns it.
 */
export interface ShelfRow {
  id: number;
  name: string;
  genres: string[] | null;
  tags: string[] | null;
  release_date: string | null;
  metacritic_score: number | null;
  header_image: string | null;
  library_capsule: string | null;
  owners: number;
  sealed: number;
}

/** Fewer games than this and the front page shows the sample shelf instead. */
export const MIN_SHELF = 30;

/** The shelf as library rows (every game sealed, none hidden), so the picker's own rules apply. */
export function shelfAsLibrary(rows: ShelfRow[]): UserGame[] {
  return rows.map((r) => ({
    id: `floor-${r.id}`,
    game_id: r.id,
    playtime_minutes: 0,
    last_played_date: null,
    dust_score: null,
    hidden: false,
    acquisition_date: null,
    notes: null,
    games: {
      id: r.id,
      name: r.name,
      genres: r.genres,
      tags: r.tags,
      release_date: r.release_date,
      metacritic_score: r.metacritic_score,
      header_image: r.header_image,
      image_url: null,
      library_capsule: r.library_capsule,
      price_cents: null,
    },
  }));
}

/** The share of owners who haven't played it, as a whole percent (never rounds a real one down to 0). */
export function sealedPercent(row: Pick<ShelfRow, 'owners' | 'sealed'>): number {
  if (row.owners <= 0 || row.sealed <= 0) return 0;
  return Math.max(1, Math.round((100 * row.sealed) / row.owners));
}

export type ShelfSort = 'most' | 'share';

/** By share, a game needs this many owners, so one impulse buy can't win. */
export const SHARE_MIN_OWNERS = 100;

/** The shelf ranked for /most-unplayed-steam-games: by how many members haven't played it, or by what share. */
export function rankShelf(rows: ShelfRow[], sort: ShelfSort): ShelfRow[] {
  const bySealed = (a: ShelfRow, b: ShelfRow) => b.sealed - a.sealed || b.owners - a.owners || a.id - b.id;
  if (sort === 'most') return [...rows].sort(bySealed);
  return rows.filter((r) => r.owners >= SHARE_MIN_OWNERS).sort((a, b) => b.sealed / b.owners - a.sealed / a.owners || bySealed(a, b));
}

/** "412 members own it. 81% haven't played it." */
export function ownersLine(row: Pick<ShelfRow, 'owners' | 'sealed'> | undefined): string | null {
  if (!row || row.owners <= 0) return null;
  const n = row.owners.toLocaleString('en-US');
  if (row.sealed >= row.owners) return `${n} members own it. Not one of them has played it.`;
  return `${n} members own it. ${Math.max(1, sealedPercent(row))}% haven't played it.`;
}
