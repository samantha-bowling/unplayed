import { describe, expect, it } from 'vitest';
import { buildInventory } from '@/store/data/inventory';
import { mixedLibrary, row } from '@/test/library-rows';
import { genreStats, nicheGenres, overviewStats, pizzaSlices, shelfLifeStats } from './library-stats';

const counted = (rows = mixedLibrary()) => buildInventory(rows).counted;

describe('library stats', () => {
  it('counts genres from the games that count only (no hidden, no extras)', () => {
    expect(genreStats(counted())).toEqual([
      { genre: 'Action', total: 2, played: 1, unplayed: 1 },
      { genre: 'RPG', total: 2, played: 1, unplayed: 1 },
    ]);
  });

  it('finds niche genres (2+ games) and slices the unplayed pizza', () => {
    const items = counted([
      row('A', { game: { genres: ['Indie', 'Puzzle'] } }),
      row('B', { game: { genres: ['Indie', 'Puzzle'] } }),
      row('C', { game: { genres: ['Indie'] } }),
      row('D', { game: { genres: ['Sports'] }, playtime_minutes: 120 }),
    ]);
    const stats = genreStats(items);
    expect(nicheGenres(stats).map((g) => g.genre)).toEqual(['Puzzle', 'Indie']);
    expect(pizzaSlices(stats, 1)).toEqual([
      { label: 'Indie', value: 3 },
      { label: 'Other', value: 2 },
    ]);
  });

  it('works out shelf life: average age, decades, aging sealed games, oldest first, no upcoming games', () => {
    const now = new Date(2026, 11, 6);
    const s = shelfLifeStats(
      counted([
        row('Old Sealed', { game: { release_date: '2004-11-16' } }),
        row('Old Played', { playtime_minutes: 120, game: { release_date: '2007-10-10' } }),
        row('New Sealed', { game: { release_date: '2026-03-01' } }),
        row('Coming Soon', { game: { release_date: '2027-05-01' } }),
        row('No Date', { game: { release_date: null } }),
      ]),
      now,
    );
    expect(s.avgAge).toBe(13.7);
    expect(s.vintage).toBe(2);
    expect(s.agingSealed).toBe(1);
    expect(s.ages.new).toBe(1);
    expect(s.ages.undated).toBe(1);
    expect(s.decades).toEqual([
      { decade: '2000s', total: 2, unplayed: 1 },
      { decade: '2020s', total: 1, unplayed: 1 },
    ]);
    expect(s.oldestSealed.map((o) => `${o.item.title} ${o.age}`)).toEqual(['Old Sealed 22', 'New Sealed 0']);
  });

  it('buckets playtime and lists most played and sealed gems', () => {
    const o = overviewStats(
      counted([
        row('Never', { playtime_minutes: 0, game: { metacritic_score: 91 } }),
        row('Peek', { playtime_minutes: 20 }),
        row('Casual', { playtime_minutes: 300 }),
        row('Caught', { playtime_minutes: 1200 }),
        row('Concerning', { playtime_minutes: 4800, game: { metacritic_score: 95 } }),
      ]),
    );
    expect(o.buckets).toEqual({ never: 1, peek: 1, casual: 1, caught: 1, concerning: 1 });
    expect(o.played).toBe(3);
    expect(o.playedPct).toBe(60);
    expect(o.hours).toBe(105);
    expect(o.mostPlayed.map((i) => i.title)).toEqual(['Concerning', 'Caught', 'Casual', 'Peek']);
    expect(o.gems.map((i) => i.title)).toEqual(['Never']);
  });
});
