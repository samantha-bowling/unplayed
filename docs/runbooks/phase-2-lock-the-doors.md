# Phase 2 runbook: lock the doors

**Why:** several backend functions and database functions could be called by anyone, because the public key shipped in the website passes Supabase's basic token check. That includes admin tools that spend your Steam API quota and rewrite every row of `user_games`. And anyone could read every public profile's full game library, including private notes and hidden games.

**What changes for users:** nothing visible. Your admin tools keep working because they already send your signed-in session. The nightly leaderboard job keeps working because it uses the service-role key.

**Your time:** about 45 minutes.

The order matters:

1. **Pre-checks:** read-only queries, to confirm nothing in the live database depends on what's changing.
2. **Part A:** adds two database functions. Harmless on their own; the new code needs them.
3. **Merge, deploy, publish**, then prove the locks work.
4. **Part B:** takes the old access away. Only after the new website is live.

Run every SQL block in the Supabase **SQL Editor**.

---

## 1. Pre-checks (read-only)

**1a. Scheduled jobs.** On Dec 2 there were two: `daily-leaderboard-calculation` (calls an edge function with the service-role key, which still works after this phase) and `cleanup-old-leaderboard-snapshots` (plain SQL). Re-check in case that's changed:

```sql
select jobname, schedule, left(command, 200) as command from cron.job;
```

Stop and send me the list if any job calls `functions/v1/...` for one of these with anything other than the service-role key: `enhance-header-images`, `fetch-steam-app-details`, `fix-inconsistent-metadata`, `prioritize-smart-queue`, `prioritize-user-games`, `calculate-leaderboard-rankings`, `trigger-leaderboard-calculation`, `get-queue-stats-by-status`.

**1b. Who can read `user_games` today:**

```sql
select policyname, cmd, roles, qual
from pg_policies
where schemaname = 'public' and tablename = 'user_games'
order by cmd, policyname;
```

Expected: a SELECT policy named `Allow public read for public profiles`, plus whatever INSERT / UPDATE / DELETE policies exist. Another SELECT or ALL policy whose `qual` is exactly `(auth.uid() = user_id)` is fine too: it's an owner-only rule. **Stop and send me the list** if there's any other policy with `cmd` = `SELECT` or `ALL`: Part B only removes the public one, and another broad policy would keep libraries readable.

**1c. The function Part B wraps:**

```sql
select pg_get_function_result('public.refresh_user_dust_breakdowns(uuid)'::regprocedure) as returns;
```

Expected: `jsonb`. Anything else: stop and send it to me.

**1d. For later, doesn't block anything:** two more functions the website calls with a user id. Their definitions aren't in the repo, so I can't tell whether they check who's calling:

```sql
select proname, prosecdef as runs_as_owner, prosrc ilike '%auth.uid%' as checks_caller
from pg_proc
where proname in ('calculate_user_metrics_with_clean_score', 'upsert_user_spending_metrics');
```

Send me the result. If either shows `runs_as_owner = true` and `checks_caller = false`, it has the same gap Part B closes for `refresh_user_dust_breakdowns`, and I'll add it to the next phase.

**1e. How deletion records are linked:**

```sql
select conname, confrelid::regclass as points_at, confdeltype as on_delete
from pg_constraint
where conrelid = 'public.account_deletions'::regclass and contype = 'f';
```

No rows is the expected result. If it shows a link to `users`, nothing breaks: the new code records the deletion without the link and keeps the user id in its metadata. Send me the result either way so the next phase can tidy it.

## 2. Part A: add two database functions (before merging)

Run as one block. Expected: "Success. No rows returned."

