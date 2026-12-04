# Review fixes (December 2026)

Fixes from the adversarial and correctness review: three reviews (security, frontend, backend), each finding checked against the code and the production policy export from 2026-12-03, and the SQL tested on a local copy of the schema (including a 289k-row, 463-user copy for timing).

## What changes

**Locked down (the big one).** Until now the site's public key let any signed-in user write things only the server should:
- their own playtimes, game ids and rows in `user_games` (so anyone could top the dust leaderboard);
- their own metrics, per-game dust, genres, shelf life, spending and leaderboard rows;
- notes of any length (one request could fill the free-plan database).

After this, the site can change only what its pages actually change: a game's **hidden** flag and **note** (max 2,000 characters), and your **profile and leaderboard settings**. Everything else is written by the server.

**Privacy.**
- Anonymous leaderboard entries no longer reveal who they are. The page reads a new view that hides their user id, and the table no longer shows anonymous rows to others.
- Visitors to a public profile see top genre **names** only. Counts and percentages revealed the library size.
- Steam call statistics are admin-only again.
- Leaving the leaderboard now removes your rows right away, and going anonymous hides your name on past days too.
- The Steam API key can no longer reach the browser in an import error.
- The login error page no longer shows text from the link. Anyone could craft "your account is suspended…" on unplayed.wtf.

**Numbers stay fresh.**
- Everyone's saved numbers are refreshed at least twice a day: every 10 minutes, the 40 oldest. Before, only the ~38 leaderboard users were recalculated, so a new user could keep a $0 library value from their first import forever.
- The nightly leaderboard runs entirely in the database. It took one web request per user per step, and would have hit the time limits at about 100–300 opted-in players. Locally: 5 s for 38 players.

**Import.**
- Existing games are updated in one database call per 2,000 games, instead of one request per game. A 5,000-game re-import took 5,000 requests and could be cut off before removals and numbers ran.
- Playtime only goes up.
- After one big drop in library size, removed games were never marked again. The removal check now counts only games still active.
- Linking a different Steam account no longer merges the two libraries. The old account's games are marked removed, and any the new account also owns come back on its import.
- One import per user per minute (a repeat gets "Give it a minute").

**Steam store data.**
- When Steam answers with an empty reply (it does that when it rejects or degrades a request), box art and tags are no longer wiped and then hidden for 30 days. That reply now counts as a failure and is retried.
- Games Steam doesn't know are remembered, so the sales check stops asking about them every time.
- A game sold only inside a multi-game package (Half-Life 2: Episode Two, only in The Orange Box) no longer takes the package's price. It counts as unknown.
- Prices are saved before a game is marked checked.
- The sales check skips games removed from your library, and checks Steam at most once a minute per user.
- Enrichment: a Steam hiccup no longer strands a game forever. Failed games are retried after a day, up to 5 times, and a hung call times out after 15 s.

**Site fixes.**
- The site no longer shows a blank page when the browser blocks site storage. The safety net now wraps the whole app.
- Leaderboard settings show an error if saving fails. Before, it said "saved" even when it wasn't.
- Profile rank comes from the latest leaderboard only, so it disappears when you leave.
- Saving profile customisation updates your profile page right away.
- Hiding a game updates the picker, Spend and Library DNA on the same visit, and an import refreshes every view.
- Library DNA reads every game (it stopped at 1,000) and skips hidden and removed ones.
- Library › Overview no longer counts 1–29-minute games twice.
- Text now matches the 30-minute rule. A 15-minute game shows "Unplayed (15m)".
- "Top expensive unplayed" treats a game that went free as $0, the same as library value.
- Sign-in returns you to the page that asked you to sign in, and only to pages on this site.
- Linking Steam with an expired session says "sign in again", not "server error". After linking you land on Home, where the import button is.
- **Clean Streak** is now real days in a row with a game played (it could only ever be 0 or 7). The badge says "Days In A Row Played".

**Not in this change** (noted for later):
- "Mark played" stays out of the UI (it was never shown). With playtime now server-only, bringing it back needs a small server function.
- Coming-soon games with fuzzy dates ("Q1 2027") still score as unknown date (15).
- Admin checks for other users, and the audit log keeping a deleted user's Steam ID.

