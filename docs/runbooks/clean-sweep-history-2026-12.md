# Clean Sweep: SINCE YESTERDAY, December 2026

**Ran 2026-12-08 (Sam): complete.** Step 1: no column yet, view options `{security_barrier=true}`, 30 snapshot days. Step 2: 38 of 38 players on the latest board filled. Step 3: function replaced. Step 4: the first paste didn't reach the database (the view had no column); the re-run did. Step 5: `{security_barrier=true}` kept, 38 on the board, 38 with yesterday.

The nightly `take_leaderboard_snapshot()` (pg_cron `daily-leaderboard-calculation`, 00:00 UTC) saved
yesterday's dust rank in `previous_ranking` but nothing for the clean rank, so CLEAN SWEEP had no change
column. This adds `leaderboard_snapshots.previous_clean_ranking`, fills it for the latest snapshot from the
one before (snapshots are kept 30 days, so the column works today, not tomorrow), has the nightly job
copy yesterday's clean rank into it, and adds it to the end of the `leaderboard_entries` view.

Code: `src/hooks/use-leaderboard-data.tsx` (`ownEntry` and both selects read it) and
`src/components/classic/leaderboard/ClassicLeaderboard.tsx` (SINCE YESTERDAY on both boards).
**Run steps 1-5 before the code is published**: the page asks the view for the new column.

The function and view below are the live definitions Sam pulled on 2026-12-08, changed only where marked
(`previous_clean_ranking`). `create or replace view` resets a view's options (`security_invoker`,
`security_barrier`), so step 4 reads them first and puts them back.

Dry-run on a local Postgres with stand-ins for `users`, `user_metrics`, `leaderboard_snapshots`,
`auth.uid()`, `is_profile_public` and the two ranking functions (2026-12-08): step 2 runs twice without
errors and fills the latest snapshot from the one before; the nightly run records yesterday's clean rank
(B 2 → 1, the anonymous member 3 → 2, A 1 → 3); the view kept `security_invoker=true`, gained the column at
the end, and signed-out visitors can read it.

Run the steps one at a time in the Supabase SQL editor (it shows only the last result).

## 1. Look first (read only)

```sql
select
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'leaderboard_snapshots' and column_name = 'previous_clean_ranking') as has_column,
  (select reloptions::text from pg_class where oid = 'public.leaderboard_entries'::regclass) as view_options,
  (select count(distinct snapshot_date) from public.leaderboard_snapshots) as snapshot_days;
```

Expect `0`, the view's options (or empty), and a few days of snapshots.

## 2. The column, filled for the latest snapshot

```sql
alter table public.leaderboard_snapshots add column if not exists previous_clean_ranking integer;

-- the latest snapshot gets its column now, from the one before it (no waiting for tonight)
update public.leaderboard_snapshots s
   set previous_clean_ranking = p.clean_ranking
  from public.leaderboard_snapshots p
 where s.snapshot_date = (select max(snapshot_date) from public.leaderboard_snapshots)
   and p.user_id = s.user_id
   and p.snapshot_date = (select max(snapshot_date) from public.leaderboard_snapshots
                          where snapshot_date < (select max(snapshot_date) from public.leaderboard_snapshots));
```

## 3. The nightly job records yesterday's clean rank

