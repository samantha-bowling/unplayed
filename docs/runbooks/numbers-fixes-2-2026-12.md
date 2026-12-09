# Numbers fixes (2026-12-09)

From the classic review (`claude/classic-review-2026-12-09.md`), findings 5 and 7-12. The SQL is steps 2-4; the rest is in the pull request (the Dust Report's advice, the extras rule, the import, the toast).

- **Re-linking Steam (5):** a game coming back from removed takes Steam's playtime and last-played date as they are. Before, it kept the higher playtime and the old date, so linking a different Steam account carried the first account's play into the new library (and could pad a clean score). Playtime now follows Steam both ways (it only went up, to protect MARK PLAYED, removed in #182), so libraries that already merged heal at their next sync.
- **Stale per-game dust after midnight (8) and the refresh race (9):** the 10-minute job counts a library change if it's newer than five minutes before the last calculation, so both get picked up by the next run instead of the 12-hour fallback. Cost: one extra refresh for a player right after a change. Checked locally that the job settles (it doesn't stamp library rows itself).
- **Leaving the board mid-day (10):** today's board is re-ranked right away (it read 1, 3 until midnight UTC). Leaving still clears your 30 days of history, so rejoining shows NEW; the toast now says "off the board now".
- In the pull request: the "play N games (30 min each)" advice counts the 60% a game keeps after 30 minutes (7); the extras rule treats accented letters as part of a word, like the database (11); a sync that only removes games recalculates the saved numbers (12, needs the `import-library` deploy).

Order: run the SQL any time (it doesn't need the new site); then merge, deploy `import-library`, publish.

Dry-run on a local Postgres with the review's stub schema (2026-12-09): steps 2-4 applied twice without errors; the review's proofs now come out right: re-linked games have account B's 0 minutes (was 60,000), the 00:05 run refreshes the Dust page after the snapshot (metrics and breakdowns both 230), the race case is picked up on the next run, and the board reads 1, 2 straight after Bob leaves.

Run the SQL steps one at a time in the Supabase SQL editor (it shows only the last result).

## 1. Look first (read only)

```sql
select
  (select count(*) from (select user_id from public.admin_audit_logs where action = 'steam_link'
     group by user_id having count(distinct metadata->>'steam_id') > 1) x) as switched_steam_accounts,
  (select count(*) from public.users where leaderboard_visibility is not null and leaderboard_visibility <> 'off') as on_the_board,
  (select max(snapshot_date) from public.leaderboard_snapshots) as latest_board;
```

`switched_steam_accounts` is how many members may have a merged library now; their next sync fixes it.

## 2. Steam is the record for playtime

```sql
-- Steam is the record for playtime. Changed from review-fixes-2026-12 step 1(3):
--   * a game coming back from removed (a re-link to another Steam account, a re-purchase) takes
--     Steam's playtime and last-played date as they are: before, it kept the higher playtime and
--     the old date, so linking a different account carried the first account's play into it;
--   * playtime follows Steam both ways (it used to only go up, to protect "mark played", which is
--     gone), so libraries that already merged heal at their next sync.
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
     set playtime_minutes = case
           when ug.removed_at is not null then coalesce(r.playtime_minutes, 0)
           else coalesce(r.playtime_minutes, ug.playtime_minutes) end,
         last_played_date = case
           when ug.removed_at is not null then r.last_played_date
           else coalesce(r.last_played_date, ug.last_played_date) end,
         removed_at = null
    from jsonb_to_recordset(p_rows) as r(game_id bigint, playtime_minutes integer, last_played_date timestamptz)
   where ug.user_id = p_user_id
     and ug.game_id = r.game_id
     and (
       ug.removed_at is not null
       or (r.playtime_minutes is not null and r.playtime_minutes is distinct from ug.playtime_minutes)
       or (r.last_played_date is not null and r.last_played_date is distinct from ug.last_played_date)
     );
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.apply_steam_playtime(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.apply_steam_playtime(uuid, jsonb) to service_role;
```

Expect "Success. No rows returned".

## 3. The 10-minute refresh

```sql
-- The 10-minute refresh. Changed from numbers-check: a library change counts if it is newer than
-- five minutes before the last calculation, not just newer than it. A row's updated_at is the
-- start of the transaction that wrote it, so a change still being written when the numbers were
-- worked out (enrichment rescoring a game) was missed until the 12-hour fallback; and the nightly
-- snapshot recalculates players' totals in the same transaction that rescores their games, so their
-- per-game dust (the Dust page, the visitor's DUSTIEST, the Pile) waited up to 12 hours. Now both
-- get picked up by the next run. Cost: a player whose numbers were just worked out after a change
-- gets one more refresh on the next run.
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
       or x.changed_at > m.last_calculated - interval '5 minutes'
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
```

Expect "Success. No rows returned".

## 4. Leaving the board re-ranks today's board

```sql
-- Leaving the leaderboard. Changed from review-fixes-2026-12 step 1(G): after taking the member's
-- rows off, today's board is ranked again, so it doesn't read 1, 3 until midnight UTC.
create or replace function public.apply_leaderboard_visibility_change()
returns trigger
language plpgsql
security definer
set search_path = pg_temp, public
as $$
declare
  latest timestamptz;
begin
  if new.leaderboard_visibility is distinct from old.leaderboard_visibility then
    if new.leaderboard_visibility is null or new.leaderboard_visibility = 'off' then
      delete from public.leaderboard_snapshots where user_id = new.id;
      select max(snapshot_date) into latest from public.leaderboard_snapshots;
      if latest is not null then
        perform public.update_leaderboard_dust_rankings(latest);
        perform public.update_leaderboard_clean_rankings(latest);
        update public.leaderboard_snapshots
           set rank_change = case when previous_ranking is null then null else previous_ranking - ranking end
         where snapshot_date = latest;
      end if;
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
```

Expect "Success. No rows returned". The trigger itself (`users_leaderboard_visibility_change`) stays as it is; it calls this function.

## 5. Check (read only)

```sql
with s as (
  select ranking, clean_ranking from public.leaderboard_snapshots
  where snapshot_date = (select max(snapshot_date) from public.leaderboard_snapshots)
)
select
  (select count(*) from s s1 where s1.ranking - 1 <> (select count(*) from s s2 where s2.ranking < s1.ranking)) as dust_rank_gaps,
  (select count(*) from s s1 where s1.clean_ranking - 1 <> (select count(*) from s s2 where s2.clean_ranking < s1.clean_ranking)) as clean_rank_gaps,
  (select prosrc like '%5 minutes%' from pg_proc where proname = 'refresh_stale_saved_numbers') as refresh_updated,
  (select prosrc like '%removed_at is not null then coalesce(r.playtime_minutes, 0)%' from pg_proc where proname = 'apply_steam_playtime') as playtime_updated;
```

Expect `0 | 0 | true | true`. (Gaps already on today's board from someone who left earlier clear at the next snapshot.)

## 6. Merge, deploy, publish

Merge the pull request, deploy `import-library`, publish.

## After (optional, the morning after)
The Dust page and the saved totals agree for players on the board (finding 8):

```sql
select count(*) filter (where b.s is distinct from m.total_dust_score) as dust_page_disagrees, count(*) as players
from public.user_metrics m
join public.users u on u.id = m.user_id and u.leaderboard_visibility is not null and u.leaderboard_visibility <> 'off'
left join (select user_id, sum(current_dust_score)::int s from public.game_dust_breakdowns group by user_id) b on b.user_id = m.user_id;
```

Expect `dust_page_disagrees` 0 (or a few with a refresh queued).
