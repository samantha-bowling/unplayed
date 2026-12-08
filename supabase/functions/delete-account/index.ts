
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { getErrorMessage } from "../shared/error-utils.ts";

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

    // Fallback to the sign-in profile's name, so a retried deletion (profile row
    // already gone) still records who it was.
    const username =
      userData?.steam_name ?? user.user_metadata?.full_name ?? user.user_metadata?.name ?? null;

    console.log(`Processing account deletion for user ${user.id}`);

    // Delete every per-user row in one database transaction (public.delete_user_data,
    // service-role only). Either all of the user's data is removed or none of it is,
    // so a failure can't leave a half-emptied account behind.
    const { error: dataError } = await supabaseAdmin.rpc('delete_user_data', { p_user_id: user.id });

    if (dataError) {
      console.error(`delete_user_data failed for ${user.id}: ${dataError.message}`);
      return new Response(
        JSON.stringify({ error: 'Failed to delete account. Nothing was removed; please try again.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Their link-preview pictures (cards/<id>.jpg and <id>-store.jpg, see src/lib/share-card.ts) aren't table rows, so
    // it goes separately. Best effort: no picture, or no bucket yet, is fine.
    const { error: cardError } = await supabaseAdmin.storage.from('cards').remove([`${user.id.toLowerCase()}.jpg`, `${user.id.toLowerCase()}-store.jpg`]);
    if (cardError) console.warn(`Card image not removed for ${user.id}: ${cardError.message}`);

    // Then close the sign-in account itself.
    const { error: deleteUserError } = await supabaseAdmin.auth.admin.deleteUser(user.id);

    if (deleteUserError) {
      console.error(`Failed to delete auth user ${user.id}: ${deleteUserError.message}`);
      return new Response(
        JSON.stringify({ error: 'Your data was deleted, but the account could not be closed. Please try again.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Record the completed deletion (with optional feedback) only after it succeeded,
    // so failed attempts and retries don't add duplicate rows. No email is stored.
    const record = {
      username,
      feedback: requestData.feedback,
      reason: requestData.reason,
      metadata: {
        deleted_at: new Date().toISOString(),
        deleted_user_id: user.id,
      }
    };
    let { error: recordError } = await supabaseAdmin
      .from('account_deletions')
      .insert({ ...record, user_id: user.id });

    // If account_deletions.user_id is a foreign key to the (now deleted) user, the
    // insert above fails. Keep the feedback anyway, with the id in metadata only.
    if (recordError) {
      console.error(`Recording deletion with user_id failed (${recordError.message}); retrying without it`);
      ({ error: recordError } = await supabaseAdmin
        .from('account_deletions')
        .insert({ ...record, user_id: null }));
    }

    if (recordError) {
      console.error(`Account ${user.id} deleted, but recording it failed: ${recordError.message}`);
    }

    console.log(`Successfully deleted user ${user.id}`);

    // Return success response
    return new Response(
      JSON.stringify({ success: true, message: 'Account successfully deleted' }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error(`Error in delete-account function: ${getErrorMessage(error)}`);
    return new Response(
      JSON.stringify({ error: 'Failed to delete account' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
