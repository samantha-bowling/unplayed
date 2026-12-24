import { describe, expect, it } from 'vitest';
import { publicReviews, RATING_LABELS, reviewSummary, reviewsUrl } from '../../supabase/functions/shared/steam-reviews';

// Shapes copied from real IStoreBrowseService/GetItems replies (include_reviews), 2026-12-07.
describe('Steam review summaries from GetItems', () => {
  it('reads the all-time summary Steam shows', () => {
    const portal2 = {
      id: 620, success: 1,
      reviews: {
        summary_filtered: { review_count: 393844, percent_positive: 98, review_score: 9, review_score_label: 'Overwhelmingly Positive' },
        summary_language_specific: { review_count: 175423, percent_positive: 98, review_score: 9, review_score_label: 'Overwhelmingly Positive' },
      },
    };
    expect(reviewSummary(portal2)).toEqual({ score: 9, percent: 98, count: 393844 });
  });

  it('keeps games with too few reviews for a rating word (score 0)', () => {
    const tiny = { id: 2000070, success: 1, reviews: { summary_filtered: { review_count: 6, percent_positive: 100, review_score: 0, review_score_label: '6 user reviews' } } };
    expect(reviewSummary(tiny)).toEqual({ score: 0, percent: 100, count: 6 });
    const none = { id: 2000050, success: 1, reviews: { summary_filtered: { review_count: 0, percent_positive: 0, review_score: 0, review_score_label: 'No user reviews' } } };
    expect(reviewSummary(none)).toEqual({ score: 0, percent: 0, count: 0 });
  });

  it('returns null when Steam sends no summary (unknown apps, odd replies)', () => {
    expect(reviewSummary({ id: 367540, success: 15 })).toBeNull();
    expect(reviewSummary({ id: 1, reviews: {} })).toBeNull();
    expect(reviewSummary({ id: 1, reviews: { summary_filtered: { review_score: 'x', percent_positive: 50, review_count: 3 } } })).toBeNull();
    expect(reviewSummary(null)).toBeNull();
  });

  it('keeps numbers inside what the database allows', () => {
    const odd = { reviews: { summary_filtered: { review_score: 12, percent_positive: 140, review_count: -4 } } };
    expect(reviewSummary(odd)).toEqual({ score: 9, percent: 100, count: 0 });
  });

  it("uses Steam's own words for every score", () => {
    expect(Object.keys(RATING_LABELS).map(Number).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(RATING_LABELS[6]).toBe('Mostly Positive');
  });
});

describe('Reviews passed on to the site', () => {
  it('keep the words and hours, not who wrote them', () => {
    const [r] = publicReviews([
      { review: 'x'.repeat(8000), timestamp_created: 1700000000, voted_up: true, language: 'english', author: { steamid: '1', num_games_owned: 9, playtime_forever: 120, playtime_at_review: 60 } },
    ]);
    expect(r).toEqual({ review: 'x'.repeat(2000), timestamp_created: 1700000000, voted_up: true, language: 'english', author: { playtime_forever: 120, playtime_at_review: 60 } });
  });

  it('are none when Steam sends none', () => {
    expect(publicReviews(undefined)).toEqual([]);
    expect(publicReviews([null, {}])).toEqual([]);
  });
});

describe('Asking Steam for reviews', () => {
  const ask = (level: number, language: string | null) => {
    const url = new URL(reviewsUrl(320, level, language));
    return { at: url.origin + url.pathname, ...Object.fromEntries(url.searchParams) };
  };

  it('uses the address that replaced store.steampowered.com/appreviews, with its number codes', () => {
    expect(ask(0, 'koreana')).toEqual({
      at: 'https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/',
      appid: '320', filter: '1', review_type: '1', purchase_type: '1', num_per_page: '10', 'languages[0]': 'koreana',
    });
  });

  it('widens to all time, then to English', () => {
    expect(ask(1, 'koreana')).toMatchObject({ filter: '0', day_range: '0', 'languages[0]': 'koreana' });
    expect(ask(2, 'koreana')).toMatchObject({ filter: '0', day_range: '0', 'languages[0]': 'english' });
    expect(ask(0, null)).toMatchObject({ 'languages[0]': 'english' });
  });
});