```sql
CREATE OR REPLACE FUNCTION public.take_leaderboard_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_temp', 'public'
 SET statement_timeout TO '300s'
AS $function$
declare
  snap timestamptz := (date_trunc('day', now() at time zone 'utc')) at time zone 'utc';
  prev timestamptz;
  u uuid;
  recalculated integer := 0;
  snapshotted integer := 0;
  rescored integer;
begin
  if not pg_try_advisory_xact_lock(hashtext('take_leaderboard_snapshot')) then
    return jsonb_build_object('success', false, 'code', 'CALCULATION_IN_PROGRESS');
  end if;

  rescored := public.rescore_dust_where_changed(null);

  for u in
    select id from public.users
    where leaderboard_visibility is not null and leaderboard_visibility <> 'off'
  loop
    begin
      perform public.calculate_user_metrics_with_clean_score_internal(u);
      recalculated := recalculated + 1;
    exception when others then
      raise warning 'take_leaderboard_snapshot: metrics for % failed: %', u, sqlerrm;
    end;
  end loop;

  select max(snapshot_date) into prev
  from public.leaderboard_snapshots where snapshot_date < snap;

  -- Privacy: game counts are never stored (always 0); library value only for
  -- users who opted in.
  insert into public.leaderboard_snapshots (
    user_id, snapshot_date, dust_score, clean_score,
    total_games, played_games, unplayed_games, library_value_cents,
    username, is_anonymous, previous_ranking, previous_clean_ranking
  )
  select us.id, snap, coalesce(m.total_dust_score, 0), coalesce(m.clean_score, 0),
         0, 0, 0,
         case when us.show_library_value_on_leaderboard then coalesce(m.total_library_value_cents, 0) end,
         case when us.leaderboard_visibility = 'public' then us.steam_name end,
         us.leaderboard_visibility = 'anonymous',
         (select p.ranking from public.leaderboard_snapshots p
           where p.user_id = us.id and p.snapshot_date = prev),
         (select p.clean_ranking from public.leaderboard_snapshots p
           where p.user_id = us.id and p.snapshot_date = prev)
  from public.users us
  join public.user_metrics m on m.user_id = us.id
  where us.leaderboard_visibility is not null and us.leaderboard_visibility <> 'off'
  on conflict (user_id, snapshot_date) do update set
    dust_score = excluded.dust_score,
    clean_score = excluded.clean_score,
    total_games = 0, played_games = 0, unplayed_games = 0,
    library_value_cents = excluded.library_value_cents,
    username = excluded.username,
    is_anonymous = excluded.is_anonymous,
    previous_ranking = excluded.previous_ranking,
    previous_clean_ranking = excluded.previous_clean_ranking;
  get diagnostics snapshotted = row_count;

  -- Anyone who left the leaderboard since an earlier run today drops off now.
  delete from public.leaderboard_snapshots s
  where s.snapshot_date = snap
    and not exists (
      select 1 from public.users us
      where us.id = s.user_id
        and us.leaderboard_visibility is not null and us.leaderboard_visibility <> 'off'
    );

  perform public.update_leaderboard_dust_rankings(snap);
  perform public.update_leaderboard_clean_rankings(snap);

  update public.leaderboard_snapshots
     set rank_change = case when previous_ranking is null then null else previous_ranking - ranking end
   where snapshot_date = snap;

  delete from public.leaderboard_snapshots where snapshot_date < snap - interval '30 days';

  return jsonb_build_object(
    'success', true,
    'snapshot_date', snap,
    'rescored', rescored,
    'recalculated', recalculated,
    'processed', snapshotted
  );
end;
$function$;
```

## 4. The view shows it (options kept)

```sql
-- create or replace view resets a view's options (security_invoker, security_barrier): read them first, put them back after
do $do$
declare
  opts text[];
begin
  select reloptions into opts from pg_class where oid = 'public.leaderboard_entries'::regclass;

  create or replace view public.leaderboard_entries as
  WITH base AS (
         SELECT s.id,
            s.user_id,
            s.snapshot_date,
            s.dust_score,
            s.clean_score,
            s.total_games,
            s.played_games,
            s.unplayed_games,
            s.library_value_cents,
            s.ranking,
            s.username,
            s.is_anonymous,
            s.previous_ranking,
            s.rank_change,
            s.clean_ranking,
            s.previous_clean_ranking,
            s.user_id = auth.uid() AS is_own,
            NOT s.is_anonymous AND is_profile_public(s.user_id) AS shows_identity
           FROM leaderboard_snapshots s
        )
  SELECT b.id,
    b.snapshot_date,
    b.dust_score,
    b.clean_score,
    b.ranking,
    b.clean_ranking,
    b.previous_ranking,
    b.rank_change,
        CASE
            WHEN b.shows_identity OR COALESCE(b.is_own, false) AND NOT b.is_anonymous THEN b.username
            ELSE NULL::text
        END AS username,
        CASE
            WHEN COALESCE(b.is_own, false) THEN b.is_anonymous
            ELSE NOT b.shows_identity
        END AS is_anonymous,
        CASE
            WHEN b.shows_identity OR COALESCE(b.is_own, false) THEN b.library_value_cents
            ELSE NULL::integer
        END AS library_value_cents,
        CASE
            WHEN b.shows_identity OR COALESCE(b.is_own, false) THEN b.user_id
            ELSE NULL::uuid
        END AS user_id,
    b.previous_clean_ranking
   FROM base b;

  if opts is not null then
    execute format('alter view public.leaderboard_entries set (%s)', array_to_string(opts, ', '));
  end if;
end
$do$;
```

## 5. Check (read only)

```sql
select
  (select reloptions::text from pg_class where oid = 'public.leaderboard_entries'::regclass) as view_options,
  (select count(*) from public.leaderboard_entries
     where snapshot_date = (select max(snapshot_date) from public.leaderboard_snapshots)) as on_board,
  (select count(previous_clean_ranking) from public.leaderboard_entries
     where snapshot_date = (select max(snapshot_date) from public.leaderboard_snapshots)) as with_yesterday;
```

Expect the same options as step 1, and `with_yesterday` close to `on_board` (members who joined the board
today have no yesterday).

## Undo

Re-run the view and function from step 3/4 without the `previous_clean_ranking` lines (the definitions
above, minus the marked parts), then `alter table public.leaderboard_snapshots drop column previous_clean_ranking;`.
Unpublish the code first.
