/**
 * The library's counting rules, in one place. The database functions follow the
 * same rules (see docs/runbooks/data-c-the-numbers.md); change both together.
 *
 * - Unplayed: under 30 minutes of playtime (no recorded playtime counts as 0).
 * - Counted: not hidden by the user and still in their Steam library. Hidden and
 *   removed games are left out of every number and the picker.
 * - Library value: list price (not today's sale price).
 */

/** A game with less playtime than this is unplayed. */
export const UNPLAYED_UNDER_MINUTES = 30;

export const isUnplayedMinutes = (minutes: number | null | undefined): boolean =>
  (minutes ?? 0) < UNPLAYED_UNDER_MINUTES;

export const isPlayedMinutes = (minutes: number | null | undefined): boolean =>
  !isUnplayedMinutes(minutes);

export interface CountableGame {
  hidden?: boolean | null;
  removed_at?: string | null;
}

/** True if the game counts toward numbers: not hidden, still owned. */
export const isCounted = (game: CountableGame | null | undefined): boolean =>
  !!game && !game.hidden && !game.removed_at;

/**
 * PostgREST filters for the same rules. Apply each with its own `.or()` call
 * (separate .or() calls are ANDed together).
 */
export const UNPLAYED_OR_FILTER = `playtime_minutes.is.null,playtime_minutes.lt.${UNPLAYED_UNDER_MINUTES}`;
export const NOT_HIDDEN_OR_FILTER = 'hidden.is.null,hidden.eq.false';

/** Longest note a game can have. The database enforces the same limit (user_games_notes_length). */
export const NOTE_MAX_LENGTH = 2000;
