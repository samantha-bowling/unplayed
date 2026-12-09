// get-wishlist: the signed-in user's Steam wishlist, for the store's WISHLISTS rack and COMING SOON wall,
// or (body { for: <member id> }) someone else's, as their gift list.
//
// - Your own list: signed-in users only (requireUser); the public anon key gets 401.
// - Someone else's ({ for }): anyone, signed in or not, but only when that member's page is public and
//   their Gift list switch (users.store_show_wishlist) is on; otherwise an empty list, never an error that
//   says why. Their Steam id is looked up here and never sent back.
// - Reads users.steam_id, then Steam's public wishlist (IWishlistService/GetWishlist) and store data
//   (IStoreBrowseService/GetItems, 100 ids a call). Both are keyless. A private wishlist reads as empty.
// - Games only; anything already in the user's library is left out (Steam usually drops a game from the
//   wishlist on purchase, but not always right away).
// - Nothing is stored in the database. Replies are cached in this function instance for 3 hours per
//   Steam id, and the client keeps its own copy for a few hours too, so Steam sees very few calls.
// - Newest additions first. Very long wishlists are cut at MAX_GAMES newest; `total` says how many there were.
//
// Response:
// { checked_at, currency: "USD", total, truncated, items: WishItem[] }   (see shared/steam-wishlist.ts)
// { items: [], error } with status 502 when Steam didn't answer (the client keeps what it had).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { requireUser } from "../shared/auth.ts";
import { parseWishlist, type WishItem, wishItems } from "../shared/steam-wishlist.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const WISHLIST_URL = "https://api.steampowered.com/IWishlistService/GetWishlist/v1/";
const GET_ITEMS_URL = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/";
const BATCH = 100;
const MAX_GAMES = 400; // 4 GetItems calls at most
const CACHE_MS = 3 * 3600_000;
const IN_CHUNK = 200;

type Reply = { checked_at: string; currency: "USD"; total: number; truncated: boolean; items: WishItem[] };
const cache = new Map<string, { at: number; reply: Reply }>();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function steamJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Steam HTTP ${res.status}`);
  return await res.json();
}

async function storeItems(ids: number[]): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let i = 0; i < ids.length; i += BATCH) {
    if (i > 0) await sleep(300);
    const input = {
      ids: ids.slice(i, i + BATCH).map((appid) => ({ appid })),
      context: { language: "english", country_code: "US" },
      data_request: { include_assets: true, include_release: true, include_all_purchase_options: true },
    };
    const payload = await steamJson(`${GET_ITEMS_URL}?input_json=${encodeURIComponent(JSON.stringify(input))}`);
    const items = (payload as { response?: { store_items?: unknown } })?.response?.store_items;
    // Steam answers 200 with an empty response when it throttles: that's a failure, not "no games"
    if (!Array.isArray(items)) throw new Error("no store_items in reply");
    out.push(...items);
  }
  return out;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nothing = () => json({ checked_at: new Date().toISOString(), currency: "USD", total: 0, truncated: false, items: [] });

/** The member a gift list was asked for, or null for your own list. A bad id reads as "nobody". */
async function askedFor(req: Request): Promise<string | null | false> {
  if (req.method !== "POST") return null;
  try {
    const body = await req.json();
    const f = (body as { for?: unknown })?.for;
    if (f === undefined || f === null) return null;
    return typeof f === "string" && UUID.test(f) ? f.toLowerCase() : false;
  } catch {
    return null; // no body: your own list
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const forMember = await askedFor(req);
  if (forMember === false) return nothing();

  let userId: string;
  if (forMember) {
    userId = forMember;
  } else {
    const caller = await requireUser(req, corsHeaders);
    if (!caller.ok) return caller.response;
    userId = caller.userId;
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const { data: user, error } = await supabase
      .from("users")
      .select("steam_id, profile_visibility, store_show_wishlist")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw new Error(`users: ${error.message}`);
    // someone else's list: only theirs to share (public page, Gift list on)
    if (forMember && (user?.profile_visibility !== "public" || user?.store_show_wishlist !== true)) return nothing();
    const steamId = typeof user?.steam_id === "string" && /^\d{17}$/.test(user.steam_id) ? user.steam_id : null;
    if (!steamId) return nothing();

    const hit = cache.get(steamId);
    if (hit && Date.now() - hit.at < CACHE_MS) return json(hit.reply);

    const entries = parseWishlist(await steamJson(`${WISHLIST_URL}?steamid=${steamId}`));

    // already yours: not a wish any more
    const owned = new Set<number>();
    const ids = entries.map((e) => e.appId);
    for (let i = 0; i < ids.length; i += IN_CHUNK) {
      const { data, error: ugError } = await supabase
        .from("user_games")
        .select("game_id")
        .eq("user_id", userId)
        .is("removed_at", null)
        .in("game_id", ids.slice(i, i + IN_CHUNK));
      if (ugError) throw new Error(`user_games: ${ugError.message}`);
      for (const row of data ?? []) owned.add(row.game_id as number);
    }
    const wanted = entries.filter((e) => !owned.has(e.appId));
    const shown = wanted.slice(0, MAX_GAMES);
    const items = shown.length ? wishItems(shown, await storeItems(shown.map((e) => e.appId))) : [];

    const reply: Reply = {
      checked_at: new Date().toISOString(),
      currency: "USD",
      // games only: the software, soundtracks and DLC Steam dropped from what we looked up don't count
      total: wanted.length - (shown.length - items.length),
      truncated: wanted.length > shown.length,
      items,
    };
    cache.set(steamId, { at: Date.now(), reply });
    console.log(`[get-wishlist] ${forMember ? "gift list " : ""}${userId}: ${entries.length} wishlisted, ${owned.size} owned, ${items.length} games`);
    return json(reply);
  } catch (err) {
    console.error("[get-wishlist] failed:", (err as Error).message);
    return json({ items: [], error: "Couldn't reach Steam's wishlist right now" }, 502);
  }
});
