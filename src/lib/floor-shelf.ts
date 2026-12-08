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

/** "412 members own it. 81% haven't played it." */
export function ownersLine(row: Pick<ShelfRow, 'owners' | 'sealed'> | undefined): string | null {
  if (!row || row.owners <= 0) return null;
  const n = row.owners.toLocaleString('en-US');
  if (row.sealed >= row.owners) return `${n} members own it. Not one of them has played it.`;
  const pct = Math.max(1, Math.round((100 * row.sealed) / row.owners));
  return `${n} members own it. ${pct}% haven't played it.`;
}
