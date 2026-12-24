import type { Inventory, StoreItem } from '@/store/data/inventory';
import { fitsMood } from '@/store/lib/picker';
import { MOODS as MOOD_RULES, type MoodId } from '@/lib/moods';
import { safeStorage } from '@/lib/safe-storage';
import { releaseYear } from '@/utils/date-only';

export { releaseYear };

/**
 * Classic Today's picker ("Tonight's pick"): the pool, the filters, the house rules and the pick
 * history. Pure apart from the history helpers, so it can be tested. Draws from `inv.counted` (no hidden
 * games, no extras), the same games every number counts.
 */

/** The moods (src/lib/moods.ts), with ANY first. The same nine on desktop, on phones and at the store's counter. */
export const MOODS: Array<{ id: MoodId | null; label: string }> = [{ id: null, label: 'ANY' }, ...MOOD_RULES.map((m) => ({ id: m.id, label: m.label }))];

export type FilterGroupId = 'players' | 'vibe' | 'genre' | 'era' | 'reviews';
export type FilterSel = Partial<Record<FilterGroupId, string[]>>;

export interface FilterGroup {
  id: FilterGroupId;
  cap: string;
  /** reviews: one value at a time */
  single?: boolean;
  /** value, menu label, and an optional shorter label for the phone grid's button */
  opts: Array<[value: string, label: string, short?: string]>;
  test: (item: StoreItem, value: string) => boolean;
}

const hasTag = (item: StoreItem, tag: string) => {
  const t = tag.toLowerCase();
  return item.tags.some((x) => x.toLowerCase() === t) || item.genres.some((x) => x.toLowerCase() === t);
};

/** The decade a game came out in ("2010s"), or null when Steam has no date. */
export const eraOf = (item: Pick<StoreItem, 'releaseDate'>): string | null => {
  const y = releaseYear(item.releaseDate);
  return y === null ? null : `${Math.floor(y / 10) * 10}s`;
};

/**
 * Inside a group: any of (OR). Across groups: all of (AND). PLAYERS reads Steam's user tags
 * (Singleplayer / Multiplayer / Co-op), which nearly every game carries.
 */
export const FILTER_GROUPS: FilterGroup[] = [
  { id: 'players', cap: 'PLAYERS', opts: [['Singleplayer', 'SOLO'], ['Multiplayer', 'MULTI'], ['Co-op', 'CO-OP']], test: hasTag },
  {
    id: 'vibe',
    cap: 'VIBE',
    // STORY and SPOOKY live in the moods (A STORY, SPOOKY) only, so one word never gives two counts.
    opts: [['Atmospheric', 'ATMOSPHERIC'], ['Funny', 'FUNNY'], ['Relaxing', 'RELAXING'], ['Cute', 'CUTE']],
    test: hasTag,
  },
  {
    id: 'genre',
    cap: 'GENRE',
    opts: [['Action', 'ACTION'], ['Exploration', 'EXPLORE'], ['RPG', 'RPG'], ['Puzzle', 'PUZZLE'], ['Sci-fi', 'SCI-FI'], ['Open World', 'OPEN WORLD'], ['Building', 'BUILDING'], ['Roguelike', 'ROGUELIKE']],
    test: hasTag,
  },
  { id: 'era', cap: 'ERA', opts: [['2020s', '2020s'], ['2010s', '2010s'], ['2000s', '2000s'], ['1990s', '1990s']], test: (i, v) => eraOf(i) === v },
  {
    // Steam's player rating (was CRITICS, Metacritic, until 2026-12-08). "Not rated yet" =
    // no summary, or under 10 reviews (score 0).
    id: 'reviews',
    cap: 'REVIEWS',
    single: true,
    opts: [
      ['9', 'OVERWHELMINGLY POSITIVE', 'OVERWHELMING'],
      ['8', 'VERY POSITIVE & UP', 'VERY POS. +'],
      ['6', 'MOSTLY POSITIVE & UP', 'MOSTLY POS. +'],
      ['none', 'NOT RATED YET', 'NOT RATED'],
    ],
    test: (i, v) => (v === 'none' ? !i.steamRating?.score : (i.steamRating?.score ?? 0) >= Number(v)),
  },
];

export interface PoolRules {
  /** HOUSE RULES · WHOLE LIBRARY: played games too (off by default: sealed only) */
  whole: boolean;
  /** one mood, several (a game fits if it's in any of them), or none for ANY */
  mood: MoodId | string | readonly string[] | null;
  filters?: FilterSel;
  /** skip one group (to count what each option of that group would leave) */
  skipGroup?: FilterGroupId;
  /** draw only from these Steam app ids (the Pile's TONIGHT shortlist); null or empty = everything */
  only?: ReadonlySet<number> | null;
}