## Order

1. Step 1 SQL (new pieces only, nothing existing changes behaviour).
2. Merge, deploy five functions, publish.
3. Step 3 SQL (the lock-down). This must come after publishing, because the old site reads anonymous rows and genre stats directly.
4. Step 4 SQL (scheduled jobs).
5. Checks.

## 1. New pieces (SQL)

Run this whole block in the SQL Editor. It adds functions, a view, two columns and a trigger. Nothing the current site uses changes behaviour.

```sql
-- ===== Review fixes, step 1: new pieces (nothing existing stops working) =====

-- A. Throttles: when each user last started an import and a sales check.
alter table public.users add column if not exists last_import_at timestamptz;
alter table public.users add column if not exists last_sales_check_at timestamptz;

-- B. Keep everyone's saved numbers fresh (B1), a nightly leaderboard done in the
--    database (B2), and imports that write a library in one statement (B3).
-- 1. Recalculate saved numbers for users whose numbers are older than p_max_age,
--    oldest first, at most p_limit users per call. Run every 10 minutes by a
--    scheduled job, so every user's numbers are refreshed at least twice a day
--    (before: only the ~38 leaderboard users were ever recalculated on the server).
create or replace function public.refresh_stale_saved_numbers(
  p_limit integer default 40,
  p_max_age interval default interval '12 hours'
)
returns integer
language plpgsql
security definer
set search_path = pg_temp, public
set statement_timeout = '120s'
as $$
declare
  u uuid;
  n integer := 0;
begin
  for u in
    select x.user_id
    from (select distinct user_id from public.user_games) x
    left join public.user_metrics m on m.user_id = x.user_id
    where m.last_calculated is null or m.last_calculated < now() - p_max_age
    order by m.last_calculated asc nulls first
    limit p_limit
  loop
    begin
      perform public.calculate_user_metrics_with_clean_score_internal(u);
      perform public.refresh_user_dust_breakdowns_internal(u);
      n := n + 1;
    exception when others then
      raise warning 'refresh_stale_saved_numbers: user % failed: %', u, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
revoke execute on function public.refresh_stale_saved_numbers(integer, interval) from public, anon, authenticated;
grant execute on function public.refresh_stale_saved_numbers(integer, interval) to service_role;

-- 2. The nightly leaderboard, done entirely in the database (no edge-function
--    time limit): rescore changed dust, recalculate every opted-in user,
--    snapshot, rank, rank changes, retention. One run at a time.
create or replace function public.take_leaderboard_snapshot()
returns jsonb
language plpgsql
security definer
set search_path = pg_temp, public
set statement_timeout = '300s'
as $$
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
    username, is_anonymous, previous_ranking
  )
  select us.id, snap, coalesce(m.total_dust_score, 0), coalesce(m.clean_score, 0),
         0, 0, 0,
         case when us.show_library_value_on_leaderboard then coalesce(m.total_library_value_cents, 0) end,
         case when us.leaderboard_visibility = 'public' then us.steam_name end,
         us.leaderboard_visibility = 'anonymous',
         (select p.ranking from public.leaderboard_snapshots p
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
    previous_ranking = excluded.previous_ranking;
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
$$;
revoke execute on function public.take_leaderboard_snapshot() from public, anon, authenticated;
grant execute on function public.take_leaderboard_snapshot() to service_role;

-- 3. Import: write Steam playtimes for a whole library in one statement instead
--    of one request per game. Playtime only goes up (Steam's lifetime total), so
--    a game marked played in the app isn't reset by the next import. Rows that
--    reappear in the Steam library stop counting as removed. Unchanged rows are
--    not rewritten.
create or replace function public.apply_steam_playtime(p_user_id uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = pg_temp, public
set statement_timeout = '60s'
as $$
declare
  n integer;
begin
  update public.user_games ug
     set playtime_minutes = greatest(coalesce(ug.playtime_minutes, 0), coalesce(r.playtime_minutes, 0)),
         last_played_date = coalesce(r.last_played_date, ug.last_played_date),
         removed_at = null
    from jsonb_to_recordset(p_rows) as r(game_id bigint, playtime_minutes integer, last_played_date timestamptz)
   where ug.user_id = p_user_id
     and ug.game_id = r.game_id
     and (
       ug.removed_at is not null
       or coalesce(r.playtime_minutes, 0) > coalesce(ug.playtime_minutes, 0)
       or (r.last_played_date is not null and r.last_played_date is distinct from ug.last_played_date)
     );
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.apply_steam_playtime(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.apply_steam_playtime(uuid, jsonb) to service_role;

-- C. Clean streak: real days in a row (it could only ever be 0 or 7). Same
--    function as in data batch C otherwise.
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

  -- Clean streak: days in a row, ending today or yesterday (UTC), with at least
  -- one counted game last played that day. Steam keeps only each game's last
  -- played date, so a day only covered by a game played again later doesn't
  -- count; the streak can read short, never long. (It used to be 7/3/1/0 by how
  -- recently anything was played, and in practice only ever 0 or 7.)
  with days as (
    select distinct (ug.last_played_date at time zone 'utc')::date as d
    from public.user_games ug
    where ug.user_id = p_user_id
      and coalesce(ug.hidden, false) = false
      and ug.removed_at is null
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

-- D. Wrappers the app calls: give them the same time limit the work inside has
--    (a nested function's own limit doesn't apply; the caller's 8 s did).
alter function public.calculate_user_metrics_with_clean_score(uuid) set statement_timeout = '60s';
alter function public.refresh_user_dust_breakdowns(uuid) set statement_timeout = '60s';

-- E. Top genres for visitors: genre names only (counts and percentages reveal
--    library size). Used by the new profile page; the table itself is locked in
--    step 3.
create or replace function public.get_public_top_genres(p_user_id uuid)
returns table(genre_name text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select g.genre_name
  from public.user_genre_stats g
  where g.user_id = p_user_id
    and (public.is_profile_public(p_user_id) or p_user_id = auth.uid())
  order by g.game_count desc, g.genre_name
  limit 5;
$$;
revoke execute on function public.get_public_top_genres(uuid) from public;
grant execute on function public.get_public_top_genres(uuid) to anon, authenticated;

-- F. The leaderboard view the new page reads: the same rows as before, with the
--    user id of anonymous entries hidden (except your own).
create or replace view public.leaderboard_entries
with (security_barrier = true) as
select s.id,
       s.snapshot_date,
       s.dust_score,
       s.clean_score,
       s.ranking,
       s.clean_ranking,
       s.previous_ranking,
       s.rank_change,
       s.username,
       s.is_anonymous,
       s.library_value_cents,
       case when s.is_anonymous and s.user_id is distinct from auth.uid() then null else s.user_id end as user_id
from public.leaderboard_snapshots s
-- Same rows as before: anonymous entries, public profiles, and your own.
where s.is_anonymous or public.is_profile_public(s.user_id) or s.user_id = auth.uid();
revoke all on public.leaderboard_entries from public, anon, authenticated;
grant select on public.leaderboard_entries to anon, authenticated;

-- G. Leaving the leaderboard or going anonymous takes effect right away, not at
--    the next nightly run, and applies to past days too.
create or replace function public.apply_leaderboard_visibility_change()
returns trigger
language plpgsql
security definer
set search_path = pg_temp, public
as $$
begin
  if new.leaderboard_visibility is distinct from old.leaderboard_visibility then
    if new.leaderboard_visibility is null or new.leaderboard_visibility = 'off' then
      delete from public.leaderboard_snapshots where user_id = new.id;
    elsif new.leaderboard_visibility = 'anonymous' then
      update public.leaderboard_snapshots
         set username = null, is_anonymous = true
       where user_id = new.id
         and (username is not null or not is_anonymous);
    end if;
    -- 'public': the name shows from the next snapshot on.
  end if;
  return new;
end;
$$;
revoke execute on function public.apply_leaderboard_visibility_change() from public, anon, authenticated;
drop trigger if exists users_leaderboard_visibility_change on public.users;
create trigger users_leaderboard_visibility_change
  after update of leaderboard_visibility on public.users
  for each row execute function public.apply_leaderboard_visibility_change();
```

