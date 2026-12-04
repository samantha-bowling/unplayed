import type { Inventory, StoreItem } from '../data/inventory';
import { mapMoodToGenres, moodIds } from './moods';

/**
 * The counter computer's "PICK FOR ME". Weighted toward dusty, unplayed games;
 * falls back to anything on the shelves if everything has been played.
 * `exclude` keeps a reroll from landing on the same game.
 */
export function pickForMe(inv: Inventory, exclude: Set<number> = new Set(), rand: () => number = Math.random, mood: string | null = null): StoreItem | null {
  const all = inv.shelved.filter((i) => !i.extra && !exclude.has(i.appId));
  const moody = mood ? all.filter((i) => fitsMood(i, mood)) : all;
  const candidates = moody.length ? moody : all;
  const unplayed = candidates.filter((i) => !i.played);
  const pool = unplayed.length ? unplayed : candidates;
  if (!pool.length) return null;
  const weights = pool.map((i) => 0.25 + i.dust);
  let r = rand() * weights.reduce((s, w) => s + w, 0);
  for (let k = 0; k < pool.length; k++) {
    r -= weights[k];
    if (r <= 0) return pool[k];
  }
  return pool[pool.length - 1];
}

/** The old picker's moods, matched against a game's genres and Steam tags (same mapping as the classic site). */
export function fitsMood(item: StoreItem, mood: string): boolean {
  const wanted = mapMoodToGenres(mood).map((g) => g.toLowerCase());
  if (!wanted.length) return true;
  return [...item.genres, ...item.tags].some((g) => wanted.some((w) => g.toLowerCase().includes(w)));
}
export { moodIds };

/**
 * Staff Picks, the old Hidden Gems: unopened games the critics scored 70 or more, best first.
 * Topped up with ordinary picks when the library has fewer than n.
 */
export function hiddenGems(inv: Inventory, n: number): StoreItem[] {
  const gems = inv.shelved
    .filter((i) => !i.played && !i.extra && (i.metacritic ?? 0) >= 70)
    .sort((a, b) => (b.metacritic ?? 0) - (a.metacritic ?? 0))
    .slice(0, n);
  if (gems.length < n) gems.push(...staffPicks(inv, n - gems.length, Math.random, new Set(gems.map((g) => g.appId))));
  return gems;
}

/** Several distinct picks, for the Staff Picks endcap. */
export function staffPicks(inv: Inventory, n: number, rand: () => number = Math.random, seen = new Set<number>()): StoreItem[] {
  const out: StoreItem[] = [];
  for (let k = 0; k < n; k++) {
    const p = pickForMe(inv, seen, rand);
    if (!p) break;
    out.push(p);
    seen.add(p.appId);
  }
  return out;
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]+/gu, '').replace(/\s+/g, ' ').trim();

/** Asking SAM where something is. Title prefix matches first, then word starts, then anywhere. */
export function searchStock(inv: Inventory, query: string, limit = 8): StoreItem[] {
  const q = norm(query);
  if (!q) return [];
  const all = [...inv.shelved, ...inv.stockroom];
  const scored: Array<[number, StoreItem]> = [];
  all.forEach((i) => {
    const t = norm(i.title);
    let s = -1;
    if (t === q) s = 0;
    else if (t.startsWith(q)) s = 1;
    else if (t.split(' ').some((w) => w.startsWith(q))) s = 2;
    else if (t.includes(q)) s = 3;
    if (s >= 0) scored.push([s, i]);
  });
  return scored.sort((a, b) => a[0] - b[0] || a[1].title.length - b[1].title.length).slice(0, limit).map(([, i]) => i);
}

/** A seeded RNG so the same library always gets the same shelf jitter. */
export function seeded(seed: number): () => number {
  let s = Math.abs(Math.floor(seed)) % 2147483647 || 11;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}
