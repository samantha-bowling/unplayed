import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

/**
 * A game's Steam trailers, for the store's TV (it plays them muted).
 *
 * Steam's store API doesn't send CORS headers, so the browser can't ask it directly; its video CDN
 * does, so only the list comes through here. Public (signed-out visitors see the TV too), so it only
 * asks Steam about games already in the games table (Steam limits appdetails by IP; an open lookup
 * would let a script spend the project's quota), only accepts numeric app ids, returns only the
 * trailer fields, gives Steam 10 s, and caches: a game's trailers rarely change.
 */

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface SteamMovie {
  id: number;
  name: string;
  thumbnail?: string;
  hls_h264?: string;
  highlight?: boolean;
}

interface Trailer {
  name: string;
  hls: string;
  thumbnail: string | null;
}

// per-instance cache: appid -> { trailers, at }
const cache = new Map<string, { trailers: Trailer[]; at: number }>();
const DAY = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 2000;
const STEAM_VIDEO = /^https:\/\/video\.(akamai|cloudflare|fastly)\.steamstatic\.com\//;

const json = (body: unknown, status = 200, cacheFor = 0) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      ...(cacheFor ? { 'Cache-Control': `public, max-age=${cacheFor}` } : {}),
    },
  });

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    const appId = String(body?.appId ?? '').trim();
    if (!/^\d{1,10}$/.test(appId)) return json({ trailers: [], error: 'Invalid request' }, 400);

    const hit = cache.get(appId);
    if (hit && Date.now() - hit.at < DAY) return json({ trailers: hit.trailers }, 200, 86400);

    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const { data: row, error: readError } = await supabase.from('games').select('id').eq('id', Number(appId)).maybeSingle();
    if (readError) {
      console.error('steam-trailers read failed', readError.message);
      return json({ trailers: [], error: 'failed' }, 200);
    }
    // not a game we keep (a made-up id, the demo store's invented stock): no trailers, don't ask Steam
    if (!row) return json({ trailers: [] }, 200, 3600);

    const res = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appId}&filters=movies`, {
      signal: AbortSignal.timeout(10_000),
    });
    // rate-limited or down: say so without caching, the TV just skips this game
    if (!res.ok) return json({ trailers: [], error: `steam ${res.status}` }, 200);
    const data = await res.json();
    const movies: SteamMovie[] = data?.[appId]?.success ? data[appId].data?.movies ?? [] : [];
    const trailers: Trailer[] = movies
      .filter((m) => typeof m.hls_h264 === 'string' && STEAM_VIDEO.test(m.hls_h264))
      // the highlighted trailer first (Steam's pick)
      .sort((a, b) => Number(!!b.highlight) - Number(!!a.highlight))
      .slice(0, 3)
      .map((m) => ({ name: String(m.name ?? '').slice(0, 120), hls: m.hls_h264!, thumbnail: m.thumbnail ?? null }));

    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    cache.set(appId, { trailers, at: Date.now() });
    return json({ trailers }, 200, 86400);
  } catch (e) {
    console.error('steam-trailers failed', e);
    return json({ trailers: [], error: 'failed' }, 200);
  }
});
