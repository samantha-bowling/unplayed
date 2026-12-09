import { describe, expect, it } from 'vitest';
import { releaseTag, topOfList, toWishlist, type GetWishlistResponse, type Wish } from './wishlist';

const NOW = Date.UTC(2026, 11, 7) / 1000;
const DAY = 86400;
const wish = (over: Partial<Wish>): Wish => ({
  appId: 1,
  title: 'A game',
  addedAt: 0,
  comingSoon: true,
  releaseAt: null,
  releaseLabel: 'Coming soon',
  price: { status: 'not_sold', initialCents: null, finalCents: null, discountPercent: 0 },
  capsuleUrl: null,
  headerUrl: null,
  priority: 0,
  ...over,
});

describe('releaseTag', () => {
  it('counts down exact dates inside 60 days, urgent inside a week', () => {
    expect(releaseTag(wish({ releaseAt: NOW + 3 * DAY, releaseLabel: 'Dec 10, 2026' }), NOW)).toEqual({ text: 'OUT IN 3 DAYS', urgent: true });
    expect(releaseTag(wish({ releaseAt: NOW + 40 * DAY, releaseLabel: 'Jan 16, 2027' }), NOW)).toEqual({ text: 'OUT IN 40 DAYS', urgent: false });
    expect(releaseTag(wish({ releaseAt: NOW + DAY, releaseLabel: 'Dec 8, 2026' }), NOW).text).toBe('OUT TOMORROW');
  });
  it("uses Steam's wording otherwise, and never counts down a vague date", () => {
    expect(releaseTag(wish({ releaseAt: NOW + 90 * DAY, releaseLabel: 'Mar 7, 2027' }), NOW).text).toBe('MAR 7, 2027');
    expect(releaseTag(wish({ releaseAt: NOW + 20 * DAY, releaseLabel: 'Q1 2027' }), NOW).text).toBe('Q1 2027');
    expect(releaseTag(wish({ releaseLabel: 'To be announced' }), NOW).text).toBe('TBA');
  });
});

describe('toWishlist', () => {
  const item = (app_id: number, coming_soon: boolean, added_at: number, release_at: number | null, release_label: string) => ({
    app_id, name: `G${app_id}`, added_at, priority: 0, coming_soon, release_at, release_label,
    price: { status: 'priced' as const, initialCents: 999, finalCents: 999, discountPercent: 0 }, capsule: null, header: null,
  });
  const res: GetWishlistResponse = {
    checked_at: '', currency: 'USD', total: 6, truncated: false,
    items: [
      item(1, false, 100, 1, 'Jan 1, 1970'),
      item(2, false, 300, 1, 'Jan 1, 1970'),
      item(3, true, 50, null, 'To be announced'),
      item(4, true, 60, null, 'Coming soon'),
      item(5, true, 70, 2_000_000_000, '2033'),
      item(6, true, 80, 1_900_000_000, 'Q1 2030'),
    ],
  };
  it('splits out now (newest first) from coming soon (soonest first, undated last, TBA last of all)', () => {
    const w = toWishlist(res);
    expect(w.out.map((x) => x.appId)).toEqual([2, 1]);
    expect(w.soon.map((x) => x.appId)).toEqual([6, 5, 4, 3]);
    expect(w).toMatchObject({ total: 6, available: true });
  });
});

describe('topOfList', () => {
  const w = (appId: number, priority: number, addedAt = 0) => wish({ appId, priority, addedAt, comingSoon: false });
  it("puts the member's ranked games first, then the unranked ones newest first", () => {
    const list = [w(1, 0, 10), w(2, 2), w(3, 0, 30), w(4, 1)];
    expect(topOfList(list).map((x) => x.appId)).toEqual([4, 2, 3, 1]);
  });
  it('reads a lone 0 among ranked games as the top (a list numbered from 0)', () => {
    expect(topOfList([w(1, 2), w(2, 0), w(3, 1)]).map((x) => x.appId)).toEqual([2, 3, 1]);
  });
  it('falls back to newest first when nothing is ranked', () => {
    expect(topOfList([w(1, 0, 5), w(2, 0, 9)]).map((x) => x.appId)).toEqual([2, 1]);
  });
});
