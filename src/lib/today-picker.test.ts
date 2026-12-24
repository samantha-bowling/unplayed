import { beforeEach, describe, expect, it } from 'vitest';
import { buildInventory } from '@/store/data/inventory';
import { dustBonuses } from '@/store/lib/arcade';
import { dustGrade } from '@/store/lib/dustGrade';
import { seeded } from '@/store/lib/picker';
import { mixedLibrary, row } from '@/test/library-rows';
import {
  FILTER_GROUPS,
  dealCases,
  eraOf,
  firstLine,
  gamesToNextGrade,
  optionCounts,
  pickPool,
  rarityOf,
  readPicks,
  recordPick,
  sincePick,
  saveReview,
} from './today-picker';

describe('pickPool', () => {
  const inv = buildInventory(mixedLibrary());

  it('is the sealed counted games by default: no played, hidden or extras', () => {
    expect(pickPool(inv, { whole: false, mood: null }).map((i) => i.title).sort()).toEqual(['Sealed RPG', 'Sealed Shooter']);
  });

  it('takes played games too with WHOLE LIBRARY, still no hidden games or extras', () => {
    expect(pickPool(inv, { whole: true, mood: null }).map((i) => i.title).sort()).toEqual(['Played A Bit', 'Played A Lot', 'Sealed RPG', 'Sealed Shooter']);
  });

  it('applies the mood and the filters (OR inside a group, AND across groups)', () => {
    const lib = buildInventory([
      row('Cozy Solo', { game: { tags: ['Relaxing', 'Singleplayer'], genres: ['Casual'], release_date: '2021-03-01' } }),
      row('Spooky Co-op', { game: { tags: ['Horror', 'Co-op'], genres: ['Action'], release_date: '2012-03-01', steam_review_score: 6, steam_review_percent: 74, steam_review_count: 900 } }),
      row('Story Solo', { game: { tags: ['Story Rich', 'Singleplayer'], genres: ['RPG'], release_date: '2008-03-01', steam_review_score: 8, steam_review_percent: 93, steam_review_count: 20000 } }),
    ]);
    const names = (filters: object, mood: string | null = null) => pickPool(lib, { whole: false, mood, filters }).map((i) => i.title).sort();
    expect(names({}, 'cozy')).toEqual(['Cozy Solo']);
    expect(names({ players: ['Singleplayer', 'Co-op'] })).toEqual(['Cozy Solo', 'Spooky Co-op', 'Story Solo']);
    expect(names({ players: ['Singleplayer'], reviews: ['8'] })).toEqual(['Story Solo']);
    expect(names({ reviews: ['6'] })).toEqual(['Spooky Co-op', 'Story Solo']);
    expect(names({ era: ['2010s'] })).toEqual(['Spooky Co-op']);
    expect(names({ reviews: ['none'] })).toEqual(['Cozy Solo']);
    const players = FILTER_GROUPS.find((g) => g.id === 'players')!;
    // with REVIEWS Very Positive+ set, each PLAYERS option counts what's left after the other groups
    expect(optionCounts(lib, { whole: false, mood: null, filters: { reviews: ['8'], players: ['Multiplayer'] } }, players)).toEqual([1, 0, 0]);
  });

  it('takes several moods as either-or, and none as ANY', () => {
    const lib = buildInventory([
      row('Cozy Solo', { game: { tags: ['Relaxing', 'Singleplayer'] } }),
      row('Spooky Co-op', { game: { tags: ['Horror', 'Co-op'] } }),
      row('Story Solo', { game: { tags: ['Story Rich', 'Singleplayer'] } }),
    ]);
    const names = (mood: string[]) => pickPool(lib, { whole: false, mood }).map((i) => i.title).sort();
    expect(names(['cozy', 'spooky'])).toEqual(['Cozy Solo', 'Spooky Co-op']);
    expect(names(['cozy'])).toEqual(['Cozy Solo']);
    expect(names([])).toEqual(['Cozy Solo', 'Spooky Co-op', 'Story Solo']);
  });
});

describe('pickPool from the Pile shortlist', () => {
  it('draws only from the given app ids; an empty set means everything', () => {
    const inv = buildInventory(mixedLibrary());
    const rpg = inv.counted.find((i) => i.title === 'Sealed RPG')!;
    expect(pickPool(inv, { whole: false, mood: null, only: new Set([rpg.appId]) }).map((i) => i.title)).toEqual(['Sealed RPG']);
    expect(pickPool(inv, { whole: false, mood: null, only: new Set() }).length).toBe(pickPool(inv, { whole: false, mood: null }).length);
    expect(pickPool(inv, { whole: false, mood: null, only: null }).length).toBe(2);
  });
});

