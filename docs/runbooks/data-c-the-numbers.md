# Data batch C runbook: one set of rules for every number

**Why:** the same idea ("unplayed", "total games", "library value", a game's dust) was calculated in several places with different rules, so pages disagreed. Several numbers also never updated:

- **Frozen tables:** top genres and shelf life hadn't been recalculated by anything since they were first filled.
- **Dust kept its first guess:** a game's dust was set before its price and release date were known, and never rescored.
- **Stale leaderboard:** the nightly snapshot used whatever metrics were last saved.

**The rules from now on** (database and app, together; the app's copy is `src/lib/library-rules.ts`):

| | Rule |
| --- | --- |
| Counted | Not hidden, and still in the Steam library. Hidden and removed games are left out of every number and the picker. |
| Unplayed | Under 30 minutes of playtime. |
| Dust | Unplayed games score in full. Played games fade: 30 min–2 h 60%, 2–6 h 30%, **6 h+ no dust**. |
| Unknown price | Scores the middle tier (8 of 15), not the free-game tier. |
| Unknown release date | Scores the middle (15 of 30). |
| Coming soon | No age points. |
| Library value | List price (Steam's latest pre-discount price), never today's sale price. |
| Removed games | Games no longer in your Steam library are marked removed on the next import and left out, not deleted. They come back if they reappear. |

**What also changes:**
- **Dust is always current:** it's rescored when a game's details arrive, and again every night for anything whose score changed (games ageing, coming-soon games releasing).
- **One refresh updates everything:** recalculating metrics also refreshes spending, top genres and shelf life, so they never drift apart. Hiding a game or marking it played recalculates them straight away.
- **The nightly leaderboard job recalculates first:** it updates everyone's numbers, then takes the snapshot.
- **"You saved $X from sales" goes away.** Steam never tells us what someone actually paid, so that number was a guess based on today's prices.

**What you'll notice:**
- **Dust totals drop,** often a lot, for anyone who plays their games. Leaderboard positions shift accordingly.
- **Unplayed counts go up slightly:** games with 1–29 minutes are now unplayed.
- **Top genres and shelf life update** for the first time in a long while.

**Your time:** about 15 minutes, plus a check-back after ~30 minutes. Step 2 goes first: the new app code expects the new `removed_at` column.

Run every SQL block in the Supabase **SQL Editor**, one at a time.

---

## 1. Before (read-only)

```sql
select
  (select count(*) from public.user_games) as library_rows,
  (select count(distinct user_id) from public.user_games) as users_with_games,
  (select count(*) from public.user_games where hidden) as hidden_rows,
  (select column_default is not null from information_schema.columns
    where table_schema = 'public' and table_name = 'user_genre_stats' and column_name = 'id') as genre_id_has_default,
  (select column_default is not null from information_schema.columns
    where table_schema = 'public' and table_name = 'user_shelf_life' and column_name = 'id') as shelf_id_has_default;
```

Expected: both `…_has_default` columns are `true`. If either is `false`, send me the row before continuing. Note `library_rows` too.

Your own numbers, to compare afterwards:

```sql
select total_games, unplayed_games, played_games, total_dust_score,
       total_library_value_cents / 100.0 as library_value_dollars
from public.user_metrics
where user_id = '6acbbe42-a14d-42f1-9866-b29fc8041b22';
```

## 2. The change

Run as one block. The editor runs it as a single transaction: if any line fails, none of it is applied. It changes functions and adds one column. No numbers change until the catch-up in step 3.

```sql
-- ===== Data batch C: one set of rules for every number =====
-- Rules (same as src/lib/library-rules.ts):
--   counted  = not hidden and still in the Steam library (removed_at is null)
--   unplayed = under 30 minutes (no playtime counts as 0)
--   library value = list price (not today's sale price)

-- 1. Games no longer in the Steam library: kept, marked, left out of numbers.
alter table public.user_games add column if not exists removed_at timestamptz;

-- 2. Dust score per game.
--    - Unplayed (under 30 min): full score. Played games fade: 30 min-2 h 60%,
--      2-6 h 30%, 6 h+ no dust at all.
--    - Unknown price scores the middle tier (8 of 15), not the free-game tier.
--    - Unknown release date: middle (15 of 30). Coming soon: no age points.
create or replace function public.calculate_enhanced_dust_score(
  release_date date,
  playtime_minutes integer,
  price_cents integer default 0,
  genres text[] default '{}'::text[],
  metacritic_score integer default null::integer
)
returns jsonb
language plpgsql
set search_path = pg_temp, public
as $$
declare
  age_score integer;
  quality_score integer;
  price_score integer;
  genre_score integer;
  playtime_factor numeric;
  total_score integer;
begin
  age_score := case
    when release_date is null then 15
    when release_date > current_date then 0
    when release_date < now() - interval '15 years' then 30
    when release_date < now() - interval '10 years' then 25
    when release_date < now() - interval '5 years' then 20
    when release_date < now() - interval '2 years' then 15
    when release_date < now() - interval '1 year' then 10
    else 5
  end;

  quality_score := case
    when metacritic_score is null then 6
    when metacritic_score >= 90 then 20
    when metacritic_score >= 80 then 17
    when metacritic_score >= 70 then 14
    when metacritic_score >= 60 then 10
    else 6
  end;

  price_score := case
    when price_cents is null then 8
    when price_cents >= 6000 then 15
    when price_cents >= 4000 then 12
    when price_cents >= 2000 then 10
    when price_cents >= 1000 then 8
    when price_cents > 0 then 5
    else 2
  end;

  genre_score := case
    when exists (
      select 1 from unnest(coalesce(genres, '{}')) as genre
      where genre ilike any (array['%Strategy%', '%Simulation%', '%RPG%', '%Turn-Based Strategy%', '%Grand Strategy%'])
    ) then 10
    when exists (
      select 1 from unnest(coalesce(genres, '{}')) as genre
      where genre ilike any (array['%Action%', '%Arcade%', '%Racing%', '%Sports%', '%Fighting%'])
    ) then 5
    else 7
  end;

  playtime_factor := case
    when coalesce(playtime_minutes, 0) < 30 then 1.0
    when playtime_minutes < 120 then 0.6
    when playtime_minutes < 360 then 0.3
    else 0
  end;

  total_score := case
    when playtime_factor = 0 then 0
    else greatest(1, least(100, floor((age_score + quality_score + price_score + genre_score) * playtime_factor)))
  end;

  return jsonb_build_object(
    'qualityScore', quality_score,
    'priceScore', price_score,
    'ageScore', age_score,
    'genreScore', genre_score,
    'playtimeFactor', playtime_factor,
    'totalScore', total_score
  );
end;
$$;

-- 3. Scoring a library row: pass the real price (unknown stays unknown).
create or replace function public.update_dust_score()
returns trigger
language plpgsql
set search_path = pg_temp, public
as $$
declare
  g record;
begin
  select release_date, price_cents, genres, metacritic_score
  into g
  from public.games where id = new.game_id;

  new.dust_score := (public.calculate_enhanced_dust_score(
    g.release_date, new.playtime_minutes, g.price_cents, coalesce(g.genres, '{}'), g.metacritic_score
  )->>'totalScore')::integer;
  return new;
end;
$$;

-- 4. Rescore everyone's copy of a game when its details arrive or change.
create or replace function public.rescore_dust_for_game()
returns trigger
language plpgsql
security definer
set search_path = pg_temp, public
as $$
begin
  update public.user_games ug
     set dust_score = s.score
    from (
      select ug2.id,
             (public.calculate_enhanced_dust_score(
               new.release_date, ug2.playtime_minutes, new.price_cents,
               coalesce(new.genres, '{}'), new.metacritic_score
             )->>'totalScore')::integer as score
      from public.user_games ug2
      where ug2.game_id = new.id
    ) s
   where ug.id = s.id
     and ug.dust_score is distinct from s.score;
  return null;
end;
$$;

drop trigger if exists rescore_dust_on_game_change on public.games;
create trigger rescore_dust_on_game_change
  after update of release_date, price_cents, genres, metacritic_score on public.games
  for each row
  when (old.release_date is distinct from new.release_date
     or old.price_cents is distinct from new.price_cents
     or old.genres is distinct from new.genres
     or old.metacritic_score is distinct from new.metacritic_score)
  execute function public.rescore_dust_for_game();

-- 5. Rescore rows whose score changed (rule changes, games aging past a
--    threshold, coming-soon games releasing). Updates at most p_limit rows;
--    returns how many it updated. Run nightly by the leaderboard job.
create or replace function public.rescore_dust_where_changed(p_limit integer default null)
returns integer
language plpgsql
security definer
set search_path = pg_temp, public
set statement_timeout = '120s'
as $$
declare
  n integer;
begin
  with changed as (
    select ug.id,
           (public.calculate_enhanced_dust_score(
             g.release_date, ug.playtime_minutes, g.price_cents,
             coalesce(g.genres, '{}'), g.metacritic_score
           )->>'totalScore')::integer as score,
           ug.dust_score
    from public.user_games ug
    join public.games g on g.id = ug.game_id
  ), todo as (
    select id, score from changed
    where dust_score is distinct from score
    limit p_limit
  )
  update public.user_games ug
     set dust_score = todo.score
    from todo
   where ug.id = todo.id;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.rescore_dust_where_changed(integer) from public, anon, authenticated;
grant execute on function public.rescore_dust_where_changed(integer) to service_role;

-- 6. The admin bulk rescoring functions: same real-price fix.
create or replace function public.recalculate_dust_scores_batch(p_batch_size integer default 5000, p_start_after_id uuid default null::uuid)
returns table(updated_count integer, last_processed_id uuid, complete boolean)
language plpgsql
security definer
set search_path = pg_temp, public
set statement_timeout = '120s'
as $$
declare
  batch_updated integer := 0;
  last_id uuid;
  batch_count integer := 0;
begin
  create temp table _batch_ids on commit drop as
  select ug.id from public.user_games ug
  where (p_start_after_id is null or ug.id > p_start_after_id)
  order by ug.id
  limit p_batch_size;

  select count(*) into batch_count from _batch_ids;
  select bid.id into last_id from _batch_ids bid order by bid.id desc limit 1;

  update public.user_games ug
     set dust_score = (public.calculate_enhanced_dust_score(
           g.release_date, ug.playtime_minutes, g.price_cents, coalesce(g.genres, '{}'), g.metacritic_score
         )->>'totalScore')::integer
    from public.games g
   where g.id = ug.game_id
     and ug.id in (select bid.id from _batch_ids bid);
  get diagnostics batch_updated = row_count;

  return query select batch_updated, last_id, (batch_count < p_batch_size);
end;
$$;

create or replace function public.recalculate_all_dust_scores()
returns table(updated_count integer, total_count integer, message text)
language plpgsql
security definer
set search_path = pg_temp, public
set statement_timeout = '300s'
as $$
declare
  total_records integer := 0;
  updated_records integer := 0;
begin
  select count(*) into total_records from public.user_games;
  updated_records := public.rescore_dust_where_changed(null);
  return query select updated_records, total_records,
    format('Rescored %s of %s games (only changed scores are written)', updated_records, total_records);
end;
$$;

-- 7. Per-game dust shown on the Dust page: counted games only.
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
    last_calculated = now();
  get diagnostics updated_count = row_count;

  return jsonb_build_object('updated_count', updated_count, 'deleted_count', deleted_count);
end;
$$;

-- 8. Top genres (profile, dashboard, Game DNA): counted games, all genres.
--    Nothing had been updating this table.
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
revoke execute on function public.refresh_user_genre_stats(uuid) from public, anon, authenticated;
grant execute on function public.refresh_user_genre_stats(uuid) to service_role;

-- 9. Shelf life: the 50 oldest unplayed counted games by release date
--    (released games only). Nothing had been updating this table either.
create or replace function public.refresh_user_shelf_life(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_temp, public
as $$
begin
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
revoke execute on function public.refresh_user_shelf_life(uuid) from public, anon, authenticated;
grant execute on function public.refresh_user_shelf_life(uuid) to service_role;

-- 10a. List price for library value: Steam's latest pre-discount price from
--      game_prices when known, else the catalog's list price. Null = unknown.
create or replace function public.list_price_cents(p_game_id bigint, p_catalog_price_cents integer)
returns integer
language plpgsql
stable
set search_path = pg_temp, public
as $$
declare
  v integer;
begin
  select public.validate_and_clean_game_price(gp.initial_price_cents) into v
  from public.game_prices gp
  where gp.app_id = p_game_id and gp.initial_price_cents is not null
  order by gp.last_checked desc nulls last
  limit 1;
  return coalesce(v, public.validate_and_clean_game_price(p_catalog_price_cents));
end;
$$;

-- 10. Spending numbers: counted games, unplayed under 30 min, list price.
--     "Saved from sales" needs what the user actually paid, which Steam doesn't
--     tell us, so it's no longer estimated (stored as null).
create or replace function public.upsert_user_spending_metrics_internal(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_temp, public
as $$
declare
  v_total_games integer := 0;
  v_unplayed_games integer := 0;
  v_free_games integer := 0;
  v_paid_games integer := 0;
  v_priced integer := 0;
  v_unpriced integer := 0;
  v_total_cents integer := 0;
  v_unplayed_cents integer := 0;
  v_confidence numeric(3,2) := 0;
begin
  with game_stats as (
    select coalesce(ug.playtime_minutes, 0) < 30 as is_unplayed,
           public.list_price_cents(ug.game_id, g.price_cents) as list_price
    from public.user_games ug
    join public.games g on g.id = ug.game_id
    where ug.user_id = p_user_id
      and coalesce(ug.hidden, false) = false
      and ug.removed_at is null
  ), m as (
    select count(*) as total_count,
           count(*) filter (where is_unplayed) as unplayed_count,
           count(*) filter (where list_price = 0) as free_count,
           count(*) filter (where list_price > 0) as paid_count,
           count(*) filter (where list_price is not null) as priced_count,
           count(*) filter (where list_price is null) as unpriced_count,
           coalesce(sum(list_price), 0) as total_value,
           coalesce(sum(list_price) filter (where is_unplayed), 0) as unplayed_value
    from game_stats
  )
  select total_count, unplayed_count, free_count, paid_count, priced_count, unpriced_count,
         total_value, unplayed_value,
         case when total_count > 0 then round(priced_count::numeric / total_count, 2) else 0 end
  into v_total_games, v_unplayed_games, v_free_games, v_paid_games, v_priced, v_unpriced,
       v_total_cents, v_unplayed_cents, v_confidence
  from m;

  insert into public.user_spending_metrics (
    user_id, total_spent_cents, unplayed_spent_cents, total_saved_cents, unplayed_saved_cents,
    total_games, unplayed_games, free_games, paid_games,
    games_with_price_data, games_missing_price_data, confidence_score, last_calculated
  ) values (
    p_user_id, v_total_cents, v_unplayed_cents, null, null,
    v_total_games, v_unplayed_games, v_free_games, v_paid_games,
    v_priced, v_unpriced, v_confidence, now()
  )
  on conflict (user_id) do update set
    total_spent_cents = excluded.total_spent_cents,
    unplayed_spent_cents = excluded.unplayed_spent_cents,
    total_saved_cents = null,
    unplayed_saved_cents = null,
    total_games = excluded.total_games,
    unplayed_games = excluded.unplayed_games,
    free_games = excluded.free_games,
    paid_games = excluded.paid_games,
    games_with_price_data = excluded.games_with_price_data,
    games_missing_price_data = excluded.games_missing_price_data,
    confidence_score = excluded.confidence_score,
    last_calculated = excluded.last_calculated,
    updated_at = now();

  return jsonb_build_object(
    'total_games', v_total_games,
    'unplayed_games', v_unplayed_games,
    'free_games', v_free_games,
    'paid_games', v_paid_games,
    'games_with_price_data', v_priced,
    'games_missing_price_data', v_unpriced,
    'total_spent_cents', v_total_cents,
    'unplayed_spent_cents', v_unplayed_cents,
    'total_saved_cents', null,
    'unplayed_saved_cents', null,
    'total_spent_dollars', round(v_total_cents::numeric / 100, 2),
    'unplayed_spent_dollars', round(v_unplayed_cents::numeric / 100, 2),
    'confidence_score', v_confidence,
    'currency', 'USD'
  );
end;
$$;

-- 11. The main metrics: counted games, unplayed under 30 min, list price.
--     Also refreshes spending, top genres and shelf life, so every saved number
--     is recalculated together. (Clean-score weights are unchanged.)
create or replace function public.calculate_user_metrics_with_clean_score_internal(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_temp, public
as $$
declare
  total_games integer := 0;
  unplayed_games integer := 0;
  played_games integer := 0;
  total_dust_score integer := 0;
  avg_dust_score numeric := 0;
  total_library_value_cents integer := 0;
  unplayed_value_cents integer := 0;
  total_playtime_hours numeric := 0;
  recently_played_count integer := 0;
  clean_score integer := 0;
  clean_score_tier text := 'dusty';
  clean_streak integer := 0;
  diversity_score integer := 0;
  recency_score integer := 0;
  backlog_conversion_score integer := 0;
  session_depth_score integer := 0;
begin
  with game_stats as (
    select ug.playtime_minutes,
           ug.dust_score,
           coalesce(ug.playtime_minutes, 0) < 30 as is_unplayed,
           public.list_price_cents(ug.game_id, g.price_cents) as list_price,
           ug.last_played_date
    from public.user_games ug
    join public.games g on g.id = ug.game_id
    where ug.user_id = p_user_id
      and coalesce(ug.hidden, false) = false
      and ug.removed_at is null
  )
  select count(*)::integer,
         (count(*) filter (where is_unplayed))::integer,
         (count(*) filter (where not is_unplayed))::integer,
         coalesce(sum(dust_score), 0)::integer,
         case when count(*) > 0 then round(avg(coalesce(dust_score, 0)), 2) else 0 end,
         coalesce(sum(list_price), 0)::integer,
         coalesce(sum(list_price) filter (where is_unplayed), 0)::integer,
         coalesce(sum(playtime_minutes), 0)::numeric / 60,
         (count(*) filter (where last_played_date >= now() - interval '30 days' and playtime_minutes > 0))::integer
  into total_games, unplayed_games, played_games, total_dust_score, avg_dust_score,
       total_library_value_cents, unplayed_value_cents, total_playtime_hours, recently_played_count
  from game_stats;

  -- Diversity (0-15): genre variety in the last 30 days of play.
  select least(15, count(*) * 2) into diversity_score
  from (
    select distinct unnest(g.genres)
    from public.user_games ug
    join public.games g on g.id = ug.game_id
    where ug.user_id = p_user_id
      and coalesce(ug.hidden, false) = false
      and ug.removed_at is null
      and ug.last_played_date >= now() - interval '30 days'
      and ug.playtime_minutes > 0
  ) recent_genres;

  -- Recency (0-30)
  recency_score := case
    when recently_played_count >= 10 then 30
    when recently_played_count >= 5 then 24
    when recently_played_count >= 3 then 18
    when recently_played_count >= 1 then 12
    else 0
  end;

  -- Backlog conversion (0-35): share of the library played (30+ min).
  backlog_conversion_score := case
    when total_games = 0 then 0
    else least(35, round((played_games::numeric / total_games) * 35))
  end;

  -- Session depth (0-20): average playtime of games with any playtime.
  select case
    when avg_minutes >= 300 then 20
    when avg_minutes >= 180 then 16
    when avg_minutes >= 120 then 12
    when avg_minutes >= 60 then 8
    when avg_minutes >= 30 then 4
    else 0
  end into session_depth_score
  from (
    select avg(playtime_minutes) as avg_minutes
    from public.user_games
    where user_id = p_user_id
      and coalesce(hidden, false) = false
      and removed_at is null
      and playtime_minutes > 0
  ) s;

  clean_score := diversity_score + recency_score + backlog_conversion_score + session_depth_score;
  clean_score_tier := case
    when clean_score >= 90 then 'pristine'
    when clean_score >= 75 then 'dust-free'
    when clean_score >= 50 then 'clean'
    when clean_score >= 25 then 'needs-wipe'
    else 'dusty'
  end;

  select coalesce(max(case
    when last_played_date >= now() - interval '7 days' then 7
    when last_played_date >= now() - interval '3 days' then 3
    when last_played_date >= now() - interval '1 day' then 1
    else 0
  end), 0) into clean_streak
  from public.user_games
  where user_id = p_user_id
    and coalesce(hidden, false) = false
    and removed_at is null;

  insert into public.user_metrics (
    user_id, total_games, unplayed_games, played_games,
    total_dust_score, average_dust_score, clean_score, clean_score_tier, clean_streak,
    total_library_value_cents, unplayed_value_cents, total_playtime_hours,
    recently_played_count, last_calculated, calculation_version
  ) values (
    p_user_id, total_games, unplayed_games, played_games,
    total_dust_score, avg_dust_score, clean_score, clean_score_tier, clean_streak,
    total_library_value_cents, unplayed_value_cents, total_playtime_hours,
    recently_played_count, now(), 4
  )
  on conflict (user_id) do update set
    total_games = excluded.total_games,
    unplayed_games = excluded.unplayed_games,
    played_games = excluded.played_games,
    total_dust_score = excluded.total_dust_score,
    average_dust_score = excluded.average_dust_score,
    clean_score = excluded.clean_score,
    clean_score_tier = excluded.clean_score_tier,
    clean_streak = excluded.clean_streak,
    total_library_value_cents = excluded.total_library_value_cents,
    unplayed_value_cents = excluded.unplayed_value_cents,
    total_playtime_hours = excluded.total_playtime_hours,
    recently_played_count = excluded.recently_played_count,
    last_calculated = excluded.last_calculated,
    calculation_version = excluded.calculation_version;

  insert into public.user_clean_score_breakdowns (
    user_id, diversity_score, recency_score, backlog_conversion_score,
    session_depth_score, clean_streak_days, recently_played_count, last_calculated
  ) values (
    p_user_id, diversity_score, recency_score, backlog_conversion_score,
    session_depth_score, clean_streak, recently_played_count, now()
  )
  on conflict (user_id) do update set
    diversity_score = excluded.diversity_score,
    recency_score = excluded.recency_score,
    backlog_conversion_score = excluded.backlog_conversion_score,
    session_depth_score = excluded.session_depth_score,
    clean_streak_days = excluded.clean_streak_days,
    recently_played_count = excluded.recently_played_count,
    last_calculated = excluded.last_calculated;

  -- Everything else that's saved per user, recalculated together. Each is
  -- best-effort so one failing part never blocks the main metrics.
  begin
    perform public.upsert_user_spending_metrics_internal(p_user_id);
  exception when others then
    raise warning 'spending metrics for % failed: %', p_user_id, sqlerrm;
  end;
  begin
    perform public.refresh_user_genre_stats(p_user_id);
  exception when others then
    raise warning 'genre stats for % failed: %', p_user_id, sqlerrm;
  end;
  begin
    perform public.refresh_user_shelf_life(p_user_id);
  exception when others then
    raise warning 'shelf life for % failed: %', p_user_id, sqlerrm;
  end;

  return jsonb_build_object(
    'total_games', total_games,
    'unplayed_games', unplayed_games,
    'played_games', played_games,
    'total_dust_score', total_dust_score,
    'average_dust_score', avg_dust_score,
    'clean_score', clean_score,
    'clean_score_tier', clean_score_tier,
    'clean_streak', clean_streak,
    'total_library_value_cents', total_library_value_cents,
    'unplayed_value_cents', unplayed_value_cents,
    'total_playtime_hours', total_playtime_hours,
    'recently_played_count', recently_played_count,
    'last_calculated', now(),
    'calculation_version', 4
  );
end;
$$;

-- 12. Profile lookups: skip removed games; owners can read their own dustiest
--     game even when their profile is private.
create or replace function public.get_public_dustiest_game(p_user_id uuid)
returns table(game_name text, current_dust_score integer, header_image text)
language plpgsql
stable security definer
set search_path = public, pg_temp
as $$
begin
  -- coalesce: for visitors auth.uid() is null, and a null here would skip the return.
  if not (public.is_profile_public(p_user_id) or coalesce(p_user_id = auth.uid(), false)) then
    return;
  end if;

  return query
  select gdb.game_name, gdb.current_dust_score, gdb.header_image
  from public.game_dust_breakdowns gdb
  join public.user_games ug
    on ug.user_id = gdb.user_id and ug.game_id = gdb.game_id
  where gdb.user_id = p_user_id
    and coalesce(ug.hidden, false) = false
    and ug.removed_at is null
  order by gdb.current_dust_score desc
  limit 1;
end;
$$;

create or replace function public.get_public_top_played_game(p_user_id uuid)
returns table(game_name text, playtime_minutes integer)
language plpgsql
stable security definer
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
    and ug.removed_at is null
  order by ug.playtime_minutes desc nulls last
  limit 1;
end;
$$;
```

Expected: "Success. No rows returned". A notice that a trigger "does not exist, skipping" is normal.

## 3. Start the catch-up job

With about 300,000 library rows, recalculating everyone takes longer than the SQL editor allows, so a temporary job does it in the background, one step a minute:

1. Rescore every game's dust, 50,000 games per run.
2. Recalculate every user's saved numbers (metrics, spending, top genres, shelf life), 40 users per run.
3. Refresh every user's per-game dust (the Dust page), 40 users per run.

```sql
-- One-off catch-up for batch C, run every minute by a temporary job until it
-- reports 'done': rescore dust (50,000 games per run), then recalculate every
-- user's saved numbers (40 users per run), then per-game dust (40 users per run).
create table if not exists public.data_c_breakdowns_done (user_id uuid primary key);
alter table public.data_c_breakdowns_done enable row level security;

create or replace function public.data_c_catch_up()
returns text
language plpgsql
security definer
set search_path = pg_temp, public
set statement_timeout = '170s'
as $$
declare
  n integer;
  u uuid;
  done_metrics integer := 0;
  done_breakdowns integer := 0;
begin
  n := public.rescore_dust_where_changed(50000);
  if n > 0 then
    return format('rescored %s games', n);
  end if;

  for u in
    select x.user_id from (select distinct user_id from public.user_games) x
    where not exists (
      select 1 from public.user_metrics m
      where m.user_id = x.user_id and m.calculation_version = 4
    )
    limit 40
  loop
    perform public.calculate_user_metrics_with_clean_score_internal(u);
    done_metrics := done_metrics + 1;
  end loop;
  if done_metrics > 0 then
    return format('recalculated numbers for %s users', done_metrics);
  end if;

  for u in
    select x.user_id from (select distinct user_id from public.user_games) x
    where not exists (select 1 from public.data_c_breakdowns_done d where d.user_id = x.user_id)
    limit 40
  loop
    perform public.refresh_user_dust_breakdowns_internal(u);
    insert into public.data_c_breakdowns_done (user_id) values (u) on conflict do nothing;
    done_breakdowns := done_breakdowns + 1;
  end loop;
  if done_breakdowns > 0 then
    return format('refreshed per-game dust for %s users', done_breakdowns);
  end if;

  return 'done';
end;
$$;
revoke execute on function public.data_c_catch_up() from public, anon, authenticated;

select cron.schedule('data-c-catch-up', '* * * * *', $job$ select public.data_c_catch_up(); $job$);
```

Expected: one row with the job's id.

## 4. Ship the code (while it runs)

1. Merge the pull request.
2. In Lovable, deploy **`import-library`** and **`calculate-leaderboard-rankings`**.
3. Publish (Publish → Update).

## 5. Watch progress

```sql
select
  (select count(*) from public.user_metrics where calculation_version = 4) as users_recalculated,
  (select count(distinct user_id) from public.user_games) as users_total,
  (select count(*) from public.data_c_breakdowns_done) as dust_pages_refreshed;
```

For the first few minutes both counts stay at 0 while dust is rescored. Then `users_recalculated` climbs to `users_total`, then `dust_pages_refreshed` does. Expect about 30 minutes in all.

If a count stops moving for more than 5 minutes, check the job:

```sql
select start_time, status, left(return_message, 120) as message
from cron.job_run_details d join cron.job j using (jobid)
where j.jobname = 'data-c-catch-up'
order by start_time desc
limit 3;
```

`succeeded` is fine. Anything else: send me the rows.

## 6. When both counts equal `users_total`: clean up

```sql
select cron.unschedule('data-c-catch-up');
drop function if exists public.data_c_catch_up();
drop table if exists public.data_c_breakdowns_done;
```

## 7. Check

Your numbers again (the second query in step 1), once the catch-up is done. Expected: `unplayed_games` the same or a little higher, `total_dust_score` lower.

On the site:

- **Home:** the unplayed count and dust match your profile.
- **Library › Overview:** the totals and bars agree.
- **Spend:** "Top 3 expensive unplayed" shows list prices, and there's no "You saved…" line.
- **Profile:** top genre is current.
- Hide a game in **Library › Games**, then reload Home: the counts drop by one if it was unplayed.

**Tonight:** the leaderboard job recalculates everyone before the snapshot. Tomorrow, check that it ran:

```sql
select created, status_code, left(content::text, 160) as response
from net._http_response
order by created desc
limit 5;
```

Look for a 200 from around midnight UTC (4 PM Pacific).

---

## Undo

The function changes can be reverted from the 2026-12-03 export: `calculate_enhanced_dust_score`, `update_dust_score`, `refresh_user_dust_breakdowns_internal`, the two `…_internal` metrics functions, `get_public_dustiest_game`, `get_public_top_played_game` and `recalculate_*`. Then:

```sql
drop trigger if exists rescore_dust_on_game_change on public.games;
```

Then put the old scores back with `select public.rescore_dust_where_changed(50000);`, repeated until it returns 0. The `removed_at` column can stay; it's harmless when nothing sets it.
