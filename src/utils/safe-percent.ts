/**
 * part / whole as a percentage, clamped to [0, 100]. Returns 0 when whole is
 * not positive or either value isn't a finite number, so the UI never shows
 * NaN, Infinity or more than 100%.
 */
export function safePercent(part: number, whole: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return 0;
  const pct = (part / whole) * 100;
  return Math.min(100, Math.max(0, pct));
}
