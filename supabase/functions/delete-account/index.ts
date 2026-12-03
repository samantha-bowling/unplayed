
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

// Define CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Type for the request body
interface DeleteAccountRequest {
  feedback?: string;
  reason?: string;
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Get authorization header
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Authorization header is required' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Service-role client. Do NOT pass the user's Authorization header here: it
    // overrides the service-role key, so auth.admin.deleteUser ran as the user and
    // was rejected after the user's data had already been deleted.
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { persistSession: false, autoRefreshToken: false } }
    );

    // Identify the caller from their own token.
    const token = authHeader.replace(/^Bearer\s+/i, '');
    const {
      data: { user },
      error: userError,
    } = await supabaseAdmin.auth.getUser(token);

    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get request data for feedback
    const requestData: DeleteAccountRequest = await req.json().catch(() => ({}));

    // Fetch username before deletion
    const { data: userData } = await supabaseAdmin
      .from('users')
      .select('steam_name')
      .eq('id', user.id)
      .maybeSingle();

    const username = userData?.steam_name ?? null;

    // Store the deletion record with optional feedback. No email: the account is
    // being deleted, so its email should not outlive it.
    await supabaseAdmin.from('account_deletions').insert({
      user_id: user.id,
      username,
      feedback: requestData.feedback,
      reason: requestData.reason,
      metadata: {
        deleted_at: new Date().toISOString(),
      }
    });

    console.log(`Processing account deletion for user ${user.id}`);

    // Delete the user's data from every per-user table, then the profile row, then
    // the auth account last. Stop on the first error, so a failure never deletes the
    // account while the user's data is left behind; the user can simply retry.
    const userTables = [
      'user_games',
      'game_picks',
      'leaderboard_snapshots',
      'game_dust_breakdowns',
      'user_metrics',
      'user_genre_stats',
      'user_clean_score_breakdowns',
      'user_spending_metrics',
      'user_shelf_life',
      'user_price_refresh_logs',
      'steam_call_logs',
    ];

    for (const table of userTables) {
      const { error } = await supabaseAdmin.from(table).delete().eq('user_id', user.id);
      if (error) {
        console.error(`Error deleting from ${table}: ${error.message}`);
        return new Response(
          JSON.stringify({ error: 'Failed to delete account data. Nothing else was removed; please try again.' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    const { error: profileError } = await supabaseAdmin
      .from('users')
      .delete()
      .eq('id', user.id);

    if (profileError) {
      console.error(`Error deleting from users: ${profileError.message}`);
      return new Response(
        JSON.stringify({ error: 'Failed to delete account data. Please try again.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Finally, delete the auth user itself.
    const { error: deleteUserError } = await supabaseAdmin.auth.admin.deleteUser(user.id);

    if (deleteUserError) {
      console.error(`Failed to delete auth user ${user.id}: ${deleteUserError.message}`);
      return new Response(
        JSON.stringify({ error: 'Failed to delete account. Please try again.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Successfully deleted user ${user.id}`);

    // Return success response
    return new Response(
      JSON.stringify({ success: true, message: 'Account successfully deleted' }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error(`Error in delete-account function: ${error.message}`);
    return new Response(
      JSON.stringify({ error: 'Failed to delete account' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
