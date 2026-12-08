import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import type { Inventory, StoreItem } from './inventory';
import { seeded } from '../lib/picker';

/**
 * Owned games on sale on Steam right now, for the bargain bin.
 * Source: the get-sales edge function (PR #9). US prices only for now.
 *
 * Response: { checked_at, currency, complete, sales: [{ app_id, discount_percent, initial_price_cents, final_price_cents }] }
 * `complete: false` means the function ran out of budget; results are valid and the next call continues
 * (prices are cached server-side for 12 hours), so we poll a few times until it's complete.
 */
export interface Sale {
  appId: number;
  discountPercent: number;
  initialCents: number;
  finalCents: number;
}

export interface SaleItem {
  item: StoreItem;
  sale: Sale;
}

export interface StoreSales {
  /** Owned, shelved games on sale, biggest discount first. */
  items: SaleItem[];
  byAppId: Map<number, Sale>;
  currency: string;
  /** False while the server is still working through the library. */
  complete: boolean;
  /** True when sales are known (fetched or demo). False if the function isn't deployed or failed. */
  available: boolean;
}

export interface GetSalesResponse {
  checked_at: string;
  currency: string;
  complete: boolean;
  sales: Array<{ app_id: number; discount_percent: number; initial_price_cents: number; final_price_cents: number }>;
}

const EMPTY: StoreSales = { items: [], byAppId: new Map(), currency: 'USD', complete: true, available: false };

/**
 * `fixture` (dev preview only) replaces the get-sales call with a saved response. `off`: someone else's
 * store (a visit), where the signed-in player's own sales don't belong: nothing is asked or shown.
 */
export function useStoreSales(inventory: Inventory, isDemo: boolean, fixture?: GetSalesResponse, off = false): StoreSales {
  const { user } = useAuth();
  const enabled = Boolean(user?.id) && !isDemo && !fixture && !off;

  const query = useQuery({
    queryKey: ['storeSales', user?.id],
    enabled,
    staleTime: 30 * 60 * 1000,
    retry: false, // 401/404 (not deployed) won't fix themselves; the bin just stays decorative
    refetchOnWindowFocus: false,
    refetchInterval: (q) => {
      const data = q.state.data as GetSalesResponse | undefined;
      // keep going while the server is still pricing the library (bounded by dataUpdateCount)
      return data && !data.complete && q.state.dataUpdateCount < 6 ? 15_000 : false;
    },
    queryFn: async (): Promise<GetSalesResponse> => {
      const { data, error } = await supabase.functions.invoke('get-sales');
      if (error) throw error;
      return data as GetSalesResponse;
    },
  });

  return useMemo(() => {
    if (off) return EMPTY;
    if (isDemo && !fixture) return demoSales(inventory);
    const res = fixture ?? query.data;
    if (!res || !Array.isArray(res.sales)) return EMPTY;
    return toSales(inventory, res.sales.map((s) => ({ appId: s.app_id, discountPercent: s.discount_percent, initialCents: s.initial_price_cents, finalCents: s.final_price_cents })), res.currency || 'USD', res.complete !== false);
  }, [inventory, isDemo, fixture, query.data, off]);
}

function toSales(inventory: Inventory, sales: Sale[], currency: string, complete: boolean): StoreSales {
  const byAppId = new Map(sales.filter((s) => s.discountPercent > 0).map((s) => [s.appId, s]));
  // counted games only: a soundtrack or demo on sale doesn't go in the bin
  const items = inventory.counted
    .filter((i) => byAppId.has(i.appId))
    .map((item) => ({ item, sale: byAppId.get(item.appId)! }))
    .sort((a, b) => b.sale.discountPercent - a.sale.discountPercent || a.item.title.localeCompare(b.item.title));
  return { items, byAppId, currency, complete, available: true };
}

/** Invented discounts for demo stock, so the preview shows a stocked bin. */
function demoSales(inventory: Inventory): StoreSales {
  const r = seeded(inventory.owned + 99);
  const steps = [10, 20, 25, 33, 40, 50, 60, 66, 75, 80, 85, 90];
  const sales: Sale[] = inventory.shelved
    .filter(() => r() < 0.09)
    .map((i) => {
      const initial = (Math.floor(r() * 5) + 1) * 1000 - 1;
      const pct = steps[Math.floor(r() * steps.length)];
      return { appId: i.appId, discountPercent: pct, initialCents: initial, finalCents: Math.round((initial * (100 - pct)) / 100) };
    });
  return toSales(inventory, sales, 'USD', true);
}

export const formatPrice = (cents: number, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
