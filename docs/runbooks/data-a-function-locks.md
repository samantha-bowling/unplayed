# Data batch A runbook: lock the remaining database functions

**Why:** the function export from 2026-12-03 showed database functions that take a user ID and run with full access, but never check who is asking. Anyone with the site's public key could:

- recalculate and overwrite anyone's metrics and spending numbers (`calculate_user_metrics_with_clean_score`, `upsert_user_spending_metrics`; the app calls both);
- read anyone's library value and counts (`get_user_library_stats`, `calculate_user_spending_metrics`), anyone's per-game dust breakdown (`get_user_game_dust_breakdown`), or their price-refresh history (`can_user_refresh_prices`);
- write into the price table (`track_user_price_request`), or read internal counters (`get_stale_prices_for_refresh`, `get_total_game_count`, `is_current_user_admin_legacy`).

Separately, a public profile's "dustiest game" can show a game the owner has hidden.

**After this batch:**

- The two metrics functions keep their names (the app doesn't change), but a signed-in user can only run them for their own account. Admins can run them for anyone. The server (edge functions with the service role), scheduled jobs and the SQL editor are unaffected.
- The eight functions nothing in the app calls can only be run by the server.
- "Dustiest game" on public profiles skips hidden games.

**Your time:** about 10 minutes, SQL only. Nothing to merge, deploy or publish for it to take effect. Nothing visible changes except the hidden-game fix.

Run every SQL block in the Supabase **SQL Editor**, one at a time.

---

## 1. Pre-check (read-only)

```sql
select p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as runs_as_owner,
       has_function_privilege('anon', p.oid, 'execute') as anon_can_run,
       has_function_privilege('authenticated', p.oid, 'execute') as signed_in_can_run
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and (p.proname in (
        'calculate_user_metrics_with_clean_score', 'upsert_user_spending_metrics',
        'calculate_user_spending_metrics', 'can_user_refresh_prices', 'get_user_library_stats',
        'get_user_game_dust_breakdown', 'track_user_price_request', 'get_stale_prices_for_refresh',
        'get_total_game_count', 'is_current_user_admin_legacy', 'get_public_dustiest_game')
       or p.proname like '%\_internal')
order by 1;
```

Expected: 12 rows.

- `refresh_user_dust_breakdowns_internal` (from Phase 2): `anon_can_run` and `signed_in_can_run` both false.
- The other 11: `runs_as_owner` true, and most likely `anon_can_run` and `signed_in_can_run` both true.
- There's no `calculate_user_metrics_with_clean_score_internal` or `upsert_user_spending_metrics_internal` yet.

Anything else (a missing name, two rows with the same name): send me the result.

## 2. The change

Run this whole block in one go. The editor runs it as a single transaction: if any line fails, none of it is applied.

```sql
-- 1. The two metrics functions the app calls: same names, but a signed-in user may
--    only run them for themselves (admins: anyone). Calls that don't come through
--    the website's API (the SQL editor, scheduled jobs) and the service role
--    (edge functions) are trusted.
alter function public.calculate_user_metrics_with_clean_score(uuid)
  rename to calculate_user_metrics_with_clean_score_internal;
revoke execute on function public.calculate_user_metrics_with_clean_score_internal(uuid)
  from public, anon, authenticated;
grant execute on function public.calculate_user_metrics_with_clean_score_internal(uuid) to service_role;

create function public.calculate_user_metrics_with_clean_score(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  -- Every request through the website's API carries a role here (anon,
  -- authenticated or service_role). Empty means it didn't come through the API.
  api_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
begin
  if api_role not in ('', 'service_role') then
    if auth.uid() is null
       or (p_user_id is distinct from auth.uid() and not public.is_admin(auth.uid())) then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end if;
  return public.calculate_user_metrics_with_clean_score_internal(p_user_id);
end;
$$;
revoke execute on function public.calculate_user_metrics_with_clean_score(uuid) from public, anon;
grant execute on function public.calculate_user_metrics_with_clean_score(uuid) to authenticated, service_role;

alter function public.upsert_user_spending_metrics(uuid)
  rename to upsert_user_spending_metrics_internal;
revoke execute on function public.upsert_user_spending_metrics_internal(uuid)
  from public, anon, authenticated;
grant execute on function public.upsert_user_spending_metrics_internal(uuid) to service_role;

create function public.upsert_user_spending_metrics(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  api_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
begin
  if api_role not in ('', 'service_role') then
    if auth.uid() is null
       or (p_user_id is distinct from auth.uid() and not public.is_admin(auth.uid())) then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end if;
  return public.upsert_user_spending_metrics_internal(p_user_id);
end;
$$;
revoke execute on function public.upsert_user_spending_metrics(uuid) from public, anon;
grant execute on function public.upsert_user_spending_metrics(uuid) to authenticated, service_role;

-- 2. Functions nothing in the app calls: the server only.
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'calculate_user_spending_metrics', 'can_user_refresh_prices', 'get_user_library_stats',
        'get_user_game_dust_breakdown', 'track_user_price_request', 'get_stale_prices_for_refresh',
        'get_total_game_count', 'is_current_user_admin_legacy')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- 3. Public profile "dustiest game": skip games the owner has hidden.
create or replace function public.get_public_dustiest_game(p_user_id uuid)
returns table(game_name text, current_dust_score integer, header_image text)
language plpgsql
stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_profile_public(p_user_id) then
    return;
  end if;

  return query
  select gdb.game_name, gdb.current_dust_score, gdb.header_image
  from public.game_dust_breakdowns gdb
  join public.user_games ug
    on ug.user_id = gdb.user_id and ug.game_id = gdb.game_id
  where gdb.user_id = p_user_id
    and coalesce(ug.hidden, false) = false
  order by gdb.current_dust_score desc
  limit 1;
end;
$$;
```

Expected: "Success. No rows returned".

## 3. Check the permissions

Run the step 1 query again. Expected, 14 rows now:

| function | anon_can_run | signed_in_can_run |
| --- | --- | --- |
| `calculate_user_metrics_with_clean_score`, `upsert_user_spending_metrics` | false | true |
| the two new `…_internal` functions, `refresh_user_dust_breakdowns_internal` and the 8 locked functions | false | false |
| `get_public_dustiest_game` | true | true |

## 4. Prove the guard works

This pretends to be a signed-in user (one who isn't an admin) calling the metrics functions, first for another account, then for their own. Every attempt is undone afterwards, so no numbers change.

```sql
create or replace function pg_temp.data_a_test() returns text
language plpgsql as $$
declare
  me uuid;
  other uuid;
  r_other_metrics text;
  r_other_spending text;
  r_own_metrics text;
  r_locked text;
begin
  -- The test user must not be an admin: admins may run these for anyone.
  select u.id into me from public.users u
  where not public.is_admin(u.id) order by u.created_at limit 1;
  select id into other from public.users where id <> me order by created_at limit 1;

  perform set_config('request.jwt.claims',
    json_build_object('sub', me, 'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    perform public.calculate_user_metrics_with_clean_score(other);
    raise exception 'not_blocked';
  exception when others then
    r_other_metrics := case when sqlerrm = 'not_blocked' then 'NOT BLOCKED' else 'blocked (' || sqlerrm || ')' end;
  end;

  begin
    perform public.upsert_user_spending_metrics(other);
    raise exception 'not_blocked';
  exception when others then
    r_other_spending := case when sqlerrm = 'not_blocked' then 'NOT BLOCKED' else 'blocked (' || sqlerrm || ')' end;
  end;

  begin
    perform public.calculate_user_metrics_with_clean_score(me);
    raise exception 'own_ok';
  exception when others then
    r_own_metrics := case when sqlerrm = 'own_ok' then 'works' else 'FAILED (' || sqlerrm || ')' end;
  end;

  begin
    perform public.get_user_library_stats(other);
    raise exception 'not_blocked';
  exception when others then
    r_locked := case when sqlerrm = 'not_blocked' then 'NOT BLOCKED' else 'blocked (' || sqlerrm || ')' end;
  end;

  reset role;
  return format('other metrics: %s | other spending: %s | own metrics: %s | locked function: %s',
    r_other_metrics, r_other_spending, r_own_metrics, r_locked);
end;
$$;

select pg_temp.data_a_test() as result;
```

Expected (one row):

- other metrics: `blocked (not allowed)`
- other spending: `blocked (not allowed)`
- own metrics: `works`
- locked function: `blocked (permission denied for function get_user_library_stats)`

Anything saying `NOT BLOCKED` or `FAILED`: send me the result.

## 5. Check the site

Sign in on www.unplayed.wtf and open your library's stats or insights page, then use its refresh button if it has one. The numbers should load as before. If anything shows an error, send me a screenshot.

---

## Undo

```sql
drop function public.calculate_user_metrics_with_clean_score(uuid);
alter function public.calculate_user_metrics_with_clean_score_internal(uuid)
  rename to calculate_user_metrics_with_clean_score;
grant execute on function public.calculate_user_metrics_with_clean_score(uuid) to anon, authenticated;

drop function public.upsert_user_spending_metrics(uuid);
alter function public.upsert_user_spending_metrics_internal(uuid)
  rename to upsert_user_spending_metrics;
grant execute on function public.upsert_user_spending_metrics(uuid) to anon, authenticated;
```

The locked functions can be reopened one at a time with `grant execute on function public.<name>(<args>) to anon, authenticated;`, but nothing in the app needs them.
