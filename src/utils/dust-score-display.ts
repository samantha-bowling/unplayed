/**
 * Dust score display helpers. The dust tiers live in components/dust/DustScoreBreakdown
 * (and store/lib/arcade's DUST_TIERS, which mirrors them).
 */

/**
 * Format large numbers with commas for display
 */
export const formatDustScore = (score: number): string => {
  return score.toLocaleString();
};
