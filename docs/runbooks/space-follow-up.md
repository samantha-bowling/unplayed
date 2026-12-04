# Space follow-up: stop rewriting unchanged rows, prune logs

Database only: no app changes, nothing to deploy or publish.

## Why

- **Per-game dust (`game_dust_breakdowns`, about 300k rows):** every refresh rewrote every one of the user's rows, changed or not. Since the review fixes refresh everyone twice a day, that would mean about 600k dead rows a day for the database to clean up. Now only changed rows are rewritten. Locally, a second refresh of an unchanged 5,000-game library rewrites 1 row, not 5,000, and takes 80 ms, not 500 ms.
- **The Dust page:** it checks the newest `last_calculated` to decide whether to refresh, so one row per user is still stamped on each refresh.
- **Top genres and shelf life:** these were deleted and re-inserted on every refresh. Now they're skipped when nothing changed.
- **Logs that grew forever:**
  - Steam call logs now keep 30 days. The admin stats only read the last 24 hours.
  - The scheduled jobs' run history now keeps 7 days. With the 5- and 10-minute jobs, that's about 450 rows a day.
  - A new daily job, `prune-old-logs`, at 2:17 AM UTC (6:17 PM Pacific).

Dead rows are reused by Postgres's own cleanup (autovacuum). So this stops growth; the size on disk doesn't drop right away.

Tested locally:
- An unchanged refresh rewrites 1 dust row, 0 genre rows and 0 shelf rows.
- A real change (a game played 7 h, a game hidden) still updates all three.
- Pruning keeps 30 days of call logs and 7 days of job history.

## 1. Size now (read-only)

```sql
-- Read-only: database size and the 10 biggest tables, with rows waiting for cleanup.
select table_name, size, live_rows, dead_rows
from (
  select 'whole database' as table_name,
         pg_size_pretty(pg_database_size(current_database())) as size,
         null::bigint as live_rows, null::bigint as dead_rows,
         0 as sort_key, pg_database_size(current_database()) as bytes
  union all
  select * from (
    select schemaname || '.' || relname, pg_size_pretty(pg_total_relation_size(relid)),
           n_live_tup, n_dead_tup, 1, pg_total_relation_size(relid)
    from pg_stat_user_tables
    order by pg_total_relation_size(relid) desc
    limit 10
  ) biggest
) t
order by sort_key, bytes desc;
```

Note the "whole database" size and the dead rows on `game_dust_breakdowns`.

## 2. The changes