Expected: "Success. No rows returned". If Supabase shows the RLS prompt, choose the option that runs the query as written.

Then give the saved numbers a first refresh. This takes about 5–20 seconds:

```sql
select public.refresh_stale_saved_numbers(40) as users_refreshed;
```

Expected: a number up to 40.

## 2. Merge, deploy, publish

1. Merge the pull request.
2. In Lovable, deploy these five functions:
   - `import-library`
   - `fetch-steam-app-details`
   - `get-sales`
   - `steam-auth`
   - `calculate-leaderboard-rankings`
3. Publish (Publish → Update).
4. Check that the leaderboard and your profile load.

## 3. Lock down (SQL)

Run this only after publishing.

```sql
-- ===== Review fixes, step 3: lock down what users can write and see =====
-- Production policies checked 2026-12-03 (pg_policies export). Everything the
-- site writes on a user's behalf is listed per table below; all other writes
-- go through the server (service role) or SECURITY DEFINER functions, which
-- these changes don't affect.

-- 1. user_games: the site only changes `hidden` and `notes`. Imports and
--    playtime are written by the server. Users could insert arbitrary rows and
--    rewrite playtime / game ids (leaderboard gaming), and notes had no length
--    limit (one request could fill the database).
drop policy if exists "Users can insert their own game relations" on public.user_games;
revoke insert, update, delete on public.user_games from anon, authenticated;
grant update (hidden, notes) on public.user_games to authenticated;
alter table public.user_games drop constraint if exists user_games_notes_length;
alter table public.user_games
  add constraint user_games_notes_length check (notes is null or char_length(notes) <= 2000) not valid;

-- 2. users: the site edits profile and leaderboard settings only. Steam
--    columns stay guarded by the existing trigger. No more deleting or creating
--    your own row directly, and text settings get sane length limits.
revoke insert, update, delete on public.users from anon, authenticated;
grant update (
  background_animation_pack, last_username_change,
  leaderboard_opted_out_explicitly, leaderboard_prompt_shown, leaderboard_visibility,
  onboarding_complete,
  profile_badge_1, profile_badge_2, profile_badge_3, profile_main_stat,
  profile_tagline, profile_theme, profile_username, profile_visibility,
  show_library_value_on_leaderboard, show_mint_glow
) on public.users to authenticated;
alter table public.users drop constraint if exists users_profile_text_lengths;
alter table public.users
  add constraint users_profile_text_lengths check (
    char_length(coalesce(profile_tagline, '')) <= 100
    and char_length(coalesce(profile_username, '')) <= 50
    and char_length(coalesce(profile_theme, '')) <= 64
    and char_length(coalesce(profile_main_stat, '')) <= 64
    and char_length(coalesce(profile_badge_1, '')) <= 64
    and char_length(coalesce(profile_badge_2, '')) <= 64
    and char_length(coalesce(profile_badge_3, '')) <= 64
    and char_length(coalesce(profile_visibility, '')) <= 32
    and char_length(coalesce(leaderboard_visibility, '')) <= 32
    and char_length(coalesce(background_animation_pack, '')) <= 64
  ) not valid;

-- 3. Numbers the server calculates: read-only for users (they could write
--    their own metrics, dust, genres, shelf life, spending and leaderboard rows).
drop policy if exists "Users can update their own metrics" on public.user_metrics;
drop policy if exists "Users can update their own game breakdowns" on public.game_dust_breakdowns;
drop policy if exists "Users can update their own genre stats" on public.user_genre_stats;
drop policy if exists "Users can update their own shelf life data" on public.user_shelf_life;
drop policy if exists "Users can insert their own spending metrics" on public.user_spending_metrics;
drop policy if exists "Users can update their own spending metrics" on public.user_spending_metrics;
drop policy if exists "Users can insert own snapshots" on public.leaderboard_snapshots;
drop policy if exists "Users can update own snapshots" on public.leaderboard_snapshots;
drop policy if exists "Users can delete own snapshots" on public.leaderboard_snapshots;
-- Unused by the site; inserts were unlimited.
drop policy if exists "Users can create their own game picks" on public.game_picks;
drop policy if exists "Users can insert their own picks" on public.game_picks;
drop policy if exists "Users can create their own refresh logs" on public.user_price_refresh_logs;

do $$
declare t text;
begin
  foreach t in array array['user_metrics', 'game_dust_breakdowns', 'user_genre_stats', 'user_shelf_life',
                           'user_spending_metrics', 'user_clean_score_breakdowns', 'leaderboard_snapshots',
                           'game_picks', 'user_price_refresh_logs', 'games', 'game_prices',
                           'leaderboard_calculation_locks', 'admin_audit_logs', 'security_events',
                           'steam_app_metadata', 'steam_call_logs', 'user_roles', 'donors',
                           'steam_app_queue', 'account_deletions']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke insert, update, delete on public.%I from anon, authenticated', t);
    end if;
  end loop;
end $$;
-- (The site never writes these directly: admin tools go through server
-- functions, and you can still edit any table in the Supabase dashboard.)

-- 4. Top genres for visitors: genre names only. The table itself becomes
--    owner-only, because its counts and percentages reveal library size.
drop policy if exists "Allow public read for public profiles" on public.user_genre_stats;

-- (get_public_top_genres was created in step 1.)

-- 5. Leaderboard: anonymous entries no longer reveal who they are. The page
--    reads this view: the same rows as before, with the user id of anonymous
--    entries hidden (except your own). The table itself is readable only for
--    your own rows and public, non-anonymous profiles, so a profile page can't
--    reveal an anonymous player's rank.
-- (The leaderboard_entries view was created in step 1.)

drop policy if exists "Allow read for public profiles or anonymous entries" on public.leaderboard_snapshots;
drop policy if exists "Read own rows or public non-anonymous profiles" on public.leaderboard_snapshots;
create policy "Read own rows or public non-anonymous profiles"
  on public.leaderboard_snapshots for select
  using (auth.uid() = user_id or (not is_anonymous and public.is_profile_public(user_id)));

-- 6. Steam call statistics: admins only (the two views were readable with the
--    public key, and the logs table showed every row with no user to anyone).
revoke select on public.steam_errors_last_24h from anon, authenticated;
revoke select on public.steam_latency_last_24h from anon, authenticated;
drop policy if exists "Users can view their own steam call logs" on public.steam_call_logs;
create policy "Users can view their own steam call logs"
  on public.steam_call_logs for select to authenticated
  using (auth.uid() = user_id);
```

