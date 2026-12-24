# Runbook: the Great Unplayed Library (December 2026)

**What it is:** past the Rotunda's north door, a grand old library that holds **every game in the
catalog** (the `games` table), not just yours. Genre sections run front to back in numbered bays,
A–Z inside each. SAM sits at the desk and recommends games you don't own; any spine can be clicked.

**What the database does:** works out the shelf once a day and saves it, so the library never pages
all ~24k titles to a visitor:

- `library_shelf` (locked: nobody but the database reads it) holds each game's place on the shelves,
  its section, Steam rating and **exact member counts**.
- The site reads it only through four functions, which anyone can call (the library works signed out):
  - `get_library_shelves()`: how many books per section and letter (a few hundred rows). Enough to lay out every spine.
  - `get_library_books(from, count)`: one run of titles (at most 500), loaded as you walk up to a bay.
  - `search_library(query)`: SAM's title search (at most 12).
  - `get_library_picks(kind, section)`: candidates for SAM's recommendations (40; the site drops the ones you own).

**What's on the shelves:** every game that isn't software or an extra (`public.is_not_a_game`, the same
rule as every other number) and is already out. Section = the game's first Steam genre that's a real
section (Action, Adventure, Casual, Massively Multiplayer, Racing, RPG, Simulation, Sports, Strategy);
Indie only when that's all it has; anything else is Miscellany, at the back. Titles are filed like a
card catalog: a leading The / A / An doesn't count ("The Witcher" is under W), numbers go first (#).

**Member counts (anonymous by design):**

- Counted the way every number is (not hidden, still in the Steam library), and **only members whose
  profile is public**.
- Only totals across all members, never sliced by anything.
- Fewer than **5** owners: no number at all. From 5 up, rounded (to 5 under 100, to 10 above), shown as
  "about 40 members".
- "Most haven't started it" only from **10** owners up, when over half played it under 30 minutes.
- Exact counts never leave the database.

Suggested FAQ line (for the classic session if Sam wants it): *"The library shows roughly how many
Unplayed members own a game, from five members up, counted only from public profiles. Nobody is named."*

Until step 3 runs, the library shows its sample shelves (made-up titles) and SAM says so.

