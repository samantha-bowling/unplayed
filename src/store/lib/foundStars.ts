/**
 * The telescope's found constellations, remembered in this browser across visits: genres by sky
 * (your own store, or each store you've visited), so finding the Sword in Rosa's sky doesn't find it in yours.
 */
export const FOUND_KEY = 'unplayed.galaxy.found';
/** Skies remembered at most; the least recently used goes first. */
export const FOUND_SKIES = 12;

export type FoundStars = Record<string, string[]>;

/** Whatever is stored, as a clean record of string arrays (anything else is dropped). */
export function parseFound(raw: string | null): FoundStars {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    const out: FoundStars = {};
    for (const [sky, genres] of Object.entries(data as Record<string, unknown>)) {
      if (Array.isArray(genres)) out[sky] = genres.filter((g): g is string => typeof g === 'string');
    }
    return out;
  } catch {
    return {};
  }
}

/** `all` with `genre` found in `sky`, that sky moved to the end (most recent) and the oldest dropped past `FOUND_SKIES`. */
export function withFound(all: FoundStars, sky: string, genre: string): FoundStars {
  const genres = all[sky] ?? [];
  const rest = Object.entries(all).filter(([k]) => k !== sky);
  const next: [string, string[]][] = [...rest, [sky, genres.includes(genre) ? genres : [...genres, genre]]];
  return Object.fromEntries(next.slice(-FOUND_SKIES));
}

const storage = () => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

/** The genres found in `sky` on earlier visits (empty if storage is off or blocked). */
export function loadFound(sky: string): Set<string> {
  try {
    return new Set(parseFound(storage()?.getItem(FOUND_KEY) ?? null)[sky] ?? []);
  } catch {
    return new Set();
  }
}

/** Remember one more find. Private mode or a full store: it just doesn't stick. */
export function saveFound(sky: string, genre: string): void {
  try {
    const s = storage();
    if (!s) return;
    s.setItem(FOUND_KEY, JSON.stringify(withFound(parseFound(s.getItem(FOUND_KEY)), sky, genre)));
  } catch {
    /* not remembered */
  }
}

const foundBySky = new Map<string, Set<string>>();
/** Constellations found, by genre, per sky: they stay found while you're here, even where nothing can be stored. */
export function foundIn(sky: string): Set<string> {
  let set = foundBySky.get(sky);
  if (!set) foundBySky.set(sky, (set = loadFound(sky)));
  return set;
}
