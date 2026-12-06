# Numbers check (December 2026)

Every number the site shows, traced to where it's calculated, against the rules:
- **Counted:** not hidden, still in the Steam library, and not an extra (demo, soundtrack, test server…; since `numbers-fixes-2026-12.md`).
- **Unplayed:** under 30 minutes.
- **Value:** regular US price.
- **Dust:** fades after 30 minutes and is 0 at 6 hours.

## Where each number comes from

| Page | Numbers | Source |
| --- | --- | --- |
| Home | Unplayed count and %, Dust Score | `user_metrics` |
| Home | Unplayed value | `user_spending_metrics` |
| Home | Hoarded genres | `user_genre_stats` |
| Home | Shelf life | `user_shelf_life` |
| Home | Picker | counted games, live |
| Library › Overview | Totals | `user_metrics` |
| Library › Overview | Playtime tiers, most played, genres | counted games, live |
| Library › Games, Genres, Shelf Life, Hidden Gems | | counted games, live |
| Library › Game DNA | | `user_metrics`, `user_genre_stats`, `user_spending_metrics`, counted games (ages) |
| Dust | Total, average | `user_metrics` |
| Dust | Per-game factors, top contributors | `game_dust_breakdowns` |
| Dust | Clean Score parts, streak | `user_clean_score_breakdowns` |
| Spend | Library value, unplayed value, free/paid/unknown counts | `user_spending_metrics` |
| Spend | Top expensive unplayed | counted unplayed games, list price, live |
| Spend | Genre chart | `user_genre_stats` |
| Leaderboard | | `leaderboard_entries` (snapshots) |
| Profile (you) | | `user_metrics`, `user_genre_stats`, dustiest and top-played RPCs, latest snapshot |
| Profile (visitors) | | `get_public_user_metrics`, `get_public_top_genres`, dustiest and top-played RPCs, latest snapshot |
| Store | | counted games, live (`useUserGames`) |

All of these use the same rules. The saved tables are recalculated together (`calculate_user_metrics_with_clean_score_internal`) and kept fresh within 12 hours.

## Fixed in this change

- **Leaderboard ranks didn't match.** A player with "public" on the leaderboard but a private profile kept a rank, but was hidden from everyone else. So the board's page positions were off by one for everyone below them, compared with profile ranks and "you're ranked #N". Those players now show as "Anonymous Player" to others, the board shows the saved rank, and "you're ranked #N" works even when you're not on the page being viewed.
- **Spend page:**
  - The method note said "current Steam store prices" and promised sale-savings tracking. It now explains regular US prices, what's left out, and that Steam doesn't share what you paid.
  - The savings card explains why it's empty.
  - The paid/free pie now has an "Unknown price" slice, so it adds up to 100%.
- **Game DNA:**
  - With no playtime, cost per hour showed "$999.00/hr". It now says "no playtime yet".
  - "Games you've never launched" now says under 30 minutes.
  - "You've invested $X" now says "worth $X at regular prices".
- **Dust page:** the played-percentage tooltip says 30+ minutes.
- **Picker's "oldest games" source:** it could include unreleased games for small libraries. It now uses released games only, the same as the saved shelf life.

### From the production check (2026-12-03)

| Number | Result |
| --- | --- |
| Total games, unplayed games, library value, unplayed value, Spend page, leaderboard | Matched for all 464 users |
| Saved dust score | Off for 73 users |
| Per-game dust | Off for 86 users |
| Library rows with a stale dust score | 0 |
| Games whose dust price and value price disagree | 1 |

**Dust drift (73 and 86 users):** gaps were small (for example, 99,909 vs 99,891). Enrichment had updated game details since the evening recalculation, which rescored those users' games. The saved totals would have caught up within 12 hours. Now any change to a user's library rows (including a rescore) gets them refreshed on the next 10-minute run.

**Price mismatch (1 game, 10170):** enrichment's per-game lookup (`appdetails`) had overwritten the store price with "unknown", so dust used an unknown price while library value used $0. Enrichment no longer writes prices; the store lookup is the only source. The game is aligned by the SQL below.

## Known, not changed