export function fitsFilters(item: StoreItem, sel: FilterSel = {}, skip?: FilterGroupId): boolean {
  return FILTER_GROUPS.every((g) => {
    if (g.id === skip) return true;
    const vals = sel[g.id] ?? [];
    return !vals.length || vals.some((v) => g.test(item, v));
  });
}

/** The games a shuffle can land on. */
export function pickPool(inv: Inventory, rules: PoolRules): StoreItem[] {
  const moods: readonly string[] = Array.isArray(rules.mood) ? rules.mood : rules.mood ? [rules.mood as string] : [];
  const only = rules.only && rules.only.size ? rules.only : null;
  return inv.counted.filter(
    (i) =>
      (!only || only.has(i.appId)) &&
      (rules.whole || !i.played) &&
      (!moods.length || moods.some((m) => fitsMood(i, m))) &&
      fitsFilters(i, rules.filters, rules.skipGroup),
  );
}

/** How many games each option of a group would leave, given everything else that's set. */
export function optionCounts(inv: Inventory, rules: PoolRules, group: FilterGroup): number[] {
  const base = pickPool(inv, { ...rules, skipGroup: group.id });
  return group.opts.map(([v]) => base.filter((i) => group.test(i, v)).length);
}

/** NO REPEATS keeps this many recent picks out of the draw. */
export const NO_REPEAT_WINDOW = 10;

/** cases on the table */
export const CASES = 3;

interface DrawOpts {
  noRepeats: boolean;
  recent: number[];
  /** the game on the table, left out of the next draw */
  not?: number | null;
}

/** The games a draw can land on. With NO REPEATS, recent picks sit out, unless that would empty the pool (a tiny library still gets a pick). */
function drawable(pool: StoreItem[], opts: DrawOpts): StoreItem[] {
  const recent = new Set(opts.noRepeats ? opts.recent.slice(0, NO_REPEAT_WINDOW) : []);
  if (opts.not != null) recent.add(opts.not);
  const fresh = pool.filter((i) => !recent.has(i.appId));
  const draw = fresh.length ? fresh : pool.filter((i) => i.appId !== opts.not);
  return draw.length ? draw : pool;
}

/** One game, leaning toward dustier ones like the store's PICK FOR ME. */
function drawOne(from: StoreItem[], rand: () => number): StoreItem {
  const weights = from.map((i) => 0.25 + i.dust);
  let r = rand() * weights.reduce((s, w) => s + w, 0);
  for (let k = 0; k < from.length; k++) {
    r -= weights[k];
    if (r <= 0) return from[k];
  }
  return from[from.length - 1];
}

/**
 * Tonight's three cases, in table order: a different game in each, and the player opens one. Every place
 * is equally likely to hold the dusty ones. With fewer games to draw from than cases, games double up.
 */
export function dealCases(pool: StoreItem[], opts: DrawOpts, rand: () => number = Math.random): StoreItem[] {
  const from = drawable(pool, opts);
  if (!from.length) return [];
  const dealt: StoreItem[] = [];
  while (dealt.length < Math.min(CASES, from.length)) dealt.push(drawOne(from.filter((i) => !dealt.includes(i)), rand));
  for (let k = 0; dealt.length < CASES; k++) dealt.push(dealt[k]);
  for (let k = dealt.length - 1; k > 0; k--) {
    const j = Math.floor(rand() * (k + 1));
    [dealt[k], dealt[j]] = [dealt[j], dealt[k]];
  }
  return dealt;
}

export type Rarity = { label: 'LEGENDARY' | 'EPIC' | 'DUSTY' | 'COMMON'; color: string };
/** The label on the opened case: critics' darlings first, then the dustiest quarter. */
export function rarityOf(item: Pick<StoreItem, 'metacritic' | 'dust'>): Rarity {
  if ((item.metacritic ?? 0) >= 90) return { label: 'LEGENDARY', color: '#FFD866' };
  if ((item.metacritic ?? 0) >= 80) return { label: 'EPIC', color: '#EF5DFF' };
  if (item.dust >= 0.75) return { label: 'DUSTY', color: '#FF3C38' };
  return { label: 'COMMON', color: '#A3F7BF' };
}

// ---- pick history (this browser), for NO REPEATS and the LAST PICK strip

export interface PickRecord {
  appId: number;
  /** ISO time of the pick */
  at: string;
  /** the game's playtime when it was picked, so LAST PICK can say whether you played it since */
  minutesAtPick?: number;
  /** the first line of a helpful Steam review and Steam's score words, fetched once */
  review?: { line: string; score: string } | null;
}

