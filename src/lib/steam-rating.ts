import { RATING_LABELS, type SteamReviewSummary } from '../../supabase/functions/shared/steam-reviews';

export type { SteamReviewSummary };

/** Positive (Mostly Positive and up), Mixed, negative, or under 10 reviews (no word). */
export type RatingTone = 'pos' | 'mix' | 'neg' | 'few';

export interface RatingView {
  tone: RatingTone;
  /** "94%", or the review count when there are too few to rate ("6"). */
  big: string;
  /** "VERY POSITIVE", or "TOO FEW TO RATE". */
  word: string;
  /** "48,210 STEAM REVIEWS" / "1 STEAM REVIEW". */
  count: string;
  /** One line for tight spots: "VERY POSITIVE · 94%" / "6 STEAM REVIEWS". */
  short: string;
  /** What a screen reader hears. */
  label: string;
}

export const TONE_COLOR: Record<RatingTone, string> = {
  pos: '#7FD0FF', // Steam's own blue for positive
  mix: '#FFD866',
  neg: '#FF6B6B',
  few: '#A8B2A8',
};

/** Columns on games -> a summary, or null when Steam gave none (or it hasn't been fetched yet). */
export function ratingFromRow(row: {
  steam_review_score: number | null;
  steam_review_percent: number | null;
  steam_review_count: number | null;
} | null | undefined): SteamReviewSummary | null {
  if (!row || row.steam_review_score == null || row.steam_review_percent == null || row.steam_review_count == null) return null;
  return { score: row.steam_review_score, percent: row.steam_review_percent, count: row.steam_review_count };
}

/** How the stamp reads. Null for no summary or no reviews at all: show nothing. */
export function ratingView(r: SteamReviewSummary | null | undefined): RatingView | null {
  if (!r || r.count <= 0) return null;
  const reviews = `${r.count.toLocaleString('en-US')} STEAM REVIEW${r.count === 1 ? '' : 'S'}`;
  const word = RATING_LABELS[r.score];
  if (!word) {
    return {
      tone: 'few',
      big: r.count.toLocaleString('en-US'),
      word: 'TOO FEW TO RATE',
      count: reviews,
      short: reviews,
      label: `Steam reviews: ${r.count} so far, too few for a rating`,
    };
  }
  const tone: RatingTone = r.score >= 6 ? 'pos' : r.score === 5 ? 'mix' : 'neg';
  const upper = word.toUpperCase();
  return {
    tone,
    big: `${r.percent}%`,
    word: upper,
    count: reviews,
    short: `${upper} · ${r.percent}%`,
    label: `Steam reviews: ${word}, ${r.percent}% positive of ${r.count.toLocaleString('en-US')}`,
  };
}
