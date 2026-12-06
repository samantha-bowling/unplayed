/**
 * The library's counting rules, in one place. The database functions follow the
 * same rules (see docs/runbooks/data-c-the-numbers.md and
 * docs/runbooks/numbers-fixes-2026-12.md); change both together.
 *
 * - Unplayed: under 30 minutes of playtime (no recorded playtime counts as 0).
 * - Counted: not hidden by the user, still in their Steam library, and a game
 *   (not a demo, soundtrack, test server and the like). Hidden, removed and extra
 *   titles are left out of every number and the picker. Extras still show in the
 *   library list and on the store's shelves.
 * - Library value: list price (not today's sale price).
 */

/** A game with less playtime than this is unplayed. */
export const UNPLAYED_UNDER_MINUTES = 30;

export const isUnplayedMinutes = (minutes: number | null | undefined): boolean =>
  (minutes ?? 0) < UNPLAYED_UNDER_MINUTES;

export const isPlayedMinutes = (minutes: number | null | undefined): boolean =>
  !isUnplayedMinutes(minutes);

/**
 * Words that mark a title as an extra rather than a game. Whole words, any case.
 * The database's public.is_extra_title() uses the same list; change both together.
 */
export const EXTRA_TITLE_WORDS = ['demo', 'public test server', 'test server', 'playtest', 'dedicated server', 'soundtrack', 'sdk'] as const;

const EXTRA_TITLE = new RegExp(`\\b(${EXTRA_TITLE_WORDS.join('|')})\\b`, 'i');

/** True for a demo, soundtrack, test server, playtest, dedicated server or SDK. */
export const isExtraTitle = (title: string | null | undefined): boolean => !!title && EXTRA_TITLE.test(title);

export interface CountableGame {
  hidden?: boolean | null;
  removed_at?: string | null;
  /** The catalog row, when the library row carries it (user_games with games:game_id(...)). */
  games?: { name?: string | null } | null;
}

/**
 * True if the game counts toward numbers: not hidden, still owned, not an extra.
 * The title comes from `title` when given, else from the nested catalog row.
 */
export const isCounted = (game: CountableGame | null | undefined, title?: string | null): boolean =>
  !!game && !game.hidden && !game.removed_at && !isExtraTitle(title ?? game.games?.name);

/**
 * PostgREST filters for the same rules. Apply each with its own `.or()` call
 * (separate .or() calls are ANDed together). Extras can't be filtered this way;
 * drop them with isExtraTitle() after fetching.
 */
export const UNPLAYED_OR_FILTER = `playtime_minutes.is.null,playtime_minutes.lt.${UNPLAYED_UNDER_MINUTES}`;
export const NOT_HIDDEN_OR_FILTER = 'hidden.is.null,hidden.eq.false';

/** Longest note a game can have. The database enforces the same limit (user_games_notes_length). */
export const NOTE_MAX_LENGTH = 2000;

/** The most dust one game can carry (age 30 + quality 20 + price 15 + genre 10). */
export const MAX_GAME_DUST = 75;
