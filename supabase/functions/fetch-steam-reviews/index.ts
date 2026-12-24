import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { publicReviews, RATING_LABELS, reviewsUrl } from '../shared/steam-reviews.ts';

/**
 * A few of a game's positive Steam reviews, for GIVE ME A REASON (src/lib/steam-reasons.ts).
 *
 * Works signed out, like steam-trailers and steam-requirements, and follows the same rules: only numeric
 * app ids of games already in the games table, 10 s for Steam to answer, and cached. Only what the site
 * shows comes back.
 */

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/** Steam's API language codes (partner.steamgames.com/doc/store/localization/languages). */
const STEAM_LANGUAGES = new Set([
  'arabic', 'bulgarian', 'schinese', 'tchinese', 'czech', 'danish', 'dutch', 'english', 'finnish', 'french',
  'german', 'greek', 'hungarian', 'indonesian', 'italian', 'japanese', 'koreana', 'norwegian', 'polish',
  'portuguese', 'brazilian', 'romanian', 'russian', 'spanish', 'latam', 'swedish', 'thai', 'turkish',
  'ukrainian', 'vietnamese',
]);

// per-instance cache: "appid:level:language" -> the reply we sent
const cache = new Map<string, { reply: unknown; at: number }>();
const KEEP_MS = 6 * 60 * 60 * 1000;
const MAX_ENTRIES = 500;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    const gameId = String(body?.gameId ?? '').trim();
    const fallbackLevel = Number(body?.fallbackLevel ?? 0);
    // The reader's language, as Steam's API code (english, schinese, brazilian, latam...). Optional:
    // without it Steam picks its own default. Only codes from Steam's list are accepted.
    const language = typeof body?.language === 'string' && STEAM_LANGUAGES.has(body.language) ? body.language : null;
    if (!/^\d{1,10}$/.test(gameId) || ![0, 1, 2].includes(fallbackLevel) || (body?.language != null && !language)) {
      return json({ success: false, error: 'Invalid request' }, 400);
    }

    // (level 2 is English whoever asks)
    const key = `${Number(gameId)}:${fallbackLevel}:${fallbackLevel === 2 ? 'english' : (language ?? '')}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < KEEP_MS) return json(hit.reply);

    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const { data: row, error: readError } = await supabase.from('games').select('id, steam_review_score').eq('id', Number(gameId)).maybeSingle();
    if (readError) throw new Error(`games: ${readError.message}`);
    // not a game we keep: don't ask Steam
    if (!row) return json({ success: false, error: 'No reviews for this game' });

    const response = await fetch(reviewsUrl(Number(gameId), fallbackLevel, language), { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`Steam HTTP ${response.status}`);
    const data = await response.json();
    // a game with no reviews comes back as an empty `response`, so only a missing one is a bad reply
    if (!data?.response) throw new Error('Steam sent no reviews reply');

    const reviews = publicReviews(data.response.reviews);
    const reply =
      !reviews.length && fallbackLevel < 2
        ? { success: false, needsFallback: true, nextFallbackLevel: fallbackLevel + 1, message: 'No reviews found with current filters' }
        : {
            success: true,
            data: {
              reviews,
              // Steam leaves the rating out when only positive reviews are asked for, so it's the one we keep
              query_summary: { review_score_desc: RATING_LABELS[row.steam_review_score ?? 0] ?? null },
              fallbackLevel,
              // which language these are in (level 2 is always English)
              language: fallbackLevel === 2 ? 'english' : language,
            },
          };
    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    cache.set(key, { reply, at: Date.now() });
    return json(reply);
  } catch (error) {
    // busy or down: said without caching, so the next ask tries again
    console.error('fetch-steam-reviews failed:', error);
    return json({ success: false, error: 'Could not load reviews from Steam' }, 502);
  }
});
