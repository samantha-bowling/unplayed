/**
 * The library's counting rules, in one place. The database functions follow the
 * same rules (see docs/runbooks/data-c-the-numbers.md,
 * docs/runbooks/numbers-fixes-2026-12.md and
 * docs/runbooks/software-not-a-game-2026-12.md); change both together.
 *
 * - Unplayed: under 30 minutes of playtime (no recorded playtime counts as 0).
 * - Counted: not hidden by the user, still in their Steam library, and a game
 *   (not a demo, soundtrack, test server and the like, and not software such as
 *   Wallpaper Engine or RPG Maker). Hidden, removed and extra titles are left out
 *   of every number and the picker. Extras still show in the library list and on
 *   the store's shelves.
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

// Whole words the way Postgres's \m…\M see them: a word character is any letter or digit (accented
// ones too) or "_". JavaScript's \b only knows ASCII, so "Pokédemo" would count as a demo here and
// not in the database.
const EXTRA_TITLE = new RegExp(`(?<![\\p{L}\\p{N}_])(${EXTRA_TITLE_WORDS.join('|')})(?![\\p{L}\\p{N}_])`, 'iu');

/** True for a demo, soundtrack, test server, playtest, dedicated server or SDK. */
export const isExtraTitle = (title: string | null | undefined): boolean => !!title && EXTRA_TITLE.test(title);

/**
 * Steam tags that mark an app as software rather than a game, when one is in its
 * top 5 tags (Steam orders tags by votes): Wallpaper Engine, Blender, 3DMark, mod
 * loaders. "Design & Illustration" alone isn't enough: House Flipper and SuchArt!
 * carry it. The database's public.is_software_tags() uses the same lists; change
 * both together.
 */
export const SOFTWARE_TAGS = ['software', 'utilities', 'benchmark', 'software training'] as const;

/**
 * "Game Development" marks tools (RPG Maker, GameMaker, Godot) but also games ABOUT
 * making games (Mad Games Tycoon 2, City Game Studio, Gamecraft) and game platforms
 * (s&box, Tabletopia). It counts as software only without one of these play tags
 * in the top 5.
 */
export const GAME_DEV_TAG = 'game development';
export const PLAY_TAGS = ['management', 'simulation', 'economy', 'building', 'sandbox', 'strategy', 'board game', 'tabletop', 'action', 'puzzle'] as const;

/** True when a game's top 5 Steam tags say it's software. */
export const isSoftwareTags = (tags: readonly string[] | null | undefined): boolean => {
  if (!tags) return false;
  const top = tags.slice(0, 5).map((t) => String(t).trim().toLowerCase());
  if (top.some((t) => (SOFTWARE_TAGS as readonly string[]).includes(t))) return true;
  return top.includes(GAME_DEV_TAG) && !top.some((t) => (PLAY_TAGS as readonly string[]).includes(t));
};

/** An extra (by title) or software (by tags): shelved and listed, never counted, picked or featured. */
export const isNotAGame = (title: string | null | undefined, tags?: readonly string[] | null): boolean =>
  isExtraTitle(title) || isSoftwareTags(tags);

export interface CountableGame {
  hidden?: boolean | null;
  removed_at?: string | null;
  /** The catalog row, when the library row carries it (user_games with games:game_id(...)). */
  games?: { name?: string | null; tags?: string[] | null } | null;
}

/**
 * True if the game counts toward numbers: not hidden, still owned, not an extra,
 * not software. Title and tags come from the arguments when given, else from the
 * nested catalog row. (Rows fetched without tags can't be told apart from games:
 * select `tags` with the name.)
 */
export const isCounted = (game: CountableGame | null | undefined, title?: string | null, tags?: readonly string[] | null): boolean =>
  !!game && !game.hidden && !game.removed_at && !isNotAGame(title ?? game.games?.name, tags ?? game.games?.tags);

/**
 * PostgREST filters for the same rules. Apply each with its own `.or()` call
 * (separate .or() calls are ANDed together). Extras and software can't be filtered
 * this way; drop them with isNotAGame() after fetching.
 */
export const UNPLAYED_OR_FILTER = `playtime_minutes.is.null,playtime_minutes.lt.${UNPLAYED_UNDER_MINUTES}`;
export const NOT_HIDDEN_OR_FILTER = 'hidden.is.null,hidden.eq.false';

/** Longest note a game can have. The database enforces the same limit (user_games_notes_length). */
export const NOTE_MAX_LENGTH = 2000;

/** The most dust one game can carry (age 30 + quality 20 + price 15 + genre 10). */
export const MAX_GAME_DUST = 75;
