import { describe, expect, it } from 'vitest';
import { buildInventory } from '@/store/data/inventory';
import { hiddenGems } from '@/store/lib/picker';
import { row } from '@/test/library-rows';
import { byRating, isPlayersPick, ratingFromRow, ratingView, ratingWord } from './steam-rating';

describe('Steam rating stamp', () => {
  it('reads like Steam for rated games', () => {
    expect(ratingView({ score: 8, percent: 94, count: 48210 })).toMatchObject({
      tone: 'pos', big: '94%', word: 'VERY POSITIVE', count: '48,210 STEAM REVIEWS', short: 'VERY POSITIVE · 94%',
    });
    expect(ratingView({ score: 6, percent: 74, count: 4427 })?.tone).toBe('pos'); // Mostly Positive is still blue
    expect(ratingView({ score: 5, percent: 61, count: 2104 })).toMatchObject({ tone: 'mix', word: 'MIXED' });
    expect(ratingView({ score: 4, percent: 32, count: 31207 })).toMatchObject({ tone: 'neg', word: 'MOSTLY NEGATIVE' });
    expect(ratingView({ score: 1, percent: 8, count: 900 })).toMatchObject({ tone: 'neg', word: 'OVERWHELMINGLY NEGATIVE' });
  });

  it('says too few to rate under 10 reviews, and nothing with none', () => {
    expect(ratingView({ score: 0, percent: 100, count: 6 })).toMatchObject({ tone: 'few', big: '6', word: 'TOO FEW TO RATE', short: '6 STEAM REVIEWS' });
    expect(ratingView({ score: 0, percent: 100, count: 1 })?.count).toBe('1 STEAM REVIEW');
    expect(ratingView({ score: 0, percent: 0, count: 0 })).toBeNull();
    expect(ratingView(null)).toBeNull();
  });

  it('needs all three columns', () => {
    expect(ratingFromRow({ steam_review_score: 9, steam_review_percent: 98, steam_review_count: 393844 })).toEqual({ score: 9, percent: 98, count: 393844 });
    expect(ratingFromRow({ steam_review_score: null, steam_review_percent: null, steam_review_count: null })).toBeNull();
    expect(ratingFromRow({ steam_review_score: 9, steam_review_percent: null, steam_review_count: 5 })).toBeNull();
    expect(ratingFromRow(null)).toBeNull();
  });

  it('gives screen readers a sentence', () => {
    expect(ratingView({ score: 9, percent: 98, count: 393844 })?.label).toBe('Steam reviews: Overwhelmingly Positive, 98% positive of 393,844');
  });
});

describe("players' picks (Staff Picks, Hidden Gems)", () => {
  it('needs Very Positive or better, 90%+ and 1,000+ reviews', () => {
    expect(isPlayersPick({ score: 8, percent: 90, count: 1000 })).toBe(true);
    expect(isPlayersPick({ score: 9, percent: 98, count: 393844 })).toBe(true);
    expect(isPlayersPick({ score: 8, percent: 89, count: 50000 })).toBe(false);
    expect(isPlayersPick({ score: 8, percent: 99, count: 999 })).toBe(false);
    expect(isPlayersPick({ score: 6, percent: 92, count: 5000 })).toBe(false);
    expect(isPlayersPick(null)).toBe(false);
    expect(ratingWord({ score: 8, percent: 94, count: 2000 })).toBe('Very Positive');
    expect(ratingWord({ score: 0, percent: 100, count: 6 })).toBeNull();
  });

  it('ranks by percent, then by reviews, unrated last', () => {
    const items = [
      { t: 'a', steamRating: { score: 8, percent: 93, count: 5000 } },
      { t: 'b', steamRating: null },
      { t: 'c', steamRating: { score: 9, percent: 97, count: 2000 } },
      { t: 'd', steamRating: { score: 8, percent: 93, count: 90000 } },
    ];
    expect([...items].sort(byRating).map((i) => i.t)).toEqual(['c', 'd', 'a', 'b']);
  });

  it('Staff Picks go by the players, not the critics', () => {
    const inv = buildInventory([
      row('Critics Darling', { game: { metacritic_score: 96, steam_review_score: 7, steam_review_percent: 79, steam_review_count: 3000 } }),
      row('Players Favourite', { game: { metacritic_score: null, steam_review_score: 9, steam_review_percent: 97, steam_review_count: 40000 } }),
      row('Played Favourite', { playtime_minutes: 600, game: { steam_review_score: 9, steam_review_percent: 99, steam_review_count: 90000 } }),
    ]);
    expect(hiddenGems(inv, 1).map((i) => i.title)).toEqual(['Players Favourite']);
  });
});

describe("SAM's line", () => {
  it('quotes the crowd, not the critics', async () => {
    const { samLine } = await import('@/components/classic/today/TodayPanels');
    const inv = buildInventory([
      row('Crowd Pleaser', { game: { metacritic_score: 70, steam_review_score: 9, steam_review_percent: 96, steam_review_count: 48210 } }),
      row('Played Plenty', { playtime_minutes: 900 }),
    ]);
    const lines = new Set([0, 1, 2, 3, 4, 5].map((d) => samLine(inv, new Date(Date.UTC(2026, 11, 8 + d, 12)))));
    expect([...lines]).toContain('48,210 people rated Crowd Pleaser Overwhelmingly Positive. You own it. Still in the wrap.');
    expect([...lines].some((l) => l?.includes('scored'))).toBe(false);
  });
});