const HISTORY_MAX = 20;
const historyKey = (userId: string) => `unplayed:picks:${userId}`;

export function readPicks(userId: string): PickRecord[] {
  try {
    const raw = safeStorage.get(historyKey(userId));
    const list = raw ? (JSON.parse(raw) as PickRecord[]) : [];
    return Array.isArray(list) ? list.filter((p) => typeof p?.appId === 'number') : [];
  } catch {
    return [];
  }
}

function writePicks(userId: string, list: PickRecord[]) {
  try {
    safeStorage.set(historyKey(userId), JSON.stringify(list.slice(0, HISTORY_MAX)));
  } catch {
    /* storage full or off: the history lasts this page */
  }
}

/** Newest first. Picking the same game again moves it to the front. */
export function recordPick(userId: string, appId: number, now = new Date(), minutesAtPick?: number): PickRecord[] {
  const list = [{ appId, at: now.toISOString(), minutesAtPick }, ...readPicks(userId).filter((p) => p.appId !== appId)];
  writePicks(userId, list);
  return list;
}

export function saveReview(userId: string, appId: number, review: PickRecord['review']): PickRecord[] {
  const list = readPicks(userId).map((p) => (p.appId === appId ? { ...p, review } : p));
  writePicks(userId, list);
  return list;
}

/** The first sentence of a review, cleaned of Steam's BBCode and cut to fit one line. */
export function firstLine(review: string, max = 140): string {
  const plain = review
    .replace(/\[\/?[a-z0-9*]+(=[^\]]*)?\]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const sentence = plain.match(/^.+?[.!?](\s|$)/)?.[0]?.trim() ?? plain;
  return sentence.length > max ? `${sentence.slice(0, max - 1).trimEnd()}…` : sentence;
}

/**
 * How many of the dustiest sealed games you'd need to open, 30 minutes each, to reach the next
 * grade up (bands on the average dust per title: A ≤ 10, B ≤ 20, C ≤ 35, D ≤ 50). Null at A.
 * Thirty minutes doesn't take all the dust off: a game played 30 min to 2 h keeps 60% of it (the
 * database's calculate_enhanced_dust_score, floor(score × 0.6), at least 1; see dustBonuses).
 */
export function gamesToNextGrade(inv: Inventory): { n: number; grade: string } | null {
  const counted = inv.counted;
  if (!counted.length) return null;
  const total = counted.reduce((t, i) => t + (i.dustScore ?? 0), 0);
  const avg = total / counted.length;
  const bands: Array<[number, string]> = [
    [10, 'A'],
    [20, 'B'],
    [35, 'C'],
    [50, 'D'],
  ];
  const nextIdx = bands.findIndex(([max]) => avg <= max) - 1;
  const target = nextIdx === -2 ? bands[bands.length - 1] : nextIdx >= 0 ? bands[nextIdx] : null;
  if (!target) return null;
  const sealed = counted.filter((i) => !i.played).sort((a, b) => (b.dustScore ?? 0) - (a.dustScore ?? 0));
  let left = total;
  for (let n = 1; n <= sealed.length; n++) {
    const score = sealed[n - 1].dustScore ?? 0;
    left -= score - (score > 0 ? Math.max(1, Math.floor((score * 6) / 10)) : 0);
    if (left / counted.length <= target[0]) return { n, grade: target[1] };
  }
  return null;
}

/** What SAM mutters while the cases shuffle (one per shuffle). */
export const SHUFFLE_QUIPS = [
  'Shuffling the cases…',
  'Keep your eye on the middle one…',
  'No peeking.',
  'Dusting off the good stuff…',
  'Filtering out the 300-hour RPG. You\'re welcome.',
  'Checking which one you\'ve ignored longest…',
  'One of these is tonight. Maybe.',
  'Cases are shuffled. My enthusiasm isn\'t.',
  'Three cases. All dusty. Pick a favorite.',
  'Hands where I can see them.',
  'Last guy played his. Allegedly.',
  'I\'ve done this a thousand times. Today too.',
] as const;

/**
 * What LAST PICK says about the game since it was picked: played (and how long), or still sealed.
 * Picks saved before we kept the playtime only know the total.
 */
export function sincePick(rec: Pick<PickRecord, 'minutesAtPick'>, minutesNow: number): { played: boolean; minutes: number; known: boolean } {
  if (rec.minutesAtPick == null) return { played: minutesNow > 0, minutes: minutesNow, known: false };
  const minutes = Math.max(0, minutesNow - rec.minutesAtPick);
  return { played: minutes >= 1, minutes, known: true };
}
