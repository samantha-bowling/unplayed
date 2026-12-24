import { ratingFromRow, type SteamReviewSummary } from '@/lib/steam-rating';
import { isPlayed, type UserGame } from '@/hooks/use-user-games';
import { isNotAGame } from '@/lib/library-rules';

/**
 * Turns the player's library (useUserGames rows) into store stock: genre aisles,
 * the stockroom (hidden games) and per-game shelf facts. Pure, so it can be tested
 * and reused by the lite (mobile) store.
 */

export interface StoreItem {
  /** user_games.id */
  key: string;
  /** Steam appid (games.id) */
  appId: number;
  title: string;
  /** The aisle this game is shelved in. */
  genre: string;
  genres: string[];
  /** Steam user tags, highest weight first (games.tags, when the backend provides it). */
  tags: string[];
  played: boolean;
  playtimeMinutes: number;
  /**
   * A visit to a member who keeps playtime private: `playtimeMinutes` is only a stand-in (30 = played,
   * 0 = sealed; get_visitor_store), so never show it as hours or minutes. Say PLAYED instead.
   */
  playtimeHidden?: boolean;
  /** 0..1, this game's dust relative to the rest of the player's library (percentile). */
  dust: number;
  dustScore: number | null;
  hidden: boolean;
  /** A demo, test server etc.: stays on the shelf but is never picked or featured. */
  extra: boolean;
  /** Steam portrait library art (600x900) at its classic address. Newer games 404 here; fall back to headerUrl. */
  coverUrl: string;
  /**
   * Steam's library_capsule (300x450, ~40 KB) from games.library_capsule, when the backend provides it.
   * Smaller than coverUrl and correct for newer games too.
   */
  capsuleUrl: string | null;
  headerUrl: string | null;
  releaseDate: string | null;
  lastPlayed: string | null;
  /** user_games.acquisition_date: the import time (randomized by the old importer), NOT the purchase date. Don't date anything by it. */
  acquiredAt: string | null;
  /** Steam's current list price, in cents (games.price_cents). Not what the player paid. */
  priceCents: number | null;
  metacritic: number | null;
  /**
   * Steam's all-time player rating (games.steam_review_*), the score the site shows in place of
   * Metacritic. null = Steam has none; undefined = not loaded with this row (fixtures, the
   * front page's floor shelf): the stamp then looks it up per game.
   */
  steamRating?: SteamReviewSummary | null;
}

export interface Aisle {
  genre: string;
  /** Sign and box color, 0xRRGGBB */
  color: number;
  items: StoreItem[];
}

/** How many games an aisle says it has. Demos and software stay on its shelves but don't count, so the aisles add up to `total`. */
export const aisleCount = (aisle: Aisle): number => aisle.items.filter((i) => !i.extra).length;

export interface Inventory {
  /** Up to 8 aisles (4 gondolas, two sides each), biggest first. The last may be "Other". */
  aisles: Aisle[];
  /** Hidden games. They live behind the Employees Only door. */
  stockroom: StoreItem[];
  /** Every shelved game (not hidden), extras included: they sit on the shelves but never count. */
  shelved: StoreItem[];
  /**
   * The games that count (src/lib/library-rules.ts): shelved and not an extra. Every number the
   * store shows comes from these, so it matches the classic site.
   */
  counted: StoreItem[];
  /** counted.length: the number of titles the store quotes. */
  total: number;
  /** Counted games played 30+ minutes. */
  playedCount: number;
  /**
   * Every row, hidden and extras included. Only for "has anything been imported?" checks and for
   * seeds (so a store's layout doesn't move when a game is hidden). Never shown as a number.
   */
  owned: number;
  /** The owner keeps playtime private (a visit): no hours, no last-played dates, nothing "most played". */
  playtimeHidden: boolean;
}

/** Status tags rather than genres: they never get an aisle of their own. (Steam's casing varies: "Free To Play".) */
const NOT_AISLES = new Set(['free to play', 'early access']);
const isAisleTag = (g: string) => !NOT_AISLES.has(g.toLowerCase());

/** Demos, test servers, software and the like (isNotAGame): shelved, but never counted, picked, postered or featured. */
export const OTHER_AISLE = 'Other';
const MAX_NAMED_AISLES = 7;

/** Store palette, in aisle order. Matches the mockups. */
export const AISLE_COLORS = [0x5ac8fa, 0xef5dff, 0xff3c38, 0xff9f43, 0x2ed3b7, 0xffd866, 0x9b8cff];
export const OTHER_COLOR = 0xc9b79c;

export const steamCoverUrl = (appId: number) =>
  `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/library_600x900.jpg`;

export const steamHeaderUrl = (appId: number) =>
  `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`;