Expected: "Success. No rows returned". Then check it worked. This one only reads:

```sql
select c.what, c.value, c.expected, case when c.value = c.expected then 'ok' else 'CHECK' end as result
from (values
  ('site can change hidden/notes',            has_column_privilege('authenticated', 'public.user_games', 'notes', 'UPDATE'),            true),
  ('site can change playtime',                has_column_privilege('authenticated', 'public.user_games', 'playtime_minutes', 'UPDATE'), false),
  ('site can add games to a library',         has_table_privilege('authenticated', 'public.user_games', 'INSERT'),                      false),
  ('site can change profile settings',        has_column_privilege('authenticated', 'public.users', 'profile_tagline', 'UPDATE'),       true),
  ('site can change Steam columns',           has_column_privilege('authenticated', 'public.users', 'steam_id', 'UPDATE'),              false),
  ('site can write its own metrics',          has_table_privilege('authenticated', 'public.user_metrics', 'UPDATE'),                    false),
  ('site can write leaderboard rows',         has_table_privilege('authenticated', 'public.leaderboard_snapshots', 'INSERT'),           false),
  ('site can read its own metrics',           has_table_privilege('authenticated', 'public.user_metrics', 'SELECT'),                    true),
  ('anyone can read the leaderboard view',    has_table_privilege('anon', 'public.leaderboard_entries', 'SELECT'),                      true),
  ('anyone can read Steam call stats',        has_table_privilege('anon', 'public.steam_errors_last_24h', 'SELECT'),                    false),
  ('visitors read genre stats table',         exists (select 1 from pg_policies where tablename = 'user_genre_stats' and policyname = 'Allow public read for public profiles'), false),
  ('anonymous rows readable in the table',    exists (select 1 from pg_policies where tablename = 'leaderboard_snapshots' and policyname = 'Allow read for public profiles or anonymous entries'), false)
) as c(what, value, expected);
```

