import type { StoreItem } from '@/store/data/inventory';

/**
 * The Damage (Classic v2, board V2Damage): what the library would cost at today's Steam prices
 * (games.price_cents, the current list price), never what was paid. Worked out from the games that
 * count (inventory.counted).
 */

export interface Receipt {
  games: number;
  priced: number;
  pricedCents: number;
  /** Free to play, delisted or region-locked: no price, counted as $0. */
  unpriced: number;
  avgCents: number;
  sealedCents: number;
  sealed: number;
  /** Library value per hour actually played, or null with no hours. */
  perHourCents: number | null;
  onSale: { count: number; offCents: number } | null;
}

export interface SaleLike {
  appId: number;
  initialCents: number;
  finalCents: number;
}

export function receipt(items: StoreItem[], sales?: Map<number, SaleLike> | null): Receipt {
  const priced = items.filter((i) => (i.priceCents ?? 0) > 0);
  const pricedCents = priced.reduce((s, i) => s + (i.priceCents ?? 0), 0);
  const sealedItems = items.filter((i) => !i.played);
  const minutes = items.reduce((s, i) => s + i.playtimeMinutes, 0);
  let onSale: Receipt['onSale'] = null;
  if (sales) {
    const hits = sealedItems.map((i) => sales.get(i.appId)).filter((s): s is SaleLike => !!s && s.initialCents > s.finalCents);
    onSale = { count: hits.length, offCents: hits.reduce((s, x) => s + (x.initialCents - x.finalCents), 0) };
  }
  return {
    games: items.length,
    priced: priced.length,
    pricedCents,
    unpriced: items.length - priced.length,
    avgCents: priced.length ? Math.round(pricedCents / priced.length) : 0,
    sealedCents: sealedItems.reduce((s, i) => s + (i.priceCents ?? 0), 0),
    sealed: sealedItems.length,
    perHourCents: minutes >= 60 ? Math.round(pricedCents / (minutes / 60)) : null,
    onSale,
  };
}

/** The priciest sealed games, at today's prices. */
export const priciestSealed = (items: StoreItem[], n = 5): StoreItem[] =>
  items
    .filter((i) => !i.played && (i.priceCents ?? 0) > 0)
    .sort((a, b) => (b.priceCents ?? 0) - (a.priceCents ?? 0) || a.title.localeCompare(b.title))
    .slice(0, n);

export const usd = (cents: number, whole = false) =>
  `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`;
