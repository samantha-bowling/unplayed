// calculate-leaderboard-rankings: takes today's leaderboard snapshot.
//
// All the work happens in one database function, public.take_leaderboard_snapshot()
// (see docs/runbooks/review-fixes-2026-12.md): rescore changed dust, recalculate
// every opted-in user, snapshot, rank, rank changes, 30-day retention. That keeps it
// clear of the edge function's time limit and the per-user round trips that would
// have outgrown it as more players opt in. One run at a time (advisory lock).
//
// The nightly scheduled job calls the database function directly; this endpoint is
// kept for admins (and anything else that still calls it).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { requireAdmin } from "../shared/auth.ts";
import { getErrorMessage } from "../shared/error-utils.ts";

const supabase = createClient(
  Deno.env.get('SUPABASE_URL') || '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Admin-only: signed-in admins and the service role (scheduled jobs).
  const caller = await requireAdmin(req, corsHeaders);
  if (!caller.ok) return caller.response;

  try {
    const { data, error } = await supabase.rpc('take_leaderboard_snapshot');
    if (error) throw error;

    const result = (data ?? {}) as Record<string, unknown>;
    if (result.code === 'CALCULATION_IN_PROGRESS') {
      return json({
        success: false,
        error: 'Leaderboard calculation already in progress. Please try again later.',
        code: 'CALCULATION_IN_PROGRESS',
      }, 409);
    }

    console.log('[leaderboard] snapshot taken:', JSON.stringify(result));
    return json(result, 200);
  } catch (error) {
    console.error('[leaderboard] snapshot failed:', getErrorMessage(error));
    return json({ success: false, error: 'Leaderboard calculation failed' }, 500);
  }
});
