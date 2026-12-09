import { describe, expect, it } from 'vitest';
import type { Wish } from '@/store/data/wishlist';
import { giftPrice, giftRows } from './gift-list';

const w = (appId: number, over: Partial<Wish> = {}): Wish => ({
  appId,
  title: `G${appId}`,
  addedAt: appId,
  comingSoon: false,
  releaseAt: null,
  releaseLabel: 'Mar 4, 2025',
  price: { status: 'priced', initialCents: 1999, finalCents: 1999, discountPercent: 0 },
  capsuleUrl: null,
  headerUrl: null,
  priority: 0,
  ...over,
});
const sale = (appId: number, pct: number, cents: number) => w(appId, { price: { status: 'priced', initialCents: 2999, finalCents: cents, discountPercent: pct } });
const soon = w(9, { comingSoon: true, releaseLabel: 'Q1 2027', price: { status: 'not_sold', initialCents: null, finalCents: null, discountPercent: 0 } });
const free = w(8, { price: { status: 'free', initialCents: null, finalCents: null, discountPercent: 0 } });

describe('giftRows', () => {
  const list = { out: [w(1, { priority: 2 }), sale(2, 40, 1799), w(3, { priority: 1, price: { status: 'priced', initialCents: 999, finalCents: 999, discountPercent: 0 } }), sale(4, 75, 749), free], soon: [soon] };
  it('top of their list: their ranking, then the rest newest first, then coming soon', () => {
    expect(giftRows(list, 'top', null).map((x) => x.appId)).toEqual([3, 1, 8, 4, 2, 9]);
  });
  it('on sale: only discounted games, deepest first', () => {
    expect(giftRows(list, 'sale', null).map((x) => x.appId)).toEqual([4, 2]);
  });
  it('cheapest: free first, coming soon left out', () => {
    expect(giftRows(list, 'cheap', null).map((x) => x.appId)).toEqual([8, 4, 3, 2, 1]);
  });
  it('a price cap keeps what is under it today, and drops games that cannot be priced', () => {
    expect(giftRows(list, 'top', 1000).map((x) => x.appId)).toEqual([3, 8, 4]);
    expect(giftRows(list, 'sale', 1000).map((x) => x.appId)).toEqual([4]);
  });
});

describe('giftPrice', () => {
  it("says today's price, FREE, or when it comes out", () => {
    expect(giftPrice(sale(1, 40, 1799))).toBe('$17.99');
    expect(giftPrice(free)).toBe('FREE');
    expect(giftPrice(soon)).toBe('Q1 2027');
  });
});
