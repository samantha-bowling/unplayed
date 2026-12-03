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

// Constants
const BATCH_SIZE = 50; // Process 50 users at a time to avoid memory issues
const LOCK_KEY = 'leaderboard_calculation';
const LOCK_TIMEOUT_MINUTES = 10;

// Acquire execution lock to prevent concurrent runs
async function acquireLock(): Promise<boolean> {
  try {
    console.log('Attempting to acquire execution lock...');
    
    // First, clean up any expired locks
    await supabase
      .from('leaderboard_calculation_locks')
      .delete()
      .lt('expires_at', new Date().toISOString());

    // Try to insert a new lock
    const { error } = await supabase
      .from('leaderboard_calculation_locks')
      .insert({
        lock_key: LOCK_KEY,
        locked_by: 'calculate-leaderboard-rankings',
        expires_at: new Date(Date.now() + LOCK_TIMEOUT_MINUTES * 60 * 1000).toISOString()
      });

    if (error) {
      if (error.code === '23505') { // Unique constraint violation
        console.log('Lock already exists - another calculation is in progress');
        return false;
      }
      console.error('Error acquiring lock:', error);
      return false;
    }

    console.log('Successfully acquired execution lock');
    return true;
  } catch (err) {
    console.error('Exception while acquiring lock:', err);
    return false;
  }
}

// Release execution lock
async function releaseLock(): Promise<void> {
  try {
    console.log('Releasing execution lock...');
    await supabase
      .from('leaderboard_calculation_locks')
      .delete()
      .eq('lock_key', LOCK_KEY);
    console.log('Successfully released execution lock');
  } catch (err) {
    console.error('Error releasing lock:', err);
  }
}