describe('dealCases', () => {
  const inv = buildInventory([1, 2, 3, 4, 5].map((id) => row(`G${id}`, { game: { id } })));
  const pool = pickPool(inv, { whole: false, mood: null });
  const deal = (p: typeof pool, opts: Parameters<typeof dealCases>[1], s: number) => dealCases(p, opts, seeded(s * 104729)).map((i) => i.appId);

  it('puts a different game in each case', () => {
    for (let s = 1; s < 30; s++) expect(new Set(deal(pool, { noRepeats: false, recent: [] }, s)).size).toBe(3);
  });

  it('leaves out recent picks with NO REPEATS, doubling up rather than bringing one back', () => {
    for (let s = 1; s < 30; s++) {
      expect(deal(pool, { noRepeats: true, recent: [1, 2] }, s).sort()).toEqual([3, 4, 5]);
      const two = deal(pool, { noRepeats: true, recent: [1, 2, 3] }, s);
      expect(two).toHaveLength(3);
      expect(new Set(two)).toEqual(new Set([4, 5]));
    }
  });

  it('still deals when every game was picked recently, but not the one on the table', () => {
    for (let s = 1; s < 30; s++) expect(deal(pool, { noRepeats: true, recent: [1, 2, 3, 4, 5], not: 3 }, s)).not.toContain(3);
  });

  it('allows repeats when the rule is off', () => {
    const seen = new Set<number>();
    for (let s = 1; s < 60; s++) deal(pool, { noRepeats: false, recent: [1, 2] }, s).forEach((id) => seen.add(id));
    expect(seen.size).toBe(5);
  });

  it('puts the only game in every case, and deals nothing from an empty pool', () => {
    expect(deal(pool.slice(0, 1), { noRepeats: true, recent: [], not: pool[0].appId }, 1)).toEqual(Array(3).fill(pool[0].appId));
    expect(dealCases([], { noRepeats: true, recent: [] })).toEqual([]);
  });
});

describe('labels', () => {
  it('rarity: critics first, then dust', () => {
    expect(rarityOf({ metacritic: 93, dust: 0 }).label).toBe('LEGENDARY');
    expect(rarityOf({ metacritic: 81, dust: 1 }).label).toBe('EPIC');
    expect(rarityOf({ metacritic: null, dust: 0.8 }).label).toBe('DUSTY');
    expect(rarityOf({ metacritic: 60, dust: 0.2 }).label).toBe('COMMON');
  });

  it('era is the decade, or null without a date', () => {
    expect(eraOf({ releaseDate: '2004-11-16' })).toBe('2000s');
    expect(eraOf({ releaseDate: null })).toBeNull();
    // Jan 1 stays in its own decade west of UTC (date-only parsing)
    expect(eraOf({ releaseDate: '2010-01-01' })).toBe('2010s');
  });

  it('a review line drops BBCode and stops at the first sentence', () => {
    expect(firstLine('[h1]WOW[/h1] This game is great. I cried twice.')).toBe('WOW This game is great.');
    expect(firstLine('x'.repeat(300), 20)).toHaveLength(20);
  });
});

describe('gamesToNextGrade', () => {
  it('counts the dustiest sealed games to open for the next band', () => {
    // 4 games, total dust 160, average 40 (D): getting to C (≤ 35) needs the total at 140 or less
    const inv = buildInventory([row('A', { dust_score: 60 }), row('B', { dust_score: 50 }), row('C', { dust_score: 30 }), row('D', { dust_score: 20 })]);
    expect(gamesToNextGrade(inv)).toEqual({ n: 1, grade: 'C' });
  });

  it('is null at an A', () => {
    expect(gamesToNextGrade(buildInventory([row('A', { dust_score: 5 })]))).toBeNull();
  });

  it('counts what 30 minutes really does: the game keeps 60% of its dust', () => {
    // 10 sealed games at 44 (average 44, D). Opening one for 30 min takes it to 26, so each
    // takes 18 off; reaching C (total ≤ 350) takes 5, not 3.
    const inv = buildInventory(Array.from({ length: 10 }, (_, i) => row(`G${i}`, { dust_score: 44, game: { id: i + 1 } })));
    expect(gamesToNextGrade(inv)).toEqual({ n: 5, grade: 'C' });
  });

  it('follows its own advice to the promised grade (same formula and grade as the store)', () => {
    const NOW = Date.UTC(2026, 11, 9);
    const g = (i: number, minutes: number) => {
      const game = { releaseDate: '2015-06-01', metacritic: null, priceCents: 1999, genres: ['Action'], playtimeMinutes: minutes };
      return row(`Game ${i}`, { playtime_minutes: minutes, dust_score: dustBonuses(game, NOW).score, game: { id: i, release_date: '2015-06-01', price_cents: 1999, genres: ['Action'] } });
    };
    const before = buildInventory(Array.from({ length: 10 }, (_, i) => g(i + 1, 0)));
    const next = gamesToNextGrade(before)!;
    const after = buildInventory(Array.from({ length: 10 }, (_, i) => g(i + 1, i < next.n ? 30 : 0)));
    expect(dustGrade(after).grade).toBe(next.grade);
    const short = buildInventory(Array.from({ length: 10 }, (_, i) => g(i + 1, i < next.n - 1 ? 30 : 0)));
    expect(dustGrade(short).grade).not.toBe(next.grade);
  });
});

describe('pick history', () => {
  beforeEach(() => localStorage.clear());

  it('keeps picks newest first, one entry per game, with its review', () => {
    recordPick('u1', 10, new Date('2026-12-01T00:00:00Z'));
    recordPick('u1', 20, new Date('2026-12-02T00:00:00Z'));
    recordPick('u1', 10, new Date('2026-12-03T00:00:00Z'));
    expect(readPicks('u1').map((p) => p.appId)).toEqual([10, 20]);
    saveReview('u1', 20, { line: 'Great.', score: 'Very Positive' });
    expect(readPicks('u1')[1].review?.score).toBe('Very Positive');
    expect(readPicks('u2')).toEqual([]);
  });
});

describe('sincePick', () => {
  it('says how long you played since the pick, or that it is still sealed', () => {
    expect(sincePick({ minutesAtPick: 30 }, 210)).toEqual({ played: true, minutes: 180, known: true });
    expect(sincePick({ minutesAtPick: 30 }, 30)).toEqual({ played: false, minutes: 0, known: true });
    expect(sincePick({}, 90)).toEqual({ played: true, minutes: 90, known: false });
  });
});