```sql
-- ===== Space follow-up: stop rewriting rows that didn't change, prune logs =====

-- 1. Per-game dust: only changed rows are rewritten.
create or replace function public.refresh_user_dust_breakdowns_internal(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_temp, public
set statement_timeout = '120s'
as $$
declare
  updated_count integer := 0;
  deleted_count integer := 0;
begin
  -- Drop breakdowns for games that are gone, hidden or removed.
  delete from public.game_dust_breakdowns gdb
  where gdb.user_id = p_user_id
    and not exists (
      select 1 from public.user_games ug
      where ug.user_id = p_user_id and ug.game_id = gdb.game_id
        and coalesce(ug.hidden, false) = false
        and ug.removed_at is null
    );
  get diagnostics deleted_count = row_count;

  with calculated as (
    select ug.game_id, g.name as game_name, ug.playtime_minutes, g.release_date,
           g.header_image, g.image_url,
           public.calculate_enhanced_dust_score(
             g.release_date, ug.playtime_minutes, g.price_cents,
             coalesce(g.genres, '{}'), g.metacritic_score
           ) as breakdown
    from public.user_games ug
    join public.games g on g.id = ug.game_id
    where ug.user_id = p_user_id
      and coalesce(ug.hidden, false) = false
      and ug.removed_at is null
  )
  insert into public.game_dust_breakdowns (
    user_id, game_id, game_name, current_dust_score,
    age_score, quality_score, price_score, genre_score,
    playtime_factor, ownership_score,
    playtime_minutes, release_date, header_image, image_url,
    last_calculated
  )
  select p_user_id, c.game_id, c.game_name,
         (c.breakdown->>'totalScore')::integer,
         (c.breakdown->>'ageScore')::integer,
         (c.breakdown->>'qualityScore')::integer,
         (c.breakdown->>'priceScore')::integer,
         (c.breakdown->>'genreScore')::integer,
         (c.breakdown->>'playtimeFactor')::numeric,
         0,
         coalesce(c.playtime_minutes, 0), c.release_date, c.header_image, c.image_url,
         now()
  from calculated c
  on conflict (user_id, game_id) do update set
    game_name = excluded.game_name,
    current_dust_score = excluded.current_dust_score,
    age_score = excluded.age_score,
    quality_score = excluded.quality_score,
    price_score = excluded.price_score,
    genre_score = excluded.genre_score,
    playtime_factor = excluded.playtime_factor,
    playtime_minutes = excluded.playtime_minutes,
    release_date = excluded.release_date,
    header_image = excluded.header_image,
    image_url = excluded.image_url,
    last_calculated = now()
  -- Only rows whose values changed are rewritten. (Rewriting every row on every
  -- refresh left hundreds of dead rows per user per run for the database to
  -- clean up, twice a day for everyone once numbers are kept fresh.)
  where (game_dust_breakdowns.game_name, game_dust_breakdowns.current_dust_score,
         game_dust_breakdowns.age_score, game_dust_breakdowns.quality_score,
         game_dust_breakdowns.price_score, game_dust_breakdowns.genre_score,
         game_dust_breakdowns.playtime_factor, game_dust_breakdowns.playtime_minutes,
         game_dust_breakdowns.release_date, game_dust_breakdowns.header_image,
         game_dust_breakdowns.image_url)
        is distinct from
        (excluded.game_name, excluded.current_dust_score,
         excluded.age_score, excluded.quality_score,
         excluded.price_score, excluded.genre_score,
         excluded.playtime_factor, excluded.playtime_minutes,
         excluded.release_date, excluded.header_image,
         excluded.image_url);
  get diagnostics updated_count = row_count;

  -- The Dust page checks the newest last_calculated to tell whether a refresh
  -- is needed, so mark one row as refreshed now (one row, not all of them).
  update public.game_dust_breakdowns
     set last_calculated = now()
   where id = (select id from public.game_dust_breakdowns
               where user_id = p_user_id order by game_id limit 1);

  return jsonb_build_object('updated_count', updated_count, 'deleted_count', deleted_count);
end;
$$;

-- 2. Top genres: skipped when nothing changed.
create or replace function public.refresh_user_genre_stats(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_temp, public
as $$
declare
  palette text[] := array['#ff6b6b','#f97316','#eab308','#22c55e','#3b82f6','#6366f1',
                          '#a855f7','#ec4899','#06b6d4','#84cc16','#f59e0b','#8b5cf6'];
  total integer;
begin
  select count(*) into total
  from public.user_games ug
  where ug.user_id = p_user_id and coalesce(ug.hidden, false) = false and ug.removed_at is null;

  -- Nothing changed: leave the rows alone (no delete-and-reinsert churn).
  if not exists (
    with fresh as (
      select x.genre as genre_name, x.n as game_count,
             case when total > 0 then round(x.n * 100.0 / total, 1) else 0 end as percentage,
             palette[((x.rk - 1) % 12) + 1] as color_hex
      from (
    select genre, count(*)::integer as n,
           row_number() over (order by count(*) desc, genre) as rk
    from public.user_games ug
    join public.games g on g.id = ug.game_id
    cross join lateral unnest(coalesce(g.genres, '{}')) as genre
    where ug.user_id = p_user_id and coalesce(ug.hidden, false) = false and ug.removed_at is null
    group by genre
      ) x
    ),
    saved as (
      select s.genre_name, s.game_count, s.percentage, s.color_hex
      from public.user_genre_stats s where s.user_id = p_user_id
    )
    (select * from fresh except select * from saved)
    union all
    (select * from saved except select * from fresh)
  ) then
    return;
  end if;

  delete from public.user_genre_stats where user_id = p_user_id;

  insert into public.user_genre_stats (user_id, genre_name, game_count, percentage, color_hex, last_calculated)
  select p_user_id, x.genre, x.n,
         case when total > 0 then round(x.n * 100.0 / total, 1) else 0 end,
         palette[((x.rk - 1) % 12) + 1],
         now()
  from (
    select genre, count(*)::integer as n,
           row_number() over (order by count(*) desc, genre) as rk
    from public.user_games ug
    join public.games g on g.id = ug.game_id
    cross join lateral unnest(coalesce(g.genres, '{}')) as genre
    where ug.user_id = p_user_id and coalesce(ug.hidden, false) = false and ug.removed_at is null
    group by genre
  ) x;
end;
$$;

-- 3. Shelf life: skipped when nothing changed.
create or replace function public.refresh_user_shelf_life(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_temp, public
as $$
begin
  -- Nothing changed: leave the rows alone (no delete-and-reinsert churn).
  if not exists (
    with fresh as (
      select x.game_id, x.release_date,
             extract(year from age(current_date, x.release_date))::integer as years_old,
             x.playtime_minutes, x.rk::integer as shelf_life_rank
      from (
    select ug.game_id, g.release_date, coalesce(ug.playtime_minutes, 0) as playtime_minutes,
           row_number() over (order by g.release_date asc, ug.game_id) as rk
    from public.user_games ug
    join public.games g on g.id = ug.game_id
    where ug.user_id = p_user_id
      and coalesce(ug.hidden, false) = false
      and ug.removed_at is null
      and coalesce(ug.playtime_minutes, 0) < 30
      and g.release_date is not null
      and g.release_date <= current_date
      ) x
      where x.rk <= 50
    ),
    saved as (
      select s.game_id, s.release_date, s.years_old, s.playtime_minutes, s.shelf_life_rank
      from public.user_shelf_life s where s.user_id = p_user_id
    )
    (select * from fresh except select * from saved)
    union all
    (select * from saved except select * from fresh)
  ) then
    return;
  end if;

  delete from public.user_shelf_life where user_id = p_user_id;

  insert into public.user_shelf_life (user_id, game_id, release_date, years_old, playtime_minutes, shelf_life_rank, last_calculated)
  select p_user_id, x.game_id, x.release_date,
         extract(year from age(current_date, x.release_date))::integer,
         x.playtime_minutes, x.rk, now()
  from (
    select ug.game_id, g.release_date, coalesce(ug.playtime_minutes, 0) as playtime_minutes,
           row_number() over (order by g.release_date asc, ug.game_id) as rk
    from public.user_games ug
    join public.games g on g.id = ug.game_id
    where ug.user_id = p_user_id
      and coalesce(ug.hidden, false) = false
      and ug.removed_at is null
      and coalesce(ug.playtime_minutes, 0) < 30
      and g.release_date is not null
      and g.release_date <= current_date
  ) x
  where x.rk <= 50;
end;
$$;

-- 4. Logs that grew forever: Steam call logs (the admin stats only look at the
-- last 24 hours) and the scheduled jobs' run history (about 450 rows a day now).
create or replace function public.prune_old_logs()
returns jsonb
language plpgsql
security definer
set search_path = pg_temp, public
as $$
declare
  call_logs integer := 0;
  job_runs integer := 0;
begin
  delete from public.steam_call_logs where created_at < now() - interval '30 days';
  get diagnostics call_logs = row_count;
  delete from cron.job_run_details where end_time < now() - interval '7 days';
  get diagnostics job_runs = row_count;
  return jsonb_build_object('steam_call_logs', call_logs, 'job_run_details', job_runs);
end;
$$;
revoke execute on function public.prune_old_logs() from public, anon, authenticated;
grant execute on function public.prune_old_logs() to service_role;

-- 5. Prune once a day, at 2:17 AM UTC (6:17 PM Pacific), clear of the other jobs.
select cron.schedule('prune-old-logs', '17 2 * * *', $job$ select public.prune_old_logs(); $job$);

-- 6. And once now.
select public.prune_old_logs() as pruned;
```

