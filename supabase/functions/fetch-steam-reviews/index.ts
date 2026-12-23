import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { publicReviews } from '../shared/steam-reviews.ts';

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

/** Level 0: recent positive in their language; 1: any positive in their language; 2: any positive in English. */
function query(level: number, language: string | null): string {
  const lang = language ? `&language=${language}` : '';
  if (level === 0) return `&filter=recent&review_type=positive&num_per_page=10&purchase_type=all${lang}`;
  if (level === 1) return `&review_type=positive&purchase_type=all&num_per_page=10${lang}`;
  return '&review_type=positive&language=english&purchase_type=all&num_per_page=10';
}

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
    const { data: row, error: readError } = await supabase.from('games').select('id').eq('id', Number(gameId)).maybeSingle();
    if (readError) throw new Error(`games: ${readError.message}`);
    // not a game we keep: don't ask Steam
    if (!row) return json({ success: false, error: 'No reviews for this game' });

    const response = await fetch(`https://store.steampowered.com/appreviews/${gameId}?json=1${query(fallbackLevel, language)}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Steam HTTP ${response.status}`);
    const data = await response.json();
    if (data?.success !== 1) throw new Error('Steam sent no reviews reply');

    const reviews = publicReviews(data.reviews);
    const reply =
      !reviews.length && fallbackLevel < 2
        ? { success: false, needsFallback: true, nextFallbackLevel: fallbackLevel + 1, message: 'No reviews found with current filters' }
        : {
            success: true,
            data: {
              reviews,
              query_summary: { review_score_desc: data.query_summary?.review_score_desc ?? null },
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
