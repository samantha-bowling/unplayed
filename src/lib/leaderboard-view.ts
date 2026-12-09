/**
 * Small, testable pieces of the Classic v2 Leaderboard (board V2Leaderboard): which board, the
 * SINCE YESTERDAY cell, the snapshot time in the reader's own clock, and the visibility choices.
 */

export type Board = 'dust' | 'clean';
export type Visibility = 'public' | 'anonymous' | 'off';

export const BOARDS: Array<{ id: Board; label: string }> = [
  { id: 'dust', label: 'DUST DYNASTY' },
  { id: 'clean', label: 'CLEAN SWEEP' },
];

/** `?board=clean` picks Clean Sweep; anything else is the Dust Dynasty. */
export const boardFrom = (param: string | null): Board => (param === 'clean' ? 'clean' : 'dust');

export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 25;

export type Move = { text: string; tone: 'up' | 'down' | 'same' | 'new' };

/**
 * The SINCE YESTERDAY cell: places moved since the snapshot before (positive = up).
 * `null` with no previous rank means the player wasn't on yesterday's board.
 */
export function moveCell(move: number | null, previous: number | null): Move {
  if (move == null) return previous == null ? { text: 'NEW', tone: 'new' } : { text: '—', tone: 'same' };
  if (move > 0) return { text: `▲ ${move}`, tone: 'up' };
  if (move < 0) return { text: `▼ ${-move}`, tone: 'down' };
  return { text: '—', tone: 'same' };
}

/**
 * When the daily snapshot lands in the reader's own clock. The job runs at midnight UTC, which is
 * 4 PM in Pacific winter and 5 PM in summer, so this is worked out rather than written down.
 */
export function snapshotTime(now: Date = new Date(), timeZone?: string): string {
  const midnight = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const fmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone });
  const parts = fmt.formatToParts(midnight);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const minute = get('minute');
  const clock = `${get('hour')}${minute && minute !== '00' ? `:${minute}` : ''} ${get('dayPeriod')}`.trim();
  return `${clock} ${get('timeZoneName')}`.trim().toUpperCase();
}

/** "2026-12-06" → "DEC 6". */
export function snapshotDay(date: string | null | undefined): string | null {
  if (!date) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return null;
  const month = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][Number(m[2]) - 1];
  return month ? `${month} ${Number(m[3])}` : null;
}

export const VISIBILITY: Array<{ id: Visibility; label: string; line: string }> = [
  { id: 'public', label: 'ON THE BOARD', line: 'Your Steam name on the board.' },
  { id: 'anonymous', label: 'ANONYMOUS', line: 'You show as ANONYMOUS (??? on the arcade cabinet). Your public page shows your dust and clean tiers, not the exact scores.' },
  { id: 'off', label: 'OFF THE BOARD', line: "You can look; you're not on it." },
];

/** The name a row shows. Anonymous players stay anonymous, even to themselves, so you see what others see. */
export function playerName(row: { username: string | null; is_anonymous: boolean | null }): string {
  if (row.is_anonymous || !row.username) return 'ANONYMOUS';
  return row.username.toUpperCase();
}
