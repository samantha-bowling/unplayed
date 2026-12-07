/** Every member's totals, from public.get_floor_totals() (counts only, no names). */
export interface FloorTotals {
  members: number;
  /** Games still in the wrap across every member (same counting rules as everyone's numbers). */
  sealed: number;
  /** What those are worth at today's prices, in cents. */
  valueCents: number;
}

/** $12,345 up to six figures, then $412K / $1.2M so it fits a phone. */
export function floorMoney(cents: number): string {
  const dollars = Math.round(cents / 100);
  if (dollars < 100_000) return `$${dollars.toLocaleString('en-US')}`;
  if (dollars < 1_000_000) return `$${Math.round(dollars / 1000)}K`;
  return `$${(dollars / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

/** The three figures on the front page, or null when there's nothing worth showing yet. */
export function floorLine(t: FloorTotals): Array<[value: string, label: string, color: string]> | null {
  if (!t || !(t.members > 0) || !(t.sealed > 0)) return null;
  return [
    [t.members.toLocaleString('en-US'), t.members === 1 ? 'MEMBER' : 'MEMBERS', 'text-unplayed-mint'],
    [t.sealed.toLocaleString('en-US'), 'STILL IN THE WRAP', 'text-unplayed-pink'],
    [floorMoney(t.valueCents), 'SITTING THERE', 'text-unplayed-amber'],
  ];
}