Expected: the last result is `pruned` with two counts. If Supabase shows the RLS prompt, choose the option that runs the query as written.

## 3. A day later

Run step 1 again. Dead rows on `game_dust_breakdowns` should stay low, and the database size should hold steady.

## 4. Reclaim space (done 2026-12-03)

The size check showed 382 MB of the free plan's 500 MB, mostly leftover space from the day's full-table rewrites and from unused indexes.

**Drop unused and duplicate indexes** (index usage counts from `pg_stat_user_indexes`):

```sql
-- Indexes nothing uses, or that another index already covers. Dropping them
-- frees about 31 MB and makes every write to these tables a little cheaper.
-- Reads are unaffected: the queries that look up a user's games use the
-- (user_id, game_id) unique indexes, which stay.

-- Never used (0-1 uses since statistics began):
drop index if exists public.idx_games_categories;             -- 5.0 MB
drop index if exists public.idx_user_games_acquisition_date;  -- 4.2 MB
drop index if exists public.idx_user_games_dust_score;        -- 3.8 MB
drop index if exists public.idx_user_games_hidden;            -- 3.3 MB
drop index if exists public.idx_games_genres;                 -- 2.0 MB
drop index if exists public.idx_games_name;                   -- 1.9 MB

-- Covered by the (user_id, game_id) unique index, which starts with user_id:
drop index if exists public.idx_user_games_user_id;           -- 3.8 MB

-- Same for per-game dust, but only if it really is a plain (user_id) index:
do $$
begin
  if exists (select 1 from pg_indexes
             where schemaname = 'public' and indexname = 'idx_game_dust_breakdowns_user_id'
               and indexdef like '%USING btree (user_id)')
     and exists (select 1 from pg_indexes
                 where schemaname = 'public' and indexname = 'game_dust_breakdowns_user_id_game_id_key') then
    drop index public.idx_game_dust_breakdowns_user_id;     -- 7.1 MB
  end if;
end $$;

select pg_size_pretty(pg_database_size(current_database())) as database_size_now;
```

**Compact the big tables**, one statement per run (`vacuum full` can't share a run), smallest first. Check the size before the last one, because compacting needs room about the size of the table's live data:

```sql
vacuum full public.games;
```

```sql
vacuum full public.user_games;
```

```sql
vacuum full public.game_dust_breakdowns;
```

| | Whole database | `game_dust_breakdowns` | `user_games` | `games` |
| --- | --- | --- | --- | --- |
| Before | 382 MB | 156 MB | 109 MB | 75 MB |
| After | 243 MB | 107 MB | 62 MB | 32 MB |

## Undo

```sql
select cron.unschedule('prune-old-logs');
```

The three functions can go back to their versions in `docs/runbooks/data-c-the-numbers.md`.