- Session depth (Clean Score) averages every game with any playtime, including 1–29-minute ones. Recently played counts any game launched in 30 days. Both are by design: they measure activity, not "played".
- Home genre pie and Library genre lists can order tied genres differently.
- The dashboard's client-side copy of the clean score (`transformUnplayedData`) isn't shown anywhere. It's left in place, unused.

## 1. Check production (read-only, about 10 s)

Compares every saved number with a fresh recalculation. Small counts are normal: numbers refresh within 12 hours, and hiding a game refreshes yours right away.

```sql
-- Read-only: do the saved numbers match what they'd be if recalculated now?
-- One row per check. "users_differ" counts users whose saved value differs.
-- Small numbers are normal (numbers refresh within 12 hours); large ones aren't.
with live as (
  select ug.user_id,
         count(*)::int as total_games,
         (count(*) filter (where coalesce(ug.playtime_minutes, 0) < 30))::int as unplayed_games,
         coalesce(sum(ug.dust_score), 0)::int as dust,
         coalesce(sum(public.list_price_cents(ug.game_id, g.price_cents)), 0)::int as value_cents,
         coalesce(sum(public.list_price_cents(ug.game_id, g.price_cents))
                  filter (where coalesce(ug.playtime_minutes, 0) < 30), 0)::int as unplayed_value_cents
  from public.user_games ug
  join public.games g on g.id = ug.game_id
  where coalesce(ug.hidden, false) = false and ug.removed_at is null
    and not public.is_extra_title(g.name) -- since numbers-fixes-2026-12.md
  group by ug.user_id
), gdb as (
  select user_id, sum(current_dust_score)::int as dust, count(*)::int as n
  from public.game_dust_breakdowns group by user_id
), snap as (
  select s.user_id, s.dust_score
  from public.leaderboard_snapshots s
  where s.snapshot_date = (select max(snapshot_date) from public.leaderboard_snapshots)
), j as (
  select l.*, m.total_games as m_total, m.unplayed_games as m_unplayed, m.total_dust_score as m_dust,
         m.total_library_value_cents as m_value, m.unplayed_value_cents as m_unplayed_value,
         sp.total_spent_cents as sp_value, sp.unplayed_spent_cents as sp_unplayed_value, sp.total_games as sp_total,
         gdb.dust as gdb_dust, gdb.n as gdb_n, snap.dust_score as snap_dust,
         m.last_calculated
  from live l
  left join public.user_metrics m on m.user_id = l.user_id
  left join public.user_spending_metrics sp on sp.user_id = l.user_id
  left join gdb on gdb.user_id = l.user_id
  left join snap on snap.user_id = l.user_id
)
select 'users with games' as check_name, count(*)::int as users_differ, null::text as example from j
union all select 'total games (metrics)',      count(*) filter (where m_total is distinct from total_games), max(case when m_total is distinct from total_games then format('%s saved vs %s live', m_total, total_games) end) from j
union all select 'unplayed games (metrics)',   count(*) filter (where m_unplayed is distinct from unplayed_games), max(case when m_unplayed is distinct from unplayed_games then format('%s vs %s', m_unplayed, unplayed_games) end) from j
union all select 'dust (metrics)',             count(*) filter (where m_dust is distinct from dust), max(case when m_dust is distinct from dust then format('%s vs %s', m_dust, dust) end) from j
union all select 'library value (metrics)',    count(*) filter (where m_value is distinct from value_cents), max(case when m_value is distinct from value_cents then format('%s vs %s cents', m_value, value_cents) end) from j
union all select 'unplayed value (metrics)',   count(*) filter (where m_unplayed_value is distinct from unplayed_value_cents), null from j
union all select 'library value (Spend page)', count(*) filter (where sp_value is distinct from value_cents), max(case when sp_value is distinct from value_cents then format('%s vs %s cents', sp_value, value_cents) end) from j
union all select 'unplayed value (Spend)',     count(*) filter (where sp_unplayed_value is distinct from unplayed_value_cents), null from j
union all select 'games (Spend vs metrics)',   count(*) filter (where sp_total is distinct from m_total), null from j
union all select 'per-game dust sum (Dust page)', count(*) filter (where gdb_dust is distinct from dust), max(case when gdb_dust is distinct from dust then format('%s vs %s', gdb_dust, dust) end) from j
union all select 'per-game dust rows',         count(*) filter (where gdb_n is distinct from total_games), max(case when gdb_n is distinct from total_games then format('%s rows vs %s games', gdb_n, total_games) end) from j
union all select 'leaderboard dust (today)',   count(*) filter (where snap_dust is not null and snap_dust is distinct from m_dust), null from j
union all select 'numbers older than 12 h',    count(*) filter (where last_calculated is null or last_calculated < now() - interval '12 hours'), null from j
union all
select 'library rows with a stale dust score',
       count(*)::int, null
from public.user_games ug join public.games g on g.id = ug.game_id
where ug.dust_score is distinct from (public.calculate_enhanced_dust_score(
        g.release_date, ug.playtime_minutes, g.price_cents, coalesce(g.genres, '{}'), g.metacritic_score)->>'totalScore')::integer
union all
select 'games where dust price and value price differ',
       count(*)::int,
       max(format('%s: %s vs %s', g.id, g.price_cents, gp.initial_price_cents))
from public.games g join public.game_prices gp on gp.app_id = g.id
where gp.initial_price_cents is not null
  and public.validate_and_clean_game_price(gp.initial_price_cents) is distinct from g.price_cents;
```