Expected: 12 rows, every `result` is `ok`. If any says `CHECK`, send me the result.

Then click around the site as yourself:
- hide and unhide a game;
- save a note;
- change your leaderboard visibility and back;
- save profile customisation.

All four should work. Anything that now errors is something the site writes that I missed; send me the message.

## 4. Scheduled jobs (SQL)

```sql
-- Nightly leaderboard: straight in the database (no edge function, no 60 s web
-- request limit). Same time as before: midnight UTC, 4 PM Pacific.
select cron.schedule(
  'daily-leaderboard-calculation',
  '0 0 * * *',
  $job$ set statement_timeout = '300s'; select public.take_leaderboard_snapshot(); $job$
);

-- Everyone's saved numbers, refreshed at least twice a day: every 10 minutes,
-- the 40 users whose numbers are oldest (skips the leaderboard's minute).
select cron.schedule(
  'refresh-saved-numbers',
  '5-59/10 * * * *',
  $job$ set statement_timeout = '120s'; select public.refresh_stale_saved_numbers(40); $job$
);

-- Enrichment: same as before, plus games whose details failed (a Steam hiccup)
-- are retried after a day, up to 5 attempts.
select cron.schedule(
  'enrich-queued-games',
  '*/5 * * * *',
  $job$
  update public.steam_app_queue
     set status = 'pending'
   where status = 'processing'
     and last_attempt < now() - interval '1 hour';

  update public.steam_app_queue
     set status = 'pending'
   where status = 'error'
     and coalesce(attempts, 0) < 5
     and last_attempt < now() - interval '1 day';

  select net.http_post(
    url := 'https://gwmygthanyycveyqqspr.supabase.co/functions/v1/fetch-steam-app-details',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'unplayed_service_role_key')
    ),
    body := '{"processBatch": true, "batchSize": 25}'::jsonb,
    timeout_milliseconds := 30000
  )
  where exists (select 1 from public.steam_app_queue where status = 'pending')
     or exists (select 1 from public.games
                where library_capsule_checked_at is null
                   or library_capsule_checked_at < now() - interval '30 days');
  $job$
);

select jobname, schedule, active from cron.job order by jobname;
```

