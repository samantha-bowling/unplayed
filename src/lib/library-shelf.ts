import type { Inventory, StoreItem } from '@/store/data/inventory';
import { fitsMood } from '@/store/lib/picker';
import { isSoftwareTags } from '@/lib/library-rules';
import { FILTER_GROUPS, fitsFilters, releaseYear, type FilterGroup, type FilterSel } from '@/lib/today-picker';

/**
 * The Library's shelves (Classic v2, board V2Library): every game you own, filtered and sorted in the
 * browser from the full library (useUserGames), so the same filters as the picker work here: MOOD (the
 * nine moods, pick several), PLAYERS, VIBE, GENRE, ERA. Software and extras are on the shelf with a
 * NOT COUNTED tag; ignored (hidden) games are on it unless HIDE IGNORED is on.
 */

export type ShelfShow = 'unplayed' | 'played' | 'all';
export type ShelfSort = 'dust' | 'name' | 'playtime' | 'lastPlayed' | 'price' | 'oldest';

export interface ShelfQuery {
  q: string;
  show: ShelfShow;
  hideIgnored: boolean;
  /** Mood ids; a game fits if it's in any of them. Empty = any mood. */
  moods: string[];
  filters: FilterSel;
  sort: ShelfSort;
  /** Phone Library's ALSO filter: only games with a note, ignored games, or not-counted ones (any of them). */
  also?: ShelfAlso[];
  /** Keys of games with a note (for ALSO · HAS A NOTE). */
  noted?: ReadonlySet<string>;
}

export type ShelfAlso = 'notes' | 'ignored' | 'notcounted';
export const ALSO_OPTIONS: Array<[ShelfAlso, string]> = [
  ['notes', 'HAS A NOTE'],
  ['ignored', 'IGNORED'],
  ['notcounted', 'NOT COUNTED'],
];
type Skip = FilterGroup['id'] | 'mood' | 'also' | 'show';

export const DEFAULT_SHELF: ShelfQuery = { q: '', show: 'unplayed', hideIgnored: true, moods: [], filters: {}, sort: 'dust' };

export const SHOW_OPTIONS: Array<[ShelfShow, string]> = [
  ['unplayed', 'UNPLAYED'],
  ['played', 'PLAYED'],
  ['all', 'EVERYTHING'],
];

export const SORT_OPTIONS: Array<[ShelfSort, string]> = [
  ['dust', 'DUSTIEST'],
  ['name', 'NAME'],
  ['playtime', 'MOST PLAYED'],
  ['lastPlayed', 'LAST PLAYED'],
  ['price', 'PRICIEST (TODAY)'],
  ['oldest', 'OLDEST'],
];

/** Every game on your shelves: shelved (extras included) and ignored. */
export const shelfItems = (inv: Inventory): StoreItem[] => [...inv.shelved, ...inv.stockroom];

/** Why a game isn't counted, or null when it is (hidden games are "ignored", not this). */
export const notCountedKind = (item: Pick<StoreItem, 'extra' | 'tags'>): 'SOFTWARE' | 'EXTRA' | null =>
  !item.extra ? null : isSoftwareTags(item.tags) ? 'SOFTWARE' : 'EXTRA';

const norm = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Does a game fit one ALSO option? */
export function fitsAlso(item: StoreItem, also: ShelfAlso, noted?: ReadonlySet<string>): boolean {
  if (also === 'notes') return !!noted?.has(item.key);
  if (also === 'ignored') return item.hidden;
  return notCountedKind(item) !== null;
}

/** Does a game pass the query, optionally ignoring one filter group (to count that group's options)? */
export function shelfFits(item: StoreItem, q: ShelfQuery, skip?: Skip): boolean {
  if (skip !== 'show' && q.show === 'unplayed' && item.played) return false;
  if (skip !== 'show' && q.show === 'played' && !item.played) return false;
  const also = skip === 'also' ? [] : q.also ?? [];
  // asking for IGNORED games (or counting that option) overrides HIDE IGNORED
  if (q.hideIgnored && item.hidden && !also.includes('ignored') && skip !== 'also') return false;
  if (also.length && !also.some((a) => fitsAlso(item, a, q.noted))) return false;
  const term = q.q.trim();
  if (term && !norm(item.title).includes(norm(term))) return false;
  if (skip !== 'mood' && q.moods.length && !q.moods.some((m) => fitsMood(item, m))) return false;
  return fitsFilters(item, q.filters, skip === 'mood' || skip === 'also' || skip === 'show' ? undefined : skip);
}

/** How many games each SHOW option would list, given everything else that's set. */
export function shelfShowCounts(items: StoreItem[], q: ShelfQuery): Record<ShelfShow, number> {
  const base = items.filter((i) => shelfFits(i, q, 'show'));
  const played = base.filter((i) => i.played).length;
  return { unplayed: base.length - played, played, all: base.length };
}