/** games.library_capsule may hold a full URL or Steam's asset path ("<hash>/library_capsule.jpg"). */
export function capsuleUrlFor(appId: number, value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith('http')) return value;
  return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/${value.replace(/^\/+/, '')}`;
}

function cleanGenres(raw: string[] | null | undefined): string[] {
  if (!raw) return [];
  return raw.map((g) => g?.trim()).filter((g): g is string => Boolean(g));
}

/** Percentile rank of each dust score, so one huge outlier doesn't gray out the whole store. */
function dustPercentiles(rows: UserGame[]): Map<string, number> {
  const scored = rows.filter((r) => typeof r.dust_score === 'number').sort((a, b) => (a.dust_score as number) - (b.dust_score as number));
  const out = new Map<string, number>();
  const n = scored.length;
  scored.forEach((r, i) => out.set(r.id, n > 1 ? i / (n - 1) : 0));
  return out;
}

/**
 * Rental-store sections built from Steam user tags, in priority order. A game goes in the section of
 * its highest-weighted matching tag (Steam orders tags by votes), so Mouthwashing lands in Horror and
 * Balatro in Roguelikes rather than both in "Indie".
 */
export const TAG_SECTIONS: Array<[string, string[]]> = [
  ['Horror', ['Horror', 'Psychological Horror', 'Survival Horror', 'Lovecraftian']],
  ['Roguelikes', ['Roguelike', 'Roguelite', 'Roguelike Deckbuilder', 'Action Roguelike', 'Deckbuilding', 'Card Game', 'Dungeon Crawler']],
  ['Puzzle', ['Puzzle', 'Puzzle Platformer', 'Logic']],
  ['Cozy', ['Cozy', 'Relaxing', 'Cute', 'Wholesome', 'Building', 'Farming Sim', 'Life Sim', 'City Builder', 'Sandbox']],
  ['RPG', ['RPG', 'CRPG', 'JRPG', 'Action RPG', 'Party-Based RPG', 'Open World']],
  ['Shooters', ['FPS', 'Shooter', 'Hero Shooter', 'Arena Shooter']],
  ['Co-op & Party', ['Online Co-Op', 'Co-op', 'Local Co-Op', 'Party Game', 'Local Multiplayer', 'PvP']],
  ['Strategy', ['Strategy', 'Turn-Based Strategy', 'RTS', 'Tower Defense', 'Tactical']],
  ['Story', ['Story Rich', 'Narrative', 'Walking Simulator', 'Visual Novel', 'Mystery', 'Detective']],
  ['Sim & Sports', ['Simulation', 'Driving', 'Racing', 'Sports', 'Automobile Sim']],
  ['Action & Adventure', ['Action', 'Adventure', 'Platformer', 'Exploration', 'Survival']],
];
const TAG_TO_SECTION = new Map<string, string>();
TAG_SECTIONS.forEach(([name, tags]) => tags.forEach((t) => !TAG_TO_SECTION.has(t) && TAG_TO_SECTION.set(t, name)));
const sectionFor = (tags: string[]) => {
  for (const t of tags.slice(0, 12)) {
    const s = TAG_TO_SECTION.get(t);
    if (s) return s;
  }
  return null;
};

export function buildInventory(rows: UserGame[] | undefined | null, { playtimeHidden = false }: { playtimeHidden?: boolean } = {}): Inventory {
  const usable = (rows ?? []).filter((r) => r.games && r.games.id);
  const dust = dustPercentiles(usable);

  // Which genres earn an aisle: the most common tags across the library.
  const tagCounts = new Map<string, number>();
  usable.forEach((r) => {
    if (r.hidden) return;
    cleanGenres(r.games!.genres).forEach((g) => {
      if (isAisleTag(g)) tagCounts.set(g, (tagCounts.get(g) ?? 0) + 1);
    });
  });
  const named = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_NAMED_AISLES)
    .map(([g]) => g);
  const namedSet = new Set(named);

  // Shelve each game in the most specific aisle it qualifies for (its rarest named tag),
  // like a real store would put an "Action, Indie, RPG" game in RPG.
  const shelfFor = (genres: string[]) => {
    let best: string | null = null;
    let bestCount = Infinity;
    genres.forEach((g) => {
      if (!namedSet.has(g)) return;
      const c = tagCounts.get(g) ?? 0;
      if (c < bestCount) { best = g; bestCount = c; }
    });
    return best ?? OTHER_AISLE;
  };

  const items: StoreItem[] = usable.map((r) => {
    const g = r.games!;
    const genres = cleanGenres(g.genres);
    return {
      key: r.id,
      appId: g.id,
      title: g.name || `App ${g.id}`,
      genre: r.hidden ? OTHER_AISLE : shelfFor(genres),
      genres,
      tags: cleanGenres((g as { tags?: string[] | null }).tags),
      played: isPlayed(r),
      playtimeMinutes: r.playtime_minutes ?? 0,
      ...(playtimeHidden ? { playtimeHidden } : {}),
      dust: dust.get(r.id) ?? 0,
      dustScore: r.dust_score ?? null,
      hidden: Boolean(r.hidden),
      extra: isNotAGame(g.name, (g as { tags?: string[] | null }).tags),
      coverUrl: steamCoverUrl(g.id),
      capsuleUrl: capsuleUrlFor(g.id, (g as { library_capsule?: string | null }).library_capsule),
      headerUrl: g.header_image && g.header_image.startsWith('http') ? g.header_image : steamHeaderUrl(g.id),
      releaseDate: g.release_date ?? null,
      lastPlayed: r.last_played_date ?? null,
      acquiredAt: r.acquisition_date ?? null,
      priceCents: typeof g.price_cents === 'number' ? g.price_cents : null,
      metacritic: typeof g.metacritic_score === 'number' ? g.metacritic_score : null,
      steamRating: 'steam_review_score' in g ? ratingFromRow(g as Parameters<typeof ratingFromRow>[0]) : undefined,
    };
  });

  // Prefer tag sections once the library has tags (games.tags); genres are the fallback.
  const tagged = items.filter((i) => i.tags.length).length;
  if (items.length && tagged / items.length > 0.6) {
    const counts = new Map<string, number>();
    items.forEach((i) => {
      if (i.hidden) return;
      i.genre = sectionFor(i.tags) ?? OTHER_AISLE;
      counts.set(i.genre, (counts.get(i.genre) ?? 0) + 1);
    });
    // the store has room for 7 named sections; the smallest fold into Other
    const keep = new Set(
      [...counts.entries()].filter(([g]) => g !== OTHER_AISLE).sort((a, b) => b[1] - a[1]).slice(0, MAX_NAMED_AISLES).map(([g]) => g),
    );
    items.forEach((i) => {
      if (!i.hidden && !keep.has(i.genre)) i.genre = OTHER_AISLE;
    });
  }

  const shelved = items.filter((i) => !i.hidden);
  const counted = shelved.filter((i) => !i.extra);
  const byGenre = new Map<string, StoreItem[]>();
  shelved.forEach((i) => {
    const list = byGenre.get(i.genre) ?? [];
    list.push(i);
    byGenre.set(i.genre, list);
  });

  const aisles: Aisle[] = [...byGenre.entries()]
    .filter(([genre]) => genre !== OTHER_AISLE)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([genre, list], i) => ({ genre, color: AISLE_COLORS[i % AISLE_COLORS.length], items: sortShelf(list) }));
  const other = byGenre.get(OTHER_AISLE);
  if (other?.length) aisles.push({ genre: OTHER_AISLE, color: OTHER_COLOR, items: sortShelf(other) });

  return {
    aisles,
    stockroom: sortShelf(items.filter((i) => i.hidden)),
    shelved,
    counted,
    total: counted.length,
    playedCount: counted.filter((i) => i.played).length,
    owned: items.length,
    playtimeHidden,
  };
}

/** Alphabetical, the way a rental store shelves. */
function sortShelf(list: StoreItem[]): StoreItem[] {
  return [...list].sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
}

/** The player's most-played games get the wall posters (their favorites, like a fan's bedroom wall). */
export function posterPicks(inv: Inventory, n: number): StoreItem[] {
  return inv.shelved.filter((i) => i.played && !i.extra).sort((a, b) => b.playtimeMinutes - a.playtimeMinutes).slice(0, n);
}

/** Newest releases in the library: the New Arrivals wall. */
export function newArrivals(inv: Inventory, n: number): StoreItem[] {
  const ts = (i: StoreItem) => (i.releaseDate ? Date.parse(i.releaseDate) || 0 : 0);
  return inv.shelved.filter((i) => !i.extra).sort((a, b) => ts(b) - ts(a)).slice(0, n);
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * Overdue: games you started and haven't come back to in 6+ months, oldest first.
 * Playing one again clears it (last_played_date moves on the next sync).
 */
export function overdue(inv: Inventory, now = Date.now(), minDays = 182): StoreItem[] {
  return inv.shelved
    .filter((i) => i.played && !i.extra && i.lastPlayed && now - Date.parse(i.lastPlayed) > minDays * DAY)
    .sort((a, b) => Date.parse(a.lastPlayed!) - Date.parse(b.lastPlayed!));
}

/** Open Box: opened, then put down within the hour. "Played 4 min. Like new." Empty when playtime is private. */
export function openBox(inv: Inventory, maxMinutes = 60): StoreItem[] {
  if (inv.playtimeHidden) return [];
  return inv.shelved
    .filter((i) => !i.extra && i.playtimeMinutes > 0 && i.playtimeMinutes <= maxMinutes)
    .sort((a, b) => a.playtimeMinutes - b.playtimeMinutes);
}

/** "11 yrs, 9 mos" style, for overdue slips. */
export function overdueFor(lastPlayed: string, now = Date.now()): string {
  const months = Math.floor((now - Date.parse(lastPlayed)) / (30.44 * DAY));
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y} yr${y === 1 ? '' : 's'}` : '', m ? `${m} mo${m === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ') || 'a few weeks';
}
