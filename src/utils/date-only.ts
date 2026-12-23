/**
 * Helpers for calendar dates such as release dates.
 *
 * A release date like '2020-03-05' is a calendar day, not an instant.
 * `new Date('2020-03-05')` parses it as midnight UTC, which shows as the
 * previous day anywhere west of UTC. These helpers parse such values as a
 * LOCAL date instead. Do not use them for real timestamps (picked_at,
 * last_calculated, ...).
 */

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
// ISO timestamps whose time is exactly midnight UTC, e.g. '2020-03-05T00:00:00Z'
// or '2020-03-05T00:00:00.000+00:00': treat them as the calendar date too.
const MIDNIGHT_UTC_RE = /^(\d{4})-(\d{2})-(\d{2})[T ]00:00(?::00(?:\.0+)?)?(?:Z|[+-]00(?::?00)?)$/;

/**
 * Parses a release-style date. 'YYYY-MM-DD' and midnight-UTC ISO strings
 * become a local date (new Date(y, m - 1, d)); any other value that Date
 * understands is parsed as-is. Returns null for empty or invalid input.
 */
export function parseDateOnly(value: string | null | undefined): Date | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const match = DATE_ONLY_RE.exec(trimmed) || MIDNIGHT_UTC_RE.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);
    // Reject rollovers like 2021-02-30
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
      return null;
    }
    return date;
  }

  const date = new Date(trimmed);
  return isNaN(date.getTime()) ? null : date;
}

/** The release year as Steam lists it (no time-zone shift for Jan 1 releases), or null with no date. */
export const releaseYear = (value: string | null | undefined): number | null => parseDateOnly(value)?.getFullYear() ?? null;

/**
 * Formats a release date for display, or 'Unknown' when missing or invalid.
 */
export function formatReleaseDate(
  value: string | null | undefined,
  options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' },
  locale: string | undefined = 'en-US'
): string {
  const date = parseDateOnly(value);
  if (!date) return 'Unknown';
  return date.toLocaleDateString(locale, options);
}

/**
 * True when the date falls after today (local calendar day).
 */
export function isFutureDate(date: Date, now: Date = new Date()): boolean {
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return date.getTime() >= endOfToday.getTime();
}
