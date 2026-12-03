// get-sales: which of the signed-in user's owned games are on sale on Steam right now.
//
// - Signed-in users only (requireUser); the public anon key gets 401.
// - Owned, non-hidden games only.
// - Prices are US (cc=us). game_prices is keyed by app_id only, so one region is cached.
// - Prices checked in the last 12 hours are reused from game_prices; the rest are
//   fetched from Steam in batches of 100 app ids, then cached.
// - If the time or request budget runs out, returns what it has with complete=false.
//
// Response:
// { checked_at, currency: "USD", complete, sales: [{ app_id, discount_percent,
//   initial_price_cents, final_price_cents }] }  sorted by discount, biggest first.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { requireUser } from "../shared/auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const CACHE_HOURS = 12;
const STEAM_BATCH = 100;          // app ids per Steam request
const MAX_STEAM_REQUESTS = 40;    // up to 4,000 uncached games per call
const STEAM_DELAY_MS = 300;       // stays well under Steam's ~200 requests / 5 min
const TIME_BUDGET_MS = 25_000;    // stop fetching and return partial results after this
const DB_PAGE = 1000;
const IN_CHUNK = 200;             // ids per .in() filter, keeps URLs short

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

    // 3. Fetch the rest from Steam, within the time and request budget.
    const stale = appIds.filter((id) => !prices.has(id));
    const fetched: PriceRow[] = [];
    let requests = 0;
    let complete = true;

    for (const ids of chunk(stale, STEAM_BATCH)) {
      if (requests >= MAX_STEAM_REQUESTS || Date.now() - started > TIME_BUDGET_MS) {
        complete = false;
        break;
      }
      if (requests > 0) await sleep(STEAM_DELAY_MS);
      requests++;

      const url = `https://store.steampowered.com/api/appdetails?appids=${ids.join(",")}` +
        `&filters=price_overview&cc=us`;
      let payload: Record<string, any>;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
        if (res.status === 429) { complete = false; break; } // rate limited: return partial
        if (!res.ok) { complete = false; continue; }
        payload = await res.json();
      } catch (err) {
        console.error("[get-sales] Steam request failed:", (err as Error).message);
        complete = false;
        continue;
      }

      const now = new Date().toISOString();
      for (const id of ids) {
        const entry = payload?.[String(id)];
        if (!entry?.success) continue; // delisted or unknown: not cached, not a sale
        const po = entry.data && !Array.isArray(entry.data) ? entry.data.price_overview : undefined;
        // No price_overview = free or not currently sold: cache as a zero price, never a sale.
        const row: PriceRow = {
          app_id: id,
          currency: po?.currency ?? "USD",
          discount_percent: po ? Number(po.discount_percent) || 0 : 0,
          initial_price_cents: po ? Number(po.initial) || 0 : 0,
          final_price_cents: po ? Number(po.final) || 0 : 0,
          last_checked: now,
        };
        fetched.push(row);
        prices.set(id, row);
      }
    }

    // 4. Cache what was fetched. A caching failure doesn't fail the request.
    for (const rows of chunk(fetched, 500)) {
      const { error } = await supabase.from("game_prices").upsert(rows, { onConflict: "app_id" });
      if (error) {
        console.error("[get-sales] caching prices failed:", error.message);
        break;
      }
    }

    // 5. Sales: discounted games only, biggest discount first.
    const sales = [...prices.values()]
      .filter((p) => (p.discount_percent ?? 0) > 0 && (p.currency ?? "USD") === "USD")
      .map((p) => ({
        app_id: p.app_id,
        discount_percent: p.discount_percent ?? 0,
        initial_price_cents: p.initial_price_cents ?? 0,
        final_price_cents: p.final_price_cents ?? 0,
      }))
      .sort((a, b) => b.discount_percent - a.discount_percent || a.app_id - b.app_id);

    console.log(
      `[get-sales] user=${caller.userId} owned=${appIds.length} cached=${appIds.length - stale.length} ` +
        `fetched=${fetched.length} requests=${requests} complete=${complete} sales=${sales.length}`,
    );

    return json({ checked_at: new Date().toISOString(), currency: "USD", complete, sales });
  } catch (err) {
    console.error("[get-sales] failed:", (err as Error).message);
    return json({ error: "Could not load sales" }, 500);
  }
});
