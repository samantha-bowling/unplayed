# Runbook: Tonight's Pick on the front page, from the floor's shelf (December 2026)

The signed-out front page now has the real Tonight's Pick (board *FrontPicker*, option B): the same picker members get, drawing from **the floor's shelf**, the games members own most and have opened least. A signed-out visitor can't read `user_games`, so this adds one read-only function that returns game facts and counts only, never who owns what.

- A game shows only when **5 or more members** own it.
- Counted the way every number is: not hidden, still in the Steam library, not an extra or software (`public.is_not_a_game`), already released.
- "Sealed" = under 30 minutes played.
- The top **300** by how many members still have it sealed.

Until step 2 runs, the page shows the sample shelf (made-up games) instead.

Run each block in the Supabase SQL Editor, one at a time.

## 1. Preview (read-only)

The same query the function will run, to check the list and how long it takes:

```sql
explain analyze
with per_game as (
    select ug.game_id,
           count(*) as owners,
           count(*) filter (where coalesce(ug.playtime_minutes, 0) < 30) as sealed
    from public.user_games ug
    where coalesce(ug.hidden, false) = false
      and ug.removed_at is null
    group by ug.game_id
    having count(*) >= 5
  )
  select g.id::bigint, g.name::text, g.genres, g.tags, g.release_date::date, g.metacritic_score::integer,
         g.header_image::text, g.library_capsule::text, p.owners, p.sealed
  from per_game p
  join public.games g on g.id = p.game_id
  where p.sealed > 0
    and not public.is_not_a_game(g.name, g.tags)
    and (g.release_date is null or g.release_date::date <= current_date)
  order by p.sealed desc, p.owners desc, g.id
  limit 300;
```

Look at the last line, **Execution Time**. Under about 300 ms is fine (each visitor's browser asks once, then keeps it for an hour). Tell me if it's much more; a saved table refreshed every hour is the fallback.

Then the list itself, top 20:

```sql
select name, owners, sealed, round(100.0 * sealed / owners) as pct_sealed, metacritic_score
from (
  with per_game as (
    select ug.game_id,
           count(*) as owners,
           count(*) filter (where coalesce(ug.playtime_minutes, 0) < 30) as sealed
    from public.user_games ug
    where coalesce(ug.hidden, false) = false
      and ug.removed_at is null
    group by ug.game_id
    having count(*) >= 5
  )
  select g.id::bigint, g.name::text, g.genres, g.tags, g.release_date::date, g.metacritic_score::integer,
         g.header_image::text, g.library_capsule::text, p.owners, p.sealed
  from per_game p
  join public.games g on g.id = p.game_id
  where p.sealed > 0
    and not public.is_not_a_game(g.name, g.tags)
    and (g.release_date is null or g.release_date::date <= current_date)
  order by p.sealed desc, p.owners desc, g.id
  limit 20
) s;
```

Skim it for anything that isn't a game (software or an extra the rules missed).

## 2. Add the function

```sql
-- The front page's Tonight's Pick for visitors: games members own most and have opened least.
-- Game facts and counts only (no user ids or names). A game shows only when 5+ members own it,
-- counted the way every number is (not hidden, still in the Steam library, not an extra or software,
-- already released); "sealed" = under 30 minutes played. Top 300 by how many members still have it sealed.
create or replace function public.get_floor_shelf()
returns table (
  id bigint,
  name text,
  genres text[],
  tags text[],
  release_date date,
  metacritic_score integer,
  header_image text,
  library_capsule text,
  owners bigint,
  sealed bigint
)
language sql
stable
security definer
set search_path = pg_temp, public
as $$
  with per_game as (
    select ug.game_id,
           count(*) as owners,
           count(*) filter (where coalesce(ug.playtime_minutes, 0) < 30) as sealed
    from public.user_games ug
    where coalesce(ug.hidden, false) = false
      and ug.removed_at is null
    group by ug.game_id
    having count(*) >= 5
  )
  select g.id::bigint, g.name::text, g.genres, g.tags, g.release_date::date, g.metacritic_score::integer,
         g.header_image::text, g.library_capsule::text, p.owners, p.sealed
  from per_game p
  join public.games g on g.id = p.game_id
  where p.sealed > 0
    and not public.is_not_a_game(g.name, g.tags)
    and (g.release_date is null or g.release_date::date <= current_date)
  order by p.sealed desc, p.owners desc, g.id
  limit 300
$$;

revoke all on function public.get_floor_shelf() from public;
grant execute on function public.get_floor_shelf() to anon, authenticated;
```

Expect "Success. No rows returned".

## 3. Check (read-only)

```sql
select count(*) as games, min(owners) as fewest_owners, max(sealed) as most_sealed
from public.get_floor_shelf();
```

```sql
select has_function_privilege('anon', 'public.get_floor_shelf()', 'execute') as visitors_can_run,
       has_function_privilege('public', 'public.get_floor_shelf()', 'execute') as everyone_can_run;
```

Expect: `games` near 300 (fewer is fine; under 30 and the page keeps the sample shelf), `fewest_owners` 5 or more; `visitors_can_run` true, `everyone_can_run` false.

## 4. Merge and publish

No edge functions. The reasons (GIVE ME A REASON) use `fetch-steam-reviews`, which already works signed out.

## Undo

```sql
drop function if exists public.get_floor_shelf();
```

The page goes back to the sample shelf when the function is missing.
