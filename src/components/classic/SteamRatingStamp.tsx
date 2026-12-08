import { useSteamRating } from '@/hooks/use-steam-rating';
import { TONE_COLOR, ratingView, type SteamReviewSummary } from '@/lib/steam-rating';

/**
 * The rating that came with the library row when there is one (null = Steam has none),
 * else one cached lookup per game (the front page's floor shelf, old fixtures).
 */
function useRating(appId: number, rating: SteamReviewSummary | null | undefined) {
  const fetched = useSteamRating(rating === undefined ? appId : null);
  return rating === undefined ? fetched : rating;
}

/**
 * Steam's all-time rating as a tilted rubber stamp (board PickRating, option B):
 * "94% · VERY POSITIVE · 48,210 STEAM REVIEWS". Blue for Mostly Positive and up, amber
 * for Mixed, red for negative, grey when there are too few reviews for a word. Nothing
 * at all when Steam has no summary for the game.
 */
export function SteamRatingStamp({ appId, rating }: { appId: number; rating?: SteamReviewSummary | null }) {
  const view = ratingView(useRating(appId, rating));
  if (!view) return null;
  const color = TONE_COLOR[view.tone];
  return (
    <div
      role="img"
      aria-label={view.label}
      className="flex -rotate-[1.5deg] items-center gap-2.5 self-start border-[3px] bg-[#0B0C0B] px-2.5 py-2 shadow-[4px_4px_0_#000] md:gap-3.5 md:pl-3 md:pr-3.5"
      style={{ borderColor: color, color }}
    >
      <b className="font-vt text-[36px] font-normal leading-[0.85] md:text-[46px]">{view.big}</b>
      <span className="flex flex-col gap-1">
        <i className="font-pixel text-[8px] not-italic leading-[1.3] md:text-[10px]">{view.word}</i>
        <small className="whitespace-nowrap text-[10px] font-bold text-[#A8B2A8] md:text-[11px]">{view.count}</small>
      </span>
    </div>
  );
}

/** The same rating as one short line, for strips and drawers: "VERY POSITIVE · 94%". */
export function SteamRatingLine({ appId, rating, className = '' }: { appId: number; rating?: SteamReviewSummary | null; className?: string }) {
  const view = ratingView(useRating(appId, rating));
  if (!view) return null;
  return (
    <span className={`font-bold ${className}`} style={{ color: TONE_COLOR[view.tone] }} title={view.label}>
      {view.short}
    </span>
  );
}
