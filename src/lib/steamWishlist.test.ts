import { describe, expect, it } from 'vitest';
import { parseWishlist, releaseInfo, wishItems } from '../../supabase/functions/shared/steam-wishlist';
// Real IWishlistService/GetWishlist + IStoreBrowseService/GetItems replies (2026-12-07), trimmed to a few games
import fixture from './fixtures/steam-wishlist.json';

describe('parseWishlist', () => {
  it('reads the entries newest addition first', () => {
    const e = parseWishlist(fixture.wishlist);
    expect(e[0].appId).toBe(4114100); // Inkblood, added Oct 18, 2026
    expect(e.at(-1)!.appId).toBe(999999999);
    expect(e.map((x) => x.addedAt)).toEqual([...e.map((x) => x.addedAt)].sort((a, b) => b - a));
  });
  it('a private (or empty) wishlist is just empty', () => {
    expect(parseWishlist({ response: {} })).toEqual([]);
    expect(parseWishlist(null)).toEqual([]);
  });
});

describe('releaseInfo', () => {
  it("words an unreleased game's date as precisely as the developer did", () => {
    expect(releaseInfo({ steam_release_date: 1830240000, is_coming_soon: true, coming_soon_display: 'date_year' }).label).toBe('2027');
    expect(releaseInfo({ steam_release_date: 1814338800, is_coming_soon: true, coming_soon_display: 'date_quarter' }).label).toBe('Q2 2027');
    const tba = releaseInfo({ is_coming_soon: true, custom_release_date_message: 'To be announced', coming_soon_display: 'text_tba' });
    expect(tba).toEqual({ comingSoon: true, at: null, label: 'To be announced' });
  });
  it('a released game gets its full date', () => {
    expect(releaseInfo({ steam_release_date: 1359655200 })).toEqual({ comingSoon: false, at: 1359655200, label: 'Jan 31, 2013' });
  });
});

describe('wishItems', () => {
  const items = wishItems(parseWishlist(fixture.wishlist), fixture.store_items);
  const byId = new Map(items.map((i) => [i.app_id, i]));
  it('keeps games only, drops what Steam does not know', () => {
    expect(byId.has(431730)).toBe(false); // Aseprite is software
    expect(byId.has(999999999)).toBe(false);
    expect(items).toHaveLength(8);
  });
  it("prices the game's own package, not a cheaper bundle", () => {
    const takara = byId.get(1932210)!;
    expect(takara.price).toMatchObject({ status: 'priced', finalCents: 374, discountPercent: 75 });
    expect(byId.get(4206270)!.price).toMatchObject({ finalCents: 699, discountPercent: 0 }); // Wireworks alone, not the bundle at -25%
  });
  it('coming soon games carry no price and a label', () => {
    const farsight = byId.get(3080520)!;
    expect(farsight).toMatchObject({ coming_soon: true, release_at: null, release_label: 'To be announced' });
    expect(farsight.price.status).toBe('not_sold');
  });
  it('builds art urls from the asset format', () => {
    expect(byId.get(219890)!.capsule).toBe('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/219890/portrait.png?t=1525832559');
  });
});