## 2. The leaderboard view

```sql
-- Leaderboard: every opted-in player is on the board, so the rank shown on the
-- board, on profiles and in "you're ranked #N" is the same number.
-- Before, players with "public" on the leaderboard but a private profile were
-- left off the board for everyone else while still holding a rank, so others'
-- positions on the page didn't match their saved rank.
-- Their name and profile stay hidden: they show as "Anonymous Player" to others
-- (you always see your own row as yourself).
create or replace view public.leaderboard_entries
with (security_barrier = true) as
with base as (
  select s.*,
         s.user_id = auth.uid() as is_own,
         (not s.is_anonymous and public.is_profile_public(s.user_id)) as shows_identity
  from public.leaderboard_snapshots s
)
select b.id,
       b.snapshot_date,
       b.dust_score,
       b.clean_score,
       b.ranking,
       b.clean_ranking,
       b.previous_ranking,
       b.rank_change,
       case when b.shows_identity or (coalesce(b.is_own, false) and not b.is_anonymous) then b.username end as username,
       case when coalesce(b.is_own, false) then b.is_anonymous else not b.shows_identity end as is_anonymous,
       case when b.shows_identity or coalesce(b.is_own, false) then b.library_value_cents end as library_value_cents,
       case when b.shows_identity or coalesce(b.is_own, false) then b.user_id end as user_id
from base b;
revoke all on public.leaderboard_entries from public, anon, authenticated;
grant select on public.leaderboard_entries to anon, authenticated;
```

Expected: "Success. No rows returned".

## 3. Fresher saved numbers, and the price mismatch

```sql
-- 1. Refresh saved numbers within about 10 minutes of a change, not only when
--    they're 12 hours old. A game's details changing (enrichment, a price
--    re-check) rescores everyone's copy of it, and that touches their library
--    rows; those users are now picked up on the next run.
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
    from (
      select ug.user_id, max(ug.updated_at) as changed_at
      from public.user_games ug
      group by ug.user_id
    ) x
    left join public.user_metrics m on m.user_id = x.user_id
    where m.last_calculated is null
       or m.last_calculated < now() - p_max_age
       or x.changed_at > m.last_calculated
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

-- 2. Games whose dust price and value price disagree (enrichment's per-game
--    lookup overwrote the store price; it no longer writes prices). Align them
--    to the store price; this rescores everyone's copy of those games.
with fixed as (
  update public.games g
     set price_cents = public.validate_and_clean_game_price(gp.initial_price_cents)
    from public.game_prices gp
   where gp.app_id = g.id
     and gp.initial_price_cents is not null
     and public.validate_and_clean_game_price(gp.initial_price_cents) is distinct from g.price_cents
  returning g.id
)
select count(*) as games_aligned from fixed;
```

Expected: `games_aligned` = 1.

## 4. Merge, deploy, publish

Deploy `fetch-steam-app-details` (it no longer writes prices), then publish.
