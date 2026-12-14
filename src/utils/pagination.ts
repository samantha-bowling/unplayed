/**
 * Returns up to `maxButtons` consecutive page numbers centered on the current
 * page, clamped to 1..totalPages. Returns [] when there are no pages.
 */
export function getPageWindow(currentPage: number, totalPages: number, maxButtons = 5): number[] {
  if (totalPages <= 0) return [];
  const count = Math.min(maxButtons, totalPages);
  const current = Math.min(Math.max(1, currentPage), totalPages);
  let start = current - Math.floor(count / 2);
  start = Math.max(1, Math.min(start, totalPages - count + 1));
  return Array.from({ length: count }, (_, i) => start + i);
}
