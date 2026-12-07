import type { StoreItem } from '@/store/data/inventory';

/**
 * Pick history saved to the account (`game_picks`, written only by the `save_pick` database function:
 * your own games, playtime at the pick filled in by the database, newest 50 kept; runbook
 * docs/runbooks/pick-history-2026-12.md). Me's PICK HISTORY says whether you listened (board PhoneMe):
 * PLAYED = played since the pick (with how long) · STILL SEALED = not yet, picked under 3 days ago ·
 * IGNORED = 3+ days and still not played since.
 */

export interface PickRow {
  game_id: number;
  picked_at: string;
  minutes_at_pick: number | null;
}

export type PickVerdict = { kind: 'played'; minutes: number } | { kind: 'sealed' } | { kind: 'ignored' };

export const PICK_GRACE_DAYS = 3;
export const PICK_HISTORY_MAX = 50;

export function pickVerdict(row: PickRow, minutesNow: number, now: Date = new Date()): PickVerdict {
  const since = row.minutes_at_pick == null ? minutesNow : Math.max(0, minutesNow - row.minutes_at_pick);
  if (since >= 1) return { kind: 'played', minutes: since };
  const age = now.getTime() - Date.parse(row.picked_at);
  return age < PICK_GRACE_DAYS * 86_400_000 ? { kind: 'sealed' } : { kind: 'ignored' };
}

export interface PickLine {
  key: string;
  item: StoreItem;
  pickedAt: string;
  verdict: PickVerdict;
}

/** The saved picks as lines, newest first, skipping games that have left the library. */
export function pickLines(rows: PickRow[], items: StoreItem[], now: Date = new Date()): PickLine[] {
  const byApp = new Map(items.map((i) => [i.appId, i]));
  return [...rows]
    .sort((a, b) => b.picked_at.localeCompare(a.picked_at))
    .flatMap((r, k) => {
      const item = byApp.get(r.game_id);
      return item ? [{ key: `${r.game_id}-${r.picked_at}-${k}`, item, pickedAt: r.picked_at, verdict: pickVerdict(r, item.playtimeMinutes, now) }] : [];
    });
}

/** "You listened 4 times out of 9" (only picks old enough to judge: played, or ignored). */
export function listenRate(lines: PickLine[]): { listened: number; judged: number } {
  const judged = lines.filter((l) => l.verdict.kind !== 'sealed');
  return { listened: judged.filter((l) => l.verdict.kind === 'played').length, judged: judged.length };
}
