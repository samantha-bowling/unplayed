# Data batch B runbook: one rank per leaderboard, plus box-art top-up

## Part 1: leaderboard ranks (SQL only)

**Why:** every night, the leaderboard job ranks everyone by dust score and saves it in `ranking`, then ranks everyone by clean score and saves that in the **same** column, overwriting the first. The leaderboard page shows the dust board, but three things read `ranking`, so they've all been using the clean-score rank:

- the profile's "Leaderboard rank" badge;
- the top-3 crown;
- the arrows showing rank changes since yesterday.

**After this:**

- `ranking` is the dust rank, which matches the position on the leaderboard page.
- The clean rank gets its own column, `clean_ranking`, ready for a clean board later.
- Ties are broken the same way the page does: same score, then the same stable order. So a profile's rank and its place on the page always agree.
- The last 30 days of snapshots are corrected too, so tonight's "rank change" arrows compare like with like.
- Only the nightly job can run the two ranking functions. Today anyone with the site's public key can.

**What you'll notice:** profile ranks and crowns may change. They now match the dust leaderboard.

**Your time:** about 5 minutes. Nothing to deploy for this part.

Run every SQL block in the Supabase **SQL Editor**, one at a time.

### 1a. Before (read-only)

```sql
select snapshot_date, count(*) as people,
       count(*) filter (where ranking is null) as no_rank
from public.leaderboard_snapshots
group by snapshot_date
order by snapshot_date desc
limit 3;
```

Note the newest date and its `people` count.

### 1b. The change

Run as one block:

```sql
alter table public.leaderboard_snapshots add column if not exists clean_ranking integer;

-- Dust board: ranking = position on the leaderboard page (dust score high to low,
-- ties in the same stable order the page uses).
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
    select id, row_number() over (order by dust_score desc, user_id asc) as rank
    from public.leaderboard_snapshots
    where snapshot_date = snapshot_timestamp
  ) r
  where s.id = r.id;
end;
$$;

-- Clean board: its own column, so it no longer overwrites the dust rank.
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
    select id, row_number() over (order by clean_score desc, user_id asc) as rank
    from public.leaderboard_snapshots
    where snapshot_date = snapshot_timestamp
  ) r
  where s.id = r.id;
end;
$$;

-- Only the nightly job (service role) should re-rank; today anyone with the
-- public key can call these.
revoke execute on function public.update_leaderboard_dust_rankings(timestamptz) from public, anon, authenticated;
revoke execute on function public.update_leaderboard_clean_rankings(timestamptz) from public, anon, authenticated;
grant execute on function public.update_leaderboard_dust_rankings(timestamptz) to service_role;
grant execute on function public.update_leaderboard_clean_rankings(timestamptz) to service_role;

-- Correct the snapshots already saved (last 30 days).
update public.leaderboard_snapshots s
set ranking = r.dust_rank,
    clean_ranking = r.clean_rank
from (
  select id,
         row_number() over (partition by snapshot_date order by dust_score desc, user_id asc) as dust_rank,
         row_number() over (partition by snapshot_date order by clean_score desc, user_id asc) as clean_rank
  from public.leaderboard_snapshots
) r
where s.id = r.id;

-- Rank change = yesterday's dust rank minus today's (positive = moved up).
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

Expected: "Success. No rows returned".

### 1c. After (read-only)

```sql
select ranking, clean_ranking, dust_score, clean_score, rank_change,
       coalesce(username, case when is_anonymous then '(anonymous)' end) as name
from public.leaderboard_snapshots
where snapshot_date = (select max(snapshot_date) from public.leaderboard_snapshots)
order by ranking
limit 10;
```

Expected:

- `ranking` runs 1, 2, 3… with `dust_score` going down.
- `clean_ranking` is filled in and follows `clean_score` instead.
- The top 10 should match the first rows of the leaderboard page (refresh it first).

---

## Part 2: box-art top-up (after the merge)

**Why:** the enrichment job fills in box art for the 25 games it enriches every 5 minutes. A new user with hundreds of games nobody else owns waits a long time for theirs, and a game whose enrichment fails never gets any. Now each run also checks up to 200 games that have never been checked (2 Steam calls). The job also runs when only box art is waiting, not just when the queue has games.

### 2a. Ship the code

1. Merge the pull request.
2. In Lovable, deploy `fetch-steam-app-details`.
3. Publish (Publish → Update). This is only a type update, so there's no visible change.

### 2b. Update the enrichment job

Scheduling under the same name replaces the job. The only change from Phase 2b is the last line: it now also runs when any game's box art hasn't been checked.

```sql
select cron.schedule(
  'enrich-queued-games',
  '*/5 * * * *',
  $job$
  update public.steam_app_queue
     set status = 'pending'
   where status = 'processing'
     and last_attempt < now() - interval '1 hour';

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
     or exists (select 1 from public.games where library_capsule_checked_at is null);
  $job$
);
```

Expected: one row with the job's id.

### 2c. Remove the backfill job, if it's still there

```sql
select jobname, schedule from cron.job order by jobname;
```

If `backfill-library-capsules` is listed:

```sql
select cron.unschedule('backfill-library-capsules');
```

The updated enrichment job now covers whatever the backfill didn't finish, at 200 games per run.

---

## Undo

Part 1: the old behaviour came from the functions only. To restore it, re-create both functions with `set ranking = ranked.rank` over `RANK() OVER (ORDER BY dust_score DESC)` and `ORDER BY clean_score DESC` respectively (the 2026-12-03 function export has the originals). The `clean_ranking` column can stay.

Part 2: re-run the Phase 2b step 4 block to restore the original job condition.
