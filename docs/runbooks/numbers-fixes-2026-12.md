# Numbers fixes (December 2026): extras out, tied ranks, store totals

From the numbers audit (`claude/numbers-audit-2026-12-05.md` in the Project).

## What changes

**Demos, soundtracks and test servers no longer count.** A title counts as an extra when its name has one of these words: *demo, public test server, test server, playtest, dedicated server, soundtrack, SDK*. The rule is in one place on each side: `public.is_extra_title()` in the database and `isExtraTitle()` in `src/lib/library-rules.ts`.
- **Out of:** every number (games, unplayed, dust, value, genres, shelf life, Clean Score, the leaderboard), the picker, posters, the bargain bin and featured spots.
- **Still visible:** in the Library list, on the store's shelves and in search, so nothing looks like it went missing.

**Ties share a rank.** Two players with the same score get the same rank, and the next player skips ahead (1, 1, 3). Profiles, "you're ranked #N", the crowns and the arcade all use it.

**"Top played game"** no longer picks a game with no playtime, or an extra.

**Site fixes (no SQL):**
- **Store totals:** TITLES ON FILE, NEVER CHECKED OUT, "You own N games", the lifetime receipt, the Backlog's year counts and the arcade's tally left out hidden games on some lines but not others. Every store number now uses the same counted games as the classic site and the membership card.
- **The arcade's backup dust** (used before the real per-game dust loads) matches the database formula, case for case.
- **Your arcade line** shows the rank and the score from the same snapshot. Before, outside the top 10 the score was live.
- **The membership card:**
  - its surprising stat no longer changes on every visit;
  - game ages use the same calendar dates as Library DNA (a January 1 release was a year off).
- **Library DNA:** Hoarder's dust part reaches 100 at the real maximum (75 per game, not 80).
- **Dust page:**
  - a library where every game has 6+ hours shows 0.00x, not 1.00x;
  - with no per-game rows yet, it shows "calculating" instead of zeros.

**What you'll notice:** total games, unplayed counts and dust drop a little for anyone who owns demos or soundtracks, so some leaderboard positions shift. Players with the same score now show the same rank.

**Edge functions:** none to deploy.

## Order

1. Preview what the rule catches (read-only).
2. Step 2 SQL.
3. Merge, publish.
4. Refresh everyone's numbers (step 4).
5. Checks.

The SQL goes first: the old site keeps working with it, and the new site's numbers match the database from the moment it's published.

## 1. Preview (read-only)

The titles the rule catches, most-owned first. Skim it for real games caught by mistake.

```sql
select g.name, count(*) as owners
from public.user_games ug
join public.games g on g.id = ug.game_id
where ug.removed_at is null
  and g.name ~* '\m(demo|public test server|test server|playtest|dedicated server|soundtrack|sdk)\M'
group by g.name
order by owners desc, g.name
limit 300;
```

How many players it touches, and your own count:

```sql
select count(distinct ug.user_id) as players_with_extras,
       count(*) as library_rows,
       count(*) filter (where ug.user_id = '6acbbe42-a14d-42f1-9866-b29fc8041b22') as yours
from public.user_games ug
join public.games g on g.id = ug.game_id
where ug.removed_at is null
  and coalesce(ug.hidden, false) = false
  and g.name ~* '\m(demo|public test server|test server|playtest|dedicated server|soundtrack|sdk)\M';
```

If a real game shows up in the first list, send me the name before step 2 and I'll narrow the rule.

## 2. The change (SQL)

Run as one block. It changes functions only, and re-ranks the saved leaderboard days. No one's saved numbers change until step 4.

