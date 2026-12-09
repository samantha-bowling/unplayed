import type { StoreItem } from './inventory';

/** The member's Steam wishlist as the store shows it (get-wishlist's reply, reshaped). */
export interface WishPrice {
  status: 'free' | 'priced' | 'not_sold';
  initialCents: number | null;
  finalCents: number | null;
  discountPercent: number;
}

export interface Wish {
  appId: number;
  title: string;
  /** Unix seconds. */
  addedAt: number;
  comingSoon: boolean;
  /** Unix seconds; for a coming-soon game it may only be good to the quarter or the year. */
  releaseAt: number | null;
  /** Steam's own wording: "Dec 19, 2026", "Q2 2027", "2027", "To be announced". */
  releaseLabel: string;
  price: WishPrice;
  capsuleUrl: string | null;
  headerUrl: string | null;
  /** Steam's own ranking of the list, as the member sorted it (see topOfList). */
  priority: number;
}

export interface StoreWishlist {
  /** Out now, newest addition first. */
  out: Wish[];
  /** Not out yet, soonest first (undated last). */
  soon: Wish[];
  /** How many games were on the list (it may be cut short for very long lists). */
  total: number;
  /** True once a reply came back (even an empty one). False while loading, signed out, or not deployed. */
  available: boolean;
}

export const EMPTY_WISHLIST: StoreWishlist = { out: [], soon: [], total: 0, available: false };

export interface GetWishlistResponse {
  checked_at: string;
  currency: string;
  total: number;
  truncated: boolean;
  items: Array<{
    app_id: number;
    name: string;
    added_at: number;
    priority: number;
    coming_soon: boolean;
    release_at: number | null;
    release_label: string;
    price: WishPrice;
    capsule: string | null;
    header: string | null;
  }>;
}

/** An undated "coming soon" sorts after the dated ones; "To be announced" goes last of all. */
const soonOrder = (w: Wish) => w.releaseAt ?? (/announced/i.test(w.releaseLabel) ? 2e10 : 1e10);

export function toWishlist(res: GetWishlistResponse): StoreWishlist {
  if (!Array.isArray(res.items)) return EMPTY_WISHLIST;
  const all: Wish[] = res.items.map((i) => ({
    appId: i.app_id,
    title: i.name,
    addedAt: i.added_at,
    comingSoon: i.coming_soon,
    releaseAt: i.release_at,
    releaseLabel: i.release_label,
    price: i.price,
    capsuleUrl: i.capsule,
    headerUrl: i.header,
    priority: Number.isFinite(i.priority) ? i.priority : 0,
  }));
  return {
    out: all.filter((w) => !w.comingSoon).sort((a, b) => b.addedAt - a.addedAt),
    soon: all.filter((w) => w.comingSoon).sort((a, b) => soonOrder(a) - soonOrder(b) || b.addedAt - a.addedAt),
    total: res.total ?? all.length,
    available: true,
  };
}

/**
 * A gift list, the way the member ranked it on Steam: their top picks first, then everything they never
 * ranked, newest first. Steam numbers a ranked list from 1; an unranked game reads 0. (A list whose only
 * 0 sits among ranked games is numbered from 0, so that 0 is the top.)
 */
export function topOfList(wishes: Wish[]): Wish[] {
  const zeros = wishes.filter((w) => w.priority === 0).length;
  const zeroIsTop = zeros === 1 && wishes.some((w) => w.priority > 0);
  const rank = (w: Wish) => (w.priority > 0 || zeroIsTop ? w.priority : Infinity);
  return [...wishes].sort((a, b) => rank(a) - rank(b) || b.addedAt - a.addedAt || a.appId - b.appId);
}

const DAY = 86400;

/**
 * The shelf tag for a coming-soon game: "OUT IN 3 DAYS" inside a week (urgent), "OUT IN 40 DAYS" inside
 * 60 days, otherwise Steam's own wording ("Q2 2027", "2027", "Coming soon"). Only exact dates count down.
 */
export function releaseTag(w: Wish, now = Date.now() / 1000): { text: string; urgent: boolean } {
  const exact = w.releaseAt != null && /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(w.releaseLabel);
  if (exact) {
    const days = Math.ceil((w.releaseAt! - now) / DAY);
    if (days <= 0) return { text: 'OUT NOW', urgent: true };
    if (days === 1) return { text: 'OUT TOMORROW', urgent: true };
    if (days <= 60) return { text: `OUT IN ${days} DAYS`, urgent: days <= 7 };
  }
  return { text: w.releaseLabel.toUpperCase() === 'TO BE ANNOUNCED' ? 'TBA' : w.releaseLabel.toUpperCase(), urgent: false };
}

export const steamStoreUrl = (appId: number) => `https://store.steampowered.com/app/${appId}/`;
export const steamProfileUrl = (steamId: string) => `https://steamcommunity.com/profiles/${steamId}`;

/** Box art and labels reuse the shelf's: a wish dressed as a (not owned) StoreItem. */
export const wishAsItem = (w: Wish): StoreItem => ({
  key: `wish-${w.appId}`,
  appId: w.appId,
  title: w.title,
  genre: 'Wishlist',
  genres: [],
  tags: [],
  played: false,
  playtimeMinutes: 0,
  dust: 0,
  dustScore: null,
  hidden: false,
  extra: false,
  coverUrl: '',
  capsuleUrl: w.capsuleUrl,
  headerUrl: w.headerUrl,
  releaseDate: null,
  lastPlayed: null,
  acquiredAt: null,
  priceCents: w.price.initialCents,
  metacritic: null,
});

export const WISH_COLOR = 0x9b8cff;

const usd = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

/** What a wish costs today, in the words a shelf tag would use. */
export function wishPrice(w: Wish): string {
  if (w.comingSoon) return 'TBA';
  if (w.price.status === 'free') return 'Free';
  if (w.price.finalCents == null) return 'Not sold';
  return usd(w.price.finalCents);
}

