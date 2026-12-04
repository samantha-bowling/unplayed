// get-sales: which of the signed-in user's owned games are on sale on Steam right now.
//
// - Signed-in users only (requireUser); the public anon key gets 401.
// - Owned games only: not hidden, not removed from the Steam library.
// - Throttled: one Steam check per user per minute (a repeat call in that minute
//   gets cached prices only).
// - Prices are US (cc=us). game_prices is keyed by app_id only, so one region is cached.
// - Prices checked in the last 12 hours are reused from game_prices; the rest are
//   fetched from Steam (IStoreBrowseService/GetItems via shared/steam-capsules.ts,
//   100 app ids per call), which also caches them.
// - If the time or request budget runs out, returns what it has with complete=false.
//
// Response:
// { checked_at, currency: "USD", complete, sales: [{ app_id, discount_percent,
//   initial_price_cents, final_price_cents }] }  sorted by discount, biggest first.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { requireUser } from "../shared/auth.ts";
import { CAPSULE_BATCH, fetchLibraryCapsules, saveLibraryCapsules } from "../shared/steam-capsules.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const CACHE_HOURS = 12;
const MAX_STEAM_REQUESTS = 40;    // up to 4,000 uncached games per call
const STEAM_DELAY_MS = 300;       // stays well under Steam's ~200 requests / 5 min
const TIME_BUDGET_MS = 25_000;    // stop fetching and return partial results after this
const DB_PAGE = 1000;
const IN_CHUNK = 200;             // ids per .in() filter, keeps URLs short
const SALES_THROTTLE_MS = 60_000; // one Steam check per user per minute