```sql
-- Public profile "most played game": public profiles only, never a hidden game.
-- Same pattern as the existing get_public_dustiest_game.
create or replace function public.get_public_top_played_game(p_user_id uuid)
returns table (game_name text, playtime_minutes integer)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_profile_public(p_user_id) then
    return;
  end if;

  return query
  select g.name::text, ug.playtime_minutes::integer
  from public.user_games ug
  join public.games g on g.id = ug.game_id
  where ug.user_id = p_user_id
    and coalesce(ug.hidden, false) = false
  order by ug.playtime_minutes desc nulls last
  limit 1;
end;
$$;

revoke execute on function public.get_public_top_played_game(uuid) from public;
grant execute on function public.get_public_top_played_game(uuid) to anon, authenticated;

-- Account deletion: every per-user row in one transaction, so it's all or nothing.
-- Only the service role (the delete-account function) may run it.
create or replace function public.delete_user_data(p_user_id uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from public.user_games where user_id = p_user_id;
  delete from public.game_picks where user_id = p_user_id;
  delete from public.leaderboard_snapshots where user_id = p_user_id;
  delete from public.game_dust_breakdowns where user_id = p_user_id;
  delete from public.user_metrics where user_id = p_user_id;
  delete from public.user_genre_stats where user_id = p_user_id;
  delete from public.user_clean_score_breakdowns where user_id = p_user_id;
  delete from public.user_spending_metrics where user_id = p_user_id;
  delete from public.user_shelf_life where user_id = p_user_id;
  delete from public.user_price_refresh_logs where user_id = p_user_id;
  delete from public.steam_call_logs where user_id = p_user_id;
  delete from public.users where id = p_user_id;
$$;

revoke execute on function public.delete_user_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_user_data(uuid) to service_role;
```

If this errors with something like "relation ... does not exist", nothing was created; send me the error.

## 3. Merge, deploy, publish

1. **Merge** the pull request.
2. **Deploy the edge functions.** In Lovable: "deploy all edge functions". Then in the dashboard under **Edge Functions**, check that **all 11** changed functions show a deploy time after the merge: `enhance-header-images`, `fetch-steam-app-details`, `fix-inconsistent-metadata`, `prioritize-smart-queue`, `prioritize-user-games`, `calculate-leaderboard-rankings`, `trigger-leaderboard-calculation`, `get-queue-stats-by-status`, `delete-account`, `import-library`, `fetch-steam-reviews`. Don't continue until all 11 do.
3. **Delete three functions** in the dashboard (Edge Functions → each → Delete): `fix-dust-calculation-function`, `refresh-user-prices`, `refresh-game-price`. Removing their code from git doesn't undeploy them.
4. **Publish the website** in Lovable (Publish → Update).

## 4. Prove the locks work

**4a. Outsiders are refused.** Only run this after step 3.2 shows all 11 deployed, because a function that's still on old code would actually run. In **PowerShell** on your computer, this calls each locked function with only the public key (it's already in your website's code, so it's not a secret). Every line should end in `[401]`:

```powershell
$anon = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd3bXlndGhhbnl5Y3ZleXFxc3ByIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDY3NTAxMjUsImV4cCI6MjA2MjMyNjEyNX0.zrL5sYy8LE4ErMRL-W-yuZZR10EYyrgIS9Kj-EfUw80"
$fns = "enhance-header-images","fetch-steam-app-details","fix-inconsistent-metadata","prioritize-smart-queue","prioritize-user-games","calculate-leaderboard-rankings","trigger-leaderboard-calculation","get-queue-stats-by-status"
foreach ($f in $fns) {
  $out = curl.exe -s -w " [%{http_code}]" -X POST "https://gwmygthanyycveyqqspr.supabase.co/functions/v1/$f" -H "Authorization: Bearer $anon" -H "apikey: $anon" -H "Content-Type: application/json" -d "{}"
  "$f -> $out"
}
```

Every line should read `{"error":"Unauthorized"} [401]`. That exact message comes from the new admin check. Anything else: stop and send me the output.

**4b. You still get in.** Signed in as yourself, open the admin Queue Manager:

- Click the button that triggers the leaderboard calculation. It should report success. That proves the admin path, and also the service-role path the trigger uses to reach `calculate-leaderboard-rankings`.
- Don't rely on the queue stats loading: the page quietly falls back to counting the queue itself if its function is refused. To check properly, open DevTools (F12) → **Network**, reload the page, and find `get-queue-stats-by-status`: its status should be `200`, not `401` or `403`.

**4c. The nightly job still gets in.** Run the job's own command now instead of waiting for midnight:

```sql
do $$
declare c text;
begin
  select command into c from cron.job where jobname = 'daily-leaderboard-calculation';
  execute c;
end $$;
```

Wait a minute, then:

```sql
select created, status_code, left(content::text, 120) as response
from net._http_response
order by created desc
limit 3;
```

The newest row should show `status_code` 200. A 409 means a calculation was still running from step 4b; wait 10 minutes and run the block again. A 401 or 403 means the job's key didn't pass the check; send me the row. (Check soon after running it: these response rows are cleared after a few hours.)

**4d. Visitors still see profiles.** In a private window, open your public profile: the "most played game" should show.

## 5. Part B: take the old access away (after 4a–4d pass)

Run this whole block in one go. The editor runs it as a single transaction: if any line fails, none of it is applied.

