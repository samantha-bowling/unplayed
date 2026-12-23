import type { Inventory, StoreItem } from '@/store/data/inventory';
import { releaseYear } from '@/utils/date-only';
import { safeStorage } from './safe-storage';

/**
 * The Pile (board PhonePile): your sealed games as a deck. Swipe right = TONIGHT (a shortlist the
 * picker can draw from), left = LATER (back of the deck until tomorrow). Both reset each day and live
 * on this device only; pick history (game_picks) is what follows you around.
 */

export type PileSort = 'oldest' | 'dustiest';

export interface PileDay {
  /** local date, YYYY-MM-DD: the lists reset when it changes */
  day: string;
  /** user_games ids, in the order you swiped them */
  tonight: string[];
  later: string[];
}

export const pileKey = (userId: string) => `unplayed:pile:${userId}`;

/** Today's date in the reader's own clock. */
export function localDay(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function emptyDay(now: Date = new Date()): PileDay {
  return { day: localDay(now), tonight: [], later: [] };
}

/** Today's lists; yesterday's (or anything unreadable) starts fresh. */
export function readPile(userId: string, now: Date = new Date()): PileDay {
  try {
    const raw = safeStorage.get(pileKey(userId));
    const p = raw ? (JSON.parse(raw) as Partial<PileDay>) : null;
    if (!p || p.day !== localDay(now)) return emptyDay(now);
    const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 500) : []);
    return { day: p.day, tonight: ids(p.tonight), later: ids(p.later) };
  } catch {
    return emptyDay(now);
  }
}

/** Fired on window after a save, so every TONIGHT button on the page agrees. */
export const PILE_EVENT = 'unplayed:pile';

export function savePile(userId: string, p: PileDay) {
  try {
    safeStorage.set(pileKey(userId), JSON.stringify(p));
  } catch {
    /* private mode: the pile still works for this visit */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(PILE_EVENT, { detail: p }));
}

/** Add a swipe: right = tonight, left = later. A game moves, never sits in both. */
export function swipe(p: PileDay, key: string, right: boolean): PileDay {
  const tonight = p.tonight.filter((k) => k !== key);
  const later = p.later.filter((k) => k !== key);
  return right ? { ...p, tonight: [...tonight, key], later } : { ...p, tonight, later: [...later, key] };
}

/** TONIGHT as a toggle (the phone's stand-in for PLAY): on adds to the end of tonight's list, off removes it. */
export function setTonight(p: PileDay, key: string, on: boolean): PileDay {
  return on ? swipe(p, key, true) : { ...p, tonight: p.tonight.filter((k) => k !== key) };
}

/** Can a game go on tonight's list? Only pile games: counted and still in the wrap. */
export const canTonight = (i: Pick<StoreItem, 'played' | 'hidden' | 'extra'>) => !i.played && !i.hidden && !i.extra;

const released = (i: StoreItem) => (i.releaseDate ? Date.parse(i.releaseDate) : NaN);

/** Everything in the pile: counted games still in the wrap. */
export function pileGames(inv: Inventory): StoreItem[] {
  return inv.counted.filter((i) => !i.played);
}

/**
 * The deck to swipe: the pile minus what you've already sorted today, oldest release first (no date
 * last) or dustiest first. Ties go by title so the order is stable.
 */
export function deck(inv: Inventory, sort: PileSort, p: PileDay): StoreItem[] {
  const done = new Set([...p.tonight, ...p.later]);
  const rest = pileGames(inv).filter((i) => !done.has(i.key));
  const byTitle = (a: StoreItem, b: StoreItem) => a.title.localeCompare(b.title);
  if (sort === 'dustiest') return rest.sort((a, b) => (b.dustScore ?? 0) - (a.dustScore ?? 0) || byTitle(a, b));
  return rest.sort((a, b) => {
    const x = released(a);
    const y = released(b);
    if (Number.isNaN(x) !== Number.isNaN(y)) return Number.isNaN(x) ? 1 : -1;
    return (Number.isNaN(x) ? 0 : x - y) || byTitle(a, b);
  });
}

/** Tonight's shortlist as games (skipping any you've since played or that left the library). */
export function shortlist(inv: Inventory, p: PileDay): StoreItem[] {
  const byKey = new Map(pileGames(inv).map((i) => [i.key, i]));
  return p.tonight.map((k) => byKey.get(k)).filter((i): i is StoreItem => !!i);
}

/** Whole years on the shelf since release (0 for this year's games, null with no date). */
export function yearsOld(i: StoreItem, now: Date = new Date()): number | null {
  const y = releaseYear(i.releaseDate);
  return y === null ? null : Math.max(0, now.getFullYear() - y);
}

/** One game's four dust factors as bar widths (0-1), scaled to its biggest factor, like the Dust Report. */
export function factorBars(b: { qualityScore: number; priceScore: number; ageScore: number; genreScore: number } | null | undefined) {
  if (!b) return null;
  const parts: Array<[string, number, string]> = [
    ['QUALITY', b.qualityScore, '#A3F7BF'],
    ['PRICE', b.priceScore, '#FFD866'],
    ['AGE', b.ageScore, '#FF3C38'],
    ['GENRE', b.genreScore, '#EF5DFF'],
  ];
  const max = Math.max(1, ...parts.map(([, v]) => Number(v) || 0));
  return parts.map(([label, v, color]) => ({ label, value: Number(v) || 0, width: Math.max(0, Number(v) || 0) / max, color }));
}
