> **Superseded 2026-12-08:** the shelf now uses Steam ratings instead of Metacritic; see `floor-shelf-ratings-2026-12.md`. The function block below is the undo.

# Runbook: Tonight's Pick on the front page, from the floor's shelf (December 2026)

The signed-out front page now has the real Tonight's Pick (board *FrontPicker*, option B): the same picker members get, drawing from **the floor's shelf**, the games members own most and have opened least. A signed-out visitor can't read `user_games`, so the shelf is worked out by the database and handed out as game facts and counts only, never who owns what.

- A game shows only when **5 or more members** own it.
- It needs a **Metacritic score** (a reviewed release). Steam drops freebies into libraries with other games (Half-Life Deathmatch: Source, Team Fortress Classic, ARK: Survival Of The Fittest, beta branches like Starbound - Unstable); they topped the first preview and sell nothing.
- Counted the way every number is: not hidden, still in the Steam library, not an extra or software (`public.is_not_a_game`), already released.
- "Sealed" = under 30 minutes played.
- The top **300** by how many members still have it sealed.

Working it out reads every library row (about 8 s live on 2026-12-07), so it's **saved in a table and refreshed every hour** by a scheduled job; visitors read the saved copy (milliseconds). Nobody but the database can read the table or run the refresh.

Until step 3 runs, the page shows the sample shelf (made-up games) instead.

Run each block in the Supabase SQL Editor, one at a time.

## 1. Preview (read-only)

(First run, 2026-12-07, before the Metacritic rule: the top 20 was mostly bundled freebies.)

The top 20, as the refresh will work them out. Skim it for anything that isn't a game (software or an extra the rules missed). It takes a few seconds.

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
       and count(*) filter (where coalesce(ug.playtime_minutes, 0) < 30) > 0
  ), candidates as (
    select p.owners, p.sealed, g.id, g.name, g.genres, g.tags, g.release_date, g.metacritic_score, g.header_image, g.library_capsule
    from per_game p
    join public.games g on g.id = p.game_id
    where g.metacritic_score is not null
    order by p.sealed desc, p.owners desc, g.id
    limit 1000
  )
  select c.id::bigint, c.name::text, c.genres, c.tags, c.release_date::date, c.metacritic_score::integer,
         c.header_image::text, c.library_capsule::text, c.owners, c.sealed
  from candidates c
  where not public.is_not_a_game(c.name, c.tags)
    and (c.release_date is null or c.release_date::date <= current_date)
  order by c.sealed desc, c.owners desc, c.id
  limit 20
) s;
```

## 2. Add the table and the two functions

```sql
-- The floor's shelf, saved: refreshed every hour by refresh_floor_shelf(), read by get_floor_shelf().
create table if not exists public.floor_shelf (
  id bigint primary key,
  name text not null,
  genres text[],
  tags text[],
  release_date date,
  metacritic_score integer,
  header_image text,
  library_capsule text,
  owners bigint not null,
  sealed bigint not null,
  refreshed_at timestamptz not null default now()
);
alter table public.floor_shelf enable row level security;
revoke all on table public.floor_shelf from anon, authenticated;

-- Rebuilds the shelf: games owned by 5+ members (not hidden, still in the library) that have a Metacritic
-- score (a reviewed release: keeps out the freebies bundled with other games), the 1,000 with the most
-- members still sealed (under 30 minutes), then extras/software and unreleased games out, top 300.
create or replace function public.refresh_floor_shelf()
returns integer
language plpgsql
security definer
set search_path = pg_temp, public
as $$
declare
  n integer;
begin
  delete from public.floor_shelf;
  insert into public.floor_shelf (id, name, genres, tags, release_date, metacritic_score, header_image, library_capsule, owners, sealed)
  with per_game as (
    select ug.game_id,
           count(*) as owners,
           count(*) filter (where coalesce(ug.playtime_minutes, 0) < 30) as sealed
    from public.user_games ug
    where coalesce(ug.hidden, false) = false
      and ug.removed_at is null
    group by ug.game_id
    having count(*) >= 5
       and count(*) filter (where coalesce(ug.playtime_minutes, 0) < 30) > 0
  ), candidates as (
    select p.owners, p.sealed, g.id, g.name, g.genres, g.tags, g.release_date, g.metacritic_score, g.header_image, g.library_capsule
    from per_game p
    join public.games g on g.id = p.game_id
    where g.metacritic_score is not null
    order by p.sealed desc, p.owners desc, g.id
    limit 1000
  )
  select c.id::bigint, c.name::text, c.genres, c.tags, c.release_date::date, c.metacritic_score::integer,
         c.header_image::text, c.library_capsule::text, c.owners, c.sealed
  from candidates c
  where not public.is_not_a_game(c.name, c.tags)
    and (c.release_date is null or c.release_date::date <= current_date)
  order by c.sealed desc, c.owners desc, c.id
  limit 300;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.refresh_floor_shelf() from public, anon, authenticated;

-- What the front page reads: the saved shelf (game facts and counts only).
drop function if exists public.get_floor_shelf();
create function public.get_floor_shelf()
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
  select s.id, s.name, s.genres, s.tags, s.release_date, s.metacritic_score, s.header_image, s.library_capsule, s.owners, s.sealed
  from public.floor_shelf s
  order by s.sealed desc, s.owners desc, s.id
$$;

revoke all on function public.get_floor_shelf() from public;
grant execute on function public.get_floor_shelf() to anon, authenticated;
```

Expect "Success. No rows returned". (A notice that `get_floor_shelf` doesn't exist yet is fine.)

## 3. Fill it once, then check

```sql
select public.refresh_floor_shelf() as games;
```

Expect a number near 300 (fewer is fine; under 30 and the page keeps the sample shelf). Takes a few seconds.

```sql
select has_function_privilege('anon', 'public.get_floor_shelf()', 'execute') as visitors_can_read,
       has_function_privilege('public', 'public.get_floor_shelf()', 'execute') as everyone_can_read,
       has_function_privilege('anon', 'public.refresh_floor_shelf()', 'execute') as visitors_can_refresh,
       has_table_privilege('anon', 'public.floor_shelf', 'select') as visitors_can_read_table;
```

Expect: true, false, false, false.

```sql
explain analyze select * from public.get_floor_shelf();
```

**Execution Time** on the last line should be a few milliseconds.

## 4. Refresh every hour

```sql
select cron.schedule('refresh-floor-shelf', '23 * * * *', $$select public.refresh_floor_shelf()$$);
```

Then check it's there:

```sql
select jobname, schedule, active from cron.job where jobname = 'refresh-floor-shelf';
```

## 5. Merge and publish

No edge functions. The reasons (GIVE ME A REASON) use `fetch-steam-reviews`, which already works signed out.

## Undo

```sql
select cron.unschedule('refresh-floor-shelf');
drop function if exists public.get_floor_shelf();
drop function if exists public.refresh_floor_shelf();
drop table if exists public.floor_shelf;
```

The page goes back to the sample shelf when the function is missing.