// Handle requests
Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Admin-only: signed-in admins and the service role (scheduled jobs).
  const caller = await requireAdmin(req, corsHeaders);
  if (!caller.ok) return caller.response;

  // Try to acquire lock before proceeding
  const lockAcquired = await acquireLock();
  if (!lockAcquired) {
    return new Response(JSON.stringify({ 
      success: false, 
      error: 'Leaderboard calculation already in progress. Please try again later.',
      code: 'CALCULATION_IN_PROGRESS'
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 409 // Conflict
    });
  }

  try {
    // Calculate standardized snapshot date (today at midnight UTC)
    const now = new Date();
    const snapshotDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
    
    console.log(`Starting leaderboard calculation for snapshot date: ${snapshotDate}`);

    // Get all users who opted into the leaderboard (public or anonymous).
    // Also fetch the per-user opt-in flag for library value display.
    const { data: eligibleUsers, error: userError } = await supabase
      .from('users')
      .select('id, steam_name, leaderboard_visibility, show_library_value_on_leaderboard')
      .not('leaderboard_visibility', 'eq', 'off');

    if (userError) throw userError;

    console.log(`Found ${eligibleUsers.length} eligible users`);

    // Bring the numbers up to date before taking the snapshot: rescore dust that
    // changed (games aging, details arriving), then recalculate each user's saved
    // metrics (which also refreshes spending, genres and shelf life) and per-game
    // dust. Without this the snapshot used whatever was last calculated.
    const { data: rescored, error: rescoreError } = await supabase.rpc('rescore_dust_where_changed');
    if (rescoreError) console.error('Error rescoring dust:', rescoreError);
    else console.log(`Rescored dust for ${rescored ?? 0} games`);

    let refreshed = 0;
    for (const eligible of eligibleUsers) {
      const { error: metricsError } = await supabase.rpc('calculate_user_metrics_with_clean_score', { p_user_id: eligible.id });
      if (metricsError) {
        console.error(`Error recalculating metrics for user ${eligible.id}:`, metricsError);
        continue;
      }
      const { error: dustError } = await supabase.rpc('refresh_user_dust_breakdowns', { p_user_id: eligible.id });
      if (dustError) console.error(`Error refreshing dust breakdowns for user ${eligible.id}:`, dustError);
      refreshed++;
    }
    console.log(`Recalculated metrics for ${refreshed}/${eligibleUsers.length} users`);

    // Get the previous snapshot date (most recent snapshot before today)
    const { data: previousSnapshotData, error: previousError } = await supabase
      .from('leaderboard_snapshots')
      .select('snapshot_date')
      .lt('snapshot_date', snapshotDate)
      .order('snapshot_date', { ascending: false })
      .limit(1);

    if (previousError) throw previousError;

    const previousSnapshotDate = previousSnapshotData && previousSnapshotData.length > 0 
      ? previousSnapshotData[0].snapshot_date 
      : null;

    console.log(`Previous snapshot date: ${previousSnapshotDate || 'none'}`);

    // Process users in batches
    const batches = [];
    for (let i = 0; i < eligibleUsers.length; i += BATCH_SIZE) {
      batches.push(eligibleUsers.slice(i, i + BATCH_SIZE));
    }

    // Process batches in sequence
    for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
      const userBatch = batches[batchIndex];
      console.log(`Processing batch ${batchIndex + 1}/${batches.length} (${userBatch.length} users)`);
      
      // Process each user in the batch
      for (const user of userBatch) {
        try {
          // Get user metrics directly from user_metrics table for consistency
          const { data: userMetrics, error: metricsError } = await supabase
            .from('user_metrics')
            .select(`
              total_games,
              unplayed_games,
              played_games,
              total_dust_score,
              clean_score,
              total_library_value_cents
            `)
            .eq('user_id', user.id)
            .single();

          if (metricsError) {
            console.error(`Error fetching metrics for user ${user.id}:`, metricsError);
            continue; // Skip this user if metrics not available
          }

          if (!userMetrics) {
            console.log(`No metrics found for user ${user.id}, skipping`);
            continue;
          }

          // Use the pre-calculated values from user_metrics for consistency.
          // Privacy: game counts are never persisted to snapshots (always 0),
          // and library value is only persisted when the user opts in via
          // `show_library_value_on_leaderboard`. Both are gated regardless of
          // what the UI does, so an anon read of leaderboard_snapshots cannot
          // leak financial data or backlog size.
          const dustScore = userMetrics.total_dust_score || 0;
          const cleanScore = userMetrics.clean_score || 0;
          const showLibraryValue = (user as any).show_library_value_on_leaderboard === true;
          const libraryValueCents = showLibraryValue
            ? (userMetrics.total_library_value_cents || 0)
            : null;

          // Get previous rankings for this user from the previous snapshot
          let previousRanking = null;
          if (previousSnapshotDate) {
            const { data: previousEntry } = await supabase
              .from('leaderboard_snapshots')
              .select('ranking')
              .eq('user_id', user.id)
              .eq('snapshot_date', previousSnapshotDate)
              .limit(1);

            previousRanking = previousEntry && previousEntry.length > 0 ? previousEntry[0].ranking : null;
          }

          // UPSERT leaderboard entry. Game-count columns are zeroed (NOT NULL
          // in schema) so historical/audit reads cannot leak backlog sizes.
          const { error: upsertError } = await supabase
            .from('leaderboard_snapshots')
            .upsert({
              user_id: user.id,
              snapshot_date: snapshotDate,
              dust_score: dustScore,
              clean_score: cleanScore,
              total_games: 0,
              played_games: 0,
              unplayed_games: 0,
              library_value_cents: libraryValueCents,
              username: user.leaderboard_visibility === 'public' ? user.steam_name : null,
              is_anonymous: user.leaderboard_visibility === 'anonymous',
              previous_ranking: previousRanking,
            }, {
              onConflict: 'user_id,snapshot_date',
              ignoreDuplicates: false,
            });

          if (upsertError) {
            console.error(`Error upserting leaderboard entry for user ${user.id}:`, upsertError);
            // Continue with next user instead of failing entire operation
          }
        } catch (err) {
          console.error(`Error processing user ${user.id}:`, err);
          // Continue with next user
        }
      }
    }
    
    // Update rankings with a direct SQL query for better performance
    // For dust score rankings
    const { error: dustRankError } = await supabase.rpc('update_leaderboard_dust_rankings', { snapshot_timestamp: snapshotDate });
    if (dustRankError) {
      console.error('Error updating dust rankings:', dustRankError);
    }
    
    // For clean score rankings
    const { error: cleanRankError } = await supabase.rpc('update_leaderboard_clean_rankings', { snapshot_timestamp: snapshotDate });
    if (cleanRankError) {
      console.error('Error updating clean rankings:', cleanRankError);
    }

    // Calculate rank changes by comparing new rankings with previous ones
    if (previousSnapshotDate) {
      console.log('Calculating rank changes...');
      
      const { data: currentEntries } = await supabase
        .from('leaderboard_snapshots')
        .select('id, user_id, ranking, previous_ranking')
        .eq('snapshot_date', snapshotDate);
        
      if (currentEntries) {
        for (const entry of currentEntries) {
          if (entry.previous_ranking !== null && entry.ranking !== null) {
            const rankChange = entry.previous_ranking - entry.ranking; // Positive means improved rank
            
            await supabase
              .from('leaderboard_snapshots')
              .update({ rank_change: rankChange })
              .eq('id', entry.id);
          }
        }
        console.log('Finished rank change calculations');
      }
    }

    // Clean up old snapshots (keep last 30 days)
    const retentionDate = new Date();
    retentionDate.setDate(retentionDate.getDate() - 30);
    const retentionDateISO = new Date(Date.UTC(retentionDate.getUTCFullYear(), retentionDate.getUTCMonth(), retentionDate.getUTCDate())).toISOString();
    
    console.log(`Cleaning up snapshots older than ${retentionDateISO}`);
    const { error: cleanupError } = await supabase
      .from('leaderboard_snapshots')
      .delete()
      .lt('snapshot_date', retentionDateISO);
    
    if (cleanupError) {
      console.error('Error during cleanup:', cleanupError);
    } else {
      console.log('Successfully cleaned up old snapshots');
    }

    // Release the lock before returning success
    await releaseLock();

    return new Response(JSON.stringify({ 
      success: true, 
      processed: eligibleUsers.length,
      snapshot_date: snapshotDate
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200
    });
  } catch (error) {
    console.error('Error calculating leaderboard:', error);
    
    // Always release the lock in case of error
    await releaseLock();
    
    return new Response(JSON.stringify({ success: false, error: getErrorMessage(error) }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500
    });
  }
});