type PriceRow = {
  app_id: number;
  currency: string | null;
  discount_percent: number | null;
  initial_price_cents: number | null;
  final_price_cents: number | null;
  last_checked: string;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const chunk = <T>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const caller = await requireUser(req, corsHeaders);
  if (!caller.ok) return caller.response;

  // Region: US only for now. Reject anything else explicitly rather than silently
  // returning US prices for a request that asked for another country.
  if (req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    const cc = typeof body?.cc === "string" ? body.cc.trim().toLowerCase() : "";
    if (cc && cc !== "us") {
      return json({ error: "Only cc=us is supported for now" }, 400);
    }
  }

  const started = Date.now();
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  try {
    // 1. The user's owned, non-hidden games (paged, stable order).
    const appIds: number[] = [];
    for (let page = 0; ; page++) {
      const { data, error } = await supabase
        .from("user_games")
        .select("game_id")
        .eq("user_id", caller.userId)
        .or("hidden.is.null,hidden.eq.false")
        .is("removed_at", null) // games no longer in the Steam library aren't "yours on sale"
        .order("id", { ascending: true })
        .range(page * DB_PAGE, page * DB_PAGE + DB_PAGE - 1);
      if (error) throw new Error(`user_games: ${error.message}`);
      for (const row of data ?? []) appIds.push(row.game_id as number);
      if ((data?.length ?? 0) < DB_PAGE) break;
    }

    const prices = new Map<number, PriceRow>();
    if (appIds.length === 0) {
      return json({ checked_at: new Date().toISOString(), currency: "USD", complete: true, sales: [] });
    }

    // 2. Reuse prices checked recently.
    const cutoff = new Date(Date.now() - CACHE_HOURS * 3600_000).toISOString();
    for (const ids of chunk(appIds, IN_CHUNK)) {
      const { data, error } = await supabase
        .from("game_prices")
        .select("app_id, currency, discount_percent, initial_price_cents, final_price_cents, last_checked")
        .in("app_id", ids)
        .gte("last_checked", cutoff);
      if (error) throw new Error(`game_prices: ${error.message}`);
      for (const row of data ?? []) prices.set(row.app_id, row as PriceRow);
    }

    // 3. Fetch the rest from Steam, within the time and request budget. Same lookup
    //    as enrichment (IStoreBrowseService/GetItems, US prices), which also saves
    //    the prices to game_prices and the list price to games.price_cents.
    // Apps checked recently that have no fresh price row are ones Steam doesn't
    // know (or never answered for): don't ask again on every call.
    const notPriced = appIds.filter((id) => !prices.has(id));
    const recentlyChecked = new Set<number>();
    for (const ids of chunk(notPriced, IN_CHUNK)) {
      const { data, error } = await supabase
        .from("games")
        .select("id")
        .in("id", ids)
        .gte("library_capsule_checked_at", cutoff);
      if (error) throw new Error(`games: ${error.message}`);
      for (const row of data ?? []) recentlyChecked.add(row.id as number);
    }
    const stale = notPriced.filter((id) => !recentlyChecked.has(id));
    let fetched = 0;
    let requests = 0;
    let complete = true;

    // Throttle: at most one Steam check per user per minute. Claimed atomically,
    // so parallel calls can't each spend the Steam budget. A repeat call inside the
    // minute returns cached prices only (complete=false if anything was missing).
    let mayFetch = true;
    if (stale.length > 0) {
      const throttleCutoff = new Date(Date.now() - SALES_THROTTLE_MS).toISOString();
      const claim = await supabase
        .from("users")
        .update({ last_sales_check_at: new Date().toISOString() })
        .eq("id", caller.userId)
        .or(`last_sales_check_at.is.null,last_sales_check_at.lt.${throttleCutoff}`)
        .select("id");
      if (claim.error) {
        console.error("[get-sales] throttle claim failed (allowing):", claim.error.message);
      } else if ((claim.data?.length ?? 0) === 0) {
        mayFetch = false;
        complete = false;
      }
    }

    for (const ids of mayFetch ? chunk(stale, CAPSULE_BATCH) : []) {
      if (requests >= MAX_STEAM_REQUESTS || Date.now() - started > TIME_BUDGET_MS) {
        complete = false;
        break;
      }
      if (requests > 0) await sleep(STEAM_DELAY_MS);
      requests++;

      const lookup = await fetchLibraryCapsules(ids);
      if (!lookup.ok) {
        console.error("[get-sales] Steam request failed:", lookup.error);
        complete = false;
        if (lookup.rateLimited) break; // rate limited: return partial
        continue;
      }

      // 4. Cache what was fetched. A caching failure doesn't fail the request.
      await saveLibraryCapsules(supabase, lookup.capsules);

      const now = new Date().toISOString();
      for (const [id, item] of lookup.capsules) {
        if (!item.known) continue; // unknown app: not a sale (its checked time is saved)
        fetched++;
        prices.set(id, {
          app_id: id,
          currency: item.price.status === "not_sold" ? null : "USD",
          discount_percent: item.price.discountPercent,
          initial_price_cents: item.price.initialCents,
          final_price_cents: item.price.finalCents,
          last_checked: now,
        });
      }
    }

    // 5. Sales: discounted games only, biggest discount first.
    const sales = [...prices.values()]
      .filter((p) => (p.discount_percent ?? 0) > 0 && p.currency === "USD" && p.final_price_cents != null)
      .map((p) => ({
        app_id: p.app_id,
        discount_percent: p.discount_percent ?? 0,
        initial_price_cents: p.initial_price_cents ?? 0,
        final_price_cents: p.final_price_cents ?? 0,
      }))
      .sort((a, b) => b.discount_percent - a.discount_percent || a.app_id - b.app_id);

    console.log(
      `[get-sales] user=${caller.userId} owned=${appIds.length} cached=${appIds.length - stale.length} ` +
        `fetched=${fetched} requests=${requests} complete=${complete} sales=${sales.length}`,
    );

    return json({ checked_at: new Date().toISOString(), currency: "USD", complete, sales });
  } catch (err) {
    console.error("[get-sales] failed:", (err as Error).message);
    return json({ error: "Could not load sales" }, 500);
  }
});
