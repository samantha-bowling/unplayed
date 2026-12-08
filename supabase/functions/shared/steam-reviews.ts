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
