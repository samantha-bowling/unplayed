# Software is not a game (Dec 2026)

**Software no longer counts.** Wallpaper Engine, RPG Maker, Blender, 3DMark, mod loaders and other tools that Steam lists like games are left out of every number and the picker, the same way extras (demos, soundtracks, test servers) are since the numbers fixes. They still show in the library list and on the store's shelves.

**The rule:** in a game's top 5 Steam tags (Steam orders tags by player votes), one of *Software, Utilities, Benchmark, Software Training*; or *Game Development* without a play tag (*Management, Simulation, Economy, Building, Sandbox, Strategy, Board Game, Tabletop, Action, Puzzle*). So RPG Maker and Godot are software, while Mad Games Tycoon 2, City Game Studio, Gamecraft, s&box and Tabletopia stay games. "Design & Illustration" alone doesn't count (House Flipper, SuchArt! and Builder Simulator carry it and are games). One place on each side: `public.is_software_tags()` / `public.is_not_a_game()` in the database, `isSoftwareTags()` / `isNotAGame()` in `src/lib/library-rules.ts`.

Checked against the whole catalog (2026-12-06): about 400 games, under 1% of owned copies. Sam's preview of the first rule caught games about making games (Mad Games Tycoon 2, City Game Studio, Gamecraft) and platforms (s&box, Tabletopia) through "Game Development"; the play-tag exception keeps them in.

Run each step in the Supabase SQL editor, one at a time.

## 1. Preview (read-only)

```sql
-- Read-only: what the software rule takes out. One row per title, most-owned first.
select g.name, count(distinct ug.user_id) as owners, array_to_string(g.tags[1:5], ', ') as top_tags
from public.user_games ug
join public.games g on g.id = ug.game_id
where ug.removed_at is null
  and coalesce(ug.hidden, false) = false
  and not public.is_extra_title(g.name)
  and (
    exists (select 1 from unnest(g.tags[1:5]) as t
            where lower(btrim(t)) = any (array['software','utilities','benchmark','software training']))
    or (exists (select 1 from unnest(g.tags[1:5]) as t where lower(btrim(t)) = 'game development')
        and not exists (select 1 from unnest(g.tags[1:5]) as t
                        where lower(btrim(t)) = any (array['management','simulation','economy','building','sandbox','strategy','board game','tabletop','action','puzzle'])))
  )
group by g.name, g.tags
order by owners desc, g.name
limit 60;
```

Skim for a real game. If one shows up, stop: the rule needs narrowing in both places first.

## 2. The functions

Adds the two rule functions and re-creates the functions from `numbers-fixes-2026-12.md` step 2 (main metrics, spending, genres, shelf life, per-game dust, public dustiest / top played) with every `not public.is_extra_title(g.name)` changed to `not public.is_not_a_game(g.name, g.tags)`. Nothing else in them changes, and nobody's saved numbers change until step 4. The current site keeps working with it.