```sql
-- ===== Numbers fixes: extras out of every number, tied ranks =====

-- 1. One rule for extras (src/lib/library-rules.ts isExtraTitle uses the same words).
create or replace function public.is_extra_title(p_name text)
returns boolean
language sql
immutable
parallel safe
set search_path = pg_temp, public
as $$
  select coalesce(p_name ~* '\m(demo|public test server|test server|playtest|dedicated server|soundtrack|sdk)\M', false);
$$;
grant execute on function public.is_extra_title(text) to anon, authenticated, service_role;

-- 2. The main metrics (same as review fixes step 1C, plus: extras don't count).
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
      and not public.is_extra_title(g.name)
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
      and not public.is_extra_title(g.name)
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
      and not public.is_extra_title(g.name)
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
      and not public.is_extra_title(g.name)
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
      and not public.is_extra_title(g.name)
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
    and not public.is_extra_title(g.name);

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
          and not public.is_extra_title(g.name)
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
      and not public.is_extra_title(g.name)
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
          and not public.is_extra_title(g.name)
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
      and not public.is_extra_title(g.name)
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
        and not public.is_extra_title(g.name)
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
      and not public.is_extra_title(g.name)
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
    and not public.is_extra_title(g.name)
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
    and not public.is_extra_title(g.name)
    and ug.playtime_minutes > 0
  order by ug.playtime_minutes desc, ug.game_id
  limit 1;
end;
$$;

-- 8. Ties share a rank (1, 1, 3). Row order on the page is unchanged.
create or replace function public.update_leaderboard_dust_rankings(snapshot_timestamp timestamptz)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.leaderboard_snapshots s
  set ranking = r.rank
  from (
    select id, rank() over (order by dust_score desc) as rank
    from public.leaderboard_snapshots
    where snapshot_date = snapshot_timestamp
  ) r
  where s.id = r.id
    and s.ranking is distinct from r.rank;
end;
$$;

create or replace function public.update_leaderboard_clean_rankings(snapshot_timestamp timestamptz)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.leaderboard_snapshots s
  set clean_ranking = r.rank
  from (
    select id, rank() over (order by clean_score desc) as rank
    from public.leaderboard_snapshots
    where snapshot_date = snapshot_timestamp
  ) r
  where s.id = r.id
    and s.clean_ranking is distinct from r.rank;
end;
$$;

-- 9. Re-rank the saved days the same way, so tonight's arrows compare like with like.
update public.leaderboard_snapshots s
set ranking = r.dust_rank,
    clean_ranking = r.clean_rank
from (
  select id,
         rank() over (partition by snapshot_date order by dust_score desc) as dust_rank,
         rank() over (partition by snapshot_date order by clean_score desc) as clean_rank
  from public.leaderboard_snapshots
) r
where s.id = r.id
  and (s.ranking is distinct from r.dust_rank or s.clean_ranking is distinct from r.clean_rank);

with dates as (
  select distinct snapshot_date from public.leaderboard_snapshots
),
prev as (
  select d.snapshot_date,
         (select max(d2.snapshot_date) from dates d2 where d2.snapshot_date < d.snapshot_date) as prev_date
  from dates d
),
calc as (
  select s.id, ps.ranking as prev_rank
  from public.leaderboard_snapshots s
  join prev p on p.snapshot_date = s.snapshot_date
  left join public.leaderboard_snapshots ps
    on ps.user_id = s.user_id and ps.snapshot_date = p.prev_date
)
update public.leaderboard_snapshots s
set previous_ranking = c.prev_rank,
    rank_change = case when c.prev_rank is null then null else c.prev_rank - s.ranking end
from calc c
where s.id = c.id;
```

Expected: "Success. No rows returned". If Supabase shows the RLS prompt, choose the option that runs the query as written.

## 3. Merge, publish

1. Merge the pull request.
2. Publish (Publish → Update). No edge functions to deploy.

## 4. Refresh everyone's numbers

Today's leaderboard first (about 5–20 seconds). It recalculates every player on the board, then re-snapshots and re-ranks today:

```sql
select public.take_leaderboard_snapshot();
```

Expected: `{"success": true, "processed": <about 38>, ...}`.

Then mark everyone else's saved numbers as due. The 10-minute job recalculates them, 40 at a time, so everyone is current within about two hours:

```sql
update public.user_metrics
   set last_calculated = now() - interval '13 hours'
 where last_calculated < now() - interval '5 minutes';
```

Expected: "Success", with a row count of a few hundred (everyone not on the leaderboard).

## 5. Checks (read-only)

Right after step 4, your own numbers:

```sql
select total_games, unplayed_games, total_dust_score, calculation_version
from public.user_metrics
where user_id = '6acbbe42-a14d-42f1-9866-b29fc8041b22';
```

Expected: `calculation_version` = 5, and `total_games` = your old count minus `yours` from step 1.

Ties on today's board:

```sql
select ranking, dust_score, count(*) as players
from public.leaderboard_snapshots
where snapshot_date = (select max(snapshot_date) from public.leaderboard_snapshots)
group by ranking, dust_score
having count(*) > 1
order by ranking;
```

Expected: any tied players share one `ranking` (an empty result just means no ties).

After about two hours, how many players still have old numbers (should be 0):

```sql
select count(*) as players_on_old_rules
from public.user_metrics m
where exists (select 1 from public.user_games ug where ug.user_id = m.user_id)
  and coalesce(m.calculation_version, 0) < 5;
```

## Undo

- **Step 2:** re-run the function blocks from `docs/runbooks/review-fixes-2026-12.md` (step 1C), `docs/runbooks/data-c-the-numbers.md` (spending, profile lookups), `docs/runbooks/space-follow-up.md` (genres, shelf life, per-game dust) and `docs/runbooks/data-b-leaderboard-ranks.md` (ranks). Then step 4 again. `is_extra_title` can stay.
- **The site:** revert the pull request and publish.