**Your time:** about 5 minutes. **Cost:** nothing. The daily refresh reads every library row once (about
as long as the floor's shelf refresh).

Run each block in the Supabase **SQL Editor**, one at a time.

## 1. Preview (read-only)

How the shelves will split, by section. Takes a few seconds.

```sql
select section, count(*) as books
from (
  select coalesce(
    (select m.label
       from unnest(coalesce(g.genres, '{}'::text[])) with ordinality as x(genre, i)
       join (values ('action', 'Action'), ('adventure', 'Adventure'), ('casual', 'Casual'),
                    ('massively multiplayer', 'Massively Multiplayer'), ('racing', 'Racing'), ('rpg', 'RPG'),
                    ('simulation', 'Simulation'), ('sports', 'Sports'), ('strategy', 'Strategy')) as m(key, label)
         on m.key = lower(btrim(x.genre))
      order by x.i limit 1),
    case when exists (select 1 from unnest(coalesce(g.genres, '{}'::text[])) as y(genre) where lower(btrim(y.genre)) = 'indie') then 'Indie' end,
    'Miscellany') as section
  from public.games g
  where btrim(coalesce(g.name, '')) <> ''
    and not public.is_not_a_game(g.name, g.tags)
    and (g.release_date is null or g.release_date::date <= current_date)
) s
group by section
order by section = 'Miscellany', section;
```

Expect roughly 24k books in total. Miscellany should be small; if it's large, tell Claude which genres
are in it and it can become a section.

## 2. Add the table and the functions

```sql
-- The Great Unplayed Library: every game in the catalog, in shelf order, saved once a day by
-- refresh_library_shelf() and read through the four get_/search_ functions below. Member counts are
-- worked out here and only ever leave the database rounded, from 5 owners up.
create table if not exists public.library_shelf (
  pos integer primary key,          -- 0-based place on the shelves, front of the library to the back
  id bigint not null,
  name text not null,
  section text not null,            -- the genre section (library_section)
  letter text not null,             -- A-Z, or # for anything else
  release_date date,
  steam_review_score integer,
  steam_review_percent integer,
  steam_review_count integer,
  owners integer not null default 0, -- exact; stays in here
  sealed integer not null default 0, -- owners who've played it under 30 minutes; stays in here
  refreshed_at timestamptz not null default now()
);
create index if not exists library_shelf_id on public.library_shelf (id);
create index if not exists library_shelf_section on public.library_shelf (section, pos);
alter table public.library_shelf enable row level security;
revoke all on table public.library_shelf from anon, authenticated;

-- A game's section: its first Steam genre that's a real section (Indie, Free To Play and Early Access
-- are labels, not sections); Indie only if that's all it has; anything else is Miscellany.
create or replace function public.library_section(p_genres text[])
returns text
language sql
immutable
set search_path = pg_temp, public
as $$
  select coalesce(
    (select m.label
       from unnest(coalesce(p_genres, '{}'::text[])) with ordinality as g(genre, i)
       join (values ('action', 'Action'), ('adventure', 'Adventure'), ('casual', 'Casual'),
                    ('massively multiplayer', 'Massively Multiplayer'), ('racing', 'Racing'), ('rpg', 'RPG'),
                    ('simulation', 'Simulation'), ('sports', 'Sports'), ('strategy', 'Strategy')) as m(key, label)
         on m.key = lower(btrim(g.genre))
      order by g.i
      limit 1),
    case when exists (select 1 from unnest(coalesce(p_genres, '{}'::text[])) as g(genre) where lower(btrim(g.genre)) = 'indie') then 'Indie' end,
    'Miscellany')
$$;

-- How a title is filed: like a library card catalog, a leading The / A / An doesn't count,
-- and neither do leading quotes or brackets.
create or replace function public.library_sort_name(p_name text)
returns text
language sql
immutable
set search_path = pg_temp, public
as $$
  select lower(regexp_replace(regexp_replace(btrim(coalesce(p_name, '')), '^[^[:alnum:]]+', ''), '^(the|a|an)\s+', '', 'i'))
$$;

create or replace function public.refresh_library_shelf()
returns integer
language plpgsql
security definer
set search_path = pg_temp, public
as $$
declare
  n integer;
begin
  delete from public.library_shelf;
  insert into public.library_shelf (pos, id, name, section, letter, release_date, steam_review_score, steam_review_percent, steam_review_count, owners, sealed)
  with counts as (
    -- counted like every other number: not hidden, still in the library; and only members whose profile is public
    select ug.game_id,
           count(*)::integer as owners,
           (count(*) filter (where coalesce(ug.playtime_minutes, 0) < 30))::integer as sealed
    from public.user_games ug
    join public.users u on u.id = ug.user_id
    where coalesce(ug.hidden, false) = false
      and ug.removed_at is null
      and u.profile_visibility = 'public'
    group by ug.game_id
  ), books as (
    select g.id, g.name, public.library_section(g.genres) as section, public.library_sort_name(g.name) as sort_name,
           g.release_date::date as release_date, g.steam_review_score, g.steam_review_percent, g.steam_review_count,
           coalesce(c.owners, 0) as owners, coalesce(c.sealed, 0) as sealed
    from public.games g
    left join counts c on c.game_id = g.id
    where btrim(coalesce(g.name, '')) <> ''
      and not public.is_not_a_game(g.name, g.tags)
      and (g.release_date is null or g.release_date::date <= current_date)
  )
  select (row_number() over (order by b.section = 'Miscellany', b.section, (case when b.sort_name ~ '^[a-z]' then upper(left(b.sort_name, 1)) else '#' end), b.sort_name, b.id) - 1)::integer,
         b.id, b.name, b.section,
         case when b.sort_name ~ '^[a-z]' then upper(left(b.sort_name, 1)) else '#' end,
         b.release_date, b.steam_review_score, b.steam_review_percent, b.steam_review_count, b.owners, b.sealed
  from books b;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.refresh_library_shelf() from public, anon, authenticated;

-- The shelf plan: how many books in each section and letter, in shelf order (a few hundred rows).
drop function if exists public.get_library_shelves();
create function public.get_library_shelves()
returns table (section text, letter text, books integer, first_pos integer, refreshed_at timestamptz)
language sql
stable
security definer
set search_path = pg_temp, public
as $$
  select s.section, s.letter, count(*)::integer, min(s.pos), max(s.refreshed_at)
  from public.library_shelf s
  group by s.section, s.letter
  order by min(s.pos)
$$;

-- One run of books, from shelf place p_from (at most 500). members: rounded, null under 5 owners.
-- mostly_sealed: 10+ owners and over half of them have played it under 30 minutes.
drop function if exists public.get_library_books(integer, integer);
create function public.get_library_books(p_from integer, p_count integer)
returns table (pos integer, id bigint, name text, section text, release_date date,
               steam_review_score integer, steam_review_percent integer, steam_review_count integer,
               members integer, mostly_sealed boolean)
language sql
stable
security definer
set search_path = pg_temp, public
as $$
  select s.pos, s.id, s.name, s.section, s.release_date, s.steam_review_score, s.steam_review_percent, s.steam_review_count,
         case when s.owners < 5 then null when s.owners < 100 then (round(s.owners / 5.0) * 5)::integer else (round(s.owners / 10.0) * 10)::integer end,
         s.owners >= 10 and s.sealed * 2 > s.owners
  from public.library_shelf s
  where s.pos >= greatest(p_from, 0) and s.pos < greatest(p_from, 0) + least(greatest(p_count, 0), 500)
  order by s.pos
$$;

-- Title search for SAM's "I'm looking for something": exact and starts-with first, at most 12.
drop function if exists public.search_library(text);
create function public.search_library(p_query text)
returns table (pos integer, id bigint, name text, section text, release_date date,
               steam_review_score integer, steam_review_percent integer, steam_review_count integer,
               members integer, mostly_sealed boolean)
language sql
stable
security definer
set search_path = pg_temp, public
as $$
  with q as (
    select lower(btrim(coalesce(p_query, ''))) as raw,
           replace(replace(replace(lower(btrim(coalesce(p_query, ''))), '\', '\\'), '%', '\%'), '_', '\_') as pat
  )
  select s.pos, s.id, s.name, s.section, s.release_date, s.steam_review_score, s.steam_review_percent, s.steam_review_count,
         case when s.owners < 5 then null when s.owners < 100 then (round(s.owners / 5.0) * 5)::integer else (round(s.owners / 10.0) * 10)::integer end,
         s.owners >= 10 and s.sealed * 2 > s.owners
  from public.library_shelf s, q
  where length(q.raw) >= 2
    and lower(s.name) like '%' || q.pat || '%'
  order by lower(s.name) = q.raw desc,
           lower(s.name) like q.pat || '%' desc,
           public.library_sort_name(s.name) like q.pat || '%' desc,
           s.owners desc, length(s.name), s.pos
  limit 12
$$;

-- Candidates for SAM's recommendations (the site drops the ones you own and picks from the rest):
--   section:  well-reviewed games in p_section, shuffled
--   popular:  most-owned by members
--   unopened: owned by 10+ members, most of whom haven't started it
--   surprise: well-reviewed games from anywhere, shuffled
drop function if exists public.get_library_picks(text, text);
create function public.get_library_picks(p_kind text, p_section text default null)
returns table (pos integer, id bigint, name text, section text, release_date date,
               steam_review_score integer, steam_review_percent integer, steam_review_count integer,
               members integer, mostly_sealed boolean)
language sql
volatile
security definer
set search_path = pg_temp, public
as $$
  select s.pos, s.id, s.name, s.section, s.release_date, s.steam_review_score, s.steam_review_percent, s.steam_review_count,
         case when s.owners < 5 then null when s.owners < 100 then (round(s.owners / 5.0) * 5)::integer else (round(s.owners / 10.0) * 10)::integer end,
         s.owners >= 10 and s.sealed * 2 > s.owners
  from public.library_shelf s
  where case p_kind
          when 'section' then s.section = p_section
          when 'popular' then s.owners >= 5
          when 'unopened' then s.owners >= 10 and s.sealed * 2 > s.owners
          when 'surprise' then true
          else false
        end
  order by case when p_kind = 'popular' then s.owners end desc nulls last,
           case when p_kind = 'unopened' then s.sealed::float / greatest(s.owners, 1) end desc nulls last,
           case when p_kind = 'unopened' then s.owners end desc nulls last,
           case when p_kind in ('section', 'surprise') then coalesce(s.steam_review_percent, 0) >= 75 and coalesce(s.steam_review_count, 0) >= 100 end desc nulls last,
           random()
  limit 40
$$;

revoke all on function public.get_library_shelves() from public;
revoke all on function public.get_library_books(integer, integer) from public;
revoke all on function public.search_library(text) from public;
revoke all on function public.get_library_picks(text, text) from public;
grant execute on function public.get_library_shelves() to anon, authenticated;
grant execute on function public.get_library_books(integer, integer) to anon, authenticated;
grant execute on function public.search_library(text) to anon, authenticated;
grant execute on function public.get_library_picks(text, text) to anon, authenticated;
```

Expect "Success. No rows returned". (Notices that the `get_`/`search_` functions don't exist yet are fine.)

## 3. Fill it once, then check

```sql
select public.refresh_library_shelf() as books;
```

Expect about the step 1 total. A few seconds.

```sql
select has_function_privilege('anon', 'public.get_library_books(integer, integer)', 'execute') as visitors_can_read,
       has_function_privilege('anon', 'public.refresh_library_shelf()', 'execute') as visitors_can_refresh,
       has_table_privilege('anon', 'public.library_shelf', 'select') as visitors_can_read_table;
```

Expect: true, false, false.

```sql
select * from public.get_library_shelves() limit 5;
select name, members, mostly_sealed from public.get_library_picks('popular') limit 10;
```

The first: the first letters of the first section. The second: the most-owned games with rounded counts.

## 4. Refresh once a day

```sql
select cron.schedule('refresh-library-shelf', '41 11 * * *', $$select public.refresh_library_shelf()$$);
```

(11:41 UTC is 3:41 am Pacific.) Then check it's there:

```sql
select jobname, schedule, active from cron.job where jobname = 'refresh-library-shelf';
```

## 5. Merge and publish

No edge functions. Run steps 2 to 4 first: without them the library shows its sample shelves (made-up titles).

## 6. Everyone's numbers by game, for the Rotunda rooms (added 2026-12-09)

The Rotunda rooms measure your games against every member's (the store front is yours, this library
everyone's, the rooms in between). The mail room's postal scale, P.O. box numbers and board line read
each of the room's games from this table. The other functions only read by shelf place or title, so this
adds one more that reads by game. **No new data:** the same table, the same rounding and thresholds as
`get_library_books`; "most" says what most owners did (played it 30+ minutes or not), only from 10 owners up.

**Your time:** about a minute. Paste and run once in the SQL editor (steps 2 to 4 must have run first):

```sql
-- Everyone's numbers for a handful of games, by Steam app id (at most 500). members: rounded, null under
-- 5 owners. most: 'opened' (over half played it 30+ minutes), 'unopened' (over half didn't), 'split',
-- or null under 10 owners.
drop function if exists public.get_library_counts(bigint[]);
create function public.get_library_counts(p_ids bigint[])
returns table (id bigint, pos integer, section text, members integer, most text)
language sql
stable
security definer
set search_path = pg_temp, public
as $$
  select s.id, s.pos, s.section,
         case when s.owners < 5 then null when s.owners < 100 then (round(s.owners / 5.0) * 5)::integer else (round(s.owners / 10.0) * 10)::integer end,
         case when s.owners < 10 then null
              when s.sealed * 2 > s.owners then 'unopened'
              when s.sealed * 2 < s.owners then 'opened'
              else 'split' end
  from public.library_shelf s
  where s.id = any ((coalesce(p_ids, '{}'::bigint[]))[1:500])
$$;
revoke all on function public.get_library_counts(bigint[]) from public;
grant execute on function public.get_library_counts(bigint[]) to anon, authenticated;
```

Check it (Team Fortress 2 and Portal 2):

```sql
select * from public.get_library_counts(array[440, 620]::bigint[]);
```

Two rows, members about 300 and 370, most `opened`. Until this runs the mail room still works: its scale
says the library hasn't counted yet and its boxes are numbered 1, 2, 3…

## 7. Before the Backlog rooms open (added 2026-12-23)

Read-only. Every row should say `ok`; a `FIX` on a function means its step above (2, or 6 for everyone's
numbers) hasn't run, and on the refresh, step 4.

```sql
-- Before the Backlog rooms open: is everything they read from the live database in place?
-- Read-only. Paste into the Supabase SQL Editor and run once. Every row should say ok.
-- (An error that library_shelf does not exist means steps 2 to 4 of the runbook have not run.)
with f(name, sig) as (values
  ('shelf plan', 'public.get_library_shelves()'),
  ('titles', 'public.get_library_books(integer, integer)'),
  ('SAM''s search', 'public.search_library(text)'),
  ('SAM''s picks', 'public.get_library_picks(text, text)'),
  ('everyone''s numbers for the rooms', 'public.get_library_counts(bigint[])')
), checks(n, what, ok, detail) as (
  select 1, 'function: ' || name,
         coalesce(has_function_privilege('anon', to_regprocedure(sig), 'execute') and has_function_privilege('authenticated', to_regprocedure(sig), 'execute'), false),
         case when to_regprocedure(sig) is null then 'missing' else 'there' end
  from f
  union all
  select 2, 'books on the shelves', count(*) > 10000, count(*)::text from public.library_shelf
  union all
  select 3, 'shelves refreshed in the last 2 days', coalesce(max(refreshed_at) > now() - interval '2 days', false), coalesce(max(refreshed_at)::text, 'never') from public.library_shelf
  union all
  select 4, 'exact member counts are locked', not has_table_privilege('anon', 'public.library_shelf', 'select') and not has_table_privilege('authenticated', 'public.library_shelf', 'select'), 'visitors only get rounded numbers'
  union all
  select 5, 'daily refresh is scheduled', count(*) filter (where active) = 1, coalesce(max(schedule), 'not scheduled') from cron.job where jobname = 'refresh-library-shelf'
)
select what, case when ok then 'ok' else 'FIX' end as result, detail from checks order by n, what;
```

To close the rooms again: `BACKLOG_ROOMS: false` in `src/lib/feature-flags.ts`, then publish.

## Undo

```sql
select cron.unschedule('refresh-library-shelf');
drop function if exists public.get_library_counts(bigint[]);
drop function if exists public.get_library_picks(text, text);
drop function if exists public.search_library(text);
drop function if exists public.get_library_books(integer, integer);
drop function if exists public.get_library_shelves();
drop function if exists public.refresh_library_shelf();
drop function if exists public.library_sort_name(text);
drop function if exists public.library_section(text[]);
drop table if exists public.library_shelf;
```
