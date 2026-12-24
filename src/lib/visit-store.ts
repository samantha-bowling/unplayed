import type { UserGame } from '@/hooks/use-user-games';

/**
 * Visiting someone else's store (board VisitStore). Anyone can walk in while a member's page is public;
 * the member decides what visitors see with four switches (users.store_show_*). The database function
 * get_visitor_store(member) hands back their shelf with only the switched-on parts
 * (runbook docs/runbooks/visit-stores-2026-12.md); this module reads its answer.
 */

export interface StoreVisibility {
  /** Hours on box backs, "never checked out", last played. Off: just SEALED or PLAYED. */
  playtime: boolean;
  /** The Backlog rooms. Off: the door says STAFF ONLY TODAY. */
  backlog: boolean;
  /** Today's price on each box back. (The bargain bin stays roped off for visitors either way.) */
  worth: boolean;
  /**
   * Gift list (board GiftList, Sam 2026-12-08): their Steam wishlist on the rack in their store (and on
   * their page), for gifting. get-wishlist answers for them only while this is on and the page is public.
   * Off: the rack is HOLD FOR STAFF.
   */
  wishlist: boolean;
}

/** Sam's defaults (2026-12-08): playtime and Backlog on, worth and wishlist off. */
export const VISIT_DEFAULTS: StoreVisibility = { playtime: true, backlog: true, worth: false, wishlist: false };

export const VISIBILITY_COLUMNS = {
  playtime: 'store_show_playtime',
  backlog: 'store_show_backlog',
  worth: 'store_show_worth',
  wishlist: 'store_show_wishlist',
} as const satisfies Record<keyof StoreVisibility, string>;

export type VisibilityColumn = (typeof VISIBILITY_COLUMNS)[keyof StoreVisibility];

/** The switches from a users row (missing columns, before the runbook ran, read as the defaults). */
export function visibilityFrom(row: Partial<Record<VisibilityColumn, boolean | null>> | null | undefined): StoreVisibility {
  const pick = (k: keyof StoreVisibility) => {
    const v = row?.[VISIBILITY_COLUMNS[k]];
    return typeof v === 'boolean' ? v : VISIT_DEFAULTS[k];
  };
  return { playtime: pick('playtime'), backlog: pick('backlog'), worth: pick('worth'), wishlist: pick('wishlist') };
}

/** The labels and lines for the switches (Member file and phone Me). */
export const VISIBILITY_SWITCHES: Array<{ key: keyof StoreVisibility; label: string; line: string }> = [
  { key: 'playtime', label: 'Playtime on the boxes', line: 'Hours played and "never checked out". Off: just sealed or played, and no hours on your page or card.' },
  { key: 'backlog', label: 'The Backlog rooms', line: 'The back hall, the Rotunda and its rooms. Off: STAFF ONLY TODAY.' },
  { key: 'worth', label: 'Prices on the boxes', line: "Today's price on the back of each box." },
  { key: 'wishlist', label: 'Gift list', line: 'Your Steam wishlist on the rack in your store, so people know what to get you.' },
];

/** Where someone's store is. */
export const visitStorePath = (memberId: string) => `/u/${memberId}/store`;

export interface VisitorStore {
  member: { id: string; name: string; steamId: string | null; createdAt: string | null; theme: string | null; publicCard: unknown };
  show: StoreVisibility;
  rows: UserGame[];
}

const str = (v: unknown) => (typeof v === 'string' ? v : null);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** get_visitor_store's answer, checked; null when the member is private, missing, or the answer is junk. */
export function readVisitorStore(raw: unknown): VisitorStore | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const m = r.member as Record<string, unknown> | undefined;
  if (!m || typeof m.id !== 'string') return null;
  const s = (r.show ?? {}) as Record<string, unknown>;
  const show = {
    playtime: s.playtime !== false,
    backlog: s.backlog !== false,
    worth: s.worth === true,
    wishlist: s.wishlist === true,
  };
  const rows: UserGame[] = [];
  for (const x of Array.isArray(r.rows) ? r.rows : []) {
    const row = x as Record<string, unknown>;
    const g = row?.games as Record<string, unknown> | null | undefined;
    const gameId = num(row?.game_id);
    if (!row || typeof row.id !== 'string' || gameId === null || !g || num(g.id) === null) continue;
    rows.push({
      id: row.id,
      game_id: gameId,
      playtime_minutes: num(row.playtime_minutes),
      last_played_date: show.playtime ? str(row.last_played_date) : null,
      dust_score: num(row.dust_score),
      hidden: false,
      acquisition_date: null,
      notes: null,
      games: {
        id: num(g.id)!,
        name: str(g.name) ?? '',
        genres: Array.isArray(g.genres) ? (g.genres as unknown[]).filter((v): v is string => typeof v === 'string') : null,
        release_date: str(g.release_date),
        header_image: str(g.header_image),
        image_url: str(g.image_url),
        library_capsule: str(g.library_capsule),
        tags: Array.isArray(g.tags) ? (g.tags as unknown[]).filter((v): v is string => typeof v === 'string') : null,
        price_cents: show.worth ? num(g.price_cents) : null,
        metacritic_score: num(g.metacritic_score),
        steam_review_score: num(g.steam_review_score),
        steam_review_percent: num(g.steam_review_percent),
        steam_review_count: num(g.steam_review_count),
      },
    } as UserGame);
  }
  return {
    member: {
      id: m.id,
      name: str(m.name) || 'Member',
      steamId: show.wishlist ? str(m.steam_id) : null,
      createdAt: str(m.created_at),
      theme: str(m.theme),
      publicCard: m.public_card ?? null,
    },
    show,
    rows,
  };
}

/** Games the visitor and the member both own (counted by Steam app id). */
export function sharedGames(visitorRows: Pick<UserGame, 'game_id' | 'hidden'>[] | null | undefined, theirs: Pick<UserGame, 'game_id'>[]): number {
  if (!visitorRows?.length) return 0;
  const mine = new Set(visitorRows.filter((r) => !r.hidden).map((r) => r.game_id));
  return new Set(theirs.map((r) => r.game_id).filter((id) => mine.has(id))).size;
}
