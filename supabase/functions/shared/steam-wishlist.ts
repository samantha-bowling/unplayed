// A Steam wishlist, the way the store's WISHLISTS rack and COMING SOON wall show it.
//
// Two public, keyless Steam endpoints:
//   IWishlistService/GetWishlist  -> { response: { items: [{ appid, priority, date_added }] } }
//     A private (or empty) wishlist answers { response: {} }: there is no way to tell the two apart.
//   IStoreBrowseService/GetItems  -> name, type, release info, art and purchase options, 100 ids a call.
// Games only (type 0): software, soundtracks, videos and DLC wishlisted on Steam don't go on the rack.
// Prices are US, from the same "own package" rule as the library (shared/steam-capsules.ts), so a game
// sold cheaper inside a bundle shows the game's own price, not the bundle's.
//
// Pure functions only, so the store's tests can run them on saved Steam replies.
import { type UsPrice, usPrice } from "./steam-price.ts";

const ASSET_BASE = "https://shared.akamai.steamstatic.com/store_item_assets/";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type WishlistEntry = { appId: number; addedAt: number; priority: number };

export type WishItem = {
  app_id: number;
  name: string;
  /** When it went on the wishlist, unix seconds. */
  added_at: number;
  /** Steam's own wishlist order (0 = top). */
  priority: number;
  coming_soon: boolean;
  /** Unix seconds; for an unreleased game, Steam's planned date (it may only be good to the year). */
  release_at: number | null;
  /** How Steam itself words the date: "Dec 19, 2026", "Q2 2027", "2027", "To be announced", "Coming soon". */
  release_label: string;
  price: UsPrice;
  capsule: string | null;
  header: string | null;
};

/** The wishlist's entries, newest addition first. Anything malformed is skipped. */
export function parseWishlist(payload: unknown): WishlistEntry[] {
  const items = (payload as { response?: { items?: unknown } })?.response?.items;
  if (!Array.isArray(items)) return [];
  const out: WishlistEntry[] = [];
  const seen = new Set<number>();
  for (const it of items) {
    const appId = Number((it as { appid?: unknown })?.appid);
    if (!Number.isInteger(appId) || appId <= 0 || seen.has(appId)) continue;
    seen.add(appId);
    out.push({
      appId,
      addedAt: Number((it as { date_added?: unknown }).date_added) || 0,
      priority: Number((it as { priority?: unknown }).priority) || 0,
    });
  }
  return out.sort((a, b) => b.addedAt - a.addedAt || a.appId - b.appId);
}

const utc = (s: number) => new Date(s * 1000);

/** Released or not, the date, and the date in Steam's own words. */
export function releaseInfo(release: unknown): { comingSoon: boolean; at: number | null; label: string } {
  const r = (release ?? {}) as Record<string, unknown>;
  const comingSoon = r.is_coming_soon === true;
  const at = Number(r.steam_release_date) > 0 ? Number(r.steam_release_date) : null;
  const custom = typeof r.custom_release_date_message === "string" ? r.custom_release_date_message.trim() : "";
  if (!at) return { comingSoon, at: null, label: custom || (comingSoon ? "Coming soon" : "") };
  const d = utc(at);
  const y = d.getUTCFullYear();
  const full = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${y}`;
  if (!comingSoon) return { comingSoon, at, label: full };
  // an unreleased game's date is only as precise as the developer said it was
  switch (r.coming_soon_display) {
    case "date_year":
      return { comingSoon, at, label: String(y) };
    case "date_quarter":
      return { comingSoon, at, label: `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${y}` };
    case "date_month":
      return { comingSoon, at, label: `${MONTHS[d.getUTCMonth()]} ${y}` };
    case "text_tba":
    case "text_comingsoon":
      return { comingSoon, at: null, label: custom || "Coming soon" };
    default:
      return { comingSoon, at, label: custom || full };
  }
}

function asset(appId: number, assets: Record<string, unknown> | undefined, key: string): string | null {
  const file = typeof assets?.[key] === "string" ? (assets[key] as string) : "";
  if (!file) return null;
  const format = typeof assets?.asset_url_format === "string" && assets.asset_url_format.includes("${FILENAME}")
    ? (assets.asset_url_format as string)
    : `steam/apps/${appId}/\${FILENAME}`;
  return ASSET_BASE + format.replace("${FILENAME}", file);
}

/**
 * Joins the wishlist with GetItems' store_items. Games only (type 0, known to Steam), in wishlist order
 * (newest addition first). Ids Steam didn't answer for are left out.
 */
export function wishItems(entries: WishlistEntry[], storeItems: unknown[]): WishItem[] {
  const byId = new Map<number, Record<string, unknown>>();
  for (const s of storeItems) {
    const item = s as Record<string, unknown>;
    const id = Number(item?.id ?? item?.appid);
    if (Number.isInteger(id)) byId.set(id, item);
  }
  const out: WishItem[] = [];
  for (const e of entries) {
    const item = byId.get(e.appId);
    if (!item || item.success !== 1 || Number(item.type ?? 0) !== 0) continue;
    const rel = releaseInfo(item.release);
    const assets = item.assets as Record<string, unknown> | undefined;
    out.push({
      app_id: e.appId,
      name: typeof item.name === "string" && item.name ? item.name : `App ${e.appId}`,
      added_at: e.addedAt,
      priority: e.priority,
      coming_soon: rel.comingSoon,
      release_at: rel.at,
      release_label: rel.label,
      price: rel.comingSoon ? { status: "not_sold", initialCents: null, finalCents: null, discountPercent: 0 } : usPrice(item),
      capsule: asset(e.appId, assets, "library_capsule"),
      header: asset(e.appId, assets, "header"),
    });
  }
  return out;
}
