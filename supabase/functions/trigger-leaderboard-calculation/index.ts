
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { requireAdmin } from "../shared/auth.ts";
import { getErrorMessage } from "../shared/error-utils.ts";

// Set up the Supabase client
const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const supabase = createClient(supabaseUrl, supabaseServiceKey);

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Admin-only: signed-in admins and the service role (scheduled jobs).
  const caller = await requireAdmin(req, corsHeaders);
  if (!caller.ok) return caller.response;

  try {
    console.log('Manual leaderboard calculation trigger initiated');
    
    // Call the existing calculate-leaderboard-rankings function
    const { data, error } = await supabase.functions.invoke('calculate-leaderboard-rankings', {
      body: { manual_trigger: true }
    });

    if (error) {
      console.error('Error calling leaderboard calculation:', error);
      return new Response(JSON.stringify({ 
        success: false, 
        error: error.message 
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      });
    }

    console.log('Leaderboard calculation completed successfully:', data);
    
    return new Response(JSON.stringify({ 
      success: true, 
      data: data,
      message: 'Leaderboard calculation triggered successfully'
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200
    });
  } catch (error) {
    console.error('Error in manual trigger:', error);
    return new Response(JSON.stringify({ 
      success: false, 
      error: getErrorMessage(error) 
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500
    });
  }
});
