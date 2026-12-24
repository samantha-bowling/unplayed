// Steam user-review summaries: the rating Steam shows on a game's store page.
//
// Comes with the store data lookup (IStoreBrowseService/GetItems, data_request
// include_reviews), so no extra calls: `reviews.summary_filtered` on each item is the
// all-time summary Steam displays by default (review bombs it has flagged left out).
//   review_score  0-9: 9 Overwhelmingly Positive ... 1 Overwhelmingly Negative;
//                 0 = fewer than 10 reviews, no rating word ("6 user reviews").
//   percent_positive, review_count.
// There's no recent-reviews summary in this reply.
//
// No imports: the edge functions and the site (src/lib/steam-rating.ts) both use it.

export interface SteamReviewSummary {
  score: number; // 0-9
  percent: number; // 0-100
  count: number;
}

const clampInt = (v: unknown, lo: number, hi: number): number | null => {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(hi, Math.max(lo, Math.round(n)));
};

/** The summary from one GetItems store item, or null when the reply has none. */
export function reviewSummary(item: unknown): SteamReviewSummary | null {
  const s = (item as { reviews?: { summary_filtered?: Record<string, unknown> } } | null)?.reviews?.summary_filtered;
  if (!s || typeof s !== 'object') return null;
  const score = clampInt(s.review_score, 0, 9);
  const percent = clampInt(s.percent_positive, 0, 100);
  const count = clampInt(s.review_count, 0, 2_000_000_000);
  if (score === null || percent === null || count === null) return null;
  return { score, percent, count };
}

/** Steam's words for each review score (store pages use these exact labels). */
export const RATING_LABELS: Record<number, string> = {
  9: 'Overwhelmingly Positive',
  8: 'Very Positive',
  7: 'Positive',
  6: 'Mostly Positive',
  5: 'Mixed',
  4: 'Mostly Negative',
  3: 'Negative',
  2: 'Very Negative',
  1: 'Overwhelmingly Negative',
};

const GET_REVIEWS_URL = 'https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/';

/**
 * Where to ask for a game's positive reviews. Keyless. Valve retired store.steampowered.com/appreviews on
 * 2026-10-22; this is its replacement (partner.steamgames.com/doc/webapi/IUserReviewsService), which takes
 * numbers where the old one took words and silently ignores the words.
 *
 * Level 0: the newest in their language; 1: the most helpful ever in their language; 2: the most helpful
 * ever in English. No language means English.
 */
export function reviewsUrl(appId: number, level: number, language: string | null): string {
  const params = new URLSearchParams({
    appid: String(appId),
    review_type: '1', // positive
    purchase_type: '1', // bought anywhere
    num_per_page: '10',
    'languages[0]': level === 2 ? 'english' : (language ?? 'english'),
  });
  if (level === 0) {
    params.set('filter', '1'); // recent
  } else {
    params.set('filter', '0'); // helpful
    params.set('day_range', '0'); // no limit
  }
  return `${GET_REVIEWS_URL}?${params}`;
}

/** One review, with only what the site shows: no reviewer's id, no owned-games count. */
export interface PublicReview {
  review: string;
  timestamp_created: number;
  voted_up: boolean;
  language: string;
  author: { playtime_forever?: number; playtime_at_review?: number };
}

/** The site quotes a few sentences; Steam allows 8,000 characters. */
const REVIEW_MAX = 2000;

/** The reviews in a GetAppReviews reply, trimmed to what the site uses. */
export function publicReviews(raw: unknown): PublicReview[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r) => typeof r?.review === 'string')
    .map((r) => ({
      review: r.review.slice(0, REVIEW_MAX),
      timestamp_created: Number(r.timestamp_created) || 0,
      voted_up: r.voted_up === true,
      language: String(r.language ?? ''),
      author: { playtime_forever: r.author?.playtime_forever, playtime_at_review: r.author?.playtime_at_review },
    }));
}