Expected: a list of jobs that includes:
- `daily-leaderboard-calculation` at `0 0 * * *`;
- `enrich-queued-games` at `*/5 * * * *`;
- `refresh-saved-numbers` at `5-59/10 * * * *`.

All three active.

Then take today's snapshot once now, the new way. This takes about 5–20 seconds:

```sql
select public.take_leaderboard_snapshot();
```

Expected: `{"success": true, "processed": <about 38>, ...}`. Reload the leaderboard: same players, ranks in order.

## 5. Checks (a few minutes later)

The 10-minute job has run. Each run should say "succeeded":

```sql
select j.jobname, d.status, d.return_message, d.start_time
from cron.job_run_details d join cron.job j on j.jobid = d.jobid
where j.jobname in ('refresh-saved-numbers', 'daily-leaderboard-calculation')
order by d.start_time desc
limit 5;
```

How many users still have numbers older than 12 hours (it should reach 0 within about two hours, then stay near 0):

```sql
select count(*) as users_with_old_numbers
from (select distinct user_id from public.user_games) x
left join public.user_metrics m on m.user_id = x.user_id
where m.last_calculated is null or m.last_calculated < now() - interval '12 hours';
```

## Undo

- **Step 4:** run the job blocks from `docs/runbooks/phase-2b-auto-enrichment.md` (leaderboard) and `docs/runbooks/price-data.md` (enrichment) again. Then:

  ```sql
  select cron.unschedule('refresh-saved-numbers');
  ```

- **Step 3:** grants come back with

  ```sql
  grant insert, update, delete on all tables in schema public to authenticated;
  ```

  The dropped policies are listed in step 3, with their names, if any needs restoring. Send me what broke first: the targeted fix is almost always better.

- **Step 1** is additive. It can stay even if the code is reverted.