```sql
-- 1. The two bulk dust-score functions: only the service role may run them
--    (the admin edge function calls them with the service role).
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('recalculate_all_dust_scores', 'recalculate_dust_scores_batch')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- 2. refresh_user_dust_breakdowns: same name the app calls, but a signed-in user
--    may only refresh their own data (admins: anyone's). The service role and code
--    running inside the database (cron jobs, other functions) are trusted.
alter function public.refresh_user_dust_breakdowns(uuid)
  rename to refresh_user_dust_breakdowns_internal;
revoke execute on function public.refresh_user_dust_breakdowns_internal(uuid)
  from public, anon, authenticated;
grant execute on function public.refresh_user_dust_breakdowns_internal(uuid) to service_role;

create function public.refresh_user_dust_breakdowns(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Trusted: the service role, or anything not arriving through the website's API.
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
     or session_user <> 'authenticator' then
    return public.refresh_user_dust_breakdowns_internal(p_user_id);
  end if;

  if auth.uid() is null
     or (p_user_id is distinct from auth.uid() and not public.is_admin(auth.uid())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return public.refresh_user_dust_breakdowns_internal(p_user_id);
end;
$$;
revoke execute on function public.refresh_user_dust_breakdowns(uuid) from public, anon;
grant execute on function public.refresh_user_dust_breakdowns(uuid) to authenticated, service_role;

-- 3. user_games: each user reads only their own library. Visitors now go
--    through get_public_top_played_game (Part A).
drop policy if exists "Allow public read for public profiles" on public.user_games;
drop policy if exists "Users can read their own games" on public.user_games;
create policy "Users can read their own games"
  on public.user_games
  for select
  to authenticated
  using (auth.uid() = user_id);
```

## 6. Confirm Part B

**6a. Function access:**

```sql
select
  has_function_privilege('anon', 'public.recalculate_all_dust_scores()', 'execute') as anon_all,
  has_function_privilege('authenticated', 'public.recalculate_all_dust_scores()', 'execute') as users_all,
  has_function_privilege('anon', 'public.recalculate_dust_scores_batch(integer, uuid)', 'execute') as anon_batch,
  has_function_privilege('authenticated', 'public.recalculate_dust_scores_batch(integer, uuid)', 'execute') as users_batch,
  has_function_privilege('authenticated', 'public.refresh_user_dust_breakdowns_internal(uuid)', 'execute') as users_internal,
  has_function_privilege('authenticated', 'public.refresh_user_dust_breakdowns(uuid)', 'execute') as users_wrapper,
  has_function_privilege('authenticated', 'public.delete_user_data(uuid)', 'execute') as users_delete_data;
```

Expected: `false` for everything except `users_wrapper`, which should be `true`.

**6b. Signed-out visitors can't read libraries.** This pretends to be a signed-out visitor for one query. The editor only shows a block's last result, so the count comes back as an error message on purpose, which also undoes the pretend:

```sql
do $$
declare n bigint;
begin
  set local role anon;
  select count(*) into n from public.user_games;
  raise exception 'anon can see % rows (expected 0)', n;
end $$;
```

Expected: an error reading **"anon can see 0 rows (expected 0)"**, or a "permission denied" error (also fine: visitors can't read the table at all). Any number above 0: send it to me.

**6c. On the live site:** signed in, the library page and the Dust page load, and refreshing your metrics works. In a private window, your public profile still shows its most played game.

**Tomorrow:** the leaderboard should have a new snapshot from the nightly run:

```sql
select max(snapshot_date) from public.leaderboard_snapshots;
```

## Undo

- **Code:** revert the pull request, then redeploy the functions.
- **Part B:**

```sql
drop policy if exists "Users can read their own games" on public.user_games;
create policy "Allow public read for public profiles" on public.user_games
  for select using (auth.uid() = user_id or public.is_profile_public(user_id));
drop function public.refresh_user_dust_breakdowns(uuid);
alter function public.refresh_user_dust_breakdowns_internal(uuid) rename to refresh_user_dust_breakdowns;
grant execute on function public.refresh_user_dust_breakdowns(uuid) to anon, authenticated;
grant execute on function public.recalculate_all_dust_scores() to anon, authenticated;
grant execute on function public.recalculate_dust_scores_batch(integer, uuid) to anon, authenticated;
```

- **Part A** needs no undo: both functions are harmless on their own. If the code is reverted, the old `delete-account` simply doesn't call `delete_user_data`.
