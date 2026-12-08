import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { parseMinimumRequirements, type MinRequirements } from "../shared/requirements.ts";

/**
 * A game's minimum system requirements, for the back of the box in the store.
 *
 * Reads games.min_requirements (enrichment fills it for new games). A game still null there is looked up
 * on Steam once (appdetails), saved, and returned, so the next player who picks it up gets it from the
 * database. Public (the demo store and wishlist boxes use it too): it only accepts numeric app ids, only
 * writes the min_requirements of a games row that already exists and is still null, and caches.
 *
 * Response: { requirements: { os?, cpu?, memory?, video?, storage?, text? } | null }
 * ({} = Steam lists none; null with an error = couldn't find out, try again later).
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const cache = new Map<string, { requirements: MinRequirements; at: number }>();
const DAY = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 2000;

const json = (body: unknown, status = 200, cacheFor = 0) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      ...(cacheFor ? { "Cache-Control": `public, max-age=${cacheFor}` } : {}),
    },
  });

const remember = (appId: string, requirements: MinRequirements) => {
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(appId, { requirements, at: Date.now() });
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    const appId = String(body?.appId ?? "").trim();
    if (!/^\d{1,10}$/.test(appId)) return json({ requirements: null, error: "Invalid request" }, 400);

    const hit = cache.get(appId);
    if (hit && Date.now() - hit.at < DAY) return json({ requirements: hit.requirements }, 200, 86400);

    const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
    const { data: row, error: readError } = await supabase.from("games").select("id, min_requirements").eq("id", Number(appId)).maybeSingle();
    if (readError) console.error("steam-requirements read failed", readError.message);
    if (row?.min_requirements) {
      remember(appId, row.min_requirements as MinRequirements);
      return json({ requirements: row.min_requirements }, 200, 86400);
    }

    const res = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appId}&cc=us&l=english`, {
      signal: AbortSignal.timeout(10_000),
    });
    // rate-limited or down: say so without caching or saving; the box asks again next time
    if (!res.ok) return json({ requirements: null, error: `steam ${res.status}` }, 200);
    const data = await res.json().catch(() => null);
    const entry = data?.[appId];
    if (!entry) return json({ requirements: null, error: "steam busy" }, 200);
    const requirements = entry.success ? parseMinimumRequirements(entry.data?.pc_requirements) : {};

    // save it for everyone, only onto a row that exists and hasn't got one yet
    if (row && !readError) {
      const { error: writeError } = await supabase
        .from("games")
        .update({ min_requirements: requirements })
        .eq("id", Number(appId))
        .is("min_requirements", null);
      if (writeError) console.error("steam-requirements save failed", writeError.message);
    }
    remember(appId, requirements);
    return json({ requirements }, 200, 86400);
  } catch (e) {
    console.error("steam-requirements failed", e);
    return json({ requirements: null, error: "failed" }, 200);
  }
});
