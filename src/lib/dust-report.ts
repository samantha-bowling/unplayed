import type { StoreItem } from '@/store/data/inventory';
import { dustLevel } from '@/store/lib/arcade';

/**
 * The Dust Report (Classic v2, board V2Dust), worked out from the games that count (inventory.counted).
 * Per-game dust is user_games.dust_score (the database's formula); the factor breakdown comes from
 * game_dust_breakdowns.
 */

const TIER_LINES: Record<string, string> = {
  'Freshly Polished': 'Your library sparkles. Barely a speck.',
  'Light Dusting': "A few games gathering dust, nothing a quick session can't fix.",
  'Dust Storm Brewing': 'Starting to accumulate dust. Time to dust off a few classics.',
  'Duststorm Warning': 'Your backlog is becoming concerning. Make a plan.',
  "Hoarder's Horizon": 'Serious collector territory. Your backlog has its own ecosystem.',
  'Dust Dynasty': 'A gaming empire. Your sealed games could stock a small store.',
  'Legendary Collector': "Legendary status. You're preserving gaming history.",
  'Mythical Archive': 'A library of Alexandria, mostly shrink-wrapped.',
};

/** DUST STORM BREWING · LVL 3, plus its line and how far the next level is. */
export function dustTier(total: number) {
  const lv = dustLevel(total);
  return { ...lv, line: TIER_LINES[lv.name] ?? '' };
}

export type Health = { status: 'EXCELLENT' | 'GOOD' | 'NEEDS WORK' | 'CRITICAL'; line: string; color: string };

/** Library health from the share played 30 min+ and the average dust per game (the old Analysis tab's rules). */
export function libraryHealth(playedPct: number, avgDust: number): Health {
  const lowDust = avgDust <= 25;
  if (playedPct >= 70 && lowDust) return { status: 'EXCELLENT', line: '70%+ played with the dust under control.', color: 'text-unplayed-mint' };
  if (playedPct >= 50 || (playedPct >= 30 && lowDust)) return { status: 'GOOD', line: 'Half played, or the dust is under control.', color: 'text-unplayed-mint' };
  if (playedPct >= 30) return { status: 'NEEDS WORK', line: '30-50% played with dust building up.', color: 'text-unplayed-amber' };
  return { status: 'CRITICAL', line: 'Under 30% played and the dust is piling up.', color: 'text-[#FF3C38]' };
}

/** The genre with the highest average dust per game (3+ games, so one stray game can't win). */
export function dustiestGenre(items: StoreItem[]): { genre: string; avg: number; count: number } | null {
  const by = new Map<string, { sum: number; count: number }>();
  for (const i of items) {
    for (const g of new Set(i.genres)) {
      const s = by.get(g) ?? { sum: 0, count: 0 };
      s.sum += i.dustScore ?? 0;
      s.count++;
      by.set(g, s);
    }
  }
  let best: { genre: string; avg: number; count: number } | null = null;
  for (const [genre, s] of by) {
    if (s.count < 3) continue;
    const avg = s.sum / s.count;
    if (!best || avg > best.avg || (avg === best.avg && genre < best.genre)) best = { genre, avg, count: s.count };
  }
  return best;
}

export interface FactorRow {
  gameId: number;
  qualityScore: number;
  priceScore: number;
  ageScore: number;
  genreScore: number;
  playtimeFactor: number;
}
export interface FactorAverages {
  quality: number;
  price: number;
  age: number;
  genre: number;
  playtime: number;
}

/** Average factor per game, over the games that count only (breakdown rows for extras and hidden games are skipped). */
export function factorAverages(rows: FactorRow[], counted: Set<number>): FactorAverages | null {
  const use = rows.filter((r) => counted.has(r.gameId));
  if (!use.length) return null;
  const avg = (f: (r: FactorRow) => number) => use.reduce((s, r) => s + (Number(f(r)) || 0), 0) / use.length;
  return {
    quality: avg((r) => r.qualityScore),
    price: avg((r) => r.priceScore),
    age: avg((r) => r.ageScore),
    genre: avg((r) => r.genreScore),
    playtime: avg((r) => r.playtimeFactor),
  };
}

export interface CleanParts {
  backlogConversionScore: number;
  recencyScore: number;
  sessionDepthScore: number;
  diversityScore: number;
}

/** The Clean Score's four factors, in the CLEAN SWEEP cabinet's order, with their maximums. */
export const CLEAN_FACTORS = [
  ['backlogConversionScore', 'CONVERSION', 35, 'open one sealed game this week'],
  ['recencyScore', 'RECENCY', 30, 'play anything at all in the next 30 days'],
  ['sessionDepthScore', 'SESSION DEPTH', 20, 'give one game a proper session (an hour or more)'],
  ['diversityScore', 'DIVERSITY', 15, "try a genre you haven't played lately"],
] as const;

/** The two factors with the most room left, as advice: "open one sealed game this week (conversion), and ...". */
export function howToImprove(parts: CleanParts): string {
  const gaps = CLEAN_FACTORS.map(([key, label, max, tip]) => ({ label, tip, room: (max - (parts[key] ?? 0)) / max }))
    .filter((g) => g.room > 0.05)
    .sort((a, b) => b.room - a.room)
    .slice(0, 2);
  if (!gaps.length) return 'Keep doing whatever you are doing.';
  return gaps.map((g) => `${g.tip} (${g.label.toLowerCase()})`).join(', and ') + '.';
}

const STOP = new Set(['the', 'a', 'an', 'of', 'tom', "tom clancy's", 'sid', "sid meier's"]);
/** "Fallout" from "Fallout: New Vegas" / "Fallout 3 GOTY": the first word, when it's a real one. */
const series = (title: string) => {
  const w = title.split(/[\s:–-]+/)[0]?.toLowerCase() ?? '';
  return w.length >= 4 && !STOP.has(w) ? w : null;
};

/** The Analysis section's recommendation: a series that dominates your top five dustiest, or the dustiest game. */
export function recommendation(items: StoreItem[]): string | null {
  const top = items
    .filter((i) => !i.played)
    .sort((a, b) => (b.dustScore ?? 0) - (a.dustScore ?? 0) || a.title.localeCompare(b.title))
    .slice(0, 5);
  if (!top.length) return null;
  const counts = new Map<string, { n: number; name: string }>();
  for (const i of top) {
    const s = series(i.title);
    if (!s) continue;
    const c = counts.get(s) ?? { n: 0, name: i.title.split(/[\s:–-]+/)[0] };
    c.n++;
    counts.set(s, c);
  }
  const best = [...counts.values()].sort((a, b) => b.n - a.n)[0];
  const words = ['', 'one', 'two', 'three', 'four', 'five'];
  if (best && best.n >= 2) return `Start with the ${best.name}s: ${words[best.n]} of your top five dustiest.`;
  return `Start with ${top[0].title}: your dustiest sealed game.`;
}
