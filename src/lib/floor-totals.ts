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

export interface FloorFigure {
  /** the number to count up to */
  to: number;
  /** how any value on the way is written ($ amounts in cents) */
  format: (n: number) => string;
  label: string;
  color: string;
}

const count = (n: number) => Math.round(n).toLocaleString('en-US');

/** The three figures on the front page as numbers (so they can tick up), or null when there's nothing to show. */
export function floorFigures(t: FloorTotals): FloorFigure[] | null {
  if (!t || !(t.members > 0) || !(t.sealed > 0)) return null;
  return [
    { to: t.members, format: count, label: t.members === 1 ? 'MEMBER' : 'MEMBERS', color: 'text-unplayed-mint' },
    { to: t.sealed, format: count, label: 'STILL IN THE WRAP', color: 'text-unplayed-pink' },
    { to: t.valueCents, format: floorMoney, label: 'SITTING THERE', color: 'text-unplayed-amber' },
  ];
}

/** The three figures, written out, or null when there's nothing worth showing yet. */
export function floorLine(t: FloorTotals): Array<[value: string, label: string, color: string]> | null {
  const f = floorFigures(t);
  return f ? f.map((x) => [x.format(x.to), x.label, x.color]) : null;
}

/** Where a count-up is after `t` of `ms` (ease out, so it slows into the real number). */
export function tickAt(to: number, t: number, ms: number): number {
  if (t >= ms) return to;
  const k = Math.max(0, t) / ms;
  return to * (1 - Math.pow(1 - k, 3));
}
