// US prices from IStoreBrowseService/GetItems purchase options (see steam-capsules.ts for the rules:
// the game's own single-game package, never a cheaper bundle). Pure, so the wishlist can share it and
// the store's tests can run it.
export type UsPrice = {
  status: "free" | "priced" | "not_sold";
  initialCents: number | null; // list price
  finalCents: number | null; // today's price
  discountPercent: number;
};

const cents = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};

function ownPackage(item: any): any | null {
  const options: any[] = Array.isArray(item?.purchase_options) ? item.purchase_options : [];
  // A package (not a bundle) for this game alone. Steam omits included_game_count
  // on some single-game packages, so a missing count counts as one.
  const isOwnPackage = (o: any) =>
    o && o.packageid != null && o.bundleid == null && Number(o.included_game_count ?? 1) === 1;
  const first = options.find(isOwnPackage);
  if (first) return first;
  return isOwnPackage(item?.best_purchase_option) ? item.best_purchase_option : null;
}

export function usPrice(item: any): UsPrice {
  if (item?.is_free === true) return { status: "free", initialCents: 0, finalCents: 0, discountPercent: 0 };
  const option = ownPackage(item);
  const final = cents(option?.final_price_in_cents);
  if (option && final != null) {
    const original = cents(option.original_price_in_cents);
    return {
      status: "priced",
      initialCents: original ?? final,
      finalCents: final,
      discountPercent: Math.max(0, Math.min(100, Number(option.discount_pct) || 0)),
    };
  }
  return { status: "not_sold", initialCents: null, finalCents: null, discountPercent: 0 };
}

