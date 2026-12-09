import { topOfList, type StoreWishlist, type Wish } from '@/store/data/wishlist';

/**
 * A member's gift list on their page (board GiftList): their Steam wishlist, sorted and filtered for
 * someone choosing a present. TOP OF THEIR LIST follows their own ranking on Steam (coming-soon games
 * last, since they can't be priced); ON SALE is only what's discounted today, deepest first; CHEAPEST is
 * today's price, low to high. A price cap keeps games under it (coming soon and unpriced ones drop out).
 */
export type GiftSort = 'top' | 'sale' | 'cheap';

export const GIFT_SORTS: Array<{ key: GiftSort; label: string }> = [
  { key: 'top', label: 'Top of their list' },
  { key: 'sale', label: 'On sale' },
  { key: 'cheap', label: 'Cheapest' },
];

/** Price caps in cents (under $10, $20, $40); null = any price. */
export const GIFT_CAPS: Array<{ cents: number | null; label: string }> = [
  { cents: null, label: 'Any price' },
  { cents: 1000, label: 'Under $10' },
  { cents: 2000, label: 'Under $20' },
  { cents: 4000, label: 'Under $40' },
];

/** Today's price in cents, 0 for free, null when it can't be bought yet. */
export const todayCents = (w: Wish): number | null => (w.price.status === 'free' ? 0 : w.price.status === 'priced' ? w.price.finalCents : null);

export function giftRows(list: Pick<StoreWishlist, 'out' | 'soon'>, sort: GiftSort, cap: number | null): Wish[] {
  const priced = (w: Wish) => todayCents(w) !== null;
  const underCap = (w: Wish) => cap === null || (todayCents(w) !== null && todayCents(w)! < cap);
  let rows: Wish[];
  if (sort === 'sale') {
    rows = list.out.filter((w) => w.price.discountPercent > 0).sort((a, b) => b.price.discountPercent - a.price.discountPercent || a.appId - b.appId);
  } else if (sort === 'cheap') {
    rows = list.out.filter(priced).sort((a, b) => todayCents(a)! - todayCents(b)! || a.appId - b.appId);
  } else {
    rows = [...topOfList(list.out), ...(cap === null ? list.soon : [])];
  }
  return rows.filter(underCap);
}

/** "$9.99", "FREE", or Steam's release wording for a game that isn't out. */
export function giftPrice(w: Wish): string {
  const c = todayCents(w);
  if (w.comingSoon || c === null) return w.releaseLabel || 'Coming soon';
  return c === 0 ? 'FREE' : `$${(c / 100).toFixed(2)}`;
}
