# Phase 2 runbook: lock the doors

**Why:** several backend functions and database functions could be called by anyone, because the public key shipped in the website passes Supabase's basic token check. That includes admin tools that spend your Steam API quota and rewrite every row of `user_games`. And anyone could read every public profile's full game library, including private notes and hidden games.

**What changes for users:** nothing visible. Your admin tools keep working because they already send your signed-in session. The nightly leaderboard job keeps working because it uses the service-role key.

**Your time:** about 30 minutes.

The order matters. Part A adds something new and is harmless on its own. Part B takes old access away, so it waits until the new website is live.

---

## Part A: add the public "most played game" function (before publishing)

Run in the SQL Editor:

```sql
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
```

Expected: "Success. No rows returned." It returns one game (never a hidden one) for public profiles and nothing for private ones, the same pattern as the existing `get_public_dustiest_game`.

## Merge, deploy, publish

1. Merge the pull request.
2. **Deploy the edge functions.** In Lovable: "deploy all edge functions". Then in the dashboard, under **Edge Functions**, check that `import-library`, `delete-account` and `get-queue-stats-by-status` show a deploy time after the merge.
3. **Delete three functions in the dashboard** (Edge Functions → each → Delete): `fix-dust-calculation-function`, `refresh-user-prices`, `refresh-game-price`. Removing their code from git doesn't undeploy them.
4. **Publish the website** in Lovable (Publish → Update). The public-profile change only reaches visitors after this.

## Check before Part B

- **Admin tools still work:** open the admin Queue Manager. The queue stats should load. Then click the button that triggers the leaderboard calculation: that one exercises the service-role path the nightly job uses. If either shows "Forbidden" or "Unauthorized", stop and send me the message.
- **Public profile still works:** in a private window, open your public profile. The "most played game" should show.

## Part B: take the old access away (after publishing)

**Dry run first:**

```sql
select policyname, cmd, roles, qual
from pg_policies
where schemaname = 'public' and tablename = 'user_games';

select pg_get_function_result('public.refresh_user_dust_breakdowns(uuid)'::regprocedure) as returns;
```

Expected: a policy named `Allow public read for public profiles` in the list, and `returns` = `jsonb`. If `returns` is anything else, stop and send me both results.

**Then run this whole block in one go.** The editor runs it as a single transaction: if any line fails, none of it is applied.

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

-- 2. refresh_user_dust_breakdowns: same name the app calls, but only for your
--    own data (or an admin's). The original moves to an internal name.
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

**Confirm:**

```sql
select
  has_function_privilege('anon', 'public.recalculate_all_dust_scores()', 'execute') as anon_can_recalculate,
  has_function_privilege('authenticated', 'public.refresh_user_dust_breakdowns_internal(uuid)', 'execute') as users_can_call_internal,
  has_function_privilege('authenticated', 'public.refresh_user_dust_breakdowns(uuid)', 'execute') as users_can_call_wrapper;
```

Expected: `false`, `false`, `true`.

## Final checks on the live site

1. Signed in: the library page loads, and the Dust page loads. Refreshing your metrics works (this runs the new `refresh_user_dust_breakdowns`).
2. Private window: your public profile still shows its most played game.
3. **Tomorrow morning**, check that the nightly leaderboard job got through the new admin check:

```sql
select created, status_code, left(content::text, 120) as response
from net._http_response
order by created desc
limit 3;
```

The newest row after midnight UTC should show `status_code` 200. A 401 or 403 means the job's key didn't pass the check; send me the row.

## Undo

- Code: revert the pull request, then redeploy the functions.
- Part B:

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

- Part A needs no undo; the function is harmless on its own.