/** How many games each ALSO option would list, given everything else that's set. */
export function shelfAlsoCounts(items: StoreItem[], q: ShelfQuery): number[] {
  const base = items.filter((i) => shelfFits(i, q, 'also'));
  // HIDE IGNORED still applies to the other options; picking IGNORED is what brings ignored games back
  return ALSO_OPTIONS.map(([a]) => base.filter((i) => fitsAlso(i, a, q.noted) && (a === 'ignored' || !q.hideIgnored || !i.hidden)).length);
}

const yearOf = (i: StoreItem) => releaseYear(i.releaseDate) ?? 9999;

/**
 * The games to show, in order. `lastPlayed` looks up a game's last played date (user_games
 * .last_played_date) by its key. Ties fall back to the name, so pages don't shuffle.
 */
export function shelfList(items: StoreItem[], q: ShelfQuery, lastPlayed: (key: string) => string | null = () => null): StoreItem[] {
  const out = items.filter((i) => shelfFits(i, q));
  const byName = (a: StoreItem, b: StoreItem) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
  const cmp: Record<ShelfSort, (a: StoreItem, b: StoreItem) => number> = {
    dust: (a, b) => (b.dustScore ?? -1) - (a.dustScore ?? -1),
    name: () => 0,
    playtime: (a, b) => b.playtimeMinutes - a.playtimeMinutes,
    lastPlayed: (a, b) => (lastPlayed(b.key) ?? '').localeCompare(lastPlayed(a.key) ?? ''),
    price: (a, b) => (b.priceCents ?? -1) - (a.priceCents ?? -1),
    oldest: (a, b) => yearOf(a) - yearOf(b),
  };
  return out.sort((a, b) => cmp[q.sort](a, b) || byName(a, b));
}

/** How many games each option of a filter group would show, given everything else that's set. */
export function shelfGroupCounts(items: StoreItem[], q: ShelfQuery, group: FilterGroup): number[] {
  const base = items.filter((i) => shelfFits(i, q, group.id));
  return group.opts.map(([v]) => base.filter((i) => group.test(i, v)).length);
}

/** How many games each mood would show on its own, given everything else that's set. */
export function shelfMoodCounts(items: StoreItem[], q: ShelfQuery, moodIds: string[]): number[] {
  const base = items.filter((i) => shelfFits(i, q, 'mood'));
  return moodIds.map((m) => base.filter((i) => fitsMood(i, m)).length);
}

export const SHELF_GROUPS = FILTER_GROUPS.filter((g) => g.id !== 'reviews');

export const shelfHours = (min: number) => (min >= 60 ? `${Math.round(min / 60).toLocaleString()} H` : min > 0 ? `${min} MIN` : '0 H');
export const shelfMoney = (cents: number | null) => (cents == null ? null : cents === 0 ? 'FREE' : `$${(cents / 100).toFixed(2)}`);

const GENRE_OPTS = FILTER_GROUPS.find((g) => g.id === 'genre')?.opts ?? [];

/** A phone row's second line: RPG · 2009 / PLAYED 12 H · RPG · 2016 / SOFTWARE · 2018 / IGNORED · ACTION · 2007 */
export function rowMeta(i: Pick<StoreItem, 'tags' | 'releaseDate' | 'played' | 'playtimeMinutes' | 'hidden' | 'extra'>): string {
  const kind = notCountedKind(i);
  const year = releaseYear(i.releaseDate);
  const genre = kind ? null : i.tags.map((t) => GENRE_OPTS.find(([v]) => v === t)?.[1]).find(Boolean) ?? i.tags[0]?.toUpperCase() ?? null;
  const status = kind ?? (i.hidden ? 'IGNORED' : i.played ? `PLAYED ${shelfHours(i.playtimeMinutes)}` : null);
  return [status, genre, year].filter(Boolean).join(' · ');
}

/** "97 games. 56 still in the wrap. 3 on the shelf aren't counted (software and extras). 4 ignored." */
export function shelfIntro(inv: Inventory): string {
  const sealed = inv.counted.filter((i) => !i.played).length;
  const extras = inv.shelved.filter((i) => i.extra).length;
  const ignored = inv.stockroom.length;
  const parts = [`${inv.total.toLocaleString()} ${inv.total === 1 ? 'game' : 'games'}.`, `${sealed.toLocaleString()} still in the wrap.`];
  if (extras) parts.push(`${extras.toLocaleString()} on the shelf ${extras === 1 ? "isn't" : "aren't"} counted (software and extras).`);
  if (ignored) parts.push(`${ignored.toLocaleString()} ignored.`);
  return parts.join(' ');
}

/** Page numbers to show: first, last, and a window around the current page, with null for a gap. */
export function pageWindow(current: number, total: number, size = 5): Array<number | null> {
  if (total <= size + 2) return Array.from({ length: total }, (_, i) => i + 1);
  const half = Math.floor(size / 2);
  const start = Math.max(2, Math.min(current - half, total - size));
  const end = Math.min(total - 1, start + size - 1);
  const pages: Array<number | null> = [1];
  if (start === 3) pages.push(2);
  else if (start > 3) pages.push(null);
  for (let p = start; p <= end; p++) pages.push(p);
  if (end === total - 2) pages.push(total - 1);
  else if (end < total - 2) pages.push(null);
  pages.push(total);
  return pages;
}