```sql
-- ===== Software is not a game: left out of every number, like extras =====

-- 1. The software rule (src/lib/library-rules.ts isSoftwareTags uses the same lists), on the
--    game's top 5 Steam tags (Steam orders tags by votes): Software, Utilities, Benchmark or
--    Software Training; or Game Development without a play tag (so RPG Maker is software,
--    Mad Games Tycoon 2 and s&box are games).
create or replace function public.is_software_tags(p_tags text[])
returns boolean
language sql
immutable
set search_path = pg_temp, public
as $$
  with top as (select lower(btrim(t)) as t from unnest(p_tags[1:5]) as t)
  select coalesce(
    (select bool_or(t = any (array['software','utilities','benchmark','software training'])) from top)
    or (
      (select bool_or(t = 'game development') from top)
      and not coalesce((select bool_or(t = any (array['management','simulation','economy','building','sandbox','strategy','board game','tabletop','action','puzzle'])) from top), false)
    ),
    false)
$$;

-- 2. Not a game = an extra by title (demo, soundtrack, test server...) or software by tags.
create or replace function public.is_not_a_game(p_name text, p_tags text[])
returns boolean
language sql
immutable
set search_path = pg_temp, public
as $$
  select public.is_extra_title(p_name) or public.is_software_tags(p_tags)
$$;

grant execute on function public.is_software_tags(text[]) to anon, authenticated, service_role;
grant execute on function public.is_not_a_game(text, text[]) to anon, authenticated, service_role;

-- 3. The functions from the numbers fixes (Dec 2026), unchanged except that every
--    "not public.is_extra_title(g.name)" is now "not public.is_not_a_game(g.name, g.tags)".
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
      and not public.is_not_a_game(g.name, g.tags)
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
      and not public.is_not_a_game(g.name, g.tags)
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
    select avg(ug.playtime_minutes) as avg_minutes
    from public.user_games ug
    join public.games g on g.id = ug.game_id
    where ug.user_id = p_user_id
      and coalesce(ug.hidden, false) = false
      and ug.removed_at is null
      and not public.is_not_a_game(g.name, g.tags)
      and ug.playtime_minutes > 0
  ) s;

  clean_score := diversity_score + recency_score + backlog_conversion_score + session_depth_score;
  clean_score_tier := case
    when clean_score >= 90 then 'pristine'
    when clean_score >= 75 then 'dust-free'
    when clean_score >= 50 then 'clean'
    when clean_score >= 25 then 'needs-wipe'
    else 'dusty'
  end;

  -- Clean streak: days in a row, ending today or yesterday (UTC), with at least
  -- one counted game last played that day.
  with days as (
    select distinct (ug.last_played_date at time zone 'utc')::date as d
    from public.user_games ug
    join public.games g on g.id = ug.game_id
    where ug.user_id = p_user_id
      and coalesce(ug.hidden, false) = false
      and ug.removed_at is null
      and not public.is_not_a_game(g.name, g.tags)
      and coalesce(ug.playtime_minutes, 0) > 0
      and ug.last_played_date >= now() - interval '400 days'
      and ug.last_played_date <= now() + interval '1 day'
  ), runs as (
    select d, d + (row_number() over (order by d desc))::integer as run_key
    from days
  )
  select coalesce(count(*), 0)::integer into clean_streak
  from runs
  where run_key = (select r.run_key from runs r order by r.d desc limit 1)
    and (select max(x.d) from days x) >= (now() at time zone 'utc')::date - 1;

  insert into public.user_metrics (
    user_id, total_games, unplayed_games, played_games,
    total_dust_score, average_dust_score, clean_score, clean_score_tier, clean_streak,
    total_library_value_cents, unplayed_value_cents, total_playtime_hours,
    recently_played_count, last_calculated, calculation_version
  ) values (
    p_user_id, total_games, unplayed_games, played_games,
    total_dust_score, avg_dust_score, clean_score, clean_score_tier, clean_streak,
    total_library_value_cents, unplayed_value_cents, total_playtime_hours,
    recently_played_count, now(), 5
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
    'calculation_version', 5
  );
end;
$$;

-- 3. Spending (data batch C, plus: extras don't count).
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
      and not public.is_not_a_game(g.name, g.tags)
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

-- 4. Top genres (space follow-up, plus: extras don't count).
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
  join public.games g on g.id = ug.game_id
  where ug.user_id = p_user_id and coalesce(ug.hidden, false) = false and ug.removed_at is null
    and not public.is_not_a_game(g.name, g.tags);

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
          and not public.is_not_a_game(g.name, g.tags)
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
      and not public.is_not_a_game(g.name, g.tags)
    group by genre
  ) x;
end;
$$;

-- 5. Shelf life (space follow-up, plus: extras don't count).
create or replace function public.refresh_user_shelf_life(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_temp, public
as $$
begin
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
          and not public.is_not_a_game(g.name, g.tags)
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
      and not public.is_not_a_game(g.name, g.tags)
      and coalesce(ug.playtime_minutes, 0) < 30
      and g.release_date is not null
      and g.release_date <= current_date
  ) x
  where x.rk <= 50;
end;
$$;

-- 6. Per-game dust on the Dust page (space follow-up, plus: extras don't count).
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
  -- Drop breakdowns for games that are gone, hidden, removed or extras.
  delete from public.game_dust_breakdowns gdb
  where gdb.user_id = p_user_id
    and not exists (
      select 1 from public.user_games ug
      join public.games g on g.id = ug.game_id
      where ug.user_id = p_user_id and ug.game_id = gdb.game_id
        and coalesce(ug.hidden, false) = false
        and ug.removed_at is null
        and not public.is_not_a_game(g.name, g.tags)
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
      and not public.is_not_a_game(g.name, g.tags)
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

  update public.game_dust_breakdowns
     set last_calculated = now()
   where id = (select id from public.game_dust_breakdowns
               where user_id = p_user_id order by game_id limit 1);

  return jsonb_build_object('updated_count', updated_count, 'deleted_count', deleted_count);
end;
$$;

-- 7. Profile lookups: no extras; top played needs some playtime.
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
  join public.games g on g.id = gdb.game_id
  where gdb.user_id = p_user_id
    and coalesce(ug.hidden, false) = false
    and ug.removed_at is null
    and not public.is_not_a_game(g.name, g.tags)
  order by gdb.current_dust_score desc, gdb.game_id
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
    and not public.is_not_a_game(g.name, g.tags)
    and ug.playtime_minutes > 0
  order by ug.playtime_minutes desc, ug.game_id
  limit 1;
end;
$$;

-- 8. Ties share a rank (1, 1, 3). Row order on the page is unchanged.
```

Expected: "Success. No rows returned". If Supabase shows the RLS prompt, choose the option that runs the query as written.

## 3. Merge, publish

Merge the pull request and publish. No edge functions.

## 4. Refresh everyone's numbers

```sql
select public.take_leaderboard_snapshot();

update public.user_metrics
   set last_calculated = now() - interval '13 hours'
 where last_calculated < now() - interval '5 minutes';
```

The first line refreshes today's leaderboard (expect `success: true` and `processed` about the number of players on the board). The second marks everyone else's numbers due; the 10-minute job catches them up within about 2 hours.

## 5. Check (read-only)

```sql
-- Read-only. 1) Your software, now left out of your numbers. 2) Players still on the old numbers (should reach 0 within ~2 hours of step 4).
select 'yours, left out' as what, g.name as detail
from public.user_games ug
join public.games g on g.id = ug.game_id
where ug.user_id = '6acbbe42-a14d-42f1-9866-b29fc8041b22'
  and ug.removed_at is null
  and public.is_software_tags(g.tags)
union all
select 'players not recalculated since step 4', count(*)::text
from public.user_metrics
where last_calculated < now() - interval '13 hours' + interval '1 minute';
```

## Undo

Re-run `numbers-fixes-2026-12.md` step 2 (the functions without the software rule), then step 4 here. The two new functions can stay.
