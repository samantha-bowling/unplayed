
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

    console.log('Processing an account deletion');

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

    // The admin log keeps the SteamID from when they linked Steam, and delete_user_data doesn't cover it.
    // Not best effort: the Privacy Policy says it goes. It runs before the account closes, so a retry works.
    const { error: logError } = await supabaseAdmin
      .from('admin_audit_logs')
      .delete()
      .or(`user_id.eq.${user.id},target_user_id.eq.${user.id},metadata->>checked_user_id.eq.${user.id}`);
    if (logError) {
      console.error(`Clearing the admin log failed: ${logError.message}`);
      return new Response(
        JSON.stringify({ error: 'Your data was deleted, but the account could not be closed. Please try again.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Then close the sign-in account itself.
    const { error: deleteUserError } = await supabaseAdmin.auth.admin.deleteUser(user.id);

    if (deleteUserError) {
      console.error(`Failed to delete auth user ${user.id}: ${deleteUserError.message}`);
      return new Response(
        JSON.stringify({ error: 'Your data was deleted, but the account could not be closed. Please try again.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Record that a deletion happened, with the optional reason and feedback and nothing that says who it was:
    // no name, account id or SteamID (Sam, 2026-12-23). Only after it succeeded, so retries don't add rows.
    // Needs account_deletions.user_id to allow null (docs/runbooks/anonymous-deletions-2026-12.md, step 2).
    const { error: recordError } = await supabaseAdmin
      .from('account_deletions')
      .insert({ feedback: requestData.feedback, reason: requestData.reason });
    if (recordError) console.error(`Account deleted, but recording it failed: ${recordError.message}`);

    console.log('Account deleted');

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
