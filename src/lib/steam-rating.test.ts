import { describe, expect, it } from 'vitest';
import { ratingFromRow, ratingView } from './steam-rating';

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
